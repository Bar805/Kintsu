import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryDb, geminiReplies } from '../mocks/memory-db'

const state = vi.hoisted(() => ({ db: null as any }))
vi.mock('@/lib/supabase-admin', () => ({ getAdminClient: () => state.db }))

import { cleanHostMessage } from '@/lib/host-voice'
import { isHostsTurn, runHostWorkflow, similarity, toVector } from '@/lib/host-workflow'
import { COGNITIVE_CONFIG } from '@/lib/cognitive-config'
import { callGemini } from '@/lib/gemini'
import { describeProfile, interestsOf } from '@/lib/profile-context'
import { loadPrompt } from '@/lib/prompt-loader'
import fs from 'fs'

const msg = (id: string, sender: string, content = 'hey') =>
    ({ id, conversation_id: 'c', sender_id: sender, content, is_ai_generated: sender === 'host' })

const profiles = () => [
    { id: 'alex', first_name: 'Alex', age: 29, gender: 'Male', identity_chips: ['Foodie'], sliders: { social_battery: 90, risk: 50 } },
    { id: 'maya', first_name: 'Maya', age: 28, gender: 'Female', identity_chips: ['Coffee Snob'], interests: null },
]
const chat = [msg('1', 'host'), msg('2', 'alex'), msg('3', 'maya'), msg('4', 'alex'), msg('5', 'maya')]
const IDEA = { category: 'connection', content: 'PRIVATE NOTE both like food' }
const scored = (score: number) => [{ idea: 1, reasoning: 'why', score }, { idea: 2, reasoning: 'why', score: 1 }]

function setup(messages: any[], ...replies: any[]) {
    state.db = createMemoryDb({
        messages: [...messages], profiles: profiles(),
        participants: [{ conversation_id: 'c', user_id: 'alex' }, { conversation_id: 'c', user_id: 'maya' }],
        trio_thoughts: [], interest_saliency: [],
    })
    const ai = geminiReplies(...replies)
    vi.stubGlobal('fetch', ai.fetchMock)
    return { ai, posted: () => state.db.tables.messages.slice(messages.length).map((m: any) => m.content) }
}

beforeEach(() => {
    process.env.GOOGLE_API_KEY = 'k'
    process.env.NEXT_PUBLIC_TRIO_USER_ID = 'host'
    COGNITIVE_CONFIG.SETTLE_MS = 0
    vi.spyOn(console, 'warn').mockImplementation(() => { })
    vi.spyOn(console, 'error').mockImplementation(() => { })
})

describe('what the host is allowed to say', () => {
    it.each([
        "Okay real talk - {{User A's interest}} or {{User B's interest}}?",
        '{"score": 3, "reason": "conversation is flowing"}',
        '```json\n{"should_speak": false}\n```',
        'The conversation is flowing well, so I should stay silent.',
        'Kintsu will remain silent here.',
        'Reasoning: they both like hiking.',
        'They both mentioned hiking (MSG#4, INT#2).',
        'User A and User B both love jazz!',
        'x'.repeat(500),
        '',
    ])('blocks backstage text: %s', text => expect(cleanHostMessage(text)).toBeNull())

    it.each([
        ['Maya, ask him about the spreadsheet.', 'Maya, ask him about the spreadsheet.'],
        ['"You two both cook?"', 'You two both cook?'],
        ['Kintsu: You two both cook?', 'You two both cook?'],
        ['{"message": "You two both cook?"}', 'You two both cook?'],
        ['What was the score of the game last night?', 'What was the score of the game last night?'],
    ])('lets normal lines through: %s', (input, output) => expect(cleanHostMessage(input)).toBe(output))

    it('ignores the private thinking the AI model attaches to its answer', async () => {
        const { fetchMock } = geminiReplies({ parts: [{ text: 'let me think', thought: true }, { text: 'Hello' }] })
        vi.stubGlobal('fetch', fetchMock)
        expect(await callGemini({ prompt: 'x' })).toBe('Hello')
    })

    it('has no unfilled {{placeholders}} in the prompt that writes messages', async () => {
        expect(await loadPrompt('articulation.md', { THOUGHT_CONTENT: 'a', PROFILES: 'b', MESSAGES: 'c' })).not.toContain('{{')
        for (const file of fs.readdirSync('prompts/cognitive-workflow')) {
            const holes = fs.readFileSync(`prompts/cognitive-workflow/${file}`, 'utf8').match(/\{\{.*?\}\}/g) || []
            holes.forEach(h => expect(h).toMatch(/^\{\{[A-Z_]+\}\}$/))
        }
    })
})

