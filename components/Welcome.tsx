'use client'

import { useEffect, useState } from 'react'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import { createClient } from '@/utils/supabase/client'
import { Logo, Wall } from './art'
import { BackButton, Button, Field, TextButton } from './ui'

type View = 'welcome' | 'join' | 'signin' | 'sent'

const PLAIN_ERRORS: [RegExp, string][] = [
    [/invalid login/i, 'That email and password don’t match.'],
    [/not confirmed/i, 'Please open the link we emailed you first.'],
    [/already registered/i, 'There’s already an account with that email. Try signing in.'],
    [/rate limit|too many/i, 'Too many tries. Please wait a minute.'],
    [/password/i, 'Please use a longer password, at least 8 characters.'],
]

export default function Welcome() {
    const router = useRouter()
    const [view, setView] = useState<View>('welcome')
    const [email, setEmail] = useState('')
    const [password, setPassword] = useState('')
    const [show, setShow] = useState(false)
    const [busy, setBusy] = useState(false)
    const [notice, setNotice] = useState('')

    // People arriving from the email link
    useEffect(() => {
        const link = new URLSearchParams(window.location.search).get('link')
        if (!link) return
        setView('signin')
        setNotice(link === 'confirmed' ? 'Your email is confirmed. Sign in to continue.' : 'That link has expired. Sign in, or join again to get a new one.')
    }, [])

    const go = (next: View) => { setNotice(''); setView(next) }

    const submit = async (e: React.FormEvent) => {
        e.preventDefault()
        if (busy) return
        setBusy(true)
        setNotice('')
        const { auth } = createClient()
        const { data, error } = view === 'join'
            ? await auth.signUp({ email, password, options: { emailRedirectTo: `${location.origin}/auth/callback` } })
            : await auth.signInWithPassword({ email, password })

        if (error) {
            setNotice(PLAIN_ERRORS.find(([pattern]) => pattern.test(error.message))?.[1] ?? 'Something went wrong. Please try again.')
            setBusy(false)
        } else if (data.session) {
            router.push('/dashboard') // stays busy until the next screen appears
        } else {
            setView('sent')
            setBusy(false)
        }
    }

    const home = view === 'welcome'
    return (
        <main className="@container flex h-full flex-col">
            {/* The pattern is three rows tall. It always shows whole rows: three, two on a short screen, one behind a form. */}
            <div className={`shrink-0 overflow-hidden transition-[height] duration-500 ease-[cubic-bezier(.3,0,.1,1)] motion-reduce:transition-none ${home ? 'h-[100cqw] [@media(max-height:760px)]:h-[66.6cqw]' : 'h-[33.3cqw]'}`}>
                <Wall className="aspect-square w-full" />
            </div>

            <AnimatePresence mode="wait" initial={false}>
                <motion.div
                    key={view} initial={{ opacity: 0, y: 8 }} animate={{ opacity: 1, y: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.2 }}
                    className="quiet-scroll flex min-h-0 flex-1 flex-col overflow-y-auto px-7 pt-7 pb-[max(20px,env(safe-area-inset-bottom))]"
                >
                    {home && (
                        <>
                            <Logo />
                            <h1 className="mt-4 text-[46px] leading-[1.02] font-medium">Meet someone worth knowing</h1>
                            <div className="mt-auto flex flex-col gap-2 pt-8">
                                <Button onClick={() => go('join')}>Get started</Button>
                                <TextButton onClick={() => go('signin')}>I have an account</TextButton>
                            </div>
                        </>
                    )}

                    {(view === 'join' || view === 'signin') && (
                        <form onSubmit={submit} className="flex flex-1 flex-col">
                            <BackButton onClick={() => go('welcome')} />
                            <h1 className="mt-1 mb-6 text-[34px] leading-tight font-medium">{view === 'join' ? 'Let’s get you in' : 'Good to see you again'}</h1>
                            <div className="flex flex-col gap-4">
                                <Field label="Email" type="email" name="email" autoComplete="email" inputMode="email" required value={email} onChange={e => setEmail(e.target.value)} />
                                <div className="relative">
                                    <Field
                                        label="Password" name="password" type={show ? 'text' : 'password'} required
                                        minLength={view === 'join' ? 8 : undefined} autoComplete={view === 'join' ? 'new-password' : 'current-password'}
                                        value={password} onChange={e => setPassword(e.target.value)} hint={view === 'join' ? 'At least 8 characters.' : null}
                                    />
                                    <TextButton onClick={() => setShow(!show)} aria-pressed={show} className="absolute top-[37px] right-1.5">{show ? 'Hide' : 'Show'}</TextButton>
                                </div>
                                {notice && <p role="status" className="border-t-4 border-orange pt-3">{notice}</p>}
                            </div>
                            <div className="mt-auto flex flex-col gap-2 pt-8">
                                <Button type="submit" disabled={busy}>{busy ? 'One moment' : view === 'join' ? 'Create my account' : 'Sign in'}</Button>
                                <TextButton onClick={() => go(view === 'join' ? 'signin' : 'join')}>{view === 'join' ? 'I have an account' : 'I’m new here'}</TextButton>
                            </div>
                        </form>
                    )}

                    {view === 'sent' && (
                        <>
                            <h1 className="text-[34px] leading-tight font-medium">Check your email</h1>
                            <p className="mt-3 text-xl leading-snug">We sent a link to <strong className="font-semibold break-words">{email}</strong>. Open it and you’re in.</p>
                            <div className="mt-auto pt-8 text-center">
                                <TextButton onClick={() => go('join')}>That’s not my email</TextButton>
                            </div>
                        </>
                    )}
                </motion.div>
            </AnimatePresence>
        </main>
    )
}
