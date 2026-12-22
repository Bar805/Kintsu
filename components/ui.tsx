'use client'

import { useEffect, useRef, useState } from 'react'
import { COUNTDOWN_HOURS, deadline } from '@/lib/deadline'
import { C, HostMark } from './art'

type ButtonProps = React.ButtonHTMLAttributes<HTMLButtonElement>

export function Button({ tone = 'ink', className = '', ...props }: ButtonProps & { tone?: 'ink' | 'orange' }) {
    return (
        <button
            type="button"
            {...props}
            className={`h-14 w-full rounded-lg px-5 text-lg font-medium transition-[transform,background-color,opacity] active:scale-[.98] disabled:bg-ink/15 disabled:text-ink/60 disabled:active:scale-100 ${tone === 'orange' ? 'bg-orange text-white' : 'bg-ink text-paper'} ${className}`}
        />
    )
}

export function TextButton({ className = '', ...props }: ButtonProps) {
    return <button type="button" {...props} className={`min-h-11 rounded-lg px-3 font-medium active:opacity-60 disabled:opacity-50 ${className}`} />
}

export function BackButton({ label = 'Back', ...props }: ButtonProps & { label?: string }) {
    return (
        <button type="button" aria-label={label} {...props} className="-ml-3 flex size-11 shrink-0 items-center justify-center rounded-lg active:opacity-60">
            <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M13.5 4 6.5 11l7 7" /></svg>
        </button>
    )
}

export function Field({ label, hint, ...props }: React.InputHTMLAttributes<HTMLInputElement> & { label: string; hint?: string | null }) {
    return (
        <label className="block">
            <span className="mb-1.5 block font-medium">{label}</span>
            <input {...props} className="h-14 w-full rounded-lg bg-white px-4 text-lg outline-offset-0 placeholder:text-ink/60" />
            {hint && <span role="status" className="mt-1.5 block text-base">{hint}</span>}
        </label>
    )
}

/** One full screen: a header, a scrolling middle, and actions that never move. */
export function Screen({ header, footer, children, bodyClass = '', chat }: {
    header?: React.ReactNode; footer?: React.ReactNode; children: React.ReactNode; bodyClass?: string; chat?: boolean
}) {
    return (
        <div className="flex h-full flex-col">
            {header && <div className="flex shrink-0 items-center gap-2 px-7 pt-[max(12px,env(safe-area-inset-top))] pb-2">{header}</div>}
            <div className={`quiet-scroll min-h-0 flex-1 overflow-y-auto ${bodyClass}`}>{children}</div>
            {footer && <div className={`shrink-0 pt-3 pb-[max(20px,env(safe-area-inset-bottom))] ${chat ? 'px-5' : 'px-7'}`}>{footer}</div>}
        </div>
    )
}

// ─── Conversation pieces, shared by every chat in the app ────────────────────

export function HostLine({ children }: { children: React.ReactNode }) {
    return (
        <div className="-mx-5 flex items-stretch bg-mustard">
            <div className="flex w-[72px] shrink-0 bg-orange"><HostMark className="my-auto w-[72px]" /></div>
            <div className="flex-1 self-center px-4 py-3 text-[19px] leading-snug font-medium whitespace-pre-line">{children}</div>
        </div>
    )
}

export function HostThinking() {
    return (
        <HostLine>
            <span className="waiting flex gap-1.5" role="status" aria-label="Kintsu is thinking">
                <span className="size-2.5 rounded-full bg-ink" /><span className="size-2.5 rounded-full bg-ink" /><span className="size-2.5 rounded-full bg-ink" />
            </span>
        </HostLine>
    )
}

export function Bubble({ mine, children }: { mine?: boolean; children: React.ReactNode }) {
    return (
        <p className={`max-w-[80%] px-4 py-2.5 leading-snug break-words whitespace-pre-wrap ${mine ? 'self-end rounded-[20px] rounded-br-none bg-teal text-white' : 'self-start rounded-[20px] rounded-bl-none bg-white'}`}>
            {children}
        </p>
    )
}

export function Composer({ box: outside, value, onChange, onSend, placeholder, busy, autoFocus, children }: {
    /** For moving the cursor there */
    box?: React.RefObject<HTMLTextAreaElement | null>
    value: string; onChange: (v: string) => void; onSend: () => void; placeholder: string; busy?: boolean; autoFocus?: boolean; children?: React.ReactNode
}) {
    const own = useRef<HTMLTextAreaElement>(null)
    const box = outside ?? own
    useEffect(() => {
        const el = box.current
        if (!el) return
        el.style.height = 'auto'
        el.style.height = `${Math.min(el.scrollHeight, 132)}px`
    }, [value, box])

    return (
        <form
            className="flex items-end gap-2.5"
            onSubmit={e => { e.preventDefault(); onSend() }}
        >
            {children}
            <textarea
                ref={box}
                rows={1}
                aria-label={placeholder}
                placeholder={placeholder}
                value={value}
                autoFocus={autoFocus}
                maxLength={1000}
                onChange={e => onChange(e.target.value)}
                onKeyDown={e => {
                    if (e.key === 'Enter' && !e.shiftKey && !e.nativeEvent.isComposing) { e.preventDefault(); onSend() }
                }}
                className="min-h-12 min-w-0 flex-1 resize-none rounded-lg bg-white px-4 py-[11px] leading-snug outline-offset-0 placeholder:text-ink/60"
            />
            <button type="submit" aria-label="Send" disabled={!value.trim() || busy} className="flex size-12 shrink-0 items-center justify-center rounded-lg bg-ink text-paper transition-transform active:scale-95 disabled:bg-ink/15 disabled:text-ink/60">
                <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M11 18V4M5 10l6-6 6 6" /></svg>
            </button>
        </form>
    )
}

/**
 * Words that keep up with the clock: "by tomorrow at 1:43 PM", then "today", then for the last five hours
 * a clock face that empties and the time left. `calm` keeps to the time of day, for someone who can only wait.
 * Shown only in the browser, so it uses the reader's own time zone.
 */
export function Deadline({ at, calm, onOver, children }: { at: string; calm?: boolean; onOver?: () => void; children: (time: { left: string | null; when: string }) => React.ReactNode }) {
    const [now, setNow] = useState<number | null>(null)
    const over = now !== null && deadline(at, now).over
    const done = useRef(onOver)
    useEffect(() => { done.current = onOver })
    useEffect(() => {
        const tick = () => setNow(Date.now())
        tick()
        const timer = setInterval(tick, 5000)
        document.addEventListener('visibilitychange', tick) // phones stop the clock in the background
        return () => { clearInterval(timer); document.removeEventListener('visibilitychange', tick) }
    }, [at])
    useEffect(() => { if (over) done.current?.() }, [over])

    if (now === null) return <span className="invisible">{children({ left: null, when: 'tomorrow at 10:00' })}</span>
    const { left, when } = deadline(at, now, !calm)
    if (!left) return <time dateTime={at}>{children({ left, when })}</time>
    const share = Math.max(0.02, (new Date(at).getTime() - now) / (COUNTDOWN_HOURS * 36e5))
    return (
        <time dateTime={at} className="flex items-center gap-2.5">
            <svg viewBox="0 0 32 32" className="size-7 shrink-0 -rotate-90" aria-hidden="true">
                <circle cx="16" cy="16" r="16" fill={C.ink} />
                <circle cx="16" cy="16" r="6.5" fill="none" stroke={C.mustard} strokeWidth="13" pathLength="100" strokeDasharray={`${share * 100} 100`} />
            </svg>
            <span>{children({ left, when })}</span>
        </time>
    )
}
