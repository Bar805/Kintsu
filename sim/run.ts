import fs from 'node:fs'
import path from 'node:path'
import dotenv from 'dotenv'
import { it, vi } from 'vitest'
import { createMemoryDb } from '../__tests__/mocks/memory-db'

/**
 * Bots talk to each other while the real host listens, using the real AI and the same code as the app.
 * The conversations live in memory only. Your database is never opened.
 *
 *   npm run sim              every situation once
 *   SIM_ROUNDS=3 npm run sim every situation three times
 *   SIM_ONLY=dry npm run sim only situations with "dry" in the name
 *   SIM_SILENCES=1 npm run sim chats that went quiet: does it come back? (see silences.ts)
 *   SIM_STORIES=1 npm run sim  sign-up: Kintsu's second question, and the introduction it writes (see stories.ts)
 *   SIM_OPENERS=1 npm run sim  the ideas for a first message
 *   SIM_INTROS=1 npm run sim  only the introductions
 *   SIM_MOMENTS=1 npm run sim single moments instead, each answered once (see moments.ts)
 */
dotenv.config({ path: '.env.local', quiet: true })
const HOST = 'host'
process.env.NEXT_PUBLIC_TRIO_USER_ID = HOST

const state = vi.hoisted(() => ({ db: null as any }))
vi.mock('@/lib/supabase-admin', () => ({ getAdminClient: () => state.db }))

vi.mock('@/utils/supabase/server', () => ({ createClient: async () => ({ ...state.db, auth: { getUser: async () => ({ data: { user: { id: 'p0' } } }) } }) }))

import { continueStory } from '@/app/actions/profile'
import { getCognitiveConfig } from '@/lib/cognitive-config'
import { askAIJson } from '@/lib/ai'
import { readCold, runCheckIn, runHostWorkflow, writeOut } from '@/lib/host-workflow'
import { findMatch } from '@/lib/find-match'
import { INTENTS, STORY_QUESTIONS } from '@/lib/profile-options'
import { GET as suggestions } from '@/app/api/suggestions/route'
import { PRACTICE_PEOPLE } from '@/lib/practice'
import { describeProfile } from '@/lib/profile-context'
import { report, type Conversation } from './report'
import { MOMENT_TESTS, TAUGHT_MOMENTS, type MomentTest } from './moments'
import { SILENCES } from './silences'
import { STORIES } from './stories'
import { UNSEEN, VERDICTS } from './verdicts'
import { SCENARIOS, sceneFor, type Scenario } from './scenarios'

const ROUNDS = Number(process.env.SIM_ROUNDS || 1)
const MESSAGES = Number(process.env.SIM_MESSAGES || 14)
const FOLDER = process.env.SIM_OUT || 'test conversations'
const say = console.log.bind(console)

// Without SIM_BRIDGE this uses the real AI and your key. With it, each question is left in a folder
// for someone else to answer (such as Claude agents), so a run costs nothing on the API.
const bridge = process.env.SIM_BRIDGE
let calls = 0
let turn: 'host' | 'first' | 'second' = 'host' // each has its own agent, so nobody knows what the others think
if (bridge) {
    process.env.ANTHROPIC_API_KEY = 'not used'
    fs.mkdirSync(bridge, { recursive: true })
    globalThis.fetch = (async (_url: any, init: any) => {
        const body = JSON.parse(init.body)
        const id = ++calls
        const role = turn === 'host' && body.model.includes('sonnet') ? 'writer' : turn
        const at = path.join(bridge, `${role}-${String(id).padStart(3, '0')}`)
        fs.writeFileSync(`${at}.tmp`, JSON.stringify({ id, system: body.system, prompt: body.messages[0].content, schema: body.output_config.format?.schema }))
        fs.renameSync(`${at}.tmp`, `${at}.ask`)
        while (!fs.existsSync(`${at}.answer`)) await new Promise(r => setTimeout(r, 200))
        return new Response(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: fs.readFileSync(`${at}.answer`, 'utf8') }] }))
    }) as typeof fetch
} else {
    const realFetch = globalThis.fetch
    globalThis.fetch = (async (url: any, init: any) => { calls++; return realFetch(url, init) }) as typeof fetch
}

