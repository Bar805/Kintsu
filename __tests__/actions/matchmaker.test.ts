import { beforeEach, describe, expect, it, vi } from 'vitest'
import { createMemoryDb, geminiReplies } from '../mocks/memory-db'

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
    const ai = geminiReplies(...replies)
    vi.stubGlobal('fetch', ai.fetchMock)
    return ai
}
const saved = () => state.db.tables.match_requests[0]

beforeEach(() => {
    process.env.GOOGLE_API_KEY = 'k'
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

    it('switches to a backup model when the first is overloaded', async () => {
        setup([person('alex')], { status: 'chatting' }, 503, { reply: 'Tell me more?', enough: false })
        expect((await chatWithMatchmaker('hi', 'r')).reply).toBe('Tell me more?')
    })

    it.each([['garbage', ['not json', 'not json', 'not json']], ['an outage', [503, 503, 503, 503, 503, 503, 503, 503, 503]]])('carries on by itself through %s, and still starts the search', async (_, replies) => {
        setup([person('alex')], null, ...replies)
        const first = await chatWithMatchmaker('someone funny', undefined, 'friend')
        expect(first.reply).toContain('relax around')
        expect((await chatWithMatchmaker('calm people', first.requestId)).reply).toContain('rule someone out')
        expect((await chatWithMatchmaker('smokers', first.requestId)).readyToSearch).toBe(true)
        expect(saved().conversation_history).toHaveLength(6)
        expect(state.background).toHaveLength(1)
    })

    it('does not wait for a model that hangs', async () => {
        setup([person('alex')], { status: 'chatting' })
        const asked: string[] = []
        vi.stubGlobal('fetch', async (url: string) => {
            asked.push(url)
            if (asked.length === 1) return new Promise(() => { }) // never answers
            return { ok: true, text: async () => JSON.stringify({ candidates: [{ content: { parts: [{ text: '{"reply":"Tell me more?","enough":false}' }] } }] }) }
        })
        const started = Date.now()
        expect((await chatWithMatchmaker('hi', 'r')).reply).toBe('Tell me more?')
        expect(Date.now() - started).toBeLessThan(4000)
        expect(asked).toHaveLength(2)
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
