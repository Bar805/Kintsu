/** The database, kept in this browser only. Understands the same calls the app makes to the real one. */
type Row = Record<string, any>
type Tables = Record<string, Row[]>
type Listener = { event: string; table: string; filter?: string; run: (payload: { new: Row }) => void }

const KEY = 'kintsu-preview-1'
const NAMES = ['profiles', 'conversations', 'participants', 'messages', 'match_requests', 'trio_thoughts']
export const HOST = '00000000-0000-4000-8000-000000000255'
export const state: { me: string | null; scene: string; tables: Tables } = { me: null, scene: 'welcome', tables: {} }

export function load(): boolean {
    try {
        const saved = JSON.parse(localStorage.getItem(KEY) || 'null')
        if (saved?.tables) { Object.assign(state, saved); return true }
    } catch { /* storage can be off */ }
    return false
}
export function save() { try { localStorage.setItem(KEY, JSON.stringify(state)) } catch { /* fine */ } }
export function fill(tables: Tables, me: string | null, scene: string) {
    state.tables = Object.fromEntries(NAMES.map(n => [n, tables[n] || []]))
    state.me = me
    state.scene = scene
    save()
}

const listeners = new Set<Listener>()
function tell(event: string, table: string, rows: Row[]) {
    save()
    const copies = rows.map(r => structuredClone(r))
    setTimeout(() => {
        for (const row of copies) for (const l of [...listeners]) {
            const [column, value] = l.filter?.split('=eq.') ?? []
            if (l.table === table && (l.event === '*' || l.event === event) && (!column || String(row[column]) === value)) l.run({ new: row })
        }
    }, 30)
}

let clock = 0
const stamp = () => new Date((clock = Math.max(clock + 1, Date.now()))).toISOString()
const defaults = (table: string): Row => table === 'match_requests'
    ? { declined_user_ids: [], conversation_history: [], updated_at: stamp(), expires_at: new Date(Date.now() + 864e5).toISOString() }
    : {}

function from(name: string) {
    const all = () => (state.tables[name] ||= [])
    const tests: ((r: Row) => boolean)[] = []
    let action = 'select', payload: any, by = '', newestFirst = false, max = Infinity
    const less = (a: any, b: any) => a !== null && a !== undefined && a < b

    const run = (): Row[] => {
        if (action === 'insert' || action === 'upsert') {
            const rows = [payload].flat().map(r => ({ id: crypto.randomUUID(), created_at: stamp(), ...defaults(name), ...r, ...(r.id ? {} : { id: crypto.randomUUID() }) }))
            if (action === 'upsert') state.tables[name] = all().filter(o => !rows.some(r => r.id === o.id))
            all().push(...rows)
            tell('INSERT', name, rows)
            return rows
        }
        let rows = all().filter(r => tests.every(t => t(r)))
        if (action === 'update') {
            rows.forEach(r => Object.assign(r, payload, { updated_at: stamp() }))
            if (rows.length) tell('UPDATE', name, rows)
        } else if (action === 'delete') {
            state.tables[name] = all().filter(r => !rows.includes(r))
            save()
        }
        if (by) rows = [...rows].sort((a, b) => (a[by] < b[by] ? -1 : a[by] > b[by] ? 1 : 0) * (newestFirst ? -1 : 1))
        rows = rows.slice(0, max)
        return name === 'conversations' ? rows.map(c => ({ ...c, participants: (state.tables.participants || []).filter(p => p.conversation_id === c.id) })) : rows
    }
    const one = (strict: boolean) => Promise.resolve().then(() => {
        const row = run()[0]
        return { data: row ? structuredClone(row) : null, error: !row && strict ? { code: 'PGRST116', message: 'none' } : null }
    })
    const keep = (t: (r: Row) => boolean) => { tests.push(t); return q }
    const q: any = {
        select: () => q,
        insert: (p: any) => { action = 'insert'; payload = p; return q },
        upsert: (p: any) => { action = 'upsert'; payload = p; return q },
        update: (p: any) => { action = 'update'; payload = p; return q },
        delete: () => { action = 'delete'; return q },
        eq: (k: string, v: any) => keep(r => r[k] === v),
        neq: (k: string, v: any) => keep(r => r[k] !== v),
        in: (k: string, v: any[]) => keep(r => v.includes(r[k])),
        gte: (k: string, v: any) => keep(r => r[k] != null && r[k] >= v),
        lt: (k: string, v: any) => keep(r => less(r[k], v)),
        not: (k: string, _is: string, v: any) => keep(r => (r[k] ?? null) !== v),
        order: (k: string, o?: { ascending?: boolean }) => { by = k; newestFirst = o?.ascending === false; return q },
        limit: (n: number) => { max = n; return q },
        single: () => one(true),
        maybeSingle: () => one(false),
        then: (yes: any, no: any) => Promise.resolve().then(() => ({ data: structuredClone(run()), error: null })).then(yes, no),
    }
    return q
}

const user = () => (state.me ? { id: state.me } : null)
const photos = new Map<string, string>()

export const client: any = {
    from,
    auth: {
        getUser: async () => ({ data: { user: user() }, error: null }),
        // Any made-up email gets in. Nothing typed here is kept or sent anywhere.
        signUp: async () => { const id = crypto.randomUUID(); from('profiles').insert({ id }).then(() => { }); state.me = id; return { data: { session: {} }, error: null } },
        signInWithPassword: async () => { state.me = state.tables.profiles.find(p => p.id === 'me')?.id ?? 'me'; return { data: { session: {} }, error: null } },
        signOut: async () => { state.me = null; save(); return { error: null } },
        admin: {
            createUser: async () => { const id = crypto.randomUUID(); await from('profiles').insert({ id }); return { data: { user: { id } }, error: null } },
            deleteUser: async () => ({ error: null }),
        },
    },
    channel: () => {
        const mine: Listener[] = []
        const c: any = {
            mine,
            on: (_: string, f: any, run: Listener['run']) => { mine.push({ ...f, run }); return c },
            subscribe: () => { mine.forEach(l => listeners.add(l)); return c },
        }
        return c
    },
    removeChannel: (c: any) => c.mine.forEach((l: Listener) => listeners.delete(l)),
    storage: {
        from: () => ({
            upload: async (path: string, file: Blob) => {
                photos.set(path, await new Promise(done => { const r = new FileReader(); r.onload = () => done(String(r.result)); r.readAsDataURL(file) }))
                return { error: null }
            },
            getPublicUrl: (path: string) => ({ data: { publicUrl: photos.get(path) || '' } }),
        }),
    },
}
