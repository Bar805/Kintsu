import { beforeEach, describe, expect, it, vi } from 'vitest'

/**
 * What Kintsu promises people, checked through the app's real code and a database in memory.
 * These come from the first version (spec/features). If one fails, the app broke a promise: fix the app.
 * Change a test here only when Bar has agreed to change the promise, and update spec/FEATURES.md with it.
 */
const jobs = vi.hoisted(() => [] as (() => unknown)[])
vi.mock('next/server', () => ({ after: (job: () => unknown) => { jobs.push(job) }, NextResponse: { json: (data: unknown, init?: ResponseInit) => new Response(JSON.stringify(data), init) } }))
vi.mock('@supabase/supabase-js', async () => ({ createClient: (await import('../preview/shims/db')).client && (() => db) }))
vi.mock('@/utils/supabase/server', () => ({ createClient: async () => db }))
vi.mock('@/lib/host-workflow', () => ({ runHostWorkflow: vi.fn() }))

import { client as db, fill, state } from '../preview/shims/db'
import { archiveExpiredConversations, getConversations, getMessages, getPartner, sendMessage } from '@/app/actions/chat'
import { getConversationMeta, markInterested } from '@/app/actions/chat-suggestions'
import { cancelRequest, getActiveMatchRequest, getPendingMatchForUser, respondToMatch } from '@/app/actions/matchmaker'
import { GET as suggestions } from '@/app/api/suggestions/route'
import { findMatch } from '@/lib/find-match'
import { runHostWorkflow } from '@/lib/host-workflow'

const HOST = 'host'
const inHours = (h: number) => new Date(Date.now() + h * 36e5).toISOString()
const person = (id: string, extra = {}) => ({ id, first_name: id, age: 30, gender: 'Female', identity_chips: ['Baker'], looking_for: 'friend', ...extra })
const as = <T,>(who: string, job: () => Promise<T>) => { state.me = who; return job() }
const finishJobs = async () => { while (jobs.length) await jobs.shift()!() }
const chat = () => state.tables.conversations[0]
const lines = () => state.tables.messages.map(m => m.content)

let asked: string[] = []
/** The AI answers in order. Google finds `places`. */
function world({ ai = [], places = [] }: { ai?: object[]; places?: string[] } = {}) {
    asked = []
    vi.stubGlobal('fetch', async (url: string, init: RequestInit) => {
        if (String(url).includes('places.googleapis')) {
            const name = places.shift()
            return new Response(JSON.stringify({ places: name ? [{ displayName: { text: name }, formattedAddress: '1 Street', googleMapsUri: 'https://maps', primaryType: 'cafe' }] : [] }))
        }
        asked.push(String(init.body))
        const answer = ai.shift()
        if (!answer) throw new Error('unexpected AI call')
        return new Response(JSON.stringify({ stop_reason: 'end_turn', content: [{ type: 'text', text: JSON.stringify(answer) }] }))
    })
}
const together = (extra = {}, messages: object[] = []) => fill({
    profiles: ['alex', 'maya', 'eve'].map(id => person(id)),
    conversations: [{ id: 'c', created_at: inHours(-1), is_active: true, timer_expires_at: inHours(23), user_ids_who_messaged: [], interested_user_ids: [], meetup_suggested: false, ...extra }],
    participants: ['alex', 'maya'].map(user_id => ({ conversation_id: 'c', user_id })),
    messages,
}, 'alex', '')
const request = (extra = {}) => ({ id: 'r', requester_id: 'alex', matched_user_id: 'maya', status: 'pending_approval', declined_user_ids: [], conversation_history: [], intro_message: 'Alex, Maya. Soup.', match_reason: 'Soup.', created_at: inHours(-1), updated_at: inHours(0), expires_at: inHours(23), ...extra })
const requested = (extra = {}, more = {}) => fill({ profiles: ['alex', 'maya', 'eve', 'noa'].map(id => person(id)), match_requests: [request(extra)], ...more }, 'maya', '')
const theRequest = () => state.tables.match_requests[0]

beforeEach(() => {
    jobs.length = 0
    Object.assign(process.env, { ANTHROPIC_API_KEY: 'k', GOOGLE_API_KEY: 'k', AI_RETRY_MS: '0', MATCH_RETRY_MS: '0', NEXT_PUBLIC_TRIO_USER_ID: HOST })
    vi.mocked(runHostWorkflow).mockClear()
    for (const m of ['log', 'warn', 'error'] as const) vi.spyOn(console, m).mockImplementation(() => { })
    world()
})

