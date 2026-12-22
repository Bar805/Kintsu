import { getAdminClient } from './supabase-admin'
import { MOMENTS, getCognitiveConfig, type Moment } from './cognitive-config'
import { askAIJson } from './ai'
import { cleanHostMessage } from './host-voice'
import { PROFILE_COLUMNS, describeProfile, type ProfileForAI } from './profile-context'
import { loadPrompt } from './prompt-loader'
import { TRIO_CONFIG } from './trio-config'

/**
 * Decides whether the host should add something to a chat, and what.
 *
 *   1. Free checks: is it even the host's turn?
 *   2. One question to the AI: what is happening, and what would you say?
 *   3. The code decides if that is enough to speak. In some moments it never is.
 *
 * Runs after the sender's message is delivered, so nobody waits for it.
 */

export interface ChatMessage {
    id: string
    content: string
    sender_id: string
    is_ai_generated: boolean
}

export const messagesSinceHost = (messages: ChatMessage[]) => {
    const last = messages.map(m => m.is_ai_generated).lastIndexOf(true)
    return messages.length - 1 - last
}

/** Free checks, oldest message first. No AI is called unless this says yes. */
export function isHostsTurn(messages: ChatMessage[], minMessagesBetween: number): 'no' | 'yes' | 'if asked' {
    const last = messages.at(-1)
    if (!last || last.is_ai_generated) return 'no'
    const people = new Set(messages.filter(m => !m.is_ai_generated).map(m => m.sender_id))
    // It waits longer each time it has spoken, so it fades out of a conversation instead of running it
    const timesSpoken = Math.max(0, messages.filter(m => m.is_ai_generated).length - 1) // the introduction doesn't count
    if (people.size >= 2 && messagesSinceHost(messages) >= minMessagesBetween + 2 * timesSpoken) return 'yes'
    // Its name came up. The AI can tell asking from mentioning, but out of turn it may only answer.
    return /\bkintsu\b/i.test(last.content) ? 'if asked' : 'no'
}

const DECISION = {
    type: 'object',
    properties: { moment: { type: 'string', enum: [...MOMENTS] }, line: { type: 'string' }, worth: { type: 'integer' }, why: { type: 'string', description: 'One short sentence, for the developer' } },
    required: ['moment', 'line', 'worth', 'why'],
}

export async function runHostWorkflow(conversationId: string, messageId: string): Promise<void> {
    try {
        await hostWorkflow(conversationId, messageId)
    } catch (err) {
        // Whatever goes wrong, the host stays quiet. It never posts something unchecked.
        console.error('[host] stayed quiet after an error:', err)
    }
}

async function hostWorkflow(conversationId: string, messageId: string) {
    const config = getCognitiveConfig()
    const hostId = process.env.NEXT_PUBLIC_TRIO_USER_ID
    if (!hostId) throw new Error('NEXT_PUBLIC_TRIO_USER_ID not set')
    const db = getAdminClient()

    const recentMessages = async (): Promise<ChatMessage[]> => {
        const { data } = await db
            .from('messages')
            .select('id, content, sender_id, is_ai_generated')
            .eq('conversation_id', conversationId)
            .order('created_at', { ascending: false })
            .limit(20)
        return ((data as ChatMessage[]) || []).reverse()
    }

    // ── 1. Is it the host's turn? ──
    await new Promise(r => setTimeout(r, config.SETTLE_MS))
    const messages = await recentMessages()
    if (messages.at(-1)?.id !== messageId) return
    const turn = isHostsTurn(messages, config.MIN_MESSAGES_BETWEEN)
    if (turn === 'no') return

    const { data: participants } = await db.from('participants').select('user_id').eq('conversation_id', conversationId)
    const { data: profileRows } = await db.from('profiles').select(PROFILE_COLUMNS)
        .in('id', (participants || []).map(p => p.user_id))
    const profiles = (profileRows || []) as unknown as ProfileForAI[]
    if (profiles.length < 2) return

    const names = new Map(profiles.map(p => [p.id, p.first_name || 'Someone']))
    const transcript = messages.slice(-config.CONTEXT_MESSAGES)
        .map((m, i) => `${i + 1}. ${m.is_ai_generated ? 'Kintsu' : names.get(m.sender_id) || 'Someone'}: ${m.content.replace(/\[MEETUP_PLACES\][\s\S]*/, '(suggested places)')}`)
        .join('\n')

    // ── 2. What is happening, and what would you say? ──
    const decision = await askAIJson<{ moment: Moment; line: string; worth: number; why: string }>({
        systemPrompt: TRIO_CONFIG.SYSTEM_PROMPT,
        prompt: await loadPrompt('host.md', { PROFILES: profiles.map(describeProfile).join('\n\n'), MESSAGES: transcript }),
        schema: DECISION,
        logPrefix: '[host]',
    })

    // ── 3. Is that enough to speak? ──
    const worth = Math.min(5, Math.max(1, Number(decision.worth) || 1))
    const needed = config.SPEAK_FROM[decision.moment]
    const speak = needed !== undefined && worth >= needed && (turn === 'yes' || decision.moment === 'asked')
    const thoughtId = crypto.randomUUID()

    // Kept for tuning: what it considered saying, and why it did or didn't.
    const { error: logError } = await db.from('trio_thoughts').insert([{
        id: thoughtId,
        conversation_id: conversationId,
        trigger_message_id: messageId,
        system_type: 'system2',
        category: decision.moment,
        content: decision.line || '(nothing)',
        motivation_score: worth,
        base_score: worth,
        evaluation_reasoning: decision.why,
        was_selected: false,
    }])
    if (logError) throw logError

    const message = speak ? cleanHostMessage(decision.line) : null
    if (!message) return

    // Someone may have written in the meantime. If so, the moment has passed.
    if ((await recentMessages()).at(-1)?.id !== messageId) return

    const { data: posted, error } = await db.from('messages').insert({
        conversation_id: conversationId,
        sender_id: hostId,
        content: message,
        is_ai_generated: true,
        thought_id: thoughtId,
        thought_category: decision.moment,
        motivation_score: worth,
    }).select('id').single()
    if (error) throw error

    await db.from('trio_thoughts').update({ was_selected: true, articulated_message_id: posted?.id }).eq('id', thoughtId)
}
