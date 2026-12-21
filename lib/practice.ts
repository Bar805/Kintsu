import { getAdminClient } from './supabase-admin'
import { acceptMatch } from './accept-match'
import { callGeminiJson } from './gemini'
import { cleanHostMessage } from './host-voice'
import { PROFILE_COLUMNS, describeProfile, type ProfileForAI } from './profile-context'

/**
 * Practice people let one person try the whole app alone. They say yes, write back and agree to meet.
 * They exist only while developing on your own computer, and only after pressing "Add practice people".
 * Real accounts are never answered for: everything here checks PRACTICE_MARK first.
 */
export const practiceAllowed = () => process.env.NODE_ENV === 'development'
export const PRACTICE_MARK = '(practice)'
export const PRACTICE_EMAIL = '@practice.kintsu.invalid'

const wait = (ms: number) => new Promise<void>(r => setTimeout(r, Number(process.env.PRACTICE_WAIT_MS ?? ms)))

export const PRACTICE_PEOPLE = [
    { first_name: 'Tamar', age: 31, gender: 'Female', sliders: { energy: 78, curiosity: 85, structure: 25, candor: 70, feeling: 55 }, identity_chips: ['Street food', 'Night owl', 'Good host', 'Traveler'], ai_summary: 'Tamar knows which bar stools in south Tel Aviv have the best view of the kitchen. She plans nothing and somehow always gets a table.' },
    { first_name: 'Yoav', age: 34, gender: 'Male', sliders: { energy: 30, curiosity: 60, structure: 75, candor: 45, feeling: 40 }, identity_chips: ['Home cook', 'Bookworm', 'Dog person'], ai_summary: 'Yoav makes the same soup every Friday and changes one thing each time. He would rather have two people over than go to a party.' },
    { first_name: 'Noga', age: 28, gender: 'Female', sliders: { energy: 45, curiosity: 90, structure: 40, candor: 85, feeling: 75 }, identity_chips: ['Museums', 'Film buff', 'Deep talker', 'Cat person'], ai_summary: 'Noga will tell you what she really thought of the film, kindly, on the walk home. She is learning Portuguese for no practical reason.' },
    { first_name: 'Eitan', age: 36, gender: 'Male', sliders: { energy: 88, curiosity: 55, structure: 60, candor: 80, feeling: 30 }, identity_chips: ['Founder', 'Runner', 'Connector', 'Coffee snob'], ai_summary: 'Eitan left a big company to build software for small restaurants. He runs along the Yarkon at six and is annoyingly cheerful about it.' },
    { first_name: 'Shira', age: 33, gender: 'Female', sliders: { energy: 22, curiosity: 48, structure: 82, candor: 35, feeling: 80 }, identity_chips: ['Teacher', 'Plant parent', 'Good listener', 'Baker'], ai_summary: 'Shira teaches history to teenagers who pretend not to like it. She remembers what you said last time and brings cake.' },
    { first_name: 'Amit', age: 30, gender: 'Male', sliders: { energy: 62, curiosity: 74, structure: 18, candor: 58, feeling: 66 }, identity_chips: ['Music obsessive', 'Gamer', 'Beach person', 'Class clown'], ai_summary: 'Amit plays bass in a band that has been about to record an album for four years. He is good at chess and bad at admitting it.' },
].map(p => ({ ...p, looking_for: 'date:everyone,friend,work' }))

export async function practiceIds(): Promise<string[]> {
    if (!practiceAllowed()) return []
    const { data } = await getAdminClient().from('profiles').select('id').eq('last_name', PRACTICE_MARK)
    return (data || []).map(p => p.id)
}

/** After a match: if a practice person was asked, they say yes a few seconds later. */
export async function practiceAccept(requestId: string) {
    const practice = await practiceIds()
    if (!practice.length) return
    const { data } = await getAdminClient().from('match_requests').select('matched_user_id, status').eq('id', requestId).single()
    if (data?.status !== 'pending_approval' || !practice.includes(data.matched_user_id)) return
    await wait(9000) // long enough to see the "I've asked someone" screen
    await acceptMatch(requestId, data.matched_user_id)
}

/** The practice person in this conversation, if there is one. */
export async function practicePartner(conversationId: string, me: string): Promise<string | null> {
    const practice = await practiceIds()
    if (!practice.length) return null
    const { data } = await getAdminClient().from('participants').select('user_id').eq('conversation_id', conversationId)
    return data?.map(p => p.user_id).find(id => id !== me && practice.includes(id)) ?? null
}

/** Writes back as the practice person. Returns the new message's id, or null if there was nothing to answer. */
export async function practiceReply(conversationId: string, messageId: string, partnerId: string): Promise<string | null> {
    const db = getAdminClient()
    await wait(3000) // people often send two messages in a row
    const recent = async () => ((await db.from('messages').select('id, content, sender_id, is_ai_generated')
        .eq('conversation_id', conversationId).order('created_at', { ascending: false }).limit(16)).data || []).reverse()
    const messages = await recent()
    if (messages.at(-1)?.id !== messageId) return null

    const { data: people } = await db.from('profiles').select(PROFILE_COLUMNS).in('id', messages.map(m => m.sender_id).concat(partnerId))
    const profiles = (people || []) as unknown as ProfileForAI[]
    const me = profiles.find(p => p.id === partnerId)
    if (!me) return null

    const { text } = await callGeminiJson<{ text: string }>({
        fast: true,
        logPrefix: '[practice]',
        temperature: 1,
        responseSchema: { type: 'OBJECT', properties: { text: { type: 'STRING' } }, required: ['text'] },
        prompt: `You are ${me.first_name}, texting with someone a mutual friend (Kintsu) just introduced you to.

WHO YOU ARE:
${describeProfile(me)}

THE CONVERSATION:
${messages.map(m => `${m.sender_id === partnerId ? 'You' : m.is_ai_generated ? 'Kintsu' : profiles.find(p => p.id === m.sender_id)?.first_name || 'Them'}: ${m.content.replace(/\[MEETUP_PLACES\][\s\S]*/, '')}`).join('\n')}

Write your next text. Sound like a real person on their phone: usually one short sentence, sometimes just a few words.
Answer what they said. Ask something back only some of the time. Have opinions. Go easy on exclamation marks, emoji and compliments.`,
    })
    const content = cleanHostMessage(text)
    if (!content || (await recent()).at(-1)?.id !== messageId) return null

    const { data: conversation } = await db.from('conversations').select('user_ids_who_messaged').eq('id', conversationId).single()
    const { data: sent } = await db.from('messages').insert({ conversation_id: conversationId, sender_id: partnerId, content, is_ai_generated: false }).select('id').single()
    await db.from('conversations').update({
        user_ids_who_messaged: [...new Set([...(conversation?.user_ids_who_messaged || []), partnerId])],
        last_message_sender_id: partnerId,
        timer_expires_at: null,
    }).eq('id', conversationId)
    return sent?.id ?? null
}

export const practicePause = () => wait(4000)
