import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryDb, aiReplies } from '../mocks/memory-db'

const state = vi.hoisted(() => ({ db: null as any, background: [] as (() => Promise<void>)[] }))
vi.mock('@/lib/supabase-admin', () => ({ getAdminClient: () => state.db }))
vi.mock('@/utils/supabase/server', () => ({ createClient: async () => state.db }))
vi.mock('next/server', () => ({ after: (fn: any) => { state.background.push(fn) } }))

import { chatWithMatchmaker, getActiveMatchRequest, getPendingMatchForUser } from '@/app/actions/matchmaker'
import { findMatch } from '@/lib/find-match'

const person = (id: string, extra = {}) => ({ id, first_name: id, age: 27, identity_chips: ['Foodie'], sliders: { social_battery: 10 }, ...extra })
const PICK = { candidate: 1, matchReason: 'a\nb\nc', introMessage: 'Meet each other.' }

function setup(profiles: any[], request: any, ...replies: any[]) {
    state.background = []
    state.db = createMemoryDb({
        profiles, participants: [],
        match_requests: request ? [{ id: 'r', requester_id: 'alex', declined_user_ids: [], conversation_history: [], ...request }] : [],
    })
    const ai = aiReplies(...replies)
    vi.stubGlobal('fetch', ai.fetchMock)
    return ai
}
const saved = () => state.db.tables.match_requests[0]

beforeEach(() => {
    process.env.ANTHROPIC_API_KEY = 'k'
    process.env.AI_RETRY_MS = '0'
    process.env.MATCH_RETRY_MS = '0'
    process.env.NEXT_PUBLIC_TRIO_USER_ID = 'host'
    vi.spyOn(console, 'warn').mockImplementation(() => { })
    vi.spyOn(console, 'error').mockImplementation(() => { })
})

describe('the interview', () => {
    it('always finishes by the third reply, even if the AI wants to keep asking', async () => {
        const ai = setup([person('alex')], null, { reply: 'A?', enough: false }, { reply: 'B?', enough: false }, { reply: 'On it.', enough: false })
        const first = await chatWithMatchmaker('a friend')
        await chatWithMatchmaker('funny', first.requestId)
        expect(state.background).toHaveLength(0)
        const last = await chatWithMatchmaker('loves food', first.requestId)
        expect(last.readyToSearch).toBe(true)
        expect(saved().status).toBe('searching')
        expect(saved().conversation_history).toHaveLength(6)
        expect(state.background).toHaveLength(1)
        expect(ai.prompts[0]).toContain('recharges alone')
    })

    it('tries again when the AI is overloaded', async () => {
        setup([person('alex')], { status: 'chatting' }, 503, { reply: 'Tell me more?', enough: false })
        expect((await chatWithMatchmaker('hi', 'r')).reply).toBe('Tell me more?')
    })

    it.each([['garbage', ['not json']], ['backstage text', [{ reply: '{{topic}}', enough: false }, { reply: '{{topic}}', enough: false }]], ['an outage', [503, 503, 503]]])('says so on %s, and never makes up a question', async (_, replies) => {
        setup([person('alex')], { status: 'chatting' }, ...replies)
        const result = await chatWithMatchmaker('hi', 'r')
        expect(result).toMatchObject({ failed: true, reply: '', readyToSearch: false })
        expect(saved().conversation_history).toEqual([])
        expect(state.background).toHaveLength(0)
    })

    it('does not keep trying when the key or the credit is the problem', async () => {
        const ai = setup([person('alex')], { status: 'chatting' }, 401)
        expect((await chatWithMatchmaker('hi', 'r')).failed).toBe(true)
        expect(ai.prompts).toHaveLength(1)
    })

    it('does not start a second search for a request that is already running', async () => {
        setup([person('alex')], { status: 'searching' })
        expect((await chatWithMatchmaker('hi', 'r')).readyToSearch).toBe(true)
        expect(state.background).toHaveLength(0)
    })
})

