// A stand-in for Supabase and Gemini, so the whole app can be tested without real accounts, keys or data.
import http from 'node:http'

export const uid = n => `00000000-0000-4000-8000-${String(n).padStart(12, '0')}`
export const HOST = uid(255)

export function startFakeBackend(port, tables, ai) {
    const b64 = o => Buffer.from(JSON.stringify(o)).toString('base64url')
    const exp = Math.floor(Date.now() / 1000) + 86400
    const user = id => ({ id, aud: 'authenticated', role: 'authenticated', email: 'x@example.com', app_metadata: {}, user_metadata: {}, created_at: new Date().toISOString() })
    let clock = Date.now()

    const server = http.createServer(async (req, res) => {
        let body = ''
        for await (const chunk of req) body += chunk
        const url = new URL(req.url, 'http://x')
        const send = (status, data) => {
            res.writeHead(status, { 'content-type': 'application/json', 'access-control-allow-origin': '*', 'access-control-allow-headers': '*', 'access-control-allow-methods': '*' })
            res.end(data === undefined ? '' : JSON.stringify(data))
        }
        if (req.method === 'OPTIONS') return send(200, {})

        if (url.pathname.startsWith('/gemini')) {
            if (url.pathname.endsWith(':embedContent')) return send(200, { embedding: { values: Array(768).fill(0.1) } })
            const answer = await ai(JSON.parse(body))
            return typeof answer === 'number' ? send(answer, {}) : send(200, { candidates: [{ content: { parts: [{ text: answer.plain ?? JSON.stringify(answer) }] } }] })
        }
        if (url.pathname === '/auth/v1/token') {
            const id = tables.logins[JSON.parse(body).email]
            if (!id) return send(400, { error_code: 'invalid_credentials', msg: 'Invalid login credentials' })
            return send(200, { access_token: `${b64({ alg: 'HS256' })}.${b64({ sub: id, exp, role: 'authenticated' })}.c2ln`, token_type: 'bearer', expires_in: 86400, expires_at: exp, refresh_token: 'r', user: user(id) })
        }
        if (url.pathname === '/auth/v1/user') return send(200, user(JSON.parse(Buffer.from(req.headers.authorization.split('.')[1], 'base64url')).sub))

        if (url.pathname.startsWith('/auth/v1/admin/users')) {
            if (req.method === 'DELETE') return send(200, {})
            const id = crypto.randomUUID()
            tables.profiles.push({ id }) // the real database does this with a trigger
            return send(200, { ...user(id), ...JSON.parse(body) })
        }
        // Live updates aren't simulated, so the test reloads pages instead
        if (!url.pathname.startsWith('/rest/')) return send(404, {})

        const name = url.pathname.split('/')[3]
        const table = (tables[name] ||= [])
        const value = v => (v === 'null' ? null : v)
        const tests = [...url.searchParams].filter(([k]) => !['select', 'order', 'limit', 'columns'].includes(k)).map(([key, raw]) => {
            const parts = raw.match(/^(not\.)?(eq|neq|in|lt|gte|is)\.(.*)$/s)
            if (!parts) throw new Error(`The fake database does not understand ${key}=${raw} on ${name}`)
            const [, not, op, arg] = parts
            const list = arg.replace(/^\(|\)$/g, '').replaceAll('"', '').split(',')
            return row => {
                const v = row[key] ?? null
                const hit = { eq: String(v) === arg, neq: String(v) !== arg, in: list.includes(String(v)), lt: v !== null && v < arg, gte: v !== null && (isNaN(arg) ? v >= arg : Number(v) >= Number(arg)), is: v === value(arg) }[op]
                return not ? !hit : hit
            }
        })
        let rows = table.filter(r => tests.every(t => t(r)))
        if (req.method === 'POST') {
            if (req.headers.prefer?.includes('merge-duplicates')) for (const r of [JSON.parse(body)].flat()) tables[name] = tables[name].filter(o => o.id !== r.id)
            rows = [JSON.parse(body)].flat().map(r => ({ id: crypto.randomUUID(), created_at: new Date(clock += 1000).toISOString(), ...(name === 'match_requests' ? { declined_user_ids: [], expires_at: new Date(Date.now() + 864e5).toISOString() } : {}), ...r }))
            tables[name].push(...rows)
        } else if (req.method === 'PATCH') {
            rows.forEach(r => Object.assign(r, JSON.parse(body), { updated_at: new Date().toISOString() }))
        } else if (req.method === 'DELETE') {
            tables[name] = table.filter(r => !rows.includes(r))
        } else {
            const [by, dir] = (url.searchParams.get('order') || '').split('.')
            if (by) rows = [...rows].sort((a, b) => (a[by] < b[by] ? -1 : 1) * (dir === 'desc' ? -1 : 1))
            rows = rows.slice(0, Number(url.searchParams.get('limit') || 1e9))
            if (name === 'conversations') rows = rows.map(c => ({ ...c, participants: tables.participants.filter(p => p.conversation_id === c.id) }))
        }
        if (req.headers.accept?.includes('pgrst.object')) return rows[0] ? send(200, rows[0]) : send(406, { code: 'PGRST116', message: 'none' })
        send(200, rows)
    })
    return new Promise(done => server.listen(port, () => done(server)))
}
