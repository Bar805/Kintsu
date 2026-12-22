'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { AnimatePresence, motion } from 'framer-motion'
import { toast } from 'sonner'
import type { Profile } from '@/types/database'
import { saveProfile, type ProfileChanges } from '@/app/actions/profile'
import { createClient } from '@/utils/supabase/client'
import { dateWords, DIALS, GENDERS, MIN_AGE, readDials, readOpenTo, writeOpenTo, zoneOf } from '@/lib/profile-options'
import { Pattern, Tile } from '@/components/art'
import BadgePicker from '@/components/BadgePicker'
import DialSet from '@/components/DialSet'
import NamePlate from '@/components/NamePlate'
import OpenToPicker from '@/components/OpenToPicker'
import PhotoButton from '@/components/PhotoButton'
import StoryChat from '@/components/StoryChat'
import Tabs from '@/components/Tabs'
import { BackButton, Button, Field, Screen, TextButton } from '@/components/ui'

const STEPS = ['basics', 'open', 'dials', 'badges', 'story', 'intro'] as const
type Step = (typeof STEPS)[number]

/** Sign-up walks through the steps in order. Afterwards, the same steps open one at a time for editing. */
export default function You({ profile, setup }: { profile: Profile; setup: boolean }) {
    const router = useRouter()
    const [joining] = useState(setup) // finishing the badges completes the profile, but sign-up isn't over yet
    const [step, setStep] = useState<Step | null>(joining ? 'basics' : null)
    const [saving, setSaving] = useState(false)

    const [name, setName] = useState(profile.first_name || '')
    const [age, setAge] = useState(profile.age?.toString() || '')
    const [ageLeft, setAgeLeft] = useState(false) // they've moved on from the age box, so a 7 isn't the start of 72
    const [gender, setGender] = useState(profile.gender || '')
    const [open, setOpen] = useState(joining && !profile.looking_for ? { date: null, friend: false, work: false } : readOpenTo(profile.looking_for))
    const [askingWho, setAskingWho] = useState(false)
    const [dials, setDials] = useState(readDials(profile.sliders))
    const [badges, setBadges] = useState<string[]>((profile.identity_chips || []).slice(0, 5))
    const [summary, setSummary] = useState(profile.ai_summary || '')
    const [photo, setPhoto] = useState(profile.avatar_url || '')

    const undo = () => {
        setName(profile.first_name || ''); setAge(profile.age?.toString() || ''); setGender(profile.gender || '')
        setOpen(readOpenTo(profile.looking_for)); setAskingWho(false); setDials(readDials(profile.sliders))
        setBadges((profile.identity_chips || []).slice(0, 5)); setSummary(profile.ai_summary || '')
    }
    const back = () => {
        if (joining) setStep(STEPS[Math.max(0, STEPS.indexOf(step!) - 1)])
        else { undo(); setStep(null) }
    }
    const save = async (changes: ProfileChanges, next?: Step) => {
        if (saving) return
        setSaving(true)
        const result = await saveProfile(changes).catch(() => ({ success: false, error: 'That didn’t save. Check your connection and try again.' }))
        if (!result.success) {
            toast(result.error)
            setSaving(false)
        } else if (next) {
            setStep(next)
            setSaving(false)
        } else if (joining) {
            router.push('/dashboard') // stays busy until the next screen appears
        } else {
            setStep(null)
            setSaving(false)
        }
    }

    const index = step ? STEPS.indexOf(step) : 0
    const header = (
        <>
            {(!joining || index > 0) ? <BackButton onClick={back} label={joining ? 'Back' : 'Cancel'} /> : <span className="h-11" />}
            {joining && (
                <span className="ml-auto flex gap-1" role="img" aria-label={`Step ${index + 1} of ${STEPS.length}`}>
                    {STEPS.map((s, i) => <span key={s} className={`h-2.5 transition-all duration-300 ${i === index ? 'w-7 bg-orange' : i < index ? 'w-2.5 bg-ink' : 'w-2.5 bg-ink/20'}`} />)}
                </span>
            )}
        </>
    )
    const go = joining ? 'Continue' : 'Save'

    if (!step) return <Overview {...{ profile, name, age, dials, badges, summary, photo, setPhoto, open }} onEdit={setStep} />

    const tooYoung = age !== '' && (age.length >= 2 || ageLeft) && Number(age) < MIN_AGE
    const screens: Record<Step, React.ReactNode> = {
        basics: (
            <Screen header={header} bodyClass="px-7" footer={
                <Button disabled={!name.trim() || !(Number(age) >= MIN_AGE) || !gender || saving} onClick={() => save({ firstName: name, age: Number(age), gender }, joining ? 'open' : undefined)}>{go}</Button>
            }>
                <div className="-mx-7 mt-1"><NamePlate name={name} age={age} /></div>
                <h1 className="mt-6 mb-5 text-[34px] max-[359px]:text-[28px] leading-tight font-medium">{joining ? 'First, hello' : 'The basics'}</h1>
                <div className="flex flex-col gap-5 pb-4">
                    <div className="grid grid-cols-[1fr_104px] gap-3" onBlur={e => { if ((e.target as HTMLInputElement).name === 'age') setAgeLeft(true) }}>
                        <Field label="Your first name" name="name" autoComplete="given-name" autoCapitalize="words" maxLength={40} value={name} onChange={e => setName(e.target.value)} />
                        <Field label="Age" name="age" inputMode="numeric" maxLength={3} value={age} onChange={e => { setAgeLeft(false); setAge(e.target.value.replace(/\D/g, '')) }} />
                    </div>
                    {/* Its line is always there, so nothing jumps mid-tap */}
                    <p role="status" className="-my-3.5 min-h-6 leading-snug">{tooYoung ? 'Kintsu is for people 18 and over.' : ''}</p>
                    <fieldset>
                        <legend className="mb-1.5 font-medium">You are</legend>
                        <div className="grid grid-cols-2 gap-2">
                            {GENDERS.map(([value, label], i) => (
                                <button key={value} type="button" aria-pressed={gender === value} onClick={() => setGender(value)}
                                    className={`flex h-[68px] items-stretch overflow-hidden rounded-lg text-left font-medium transition-colors ${gender === value ? 'bg-ink text-paper' : 'bg-white'}`}>
                                    <Tile name={`you ${i}`} className="h-full shrink-0" />
                                    <span className="self-center px-3 leading-tight">{label}</span>
                                </button>
                            ))}
                        </div>
                    </fieldset>
                </div>
            </Screen>
        ),
        open: (
            <Screen header={header} bodyClass="px-7" footer={
                <Button disabled={!writeOpenTo(open) || (askingWho && !open.date) || saving} onClick={() => save({ openTo: writeOpenTo(open) }, joining ? 'dials' : undefined)}>{go}</Button>
            }>
                <h1 className="mt-4 text-[34px] max-[359px]:text-[28px] leading-tight font-medium">What are you open to?</h1>
                <p className="mt-2 mb-6 text-lg leading-snug">You’ll only be introduced for the things you say yes to.</p>
                <OpenToPicker value={open} gender={gender} asking={askingWho} onChange={(v, asking) => { setOpen(v); setAskingWho(asking) }} />
            </Screen>
        ),
        dials: (
            <Screen header={header} bodyClass="dial-screen flex flex-col px-5" footer={<Button disabled={saving} onClick={() => save({ dials }, joining ? 'badges' : undefined)}>That’s me</Button>}>
                <h1 className="mx-2 mt-2 mb-5 text-[34px] max-[359px]:text-[28px] leading-tight font-medium">How are you, mostly?</h1>
                <DialSet name={name} value={dials} onChange={setDials} />
            </Screen>
        ),
        badges: (
            <Screen header={header} bodyClass="px-7" footer={<Button disabled={!badges.length || saving} onClick={() => save({ badges }, joining ? 'story' : undefined)}>{go}</Button>}>
                <h1 className="mt-2 mb-5 text-[34px] max-[359px]:text-[28px] leading-tight font-medium">What would a friend say about you?</h1>
                <BadgePicker value={badges} onChange={setBadges} />
            </Screen>
        ),
        story: (
            <StoryChat
                header={header}
                onSkip={joining ? () => setStep('intro') : undefined}
                onDone={(answers, text) => { setSummary(text); save({ story: answers, summary: text }, 'intro') }}
            />
        ),
        intro: (
            <Screen header={header} bodyClass="px-7" footer={
                <div className="flex flex-col gap-1">
                    <Button disabled={saving} onClick={() => save({ summary })}>{joining ? 'Start meeting people' : 'Save'}</Button>
                    <TextButton onClick={() => setStep('story')}>{summary ? 'Start over with new questions' : 'Answer a few questions instead'}</TextButton>
                </div>
            }>
                <h1 className="mt-4 text-[34px] max-[359px]:text-[28px] leading-tight font-medium">{summary || !joining ? 'How I’d introduce you' : 'Say it your way'}</h1>
                <p className="mt-2 mb-5 text-lg leading-snug">{summary ? 'Change anything that doesn’t sound like you.' : 'Two sentences a good friend would say about you.'}</p>
                <div className="overflow-hidden rounded-lg bg-white">
                    <Strip name={name} dials={dials} badges={badges} />
                    <textarea aria-label="Your introduction" value={summary} maxLength={600} rows={6} onChange={e => setSummary(e.target.value)}
                        className="block w-full resize-none bg-transparent p-5 text-[21px] leading-[1.4] outline-offset-[-3px]" />
                </div>
                {joining && (
                    <div className="mt-3 flex items-center gap-1">
                        <PhotoButton userId={profile.id} hasPhoto={Boolean(photo)} onChange={setPhoto} />
                        <span className="opacity-75">{photo ? '' : 'if you like'}</span>
                    </div>
                )}
            </Screen>
        ),
    }

    return (
        <AnimatePresence mode="wait" initial={false}>
            <motion.main key={step} initial={{ opacity: 0, x: 16 }} animate={{ opacity: 1, x: 0 }} exit={{ opacity: 0 }} transition={{ duration: 0.18 }} className="h-full">
                {screens[step]}
            </motion.main>
        </AnimatePresence>
    )
}

