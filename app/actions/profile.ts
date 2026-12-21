'use server'

import { createClient } from '@/utils/supabase/server'
import { Profile, VibeSliders, PromptAnswer } from '@/types/database'
import { revalidatePath } from 'next/cache'
import { cleanHostMessage } from '@/lib/host-voice'
import { callGemini } from '@/lib/gemini'
import { describeSliders } from '@/lib/profile-context'

export async function getProfile(userId: string): Promise<Profile | null> {
    const supabase = await createClient()

    const { data, error } = await supabase
        .from('profiles')
        .select('*')
        .eq('id', userId)
        .single()

    if (error) {
        console.error('Error fetching profile:', error)
        return null
    }

    return data
}

export async function updateProfile(payload: {
    firstName: string
    lastName: string
    age: number
    gender: string
    sliders: VibeSliders
    identityChips: string[]
    promptAnswer: PromptAnswer | null
    aiSummary: string
}): Promise<{ success: boolean; error?: string }> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
        return { success: false, error: 'Not authenticated' }
    }

    // Validation
    if (!payload.firstName.trim()) {
        return { success: false, error: 'First name is required.' }
    }

    if (isNaN(payload.age) || payload.age > 120) {
        return { success: false, error: 'Please enter a valid age.' }
    }
    if (payload.age < 18) {
        return { success: false, error: 'Kintsu is for people 18 and over.' }
    }

    if (payload.identityChips.length > 5) {
        return { success: false, error: 'Maximum 5 identity chips allowed.' }
    }

    const updates = {
        first_name: payload.firstName.trim(),
        last_name: payload.lastName.trim(),
        full_name: `${payload.firstName.trim()} ${payload.lastName.trim()}`.trim(),
        age: payload.age,
        gender: payload.gender,
        sliders: payload.sliders,
        identity_chips: payload.identityChips,
        prompt_answer: payload.promptAnswer,
        ai_summary: payload.aiSummary,
    }

    const { error } = await supabase
        .from('profiles')
        .update(updates)
        .eq('id', user.id)

    if (error) {
        console.error('Error updating profile:', error)
        return { success: false, error: 'Failed to update profile' }
    }

    revalidatePath('/dashboard/profile')
    return { success: true }
}

export async function updateAvatar(avatarUrl: string): Promise<{ success: boolean; error?: string }> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()

    if (!user) {
        return { success: false, error: 'Not authenticated' }
    }

    const { error } = await supabase
        .from('profiles')
        .update({ avatar_url: avatarUrl })
        .eq('id', user.id)

    if (error) {
        console.error('Error updating avatar:', error)
        return { success: false, error: 'Failed to update avatar' }
    }

    revalidatePath('/dashboard/profile')
    return { success: true }
}

// ============================================================
// AI Bio Generation
// ============================================================
export async function generateIdentitySummary(
    sliders: VibeSliders,
    chips: string[],
    promptAnswer: PromptAnswer
): Promise<{ summary: string | null; error?: string }> {
    try {
        const prompt = `
Write a short third-person introduction for someone's profile, the way a good friend would describe them.
Two sentences, three at most. Warm, specific and a little dry. No clichés, and don't invent facts.

DATA ABOUT THIS PERSON:
- Personality: ${describeSliders(sliders).join('; ') || 'balanced, no extremes'}

- They identify as: ${chips.join(', ')}

- When asked "${promptAnswer.prompt}", they said:
  "${promptAnswer.answer}"

Return only the text.
`

        const text = (await callGemini({ prompt, responseMimeType: 'text/plain', logPrefix: '[profile]' })).trim()

        const summary = cleanHostMessage(text, 700)
        return summary ? { summary } : { summary: null, error: 'That one came out wrong. Try again.' }
    } catch (error) {
        console.error('AI generation error:', error)
        return { summary: null, error: 'Failed to generate bio' }
    }
}
