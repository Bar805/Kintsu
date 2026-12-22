import { useEffect, useState, useSyncExternalStore } from 'react'
import { createRoot } from 'react-dom/client'
import { Toaster } from 'sonner'
import Home from '../app/page'
import Dashboard from '../app/dashboard/page'
import ProfilePage from '../app/dashboard/profile/page'
import { GET as suggestions } from '../app/api/suggestions/route'
import { ALL, SCENES } from './scenes'
import { Redirect, nav } from './shims/next'
import { ai } from './shims/ai'
import { load, save, state } from './shims/db'

// The app's own web requests stay inside the page
const realFetch = window.fetch.bind(window)
window.fetch = async (input: any, init?: any) => {
    const url = String(input?.url ?? input)
    if (url.startsWith('/api/suggestions')) return suggestions(Object.assign(new Request(new URL(url, 'https://preview.invalid')), { nextUrl: new URL(url, 'https://preview.invalid') }) as any)
    if (url.includes('places.googleapis.com')) {
        const what = JSON.parse(init.body).textQuery.split(' in ')[0]
        return new Response(JSON.stringify({ places: [{ displayName: { text: `Example place: ${what}` }, formattedAddress: 'Made up for this preview', googleMapsUri: '', primaryType: 'place' }] }))
    }
    return realFetch(input, init)
}

async function page(path: string): Promise<React.ReactNode> {
    const [route, query] = path.split('?')
    const searchParams = Promise.resolve(Object.fromEntries(new URLSearchParams(query)))
    try {
        if (route === '/') return await Home()
        if (route === '/dashboard') return await Dashboard({ searchParams })
        if (route === '/dashboard/profile') return await ProfilePage()
    } catch (err) {
        if (err instanceof Redirect) { nav.path = err.to; return page(err.to) }
        throw err
    }
    return page('/')
}

function App() {
    const [screen, setScreen] = useState<{ node: React.ReactNode; run: number }>({ node: null, run: 0 })
    const [menu, setMenu] = useState(false)
    const status = useSyncExternalStore(cb => { ai.changed = cb; return () => { } }, () => ai.status)

    useEffect(() => {
        let turn = 0
        const show = async (fresh = false) => {
            const mine = ++turn
            const node = await page(nav.path)
            if (mine === turn) setScreen(s => ({ node, run: fresh ? s.run + 1 : s.run }))
            try { sessionStorage.setItem('kintsu-path', nav.path) } catch { /* fine */ }
        }
        nav.go = to => { nav.path = to; show() }
        nav.refresh = () => { show() }
        const jump = () => {
            const key = location.hash.slice(1)
            const scene = ALL.find(s => s.key === key)
            if (scene && scene.key !== state.scene) { nav.path = scene.open(); show(true) }
        }
        addEventListener('hashchange', jump)
        if (load()) {
            try { nav.path = sessionStorage.getItem('kintsu-path') || (state.me ? '/dashboard' : '/') } catch { nav.path = '/dashboard' }
        } else nav.path = ALL[0].open()
        jump()
        show(true)
        ;(window as any).__open = (key: string) => {
            nav.path = ALL.find(s => s.key === key)!.open()
            ai.status = ''
            try { history.replaceState(null, '', '#' + key) } catch { /* fine */ }
            show(true)
        }
        addEventListener('pagehide', save)
        return () => removeEventListener('hashchange', jump)
    }, [])

    return (
        <div className="stage">
            <div className="phone"><div key={screen.run} className="relative h-full overflow-hidden bg-paper">{screen.node}</div></div>
            <button type="button" className="menu-button" aria-expanded={menu} onClick={() => setMenu(!menu)}>{menu ? 'Close' : 'Screens'}</button>
            <aside className={menu ? 'panel open' : 'panel'} aria-label="Jump to a screen">
                <h1>Kintsu, to click through</h1>
                <p>Everything works, with made-up people who write back. Nothing here is saved to the real app. Any made-up email gets you in.</p>
                {status && <p role="status" className="ai">{status}</p>}
                {SCENES.map(g => (
                    <div key={g.group}>
                        <h2>{g.group}</h2>
                        {g.scenes.map(s => (
                            <button key={s.key} type="button" aria-pressed={state.scene === s.key} onClick={() => { (window as any).__open(s.key); setMenu(false) }}>{s.label}</button>
                        ))}
                    </div>
                ))}
            </aside>
            <Toaster position="top-center" toastOptions={{ style: { background: '#38211A', color: '#EFE4D0', border: 0, borderRadius: 8, fontFamily: 'var(--font-sans)', fontSize: 16 } }} />
        </div>
    )
}

createRoot(document.getElementById('root')!).render(<App />)
