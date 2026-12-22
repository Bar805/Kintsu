/* A tiny in-memory stand-in for the database, so tests can check what was really saved. */
type Row = Record<string, any>

export function createMemoryDb(tables: Record<string, Row[]>) {
    let nextId = 1
    const from = (name: string) => {
        const table = (tables[name] ||= [])
        const filters: ((r: Row) => boolean)[] = []
        let action: 'select' | 'insert' | 'update' | 'delete' = 'select'
        let payload: any, newestFirst = false, max = Infinity

        const run = () => {
            if (action === 'insert') {
                const rows = [payload].flat().map(r => ({ id: `new-${nextId++}`, status: undefined, ...r }))
                table.push(...rows)
                return rows
            }
            const hits = table.filter(r => filters.every(f => f(r)))
            if (action === 'update') hits.forEach(r => Object.assign(r, payload))
            return (newestFirst ? [...hits].reverse() : hits).slice(0, max)
        }
        const one = (strict: boolean) => async () => {
            const row = run()[0]
            return { data: row ? { ...row } : null, error: !row && strict ? { message: 'none' } : null }
        }
        const q: any = {
            select: () => q,
            insert: (p: any) => { action = 'insert'; payload = p; return q },
            update: (p: any) => { action = 'update'; payload = p; return q },
            delete: () => { action = 'delete'; return q },
            eq: (k: string, v: any) => { filters.push(r => r[k] === v); return q },
            neq: (k: string, v: any) => { filters.push(r => r[k] !== v); return q },
            in: (k: string, v: any[]) => { filters.push(r => v.includes(r[k])); return q },
            gte: (k: string, v: any) => { filters.push(r => r[k] >= v); return q },
            lt: (k: string, v: any) => { filters.push(r => r[k] < v); return q },
            order: (_: string, o?: { ascending?: boolean }) => { newestFirst = o?.ascending === false; return q },
            limit: (n: number) => { max = n; return q },
            single: one(true),
            maybeSingle: one(false),
            then: (resolve: any, reject: any) => Promise.resolve({ data: run().map(r => ({ ...r })), error: null }).then(resolve, reject),
        }
        return q
    }
    return { from, tables, auth: { getUser: async () => ({ data: { user: { id: 'alex' } }, error: null }) } }
}

/** Answers AI calls in order. Each entry is the data the AI would return, or an error status. */
export function aiReplies(...replies: any[]) {
    const prompts: string[] = []
    const fetchMock = async (_url: string, init: any) => {
        prompts.push(init.body)
        const next = replies.shift()
        if (next === undefined) throw new Error('unexpected AI call')
        if (typeof next === 'number') return { ok: false, status: next, text: async () => 'busy' }
        return aiAnswer(next)
    }
    return { fetchMock, prompts }
}
export const aiAnswer = (next: any) => ({
    ok: true, status: 200,
    text: async () => JSON.stringify({
        stop_reason: 'end_turn',
        content: Array.isArray(next.content) ? next.content : [{ type: 'text', text: typeof next === 'string' ? next : JSON.stringify(Array.isArray(next) ? { items: next } : next) }],
    }),
})
