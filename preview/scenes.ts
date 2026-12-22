import { INTENTS } from '../lib/profile-options'
import { PRACTICE_MARK, PRACTICE_PEOPLE } from '../lib/practice'
import { HOST, fill } from './shims/db'

const HOUR = 36e5
const ago = (hours: number) => new Date(Date.now() - hours * HOUR).toISOString()
const ME = 'me'
const id = (name: string) => `practice-${name.toLowerCase()}`

const me = () => ({
    id: ME, first_name: 'Alex', full_name: 'Alex', age: 33, gender: 'Prefer not to say', looking_for: 'date:everyone,friend,work',
    sliders: { energy: 64, curiosity: 82, structure: 30, candor: 72, feeling: 48 }, identity_chips: ['Home cook', 'Night owl', 'Film buff', 'Deep talker'],
    ai_summary: 'Alex cooks for six when three are coming. Good company on a long walk, and better in an argument about films.',
})
const people = () => [me(), { id: HOST, first_name: 'Kintsu' }, ...PRACTICE_PEOPLE.map(p => ({ ...p, id: id(p.first_name), last_name: PRACTICE_MARK, full_name: p.first_name }))]

type Line = ['me' | 'them' | 'k', string]
function chat(name: string, hours: number, lines: Line[], more: Record<string, unknown> = {}) {
    const c = `chat-${name.toLowerCase()}`
    const wrote = [...new Set(lines.filter(([w]) => w !== 'k').map(([w]) => (w === 'me' ? ME : id(name))))]
    return {
        conversations: [{ id: c, created_at: ago(hours), is_active: true, timer_expires_at: wrote.length < 2 ? ago(hours - 24) : null, last_message_sender_id: null, interested_user_ids: [], meetup_suggested: false, meetup_trigger_after: null, user_ids_who_messaged: wrote, ...more }],
        participants: [ME, id(name)].map(user_id => ({ conversation_id: c, user_id, joined_at: ago(hours) })),
        messages: lines.map(([who, content], i) => ({ id: `${c}-${i}`, conversation_id: c, sender_id: who === 'k' ? HOST : who === 'me' ? ME : id(name), is_ai_generated: who === 'k', content, created_at: new Date(Date.now() - hours * HOUR + i * 60_000).toISOString() })),
    }
}
type Part = Partial<ReturnType<typeof chat>> & { match_requests?: Record<string, unknown>[] }
const join = (...parts: Part[]) => {
    const all: Record<string, any[]> = { profiles: people() }
    for (const p of parts) for (const [k, rows] of Object.entries(p)) all[k] = [...(all[k] || []), ...rows]
    return all
}
const request = (row: Record<string, unknown>): Part => ({
    match_requests: [{ id: 'request', declined_user_ids: [], created_at: ago(1), updated_at: ago(0), expires_at: ago(-21), conversation_history: [{ role: 'user', content: `${INTENTS.friend.opening} Someone easy to talk to, for a drink or a meal.` }], ...row }],
})

const NOGA: Line[] = [
    ['k', 'Alex, Noga. One of you is about to defend a terrible film.'],
    ['them', 'it’s me. it’s always me'],
    ['me', 'go on, which one'],
    ['them', 'the one with the talking dog. I cried. twice'],
    ['me', 'twice?? it’s eighty minutes long'],
    ['them', 'exactly. efficient'],
]
const PLACES = `You both said yes, so I can stop pretending I didn’t know. Two places where you can argue properly:\n\n[MEETUP_PLACES]${JSON.stringify([
    { name: 'Example Wine Bar', address: '12 Sample Street', category: 'bar', mapsQuery: 'wine bar' }, { name: 'Example Dumpling House', address: '40 Sample Avenue', category: 'restaurant', mapsQuery: 'dumplings' },
])}[/MEETUP_PLACES]`
const noga = (more = {}) => chat('Noga', 1, NOGA, more)

export interface Scene { key: string; label: string; open: () => string }
const scene = (key: string, label: string, path: string, tables: () => Record<string, any[]>, who: string | null = ME): Scene =>
    ({ key, label, open: () => { fill(tables(), who, key); return path } })

