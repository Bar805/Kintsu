import { getAdminClient } from './supabase-admin'
import { getCognitiveConfig } from './cognitive-config'
import { GEMINI_URL, callGemini, callGeminiJson } from './gemini'
import { cleanHostMessage } from './host-voice'
import { PROFILE_COLUMNS, describeProfile, interestsOf, type ProfileForAI } from './profile-context'
import { loadPrompt } from './prompt-loader'
import { TRIO_CONFIG } from './trio-config'

/**
 * Decides whether the host should add something to a chat, and what.
 *
 *   1. Free checks: is it even the host's turn?
 *   2. Which interests matter right now?
 *   3. Come up with a few ideas (one quick, a few considered).
 *   4. Score them all together. Usually none is good enough, and it stops here.
 *   5. Turn the winner into a message, and check it before anyone sees it.
 *
 * Runs after the sender's message is delivered, so nobody waits for it.
 */

export interface ChatMessage {
    id: string
    content: string
    sender_id: string
    is_ai_generated: boolean
}

interface Idea {
    id: string
    system_type: 'system1' | 'system2'
    category: string
    content: string
    stimuli: string[]
    score: number
    reasoning: string
}

export const messagesSinceHost = (messages: ChatMessage[]) => {
    const last = messages.map(m => m.is_ai_generated).lastIndexOf(true)
    return messages.length - 1 - last
}

/** Free checks, oldest message first. No AI is called unless this says yes. */
export function isHostsTurn(messages: ChatMessage[], minMessagesBetween: number): 'no' | 'maybe' | 'asked' {
    const last = messages.at(-1)
    if (!last || last.is_ai_generated) return 'no'
    if (/\bkintsu\b/i.test(last.content)) {
        // Talking to Kintsu gets an answer. Talking about it ("Kintsu has good taste") only earns a look.
        const toKintsu = /\bkintsu\s*[,:]|\bkintsu\W*$/i.test(last.content) || last.content.includes('?')
        return toKintsu ? 'asked' : 'maybe'
    }
    const people = new Set(messages.filter(m => !m.is_ai_generated).map(m => m.sender_id))
    if (people.size < 2) return 'no'
    return messagesSinceHost(messages) >= minMessagesBetween ? 'maybe' : 'no'
}

/** The database hands vectors back as text ("[0.1,0.2]"), not as a list of numbers. */
export function toVector(value: unknown): number[] {
    if (Array.isArray(value)) return value
    if (typeof value !== 'string') return []
    try { return JSON.parse(value) } catch { return [] }
}

export function similarity(a: number[], b: number[]): number {
    if (!a.length || a.length !== b.length) return 0
    let dot = 0, magA = 0, magB = 0
    for (let i = 0; i < a.length; i++) {
        dot += a[i] * b[i]
        magA += a[i] ** 2
        magB += b[i] ** 2
    }
    return magA && magB ? dot / Math.sqrt(magA * magB) : 0
}

async function embed(text: string): Promise<number[]> {
    const res = await fetch(`${GEMINI_URL}/models/gemini-embedding-001:embedContent`, {
        method: 'POST',
        headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GOOGLE_API_KEY || '' },
        body: JSON.stringify({ content: { parts: [{ text }] }, output_dimensionality: 768 }),
        signal: AbortSignal.timeout(15_000),
    })
    if (!res.ok) throw new Error(`Embedding failed: ${res.status}`)
    return (await res.json()).embedding?.values || []
}

