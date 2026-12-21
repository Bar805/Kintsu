import Link from 'next/link'

export default function Tabs({ current }: { current: 'home' | 'you' }) {
    const tab = (key: 'home' | 'you', href: string, label: string, art: React.ReactNode) => (
        <Link href={href} aria-current={current === key ? 'page' : undefined} className={`flex h-16 flex-1 items-center justify-center gap-2.5 text-lg ${current === key ? 'font-semibold' : ''}`}>
            <svg viewBox="0 0 24 24" className={`size-5 ${current === key ? '' : 'opacity-60'}`} aria-hidden="true">{art}</svg>
            {label}
        </Link>
    )
    return (
        <nav className="flex shrink-0 bg-shade pb-[env(safe-area-inset-bottom)]">
            {tab('home', '/dashboard', 'Home', <><path d="M0,24 A12,12 0 0 1 24,24 Z" fill="#BF4720" /><rect y="0" width="24" height="10" fill="#38211A" /></>)}
            {tab('you', '/dashboard/profile', 'You', <><circle cx="12" cy="7" r="7" fill="#1B5658" /><path d="M0,24 A12,9 0 0 1 24,24 Z" fill="#38211A" /></>)}
        </nav>
    )
}
