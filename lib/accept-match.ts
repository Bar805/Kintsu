import { getAdminClient } from './supabase-admin'

const FALLBACK_INTRO = 'I had a feeling you two would get on. Enjoy getting to know each other.'

/** Opens the conversation once the second person says yes. */
export async function acceptMatch(requestId: string, acceptedBy: string): Promise<{ success: boolean; conversationId?: string; error?: string }> {
    const db = getAdminClient()

    // Claim it first, so a double tap can't open two conversations
    const { data: claimed } = await db.from('match_requests').update({ status: 'accepted' })
        .eq('id', requestId).eq('matched_user_id', acceptedBy).eq('status', 'pending_approval').select('requester_id, intro_message')
    const request = claimed?.[0]
    if (!request) return { success: false, error: 'This one was just answered or withdrawn.' }

    const { data: conversation, error } = await db.from('conversations')
        .insert({ is_active: true, timer_expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(), user_ids_who_messaged: [] })
        .select('id').single()
    if (error || !conversation) {
        console.error('[matchmaker] could not open the conversation:', error)
        await db.from('match_requests').update({ status: 'pending_approval' }).eq('id', requestId)
        return { success: false, error: 'That didn’t work. Please try again.' }
    }

    // The introduction goes in before the people, so it is already there when the conversation appears
    const { error: introError } = await db.from('messages').insert({
        conversation_id: conversation.id,
        sender_id: process.env.NEXT_PUBLIC_TRIO_USER_ID,
        content: request.intro_message || FALLBACK_INTRO,
        is_ai_generated: true,
    })
    if (introError) console.error('[matchmaker] could not post the introduction:', introError)

    await db.from('participants').insert([
        { conversation_id: conversation.id, user_id: request.requester_id },
        { conversation_id: conversation.id, user_id: acceptedBy },
    ])
    await db.from('match_requests').update({ conversation_id: conversation.id }).eq('id', requestId)
    return { success: true, conversationId: conversation.id }
}
