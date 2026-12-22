import { getAdminClient } from './supabase-admin'
import { MOMENTS, getCognitiveConfig, type Moment } from './cognitive-config'
import { BETTER_WRITER, askAIJson } from './ai'
import { cleanHostMessage } from './host-voice'
import { PROFILE_COLUMNS, describeProfile, type ProfileForAI } from './profile-context'
import { loadPrompt } from './prompt-loader'
import { TRIO_CONFIG } from './trio-config'

/**
 * Decides whether the host should add something to a chat, and what.
 *
 *   1. Free checks: is it even the host's turn?
 *   2. The usual model reads the room: what is happening, and is there something to say?
 *   3. The code weighs that against how recently and how much it spoke. A great line always gets through.
 *   4. A better writer writes the line.
 *   5. Someone who hasn't seen the reasoning reads the line cold. If it makes no sense, it is written again once, or not sent.
 *
 * Runs after the sender's message is delivered, so nobody waits for it.
 */

export interface ChatMessage {
    id: string
    content: string
    sender_id: string
    is_ai_generated: boolean
    created_at?: string
}

const HOUR = 60 * 60 * 1000
const at = (m?: ChatMessage) => (m?.created_at ? new Date(m.created_at).getTime() : NaN)

type Config = ReturnType<typeof getCognitiveConfig>

export const messagesSinceHost = (messages: ChatMessage[]) => {
    const last = messages.map(m => m.is_ai_generated).lastIndexOf(true)
    return messages.length - 1 - last
}

/** Free check, oldest message first. No AI is called unless this says yes. */
export function worthALook(messages: ChatMessage[]): boolean {
    const last = messages.at(-1)
    if (!last || last.is_ai_generated) return false
    const people = new Set(messages.filter(m => !m.is_ai_generated).map(m => m.sender_id))
    // Before both have said something, it only looks if someone turns to it by name
    return people.size >= 2 || /\bkintsu\s*[,?:]|^\W*(hey |hi |ok )?kintsu (what|who|how|why|can|could|do|are|help|give|tell|should)\b/i.test(last.content)
}

/**
 * How much a line's worth is discounted or raised. Kintsu holds back when it has just spoken or talks a lot,
 * and gets a small push after a long silence. Nothing here forbids it to speak.
 */
export function weight(config: Config, moment: Moment, messages: ChatMessage[], spokenToday: string[]): number {
    const since = messagesSinceHost(messages)
    const lastSpoke = at(messages.findLast(m => m.is_ai_generated))
    const freshStart = at(messages.at(-1)) - lastSpoke > config.FRESH_START_HOURS * HOUR

    let justSpoke = freshStart ? 1 : config.JUST_SPOKE[since - 1] ?? 1
    if (config.SPEAKS[moment]?.now) justSpoke = (1 + justSpoke) / 2

    const recent = messages.slice(1).slice(-12) // its introduction doesn't count
    const talksALot = !freshStart && recent.filter(m => m.is_ai_generated).length / Math.max(6, recent.length) > config.TALKS_A_LOT.share
    return justSpoke
        * (since > config.LONG_SILENCE.after ? config.LONG_SILENCE.times : 1)
        * (talksALot ? config.TALKS_A_LOT.times : 1)
        * (spokenToday.includes(moment) ? config.SAME_AGAIN : 1)
}

/** The code has the last word on whether Kintsu speaks. `spokenToday` lists the moments it spoke in during the last day. */
export function maySpeak(config: Config, moment: Moment, worth: number, messages: ChatMessage[], spokenToday: string[]): boolean {
    if (moment === 'asked') {
        // Always answered, also right after it spoke. The AI sometimes takes a question to the other person as one for
        // itself, so its name must be in it, or it must have been part of the last few messages.
        return /\bkintsu\b/i.test(messages.at(-1)!.content) || messages.slice(-3).some(m => m.is_ai_generated)
    }
    const when = config.SPEAKS[moment]
    if (!when) return false
    if (new Set(messages.filter(m => !m.is_ai_generated).map(m => m.sender_id)).size < 2) return false
    return worth * weight(config, moment, messages, spokenToday) >= when.from - 0.001
}

