'use server'

import { createClient } from '@/utils/supabase/server'
import { createClient as createSupabaseClient } from '@supabase/supabase-js'
import { after } from 'next/server'
import { callGeminiJson } from '@/lib/gemini'
import { cleanHostMessage } from '@/lib/host-voice'
import { PROFILE_COLUMNS, describeProfile, type ProfileForAI } from '@/lib/profile-context'

// ─── Helper: Admin client ────────────────────────────────────────────────────

function getAdminClient() {
    return createSupabaseClient(
        process.env.NEXT_PUBLIC_SUPABASE_URL!,
        process.env.SUPABASE_SERVICE_ROLE_KEY!,
        { auth: { autoRefreshToken: false, persistSession: false } }
    )
}

// ─── 1. Generate Meetup Suggestion ──────────────────────────────────────────

// Stage 1 prompt: Extract search queries from the conversation
const MEETUP_SEARCH_PROMPT = `
You are Kintsu, a social AI. Analyze the conversation between two users and extract what kind of places they might enjoy meeting at.

Rules:
- Generate exactly 2 specific Google Maps search queries based on their interests and conversation topics
- If a city, neighborhood, or area is mentioned, include it in locationContext
- If no location is mentioned, set locationContext to an empty string
- Queries should be specific activity types (e.g. "bouldering gym", "board game cafe", "jazz bar") not generic ("fun place")
- IMPORTANT: If users have already mentioned a specific place name (e.g. "let's meet at Blue Bottle Coffee", "how about Central Park?"), you MUST use that exact place name as one of the queries. Prioritize places users explicitly named over generating new suggestions.
- If both queries are already-mentioned places, that's fine — do not invent alternatives.
`

// Stage 3 prompt: Synthesize the final message using verified venues
const MEETUP_SYNTHESIZE_PROMPT = `
You are Kintsu, a social AI connecting people.
Both users have expressed interest in meeting. You have been given VERIFIED, real places from Google Maps.

Rules:
- Write a warm, natural message suggesting these specific venues
- Reference the actual venue names provided to you
- Do NOT invent or suggest any places that are not in the provided venue list
- Keep the message concise and fun
- IMPORTANT: If the users already mentioned a specific place in their conversation, acknowledge that in your message (e.g. "Great idea! Here's the info for that spot..."). Do NOT suggest a different place when users have already agreed on one.
`

export interface MeetupPlace {
    name: string
    category: string
    mapsQuery: string
    googleMapsUri?: string
    address?: string
}

export interface MeetupSuggestion {
    message: string
    places: MeetupPlace[]
}

// ─── Helper: Resolve venue via Google Places API ────────────────────────────

async function resolveVenueWithPlacesAPI(
    query: string
): Promise<{ displayName: string; formattedAddress: string; googleMapsUri: string; primaryType: string } | null> {
    const apiKey = process.env.GOOGLE_API_KEY
    if (!apiKey) return null

    try {
        const res = await fetch('https://places.googleapis.com/v1/places:searchText', {
            method: 'POST',
            headers: {
                'Content-Type': 'application/json',
                'X-Goog-Api-Key': apiKey,
                'X-Goog-FieldMask': 'places.displayName,places.formattedAddress,places.googleMapsUri,places.primaryType',
            },
            body: JSON.stringify({ textQuery: query }),
        })

        if (!res.ok) {
            console.error('[places-api] HTTP error:', res.status, await res.text())
            return null
        }

        const data = await res.json()
        const place = data.places?.[0]
        if (!place) return null

        return {
            displayName: place.displayName?.text || '',
            formattedAddress: place.formattedAddress || '',
            googleMapsUri: place.googleMapsUri || '',
            primaryType: place.primaryType || '',
        }
    } catch (err) {
        console.error('[places-api] Fetch failed:', err)
        return null
    }
}

// ─── Main: 3-Stage RAG Pipeline ─────────────────────────────────────────────

