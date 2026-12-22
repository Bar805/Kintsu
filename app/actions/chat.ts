'use server'

import { createClient } from '@/utils/supabase/server'
// NEW: Import the raw client generator for Admin usage
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { ConversationWithDetails, Dials, Message, Participant } from '@/types/database'
import { after } from 'next/server'
import { practicePartner, practiceReply } from '@/lib/practice'
import { runHostWorkflow } from '@/lib/host-workflow'
import { inOrder } from '@/lib/chat-order'

export async function getConversations(): Promise<ConversationWithDetails[]> {
    const supabase = await createClient()

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return []

    // 1. Get all conversations the user is part of
    const { data: userConversations, error: userConvsError } = await supabase
        .from('participants')
        .select('conversation_id')
        .eq('user_id', user.id)

    if (userConvsError || !userConversations) {
        console.error('Error fetching user conversations:', userConvsError)
        return []
    }

    const conversationIds = userConversations.map(uc => uc.conversation_id)

    if (conversationIds.length === 0) return []

    // 2. Fetch conversation details
    const { data: conversations, error: convsError } = await supabase
        .from('conversations')
        .select(`
      *,
      participants (
        user_id,
        joined_at
      )
    `)
        .in('id', conversationIds)
        .order('created_at', { ascending: false })

    if (convsError || !conversations) {
        console.error('Error fetching conversations:', convsError)
        return []
    }

    // 3. Collect all partner user IDs and batch-fetch profiles
    const partnerIds = conversations
        .map(conv => conv.participants.find((p: Participant) => p.user_id !== user.id)?.user_id)
        .filter((id): id is string => !!id)

    const profileMap = new Map<string, { first_name: string; avatar_url: string; sliders: Partial<Dials> | null }>()

    if (partnerIds.length > 0) {
        const { data: profiles } = await supabase
            .from('profiles')
            .select('id, first_name, avatar_url, sliders')
            .in('id', partnerIds)

        if (profiles) {
            for (const profile of profiles) {
                profileMap.set(profile.id, {
                    first_name: profile.first_name || 'Unknown',
                    avatar_url: profile.avatar_url || '',
                    sliders: profile.sliders || null,
                })
            }
        }
    }

    // The latest line of each chat, for the list
    const { data: recent } = await supabase
        .from('messages')
        .select('conversation_id, content, sender_id, created_at')
        .in('conversation_id', conversationIds)
        .order('created_at', { ascending: false })
        .limit(300)
    const latest = new Map<string, { content: string; sender_id: string; created_at: string }>()
    for (const m of recent || []) if (!latest.has(m.conversation_id)) latest.set(m.conversation_id, m)
    const lastWriter = (conv: { id: string; participants: Participant[]; last_message_sender_id?: string | null }) =>
        recent?.find(m => m.conversation_id === conv.id && conv.participants.some(p => p.user_id === m.sender_id))?.sender_id || conv.last_message_sender_id

    const conversationsWithDetails: ConversationWithDetails[] = conversations.map(conv => {
        const partner = conv.participants.find((p: Participant) => p.user_id !== user.id)
        const profile = partner ? profileMap.get(partner.user_id) : undefined
        const writer = lastWriter(conv)

        return {
            id: conv.id,
            created_at: conv.created_at,
            is_active: conv.is_active,
            timer_expires_at: conv.timer_expires_at || null,
            last_message_sender_id: conv.last_message_sender_id || null,
            // Never send the other person's answer to the browser: it's meant to stay secret
            interested_user_ids: (conv.interested_user_ids || []).filter((id: string) => id === user.id),
            meetup_suggested: conv.meetup_suggested || false,
            meetup_trigger_after: conv.meetup_trigger_after || null,
            user_ids_who_messaged: conv.user_ids_who_messaged || [],
            partner_name: profile?.first_name || 'Unknown',
            partner_avatar: profile?.avatar_url || '',
            partner_dials: profile?.sliders || null,
            last_message: preview(latest.get(conv.id), user.id),
            your_turn: Boolean(writer) && writer !== user.id,
            last_activity: latest.get(conv.id)?.created_at || conv.created_at,
        }
    })

    return inOrder(conversationsWithDetails, user.id)
}

function preview(message: { content: string; sender_id: string } | undefined, me: string): string {
    if (!message) return ''
    const text = message.content.replace(/\s*\[MEETUP_PLACES\][\s\S]*/, '').trim()
    return message.sender_id === me ? `You: ${text}` : text
}

export interface PartnerProfile { first_name: string; age: number | null; avatar_url: string | null; identity_chips: string[] | null; ai_summary: string | null; sliders: Partial<Dials> | null }

