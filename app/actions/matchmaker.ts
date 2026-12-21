'use server'

import { createClient } from '@/utils/supabase/server'
import { after } from 'next/server'
import { callGeminiJson } from '@/lib/gemini'
import { cleanHostMessage } from '@/lib/host-voice'
import { PROFILE_COLUMNS, describeProfile, type ProfileForAI } from '@/lib/profile-context'
import { getAdminClient } from '@/lib/supabase-admin'
import { findMatch } from '@/lib/find-match'

// ─── Types ───────────────────────────────────────────────────────────────────

export type MatchRequest = {
    id: string
    requester_id: string
    status: 'chatting' | 'searching' | 'pending_approval' | 'accepted' | 'declined' | 'expired' | 'no_candidates' | 'error'
    matched_user_id: string | null
    declined_user_ids: string[]
    conversation_history: { role: 'user' | 'model'; content: string }[]
    match_reason: string | null
    intro_message: string | null
    conversation_id: string | null
    created_at: string
    updated_at: string
    expires_at: string
    error_message?: string | null
}

// ─── The interview ───────────────────────────────────────────────────────────

export type InterviewReply = {
    reply: string
    readyToSearch: boolean
    requestId: string
    /** The reply is an apology, nothing was saved, and the person can just resend. */
    failed?: boolean
}

const INTERVIEW_TURNS = 3

const INTERVIEW_PROMPT = `
You are Kintsu, a warm, perceptive friend who introduces people to each other.
Someone is telling you who they'd like to meet. Your only job is to understand it well.

THE PERSON YOU'RE TALKING TO:
{PROFILE}

RULES:
- One or two short sentences. Sound like a thoughtful friend, not a form.
- Respond to what they actually said before asking anything.
- Never ask something they already answered, or that is in their profile.
- If it isn't clear whether they want a date, a friend or a work contact, find that out first.
- For a date, make sure you know who they're interested in and roughly what age.
- Never name or promise specific people, or say how many there are.
- You already opened with: "Who are you looking to meet?"

THIS REPLY:
{STEP}
`

const ASK = 'Ask one question, the most useful one you still need. Set enough to false. If you already know enough to choose well, ask nothing: instead say in one sentence who you will look for, tell them you will be in touch, and set enough to true.'
const WRAP_UP = 'This is your last reply. Do not ask anything. Say in one sentence who you will look for and tell them you will be in touch. Set enough to true.'

// ─── 1. getActiveMatchRequest ────────────────────────────────────────────────
// Returns the user's current active match request (if any)

export async function getActiveMatchRequest(): Promise<MatchRequest | null> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return null

    const adminClient = getAdminClient()

    // Check for expired requests first and expire them
    await adminClient
        .from('match_requests')
        .update({ status: 'expired' })
        .eq('requester_id', user.id)
        .in('status', ['chatting', 'searching', 'pending_approval'])
        .lt('expires_at', new Date().toISOString())

    // Check for stuck searching requests (longer than 5 minutes)
    // This handles cases where findMatch() failed without updating status
    const fiveMinutesAgo = new Date(Date.now() - 5 * 60 * 1000).toISOString()
    await adminClient
        .from('match_requests')
        .update({
            status: 'error',
            error_message: 'Match search timed out. Please try again.'
        })
        .eq('requester_id', user.id)
        .eq('status', 'searching')
        .lt('updated_at', fiveMinutesAgo)

    const { data } = await supabase
        .from('match_requests')
        .select('*')
        .eq('requester_id', user.id)
        .order('created_at', { ascending: false })
        .limit(1)
        .maybeSingle()

    // Only the newest request matters. Older ones must not resurface once it is finished.
    const visible = ['chatting', 'searching', 'pending_approval', 'no_candidates', 'error']
    return data && visible.includes(data.status) ? (data as MatchRequest) : null
}

// ─── 2. getPendingMatchForUser ───────────────────────────────────────────────
// Returns pending match requests where current user is the proposed match

export async function getPendingMatchForUser(): Promise<(MatchRequest & { requester_profile: any }) | null> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return null

    // Expire old requests
    const adminClient = getAdminClient()
    await adminClient
        .from('match_requests')
        .update({ status: 'expired' })
        .eq('matched_user_id', user.id)
        .eq('status', 'pending_approval')
        .lt('expires_at', new Date().toISOString())

    const { data: request } = await supabase
        .from('match_requests')
        .select('*')
        .eq('matched_user_id', user.id)
        .eq('status', 'pending_approval')
        .order('created_at', { ascending: false })
        .limit(1)
        .single()

    if (!request) return null

    // Fetch requester profile for the character card
    const { data: profile } = await supabase
        .from('profiles')
        .select('id, first_name, age, gender, avatar_url, bio, interests, identity_chips, ai_summary')
        .eq('id', request.requester_id)
        .single()

    return { ...request, requester_profile: profile } as any
}

// ─── 3. chatWithMatchmaker ───────────────────────────────────────────────────
// Handles the conversational phase (AI asks follow-up questions)

