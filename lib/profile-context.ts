import type { PromptAnswer } from '@/types/database'
import { DIALS, readDials, readOpenTo } from './profile-options'

/** Every profile column the AI needs. Use this everywhere so no feature reads a half-empty profile. */
export const PROFILE_COLUMNS =
    'id, first_name, age, gender, bio, interests, identity_chips, sliders, prompt_answer, ai_summary, looking_for'

export interface ProfileForAI {
    id: string
    first_name?: string | null
    age?: number | null
    gender?: string | null
    bio?: string | null
    interests?: string[] | null
    identity_chips?: string[] | null
    sliders?: object | null
    looking_for?: string | null
    prompt_answer?: Partial<PromptAnswer> | null
    ai_summary?: string | null
}

/** Turns the dials into words. Middle values say little, so they are left out. */
export function describeSliders(sliders: ProfileForAI['sliders']): string[] {
    if (!sliders) return []
    const values = readDials(sliders)
    return DIALS.flatMap(({ key, forAI }) => {
        const value = values[key]
        if (value > 35 && value < 65) return []
        return [(value <= 15 || value >= 85 ? 'strongly: ' : '') + forAI[value >= 65 ? 1 : 0]]
    })
}

function describeOpenTo(p: ProfileForAI): string {
    const open = readOpenTo(p.looking_for)
    return [open.date && `dates (${open.date})`, open.friend && 'friends', open.work && 'work contacts'].filter(Boolean).join(', ')
}

/** What someone is into: the tags they picked at sign-up, plus the older "interests" field. */
export function interestsOf(p: ProfileForAI): string[] {
    const seen = new Set<string>()
    return [...(p.identity_chips || []), ...(p.interests || [])].map(String).filter(item => {
        const key = item.trim().toLowerCase()
        if (!key || seen.has(key)) return false
        seen.add(key)
        return true
    })
}

export function describeProfile(p: ProfileForAI): string {
    const basics = [p.gender, p.age].filter(Boolean).join(', ')
    const personality = describeSliders(p.sliders)
    const interests = interestsOf(p)
    const answer = p.prompt_answer?.answer?.trim()
    return [
        `${p.first_name || 'Someone'}${basics ? ` (${basics})` : ''}`,
        interests.length && `- Into: ${interests.join(', ')}`,
        personality.length && `- Personality: ${personality.join('; ')}`,
        answer && `- "${p.prompt_answer?.prompt}" ${answer}`,
        p.ai_summary && `- Summary: ${p.ai_summary}`,
        p.bio && `- Bio: ${p.bio}`,
        `- Open to: ${describeOpenTo(p)}`,
    ].filter(Boolean).join('\n')
}
