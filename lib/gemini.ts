/** Tried in order. The 2.5 models are closed to new Google accounts, so don't go back to them. */
const SMART_FIRST = ['gemini-3.8-flash', 'gemini-3.5-flash-lite']
const FAST_FIRST = [...SMART_FIRST].reverse()
/** Overridden only by the end-to-end test, which answers with a stand-in AI. */
export const GEMINI_URL = process.env.GEMINI_URL || 'https://generativelanguage.googleapis.com/v1beta'
const ATTEMPTS_PER_MODEL = 2
const TIMEOUT_MS = 20_000

export interface GeminiCallOptions {
    systemPrompt?: string
    prompt?: string
    /** Alternating chat turns, used instead of `prompt` */
    history?: { role: 'user' | 'model'; content: string }[]
    responseSchema?: object
    responseMimeType?: string
    temperature?: number
    /** For replies someone is waiting on. Leave it off for decisions, like who to match. */
    fast?: boolean
    logPrefix?: string
}

const sleep = (ms: number) => new Promise<void>(r => setTimeout(r, ms))

/** Calls Gemini, moving to the next model when one is busy, slow or unavailable. */
export async function callGemini(options: GeminiCallOptions): Promise<string> {
    const {
        systemPrompt, prompt, history, responseSchema,
        responseMimeType = 'application/json',
        temperature,
        fast = false,
        logPrefix = '[gemini]',
    } = options

    const apiKey = process.env.GOOGLE_API_KEY
    if (!apiKey) throw new Error('GOOGLE_API_KEY not set')

    const contents = history
        ? history.map(m => ({ role: m.role, parts: [{ text: m.content || ' ' }] }))
        : [{ role: 'user', parts: [{ text: prompt || '' }] }]

    const body = JSON.stringify({
        contents,
        ...(systemPrompt ? { system_instruction: { parts: [{ text: systemPrompt }] } } : {}),
        generationConfig: {
            responseMimeType,
            thinkingConfig: { thinkingLevel: 'low' },
            ...(temperature !== undefined ? { temperature } : {}),
            ...(responseSchema ? { responseSchema } : {}),
        },
    })

    const started = Date.now()
    for (const model of fast ? FAST_FIRST : SMART_FIRST) {
        for (let attempt = 0; attempt < ATTEMPTS_PER_MODEL; attempt++) {
            try {
                const res = await fetch(`${GEMINI_URL}/models/${model}:generateContent`, {
                    method: 'POST',
                    headers: { 'Content-Type': 'application/json', 'x-goog-api-key': apiKey },
                    body,
                    signal: AbortSignal.timeout(TIMEOUT_MS),
                })

                if (res.status === 429 && attempt < ATTEMPTS_PER_MODEL - 1) {
                    await sleep(1000)
                    continue
                }
                if (!res.ok) {
                    console.warn(`${logPrefix} ${model} returned ${res.status}:`, (await res.text()).slice(0, 200))
                    break
                }

                const data = JSON.parse(await res.text())
                // Parts marked `thought` are the model's private reasoning and must never be used.
                const text = (data?.candidates?.[0]?.content?.parts || [])
                    .filter((p: { thought?: boolean }) => !p.thought)
                    .map((p: { text?: string }) => p.text || '')
                    .join('')
                if (text) {
                    console.log(`${logPrefix} ${model} answered in ${((Date.now() - started) / 1000).toFixed(1)}s`)
                    return text
                }
                console.warn(`${logPrefix} ${model} returned nothing`)
            } catch (err) {
                console.warn(`${logPrefix} ${model} failed:`, err instanceof Error ? err.message : err)
                break
            }
        }
    }

    throw new Error('All Gemini models failed')
}

/** Reads a JSON reply, tolerating code fences and raw line breaks inside strings. */
export function parseJsonReply<T>(raw: string): T {
    const unfenced = raw.trim().replace(/^```(?:json)?\s*/i, '').replace(/\s*```$/, '')
    const safe = unfenced.replace(/"(?:[^"\\]|\\.)*"/g, s => s.replace(/\n/g, '\\n').replace(/\r/g, '\\r'))
    return JSON.parse(safe) as T
}

/** Like callGemini, but always returns data in the requested shape, or throws. */
export async function callGeminiJson<T>(options: GeminiCallOptions & { responseSchema: object }): Promise<T> {
    return parseJsonReply<T>(await callGemini(options))
}
