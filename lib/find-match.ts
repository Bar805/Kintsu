import { getAdminClient } from './supabase-admin'
import { BETTER_WRITER, askAIJson } from './ai'
import { cleanHostMessage } from './host-voice'
import { CHARACTER } from './kintsu-character'
import { MIN_AGE, couldMeet, intentOf } from './profile-options'
import { practiceAccept, practiceIds } from './practice'
import { PROFILE_COLUMNS, describeProfile, type ProfileForAI } from './profile-context'

const POOL_SIZE = 30

const MATCH_PROMPT = `
${CHARACTER}

THE PERSON ASKING:
{REQUESTER}

WHAT THEY TOLD YOU THEY WANT:
{CONVERSATION}

PEOPLE YOU COULD INTRODUCE:
{CANDIDATES}

HOW TO CHOOSE:
1. {KIND}Anything they stated as a requirement (such as age, place or language) is a hard limit.
2. Then, how well the two would get on. Use both people's personality and interests, not only the asker's wish list.
   Similar isn't always better: a storyteller and a listener often suit each other.
3. Consider whether the OTHER person would be glad to be introduced too.
4. If nobody truly fits, answer 0. No introduction beats a bad one.

candidate: the number of your choice, or 0.
matchReason: one or two sentences to the person you chose, saying why they'd enjoy meeting the asker. Speak to them as "you".
For example: "You both cook to unwind, and you'd both rather talk until two than go out until two."
Specific and true, based only on the two profiles. Never reveal anything the asker told you in private. Calm, not salesy.
introMessage: the first thing in their chat, once both say yes. Speak to both by name. One or two short sentences.
Understated, like a friend who has a feeling about this and won't oversell it. Don't present them: no jobs, hobbies or bios. They should find those out from each other.
If you hint at something, leave it a mystery ("Dana, Omer. One of you owes me a story about a goat."). No instructions, and no promise to leave.
Every pair gets a different one, so don't reuse these: "I had a feeling you two would get on." "The hard part is the first message, and I just did it for you."
`

/** Picks the best person for a request. Runs in the background after the interview. */
export async function findMatch(requestId: string, onlyPerson?: string): Promise<void> {
    const db = getAdminClient()

    try {
        const { data: request, error } = await db.from('match_requests').select('*').eq('id', requestId).single()
        if (error) throw error
        if (request?.status !== 'searching') return

        const { data: mine, error: mineError } = await db.from('participants').select('conversation_id').eq('user_id', request.requester_id)
        if (mineError) throw mineError
        const chats = (mine || []).map(p => p.conversation_id)
        const { data: partners, error: partnersError } = chats.length
            ? await db.from('participants').select('user_id').in('conversation_id', chats)
            : { data: [], error: null }
        if (partnersError) throw partnersError

        const excluded = new Set([
            request.requester_id,
            process.env.NEXT_PUBLIC_TRIO_USER_ID, // the host has a profile too, and must never be "matched"
            ...(partners || []).map(p => p.user_id),
            ...(request.declined_user_ids || []),
        ])

        const { data: requester } = await db.from('profiles').select(PROFILE_COLUMNS).eq('id', request.requester_id).single()
        const { data: rows, error: poolError } = await db.from('profiles').select(PROFILE_COLUMNS).gte('age', MIN_AGE).limit(500)
        if (poolError) throw poolError

        const asker = (requester || { id: request.requester_id }) as unknown as ProfileForAI
        const intent = intentOf(request.conversation_history)
        // While testing with practice people, nobody real gets asked
        const practice = await practiceIds()
        const pool = shuffle(((rows || []) as unknown as ProfileForAI[])
            .filter(p => isReady(p) && !excluded.has(p.id) && couldMeet(intent, asker, p))
            .filter(p => (onlyPerson ? p.id === onlyPerson : !practice.length || practice.includes(p.id)))).slice(0, POOL_SIZE)

        const noMatch = () => db.from('match_requests').update({ status: 'no_candidates' }).eq('id', requestId)
        if (!pool.length) {
            await noMatch()
            return
        }

        const fill: Record<string, string> = {
            REQUESTER: describeProfile(asker),
            KIND: intent ? `They want ${{ date: 'a date', friend: 'a friend', work: 'a work contact' }[intent]}, and everyone below is open to that. ` : '',
            CONVERSATION: (request.conversation_history || [])
                .map((m: { role: string; content: string }) => `${m.role === 'user' ? 'Them' : 'You'}: ${m.content}`).join('\n'),
            CANDIDATES: pool.map((p, i) => `#${i + 1} ${describeProfile(p)}`).join('\n\n'),
        }
        const choose = () => askAIJson<{ candidate: number; matchReason: string; introMessage: string }>({
            prompt: MATCH_PROMPT.replace(/\{(REQUESTER|CONVERSATION|CANDIDATES|KIND)\}/g, (_, key) => fill[key]),
            logPrefix: '[matchmaker]',
            // Who meets whom, and the first words they read, deserve the better model. It is one question per search.
            model: process.env.HOST_WRITER === 'cheap' ? undefined : BETTER_WRITER,
            schema: {
                type: 'object',
                properties: { candidate: { type: 'integer' }, matchReason: { type: 'string' }, introMessage: { type: 'string' } },
                required: ['candidate', 'matchReason', 'introMessage'],
            },
        })
        // Nobody is staring at this, so when Google is busy, wait and ask again
        let choice: Awaited<ReturnType<typeof choose>> | undefined
        for (const seconds of [5, 20, 45, 0]) {
            try { choice = await choose(); break } catch (err) {
                if (!seconds) throw err
                console.warn(`[matchmaker] couldn't choose yet, trying again in ${seconds}s`)
                await new Promise(r => setTimeout(r, Number(process.env.MATCH_RETRY_MS ?? seconds * 1000)))
            }
        }
        if (!choice) throw new Error('No choice was made')

        // They may have changed their mind while we waited
        const { data: still } = await db.from('match_requests').select('status').eq('id', requestId).single()
        if (still?.status !== 'searching') return

        if (choice.candidate === 0) {
            await noMatch()
            return
        }
        const match = pool[choice.candidate - 1]
        if (!match) throw new Error('AI chose someone who is not on the list')

        const { error: saveError } = await db.from('match_requests').update({
            status: 'pending_approval',
            matched_user_id: match.id,
            match_reason: cleanHostMessage(choice.matchReason),
            intro_message: cleanHostMessage(choice.introMessage),
        }).eq('id', requestId)
        if (saveError) throw saveError
        await practiceAccept(requestId)
    } catch (err) {
        console.error('[matchmaker] search failed:', err)
        await db.from('match_requests')
            .update({ status: 'error', error_message: 'Something interrupted the search. Please try again.' })
            .eq('id', requestId)
    }
}

/** Finished setting up, and an adult. */
export const isReady = (p: ProfileForAI) =>
    Boolean(p.first_name && (p.age ?? 0) >= MIN_AGE && p.identity_chips?.length)

function shuffle<T>(items: T[]): T[] {
    for (let i = items.length - 1; i > 0; i--) {
        const j = Math.floor(Math.random() * (i + 1));
        [items[i], items[j]] = [items[j], items[i]]
    }
    return items
}