describe('when the host may speak', () => {
    it('waits its turn, unless someone asks for it', () => {
        expect(isHostsTurn(chat, 4)).toBe('maybe')
        expect(isHostsTurn(chat.slice(0, 4), 4)).toBe('no')
        expect(isHostsTurn([msg('1', 'alex'), msg('2', 'alex'), msg('3', 'alex'), msg('4', 'alex')], 4)).toBe('no')
        expect(isHostsTurn([msg('1', 'host'), msg('2', 'alex', 'Kintsu, help')], 4)).toBe('asked')
        expect(isHostsTurn([msg('1', 'host'), msg('2', 'alex', 'what should we do kintsu')], 4)).toBe('asked')
        expect(isHostsTurn([msg('1', 'host'), msg('2', 'alex', 'Kintsu has good intuition')], 4)).toBe('maybe')
        expect(isHostsTurn([msg('1', 'host'), msg('2', 'alex', 'a trio of tacos')], 4)).toBe('no')
    })

    it('makes no AI calls when it is not its turn', async () => {
        const { ai, posted } = setup(chat.slice(0, 3))
        await runHostWorkflow('c', '3')
        expect(ai.prompts).toHaveLength(0)
        expect(posted()).toEqual([])
    })

    it('stays quiet when no idea is good enough', async () => {
        const { ai, posted } = setup(chat, IDEA, [IDEA], scored(3))
        await runHostWorkflow('c', '5')
        expect(posted()).toEqual([])
        expect(ai.prompts).toHaveLength(3)
        expect(state.db.tables.trio_thoughts).toHaveLength(2)
    })

    it('posts the finished line, never the private note', async () => {
        const { ai, posted } = setup(chat, IDEA, [IDEA], scored(5), { message: 'Maya, ask Alex about dumplings.' })
        await runHostWorkflow('c', '5')
        expect(posted()).toEqual(['Maya, ask Alex about dumplings.'])
        expect(ai.prompts.join()).toContain('Coffee Snob')
        expect(ai.prompts.join()).toContain('gets energy from people')
        expect(state.db.tables.trio_thoughts[0].was_selected).toBe(true)
    })

    it('says nothing if both attempts come back with backstage text', async () => {
        const { posted } = setup(chat, IDEA, [IDEA], scored(5), { message: '{{topic}}' }, { message: 'I should stay silent.' })
        await runHostWorkflow('c', '5')
        expect(posted()).toEqual([])
    })

    it('says nothing if the AI service is down', async () => {
        const { ai, posted } = setup(chat, 503, 503, 503, 503, 503, 503)
        await runHostWorkflow('c', '5')
        await vi.waitFor(() => expect(ai.prompts).toHaveLength(6)) // let the parallel call finish too
        expect(posted()).toEqual([])
    })

    it('drops the thought if someone has written since', async () => {
        const { ai } = setup([...chat, msg('6', 'alex')])
        await runHostWorkflow('c', '5')
        expect(ai.prompts).toHaveLength(0)
    })
})

describe('knowing people', () => {
    it('uses the tags picked at sign-up and puts the sliders into words', () => {
        const [alex] = profiles()
        expect(interestsOf(alex)).toEqual(['Foodie'])
        expect(describeProfile(alex)).toContain('strongly: gets energy from people')
        expect(describeProfile(alex)).not.toContain('risk')
    })

    it('reads vectors the way the database sends them', () => {
        expect(similarity([1, 0], toVector('[1,0]'))).toBe(1)
    })
})
