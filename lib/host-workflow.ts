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
 *   3. The code decides if that is enough to speak. In some moments it never is.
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
}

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

/** The code has the last word on whether Kintsu speaks. `spokenIn` lists the moments it already spoke in. */
export function maySpeak(speaks: ReturnType<typeof getCognitiveConfig>['SPEAKS'], moment: Moment, worth: number, messages: ChatMessage[], spokenIn: string[]): boolean {
    const when = speaks[moment]
    if (!when || worth < when.worth) return false
    const last = messages.at(-1)!
    const named = /\bkintsu\b/i.test(last.content)
    // The AI sometimes takes a question to the other person as one for itself
    if (moment === 'asked') return named || Boolean(messages.at(-2)?.is_ai_generated)
    if (new Set(messages.filter(m => !m.is_ai_generated).map(m => m.sender_id)).size < 2) return false
    if (when.once) return !spokenIn.includes(moment) && messagesSinceHost(messages) >= when.after
    return messagesSinceHost(messages) >= when.after + spokenIn.length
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
    return [...names].map(([id, name]) => {
        const said = recent.filter(m => m.sender_id === id)
        const words = said.reduce((n, m) => n + m.content.trim().split(/\s+/).length, 0)
        const questions = said.reduce((n, m) => n + (m.content.match(/[?؟]/g) || []).length, 0)
        return `${name}: ${said.length} messages, about ${said.length ? Math.round(words / said.length) : 0} words each, ${questions} questions asked.`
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

export const writeOut = (messages: ChatMessage[], names: Map<string, string>) => messages
    .map((m, i) => `${i + 1}. ${m.is_ai_generated ? 'Kintsu' : names.get(m.sender_id) || 'Someone'}: ${m.content.replace(/\[MEETUP_PLACES\][\s\S]*/, '(suggested places)')}`)
    .join('\n')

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
    const hostId = process.env.NEXT_PUBLIC_TRIO_USER_ID
    if (!hostId) throw new Error('NEXT_PUBLIC_TRIO_USER_ID not set')
    const db = getAdminClient()

    const recentMessages = async (): Promise<ChatMessage[]> => {
        const { data } = await db
            .from('messages')
            .select('id, content, sender_id, is_ai_generated')
            .eq('conversation_id', conversationId)
            .order('created_at', { ascending: false })
            .limit(30)
        return ((data as ChatMessage[]) || []).reverse()
    }

    // ── 1. Is it the host's turn? ──
    await new Promise(r => setTimeout(r, config.SETTLE_MS))
    const messages = await recentMessages()
    if (messages.at(-1)?.id !== messageId) return
    if (!worthALook(messages)) return

    const { data: participants } = await db.from('participants').select('user_id').eq('conversation_id', conversationId)
    const { data: profileRows } = await db.from('profiles').select(PROFILE_COLUMNS)
        .in('id', (participants || []).map(p => p.user_id))
    const profiles = (profileRows || []) as unknown as ProfileForAI[]
    if (profiles.length < 2) return

    const names = new Map(profiles.map(p => [p.id, p.first_name || 'Someone']))
    const transcript = writeOut(messages.slice(-config.CONTEXT_MESSAGES), names)

    // ── 2. What is happening, and what would you say? ──
    const lastLine = messages.filter(m => m.is_ai_generated).at(-1)?.content.trim()
    const people = profiles.map(describeProfile).join('\n\n')
    const question = {
        systemPrompt: TRIO_CONFIG.SYSTEM_PROMPT,
        prompt: await loadPrompt('host.md', {
            PROFILES: people,
            MESSAGES: transcript,
            FACTS: `Lately:\n${describeBalance(messages, names)}\nToday is ${new Date().toLocaleDateString('en-US', { weekday: 'long' })}.`,
            NOTE: lastLine?.endsWith('?') ? 'The last thing you said was a question. This time, don\'t ask one.' : '',
        }),
        schema: DECISION,
        logPrefix: '[host]',
    }
    let decision = await askAIJson<Decision>(question)

    // ── 3. Is that enough to speak? ──
    const { data: spoken } = await db.from('trio_thoughts').select('category').eq('conversation_id', conversationId).eq('was_selected', true)
    const grade = () => Math.min(5, Math.max(1, Number(decision.worth) || 1))
    const enough = () => maySpeak(config.SPEAKS, decision.moment, grade(), messages, (spoken || []).map(t => t.category))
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
    const worth = grade()
    const thoughtId = crypto.randomUUID()

    // Kept for tuning: what it considered saying, and why it did or didn't.
    const { error: logError } = await db.from('trio_thoughts').insert([{
        id: thoughtId,
        conversation_id: conversationId,
        trigger_message_id: messageId,
        system_type: 'system2',
        category: decision.moment,
        content: decision.line || '(nothing)',
        motivation_score: worth,
        base_score: worth,
        evaluation_reasoning: `Going ${decision.going} of 5. ${decision.read}\nAlso considered: ${(decision.options || []).join(' / ')}${rejected.length ? `\nRejected: ${rejected.join(' ')}` : ''}`,
        was_selected: false,
    }])
    if (logError) throw logError

    const message = speak ? cleanHostMessage(decision.line) : null
    if (!message) return

    // Someone may have written in the meantime. If so, the moment has passed.
    if ((await recentMessages()).at(-1)?.id !== messageId) return

    const { data: posted, error } = await db.from('messages').insert({
        conversation_id: conversationId,
        sender_id: hostId,
        content: message,
        is_ai_generated: true,
        thought_id: thoughtId,
        thought_category: decision.moment,
        motivation_score: worth,
    }).select('id').single()
    if (error) throw error

    await db.from('trio_thoughts').update({ was_selected: true, articulated_message_id: posted?.id }).eq('id', thoughtId)
}
