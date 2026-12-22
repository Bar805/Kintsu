'use client'

import { useCallback, useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import { toast } from 'sonner'
import type { Dials } from '@/types/database'
import { createClient } from '@/utils/supabase/client'
import { getPendingMatchForUser, respondToMatch, type Introduction as Intro } from '@/app/actions/matchmaker'
import { INTENTS } from '@/lib/profile-options'
import { Avatar, Meeting } from './art'
import { BackButton, Button, Deadline, TextButton } from './ui'

/** Someone asked to meet you. A band on the home screen that opens into the full introduction. */
export default function Introduction({ initial, myDials }: { initial: Intro | null; myDials?: Partial<Dials> | null }) {
    const router = useRouter()
    const [intro, setIntro] = useState(initial)
    const [open, setOpen] = useState(false)
    const [busy, setBusy] = useState(false)

    useEffect(() => { if (!open) setIntro(initial) }, [initial]) // eslint-disable-line react-hooks/exhaustive-deps

    const refresh = useCallback(async () => {
        try {
            const next = await getPendingMatchForUser()
            setIntro(next)
            if (!next) setOpen(false) // withdrawn while they were reading
        } catch { /* the next update will catch up */ }
    }, [])

    useEffect(() => {
        const supabase = createClient()
        const channel = supabase.channel('introductions')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'match_requests' }, () => { if (!busy) refresh() })
            .subscribe()
        return () => { supabase.removeChannel(channel) }
    }, [refresh, busy])

    const answer = async (yes: boolean) => {
        if (!intro || busy) return
        setBusy(true)
        const result = await respondToMatch(intro.requestId, yes).catch(() => ({ success: false, error: 'That didn’t go through. Please try again.', conversationId: undefined }))
        if (result.success && result.conversationId) {
            router.push(`/dashboard?conversationId=${result.conversationId}`) // stays busy until the conversation opens
            return
        }
        if (!result.success) toast(result.error)
        setOpen(false)
        setBusy(false)
        refresh()
    }

    if (!intro) return null
    const { person, intent, reason, expiresAt } = intro
    const seeks = intent ? INTENTS[intent].seeks : 'would like to meet you'

    return (
        <>
            <button type="button" onClick={() => setOpen(true)} className="-mx-6 mb-8 block w-[calc(100%+3rem)] bg-ink text-left text-paper active:opacity-90">
                <Meeting left={myDials} right={person.sliders} className="h-40 w-full" />
                <span className="flex items-center justify-between gap-4 px-6 py-4">
                    <span>
                        <span className="block text-2xl leading-tight font-medium">{person.first_name} would like to meet you</span>
                        <span className="mt-0.5 block"><Deadline at={expiresAt} onOver={refresh}>{({ left, when }) => (left ? `${left} left to answer` : `Answer by ${when}`)}</Deadline></span>
                    </span>
                    <svg width="12" height="20" viewBox="0 0 10 18" fill="none" stroke="currentColor" strokeWidth="1.8" className="shrink-0" aria-hidden="true"><path d="m1.5 2 7 7-7 7" /></svg>
                </span>
            </button>

            <AnimatePresence>
                {open && (
                    <motion.div
                        role="dialog" aria-modal="true" aria-label={`Meet ${person.first_name}`} className="absolute inset-0 z-20 flex flex-col bg-paper"
                        initial={{ opacity: 0 }} animate={{ opacity: 1 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
                        onKeyDown={e => { if (e.key === 'Escape') setOpen(false) }}
                    >
                        <div className="quiet-scroll min-h-0 flex-1 overflow-y-auto">
                            <div className="relative">
                                <Meeting left={myDials} right={person.sliders} className="h-[280px] w-full" />
                                <span className="absolute top-[max(12px,env(safe-area-inset-top))] left-4 rounded-lg bg-paper pl-3"><BackButton onClick={() => setOpen(false)} autoFocus /></span>
                            </div>
                            <div className="px-7 pt-6 pb-4">
                                <div className="flex items-center justify-between gap-4">
                                    <div>
                                        <p className="text-lg font-medium text-teal">{person.first_name} {seeks}</p>
                                        <h1 className="mt-1 text-[46px] leading-none font-medium">{person.first_name}{person.age ? `, ${person.age}` : ''}</h1>
                                    </div>
                                    <Avatar src={person.avatar_url} dials={person.sliders} name={person.first_name} className="size-20" />
                                </div>
                                <p className="mt-5 text-[22px] leading-[1.35]">{reason || 'I have a feeling you two would get on.'}</p>
                                {person.ai_summary && <p className="mt-4 text-lg leading-snug">{person.ai_summary}</p>}
                                {!!person.identity_chips?.length && <p className="mt-4 text-lg leading-snug"><span className="font-semibold">Friends say </span>{person.identity_chips.map(b => b.toLowerCase()).join(', ')}.</p>}
                            </div>
                        </div>
                        <div className="shrink-0 px-7 pt-3 pb-[max(20px,env(safe-area-inset-bottom))]">
                            <Button tone="orange" disabled={busy} onClick={() => answer(true)}>{busy ? 'One moment' : `Meet ${person.first_name}`}</Button>
                            <TextButton disabled={busy} onClick={() => answer(false)} className="mt-1 w-full">Not this time</TextButton>
                            <p className="text-center text-base opacity-75">{person.first_name} won’t be told if you pass.</p>
                        </div>
                    </motion.div>
                )}
            </AnimatePresence>
        </>
    )
}
