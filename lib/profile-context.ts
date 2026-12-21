import type { PromptAnswer, VibeSliders } from '@/types/database'

/** Every profile column the AI needs. Use this everywhere so no feature reads a half-empty profile. */
export const PROFILE_COLUMNS =
    'id, first_name, age, gender, bio, interests, identity_chips, sliders, prompt_answer, ai_summary'

export interface ProfileForAI {
    id: string
    first_name?: string | null
    age?: number | null
    gender?: string | null
    bio?: string | null
    interests?: string[] | null
    identity_chips?: string[] | null
    sliders?: Partial<VibeSliders> | null
    prompt_answer?: Partial<PromptAnswer> | null
    ai_summary?: string | null
}

const SLIDER_WORDS: Record<keyof VibeSliders, [string, string]> = {
    social_battery: ['recharges alone', 'life of the party'],
    planning: ['spontaneous', 'likes a plan'],
    conversation: ['more of a listener', 'more of a storyteller'],
    thinking: ['goes with their gut', 'thinks things through logically'],
    risk: ['prefers the familiar', 'loves taking risks'],
}

/** Turns slider numbers into words. Middle values say little, so they are left out. */
export function describeSliders(sliders: ProfileForAI['sliders']): string[] {
    if (!sliders) return []
    return (Object.keys(SLIDER_WORDS) as (keyof VibeSliders)[]).flatMap(key => {
        const value = sliders[key]
        if (typeof value !== 'number' || (value > 35 && value < 65)) return []
        const strong = value <= 15 || value >= 85 ? 'strongly: ' : ''
        return [strong + SLIDER_WORDS[key][value >= 65 ? 1 : 0]]
    })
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
    ].filter(Boolean).join('\n')
}
