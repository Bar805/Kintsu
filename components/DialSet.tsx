'use client'

import { useRef, useState } from 'react'
import type { Dials } from '@/types/database'
import { DIALS, zoneOf } from '@/lib/profile-options'
import { C, Pattern } from './art'

const COLORS = [C.orange, C.teal, C.mustard, C.ink, C.orange]
const PIXELS_FOR_FULL_TURN = 180

export default function DialSet({ value, onChange }: { value: Dials; onChange: (d: Dials) => void }) {
    return (
        <div className="flex flex-col items-center gap-6">
            <Pattern dials={value} className="w-[46%] max-w-[190px]" label="Your pattern. It changes with your answers." />
            <div className="flex flex-wrap justify-center gap-x-[2.5%] gap-y-3">
                {DIALS.map((dial, i) => (
                    <Dial key={dial.key} dial={dial} color={COLORS[i]} value={value[dial.key]} onChange={v => onChange({ ...value, [dial.key]: v })} />
                ))}
            </div>
        </div>
    )
}

/**
 * Drag from anywhere on the dial: right or up turns it up, left or down turns it down.
 * It moves with the finger instead of jumping to it, and keeps going when the finger slides off.
 * A real range input sits inside for keyboards and screen readers.
 */
function Dial({ dial: { label, words }, color, value, onChange }: { dial: (typeof DIALS)[number]; color: string; value: number; onChange: (v: number) => void }) {
    const drag = useRef<{ x: number; y: number; from: number } | null>(null)
    const [held, setHeld] = useState(false)
    const word = words[zoneOf(value)]

    const set = (next: number) => {
        const v = Math.round(Math.max(0, Math.min(100, next)))
        if (v === value) return
        if (zoneOf(v) !== zoneOf(value)) navigator.vibrate?.(8) // a small click, on phones that have it
        onChange(v)
    }
    const release = () => { drag.current = null; setHeld(false) }

    return (
        <div className="flex w-[106px] max-w-[31%] flex-col items-center text-center">
            <div
                className="dial relative aspect-square w-[88px] max-w-full touch-none transition-transform duration-150 select-none motion-reduce:transition-none"
                style={{ cursor: held ? 'grabbing' : 'grab', transform: held ? 'scale(1.1)' : undefined }}
                onPointerDown={e => {
                    e.currentTarget.setPointerCapture(e.pointerId)
                    drag.current = { x: e.clientX, y: e.clientY, from: value }
                    setHeld(true)
                }}
                onPointerMove={e => {
                    const d = drag.current
                    if (d) set(d.from + ((e.clientX - d.x - (e.clientY - d.y)) / PIXELS_FOR_FULL_TURN) * 100)
                }}
                onPointerUp={release}
                onPointerCancel={release}
            >
                <input
                    type="range" min={0} max={100} value={value} aria-label={label} aria-valuetext={word}
                    onChange={e => set(Number(e.target.value))}
                    className="pointer-events-none absolute inset-0 size-full opacity-0"
                />
                <svg viewBox="0 0 76 76" className="size-full rounded-full" aria-hidden="true">
                    <g fill="none" strokeWidth="5" transform="rotate(135 38 38)">
                        <circle cx="38" cy="38" r="34" stroke={C.ink} strokeOpacity=".18" pathLength={100} strokeDasharray="75 25" />
                        <circle cx="38" cy="38" r="34" stroke={color} pathLength={100} strokeDasharray={`${value * 0.75} 100`} />
                    </g>
                    <g transform={`rotate(${value * 2.7 - 135} 38 38)`}>
                        <circle cx="38" cy="38" r="26" fill={C.ink} />
                        <rect x="36" y="15" width="4" height="13" rx="2" fill={C.paper} />
                    </g>
                </svg>
            </div>
            <span className="mt-0.5 font-semibold">{label}</span>
            <span className="h-10 text-base leading-tight">{word}</span>
        </div>
    )
}
