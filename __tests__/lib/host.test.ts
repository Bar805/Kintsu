import { getCognitiveConfig } from '@/lib/cognitive-config'
import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryDb, aiReplies } from '../mocks/memory-db'

const state = vi.hoisted(() => ({ db: null as any }))
vi.mock('@/lib/supabase-admin', () => ({ getAdminClient: () => state.db }))

import { cleanHostMessage } from '@/lib/host-voice'
import { describeBalance, maySpeak, runCheckIn, timeToCheckIn, weight, worthALook, runHostWorkflow } from '@/lib/host-workflow'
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
const says = (moment: string, worth: number, line = 'Maya, ask Alex about dumplings.') => ({ read: 'PRIVATE NOTE', going: 3, moment, options: ['PRIVATE A', 'PRIVATE B', line], line, worth })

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
    process.env.HOST_WRITER = 'cheap'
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
        expect(await loadPrompt('host.md', { PROFILES: 'b', MESSAGES: 'c', NOTE: '', FACTS: '' })).not.toContain('{{')
        for (const file of fs.readdirSync('prompts/cognitive-workflow')) {
            const holes = fs.readFileSync(`prompts/cognitive-workflow/${file}`, 'utf8').match(/\{\{.*?\}\}/g) || []
            holes.forEach(h => expect(h).toMatch(/^\{\{[A-Z_]+\}\}$/))
        }
    })
})

