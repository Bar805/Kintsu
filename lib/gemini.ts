/** Tried in order. The 2.5 models are closed to new Google accounts, so don't go back to them. */
const SMART = ['gemini-3.8-flash', 'gemini-3.6-flash', 'gemini-3.5-flash-lite']
/** Raced: each gets a head start, then the next one joins. The first good answer wins. */
const FAST = ['gemini-3.5-flash-lite', 'gemini-3.6-flash', 'gemini-3.1-flash-lite']
const HEAD_START_MS = 3_000
const FAST_LIMIT_MS = 10_000
/** How long to think first. Less is faster. Models left out use their own default. */
const THINKING: Record<string, { fast: string; smart: string }> = {
    'gemini-3.8-flash': { fast: 'low', smart: 'low' },
    'gemini-3.6-flash': { fast: 'minimal', smart: 'low' },
    'gemini-3.5-flash-lite': { fast: 'minimal', smart: 'low' },
}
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

/** Calls Gemini, moving to another model when one is busy, slow or unavailable. */
export async function callGemini(options: GeminiCallOptions): Promise<string> {
    if (!process.env.GOOGLE_API_KEY) throw new Error('GOOGLE_API_KEY not set')

    // GEMINI_PATIENT is for the bot conversations, where nobody is waiting and saving calls matters more
    if (options.fast && !process.env.GEMINI_PATIENT) return race(options)

    for (const model of options.fast ? FAST : SMART) {
        for (let attempt = 0; attempt < ATTEMPTS_PER_MODEL; attempt++) {
            const { text, retry } = await ask(model, options, AbortSignal.timeout(TIMEOUT_MS))
            if (text) return text
            if (!retry) break
            if (attempt < ATTEMPTS_PER_MODEL - 1) await sleep(1000)
        }
    }
    throw new Error('All Gemini models failed')
}

function race(options: GeminiCallOptions): Promise<string> {
    const stop = new AbortController()
    return new Promise<string>((resolve, reject) => {
        let next = 0, running = 0
        let timer: ReturnType<typeof setTimeout>
        const limit = setTimeout(() => finish(() => reject(new Error('No Gemini model answered in time'))), FAST_LIMIT_MS)
        const finish = (settle: () => void) => { clearTimeout(limit); clearTimeout(timer); settle(); stop.abort() }

        const startNext = () => {
            clearTimeout(timer)
            const model = FAST[next++]
            if (!model) {
                if (!running) finish(() => reject(new Error('All Gemini models failed')))
                return
            }
            running++
            timer = setTimeout(startNext, HEAD_START_MS)
            ask(model, options, stop.signal).then(({ text }) => {
                running--
                if (stop.signal.aborted) return
                if (text) finish(() => resolve(text))
                else startNext() // it failed, so don't wait out its head start
            })
        }
        startNext()
    })
}

/** One question to one model. Never throws: no text means it didn't work. */
async function ask(model: string, options: GeminiCallOptions, signal: AbortSignal): Promise<{ text?: string; retry?: boolean }> {
    const { systemPrompt, prompt, history, responseSchema, responseMimeType = 'application/json', temperature, fast, logPrefix = '[gemini]' } = options
    const thinkingLevel = THINKING[model]?.[fast ? 'fast' : 'smart']
    const started = Date.now()
    try {
        const res = await fetch(`${GEMINI_URL}/models/${model}:generateContent`, {
            method: 'POST',
            headers: { 'Content-Type': 'application/json', 'x-goog-api-key': process.env.GOOGLE_API_KEY! },
            signal,
            body: JSON.stringify({
                contents: history
                    ? history.map(m => ({ role: m.role, parts: [{ text: m.content || ' ' }] }))
                    : [{ role: 'user', parts: [{ text: prompt || '' }] }],
                ...(systemPrompt ? { system_instruction: { parts: [{ text: systemPrompt }] } } : {}),
                generationConfig: {
                    responseMimeType,
                    ...(thinkingLevel ? { thinkingConfig: { thinkingLevel } } : {}),
                    ...(temperature !== undefined ? { temperature } : {}),
                    ...(responseSchema ? { responseSchema } : {}),
                },
            }),
        })
        const seconds = () => ((Date.now() - started) / 1000).toFixed(1)
        if (!res.ok) {
            console.warn(`${logPrefix} ${model} returned ${res.status} after ${seconds()}s:`, (await res.text()).slice(0, 200))
            return { retry: res.status === 429 }
        }
        const data = JSON.parse(await res.text())
        // Parts marked `thought` are the model's private reasoning and must never be used.
        const text = (data?.candidates?.[0]?.content?.parts || [])
            .filter((p: { thought?: boolean }) => !p.thought)
            .map((p: { text?: string }) => p.text || '')
            .join('')
        console.log(`${logPrefix} ${model} ${text ? 'answered' : 'returned nothing'} in ${seconds()}s`)
        return { text, retry: !text }
    } catch (err) {
        if (!(fast && signal.aborted)) console.warn(`${logPrefix} ${model} failed:`, err instanceof Error ? err.message : err)
        return {}
    }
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
