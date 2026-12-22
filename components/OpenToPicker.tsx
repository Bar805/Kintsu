'use client'

import { DATE_KINDS, datesWith, toggleDate, UNSAID, type DatePreference, type Intent, type OpenTo } from '@/lib/profile-options'
import { IntentArt } from './art'

const ROWS: { intent: Intent; title: string; text: string }[] = [
    { intent: 'date', title: 'Dates', text: 'Someone may want to take you out' },
    { intent: 'friend', title: 'Friends', text: 'People to do things with' },
    { intent: 'work', title: 'Work', text: 'People in or near your field' },
]

/** Pick one or more. Null when nothing is picked. */
export function PreferenceButtons({ value, onPick }: { value: DatePreference | null; onPick: (p: DatePreference | null) => void }) {
    const picked = datesWith(value)
    return (
        <div className="grid grid-cols-3 gap-2" role="group" aria-label="Who you would like to date">
            {DATE_KINDS.map(([kind, label]) => (
                <button key={kind} type="button" aria-pressed={picked.includes(kind)} onClick={() => onPick(toggleDate(value, kind))}
                    className={`h-12 rounded-lg font-medium transition-colors ${picked.includes(kind) ? 'bg-orange text-white' : 'bg-white'}`}>
                    {label}
                </button>
            ))}
        </div>
    )
}

/** For someone who'd rather not say their gender: what that means for dates, before it surprises them. */
export const UnsaidNote = ({ gender }: { gender?: string | null }) => gender === UNSAID
    ? <p className="leading-snug">You’d rather not say your gender, so for dates you’ll only be introduced to people who are open to everyone.</p> : null

export default function OpenToPicker({ value, gender, asking, onChange }: {
    value: OpenTo
    gender?: string | null
    /** Dates was switched on, but not who with */
    asking: boolean
    onChange: (v: OpenTo, asking: boolean) => void
}) {
    const isOn = (i: Intent) => (i === 'date' ? Boolean(value.date) || asking : value[i])
    const toggle = (i: Intent) => {
        if (i === 'date') onChange({ ...value, date: null }, !isOn('date'))
        else onChange({ ...value, [i]: !value[i] }, asking)
    }
    return (
        <div className="flex flex-col gap-3">
            {ROWS.map(({ intent, title, text }) => {
                const on = isOn(intent)
                return (
                    <div key={intent}>
                        <button type="button" role="switch" aria-checked={on} onClick={() => toggle(intent)}
                            className={`flex w-full items-stretch overflow-hidden rounded-lg text-left transition-colors ${on ? 'bg-ink text-paper' : 'bg-white'}`}>
                            <IntentArt intent={intent} className="size-[84px] shrink-0" />
                            <span className="flex-1 self-center px-4">
                                <span className="block text-xl font-semibold">{title}</span>
                                <span className="block leading-snug">{text}</span>
                            </span>
                            <span className="self-center pr-5 font-medium">{on ? 'Yes' : 'No'}</span>
                        </button>
                        {intent === 'date' && on && (
                            <div className="pt-3 pb-2">
                                <p className="mb-2 font-medium">With any of these</p>
                                <PreferenceButtons value={value.date} onPick={p => onChange({ ...value, date: p }, !p)} />
                                <div className="mt-2.5"><UnsaidNote gender={gender} /></div>
                            </div>
                        )}
                    </div>
                )
            })}
        </div>
    )
}