export async function generateMeetupSuggestion(
    conversationId: string
): Promise<MeetupSuggestion | null> {
    const supabase = await createClient()
    const admin = getAdminClient()

    // Fetch recent messages
    const { data: messages } = await supabase
        .from('messages')
        .select('sender_id, content, is_ai_generated')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: false })
        .limit(20)

    if (!messages) return null

    // Fetch participant profiles
    const { data: participants } = await supabase
        .from('participants')
        .select('user_id')
        .eq('conversation_id', conversationId)

    if (!participants) return null

    const userIds = participants.map(p => p.user_id)
    const { data: profileRows } = await supabase
        .from('profiles')
        .select(PROFILE_COLUMNS)
        .in('id', userIds)

    const profiles = (profileRows || []) as unknown as ProfileForAI[]
    const trioId = process.env.NEXT_PUBLIC_TRIO_USER_ID
    const chatLog = messages
        .reverse()
        .map(m => {
            if (m.sender_id === trioId || m.is_ai_generated) return `[Kintsu]: ${m.content}`
            const profile = profiles?.find(p => p.id === m.sender_id)
            return `[${profile?.first_name || 'User'}]: ${m.content}`
        })
        .join('\n')

    const profileInfo = profiles.map(describeProfile).join('\n\n')

    try {
        // ── STAGE 1: Extract search queries from conversation ───────────
        const searchSchema = {
            type: "OBJECT",
            properties: {
                queries: {
                    type: "ARRAY",
                    description: "Exactly 2 specific Google Maps search queries",
                    items: { type: "STRING" }
                },
                locationContext: {
                    type: "STRING",
                    description: "City/area mentioned in conversation, or empty string"
                }
            },
            required: ["queries", "locationContext"]
        }

        const searchResult = await callGeminiJson<{ queries: string[]; locationContext: string }>(
            {
                systemPrompt: MEETUP_SEARCH_PROMPT,
                prompt: `Profiles:\n${profileInfo}\n\nRecent chat:\n${chatLog}`,
                responseSchema: searchSchema,
                logPrefix: '[meetup]',
            }
        )

        console.log('[meetup] Stage 1 — search queries:', searchResult)

        // ── STAGE 2: Resolve venues via Google Places API ───────────────
        const locationSuffix = searchResult.locationContext ? ` in ${searchResult.locationContext}` : ''
        const placePromises = searchResult.queries.slice(0, 2).map(q =>
            resolveVenueWithPlacesAPI(`${q}${locationSuffix}`)
        )
        const resolvedPlaces = await Promise.all(placePromises)

        // Build verified places array
        const verifiedPlaces: MeetupPlace[] = resolvedPlaces
            .filter((p): p is NonNullable<typeof p> => p !== null)
            .map(p => ({
                name: p.displayName,
                category: p.primaryType.replace(/_/g, ' '),
                mapsQuery: `${p.displayName} ${p.formattedAddress}`,
                googleMapsUri: p.googleMapsUri,
                address: p.formattedAddress,
            }))

        console.log('[meetup] Stage 2 — verified places:', verifiedPlaces.map(p => p.name))

        if (verifiedPlaces.length === 0) {
            console.warn('[meetup] No venues found via Places API, skipping suggestion')
            return null
        }

        // ── STAGE 3: Synthesize final message with verified venues ──────
        const venueListForAI = verifiedPlaces.map(p =>
            `- ${p.name} (${p.category}) at ${p.address}`
        ).join('\n')

        const synthesizeSchema = {
            type: "OBJECT",
            properties: {
                message: { type: "STRING", description: "A warm, fun message suggesting these exact venues" }
            },
            required: ["message"]
        }

        const synthResult = await callGeminiJson<{ message: string }>(
            {
                systemPrompt: MEETUP_SYNTHESIZE_PROMPT,
                prompt: `Profiles:\n${profileInfo}\n\nRecent chat:\n${chatLog}\n\nVERIFIED VENUES:\n${venueListForAI}`,
                responseSchema: synthesizeSchema,
                logPrefix: '[meetup]',
            }
        )

        const result: MeetupSuggestion = {
            message: cleanHostMessage(synthResult.message) ?? 'It sounds like this one should continue in person. Two places that might suit you both:',
            places: verifiedPlaces,
        }

        // Mark meetup as suggested
        await admin
            .from('conversations')
            .update({ meetup_suggested: true })
            .eq('id', conversationId)

        // Send the meetup message via Trio
        if (trioId && result.message) {
            const placesJson = JSON.stringify(result.places)
            const fullContent = `${result.message}\n\n[MEETUP_PLACES]${placesJson}[/MEETUP_PLACES]`

            await admin
                .from('messages')
                .insert({
                    conversation_id: conversationId,
                    sender_id: trioId,
                    content: fullContent,
                    is_ai_generated: true,
                })
        }

        return result
    } catch (err) {
        console.error('Failed to generate meetup:', err)
        return null
    }
}