export async function chatWithMatchmaker(userMessage: string, requestId?: string): Promise<InterviewReply> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) throw new Error('Unauthorized')

    const adminClient = getAdminClient()
    let request: MatchRequest | null = null

    if (requestId) {
        const { data } = await supabase
            .from('match_requests')
            .select('*')
            .eq('id', requestId)
            .eq('requester_id', user.id)
            .single()
        request = data as MatchRequest | null
    }

    // A second tab, or a tap after the interview ended. Don't start a second search.
    if (request && request.status && request.status !== 'chatting') {
        return { reply: "I'm already on it. I'll be in touch.", readyToSearch: true, requestId: request.id }
    }

    if (!request) {
        const { data, error } = await adminClient
            .from('match_requests')
            .insert({ requester_id: user.id, status: 'chatting', conversation_history: [] })
            .select()
            .single()
        if (error || !data) throw new Error('Failed to create match request')
        request = data as MatchRequest
    }

    const history = [...request.conversation_history, { role: 'user' as const, content: userMessage }]
    // The code counts turns, not the AI. It used to lose count and never finish.
    const isLast = history.filter(m => m.role === 'model').length >= INTERVIEW_TURNS - 1

    try {
        const { data: profile } = await supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', user.id).single()

        const fill: Record<string, string> = {
            PROFILE: profile ? describeProfile(profile as unknown as ProfileForAI) : 'Unknown',
            STEP: isLast ? WRAP_UP : ASK,
        }
        const answer = await callGeminiJson<{ reply: string; enough: boolean }>({
            systemPrompt: INTERVIEW_PROMPT.replace(/\{(PROFILE|STEP)\}/g, (_, key) => fill[key]),
            history,
            logPrefix: '[matchmaker]',
            responseSchema: {
                type: 'OBJECT',
                properties: { reply: { type: 'STRING' }, enough: { type: 'BOOLEAN' } },
                required: ['reply', 'enough'],
            },
        })
        const readyToSearch = isLast || answer.enough === true
        const reply = cleanHostMessage(answer.reply)
            ?? (readyToSearch ? "Got it. I'll look around and be in touch." : 'Tell me a little more about them?')

        const { error } = await adminClient
            .from('match_requests')
            .update({
                conversation_history: [...history, { role: 'model', content: reply }],
                ...(readyToSearch ? { status: 'searching' } : {}),
            })
            .eq('id', request.id)
        if (error) throw error

        if (readyToSearch) {
            const id = request.id
            // after() keeps the server alive until the search finishes. Without it, searches could hang forever.
            after(() => findMatch(id))
        }
        return { reply, readyToSearch, requestId: request.id }
    } catch (error) {
        console.error('[matchmaker] interview error:', error)
        return {
            reply: 'I lost my train of thought for a moment. Could you send that again?',
            readyToSearch: false,
            requestId: request.id,
            failed: true,
        }
    }
}

// ─── 5. respondToMatch ───────────────────────────────────────────────────────
// Called by the matched user to accept or decline

export async function respondToMatch(
    requestId: string,
    accepted: boolean
): Promise<{ success: boolean; conversationId?: string; error?: string }> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'Unauthorized' }

    const adminClient = getAdminClient()

    // Load the request
    const { data: request } = await adminClient
        .from('match_requests')
        .select('*')
        .eq('id', requestId)
        .eq('matched_user_id', user.id)
        .eq('status', 'pending_approval')
        .single()

    if (!request) return { success: false, error: 'Match request not found' }

    if (accepted) {
        // Create conversation
        const trioId = process.env.NEXT_PUBLIC_TRIO_USER_ID

        const { data: conversation, error: convError } = await adminClient
            .from('conversations')
            .insert({
                is_active: true,
                timer_expires_at: new Date(Date.now() + 24 * 60 * 60 * 1000).toISOString(),
                user_ids_who_messaged: [],
            })
            .select()
            .single()

        if (convError || !conversation) return { success: false, error: 'Failed to create conversation' }

        // Add participants
        await adminClient
            .from('participants')
            .insert([
                { conversation_id: conversation.id, user_id: request.requester_id },
                { conversation_id: conversation.id, user_id: user.id }
            ])

        // Use the intro message that was already generated during matching
        // Fallback to a default if somehow missing
        const introMessage = request.intro_message || "I had a feeling you two would get on. Enjoy getting to know each other."

        // Post intro message from Kintsu
        if (trioId) {
            const { data: messageData, error: msgError } = await adminClient
                .from('messages')
                .insert({
                    conversation_id: conversation.id,
                    sender_id: trioId,
                    content: introMessage,
                    is_ai_generated: true,
                })
                .select()

            if (msgError) {
                console.error('[matchmaker] Error inserting intro message:', msgError)
            } else {
                console.log('[matchmaker] Intro message sent successfully:', messageData)
            }
        } else {
            console.error('[matchmaker] NEXT_PUBLIC_TRIO_USER_ID not set - cannot send intro message')
        }

        // Update request status
        await adminClient
            .from('match_requests')
            .update({
                status: 'accepted',
                conversation_id: conversation.id,
            })
            .eq('id', requestId)

        return { success: true, conversationId: conversation.id }
    } else {
        // Declined — add to declined list, try again
        const declinedIds = [...(request.declined_user_ids || []), user.id]

        await adminClient
            .from('match_requests')
            .update({
                status: 'searching',
                matched_user_id: null,
                match_reason: null,
                declined_user_ids: declinedIds,
            })
            .eq('id', requestId)

        // Try to find next match
        after(() => findMatch(requestId))

        return { success: true }
    }
}

// ─── 6. clearMatchRequestError ────────────────────────────────────────────────
// Clears an error state and allows user to retry

export async function clearMatchRequestError(requestId: string): Promise<{ success: boolean }> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false }

    const adminClient = getAdminClient()

    // Delete the errored request so user can start fresh
    const { error } = await adminClient
        .from('match_requests')
        .delete()
        .eq('id', requestId)
        .eq('requester_id', user.id)
        .eq('status', 'error')

    if (error) {
        console.error('[matchmaker] Error clearing match request:', error)
        return { success: false }
    }

    return { success: true }
}