const DECISION = {
    type: 'object',
    properties: {
        read: { type: 'string' },
        going: { type: 'integer' },
        moment: { type: 'string', enum: [...MOMENTS] },
        options: { type: 'array', items: { type: 'string' } },
        line: { type: 'string' },
        worth: { type: 'integer' },
    },
    required: ['read', 'going', 'moment', 'options', 'line', 'worth'],
}
interface Decision { read: string; going: number; moment: Moment; options: string[]; line: string; worth: number }

/** Counted, not guessed, so the AI doesn't call a chat one-sided over one short answer. */
export function describeBalance(messages: ChatMessage[], names: Map<string, string>): string {
    const recent = messages.filter(m => !m.is_ai_generated).slice(-12)
    /** How long someone usually takes to answer the other: the middle one of their times. */
    const answersIn = (id: string) => {
        const waits = recent.flatMap((m, i) => (i && m.sender_id === id && recent[i - 1].sender_id !== id ? [at(m) - at(recent[i - 1])] : [])).filter(ms => ms >= 0).sort((a, b) => a - b)
        return waits.length ? ` Usually answers within ${howLong(waits[Math.floor(waits.length / 2)])}.` : ''
    }
    return [...names].map(([id, name]) => {
        const said = recent.filter(m => m.sender_id === id)
        const words = said.reduce((n, m) => n + m.content.trim().split(/\s+/).length, 0)
        const questions = said.reduce((n, m) => n + (m.content.match(/[?؟]/g) || []).length, 0)
        return `${name}: ${said.length} messages, about ${said.length ? Math.round(words / said.length) : 0} words each, ${questions} questions asked.${answersIn(id)}`
    }).join('\n')
}

const CHECK = {
    type: 'object',
    properties: {
        parts: { type: 'array', items: { type: 'object', properties: { piece: { type: 'string' }, says: { type: 'string' }, fits: { type: 'string' } }, required: ['piece', 'says', 'fits'] } },
        problem: { type: 'string' },
        ok: { type: 'boolean' },
    },
    required: ['parts', 'problem', 'ok'],
}

/**
 * Reads a line the way the two people will, without knowing what the writer meant.
 * It looks for sense, never for particular words: every piece has to say something and fit the chat.
 */
export async function readCold(people: string, chat: string, line: string) {
    return askAIJson<{ parts: { piece: string; says: string; fits: string }[]; problem: string; ok: boolean }>({
        prompt: await loadPrompt('check.md', { PROFILES: people, MESSAGES: chat, LINE: line }),
        schema: CHECK, model: BETTER_WRITER, logPrefix: '[host, checking]',
    })
}

/** "4 minutes", "3 hours", "2 days" */
export const howLong = (ms: number) => {
    if (ms < 1.5 * HOUR) return ms < 90_000 ? '1 minute' : `${Math.round(ms / 60_000)} minutes`
    const hours = Math.round(ms / HOUR)
    return hours < 36 ? `${hours} hours` : `${Math.round(hours / 24)} days`
}
const when = (time: number) => new Date(time).toLocaleString('en-US', { weekday: 'long', month: 'long', day: 'numeric', hour: 'numeric', minute: '2-digit', timeZone: process.env.TIME_ZONE || undefined })

/** The chat as text. Long pauses are shown, because "see you Thursday" means nothing without knowing when it was said. */
export const writeOut = (messages: ChatMessage[], names: Map<string, string>, dated = false) => messages
    .map((m, i) => {
        const pause = i ? at(m) - at(messages[i - 1]) : dated ? Infinity : 0
        const stamp = pause > HOUR ? `(${pause === Infinity ? '' : `${howLong(pause)} later, `}${when(at(m))})\n` : ''
        return `${stamp}${i + 1}. ${m.is_ai_generated ? 'Kintsu' : names.get(m.sender_id) || 'Someone'}: ${m.content.replace(/\[MEETUP_PLACES\][\s\S]*/, '(suggested places)')}`
    })
    .join('\n')

async function readChat(conversationId: string) {
    const { data } = await getAdminClient().from('messages').select('id, content, sender_id, is_ai_generated, created_at')
        .eq('conversation_id', conversationId).order('created_at', { ascending: false }).limit(30)
    return ((data as ChatMessage[]) || []).reverse()
}