/** The admin client ignores access rules, so every action must check this first. */
async function requireMember(conversationId: string): Promise<string> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) throw new Error('Unauthorized')
    const { data } = await supabase.from('participants').select('user_id')
        .eq('conversation_id', conversationId).eq('user_id', user.id).single()
    if (!data) throw new Error('Not your conversation')
    return user.id
}

// ─── 3. Mark Interested ─────────────────────────────────────────────────────

export async function markInterested(
    conversationId: string
): Promise<{ interested: boolean }> {
    const userId = await requireMember(conversationId)
    const admin = getAdminClient()

    // Get current conversation state
    const { data: conv } = await admin
        .from('conversations')
        .select('interested_user_ids, meetup_suggested, meetup_trigger_after')
        .eq('id', conversationId)
        .single()

    if (!conv) throw new Error('Conversation not found')

    const currentIds: string[] = conv.interested_user_ids || []
    const isCurrentlyInterested = currentIds.includes(userId)

    if (isCurrentlyInterested) {
        // ── TOGGLE OFF ──
        const newIds = currentIds.filter(id => id !== userId)
        const updatePayload: any = { interested_user_ids: newIds }

        // If meetup hasn't been sent yet, cancel the trigger
        if (!conv.meetup_suggested && conv.meetup_trigger_after) {
            updatePayload.meetup_trigger_after = null
        }

        await admin
            .from('conversations')
            .update(updatePayload)
            .eq('id', conversationId)

        return { interested: false }
    } else {
        // ── TOGGLE ON ──
        const newIds = [...currentIds, userId]
        const updatePayload: any = { interested_user_ids: newIds }

        let shouldTriggerMeetup = false

        // If both users are now interested and no trigger yet
        if (newIds.length >= 2 && !conv.meetup_suggested) {
            updatePayload.meetup_suggested = true
            shouldTriggerMeetup = true
        }

        await admin
            .from('conversations')
            .update(updatePayload)
            .eq('id', conversationId)

        if (shouldTriggerMeetup) {
            // Fire in background
            after(() => generateMeetupSuggestion(conversationId))
        }

        return { interested: true }
    }
}

// ─── 4. Get Conversation Meta ───────────────────────────────────────────────

export interface ConversationMeta {
    timerExpiresAt: string | null
    isInterested: boolean
    meetupSuggested: boolean
    isActive: boolean
    userIdsWhoMessaged: string[]
}

export async function getConversationMeta(
    conversationId: string
): Promise<ConversationMeta> {
    const userId = await requireMember(conversationId)
    const admin = getAdminClient()

    const { data: conv, error } = await admin
        .from('conversations')
        .select('timer_expires_at, interested_user_ids, meetup_suggested, is_active, user_ids_who_messaged')
        .eq('id', conversationId)
        .single()

    if (error || !conv) {
        console.error('getConversationMeta error:', error?.message)
        // Return safe defaults instead of throwing
        return {
            timerExpiresAt: null,
            isInterested: false,
            meetupSuggested: false,
            isActive: true,
            userIdsWhoMessaged: [],
        }
    }

    return {
        timerExpiresAt: conv.timer_expires_at,
        isInterested: (conv.interested_user_ids || []).includes(userId),
        meetupSuggested: conv.meetup_suggested || false,
        isActive: conv.is_active ?? true,
        userIdsWhoMessaged: conv.user_ids_who_messaged || [],
    }
}
