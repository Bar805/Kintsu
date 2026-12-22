'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { motion, AnimatePresence } from 'framer-motion'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { createClient } from '@/utils/supabase/client'
import { cancelRequest, chatWithMatchmaker, getActiveMatchRequest, setDatePreference, type MatchRequest } from '@/app/actions/matchmaker'
import { INTENTS, intentOf, readOpenTo, type DatePreference, type Intent } from '@/lib/profile-options'
import { HostMark, IntentArt, Searching } from './art'
import { PreferenceButtons, UnsaidNote } from './OpenToPicker'
import { BackButton, Bubble, Button, Composer, HostLine, HostThinking, Deadline, Screen, TextButton } from './ui'

const ABOUT: Record<Intent, string> = {
    date: 'Someone who said yes to dates too',
    friend: 'For whatever you wish you had company for',
    work: 'Someone in your field, or next to it',
}

/** The heart of the home screen: ask to meet someone, and see how it's going. */
export default function AskKintsu({ initial, lookingFor, gender, compact }: {
    initial: MatchRequest | null; lookingFor?: string | null; gender?: string | null
    /** Smaller, once there are conversations to show below */
    compact?: boolean
}) {
    const [request, setRequest] = useState(initial)
    const [chat, setChat] = useState<{ intent: Intent | null } | null>(null)
    const [busy, setBusy] = useState(false)

    const router = useRouter()
    const chatting = chat !== null

    // Fresh data from the server, but never while a conversation is open: that would interrupt it
    useEffect(() => { if (!chatting) setRequest(initial) }, [initial]) // eslint-disable-line react-hooks/exhaustive-deps

    const refresh = useCallback(async () => {
        try {
            const next = await getActiveMatchRequest()
            setRequest(before => {
                // They said yes: bring in the new conversation
                if (before?.status === 'pending_approval' && !next) setTimeout(() => router.refresh())
                return next
            })
        } catch { /* the next update will catch up */ }
    }, [router])

    useEffect(() => {
        const supabase = createClient()
        const channel = supabase.channel('my-requests')
            .on('postgres_changes', { event: '*', schema: 'public', table: 'match_requests' }, refresh)
            .subscribe()
        return () => { supabase.removeChannel(channel) }
    }, [refresh])

    // Live updates can drop on a phone, so also check by itself: often while searching, now and then while waiting
    const status = request?.status
    useEffect(() => {
        if (status !== 'searching' && status !== 'pending_approval') return
        const timer = setInterval(refresh, status === 'searching' ? 3000 : 30000)
        return () => clearInterval(timer)
    }, [status, refresh])

    const cancel = async () => {
        if (!request || busy) return
        setBusy(true)
        const { success } = await cancelRequest(request.id).catch(() => ({ success: false }))
        if (success) setRequest(null)
        else toast('That didn’t work. Please try again.')
        setBusy(false)
    }

    const kind = intentOf(request?.conversation_history)
    const someone = kind ? { date: 'your date', friend: 'your new friend', work: 'the right contact' }[kind] : 'the right person'

    return (
        <section>
            {(!request || status === 'chatting') && (
                <>
                    <h1 className="text-[38px] leading-[1.05] font-medium">Who would you like to meet?</h1>
                    <div className={compact ? 'mt-5 grid grid-cols-3 gap-2.5' : 'mt-6 flex flex-col gap-3'}>
                        {(Object.keys(INTENTS) as Intent[]).map(intent => (
                            <button key={intent} type="button" onClick={async () => { if (request) await cancel(); setChat({ intent }) }}
                                className={`flex text-left transition-transform duration-200 active:scale-[.98] ${compact ? 'flex-col justify-start gap-2' : 'items-stretch overflow-hidden rounded-lg bg-white'}`}>
                                <IntentArt intent={intent} className={compact ? 'w-full rounded-lg' : 'size-[116px] shrink-0'} />
                                <span className={compact ? 'w-full text-center leading-tight font-semibold' : 'self-center px-5'}>
                                    <span className={compact ? '' : 'block text-2xl leading-tight font-medium'}>{INTENTS[intent].label}</span>
                                    {!compact && <span className="mt-0.5 block leading-snug">{ABOUT[intent]}</span>}
                                </span>
                            </button>
                        ))}
                    </div>
                    {request && request.conversation_history.length > 0 && (
                        <button type="button" onClick={() => setChat({ intent: null })} className="mt-5 flex w-full items-center bg-mustard text-left active:opacity-80">
                            <HostMark className="size-[72px] shrink-0" />
                            <span className="px-4 text-lg leading-snug font-medium">We were in the middle of something. Pick it up?</span>
                        </button>
                    )}
                </>
            )}

            {status === 'searching' && (
                <Status art={<Searching className="size-28 shrink-0" />} title={`Looking for ${someone}`} text="This usually takes a few seconds. You can leave, I’ll keep going.">
                    <TextButton disabled={busy} onClick={cancel}>Never mind</TextButton>
                </Status>
            )}
            {status === 'pending_approval' && request && (
                <Status art={<HostMark className="size-28 shrink-0" />} title="I’ve asked someone" text={<Deadline calm at={request.expires_at} onOver={refresh}>{({ when }) => `They have until ${when} to answer. If it’s a yes, your conversation opens here.`}</Deadline>}>
                    <TextButton disabled={busy} onClick={cancel}>Never mind</TextButton>
                </Status>
            )}
            {status === 'no_candidates' && (
                <Status art={<HostMark className="size-28 shrink-0" />} title="Nobody I’d stand behind yet" text="I’d rather not introduce you than get it wrong. Ask for someone a little different, or try again in a few days.">
                    <TextButton disabled={busy} onClick={cancel} className="underline decoration-2 underline-offset-4">Ask again</TextButton>
                </Status>
            )}
            {status === 'error' && (
                <Status art={<HostMark className="size-28 shrink-0" />} title="I got interrupted" text="Something went wrong while I was looking. It wasn’t you.">
                    <TextButton disabled={busy} onClick={cancel} className="underline decoration-2 underline-offset-4">Try again</TextButton>
                </Status>
            )}

            <AnimatePresence>
                {chat && (
                    <Interview
                        intent={chat.intent ?? kind}
                        resume={chat.intent ? null : request}
                        needsPreference={(chat.intent ?? kind) === 'date' && !readOpenTo(lookingFor).date}
                        gender={gender}
                        onClose={() => { setChat(null); refresh() }}
                    />
                )}
            </AnimatePresence>
        </section>
    )
}