/** What you can see about someone you're already talking to. */
export async function getPartner(conversationId: string): Promise<PartnerProfile | null> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return null
    const { data: people } = await supabase.from('participants').select('user_id').eq('conversation_id', conversationId)
    if (!people?.some(p => p.user_id === user.id)) return null
    const partner = people.find(p => p.user_id !== user.id)
    if (!partner) return null
    const { data } = await supabase.from('profiles').select('first_name, age, avatar_url, identity_chips, ai_summary, sliders').eq('id', partner.user_id).single()
    return data as PartnerProfile | null
}

export async function getMessages(conversationId: string): Promise<Message[]> {
    const supabase = await createClient()

    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return []

    // Verify the user is a participant in this conversation
    const { data: membership } = await supabase
        .from('participants')
        .select('user_id')
        .eq('conversation_id', conversationId)
        .eq('user_id', user.id)
        .single()

    if (!membership) return []

    const { data, error } = await supabase
        .from('messages')
        .select('*')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: true })

    if (error) {
        console.error('Error fetching messages:', error)
        return []
    }

    return data as Message[]
}

export async function sendMessage(conversationId: string, content: string, id?: string): Promise<boolean> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) return false

    // Verify the user is a participant in this conversation
    const { data: membership } = await supabase
        .from('participants')
        .select('user_id')
        .eq('conversation_id', conversationId)
        .eq('user_id', user.id)
        .single()

    if (!membership) return false

    const adminClient = createSupabaseClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!,
        { auth: { autoRefreshToken: false, persistSession: false } }
    )

    // --- CHECK IF CONVERSATION IS ARCHIVED ---
    const { data: convCheck } = await adminClient
        .from('conversations')
        .select('is_active, timer_expires_at')
        .eq('id', conversationId)
        .single()

    // The clock counts even if nobody has opened the app since it ran out
    const ranOut = convCheck?.timer_expires_at && new Date(convCheck.timer_expires_at).getTime() < Date.now()
    if (convCheck && (!convCheck.is_active || ranOut)) {
        console.log('Cannot send message: conversation is archived')
        return false
    }

    const { data: inserted, error } = await supabase
        .from('messages')
        .insert({
            id: id || undefined,
            conversation_id: conversationId,
            sender_id: user.id,
            content,
            is_ai_generated: false
        })
        .select('id')
        .single()

    if (error) {
        console.error('Error sending message:', error)
        return false
    }

    // --- TRACK WHO HAS MESSAGED & CLEAR TIMER ---
    try {
        const { data: conv } = await adminClient
            .from('conversations')
            .select('user_ids_who_messaged, last_message_sender_id')
            .eq('id', conversationId)
            .single()

        if (conv) {
            const currentMessaged: string[] = conv.user_ids_who_messaged || []
            const updatedMessaged = currentMessaged.includes(user.id)
                ? currentMessaged
                : [...currentMessaged, user.id]

            // Get participant count to know when "both" have messaged
            const { data: participants } = await adminClient
                .from('participants')
                .select('user_id')
                .eq('conversation_id', conversationId)

            const participantIds = (participants || []).map(p => p.user_id)
            const allHaveMessaged = participantIds.every(pid => updatedMessaged.includes(pid))

            const updatePayload: any = {
                last_message_sender_id: user.id,
                user_ids_who_messaged: updatedMessaged,
            }

            // If all participants have messaged, clear the timer (chat is saved)
            if (allHaveMessaged) {
                updatePayload.timer_expires_at = null
            }

            await adminClient
                .from('conversations')
                .update(updatePayload)
                .eq('id', conversationId)
        }
    } catch (e) {
        console.error('Timer/tracking update error:', e)
    }

    // The message is delivered. The host thinks about it afterwards, so nobody waits.
    if (inserted?.id) {
        after(async () => {
            const partner = await practicePartner(conversationId, user.id)
            // Practice people write back. Asking Kintsu something directly is for Kintsu to answer.
            if (partner && !/\bkintsu\b/i.test(content)) {
                const reply = await practiceReply(conversationId, inserted.id, partner).catch(err => { console.error('[practice]', err); return null })
                if (reply) await runHostWorkflow(conversationId, reply)
                return
            }
            await runHostWorkflow(conversationId, inserted.id)
        })
    }

    return true
}

// ─── Archive expired conversations ───────────────────────────────────────────

export async function archiveExpiredConversations(): Promise<number> {
    const adminClient = createSupabaseClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!,
        { auth: { autoRefreshToken: false, persistSession: false } }
    )

    const now = new Date().toISOString()

    const { data, error } = await adminClient
        .from('conversations')
        .update({ is_active: false })
        .eq('is_active', true)
        .not('timer_expires_at', 'is', null)
        .lt('timer_expires_at', now)
        .select('id')

    if (error) {
        console.error('Error archiving expired conversations:', error)
        return 0
    }

    if (data && data.length > 0) {
        console.log(`Archived ${data.length} expired conversation(s):`, data.map(c => c.id))
    }

    return data?.length || 0
}