/** The real matchmaking code writes the introduction, as it would in the app. */
async function introduce(people: any[]) {
    state.db = createMemoryDb({ profiles: people, participants: [], match_requests: [{ id: 'r', requester_id: 'p0', status: 'searching',
        conversation_history: [{ role: 'user', content: `${INTENTS.friend.opening} Someone easy to talk to.` }] }] })
    await findMatch('r', 'p1')
    const { intro_message, match_reason } = state.db.tables.match_requests[0]
    return { intro: intro_message || `${people[0].first_name}, ${people[1].first_name}. I had a feeling about this one.`, reason: match_reason || '' }
}

const speech = (messages: any[], nameOf: (id: string) => string, me: string) =>
    messages.map(m => `${m.sender_id === me ? 'You' : nameOf(m.sender_id)}: ${m.content}`).join('\n')

async function converse(scenario: Scenario, round: number): Promise<Conversation> {
    const people = scenario.people.map((n, i) => ({ id: `p${i}`, ...PRACTICE_PEOPLE[n] }))
    const chat: Conversation = { name: scenario.name, hope: scenario.hope, round, lines: [], thoughts: [], errors: [] }
    console.error = (...args: any[]) => chat.errors.push(args.map(a => a instanceof Error ? a.message : String(a)).join(' '))
    turn = 'host'
    const { intro, reason } = await introduce(people)
    state.db = createMemoryDb({
        messages: [{ id: 'm0', conversation_id: 'c', sender_id: HOST, is_ai_generated: true, content: intro }],
        profiles: people, participants: people.map(p => ({ conversation_id: 'c', user_id: p.id })), trio_thoughts: [],
    })
    const messages = state.db.tables.messages as any[]
    const nameOf = (id: string) => people.find(p => p.id === id)?.first_name || 'Kintsu'

    let side: 0 | 1 = 0
    let putDown = 0
    // It ends when both have put the phone down. If Kintsu says something after that, they get to look again.
    while (messages.length <= MESSAGES + 4 && putDown < 2) {
        const me = people[side], other = people[1 - side]
        const mine = messages.at(-1).sender_id === me.id
        try {
            turn = side ? 'second' : 'first'
            const { text } = await askAIJson<{ text: string }>({
                fast: true, logPrefix: '[bot]',
                schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
                prompt: `You are ${me.first_name}, on your phone, texting ${other.first_name}, who you have never met. Kintsu, an app with a bit of a mouth, introduced you and is in the chat too.

ABOUT YOU:
${describeProfile(me as any)}
${side && reason ? `\nWHAT KINTSU TOLD YOU ABOUT ${other.first_name.toUpperCase()} BEFOREHAND: ${reason}\n` : `\nKintsu told you nothing about ${other.first_name}, so don't say it did.\n`}
HOW YOU ARE TODAY:
${sceneFor(scenario, side)}

THE CHAT SO FAR:
${speech(messages, nameOf, me.id)}

${mine ? `Your own message is the last one. ${other.first_name} hasn't answered yet.` : ''}
Write ${me.first_name}'s next text, and only ${me.first_name}'s. Rules:
- Text like people really do on apps: one thought, often under ten words, lowercase is fine. Don't answer every point. Not every text has a question.
- You're an ordinary person, not a comedian. Most texts are plain, some are a bit clumsy. No clever comebacks in a row, no neat summaries of what the other one said.
- You start as strangers do: hi, a small question, a bit careful. It warms up only if it does.
- You don't list your hobbies. Things about you come up only when they fit.
- If Kintsu said something, react only if a real person would. Being unimpressed is fine. If it made you curious, go with it.
- Say goodbye at most once. When the chat is over for you, or you have nothing to say, leave the text empty.`,
            })
            if (!text.trim()) { putDown++; side = side ? 0 : 1; continue }
            putDown = 0
            const id = `m${messages.length}`
            messages.push({ id, conversation_id: 'c', sender_id: me.id, is_ai_generated: false, content: text.trim() })
            turn = 'host'
            await runHostWorkflow('c', id)
        } catch (err) {
            chat.errors.push(err instanceof Error ? err.message : String(err))
            break
        }
        side = side ? 0 : 1
    }
    return finish(chat, messages, nameOf)
}

function finish(chat: Conversation, messages: any[], nameOf: (id: string) => string) {
    chat.lines = messages.map(m => ({ id: m.id, who: nameOf(m.sender_id), text: m.content, host: m.is_ai_generated }))
    chat.thoughts = state.db.tables.trio_thoughts.map((t: any) => ({ after: t.trigger_message_id, moment: t.category, idea: t.content, score: t.motivation_score, why: t.evaluation_reasoning, said: t.was_selected }))
    return chat
}

/** One moment, answered once. Kintsu hasn't spoken in it before, apart from what is in the lines. */
async function oneMoment(test: MomentTest): Promise<Conversation> {
    const people = test.people.map((n, i) => ({ id: `p${i}`, ...PRACTICE_PEOPLE[n] }))
    const chat: Conversation = { name: test.name, hope: test.want, round: 1, lines: [], thoughts: [], errors: [] }
    console.error = (...args: any[]) => chat.errors.push(args.map(a => a instanceof Error ? a.message : String(a)).join(' '))
    const messages = test.lines.map(([who, content], i) => ({ id: `m${i}`, conversation_id: 'c', sender_id: who === 'k' ? HOST : `p${who}`, is_ai_generated: who === 'k', content }))
    state.db = createMemoryDb({ messages, profiles: people, participants: people.map(p => ({ conversation_id: 'c', user_id: p.id })), trio_thoughts: [] })
    await runHostWorkflow('c', messages.at(-1)!.id)
    return finish(chat, state.db.tables.messages, id => people.find(p => p.id === id)?.first_name || 'Kintsu')
}

it('conversations', async () => {
    if (!process.env.ANTHROPIC_API_KEY) throw new Error('No Claude key found in .env.local')
    getCognitiveConfig().SETTLE_MS = 0
    console.log = () => { }
    console.warn = () => { }

    const only = (process.env.SIM_ONLY || '').toLowerCase()
    if (process.env.SIM_STORIES) {
        for (const s of STORIES.filter(s => !only || s.said.toLowerCase().includes(only))) {
            const me = { id: 'p0', ...PRACTICE_PEOPLE[s.person], ai_summary: null }
            state.db = createMemoryDb({ profiles: [me] })
            const asked = [STORY_QUESTIONS[0] as string], said = [s.said]
            let summary: string | undefined
            for (;;) {
                turn = 'host'
                const next = await continueStory(said, asked)
                if (!next.question) { summary = next.summary; break }
                asked.push(next.question)
                turn = 'first'
                const { text } = await askAIJson<{ text: string }>({
                    fast: true, logPrefix: '[bot]', schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
                    prompt: `You are ${me.first_name}, joining an app on your phone and answering its questions.\n${describeProfile(me as any)}\nSomething true about you: ${s.life}\n\nSo far:\n${said.map((a, i) => `It asked: "${asked[i]}"\nYou: "${a}"`).join('\n')}\n\nNow it asks: "${next.question}"\nAnswer like an ordinary person typing on a phone: one or two plain sentences. Use what is true about you only if the question leads there, and otherwise make up something ordinary. If the question is confusing, or assumes something that isn't true of you, say so.`,
                })
                said.push(text)
            }
            say(asked.map((q, i) => `KINTSU  ${q}\n   them  ${said[i]}`).join('\n') + `\nINTRO   ${summary}\n`)
        }
        if (bridge) fs.writeFileSync(path.join(bridge, 'finished'), '')
        return
    }
    if (process.env.SIM_OPENERS) {
        for (const [a, b] of [[0, 2], [1, 4], [2, 3], [3, 5], [5, 1]]) {
            const people = [a, b].map((n, i) => ({ id: `p${i}`, ...PRACTICE_PEOPLE[n] }))
            state.db = createMemoryDb({ profiles: people, messages: [], participants: people.map(p => ({ conversation_id: 'c', user_id: p.id })) })
            const { suggestions: ideas } = await (await suggestions(new Request('http://x/api/suggestions?conversationId=c') as any)).json()
            say(`${people[0].first_name} to ${people[1].first_name} (${people[1].identity_chips.join(', ')})\n   ${ideas.join('\n   ')}\n`)
        }
        if (bridge) fs.writeFileSync(path.join(bridge, 'finished'), '')
        return
    }
    if (process.env.SIM_SILENCES) {
        const chats: Conversation[] = []
        for (const s of SILENCES) {
            const people = s.people.map((n, i) => ({ id: `p${i}`, ...PRACTICE_PEOPLE[n] }))
            const chat: Conversation = { name: s.name, hope: s.want, round: 1, lines: [], thoughts: [], errors: [] }
            console.error = (...args: any[]) => chat.errors.push(args.map(String).join(' '))
            const messages = s.chats.flatMap(c => c.lines.map(([who, content], i) => ({ who, content, created_at: new Date(new Date(c.at).getTime() + i * 60_000).toISOString() })))
                .map((m, i) => ({ id: `m${i}`, conversation_id: 'c', sender_id: m.who === 'k' ? HOST : `p${m.who}`, is_ai_generated: m.who === 'k', content: m.content, created_at: m.created_at }))
            state.db = createMemoryDb({ messages, profiles: people, participants: people.map(p => ({ conversation_id: 'c', user_id: p.id })), trio_thoughts: [] })
            await runCheckIn('c', new Date(s.now).getTime())
            chats.push(finish(chat, state.db.tables.messages, id => people.find(p => p.id === id)?.first_name || 'Kintsu'))
            const t = chat.thoughts[0]
            say(`${s.name}\n   want: ${s.want}\n   ${t?.said ? 'SAYS' : 'quiet'} (${t?.score}): ${t?.idea}\n   ${t?.why} ${chat.errors.join(' ')}\n`)
        }
        fs.mkdirSync(FOLDER, { recursive: true })
        fs.writeFileSync(path.join(FOLDER, 'silences.json'), JSON.stringify(chats, null, 1))
        if (bridge) fs.writeFileSync(path.join(bridge, 'finished'), '')
        return
    }
    if (process.env.SIM_INTROS) {
        for (const s of SCENARIOS) {
            const { intro, reason } = await introduce(s.people.map((n, i) => ({ id: `p${i}`, ...PRACTICE_PEOPLE[n] })))
            say(`Asked: ${reason}\nIntro: ${intro}\n`)
        }
        if (bridge) fs.writeFileSync(path.join(bridge, 'finished'), '')
        return
    }
    if (process.env.SIM_VERDICTS) {
        const rows = []
        for (const [name, set] of [['lines Bar judged', VERDICTS], ['unseen lines', UNSEEN]] as const) {
        let agreed = 0
        for (const v of set) {
            const test = [...TAUGHT_MOMENTS, ...MOMENT_TESTS].find(m => m.name === v.moment)!
            const people = test.people.map((n, i) => ({ id: `p${i}`, ...PRACTICE_PEOPLE[n] }))
            const lines = test.lines.map(([who, content], i) => ({ id: `m${i}`, sender_id: `p${who}`, is_ai_generated: who === 'k', content }))
            const check = await readCold(people.map(p => describeProfile(p as any)).join('\n\n'), writeOut(lines, new Map(people.map(p => [p.id, p.first_name]))), v.line)
            if (check.ok === v.good) agreed++
            rows.push({ ...v, check })
            say(`${check.ok === v.good ? 'same ' : 'DIFFERENT'} | should be ${v.good ? 'good' : 'bad'} | ${v.line.slice(0, 70)} | ${check.problem}`)
        }
        say(`== Agrees on ${agreed} of ${set.length} ${name}\n`)
        }
        fs.mkdirSync(FOLDER, { recursive: true })
        fs.writeFileSync(path.join(FOLDER, 'verdicts.json'), JSON.stringify(rows, null, 1))
        if (bridge) fs.writeFileSync(path.join(bridge, 'finished'), '')
        return
    }
    const all: readonly { name: string }[] = process.env.SIM_MOMENTS ? MOMENT_TESTS : SCENARIOS
    const list = all.filter(s => !only || only.split('|').some(o => s.name.toLowerCase().includes(o)))
    fs.mkdirSync(FOLDER, { recursive: true })
    const file = path.join(FOLDER, `Kintsu conversations ${new Date().toISOString().slice(0, 16).replace('T', ' ').replace(':', '.')}`)
    const chats: Conversation[] = []

    for (let round = 1; round <= ROUNDS; round++) for (const scenario of list) {
        say(`${chats.length + 1} of ${list.length * ROUNDS}: ${scenario.name}`)
        const chat = process.env.SIM_MOMENTS ? await oneMoment(scenario as MomentTest) : await converse(scenario as Scenario, round)
        chats.push(chat)
        say(`   Kintsu spoke ${chat.lines.slice(1).filter(l => l.host).length} times`)
        // Saved after each one, so stopping halfway loses nothing
        const note = `AI calls: ${calls}.`
        fs.writeFileSync(`${file}.html`, report(chats, note))
        fs.writeFileSync(`${file}.json`, JSON.stringify({ note, chats }, null, 1))
        fs.writeFileSync(path.join(FOLDER, 'latest.html'), report(chats, note))
    }
    if (bridge) fs.writeFileSync(path.join(bridge, 'finished'), '')
    say(`\nDone. Saved as "${file}.html"`)
})
