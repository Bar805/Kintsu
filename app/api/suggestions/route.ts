import { NextRequest, NextResponse } from 'next/server'
import { createClient } from '@/utils/supabase/server'
import { askAIJson } from '@/lib/ai'
import { cleanHostMessage } from '@/lib/host-voice'
import { interestsOf, describeProfile, PROFILE_COLUMNS, type ProfileForAI } from '@/lib/profile-context'

// ─── Suggestion schema ─────────────────────────────────────────────────────

const SUGGESTION_SCHEMA = {
    type: "object",
    properties: {
        suggestions: {
            type: "array",
            description: "Exactly 2 text message suggestions",
            items: { type: "string" }
        }
    },
    required: ["suggestions"]
}

// ─── Prompts ─────────────────────────────────────────────────────────────────

const ICEBREAKER_PROMPT = `
You are Kintsu, a social AI that helps people connect.
Two people have just been matched and their chat is empty. Generate exactly 2 opening messages that the first user could send to start the conversation.

Rules:
- Each message should be 5-15 words
- Sound natural and conversational, like a real first message — not formal
- Pick ONE detail from the other person's profile and ask about it or react to it. Never bundle several interests into one line
- Profile badges are short labels, not things the person said or chose. Never call them "picks", "taste" or "choices", and never claim to know which films, places or books they like
- Every message must make literal sense read aloud by a stranger: a thing can't "sound like" a day, a mood or a person unless that is plainly what you mean
- Make it easy and tempting to answer: a small, specific question, or a light tease they'd want to reply to. No bare compliments
- Don't invent facts about either person
- Good, for someone with the badge Museums: "Museums: do you read every sign, or walk straight to the gift shop?" Learn from how it works, don't copy it
- Before answering, reread each message. If a friend would ask "what does that mean?", write a plainer one
- One can be playful/curious, the other more warm/genuine
`

const REPLY_PROMPT = `
You are Kintsu, a social AI that helps people connect.
Generate exactly 2 reply suggestions for the current user, in their own texting style.

Rules:
- Each suggestion should be 5-15 words
- Match the tone and topic of the conversation
- Mirror the user's own texting style based on their previous messages (casual/formal, short/long, emoji usage, punctuation style, etc.)
- If the user has few prior messages, default to natural and conversational
- One can be playful/fun, the other more genuine/sincere
- Each suggestion must make plain, literal sense and be easy to answer. If a friend would ask "what does that mean?", write a plainer one
- Don't repeat what was already said
`

// ─── GET /api/suggestions?conversationId=xxx ──────────────────────────────────

export async function GET(req: NextRequest) {
    const conversationId = new URL(req.url).searchParams.get('conversationId')
    if (!conversationId) {
        return NextResponse.json({ error: 'conversationId required' }, { status: 400 })
    }

    const supabase = await createClient()
    const { data: { user }, error: authError } = await supabase.auth.getUser()
    if (authError || !user) {
        console.error('[suggestions] Auth failed:', authError?.message)
        return NextResponse.json({ error: 'Unauthorized' }, { status: 401 })
    }

    // Verify user is a participant (prevents data leaks)
    const { data: membership } = await supabase
        .from('participants')
        .select('user_id')
        .eq('conversation_id', conversationId)
        .eq('user_id', user.id)
        .single()
    if (!membership) {
        return NextResponse.json({ error: 'Forbidden' }, { status: 403 })
    }

    const trioId = process.env.NEXT_PUBLIC_TRIO_USER_ID

    // Fetch last 15 messages
    const { data: messages, error: msgError } = await supabase
        .from('messages')
        .select('sender_id, content, is_ai_generated')
        .eq('conversation_id', conversationId)
        .order('created_at', { ascending: false })
        .limit(15)

    if (msgError) {
        console.error('[suggestions] Failed to fetch messages:', msgError.message)
        return NextResponse.json({ error: 'Failed to fetch messages' }, { status: 500 })
    }

    const humanMessages = (messages || []).filter(
        m => !m.is_ai_generated && m.sender_id !== trioId
    )

    try {
        let answer: { suggestions?: string[] }

        if (humanMessages.length === 0) {
            // ── ICEBREAKER MODE ──────────────────────────────────────────────
            const { data: participants } = await supabase
                .from('participants')
                .select('user_id')
                .eq('conversation_id', conversationId)

            const userIds = (participants || []).map(p => p.user_id)
            const partnerIds = userIds.filter(id => id !== user.id)

            // Fetch current user's full profile (name, interests, bio) for voice/style
            let profileContext = ''
            const { data: myProfile } = await supabase
                .from('profiles')
                .select(PROFILE_COLUMNS)
                .eq('id', user.id)
                .single()

            if (myProfile) {
                profileContext += `You:\n${describeProfile(myProfile as unknown as ProfileForAI)}`
            }

            // Fetch partner's name + interests ONLY (no bio, to prevent data leaks)
            if (partnerIds.length > 0) {
                const { data: partnerProfiles } = await supabase
                    .from('profiles')
                    .select('id, first_name, interests, identity_chips')
                    .in('id', partnerIds)

                if (partnerProfiles) {
                    const partnerContext = partnerProfiles
                        .map(p => `${p.first_name}: interests=${interestsOf(p as ProfileForAI).join(', ')}`)
                        .join('\n')
                    profileContext += `\n${partnerContext}`
                }
            }

            const userPrompt = profileContext
                ? `User profiles:\n${profileContext}\n\nGenerate 2 icebreaker opening messages for You to send.`
                : 'Generate 2 natural icebreaker opening messages.'

            answer = await askAIJson({ fast: true, systemPrompt: ICEBREAKER_PROMPT, prompt: userPrompt, schema: SUGGESTION_SCHEMA, logPrefix: '[suggestions]' })
        } else {
            // ── REPLY MODE ───────────────────────────────────────────────────
            const orderedMessages = [...(messages || [])].reverse()

            const userOwnMessages = orderedMessages
                .filter(m => m.sender_id === user.id)
                .map(m => m.content)

            const chatLog = orderedMessages.map(m => {
                if (m.sender_id === trioId || m.is_ai_generated) return `[Kintsu]: ${m.content}`
                if (m.sender_id === user.id) return `[You]: ${m.content}`
                return `[Partner]: ${m.content}`
            }).join('\n')

            const styleNote = userOwnMessages.length >= 2
                ? `\n\nUser's previous messages for style reference:\n${userOwnMessages.slice(-5).map(m => `- "${m}"`).join('\n')}`
                : ''

            answer = await askAIJson({ fast: true, systemPrompt: REPLY_PROMPT, prompt: `Recent chat:\n${chatLog}${styleNote}`, schema: SUGGESTION_SCHEMA, logPrefix: '[suggestions]' })
        }

        return NextResponse.json({ suggestions: (answer.suggestions || []).map(s => cleanHostMessage(s)).filter(Boolean).slice(0, 2) })
    } catch (err) {
        const detail = err instanceof Error ? err.message : String(err)
        console.error('[suggestions] Failed:', detail)
        const isRateLimit = detail.includes('rate limited') || detail.includes('429')
        return NextResponse.json(
            { error: isRateLimit ? 'rate_limited' : 'Failed to generate suggestions', detail },
            { status: isRateLimit ? 429 : 500 }
        )
    }
}
