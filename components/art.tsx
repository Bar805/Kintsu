import type { Dials } from '@/types/database'
import { readDials } from '@/lib/profile-options'

export const C = { paper: '#EFE4D0', ink: '#38211A', orange: '#BF4720', teal: '#1B5658', mustard: '#E2A72E', tan: '#D9B99B' }

/** Pie slices stacked largest first, which read as rings. Angles in quarter turns. */
function Rings({ x, y, r, colors, from, to }: { x: number; y: number; r: number; colors: string[]; from: number; to: number }) {
    const at = (radius: number, quarter: number) => {
        const a = (quarter * Math.PI) / 2
        return `${(x + radius * Math.cos(a)).toFixed(2)},${(y + radius * Math.sin(a)).toFixed(2)}`
    }
    return (
        <>
            {colors.map((color, i) => {
                const radius = (r * (colors.length - i)) / colors.length
                return <path key={i} fill={color} d={`M${x},${y} L${at(radius, from)} A${radius},${radius} 0 0 1 ${at(radius, to)} Z`} />
            })}
        </>
    )
}

/** Colors for the four squares, a background and a shape each: rings, circle, half circle, bars. */
const COATS = [
    [C.paper, C.orange, C.teal, C.mustard, C.orange, C.paper, C.mustard, C.ink],
    [C.ink, C.mustard, C.orange, C.paper, C.ink, C.tan, C.orange, C.ink],
    [C.teal, C.paper, C.tan, C.teal, C.teal, C.mustard, C.tan, C.teal],
    [C.mustard, C.orange, C.orange, C.mustard, C.mustard, C.paper, C.orange, C.paper],
    [C.tan, C.teal, C.ink, C.tan, C.teal, C.tan, C.tan, C.ink],
    [C.teal, C.mustard, C.mustard, C.ink, C.ink, C.mustard, C.mustard, C.teal],
    [C.tan, C.ink, C.ink, C.paper, C.tan, C.orange, C.ink, C.paper],
    [C.orange, C.tan, C.tan, C.orange, C.teal, C.paper, C.tan, C.teal],
]

function hashOf(name: string) {
    let hash = 7
    for (const ch of name.trim().toLowerCase()) hash = (hash * 31 + ch.charCodeAt(0)) >>> 0
    return hash
}

/**
 * A person's own pattern. Their name picks the colors and which way up it sits, their five dials draw the shapes. Every setting has to look good:
 * nothing shrinks to a speck, so nobody is tempted to answer for looks.
 */
export function Pattern({ dials, name, className, label }: { dials: Partial<Dials> | null | undefined; name?: string | null; className?: string; label?: string }) {
    let hash = hashOf(name || '')
    hash = Math.imul(hash ^ (hash >>> 15), 0x2c1b3c79) >>> 0 // similar names shouldn't get similar colors
    hash = (hash ^ (hash >>> 13)) >>> 0
    const coat = name?.trim() ? COATS[hash % COATS.length] : COATS[0]
    const turn = name?.trim() ? ((hash >>> 6) % 4) * 90 : 0
    const d = readDials(dials)
    const rings = 2 + Math.round(d.energy / 25)
    const ringWidth = 100 / (2 * rings)
    const ringPath = Array.from({ length: rings }, (_, i) => {
        const r = 100 - ringWidth / 2 - i * 2 * ringWidth
        return `M${r.toFixed(2)},100 A${r.toFixed(2)},${r.toFixed(2)} 0 0 0 0,${(100 - r).toFixed(2)}`
    }).join(' ')
    const bars = 2 + Math.round(d.structure / 20)
    const barWidth = 100 / (2 * bars + 1)
    const barPath = Array.from({ length: bars }, (_, i) => `M${(barWidth * (1.5 + 2 * i)).toFixed(2)},100 V200`).join(' ')

    return (
        <svg viewBox="0 0 200 200" className={className} {...(label ? { role: 'img', 'aria-label': label } : { 'aria-hidden': true })}>
            <g transform={`rotate(${turn} 100 100)`}>
                <rect width="100" height="100" fill={coat[0]} />
                <path d={ringPath} fill="none" stroke={coat[1]} strokeWidth={ringWidth} />
                <rect x="100" width="100" height="100" fill={coat[2]} />
                <circle cx="150" cy="50" r={24 + d.curiosity * 0.2} fill={coat[3]} />
                <rect y="100" width="100" height="100" fill={coat[6]} />
                <path d={barPath} stroke={coat[7]} strokeWidth={barWidth} />
                <rect x="100" y="100" width="100" height="100" fill={coat[4]} />
                <path d="M100,150 A50,50 0 0 1 200,150 Z" fill={coat[5]} transform={`rotate(${Math.round(d.candor * 1.8)} 150 150)`} />
                <circle cx="150" cy="150" r={15 + d.feeling * 0.15} fill={coat[4] === C.ink ? C.orange : C.ink} />
            </g>
        </svg>
    )
}

