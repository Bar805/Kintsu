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
 */
dotenv.config({ path: '.env.local', quiet: true })
const HOST = 'host'
process.env.NEXT_PUBLIC_TRIO_USER_ID = HOST

const state = vi.hoisted(() => ({ db: null as any }))
vi.mock('@/lib/supabase-admin', () => ({ getAdminClient: () => state.db }))

import { getCognitiveConfig } from '@/lib/cognitive-config'
import { askAIJson } from '@/lib/ai'
import { runHostWorkflow } from '@/lib/host-workflow'
import { PRACTICE_PEOPLE } from '@/lib/practice'
import { describeProfile } from '@/lib/profile-context'
import { report, type Conversation } from './report'
import { SCENARIOS, sceneFor, type Scenario } from './scenarios'

const ROUNDS = Number(process.env.SIM_ROUNDS || 1)
const MESSAGES = Number(process.env.SIM_MESSAGES || 14)
const FOLDER = process.env.SIM_OUT || 'test conversations'
const say = console.log.bind(console)

// Without SIM_BRIDGE this uses the real AI and your key. With it, each question is left in a folder
// for someone else to answer (such as Claude agents), so a run costs nothing on the API.
const bridge = process.env.SIM_BRIDGE
let calls = 0
if (bridge) {
    process.env.ANTHROPIC_API_KEY = 'not used'
    fs.mkdirSync(bridge, { recursive: true })
    globalThis.fetch = (async (_url: any, init: any) => {
        const body = JSON.parse(init.body)
        const id = ++calls
        const role = body.output_config.format?.schema.properties.text ? 'people' : 'host'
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

async function converse(scenario: Scenario, round: number): Promise<Conversation> {
    const people = scenario.people.map((n, i) => ({ id: `p${i}`, ...PRACTICE_PEOPLE[n] }))
    const chat: Conversation = { name: scenario.name, hope: scenario.hope, round, lines: [], thoughts: [], errors: [] }
    state.db = createMemoryDb({
        messages: [{ id: 'm0', conversation_id: 'c', sender_id: HOST, is_ai_generated: true, content: `${people[0].first_name}, meet ${people[1].first_name}. I had a feeling you two would get on.` }],
        profiles: people, participants: people.map(p => ({ conversation_id: 'c', user_id: p.id })), trio_thoughts: [],
    })
    const messages = state.db.tables.messages as any[]
    const nameOf = (id: string) => people.find(p => p.id === id)?.first_name || 'Kintsu'
    console.error = (...args: any[]) => chat.errors.push(args.map(a => a instanceof Error ? a.message : String(a)).join(' '))

    let side: 0 | 1 = 0
    for (let i = 1; i <= MESSAGES; i++) {
        const me = people[side]
        try {
            const { text } = await askAIJson<{ text: string }>({
                fast: true, logPrefix: '[bot]',
                schema: { type: 'object', properties: { text: { type: 'string' } }, required: ['text'] },
                prompt: `You are ${me.first_name}, texting with ${people[1 - side].first_name}. A matchmaker called Kintsu introduced you and is also in the chat.

WHO YOU ARE:
${describeProfile(me as any)}

HOW THIS CONVERSATION GOES:
${sceneFor(scenario, side)}

SO FAR:
${messages.map(m => `${m.sender_id === me.id ? 'You' : nameOf(m.sender_id)}: ${m.content}`).join('\n')}

Write your next text. Sound like a real person on their phone: short, casual, sometimes only a few words. No emoji.
React to Kintsu the way a person would: pick it up if it is interesting, ignore it if it isn't.
Never describe the situation, just be in it.`,
            })
            const id = `m${messages.length}`
            messages.push({ id, conversation_id: 'c', sender_id: me.id, is_ai_generated: false, content: text })
            await runHostWorkflow('c', id)
        } catch (err) {
            chat.errors.push(err instanceof Error ? err.message : String(err))
            break
        }
        // People mostly take turns, and now and then send two in a row
        if (Math.random() > 0.15) side = side ? 0 : 1
    }

    chat.lines = messages.map(m => ({ id: m.id, who: nameOf(m.sender_id), text: m.content, host: m.is_ai_generated }))
    chat.thoughts = state.db.tables.trio_thoughts.map((t: any) => ({ after: t.trigger_message_id, moment: t.category, idea: t.content, score: t.motivation_score, why: t.evaluation_reasoning, said: t.was_selected }))
    return chat
}

it('conversations', async () => {
    if (!process.env.ANTHROPIC_API_KEY) throw new Error('No Claude key found in .env.local')
    getCognitiveConfig().SETTLE_MS = 0
    console.log = () => { }
    console.warn = () => { }

    const only = (process.env.SIM_ONLY || '').toLowerCase()
    const list = SCENARIOS.filter(s => !only || only.split('|').some(o => s.name.toLowerCase().includes(o)))
    fs.mkdirSync(FOLDER, { recursive: true })
    const file = path.join(FOLDER, `Kintsu conversations ${new Date().toISOString().slice(0, 16).replace('T', ' ').replace(':', '.')}`)
    const chats: Conversation[] = []

    for (let round = 1; round <= ROUNDS; round++) for (const scenario of list) {
        say(`${chats.length + 1} of ${list.length * ROUNDS}: ${scenario.name}`)
        const chat = await converse(scenario, round)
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
