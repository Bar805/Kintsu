import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryDb, aiReplies } from '../mocks/memory-db'

const state = vi.hoisted(() => ({ db: null as any }))
vi.mock('@/lib/supabase-admin', () => ({ getAdminClient: () => state.db }))

import { cleanHostMessage } from '@/lib/host-voice'
import { isHostsTurn, runHostWorkflow } from '@/lib/host-workflow'
import { COGNITIVE_CONFIG } from '@/lib/cognitive-config'
import { askAI } from '@/lib/ai'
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
const says = (moment: string, worth: number, line = 'Maya, ask Alex about dumplings.') => ({ moment, worth, line, why: 'PRIVATE NOTE' })

function setup(messages: any[], ...replies: any[]) {
    state.db = createMemoryDb({
        messages: [...messages], profiles: profiles(),
        participants: [{ conversation_id: 'c', user_id: 'alex' }, { conversation_id: 'c', user_id: 'maya' }],
        trio_thoughts: [], interest_saliency: [],
    })
    const ai = aiReplies(...replies)
    vi.stubGlobal('fetch', ai.fetchMock)
    return { ai, posted: () => state.db.tables.messages.slice(messages.length).map((m: any) => m.content) }
}

beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = 'k'
    process.env.AI_RETRY_MS = '0'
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
        const { fetchMock } = aiReplies({ content: [{ type: 'thinking', thinking: 'let me think' }, { type: 'text', text: 'Hello' }] })
        vi.stubGlobal('fetch', fetchMock)
        expect(await askAI({ prompt: 'x' })).toBe('Hello')
    })

    it('has no unfilled {{placeholders}} in the prompt that writes messages', async () => {
        expect(await loadPrompt('host.md', { PROFILES: 'b', MESSAGES: 'c' })).not.toContain('{{')
        for (const file of fs.readdirSync('prompts/cognitive-workflow')) {
            const holes = fs.readFileSync(`prompts/cognitive-workflow/${file}`, 'utf8').match(/\{\{.*?\}\}/g) || []
            holes.forEach(h => expect(h).toMatch(/^\{\{[A-Z_]+\}\}$/))
        }
    })
})

describe('when the host may speak', () => {
    it('waits its turn, longer each time, and out of turn only looks if its name comes up', () => {
        const [intro, ...talk] = chat
        expect(isHostsTurn(chat, 4)).toBe('yes')
        expect(isHostsTurn(chat.slice(0, 4), 4)).toBe('no')
        expect(isHostsTurn([msg('1', 'alex'), msg('2', 'alex'), msg('3', 'alex'), msg('4', 'alex')], 4)).toBe('no')
        expect(isHostsTurn([intro, ...talk, msg('6', 'host'), ...talk], 4)).toBe('no')
        expect(isHostsTurn([intro, ...talk, msg('6', 'host'), ...talk, ...talk], 4)).toBe('yes')
        expect(isHostsTurn([intro, msg('2', 'alex', 'Kintsu, help')], 4)).toBe('if asked')
        expect(isHostsTurn([intro, msg('2', 'alex', 'a trio of tacos')], 4)).toBe('no')
    })

    it.each([['small_talk', false], ['stuck', false], ['asked', true]])('when only its name came up (%s), answers: %s', async (moment, speaks) => {
        const { posted } = setup([chat[0], msg('2', 'alex', 'Kintsu has good intuition')], says(moment, 5))
        await runHostWorkflow('c', '2')
        expect(posted()).toHaveLength(speaks ? 1 : 0)
    })

    it('makes no AI calls when it is not its turn', async () => {
        const { ai, posted } = setup(chat.slice(0, 3))
        await runHostWorkflow('c', '3')
        expect(ai.prompts).toHaveLength(0)
        expect(posted()).toEqual([])
    })

    it.each([
        ['small_talk', 3, true], ['small_talk', 2, false], ['stuck', 2, true], ['asked', 1, true],
        ['flowing', 4, false], ['flowing', 5, true], ['serious', 5, false], ['planning', 5, false], ['closing', 5, false],
    ])('in a %s moment with a line worth %i, speaks: %s', async (moment, worth, speaks) => {
        const { ai, posted } = setup(chat, says(moment, worth))
        await runHostWorkflow('c', '5')
        expect(posted()).toEqual(speaks ? ['Maya, ask Alex about dumplings.'] : [])
        expect(ai.prompts).toHaveLength(1)
        expect(state.db.tables.trio_thoughts).toMatchObject([{ category: moment, was_selected: speaks }])
    })

    it('knows who it is talking to', async () => {
        const { ai } = setup(chat, says('stuck', 5))
        await runHostWorkflow('c', '5')
        expect(ai.prompts[0]).toContain('Coffee Snob')
        expect(ai.prompts[0]).toContain('gets energy from people')
    })

    it('says nothing if the line has backstage text in it', async () => {
        const { posted } = setup(chat, says('stuck', 5, '{{topic}}'))
        await runHostWorkflow('c', '5')
        expect(posted()).toEqual([])
    })

    it('says nothing if the AI service is down', async () => {
        const { posted } = setup(chat, 503, 503, 503)
        await runHostWorkflow('c', '5')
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

})
