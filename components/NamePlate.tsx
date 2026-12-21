import { C, Tile } from './art'

// Background, shape behind the letter, letter
const LOOKS: [string, string, string][] = [
    [C.mustard, C.ink, C.paper], [C.teal, C.paper, C.ink], [C.orange, C.mustard, C.ink],
    [C.ink, C.orange, '#fff'], [C.tan, C.teal, '#fff'], [C.teal, C.mustard, C.ink],
]
const SHAPES = [
    <circle key="a" cx="50" cy="50" r="42" />,
    <path key="b" d="M8,100 V50 A42,42 0 0 1 92,50 V100 Z" />,
    <path key="c" d="M0,0 H58 A42,42 0 0 1 100,42 V100 H0 Z" />,
    <path key="d" d="M50,4 A46,46 0 0 1 96,50 V96 H50 A46,46 0 0 1 50,4 Z" />,
]

/** Your name, set in tiles like a sign over a door. It builds itself as you type. */
export default function NamePlate({ name, age }: { name: string; age: string }) {
    const letters = [...name.trim()].filter(ch => ch !== ' ').slice(0, 9)
    const tiles: React.ReactNode[] = letters.map((letter, i) => <Letter key={`${i}${letter}`} text={letter.toUpperCase()} look={i} />)
    if (age) tiles.push(<Letter key="age" text={age} look={letters.length + 2} small />)
    const empty = Math.max(0, 4 - tiles.length)

    return (
        <div dir="auto" className="flex overflow-hidden" aria-hidden="true">
            {/* An invisible copy of the name lets the browser pick the reading direction, for Hebrew and Arabic names */}
            <span className="absolute size-0 overflow-hidden">{name}</span>
            {tiles}
            {Array.from({ length: empty }, (_, i) => <Tile key={`e${i}`} name={['Hello', 'there', 'you', 'nice'][(i + tiles.length) % 4]} className="block min-w-0 flex-1" />)}
        </div>
    )
}

function Letter({ text, look, small }: { text: string; look: number; small?: boolean }) {
    const [bg, shape, ink] = LOOKS[look % LOOKS.length]
    return (
        <svg viewBox="0 0 100 100" className="block min-w-0 flex-1">
            <rect width="101" height="101" fill={bg} />
            <g fill={shape}>{SHAPES[look % SHAPES.length]}</g>
            <text x="50" y={small ? 64 : 70} textAnchor="middle" fill={ink} fontSize={small ? 40 : 60} fontWeight="600" fontFamily="var(--font-sans)">{text}</text>
        </svg>
    )
}
