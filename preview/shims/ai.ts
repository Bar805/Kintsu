/** Same questions as lib/ai.ts, answered through the viewer's own Claude account instead of a paid key. */
import type { AskOptions } from '../../lib/ai'
export type { AskOptions }
export const BETTER_WRITER = 'claude-sonnet-5-6'
const USUAL = 'claude-haiku-5-5'
export const ai = { status: '', changed: () => { } }
const set = (s: string) => { ai.status = s; ai.changed() }
let running = 0

export async function askAI({ systemPrompt, prompt, history, model = USUAL, fast }: AskOptions, extra = ''): Promise<string> {
    const claude = (window as any).claude
    const sample = await Promise.race([claude?.use?.('sample'), new Promise(r => setTimeout(r, 15000, null))]) as any
    if (!sample) { set('Claude can’t be reached from this page, so Kintsu can’t answer. The screens still work.'); throw new Error('no sample') }
    const turns = history?.length ? history.map(m => ({ role: m.role === 'model' ? 'assistant' : 'user', content: m.content || ' ' })) : [{ role: 'user', content: prompt || ' ' }]
    turns[0] = { ...turns[0], content: [systemPrompt, turns[0].content].filter(Boolean).join('\n\n----\n\n') }
    if (extra) turns[turns.length - 1] = { ...turns.at(-1)!, content: turns.at(-1)!.content + extra }
    running++
    set('Kintsu is thinking')
    try {
        const { text } = await sample(turns, { model, modelTier: model === USUAL ? 'quick' : 'default', effort: 'low', cache: false, signal: AbortSignal.timeout(fast ? 45_000 : 90_000) })
        if (!--running) set('')
        return text
    } catch (err: any) {
        running--
        console.warn('[preview ai]', err?.code, err?.message)
        set(err?.code === 'not_granted' ? 'You said no to using Claude here, so Kintsu can’t answer. Reload the page to be asked again.'
            : err?.code === 'rate_limited' ? 'Claude is busy or your limit is used up for now. Try again in a few minutes.' : 'Kintsu didn’t get an answer that time.')
        throw err
    }
}

export async function askAIJson<T>(options: AskOptions & { schema: Record<string, unknown> }): Promise<T> {
    const isList = options.schema.type === 'array'
    const schema = isList ? { type: 'object', properties: { items: options.schema }, required: ['items'] } : options.schema
    const text = await askAI(options, `\n\n----\n\nAnswer with one JSON object and nothing else, matching this schema:\n${JSON.stringify(schema)}`)
    const answer = JSON.parse(text.slice(text.indexOf('{'), text.lastIndexOf('}') + 1))
    for (const key of (schema.required as string[]) || []) if (!(key in answer)) throw new Error(`The answer has no ${key}`)
    return (isList ? answer.items : answer) as T
}