describe('when the host may speak', () => {
    it('looks once both have spoken, or when its name comes up', () => {
        const [intro, ...talk] = chat
        expect(worthALook(chat)).toBe(true)
        expect(worthALook([intro, talk[0]])).toBe(false)
        expect(worthALook([intro, msg('2', 'alex', 'Kintsu, help')])).toBe(true)
        expect(worthALook([intro, msg('2', 'alex', 'so kintsu had a feeling. what do you do?')])).toBe(false)
        expect(worthALook([...chat, msg('9', 'host')])).toBe(false)
    })

    const config = getCognitiveConfig()
    const talk = (n: number) => [msg('0', 'host'), ...Array.from({ length: n }, (_, i) => msg(String(i + 1), i % 2 ? 'maya' : 'alex'))]

    it.each([
        // A great line gets through at any time. An average one waits a little.
        ['flowing', 5, 2, [], true], ['flowing', 4, 2, [], false], ['flowing', 4, 3, [], true], ['flowing', 3, 4, [], false], ['flowing', 3, 5, [], true],
        ['small_talk', 3, 3, [], false], ['small_talk', 3, 4, [], true],
        // Moments that pass quickly are held back less
        ['planned', 3, 2, [], true], ['leaving_cold', 3, 2, [], true], ['stuck', 3, 2, [], false],
        // Doing the same again on the same day takes a lot
        ['planned', 4, 6, ['planned'], false], ['planned', 4, 6, ['flowing'], true],
        ['planning', 4, 9, [], false], ['planning', 5, 9, [], true],
        ['serious', 5, 9, [], false], ['leaving', 5, 9, [], false],
        ['small_talk', 5, 1, [], false], // only one of them has said anything
    ] as const)('%s, worth %i, %i messages after speaking, having spoken in %j: %s', (moment, worth, n, spoken, expected) => {
        expect(maySpeak(config, moment, worth, talk(n), [...spoken])).toBe(expected)
    })

    it('always answers a question, also right after it spoke', () => {
        const afterKintsu = [...chat, msg('6', 'host', 'Coffee and a walk.'), msg('7', 'alex', 'where though?')]
        expect(maySpeak(config, 'asked', 1, afterKintsu, ['asked', 'asked'])).toBe(true)
        expect(maySpeak(config, 'asked', 1, [...afterKintsu, msg('8', 'maya', 'yes where')], ['asked'])).toBe(true)
        expect(maySpeak(config, 'asked', 5, talk(6), [])).toBe(false) // nobody was talking to it
    })

    it('holds back when it talks a lot, speaks up after a long silence, and starts fresh after a pause', () => {
        expect(weight(config, 'flowing', talk(6), [])).toBe(1)
        expect(weight(config, 'flowing', talk(11), [])).toBeCloseTo(1.1)
        const chatty = [...talk(1), msg('a', 'host'), msg('b', 'maya'), msg('c', 'host'), msg('d', 'alex'), msg('e', 'host'), ...talk(5).slice(1)]
        expect(weight(config, 'flowing', chatty, [])).toBeLessThan(1)
        const timed = (hours: number) => [msg('0', 'host'), msg('1', 'alex'), msg('2', 'host'), msg('3', 'maya')].map((m, i) => ({ ...m, created_at: new Date(1e12 + (i === 3 ? hours * 3.6e6 : i)).toISOString() }))
        expect(weight(config, 'flowing', timed(0.1), [])).toBeLessThan(0.7)
        expect(weight(config, 'flowing', timed(9), [])).toBe(1)
    })

    it('makes no AI calls when it is not its turn', async () => {
        const { ai, posted } = setup(chat.slice(0, 2))
        await runHostWorkflow('c', '2')
        expect(ai.prompts).toHaveLength(0)
        expect(posted()).toEqual([])
    })

    it('says a good line, keeps its notes private, and remembers having spoken', async () => {
        const { ai, posted } = setup(chat, says('small_talk', 4))
        await runHostWorkflow('c', '5')
        expect(posted()).toEqual(['Maya, ask Alex about dumplings.'])
        expect(ai.prompts).toHaveLength(1)
        expect(state.db.tables.trio_thoughts).toMatchObject([{ category: 'small_talk', was_selected: true }])
    })

    it('only calls the writer when there is something to say, and a cold reader has the last word', async () => {
        delete process.env.HOST_WRITER
        const good = { parts: [], problem: '', ok: true }, bad = { parts: [], problem: 'Means nothing', ok: false }
        const run = async (...replies: any[]) => {
            const { ai, posted } = setup(chat, ...replies)
            await runHostWorkflow('c', '5')
            return { posted: posted(), models: ai.prompts.map(p => JSON.parse(p).model.split('-')[1]), prompts: ai.prompts }
        }
        expect((await run(says('planning', 4))).models).toEqual(['haiku'])
        expect(await run(says('small_talk', 4, 'Meh.'), says('small_talk', 4, 'Better.'), good)).toMatchObject({ posted: ['Better.'], models: ['haiku', 'sonnet', 'sonnet'] })
        const second = await run(says('small_talk', 4), says('small_talk', 4, 'You two have food.'), bad, says('small_talk', 4, 'Better.'), good)
        expect(second.posted).toEqual(['Better.'])
        expect(second.prompts[3]).toContain('Means nothing')
        expect((await run(says('small_talk', 4), says('small_talk', 4, 'A.'), bad, says('small_talk', 4, 'B.'), bad)).posted).toEqual([])
        process.env.HOST_WRITER = 'cheap'
    })

    it('counts who is carrying the chat', () => {
        const names = new Map([['alex', 'Alex'], ['maya', 'Maya']])
        expect(describeBalance([msg('1', 'host'), msg('2', 'alex', 'how are you? and where?'), msg('3', 'maya', 'fine')], names))
            .toBe('Alex: 1 messages, about 5 words each, 2 questions asked.\nMaya: 1 messages, about 1 words each, 0 questions asked.')
    })

    it('is told when things were said and how long people take to answer', async () => {
        const start = Date.now() - 5 * 3.6e6
        const minutes = [0, 1, 6, 186, 191]
        const { ai } = setup(chat.map((m, i) => ({ ...m, created_at: new Date(start + minutes[i] * 6e4).toISOString() })), says('stuck', 1))
        await runHostWorkflow('c', '5')
        expect(ai.prompts[0]).toContain('3 hours later')
        expect(ai.prompts[0]).toContain('Usually answers within 5 minutes')
        expect(ai.prompts[0]).toContain('It is now')
    })

    it('leaves planning to them', async () => {
        const { posted } = setup(chat, says('planning', 4))
        await runHostWorkflow('c', '5')
        expect(posted()).toEqual([])
    })

    it('does not ask two questions in a row', async () => {
        const { ai } = setup([msg('1', 'host', 'What do you cook?'), ...chat.slice(1)], says('stuck', 1))
        await runHostWorkflow('c', '5')
        expect(ai.prompts[0]).toContain('This time, don')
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

describe('coming back after a silence', () => {
    const NOW = Date.UTC(2026, 11, 24, 10)
    const hoursAgo = (h: number) => new Date(NOW - h * 3.6e6).toISOString()
    // Kintsu's line and one answer from each: far too few messages for the usual weighting, and still worth coming back to
    const quiet = (h: number) => [msg('1', 'host', 'The market on Tuesday?'), msg('2', 'alex', 'great'), msg('3', 'maya', 'see you there')].map(m => ({ ...m, created_at: hoursAgo(h) }))
    const idea = (situation: string, worth = 4) => ({ dates: 'x', situation, line: 'So, how was the market?', worth })
    const ok = { parts: [], problem: '', ok: true }
    beforeEach(() => { delete process.env.HOST_WRITER })
    afterEach(() => { process.env.HOST_WRITER = 'cheap' })

    it.each([[5, false], [30, true], [24 * 20, false]])('after %i hours looks: %s', (hours, looks) => {
        expect(timeToCheckIn(getCognitiveConfig(), quiet(hours), [], NOW)).toBe(looks)
    })

    it('comes back once per silence, and looks again later if it had nothing to say', () => {
        const check = (created_at: string, was_selected: boolean) => timeToCheckIn(getCognitiveConfig(), quiet(60), [{ created_at, was_selected }], NOW)
        expect(check(hoursAgo(30), true)).toBe(false)
        expect(check(hoursAgo(90), true)).toBe(true) // that was about an earlier silence
        expect(check(hoursAgo(3), false)).toBe(false)
        expect(check(hoursAgo(20), false)).toBe(true)
    })

    it('asks how it went, only two messages after it last spoke', async () => {
        const { ai, posted } = setup(quiet(40), idea('after_plan'), ok)
        await runCheckIn('c', NOW)
        expect(posted().at(-1)).toBe('So, how was the market?')
        expect(ai.prompts[0]).toContain('2 days ago')
    })

    it.each([['before_plan', 5], ['let_go', 5], ['faded', 2]])('leaves it when %s, worth %i', async (situation, worth) => {
        const { posted } = setup(quiet(40), idea(situation, worth), ok)
        await runCheckIn('c', NOW)
        expect(posted()).toEqual([])
        expect(state.db.tables.trio_thoughts).toHaveLength(1)
    })
})