/** A face if they added one, otherwise their pattern. */
export function Avatar({ src, dials, name, className = 'size-12' }: { src?: string | null; name?: string | null; dials?: Partial<Dials> | null; className?: string }) {
    return (
        <span className={`block shrink-0 overflow-hidden rounded-full ${className}`}>
            {/* eslint-disable-next-line @next/next/no-img-element */}
            {src ? <img src={src} alt="" className="size-full object-cover" /> : <Pattern dials={dials} name={name} className="size-full" />}
        </span>
    )
}

/** Two people's halves meeting to make one circle. Each half has as many rings as that person's energy. */
export function Meeting({ left, right, className }: { left?: Partial<Dials> | null; right?: Partial<Dials> | null; className?: string }) {
    const count = (d?: Partial<Dials> | null) => 3 + Math.round(readDials(d).energy / 34)
    const cycle = (palette: string[], n: number) => Array.from({ length: n }, (_, i) => palette[i % palette.length])
    return (
        <svg viewBox="0 0 390 300" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden="true">
            <rect width="195" height="300" fill={C.mustard} />
            <rect x="195" width="195" height="300" fill={C.teal} />
            <Rings x={195} y={150} r={132} from={1} to={3} colors={cycle([C.orange, C.paper, C.ink], count(left))} />
            <Rings x={195} y={150} r={132} from={-1} to={1} colors={cycle([C.paper, C.orange, C.mustard], count(right))} />
        </svg>
    )
}

/** Still looking: the halves turn, but haven't met. */
export function Searching({ className }: { className?: string }) {
    return (
        <svg viewBox="0 0 120 120" className={className} aria-hidden="true">
            <rect width="120" height="120" fill={C.teal} />
            <g className="turning"><circle cx="60" cy="60" r="50" fill="none" /><Rings x={60} y={60} r={50} from={1} to={3} colors={[C.orange, C.paper, C.mustard]} /></g>
            <g className="turning-back"><circle cx="60" cy="60" r="28" fill={C.teal} /><Rings x={60} y={60} r={28} from={-1} to={1} colors={[C.mustard, C.ink]} /></g>
        </svg>
    )
}

export function HostMark({ className }: { className?: string }) {
    return (
        <svg viewBox="0 0 84 84" className={className} aria-hidden="true">
            <rect width="84" height="84" fill={C.orange} />
            <Rings x={84} y={42} r={42} from={1} to={3} colors={[C.paper, C.ink, C.orange]} />
        </svg>
    )
}

export function Logo() {
    return (
        <span className="flex items-center gap-2.5 text-2xl font-semibold tracking-tight">
            <svg viewBox="0 0 44 22" className="h-[22px] w-11" aria-hidden="true">
                <circle cx="11" cy="11" r="11" fill={C.orange} />
                <rect x="22" width="22" height="22" fill={C.teal} />
            </svg>
            kintsu
        </span>
    )
}

const PALETTES = [
    [C.orange, C.paper, C.ink], [C.teal, C.mustard, C.paper], [C.mustard, C.ink, C.orange],
    [C.ink, C.tan, C.orange], [C.tan, C.teal, C.paper], [C.teal, C.paper, C.orange],
]

/** A small tile for a badge. The same word always gets the same tile. */
export function Tile({ name, className }: { name: string; className?: string }) {
    const hash = hashOf(name)
    const [bg, a, b] = PALETTES[hash % PALETTES.length]
    const turn = ((hash >>> 5) % 4) * 90
    const shapes = [
        <Rings key="s" x={0} y={60} r={60} from={3} to={4} colors={[a, bg, b]} />,
        <g key="s"><circle cx="30" cy="30" r="24" fill={a} /><circle cx="30" cy="30" r="10" fill={b} /></g>,
        <g key="s"><path d="M0,0 H60 L0,60 Z" fill={a} /><circle cx="42" cy="42" r="9" fill={b} /></g>,
        <g key="s"><path d="M0,30 A30,30 0 0 1 60,30 Z" fill={a} /><path d="M0,60 A30,30 0 0 1 60,60 Z" fill={b} /></g>,
        <g key="s"><path d="M10,0 V60 M30,0 V60 M50,0 V60" stroke={a} strokeWidth="10" /><circle cx="30" cy="30" r="13" fill={b} /></g>,
        <g key="s"><path d="M0,0 A60,60 0 0 1 60,60 A60,60 0 0 1 0,0 Z" fill={a} /><circle cx="46" cy="14" r="8" fill={b} /></g>,
        <Rings key="s" x={30} y={60} r={30} from={2} to={4} colors={[a, b]} />,
    ]
    return (
        <svg viewBox="0 0 60 60" className={className} aria-hidden="true">
            <rect width="60" height="60" fill={bg} />
            <g transform={`rotate(${turn} 30 30)`}>{shapes[(hash >>> 9) % shapes.length]}</g>
        </svg>
    )
}

