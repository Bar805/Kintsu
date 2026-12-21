'use client'

import { useRef, useState } from 'react'
import { AnimatePresence, motion } from 'framer-motion'
import { BADGES, MAX_BADGES, MAX_BADGE_LENGTH, sameBadge } from '@/lib/profile-options'
import { Tile } from './art'

/** Five places on a shelf. Picks from one short group at a time, instead of one long pile of tags. */
export default function BadgePicker({ value, onChange }: { value: string[]; onChange: (v: string[]) => void }) {
    const [group, setGroup] = useState(0)
    const [own, setOwn] = useState('')
    const [full, setFull] = useState(false)
    const tabs = useRef<(HTMLButtonElement | null)[]>([])

    const has = (badge: string) => value.some(v => sameBadge(v, badge))
    const remove = (badge: string) => { setFull(false); onChange(value.filter(v => !sameBadge(v, badge))) }
    const add = (badge: string) => {
        const text = badge.trim()
        if (!text || has(text)) return false
        if (value.length >= MAX_BADGES) { setFull(true); navigator.vibrate?.(20); return false }
        onChange([...value, text])
        return true
    }
    const open = (i: number) => {
        setGroup(i)
        tabs.current[i]?.focus()
        tabs.current[i]?.scrollIntoView({ inline: 'center', block: 'nearest', behavior: 'smooth' })
    }

    return (
        <div>
            {/* The shelf */}
            <motion.ul className="grid grid-cols-5" animate={full ? { x: [0, -6, 6, -4, 0] } : { x: 0 }} transition={{ duration: 0.3 }} aria-label="Your badges">
                {Array.from({ length: MAX_BADGES }, (_, i) => {
                    const badge = value[i]
                    return (
                        <li key={i} className="flex flex-col">
                            {badge ? (
                                <button type="button" onClick={() => remove(badge)} aria-label={`Remove ${badge}`} className="group block w-full text-center">
                                    <motion.span key={badge} initial={{ scale: 0.6 }} animate={{ scale: 1 }} transition={{ type: 'spring', stiffness: 500, damping: 26 }} className="block">
                                        <Tile name={badge} className="aspect-square w-full" />
                                    </motion.span>
                                    <span className="mt-1.5 block px-0.5 text-[15px] leading-tight hyphens-auto max-[359px]:text-[12.5px]">{badge}</span>
                                </button>
                            ) : (
                                <span className="block aspect-square w-full border border-ink/25 [li+li>&]:border-l-0" />
                            )}
                        </li>
                    )
                })}
            </motion.ul>
            <p role="status" className="mt-2 min-h-6 text-base">
                {full ? 'All five places are taken. Tap one to free it up.' : value.length ? 'Tap a tile to take it off.' : 'Up to five.'}
            </p>

            {/* Groups */}
            <div role="tablist" aria-label="Kinds of badges" className="quiet-scroll -mx-7 mt-3 flex gap-6 overflow-x-auto border-b border-ink/20 px-7">
                {BADGES.map((g, i) => (
                    <button
                        key={g.group} ref={el => { tabs.current[i] = el }} type="button" role="tab" id={`tab-${i}`}
                        aria-selected={i === group} aria-controls="badge-panel" tabIndex={i === group ? 0 : -1}
                        onClick={() => open(i)}
                        onKeyDown={e => {
                            const step = e.key === 'ArrowRight' ? 1 : e.key === 'ArrowLeft' ? -1 : 0
                            if (step) open((group + step + BADGES.length) % BADGES.length)
                        }}
                        className={`-mb-px h-12 shrink-0 border-b-4 text-lg ${i === group ? 'border-orange font-semibold' : 'border-transparent'}`}
                    >
                        {g.group}
                    </button>
                ))}
            </div>

            <AnimatePresence mode="wait" initial={false}>
                <motion.div
                    key={group} id="badge-panel" role="tabpanel" aria-labelledby={`tab-${group}`}
                    initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.12 }}
                    className="grid grid-cols-2 gap-x-5"
                >
                    {BADGES[group].items.map(badge => {
                        const on = has(badge)
                        return (
                            <button
                                key={badge} type="button" aria-pressed={on} onClick={() => (on ? remove(badge) : add(badge))}
                                className="flex h-[60px] items-center gap-3 border-b border-ink/15 text-left active:opacity-60"
                            >
                                <span className={`size-9 shrink-0 overflow-hidden transition-[border-radius] duration-200 ${on ? 'rounded-none' : 'rounded-full'}`}><Tile name={badge} className="size-full" /></span>
                                <span className={`leading-tight ${on ? 'font-semibold' : ''}`}>{badge}</span>
                            </button>
                        )
                    })}
                </motion.div>
            </AnimatePresence>

            <form
                className="mt-4 flex gap-2.5"
                onSubmit={e => { e.preventDefault(); if (add(own)) setOwn('') }}
            >
                <input
                    aria-label="Write your own badge" placeholder="Or write your own" value={own} maxLength={MAX_BADGE_LENGTH}
                    onChange={e => setOwn(e.target.value)}
                    className="h-12 min-w-0 flex-1 rounded-lg bg-white px-4 outline-offset-0 placeholder:text-ink/60"
                />
                <button type="submit" disabled={!own.trim()} className="h-12 rounded-lg bg-ink px-5 font-medium text-paper disabled:bg-ink/15 disabled:text-ink/60">Add</button>
            </form>
        </div>
    )
}
