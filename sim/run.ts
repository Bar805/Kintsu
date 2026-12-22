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
process.env.GEMINI_PATIENT = '1'
process.env.NEXT_PUBLIC_TRIO_USER_ID = HOST

const state = vi.hoisted(() => ({ db: null as any }))
vi.mock('@/lib/supabase-admin', () => ({ getAdminClient: () => state.db }))

import { getCognitiveConfig } from '@/lib/cognitive-config'
import { callGeminiJson } from '@/lib/gemini'
import { runHostWorkflow } from '@/lib/host-workflow'
import { PRACTICE_PEOPLE } from '@/lib/practice'
import { describeProfile } from '@/lib/profile-context'
import { report, type Conversation } from './report'
import { SCENARIOS, sceneFor, type Scenario } from './scenarios'

const ROUNDS = Number(process.env.SIM_ROUNDS || 1)
const MESSAGES = Number(process.env.SIM_MESSAGES || 14)
const FOLDER = process.env.SIM_OUT || 'test conversations'
const say = console.log.bind(console)

// ── Free accounts have limits. Wait out the per-minute one, and stop cleanly at the daily one. ──
let outOfQuota = ''
const answered: Record<string, number> = {}
const realFetch = globalThis.fetch
globalThis.fetch = (async (url: any, init: any) => {
    const model = String(url).match(/models\/([^:]+)/)?.[1] || 'other'
    for (let attempt = 0; ; attempt++) {
        if (outOfQuota) throw new Error(outOfQuota)
        const res = await realFetch(url, { ...init, signal: AbortSignal.timeout(45_000) })
        if (res.ok) { answered[model] = (answered[model] || 0) + 1; return res }
        const text = await res.text()
        const again = () => new Response(text, { status: res.status })
        if (res.status === 429 && (/PerDay/i.test(text) || attempt >= 4)) {
            outOfQuota = `Google's limit for ${model} was reached, so it stopped early.`
            return again()
        }
        if (res.status !== 429 && (res.status < 500 || attempt >= 2)) return again()
        const seconds = Math.min(65, Number(text.match(/"retryDelay":\s*"(\d+)/)?.[1] || 15) + 1)
        say(`   Google asked for a short break. Waiting ${seconds} seconds...`)
        await new Promise(r => setTimeout(r, seconds * 1000))
    }
}) as typeof fetch

async function converse(scenario: Scenario, round: number): Promise<Conversation> {
    const people = scenario.people.map((n, i) => ({ id: `p${i}`, ...PRACTICE_PEOPLE[n] }))
    const chat: Conversation = { name: scenario.name, hope: scenario.hope, round, lines: [], thoughts: [], errors: [] }
    state.db = createMemoryDb({
        messages: [{ id: 'm0', conversation_id: 'c', sender_id: HOST, is_ai_generated: true, content: `${people[0].first_name}, meet ${people[1].first_name}. I had a feeling you two would get on.` }],
        profiles: people, participants: people.map(p => ({ conversation_id: 'c', user_id: p.id })), trio_thoughts: [], interest_saliency: [],
    })
    const messages = state.db.tables.messages as any[]
    const nameOf = (id: string) => people.find(p => p.id === id)?.first_name || 'Kintsu'
    console.error = (...args: any[]) => chat.errors.push(args.map(a => a instanceof Error ? a.message : String(a)).join(' '))

    let side: 0 | 1 = 0
    for (let i = 1; i <= MESSAGES && !outOfQuota; i++) {
        const me = people[side]
        try {
            const { text } = await callGeminiJson<{ text: string }>({
                fast: true, temperature: 1, logPrefix: '[bot]',
                responseSchema: { type: 'OBJECT', properties: { text: { type: 'STRING' } }, required: ['text'] },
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
    chat.thoughts = state.db.tables.trio_thoughts.map((t: any) => ({ after: t.trigger_message_id, idea: t.content, score: t.motivation_score, why: t.evaluation_reasoning, said: t.was_selected }))
    return chat
}

it('conversations', async () => {
    if (!process.env.GOOGLE_API_KEY) throw new Error('No Google key found in .env.local')
    getCognitiveConfig().SETTLE_MS = 0
    console.log = () => { }
    console.warn = () => { }

    const only = (process.env.SIM_ONLY || '').toLowerCase()
    const list = SCENARIOS.filter(s => s.name.toLowerCase().includes(only))
    fs.mkdirSync(FOLDER, { recursive: true })
    const file = path.join(FOLDER, `Kintsu conversations ${new Date().toISOString().slice(0, 16).replace('T', ' ').replace(':', '.')}`)
    const chats: Conversation[] = []

    for (let round = 1; round <= ROUNDS; round++) for (const scenario of list) {
        if (outOfQuota) break
        say(`${chats.length + 1} of ${list.length * ROUNDS}: ${scenario.name}`)
        const chat = await converse(scenario, round)
        chats.push(chat)
        say(`   Kintsu spoke ${chat.lines.slice(1).filter(l => l.host).length} times`)
        // Saved after each one, so stopping halfway loses nothing
        const used = Object.entries(answered).map(([model, n]) => `${model} ${n}`).join(', ')
        const note = `${outOfQuota} AI calls: ${used || 'none'}.`.trim()
        fs.writeFileSync(`${file}.html`, report(chats, note))
        fs.writeFileSync(`${file}.json`, JSON.stringify({ note, chats }, null, 1))
        fs.writeFileSync(path.join(FOLDER, 'latest.html'), report(chats, note))
    }
    if (outOfQuota) say(`\n${outOfQuota}`)
    say(`\nDone. Saved as "${file}.html"`)
})
