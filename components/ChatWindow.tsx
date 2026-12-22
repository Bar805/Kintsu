'use client'

import { useCallback, useEffect, useRef, useState } from 'react'
import { flushSync } from 'react-dom'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import { toast } from 'sonner'
import type { ConversationWithDetails, Message } from '@/types/database'
import { createClient } from '@/utils/supabase/client'
import { getPartner, sendMessage, type PartnerProfile } from '@/app/actions/chat'
import { getConversationMeta, markInterested } from '@/app/actions/chat-suggestions'
import { Avatar, C, Pattern, Tile } from './art'
import { BackButton, Bubble, Composer, Deadline, HostLine } from './ui'

interface MeetupPlace { name: string; category: string; mapsQuery: string; googleMapsUri?: string; address?: string }

function parseMeetup(content: string): { text: string; places: MeetupPlace[] } {
    const match = content.match(/\[MEETUP_PLACES\]([\s\S]*?)\[\/MEETUP_PLACES\]/)
    const text = content.replace(/\s*\[MEETUP_PLACES\][\s\S]*/, '').trim()
    try { return { text, places: match ? JSON.parse(match[1]) : [] } } catch { return { text, places: [] } }
}

export default function ChatWindow({ conversation, initialMessages, currentUserId }: { conversation: ConversationWithDetails; initialMessages: Message[]; currentUserId: string }) {
    const router = useRouter()
    const name = conversation.partner_name || 'them'
    const [messages, setMessages] = useState(initialMessages)
    const [draft, setDraft] = useState('')
    const [ideas, setIdeas] = useState<string[]>([])
    const [loadingIdeas, setLoadingIdeas] = useState(false)
    const [wouldMeet, setWouldMeet] = useState(conversation.interested_user_ids.includes(currentUserId))
    const [savingAnswer, setSavingAnswer] = useState(false)
    const [closesAt, setClosesAt] = useState(conversation.timer_expires_at)
    const [isActive, setIsActive] = useState(conversation.is_active)
    const [meetupSuggested, setMeetupSuggested] = useState(conversation.meetup_suggested)
    const [showPartner, setShowPartner] = useState(false)
    const box = useRef<HTMLTextAreaElement>(null)
    const end = useRef<HTMLDivElement>(null)
    const first = useRef(true)

    const isHost = (m: Message) => m.is_ai_generated || m.sender_id === process.env.NEXT_PUBLIC_TRIO_USER_ID
    const fromPeople = messages.filter(m => !isHost(m))
    const bothWrote = new Set(fromPeople.map(m => m.sender_id)).size > 1

    useEffect(() => {
        end.current?.scrollIntoView({ behavior: first.current ? 'auto' : 'smooth', block: 'end' })
        first.current = false
    }, [messages, ideas])

    // ─── Staying up to date ──────────────────────────────────────────────────

    const refreshMeta = useCallback(async () => {
        try {
            const meta = await getConversationMeta(conversation.id)
            setClosesAt(meta.timerExpiresAt)
            setIsActive(meta.isActive)
            setMeetupSuggested(meta.meetupSuggested)
        } catch { /* keep what we have */ }
    }, [conversation.id])

    useEffect(() => { refreshMeta() }, [refreshMeta, messages.length])

    useEffect(() => {
        const supabase = createClient()
        const channel = supabase
            .channel(`chat:${conversation.id}`)
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages', filter: `conversation_id=eq.${conversation.id}` }, payload => {
                const incoming = payload.new as Message
                setMessages(all => (all.some(m => m.id === incoming.id) ? all : [...all, incoming]))
            })
            .subscribe()
        return () => { supabase.removeChannel(channel) }
    }, [conversation.id])

    // ─── Ideas for what to say ───────────────────────────────────────────────

    const getIdeas = useCallback(async (asked: boolean) => {
        setLoadingIdeas(true)
        try {
            const res = await fetch(`/api/suggestions?conversationId=${conversation.id}`)
            const { suggestions = [] } = res.ok ? await res.json() : {}
            setIdeas(suggestions)
            if (asked && !suggestions.length) toast('I’ve got nothing right now. Try again in a moment.')
        } catch {
            if (asked) toast('I’ve got nothing right now. Try again in a moment.')
        } finally {
            setLoadingIdeas(false)
        }
    }, [conversation.id])

    const nobodyWrote = fromPeople.length === 0
    useEffect(() => {
        if (nobodyWrote && conversation.is_active) getIdeas(false)
        // Only on opening the conversation
        // eslint-disable-next-line react-hooks/exhaustive-deps
    }, [])

    // ─── Actions ─────────────────────────────────────────────────────────────

    // Time ran out while this was open
    const close = () => { setIsActive(false); router.refresh() }

    const send = async () => {
        const content = draft.trim()
        if (!content) return
        const id = crypto.randomUUID()
        setMessages(all => [...all, { id, conversation_id: conversation.id, sender_id: currentUserId, content, created_at: new Date().toISOString(), is_ai_generated: false }])
        setDraft('')
        setIdeas([])
        try {
            if (!(await sendMessage(conversation.id, content, id))) throw new Error('not accepted')
        } catch {
            setMessages(all => all.filter(m => m.id !== id))
            setDraft(current => current || content)
            toast('That didn’t send. Please try again.')
            refreshMeta()
        }
    }

    // Goes in the box, ready to change, with the cursor after it. Never sent by itself.
    const takeIdea = (idea: string) => {
        flushSync(() => { setDraft(idea); setIdeas([]) })
        box.current?.focus()
        box.current?.setSelectionRange(idea.length, idea.length)
    }

    const answer = async () => {
        if (savingAnswer) return
        setSavingAnswer(true)
        try {
            setWouldMeet((await markInterested(conversation.id)).interested)
        } catch {
            toast('That didn’t save. Please try again.')
        }
        setSavingAnswer(false)
    }

    // ─── Screen ──────────────────────────────────────────────────────────────

    return (
        <main className="flex h-full flex-col">
            <header className="flex shrink-0 items-center gap-1 px-5 pt-[max(10px,env(safe-area-inset-top))] pb-2">
                <Link href="/dashboard" aria-label="Back" className="-ml-2 flex size-11 items-center justify-center rounded-lg active:opacity-60">
                    <svg width="22" height="22" viewBox="0 0 22 22" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="M13.5 4 6.5 11l7 7" /></svg>
                </Link>
                <button type="button" onClick={() => setShowPartner(true)} aria-label={`About ${name}`} className="flex min-w-0 items-center gap-3 rounded-lg py-1 pr-3 active:opacity-60">
                    <Avatar src={conversation.partner_avatar} dials={conversation.partner_dials} name={conversation.partner_name} className="size-11" />
                    <h1 className="truncate text-2xl font-semibold">{name}</h1>
                </button>
            </header>

            <div className="quiet-scroll flex min-h-0 flex-1 flex-col overflow-y-auto">
                <div className="mt-auto flex flex-col gap-3 px-5 pt-4 pb-4">
                    {messages.map(m => {
                        if (!isHost(m)) return <Bubble key={m.id} mine={m.sender_id === currentUserId}>{m.content}</Bubble>
                        const { text, places } = parseMeetup(m.content)
                        return (
                            <div key={m.id} className="my-2">
                                <HostLine>{text}</HostLine>
                                {places.map(place => (
                                    <a key={place.name} target="_blank" rel="noopener noreferrer"
                                        href={place.googleMapsUri || `https://www.google.com/maps/search/?api=1&query=${encodeURIComponent(place.mapsQuery)}`}
                                        className="-mx-5 flex items-center gap-4 border-b border-ink/15 bg-white px-5 py-3.5 active:opacity-70">
                                        <span className="min-w-0 flex-1">
                                            <span className="block text-lg leading-tight font-semibold">{place.name}</span>
                                            {place.address && <span className="block leading-snug">{place.address}</span>}
                                        </span>
                                        <span className="shrink-0 font-medium underline decoration-2 underline-offset-4">Map</span>
                                    </a>
                                ))}
                            </div>
                        )
                    })}
                    <div ref={end} />
                </div>
            </div>

            {!isActive ? (
                <div className="shrink-0 bg-shade px-6 py-6 text-center text-lg leading-snug">This one closed because you didn’t both say hello in time.</div>
            ) : (
                <div className="shrink-0 bg-shade px-5 pt-3 pb-[max(16px,env(safe-area-inset-bottom))]">
                    {(ideas.length > 0 || (nobodyWrote && loadingIdeas)) && (
                        <div className="mb-3">
                            <p className="mb-1.5 font-medium">{nobodyWrote ? 'Not sure how to start? Tap one, then make it yours.' : 'Tap one to edit it'}</p>
                            <div className="flex flex-col gap-1.5">
                                {ideas.length ? ideas.map(idea => (
                                    <button key={idea} type="button" onClick={() => takeIdea(idea)} className="min-h-12 rounded-lg bg-paper px-4 py-2.5 text-left leading-snug active:opacity-60">{idea}</button>
                                )) : [0, 1].map(i => <span key={i} className="h-12 rounded-lg bg-paper opacity-60" />)}
                            </div>
                        </div>
                    )}

                    {!bothWrote && closesAt && (
                        <div className="mb-2.5 leading-snug">{fromPeople.some(m => m.sender_id === currentUserId)
                            ? <Deadline calm at={closesAt} onOver={close}>{({ when }) => `${name} has until ${when} to say hello back.`}</Deadline>
                            : <Deadline at={closesAt} onOver={close}>{({ left, when }) => (left ? <><b className="font-semibold tabular-nums">{left} left</b> to say hello, or this one closes.</> : `Say hello by ${when}, or this one closes.`)}</Deadline>}</div>
                    )}

                    {bothWrote && !meetupSuggested && (
                        <div className="mb-3 flex min-h-12 items-center justify-between gap-4">
                            <p className="leading-snug">{wouldMeet
                                ? `Noted. I’ll only say something if ${name} feels the same.`
                                : `Would you meet ${name} in person? They’ll only know if they say yes too.`}</p>
                            <button type="button" disabled={savingAnswer} onClick={answer}
                                className={`h-11 shrink-0 rounded-lg px-4 font-medium transition-colors active:scale-95 disabled:opacity-60 ${wouldMeet ? 'underline decoration-2 underline-offset-4' : 'bg-orange text-white'}`}>
                                {wouldMeet ? 'Undo' : 'I would'}
                            </button>
                        </div>
                    )}

                    <Composer box={box} value={draft} onChange={setDraft} onSend={send} placeholder={`Write to ${name}`}>
                        {!nobodyWrote && (
                            <button type="button" disabled={loadingIdeas} onClick={() => getIdeas(true)} aria-label="Give me an idea" title="Give me an idea"
                                className={`size-12 shrink-0 overflow-hidden rounded-lg active:scale-95 ${loadingIdeas ? 'waiting' : ''}`}>
                                <svg viewBox="0 0 48 48" className="size-full" aria-hidden="true">
                                    <rect width="48" height="48" fill={C.mustard} /><circle cx="24" cy="21" r="10" fill={C.orange} /><path d="M18,35 H30 M20,40 H28" stroke={C.ink} strokeWidth="3" />
                                </svg>
                            </button>
                        )}
                    </Composer>
                </div>
            )}

            <AnimatePresence>
                {showPartner && <AboutPartner conversationId={conversation.id} name={name} onClose={() => setShowPartner(false)} />}
            </AnimatePresence>
        </main>
    )
}

