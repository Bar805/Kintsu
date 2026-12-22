import type { Dials } from '@/types/database'

// ─── The five dials ──────────────────────────────────────────────────────────
// They follow the Big Five personality traits, in everyday words.

export const DIALS: { key: keyof Dials; label: string; words: [string, string, string]; forAI: [string, string] }[] = [
    { key: 'energy', label: 'Energy', words: ['Quiet evenings', 'A bit of both', 'Full rooms'], forAI: ['prefers quiet company, recharges alone', 'gets energy from people'] },
    { key: 'curiosity', label: 'Curiosity', words: ['Loves the familiar', 'A bit of both', 'Loves what’s new'], forAI: ['likes the familiar', 'seeks out new things'] },
    { key: 'structure', label: 'Structure', words: ['Sees what happens', 'Loosely planned', 'Has a plan'], forAI: ['spontaneous', 'likes a plan'] },
    { key: 'candor', label: 'Candor', words: ['Gentle', 'Kind but clear', 'Says it straight'], forAI: ['gentle, avoids friction', 'direct, says what they think'] },
    { key: 'feeling', label: 'Feeling', words: ['Steady', 'Feels most things', 'Feels everything'], forAI: ['steady and calm', 'feels things deeply'] },
]

export const zoneOf = (value: number) => (value < 35 ? 0 : value > 65 ? 2 : 1)

/** Accepts new and older saved profiles, and fills any gap with the middle. */
export function readDials(saved: unknown): Dials {
    const s = (saved || {}) as Record<string, unknown>
    const pick = (...keys: string[]) => {
        const value = keys.map(k => s[k]).find(v => typeof v === 'number') as number | undefined
        return Math.max(0, Math.min(100, Math.round(value ?? 50)))
    }
    return {
        energy: pick('energy', 'social_battery'),
        curiosity: pick('curiosity', 'risk'),
        structure: pick('structure', 'planning'),
        candor: pick('candor'),
        feeling: pick('feeling'),
    }
}

// ─── Badges ──────────────────────────────────────────────────────────────────

export const MAX_BADGES = 5
export const MAX_BADGE_LENGTH = 24

export const BADGES: { group: string; items: string[] }[] = [
    { group: 'Days', items: ['Early riser', 'Night owl', 'Homebody', 'Always out', 'Runner', 'Gym regular'] },
    { group: 'Table', items: ['Home cook', 'Baker', 'Coffee snob', 'Wine person', 'Street food', 'Vegetarian'] },
    { group: 'Culture', items: ['Bookworm', 'Film buff', 'Music obsessive', 'Gamer', 'Podcasts', 'Museums'] },
    { group: 'Outside', items: ['Hiker', 'Traveler', 'Beach person', 'Dog person', 'Cat person', 'Plant parent'] },
    { group: 'Work', items: ['Founder', 'Student', 'Creative', 'Side projects', 'Teacher', 'New career'] },
    { group: 'Company', items: ['Deep talker', 'Good listener', 'Class clown', 'Old soul', 'Good host', 'Connector'] },
]

export const sameBadge = (a: string, b: string) => a.trim().toLowerCase() === b.trim().toLowerCase()

// ─── What someone is open to ─────────────────────────────────────────────────
// Saved in profiles.looking_for as, for example, "date:women+nonbinary,friend,work"

export type Intent = 'date' | 'friend' | 'work'
/** One or more of DATE_KINDS joined by "+", or "everyone" when all are picked. */
export type DatePreference = string
export const DATE_KINDS = [['women', 'Women', 'Female'], ['men', 'Men', 'Male'], ['nonbinary', 'Non-binary', 'Non-binary']] as const
export type DateKind = (typeof DATE_KINDS)[number][0]
export interface OpenTo { date: DatePreference | null; friend: boolean; work: boolean }

export const INTENTS: Record<Intent, { label: string; opening: string; seeks: string; question: string }> = {
    date: { label: 'A date', opening: "I'm looking for a date.", seeks: 'would like to go on a date', question: "What makes someone easy to be around, for you?" },
    friend: { label: 'A friend', opening: "I'm looking for a friend.", seeks: 'is looking for a friend', question: 'What would you like to do together, or talk about?' },
    work: { label: 'A work contact', opening: "I'm looking for a work contact.", seeks: 'is looking for a work contact', question: 'What are you working on, and who would be good to know?' },
}