async function readPeople(conversationId: string) {
    const db = getAdminClient()
    const { data: participants } = await db.from('participants').select('user_id').eq('conversation_id', conversationId)
    const { data } = await db.from('profiles').select(PROFILE_COLUMNS).in('id', (participants || []).map(p => p.user_id))
    const profiles = (data || []) as unknown as ProfileForAI[]
    return { count: profiles.length, people: profiles.map(describeProfile).join('\n\n'), names: new Map(profiles.map(p => [p.id, p.first_name || 'Someone'])) }
}

/** Notes what it considered, and posts the line if there is one and nobody has written in the meantime. */
async function noteAndPost(conversationId: string, messageId: string, thought: { category: string; content: string; worth: number; score: number; why: string }, line: string | null) {
    const db = getAdminClient()
    const id = crypto.randomUUID()
    const { error: logError } = await db.from('trio_thoughts').insert([{
        id, conversation_id: conversationId, trigger_message_id: messageId, system_type: 'system2', category: thought.category, content: thought.content || '(nothing)',
        base_score: thought.worth, motivation_score: Math.min(5, Math.max(1, Math.round(thought.score * 100) / 100)), evaluation_reasoning: thought.why, was_selected: false,
    }])
    if (logError) throw logError
    if (!line || (await readChat(conversationId)).at(-1)?.id !== messageId) return

    const { data: posted, error } = await db.from('messages').insert({
        conversation_id: conversationId, sender_id: process.env.NEXT_PUBLIC_TRIO_USER_ID, content: line, is_ai_generated: true,
        thought_id: id, thought_category: thought.category, motivation_score: thought.worth,
    }).select('id').single()
    if (error) throw error
    await db.from('trio_thoughts').update({ was_selected: true, articulated_message_id: posted?.id }).eq('id', id)
}

const outOfFive = (n: unknown) => Math.min(5, Math.max(1, Number(n) || 1))

export async function runHostWorkflow(conversationId: string, messageId: string): Promise<void> {
    try {
        await hostWorkflow(conversationId, messageId)
    } catch (err) {
        // Whatever goes wrong, the host stays quiet. It never posts something unchecked.
        console.error('[host] stayed quiet after an error:', err)
    }
}

async function hostWorkflow(conversationId: string, messageId: string) {
    const config = getCognitiveConfig()
    if (!process.env.NEXT_PUBLIC_TRIO_USER_ID) throw new Error('NEXT_PUBLIC_TRIO_USER_ID not set')

    // ── 1. Is there anything to look at? ──
    await new Promise(r => setTimeout(r, config.SETTLE_MS))
    const messages = await readChat(conversationId)
    if (messages.at(-1)?.id !== messageId || !worthALook(messages)) return
    const { count, people, names } = await readPeople(conversationId)
    if (count < 2) return
    const transcript = writeOut(messages.slice(-config.CONTEXT_MESSAGES), names)

    // ── 2. What is happening, and what would you say? ──
    const lastLine = messages.findLast(m => m.is_ai_generated)?.content.trim()
    const question = {
        systemPrompt: TRIO_CONFIG.SYSTEM_PROMPT,
        prompt: await loadPrompt('host.md', {
            PROFILES: people,
            MESSAGES: transcript,
            FACTS: `Lately:\n${describeBalance(messages, names)}\nYou last spoke ${messagesSinceHost(messages)} messages ago.\nIt is now ${when(Date.now())}.`,
            NOTE: lastLine?.endsWith('?') ? 'The last thing you said was a question. This time, don\'t ask one.' : '',
        }),
        schema: DECISION,
        logPrefix: '[host]',
    }
    let decision = await askAIJson<Decision>(question)

    // ── 3. Is that enough to speak? ──
    const { data: spoken } = await getAdminClient().from('trio_thoughts').select('category, created_at').eq('conversation_id', conversationId).eq('was_selected', true)
    const spokenToday = (spoken || []).filter(t => !t.created_at || Date.now() - new Date(t.created_at).getTime() < 24 * HOUR).map(t => t.category)
    const enough = () => maySpeak(config, decision.moment, outOfFive(decision.worth), messages, spokenToday)
    let speak = enough()

    // ── 4 and 5. Write it well, then read it cold ──
    // The usual model looks at every message. The expensive one is only asked when there is something to say.
    const rejected: string[] = []
    if (speak && process.env.HOST_WRITER !== 'cheap') {
        for (let attempt = 0; attempt < 2; attempt++) {
            decision = await askAIJson<Decision>({
                ...question,
                prompt: question.prompt + rejected.map(why => `\n\nYou already tried this and it didn't work: ${why}. Write something different.`).join(''),
                model: BETTER_WRITER, logPrefix: '[host, writing]',
            })
            speak = enough() && Boolean(cleanHostMessage(decision.line))
            if (!speak) break
            const check = await readCold(people, transcript, decision.line)
            if (check.ok) break
            rejected.push(`"${decision.line}" (${check.problem})`)
            speak = false
        }
    }

    const worth = outOfFive(decision.worth)
    await noteAndPost(conversationId, messageId, {
        category: decision.moment, content: decision.line, worth, score: worth * weight(config, decision.moment, messages, spokenToday),
        why: `Going ${decision.going} of 5. ${decision.read}\nAlso considered: ${(decision.options || []).join(' / ')}${rejected.length ? `\nRejected: ${rejected.join(' ')}` : ''}`,
    }, speak ? cleanHostMessage(decision.line) : null)
}