function AboutPartner({ conversationId, name, onClose }: { conversationId: string; name: string; onClose: () => void }) {
    const [person, setPerson] = useState<PartnerProfile | null>()
    useEffect(() => { getPartner(conversationId).then(setPerson, () => setPerson(null)) }, [conversationId])

    return (
        <motion.div role="dialog" aria-modal="true" aria-label={`About ${name}`} className="absolute inset-0 z-20 flex flex-col bg-paper"
            initial={{ y: '100%' }} animate={{ y: 0 }} exit={{ y: '100%' }} transition={{ duration: 0.32, ease: [0.3, 0, 0.1, 1] }}
            onKeyDown={e => { if (e.key === 'Escape') onClose() }}>
            <div className="px-6 pt-[max(12px,env(safe-area-inset-top))] pb-2"><BackButton onClick={onClose} label="Close" autoFocus /></div>
            {person === null && <p className="px-7 text-lg">I couldn’t load that. Please try again.</p>}
            {person && (
                <div className="quiet-scroll min-h-0 flex-1 overflow-y-auto pb-8">
                    <div className="grid grid-cols-2">
                        {person.avatar_url
                            // eslint-disable-next-line @next/next/no-img-element
                            ? <img src={person.avatar_url} alt="" className="aspect-square w-full object-cover" />
                            : <Pattern dials={person.sliders} name={person.first_name} className="w-full -scale-x-100" />}
                        <Pattern dials={person.sliders} name={person.first_name} className="w-full" />
                    </div>
                    <div className="px-7 pt-6">
                        <h2 className="text-[42px] leading-none font-medium">{person.first_name}{person.age ? `, ${person.age}` : ''}</h2>
                        {person.ai_summary && <p className="mt-4 text-[21px] leading-[1.4]">{person.ai_summary}</p>}
                        {!!person.identity_chips?.length && (
                            <ul className="mt-6 border-t border-ink/20" aria-label="What friends say">
                                {person.identity_chips.map(b => <li key={b} className="flex items-center gap-3 border-b border-ink/20 py-2.5 text-lg"><Tile name={b} className="size-9" />{b}</li>)}
                            </ul>
                        )}
                    </div>
                </div>
            )}
        </motion.div>
    )
}