describe('choosing a match', () => {
    const request = { status: 'searching', conversation_history: [{ role: 'user', content: 'a friend' }] }

    it('never offers the host, minors, unfinished profiles or people already declined', async () => {
        const ai = setup([
            person('alex'), person('host', { age: 99 }), person('kid', { age: 16 }),
            person('blank', { identity_chips: [] }), person('no'), person('maya', { sliders: { candor: 90 } }),
        ], { ...request, declined_user_ids: ['no'] }, PICK)
        await findMatch('r')
        expect(saved()).toMatchObject({ status: 'pending_approval', matched_user_id: 'maya' })
        expect(ai.prompts[0]).toContain('direct, says what they think')
        expect(ai.prompts[0]).toContain('recharges alone') // the person asking is considered too
        expect(ai.prompts[0]).not.toContain('#2')
    })

    it('says so when nobody fits, and the person sees it', async () => {
        setup([person('alex'), person('maya')], request, { ...PICK, candidate: 0 })
        await findMatch('r')
        expect((await getActiveMatchRequest())?.status).toBe('no_candidates')
    })

    it('waits and asks again when Google is busy', async () => {
        setup([person('alex'), person('maya')], request, 503, 503, 503, 503, 503, 503, PICK)
        await findMatch('r')
        expect(saved().matched_user_id).toBe('maya')
    })

    it('shows an error instead of searching forever', async () => {
        setup([person('alex'), person('maya')], request, ...Array(12).fill(503))
        await findMatch('r')
        expect(saved().status).toBe('error')
    })

    it('finds a date for a non-binary person among those who picked non-binary', async () => {
        const ai = setup([
            person('alex', { gender: 'Non-binary', looking_for: 'date:women+nonbinary' }),
            person('menonly', { gender: 'Female', looking_for: 'date:men' }),
            person('aman', { gender: 'Male', looking_for: 'date:everyone' }),
            person('unsaid', { gender: 'Prefer not to say', looking_for: 'date:everyone' }),
            person('maya', { gender: 'Female', looking_for: 'date:men+nonbinary' }),
        ], { ...request, conversation_history: [{ role: 'user', content: "I'm looking for a date. Someone kind" }] }, PICK)
        await findMatch('r')
        expect(saved().matched_user_id).toBe('maya')
        expect(ai.prompts[0]).not.toContain('#2')
    })

    it('only offers dates when both people said yes to each other', async () => {
        const ai = setup([
            person('alex', { gender: 'Male', looking_for: 'date:women' }),
            person('friendsonly', { gender: 'Female', looking_for: 'friend' }),
            person('likeswomen', { gender: 'Female', looking_for: 'date:women' }),
            person('aman', { gender: 'Male', looking_for: 'date:men' }),
            person('older', { gender: 'Female', looking_for: 'Someone to hike with' }),
            person('maya', { gender: 'Female', looking_for: 'date:men,friend' }),
        ], { ...request, conversation_history: [{ role: 'user', content: "I'm looking for a date. Someone kind" }] }, PICK)
        await findMatch('r')
        expect(saved().matched_user_id).toBe('maya')
        expect(ai.prompts[0]).not.toContain('#2')
    })
})

describe('introductions', () => {
    it('never shows the other person what was said to Kintsu in private', async () => {
        setup([person('alex'), person('sam')], null)
        state.db.tables.match_requests.push({ id: 'x', requester_id: 'sam', matched_user_id: 'alex', status: 'pending_approval', expires_at: '2999', match_reason: 'You both cook.', conversation_history: [{ role: 'user', content: "I'm looking for a friend. My last one betrayed me" }] })
        const intro = await getPendingMatchForUser()
        expect(intro).toMatchObject({ intent: 'friend', reason: 'You both cook.' })
        expect(JSON.stringify(intro)).not.toContain('betrayed')
    })
})