describe('the 24 hours', () => {
    it('start when the second person says yes, with Kintsu’s introduction already there', async () => {
        requested()
        const { conversationId } = await respondToMatch('r', true)
        const hours = (new Date(chat().timer_expires_at).getTime() - Date.now()) / 36e5
        expect(hours).toBeGreaterThan(23.9); expect(hours).toBeLessThanOrEqual(24)
        expect(state.tables.participants.map(p => p.user_id).sort()).toEqual(['alex', 'maya'])
        expect(state.tables.messages).toMatchObject([{ conversation_id: conversationId, sender_id: HOST, content: 'Alex, Maya. Soup.', is_ai_generated: true }])
    })
    it('stop only once both have written, however much one of them writes', async () => {
        together()
        await sendMessage('c', 'hi'); await sendMessage('c', 'hello?')
        expect(chat().timer_expires_at).not.toBeNull()
        await as('maya', () => sendMessage('c', 'hey'))
        expect(chat().timer_expires_at).toBeNull()
        expect([...chat().user_ids_who_messaged].sort()).toEqual(['alex', 'maya'])
    })
    it('close the chat when they run out. It can still be read, but not written in', async () => {
        together({ timer_expires_at: inHours(-0.01) }, [{ id: 'm', conversation_id: 'c', sender_id: 'alex', content: 'hi', created_at: inHours(-2) }])
        expect(await sendMessage('c', 'too late')).toBe(false) // even before anyone has reopened the app
        await archiveExpiredConversations()
        expect(chat().is_active).toBe(false)
        expect(await sendMessage('c', 'too late')).toBe(false)
        expect((await getMessages('c')).map(m => m.content)).toEqual(['hi'])
        expect(await getConversations()).toMatchObject([{ is_active: false }])
    })
    it('never close a chat that both have joined', async () => {
        together({ timer_expires_at: null, created_at: inHours(-500) })
        await archiveExpiredConversations()
        expect(chat().is_active).toBe(true)
    })
})

describe('the list of chats', () => {
    it('puts chats about to close first, then your turn, then the rest', async () => {
        const row = (id: string, extra = {}) => ({ id, created_at: inHours(-90), is_active: true, timer_expires_at: null, user_ids_who_messaged: ['alex', 'maya'], interested_user_ids: [], ...extra })
        const said = (c: string, who: string, h: number) => ({ id: `${c}${h}`, conversation_id: c, sender_id: who, content: 'hi', created_at: inHours(h) })
        together()
        Object.assign(state.tables, {
            conversations: [
                row('waiting-for-them', { timer_expires_at: inHours(1), user_ids_who_messaged: ['alex'] }), row('i-wrote-last'), row('they-wrote-last'),
                row('closes-tomorrow', { timer_expires_at: inHours(20), user_ids_who_messaged: [] }), row('closes-soon', { timer_expires_at: inHours(2), user_ids_who_messaged: ['maya'] }),
            ],
            messages: [said('waiting-for-them', 'alex', -23), said('i-wrote-last', 'alex', -1), said('they-wrote-last', 'maya', -9), said('they-wrote-last', HOST, -2), said('closes-tomorrow', HOST, -4), said('closes-soon', 'maya', -22)],
        })
        state.tables.participants = state.tables.conversations.flatMap(c => ['alex', 'maya'].map(user_id => ({ conversation_id: c.id, user_id })))
        const list = await as('alex', getConversations)
        expect(list.map(c => c.id)).toEqual(['closes-soon', 'closes-tomorrow', 'they-wrote-last', 'i-wrote-last', 'waiting-for-them'])
        expect(list.filter(c => c.your_turn).map(c => c.id)).toEqual(['closes-soon', 'they-wrote-last'])
    })
})

describe('writing', () => {
    it('saves when every message was sent, and lets Kintsu look afterwards without anyone waiting', async () => {
        together()
        expect(await sendMessage('c', 'hi')).toBe(true)
        expect(Date.now() - new Date(state.tables.messages[0].created_at).getTime()).toBeLessThan(5000)
        expect(runHostWorkflow).not.toHaveBeenCalled()
        await finishJobs()
        expect(runHostWorkflow).toHaveBeenCalledWith('c', state.tables.messages[0].id)
    })
    it('shuts out anyone who isn’t in the chat', async () => {
        together({}, [{ id: 'm', conversation_id: 'c', sender_id: 'alex', content: 'private', created_at: inHours(-1) }])
        state.me = 'eve'
        expect(await sendMessage('c', 'hi')).toBe(false)
        expect(await getMessages('c')).toEqual([])
        expect(await getPartner('c')).toBeNull()
        expect(await getConversations()).toEqual([])
        await expect(markInterested('c')).rejects.toThrow()
        expect((await suggestions(new Request('http://x/api/suggestions?conversationId=c') as never)).status).toBe(403)
        expect(lines()).toEqual(['private'])
    })
})

