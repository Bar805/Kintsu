import { useMemo } from 'react'

/** Just enough of Next.js to run the real screens in one page. */
export const nav = { path: '/', go: (_: string) => { }, refresh: () => { } }
const router = { push: (to: string) => nav.go(to), replace: (to: string) => nav.go(to), refresh: () => nav.refresh(), back: () => nav.go('/dashboard'), prefetch() { } }
export const useRouter = () => useMemo(() => router, [])
export const usePathname = () => nav.path.split('?')[0]
export class Redirect extends Error { constructor(public to: string) { super('redirect') } }
export const redirect = (to: string): never => { throw new Redirect(to) }

export const after = (job: (() => unknown) | Promise<unknown>) => { setTimeout(() => Promise.resolve(typeof job === 'function' ? job() : job).catch(err => console.error(err)), 0) }
export const NextResponse = { json: (data: unknown, init?: ResponseInit) => new Response(JSON.stringify(data), init) }
export type NextRequest = Request
export const revalidatePath = () => nav.refresh()
export const cookies = async () => ({ getAll: () => [], set() { } })

export default function Link({ href, children, ...rest }: any) {
    return <a href="#" {...rest} onClick={e => { e.preventDefault(); nav.go(href) }}>{children}</a>
}
