'use client'

import type { DatePreference, Intent, OpenTo } from '@/lib/profile-options'
import { IntentArt } from './art'

const ROWS: { intent: Intent; title: string; text: string }[] = [
    { intent: 'date', title: 'Dates', text: 'Someone may want to take you out' },
    { intent: 'friend', title: 'Friends', text: 'People to do things with' },
    { intent: 'work', title: 'Work', text: 'People in or near your field' },
]
const PREFERENCES: [DatePreference, string][] = [['women', 'Women'], ['men', 'Men'], ['everyone', 'Everyone']]

export function PreferenceButtons({ value, onPick }: { value?: DatePreference | null; onPick: (p: DatePreference) => void }) {
    return (
        <div className="grid grid-cols-3 gap-2" role="group" aria-label="Who you would like to date">
            {PREFERENCES.map(([key, label]) => (
                <button key={key} type="button" aria-pressed={value === key} onClick={() => onPick(key)}
                    className={`h-12 rounded-lg font-medium transition-colors ${value === key ? 'bg-orange text-white' : 'bg-white'}`}>
                    {label}
                </button>
            ))}
        </div>
    )
}

export default function OpenToPicker({ value, asking, onChange }: {
    value: OpenTo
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
                                <p className="mb-2 font-medium">With</p>
                                <PreferenceButtons value={value.date} onPick={p => onChange({ ...value, date: p }, false)} />
                            </div>
                        )}
                    </div>
                )
            })}
        </div>
    )
}