/** Someone's pattern and badges in one band. */
function Strip({ name, dials, badges }: { name: string; dials: Parameters<typeof Pattern>[0]['dials']; badges: string[] }) {
    return (
        <div className="grid grid-cols-6 bg-tan">
            <Pattern dials={dials} name={name} className="w-full" />
            {badges.map(b => <Tile key={b} name={b} className="w-full" />)}
        </div>
    )
}

function Overview({ profile, name, age, dials, badges, summary, photo, setPhoto, open, onEdit }: {
    profile: Profile; name: string; age: string; dials: ReturnType<typeof readDials>; badges: string[]; summary: string
    photo: string; setPhoto: (url: string) => void; open: ReturnType<typeof readOpenTo>; onEdit: (s: Step) => void
}) {
    const router = useRouter()
    const [leaving, setLeaving] = useState(false)
    const openText = [open.date && `Dates with ${dateWords(open.date)}`, open.friend && 'Friends', open.work && 'Work'].filter(Boolean).join(', ')
    const strongest = DIALS.filter(d => zoneOf(dials[d.key]) !== 1).sort((a, b) => Math.abs(dials[b.key] - 50) - Math.abs(dials[a.key] - 50)).slice(0, 2)
        .map(d => d.words[zoneOf(dials[d.key])]).join(', ') || 'A bit of everything'

    return (
        <main className="flex h-full flex-col">
            <div className="quiet-scroll min-h-0 flex-1 overflow-y-auto">
                {photo
                    // eslint-disable-next-line @next/next/no-img-element
                    ? <div className="grid grid-cols-2"><img src={photo} alt="" className="aspect-square w-full object-cover" /><Pattern dials={dials} name={name} className="w-full" /></div>
                    : <div className="grid grid-cols-2 bg-teal"><Pattern dials={dials} name={name} className="w-full" /><Pattern dials={dials} name={name} className="w-full -scale-x-100" /></div>}
                <div className="px-7 pt-6 pb-8">
                    <h1 className="text-[42px] leading-none font-medium">{name}, {age}</h1>
                    <div className="mt-1 -ml-3 flex"><PhotoButton userId={profile.id} hasPhoto={Boolean(photo)} onChange={setPhoto} /></div>
                    <button type="button" onClick={() => onEdit(summary ? 'intro' : 'story')} className="mt-2 block w-full text-left active:opacity-60">
                        <span className="block text-[21px] leading-[1.4]">{summary || 'You don’t have an introduction yet. A few questions and I’ll write one.'}</span>
                        <span className="mt-1.5 inline-block font-medium underline decoration-2 underline-offset-4">{summary ? 'Edit' : 'Let’s do it'}</span>
                    </button>
                    <div className="mt-6 border-t border-ink/20">
                        <Row title="Name, age, gender" text={[name, age, GENDERS.find(([v]) => v === profile.gender && v !== 'Prefer not to say')?.[1]].filter(Boolean).join(', ')} onClick={() => onEdit('basics')} />
                        <Row wrap title="Open to" text={openText} onClick={() => onEdit('open')} />
                        <Row title="How you are" text={strongest} onClick={() => onEdit('dials')} />
                        <Row title="What friends say" text={badges.join(', ')} onClick={() => onEdit('badges')} />
                    </div>
                    <TextButton disabled={leaving} className="mt-5 -ml-3" onClick={async () => { setLeaving(true); await createClient().auth.signOut(); router.push('/') }}>
                        {leaving ? 'Signing out' : 'Sign out'}
                    </TextButton>
                </div>
            </div>
            <Tabs current="you" />
        </main>
    )
}

function Row({ title, text, wrap, onClick }: { title: string; text: string; wrap?: boolean; onClick: () => void }) {
    return (
        <button type="button" onClick={onClick} className="flex w-full items-center gap-4 border-b border-ink/20 py-4 text-left active:opacity-60">
            <span className="min-w-0 flex-1">
                <span className="block font-semibold">{title}</span>
                <span className={wrap ? 'block leading-snug' : 'block truncate'}>{text}</span>
            </span>
            <svg width="10" height="18" viewBox="0 0 10 18" fill="none" stroke="currentColor" strokeWidth="1.8" aria-hidden="true"><path d="m1.5 2 7 7-7 7" /></svg>
        </button>
    )
}
