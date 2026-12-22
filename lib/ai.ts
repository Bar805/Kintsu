/** The only place that talks to the AI (Claude). Everything else asks through askAI or askAIJson. */
const MODEL = 'claude-haiku-5-5'
/** Writes funnier, more natural lines, for twenty times the price. */
export const BETTER_WRITER = 'claude-sonnet-5-6'
/** Overridden only by tests, which answer with a stand-in AI. */
const AI_URL = process.env.AI_URL || 'https://api.anthropic.com'
/** Pauses before trying again when the AI is busy. */
const RETRY_PAUSES_MS = [500, 2000]

export interface AskOptions {
    systemPrompt?: string
    prompt?: string
    /** Alternating chat turns, used instead of `prompt` */
    history?: { role: 'user' | 'model'; content: string }[]
    /** For replies someone is waiting on: answers right away. Leave it off for decisions, like who to match, so it thinks first. */
    fast?: boolean
    /** Another model than the usual one */
    model?: string
    logPrefix?: string
}
type Schema = Record<string, unknown>

/** Asks for plain text. Throws if no answer comes. */
export const askAI = (options: AskOptions) => send(options)

/** Asks for data in a given shape. Throws if no answer comes. */
export async function askAIJson<T>(options: AskOptions & { schema: Schema }): Promise<T> {
    // The answer must be an object at the top, so lists travel inside one
    const isList = options.schema.type === 'array'
    const schema = strict(isList ? { type: 'object', properties: { items: options.schema }, required: ['items'] } : options.schema)
    const answer = JSON.parse(await send(options, schema as Schema))
    return (isList ? answer.items : answer) as T
}

/** The AI only guarantees the shape when every object says it allows nothing extra. */
function strict(node: unknown): unknown {
    if (Array.isArray(node)) return node.map(strict)
    if (!node || typeof node !== 'object') return node
    const copy = Object.fromEntries(Object.entries(node).map(([k, v]) => [k, strict(v)]))
    return copy.type === 'object' ? { ...copy, additionalProperties: false } : copy
}

async function send({ systemPrompt, prompt, history, fast, model = MODEL, logPrefix = '[ai]' }: AskOptions, schema?: Schema): Promise<string> {
    const key = process.env.ANTHROPIC_API_KEY
    if (!key) throw new Error('ANTHROPIC_API_KEY is missing from .env.local')

    const body = JSON.stringify({
        model,
        max_tokens: fast ? 1000 : 8000, // thinking counts towards this
        ...(systemPrompt ? { system: systemPrompt } : {}),
        messages: history
            ? history.map(m => ({ role: m.role === 'model' ? 'assistant' : 'user', content: m.content || ' ' }))
            : [{ role: 'user', content: prompt || ' ' }],
        ...(fast ? { thinking: { type: 'disabled' } } : {}),
        output_config: { effort: 'low', ...(schema ? { format: { type: 'json_schema', schema } } : {}) },
    })

    let problem = ''
    for (let attempt = 0; attempt <= RETRY_PAUSES_MS.length; attempt++) {
        if (attempt) await new Promise(r => setTimeout(r, Number(process.env.AI_RETRY_MS ?? RETRY_PAUSES_MS[attempt - 1])))
        const started = Date.now()
        const seconds = () => `${((Date.now() - started) / 1000).toFixed(1)}s`
        try {
            const res = await fetch(`${AI_URL}/v1/messages`, {
                method: 'POST',
                headers: { 'content-type': 'application/json', 'x-api-key': key, 'anthropic-version': '2023-06-01' },
                body,
                signal: AbortSignal.timeout(fast ? 10_000 : 40_000),
            })
            const raw = await res.text()
            if (!res.ok) {
                problem = `returned ${res.status} after ${seconds()}: ${raw.slice(0, 300)}`
                console.warn(`${logPrefix} the AI ${problem}`)
                // Busy or broken on their side: worth another try. Anything else (a bad key, no credit) will only fail again.
                if (res.status === 429 || res.status >= 500) continue
                break
            }
            const data = JSON.parse(raw)
            // Only finished text counts. Thinking comes in separate blocks and must never be used.
            const text = (data.content || []).filter((b: { type: string }) => b.type === 'text').map((b: { text: string }) => b.text).join('')
            if (text && data.stop_reason === 'end_turn') {
                console.log(`${logPrefix} answered in ${seconds()}`)
                return text
            }
            problem = `gave no usable answer (${data.stop_reason})`
            console.warn(`${logPrefix} the AI ${problem}`)
        } catch (err) {
            problem = `failed after ${seconds()}: ${err instanceof Error ? err.message : err}`
            console.warn(`${logPrefix} the AI ${problem}`)
        }
    }
    throw new Error(`The AI ${problem}`)
}