describe('“I would”', () => {
    it('stays secret until both have said it, and can be taken back', async () => {
        together({ timer_expires_at: null })
        expect(await markInterested('c')).toEqual({ interested: true })
        const seen = await as('maya', async () => JSON.stringify([await getConversations(), await getConversationMeta('c')]))
        expect(seen).toContain('"interested_user_ids":[]')
        expect(seen).toContain('"isInterested":false')
        expect(await as('alex', () => markInterested('c'))).toEqual({ interested: false })
        expect(chat().interested_user_ids).toEqual([])
        await finishJobs()
        expect(lines()).toEqual([])
    })
    it('brings two real places once both have said it, and only once', async () => {
        together({ timer_expires_at: null }, [{ id: 'm', conversation_id: 'c', sender_id: 'maya', content: 'how about Cafe Noa?', created_at: inHours(-1) }])
        world({ ai: [{ queries: ['Cafe Noa', 'bakery'], locationContext: '' }, { message: 'You both said yes.' }], places: ['Cafe Noa', 'The Bakery'] })
        await markInterested('c')
        await as('maya', () => markInterested('c'))
        await finishJobs()
        expect(lines()).toHaveLength(2)
        expect(lines()[1]).toMatch(/You both said yes\.[\s\S]*\[MEETUP_PLACES\].*Cafe Noa.*The Bakery/)
        expect(asked[0]).toContain('how about Cafe Noa?')
        expect(asked[0]).toContain('MUST use that exact place name') // a place they named comes first
        await as('maya', () => markInterested('c')); await as('maya', () => markInterested('c'))
        await finishJobs()
        expect(lines()).toHaveLength(2)
    })
    it('never leaves them in silence when no place is found, and never makes one up', async () => {
        together({ timer_expires_at: null })
        world({ ai: [{ queries: ['x', 'y'], locationContext: '' }] })
        await markInterested('c'); await as('maya', () => markInterested('c'))
        await finishJobs()
        expect(lines()).toHaveLength(1)
        expect(lines()[0]).toContain('You both said you would like to meet')
        expect(lines()[0]).not.toContain('MEETUP_PLACES')
    })
})

describe('being introduced', () => {
    it('opens one chat, even on a double tap', async () => {
        requested()
        await Promise.all([respondToMatch('r', true), respondToMatch('r', true)])
        expect(state.tables.conversations).toHaveLength(1)
    })
    it('lets only the person who was asked answer', async () => {
        requested()
        state.me = 'eve'
        expect((await respondToMatch('r', true)).success).toBe(false)
        expect((await respondToMatch('r', false)).success).toBe(false)
        expect(theRequest().status).toBe('pending_approval')
    })
    it('goes on to someone new after a no, never back to that person or to someone they already talk to', async () => {
        requested({}, { conversations: [{ id: 'old' }], participants: ['alex', 'eve'].map(user_id => ({ conversation_id: 'old', user_id })) })
        world({ ai: [{ candidate: 1, matchReason: 'Bread.', introMessage: 'Alex, Noa.' }] })
        await respondToMatch('r', false)
        expect(theRequest()).toMatchObject({ status: 'searching', declined_user_ids: ['maya'] })
        await finishJobs()
        expect(theRequest()).toMatchObject({ status: 'pending_approval', matched_user_id: 'noa' })
        expect(asked[0]).not.toContain('#2') // Noa was the only one left to choose from
    })
    it('refuses someone the AI made up', async () => {
        requested({ status: 'searching', matched_user_id: null })
        world({ ai: [{ candidate: 99, matchReason: '', introMessage: '' }] })
        await findMatch('r')
        expect(theRequest()).toMatchObject({ status: 'error', matched_user_id: null })
    })
    it('expires after 24 hours without an answer, for both sides', async () => {
        requested({ expires_at: inHours(-1) })
        expect(await getPendingMatchForUser()).toBeNull()
        expect(await as('alex', () => getActiveMatchRequest())).toBeNull()
        expect(theRequest().status).toBe('expired')
    })
    it('never searches forever: after five minutes it says so and can be tried again', async () => {
        requested({ status: 'searching', updated_at: inHours(-0.1) })
        expect(await as('alex', () => getActiveMatchRequest())).toMatchObject({ status: 'error' })
        expect(await cancelRequest('r')).toEqual({ success: true })
        expect(await getActiveMatchRequest()).toBeNull()
    })
})

it('nobody signed out can do anything', async () => {
    together()
    state.me = null
    expect(await sendMessage('c', 'x')).toBe(false)
    expect(await getConversations()).toEqual([])
    expect(await getActiveMatchRequest()).toBeNull()
    expect((await respondToMatch('r', true)).success).toBe(false)
    expect((await suggestions(new Request('http://x/api/suggestions?conversationId=c') as never)).status).toBe(401)
})