function Status({ art, title, text, children }: { art: React.ReactNode; title: string; text: React.ReactNode; children?: React.ReactNode }) {
    return (
        <div role="status">
            <div className="-mx-6 flex items-stretch bg-mustard">
                {art}
                <h1 className="self-center px-5 text-[28px] leading-[1.1] font-medium">{title}</h1>
            </div>
            <p className="mt-4 text-lg leading-snug">{text}</p>
            <div className="mt-1 -ml-3">{children}</div>
        </div>
    )
}

function Interview({ intent, resume, needsPreference, gender, onClose }: { intent: Intent | null; resume: MatchRequest | null; needsPreference: boolean; gender?: string | null; onClose: () => void }) {
    const [lines, setLines] = useState<{ role: 'user' | 'model'; content: string }[]>(() => {
        const opening = intent ? INTENTS[intent].opening : ''
        return (resume?.conversation_history || []).map((m, i) => (i === 0 && opening ? { ...m, content: m.content.slice(opening.length).trim() } : m))
    })
    const [requestId, setRequestId] = useState(resume?.id)
    const [draft, setDraft] = useState('')
    const [thinking, setThinking] = useState(false)
    const [trouble, setTrouble] = useState<'retrying' | 'stopped' | null>(null)
    const closed = useRef(false)
    useEffect(() => { closed.current = false; return () => { closed.current = true } }, [])
    const [done, setDone] = useState(false)
    const [askWho, setAskWho] = useState(needsPreference)
    const [who, setWho] = useState<DatePreference | null>(null)
    const end = useRef<HTMLDivElement>(null)

    useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [lines, thinking, done, trouble])

    const send = () => {
        const text = draft.trim()
        if (!text || trouble || thinking || done) return
        setDraft('')
        setLines(l => [...l, { role: 'user', content: text }])
        deliver(text)
    }

    // Their message stays on screen the whole time. If the AI doesn't answer, try again by itself, and say so.
    const deliver = async (text: string) => {
        setThinking(true)
        setTrouble(null)
        let id = requestId
        for (const pause of [0, 2000, 5000]) {
            if (pause) {
                setTrouble('retrying')
                await new Promise(r => setTimeout(r, pause))
            }
            if (closed.current) return // they left. Don't finish the conversation behind their back
            try {
                const result = await chatWithMatchmaker(text, id, intent ?? undefined)
                id = result.requestId
                setRequestId(id)
                if (result.failed) continue
                setLines(l => [...l, { role: 'model', content: result.reply }])
                setDone(result.readyToSearch)
                setTrouble(null)
                setThinking(false)
                return
            } catch { /* no connection, or the server is down: same treatment */ }
        }
        setTrouble('stopped')
        setThinking(false)
    }

    return (
        <motion.div
            role="dialog" aria-modal="true" aria-label="Talk to Kintsu" className="absolute inset-0 z-20 bg-paper"
            initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ duration: 0.32, ease: [0.3, 0, 0.1, 1] }}
            onKeyDown={e => { if (e.key === 'Escape') onClose() }}
        >
            <Screen
                chat={!done}
                header={<><BackButton onClick={onClose} label="Close" /><h2 className="text-xl font-semibold">{intent ? INTENTS[intent].label : 'Someone to meet'}</h2></>}
                bodyClass="flex flex-col"
                footer={done
                    ? <Button onClick={onClose}>Sounds good</Button>
                    : askWho ? <Button disabled={!who} onClick={async () => {
                        const { success } = await setDatePreference(who!).catch(() => ({ success: false }))
                        if (success) setAskWho(false)
                        else toast('That didn’t save. Please try again.')
                    }}>Continue</Button>
                        : <Composer value={draft} onChange={setDraft} onSend={send} busy={thinking || trouble === 'stopped'} placeholder="Tell Kintsu" autoFocus />}
            >
                <div className="mt-auto flex flex-col gap-4 px-5 pt-6 pb-3">
                    {askWho ? (
                        <>
                            <HostLine>Lovely. Who are you interested in? Pick as many as you like.</HostLine>
                            <PreferenceButtons value={who} onPick={setWho} />
                            <div className="flex flex-col gap-3 pb-6 leading-snug">
                                <p>This also means others can ask to take you out. You can change it any time under You.</p>
                                <UnsaidNote gender={gender} />
                            </div>
                        </>
                    ) : (
                        <>
                            <HostLine>{intent ? INTENTS[intent].question : 'Who are you looking to meet?'}</HostLine>
                            {lines.map((m, i) => (m.role === 'user' ? <Bubble key={i} mine>{m.content}</Bubble> : <HostLine key={i}>{m.content}</HostLine>))}
                            {thinking && <HostThinking />}
                            {trouble === 'retrying' && <p role="status" className="leading-snug">The AI is slow to answer right now. Still trying, no need to resend.</p>}
                            {trouble === 'stopped' && (
                                <div role="alert" className="rounded-lg border-2 border-ink/35 px-5 pt-4 pb-1">
                                    <p className="leading-snug">I can’t answer right now. The AI behind me isn’t responding. It’s not something you wrote.</p>
                                    <TextButton className="-ml-3 underline decoration-2 underline-offset-4" onClick={() => deliver(lines.at(-1)!.content)}>Try again</TextButton>
                                </div>
                            )}
                        </>
                    )}
                    <div ref={end} />
                </div>
            </Screen>
        </motion.div>
    )
}