/** The wall of arches on the first screen. */
export function Wall({ className }: { className?: string }) {
    const U = 130
    const corner: Record<string, [number, number, number]> = { tl: [0, 0, 0], tr: [U, 0, 1], br: [U, U, 2], bl: [0, U, 3] }
    const arc = (w: string, colors: string[]) => <Rings x={corner[w][0]} y={corner[w][1]} r={U} from={corner[w][2]} to={corner[w][2] + 1} colors={colors} />
    const cells: [string, React.ReactNode][] = [
        [C.paper, arc('br', [C.orange, C.mustard, C.ink, C.paper])],
        [C.paper, arc('bl', [C.orange, C.mustard, C.ink, C.paper])],
        [C.teal, <circle key="c" cx="65" cy="65" r="40" fill={C.mustard} />],
        [C.teal, <Rings key="c" x={65} y={130} r={65} from={2} to={4} colors={[C.paper, C.orange, C.teal]} />],
        [C.mustard, <Rings key="c" x={65} y={0} r={65} from={0} to={2} colors={[C.ink, C.tan, C.mustard]} />],
        [C.orange, arc('tl', [C.paper, C.teal, C.orange])],
        [C.tan, arc('tr', [C.ink, C.orange, C.tan])],
        [C.ink, <g key="c"><circle cx="65" cy="65" r="65" fill={C.orange} /><circle cx="65" cy="65" r="24" fill={C.paper} /></g>],
        [C.paper, arc('bl', [C.teal, C.mustard, C.orange, C.paper])],
    ]
    return (
        <svg viewBox="0 0 390 390" preserveAspectRatio="xMidYMid slice" className={className} aria-hidden="true">
            {cells.map(([bg, art], i) => (
                <g key={i} transform={`translate(${(i % 3) * U} ${Math.floor(i / 3) * U})`}><rect width={U + 0.5} height={U + 0.5} fill={bg} />{art}</g>
            ))}
        </svg>
    )
}

/** A heart whose neighbor overlaps it exactly along one of its round halves. */
const heart = (x: number) => `M${x},47.5 L${x - 16},31.5 A11.31,11.31 0 0 1 ${x},15.5 A11.31,11.31 0 0 1 ${x + 16},31.5 Z`

/** Two shapes each, and where they overlap gets its own color. They still have to say what they're for. */
const INTENT_ART: Record<string, React.ReactNode> = {
    date: <><rect width="60" height="60" fill={C.orange} /><path d={heart(22)} fill={C.paper} /><path d={heart(38)} fill={C.ink} /><path d="M30,39.5 L22,31.5 A11.31,11.31 0 1 1 38,31.5 Z" fill={C.mustard} /></>,
    friend: <><rect width="60" height="60" fill={C.mustard} /><path d="M0,60 A20,20 0 0 1 40,60 Z" fill={C.teal} /><path d="M20,60 A20,20 0 0 1 60,60 Z" fill={C.ink} /><path d="M30,42.68 A20,20 0 0 1 40,60 H20 A20,20 0 0 1 30,42.68 Z" fill={C.orange} /><circle cx="20" cy="24" r="10" fill={C.teal} /><circle cx="42" cy="24" r="10" fill={C.ink} /></>,
    work: <><rect width="60" height="60" fill={C.teal} /><rect x="6" y="11" width="34" height="23" fill={C.paper} /><rect x="20" y="26" width="34" height="23" fill={C.orange} /><rect x="20" y="26" width="20" height="8" fill={C.mustard} /><circle cx="13.5" cy="18.5" r="3.6" fill={C.ink} /><rect x="20" y="16.6" width="14" height="3.2" fill={C.ink} /><circle cx="46.5" cy="41.5" r="3.6" fill={C.paper} /><rect x="26" y="40" width="14" height="3.2" fill={C.paper} /></>,
}

export function IntentArt({ intent, className }: { intent: string; className?: string }) {
    return <svg viewBox="0 0 60 60" className={className} aria-hidden="true">{INTENT_ART[intent]}</svg>
}