const CHECK_IN = {
    type: 'object',
    properties: {
        dates: { type: 'string' },
        situation: { type: 'string', enum: ['after_plan', 'before_plan', 'open_plan', 'faded', 'let_go'] },
        line: { type: 'string' },
        worth: { type: 'integer' },
    },
    required: ['dates', 'situation', 'line', 'worth'],
}

/** Free check: has it been quiet long enough, and has Kintsu not come back already? */
export function timeToCheckIn(config: Config, messages: ChatMessage[], checkIns: { created_at?: string; was_selected: boolean }[], now: number): boolean {
    const quiet = now - at(messages.at(-1))
    if (!(quiet > config.CHECK_IN_AFTER_HOURS * HOUR) || quiet > config.CHECK_IN_UNTIL_DAYS * 24 * HOUR) return false
    const lastPerson = messages.findLast(m => !m.is_ai_generated)
    if (new Set(messages.filter(m => !m.is_ai_generated).map(m => m.sender_id)).size < 2) return false
    return checkIns.every(c => {
        const time = new Date(c.created_at || 0).getTime()
        // Once per silence. If it only looked and said nothing, it may look again later.
        return c.was_selected ? time < at(lastPerson) : now - time > config.CHECK_IN_AGAIN_HOURS * HOUR
    })
}

const checkingIn = new Set<string>()

/** A friend who comes back a day or two later: "so, did you two end up going?" Mostly it decides not to. */
export async function runCheckIn(conversationId: string, now = Date.now()): Promise<void> {
    if (checkingIn.has(conversationId)) return // both may open the app at the same moment
    checkingIn.add(conversationId)
    try {
        const messages = await readChat(conversationId)
        const last = messages.at(-1)
        if (!last) return
        const { data: checkIns } = await getAdminClient().from('trio_thoughts').select('created_at, was_selected').eq('conversation_id', conversationId).eq('category', 'check_in')
        if (!timeToCheckIn(getCognitiveConfig(), messages, checkIns || [], now)) return
        const { count, people, names } = await readPeople(conversationId)
        if (count < 2) return

        const transcript = writeOut(messages, names, true)
        const model = process.env.HOST_WRITER === 'cheap' ? undefined : BETTER_WRITER
        const idea = await askAIJson<{ dates: string; situation: string; line: string; worth: number }>({
            systemPrompt: TRIO_CONFIG.SYSTEM_PROMPT,
            prompt: await loadPrompt('check-in.md', { PROFILES: people, MESSAGES: transcript, NOW: when(now), AGO: howLong(now - at(last)) }),
            schema: CHECK_IN, model, logPrefix: '[check-in]',
        })
        const worth = outOfFive(idea.worth)
        let line = worth >= 3 && !['before_plan', 'let_go'].includes(idea.situation) ? cleanHostMessage(idea.line) : null
        let problem = ''
        if (line && model) {
            const check = await readCold(people, `${transcript}\n(${howLong(now - at(last))} later, ${when(now)})`, line)
            if (!check.ok) { problem = `\nRejected: ${check.problem}`; line = null }
        }
        await noteAndPost(conversationId, last.id, { category: 'check_in', content: idea.line, worth, score: worth, why: `${idea.situation}. ${idea.dates}${problem}` }, line)
    } catch (err) {
        console.error('[check-in] stayed quiet after an error:', err)
    } finally {
        checkingIn.delete(conversationId)
    }
}