export const datesWith = (p?: DatePreference | null): DateKind[] =>
    DATE_KINDS.map(([kind]) => kind).filter(kind => p === 'everyone' || p?.split('+').includes(kind))

/** Adds or removes one. All three together mean everyone. None means no answer yet. */
export function toggleDate(p: DatePreference | null | undefined, kind: DateKind): DatePreference | null {
    const before = datesWith(p)
    const now = DATE_KINDS.map(([k]) => k).filter(k => (k === kind ? !before.includes(k) : before.includes(k)))
    return now.length === DATE_KINDS.length ? 'everyone' : now.join('+') || null
}

/** "women and non-binary people" */
export const dateWords = (p: DatePreference) =>
    p === 'everyone' ? p : datesWith(p).map(k => (k === 'nonbinary' ? 'non-binary people' : k)).join(' and ')

const DATE = 'date:(?:everyone|(?:women|men|nonbinary)(?:\\+(?:women|men|nonbinary))*)'
const SAVED_FORMAT = new RegExp(`^(?:${DATE}|friend|work)(?:,(?:${DATE}|friend|work))*$`)

export const isOpenToFormat = (text: string) => SAVED_FORMAT.test(text)

/** Older profiles hold a free sentence here. Those people never agreed to dates, so they aren't offered any. */
export function readOpenTo(saved?: string | null): OpenTo {
    if (!saved || !isOpenToFormat(saved)) return { date: null, friend: true, work: true }
    const parts = saved.split(',')
    const date = parts.find(p => p.startsWith('date:'))?.slice(5)
    return { date: date ?? null, friend: parts.includes('friend'), work: parts.includes('work') }
}

export const writeOpenTo = (o: OpenTo) =>
    [o.date && `date:${o.date}`, o.friend && 'friend', o.work && 'work'].filter(Boolean).join(',')

/** The first thing a person says in a request states what kind of meeting they want. */
export function intentOf(history?: { role: string; content: string }[] | null): Intent | null {
    const first = history?.find(m => m.role === 'user')?.content || ''
    return (Object.keys(INTENTS) as Intent[]).find(i => first.startsWith(INTENTS[i].opening)) ?? null
}

/** Someone who would rather not say their gender only fits people who picked everyone: we never guess. */
const wants = (preference: DatePreference | null, gender?: string | null) =>
    preference === 'everyone' || DATE_KINDS.some(([kind, , saved]) => saved === gender && datesWith(preference).includes(kind))

type Person = { gender?: string | null; looking_for?: string | null }

/** Hard limits, checked by code and never left to the AI. Dates need a yes in both directions. */
export function couldMeet(intent: Intent | null, asker: Person, other: Person): boolean {
    const theirs = readOpenTo(other.looking_for)
    if (intent === 'date') return wants(readOpenTo(asker.looking_for).date, other.gender) && wants(theirs.date, asker.gender)
    if (intent === 'friend') return theirs.friend
    if (intent === 'work') return theirs.work
    return true
}

// ─── The rest of sign-up ─────────────────────────────────────────────────────

export const MIN_AGE = 18
export const UNSAID = 'Prefer not to say'
export const GENDERS = [['Female', 'Woman'], ['Male', 'Man'], ['Non-binary', 'Non-binary'], [UNSAID, "I'd rather not say"]] as const

export const STORY_QUESTIONS = [
    'What could you talk about for an hour without noticing the time?',
    // The rest are only for when the AI can't be reached
    'And what does a really good Saturday look like?',
    'What small thing makes an ordinary week better for you?',
    'Last one. What would you happily show someone, or get them to try?',
] as const

export const isProfileComplete = (p?: { first_name?: string | null; age?: number | null; gender?: string | null; identity_chips?: string[] | null } | null) =>
    Boolean(p?.first_name && p.age && p.gender && p.identity_chips?.length)