export const SCENES: { group: string; scenes: Scene[] }[] = [
    { group: 'Joining', scenes: [
        scene('welcome', 'First screen', '/', () => join(), null),
        scene('sign-up', 'Sign-up', '/dashboard/profile', () => { const t = join(); t.profiles.push({ id: 'new' }); return t }, 'new'),
    ] },
    { group: 'Being introduced', scenes: [
        scene('home', 'Home, nothing yet', '/dashboard', () => join()),
        scene('many-chats', 'Home, with several chats', '/dashboard', () => join(
            noga(), chat('Tamar', 3, [['k', 'Alex, Tamar. One of you has never once arrived hungry and left hungry.']]),
            chat('Eitan', 20.6, [['k', 'Alex, Eitan. Only one of you will enjoy the hour this starts.'], ['them', 'morning person here. be gentle']]),
            chat('Amit', 15, [['k', 'Alex, Amit. I give it four messages before somebody mentions a drummer.'], ['them', 'it’s always the drummer'], ['me', 'three messages. impressive']]),
            chat('Yoav', 18, [['k', 'Yoav, Alex. I’d like to be there when the two of you share one kitchen.'], ['me', 'do you salt the water or are you a monster'], ['them', 'like the sea. obviously']]),
            chat('Shira', 30, [['k', 'Alex, Shira. Somebody bring cake.'], ['me', 'hi Shira, I vote you']], { is_active: false }))),
        scene('asked-someone', 'Kintsu asked someone', '/dashboard', () => join(noga(), request({ requester_id: ME, status: 'pending_approval', matched_user_id: id('Tamar') }))),
        scene('nobody-found', 'Nobody fits', '/dashboard', () => join(noga(), request({ requester_id: ME, status: 'no_candidates' }))),
        scene('someone-asks', 'Someone wants to meet you', '/dashboard', () => join(noga(), request({ requester_id: id('Yoav'), status: 'pending_approval', matched_user_id: ME, match_reason: 'You’d both rather have four people at a table than forty in a room, and you’d both be the one cooking.', intro_message: 'Yoav, Alex. I’d like to be there when the two of you share one kitchen.' }))),
    ] },
    { group: 'In a chat', scenes: [
        scene('new-chat', 'New chat, 24 hours running', '/dashboard?conversationId=chat-tamar', () => join(chat('Tamar', 1, [['k', 'Alex, Tamar. One of you has never once arrived hungry and left hungry.']]))),
        scene('hours-left', 'New chat, 3 hours left', '/dashboard?conversationId=chat-tamar', () => join(chat('Tamar', 20.8, [['k', 'Alex, Tamar. One of you has never once arrived hungry and left hungry.']]))),
        scene('last-minute', 'New chat, last minute', '/dashboard?conversationId=chat-tamar', () => join(chat('Tamar', 23.99, [['k', 'Alex, Tamar. One of you has never once arrived hungry and left hungry.']]))),
        scene('said-hello', 'You wrote, they haven’t', '/dashboard?conversationId=chat-tamar', () => join(chat('Tamar', 6, [['k', 'Alex, Tamar. One of you has never once arrived hungry and left hungry.'], ['me', 'I have a feeling that’s you']]))),
        scene('would-you-meet', 'Going well: “I would”', '/dashboard?conversationId=chat-noga', () => join(noga())),
        scene('both-would', 'You both would', '/dashboard?conversationId=chat-noga', () => join(chat('Noga', 1, [...NOGA, ['k', PLACES]], { interested_user_ids: [ME, id('Noga')], meetup_suggested: true }))),
        scene('days-later', 'Quiet for three days', '/dashboard?conversationId=chat-eitan', () => join(chat('Eitan', 70, [['k', 'Alex, Eitan. Only one of you will enjoy the hour this starts.'], ['them', 'sunrise run tomorrow?'], ['me', 'absolutely not. coffee after, maybe'], ['them', 'deal. 8, the kiosk by the bridge'], ['me', 'ok. I’ll be the one not smiling']]))),
        scene('closed', 'One that closed', '/dashboard?conversationId=chat-shira', () => join(chat('Shira', 30, [['k', 'Alex, Shira. Somebody bring cake.'], ['me', 'hi Shira, I vote you']], { is_active: false }))),
    ] },
    { group: 'You', scenes: [scene('you', 'Your profile', '/dashboard/profile', () => join(noga()))] },
]
export const ALL = SCENES.flatMap(g => g.scenes)