const IDEA_FIELDS = { category: { type: 'STRING' }, content: { type: 'STRING' } }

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
    const transcript = (count: number) => messages.slice(-count)
        .map((m, i) => `${i + 1}. ${m.is_ai_generated ? 'Kintsu' : names.get(m.sender_id) || 'Someone'}: ${m.content.replace(/\[MEETUP_PLACES\][\s\S]*/, '(suggested places)')}`)
        .join('\n')
    const people = profiles.map(describeProfile).join('\n\n')

    // ── 2. Which interests matter right now? ──
    const interests = await rankInterests(conversationId, messages.at(-1)!.content, profiles)

    // ── 3. Ideas ──
    const { data: past } = await db.from('trio_thoughts').select('content')
        .eq('conversation_id', conversationId).order('created_at', { ascending: false }).limit(config.SYSTEM2_TOP_THOUGHTS)

    const [quickPrompt, consideredPrompt] = await Promise.all([
        loadPrompt('system1-generation.md', { MESSAGES: transcript(config.SYSTEM1_CONTEXT_MESSAGES) }),
        loadPrompt('system2-generation.md', {
            COUNT: String(config.SYSTEM2_COUNT),
            PROFILES: people,
            MESSAGES: transcript(config.SYSTEM2_CONTEXT_MESSAGES),
            INTERESTS: interests.slice(0, config.SYSTEM2_TOP_INTERESTS).map((t, i) => `${i + 1}. ${t}`).join('\n') || 'None',
            PREVIOUS_THOUGHTS: (past || []).map((t, i) => `${i + 1}. ${t.content}`).join('\n') || 'None',
        }),
    ])
    const [quick, considered] = await Promise.all([
        callGeminiJson<{ category: string; content: string }>({
            prompt: quickPrompt, temperature: config.SYSTEM1_TEMPERATURE, logPrefix: '[host]',
            responseSchema: { type: 'OBJECT', properties: IDEA_FIELDS, required: ['category', 'content'] },
        }),
        callGeminiJson<{ category: string; content: string; stimuli?: string[] }[]>({
            prompt: consideredPrompt, temperature: config.SYSTEM2_TEMPERATURE, logPrefix: '[host]',
            responseSchema: {
                type: 'ARRAY',
                items: {
                    type: 'OBJECT',
                    properties: { ...IDEA_FIELDS, stimuli: { type: 'ARRAY', items: { type: 'STRING' } } },
                    required: ['category', 'content'],
                },
            },
        }),
    ])

    const ideas: Idea[] = [
        { ...quick, system_type: 'system1' as const },
        ...considered.slice(0, config.SYSTEM2_COUNT).map(t => ({ ...t, system_type: 'system2' as const })),
    ].map(t => ({ stimuli: [], ...t, id: crypto.randomUUID(), score: 1, reasoning: '' }))

    // ── 4. Score them together ──
    const scores = await callGeminiJson<{ idea: number; reasoning: string; score: number }[]>({
        prompt: await loadPrompt('thought-evaluation.md', {
            THOUGHTS: ideas.map((t, i) => `${i + 1}. ${t.content}`).join('\n'),
            PROFILES: people,
            MESSAGES: transcript(config.SYSTEM2_CONTEXT_MESSAGES),
            MESSAGES_SINCE_HOST: String(messagesSinceHost(messages)),
        }),
        temperature: config.EVALUATION_TEMPERATURE,
        logPrefix: '[host]',
        responseSchema: {
            type: 'ARRAY',
            items: {
                type: 'OBJECT',
                properties: { idea: { type: 'INTEGER' }, reasoning: { type: 'STRING' }, score: { type: 'NUMBER' } },
                required: ['idea', 'reasoning', 'score'],
            },
        },
    })
    for (const s of scores) {
        const idea = ideas[s.idea - 1]
        if (idea) Object.assign(idea, { score: Math.min(5, Math.max(1, Number(s.score) || 1)), reasoning: s.reasoning })
    }

    const best = [...ideas].sort((a, b) => b.score - a.score)[0]
    // Being asked something directly is the one case where silence would be rude.
    const speak = turn === 'asked' || best.score >= config.SELECTION_THRESHOLD

    // Kept for tuning: what it considered saying, and why it did or didn't.
    const { error: logError } = await db.from('trio_thoughts').insert(ideas.map(t => ({
        id: t.id,
        conversation_id: conversationId,
        trigger_message_id: messageId,
        system_type: t.system_type,
        category: t.category,
        content: t.content,
        motivation_score: t.score,
        base_score: t.score,
        evaluation_reasoning: t.reasoning,
        was_selected: false,
    })))
    if (logError) throw logError
    if (!speak) return

    // ── 5. Say it ──
    const prompt = await loadPrompt('articulation.md', {
        THOUGHT_CONTENT: best.content,
        PROFILES: people,
        MESSAGES: transcript(config.SYSTEM2_CONTEXT_MESSAGES),
    })
    let message: string | null = null
    for (let attempt = 0; attempt < 2 && !message; attempt++) {
        message = cleanHostMessage(await callGemini({
            systemPrompt: TRIO_CONFIG.SYSTEM_PROMPT,
            prompt,
            temperature: config.ARTICULATION_TEMPERATURE,
            responseSchema: { type: 'OBJECT', properties: { message: { type: 'STRING' } }, required: ['message'] },
            logPrefix: '[host]',
        }))
    }
    if (!message) return

    // Someone may have written in the meantime. If so, the moment has passed.
    if ((await recentMessages()).at(-1)?.id !== messageId) return

    const { data: posted, error } = await db.from('messages').insert({
        conversation_id: conversationId,
        sender_id: hostId,
        content: message,
        is_ai_generated: true,
        thought_id: best.id,
        thought_category: best.category,
        motivation_score: best.score,
    }).select('id').single()
    if (error) throw error

    await db.from('trio_thoughts').update({ was_selected: true, articulated_message_id: posted?.id }).eq('id', best.id)
}

/** Everyone's interests, most relevant to the latest message first. */
async function rankInterests(conversationId: string, latest: string, profiles: ProfileForAI[]): Promise<string[]> {
    const config = getCognitiveConfig()
    const db = getAdminClient()
    const label = (userId: string, text: string) => `${text} (${profiles.find(p => p.id === userId)?.first_name || 'Someone'})`
    const all = profiles.flatMap(p => interestsOf(p).map(text => ({ user_id: p.id, interest_text: text })))

    try {
        const { data } = await db.from('interest_saliency')
            .select('id, user_id, interest_text, saliency_score, embedding').eq('conversation_id', conversationId)
        const known = data || []
        const missing = all.filter(a => !known.some(k => k.user_id === a.user_id && k.interest_text === a.interest_text))

        const [now, ...fresh] = await Promise.all([embed(latest), ...missing.map(m => embed(m.interest_text))])
        const blend = (old: number, embedding: number[]) =>
            old * config.INTEREST_DECAY + similarity(now, embedding) * (1 - config.INTEREST_DECAY)

        const updated = known.map(k => ({ ...k, saliency_score: blend(Number(k.saliency_score), toVector(k.embedding)) }))
        const added = missing.map((m, i) => ({
            ...m, conversation_id: conversationId, embedding: fresh[i],
            saliency_score: blend(config.INITIAL_INTEREST_SALIENCY, fresh[i]),
        }))

        await Promise.all([
            ...updated.map(u => db.from('interest_saliency')
                .update({ saliency_score: u.saliency_score, last_updated_at: new Date().toISOString() }).eq('id', u.id)),
            ...(added.length ? [db.from('interest_saliency').insert(added)] : []),
        ])

        return [...updated, ...added]
            .sort((a, b) => b.saliency_score - a.saliency_score)
            .map(i => label(i.user_id, i.interest_text))
    } catch (err) {
        console.warn('[host] could not rank interests, using them as they are:', err)
        return all.map(i => label(i.user_id, i.interest_text))
    }
}
