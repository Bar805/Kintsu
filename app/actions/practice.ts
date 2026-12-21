'use server'

import { after } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { getAdminClient } from '@/lib/supabase-admin'
import { findMatch } from '@/lib/find-match'
import { INTENTS } from '@/lib/profile-options'
import { PRACTICE_EMAIL, PRACTICE_MARK, PRACTICE_PEOPLE, practiceAllowed, practiceIds } from '@/lib/practice'

type Result = { success: boolean; error?: string }

async function tester(): Promise<string> {
    if (!practiceAllowed()) throw new Error('Practice people are only for testing on your own computer')
    const { data: { user } } = await (await createClient()).auth.getUser()
    if (!user) throw new Error('Unauthorized')
    return user.id
}

export async function addPracticePeople(): Promise<Result> {
    await tester()
    const db = getAdminClient()
    if ((await practiceIds()).length) return { success: true }
    for (const person of PRACTICE_PEOPLE) {
        const { data, error } = await db.auth.admin.createUser({
            email: person.first_name.toLowerCase() + PRACTICE_EMAIL,
            password: crypto.randomUUID(), // nobody signs in as them
            email_confirm: true,
            user_metadata: { full_name: person.first_name },
        })
        if (error || !data.user) {
            console.error('[practice] could not add', person.first_name, error)
            return { success: false, error: 'Couldn’t add them all. The black window has the reason.' }
        }
        const { error: profileError } = await db.from('profiles').upsert({ id: data.user.id, ...person, full_name: person.first_name, last_name: PRACTICE_MARK })
        if (profileError) {
            console.error('[practice] could not save', person.first_name, profileError)
            return { success: false, error: 'Couldn’t save them all. The black window has the reason.' }
        }
    }
    return { success: true }
}

/** A practice person asks to meet you, so you can see the other side. */
export async function practiceAskMe(): Promise<Result> {
    const me = await tester()
    const db = getAdminClient()
    const practice = await practiceIds()

    // Someone you aren't already talking to
    const { data: mine } = await db.from('participants').select('conversation_id').eq('user_id', me)
    const chats = (mine || []).map(p => p.conversation_id)
    const { data: known } = chats.length ? await db.from('participants').select('user_id').in('conversation_id', chats) : { data: [] }
    const fresh = practice.filter(id => !(known || []).some(k => k.user_id === id))
    if (!fresh.length) return { success: false, error: 'You already know all of them. Remove them and add them again to start over.' }

    const { data: request, error } = await db.from('match_requests').insert({
        requester_id: fresh[Math.floor(Math.random() * fresh.length)],
        status: 'searching',
        conversation_history: [{ role: 'user', content: `${INTENTS.friend.opening} Someone easy to talk to, for a drink or a meal.` }],
    }).select('id').single()
    if (error || !request) return { success: false, error: 'That didn’t work. Please try again.' }
    after(() => findMatch(request.id, me))
    return { success: true }
}

/** Removes the practice people and every conversation with them. Real accounts are untouched. */
export async function removePracticePeople(): Promise<Result> {
    await tester()
    const db = getAdminClient()
    const ids = await practiceIds()
    if (!ids.length) return { success: true }

    const { data: rows } = await db.from('participants').select('conversation_id').in('user_id', ids)
    const chats = [...new Set((rows || []).map(r => r.conversation_id))]
    await db.from('match_requests').delete().in('requester_id', ids)
    await db.from('match_requests').delete().in('matched_user_id', ids)
    if (chats.length) {
        await db.from('messages').delete().in('conversation_id', chats)
        await db.from('participants').delete().in('conversation_id', chats)
        await db.from('conversations').delete().in('id', chats)
    }
    for (const id of ids) {
        await db.from('profiles').delete().eq('id', id)
        const { error } = await db.auth.admin.deleteUser(id)
        if (error) {
            console.error('[practice] could not remove', id, error)
            return { success: false, error: 'Couldn’t remove them all. The black window has the reason.' }
        }
    }
    return { success: true }
}
