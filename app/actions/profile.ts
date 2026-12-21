'use server'

import { revalidatePath } from 'next/cache'
import { createClient } from '@/utils/supabase/server'
import type { Dials, Profile } from '@/types/database'
import { callGemini, callGeminiJson } from '@/lib/gemini'
import { cleanHostMessage } from '@/lib/host-voice'
import { PROFILE_COLUMNS, describeProfile, type ProfileForAI } from '@/lib/profile-context'
import { GENDERS, MAX_BADGES, MAX_BADGE_LENGTH, MIN_AGE, STORY_QUESTIONS, isOpenToFormat, readDials, sameBadge } from '@/lib/profile-options'

export async function getProfile(userId: string): Promise<Profile | null> {
    const supabase = await createClient()
    const { data, error } = await supabase.from('profiles').select('*').eq('id', userId).single()
    if (error) {
        console.error('Error fetching profile:', error)
        return null
    }
    return data
}

export interface ProfileChanges {
    firstName?: string
    age?: number
    gender?: string
    openTo?: string
    dials?: Dials
    badges?: string[]
    story?: string[]
    summary?: string
}

type Result = { success: boolean; error?: string }

/** Saves only what was sent, so each step of sign-up is kept the moment it's finished. */
export async function saveProfile(changes: ProfileChanges): Promise<Result> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'You were signed out. Please sign in again.' }

    const { firstName, age, gender, openTo, dials, badges, story, summary } = changes
    const row: Record<string, unknown> = {}

    if (firstName !== undefined) {
        const name = firstName.trim().slice(0, 40)
        if (!name) return { success: false, error: 'What should people call you?' }
        row.first_name = name
        row.full_name = name
    }
    if (age !== undefined) {
        if (!Number.isInteger(age) || age > 120) return { success: false, error: 'That age doesn’t look right.' }
        if (age < MIN_AGE) return { success: false, error: 'Kintsu is for people 18 and over.' }
        row.age = age
    }
    if (gender !== undefined) {
        if (!GENDERS.some(([value]) => value === gender)) return { success: false, error: 'Please choose one of the options.' }
        row.gender = gender
    }
    if (openTo !== undefined) {
        if (!isOpenToFormat(openTo)) return { success: false, error: 'Choose at least one.' }
        row.looking_for = openTo
    }
    if (dials !== undefined) row.sliders = readDials(dials)
    if (badges !== undefined) {
        const clean = badges.map(b => String(b).trim().slice(0, MAX_BADGE_LENGTH)).filter((b, i, all) => b && all.findIndex(o => sameBadge(o, b)) === i)
        if (!clean.length || clean.length > MAX_BADGES) return { success: false, error: `Pick between one and ${MAX_BADGES}.` }
        row.identity_chips = clean
    }
    if (story !== undefined) row.prompt_answer = { prompt: 'In their own words:', answer: story.map(s => String(s).trim().slice(0, 1000)).filter(Boolean).join(' / ') }
    if (summary !== undefined) row.ai_summary = summary.trim().slice(0, 600)

    if (!Object.keys(row).length) return { success: true }
    const { error } = await supabase.from('profiles').update(row).eq('id', user.id)
    if (error) {
        console.error('Error saving profile:', error)
        return { success: false, error: 'That didn’t save. Please try again.' }
    }
    revalidatePath('/dashboard', 'layout')
    return { success: true }
}

export async function updateAvatar(avatarUrl: string): Promise<Result> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) return { success: false, error: 'You were signed out. Please sign in again.' }
    if (avatarUrl && !avatarUrl.startsWith(`${process.env.NEXT_PUBLIC_SUPABASE_URL}/storage/`)) return { success: false, error: 'That photo didn’t upload.' }

    const { error } = await supabase.from('profiles').update({ avatar_url: avatarUrl }).eq('id', user.id)
    if (error) {
        console.error('Error updating avatar:', error)
        return { success: false, error: 'That photo didn’t save. Please try again.' }
    }
    revalidatePath('/dashboard', 'layout')
    return { success: true }
}

// ─── The short chat in sign-up ───────────────────────────────────────────────

/**
 * One answer in: a follow-up question comes back. Two answers in: an introduction.
 * If the AI is unavailable, the follow-up falls back to a fixed question and the
 * introduction comes back empty for the person to write. Sign-up never gets stuck.
 */
export async function continueStory(answers: string[]): Promise<{ question?: string; summary?: string }> {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) throw new Error('Unauthorized')

    const { data } = await supabase.from('profiles').select(PROFILE_COLUMNS).eq('id', user.id).single()
    const said = answers.slice(0, STORY_QUESTIONS.length).map(a => String(a).slice(0, 1000))
    // The saved story and introduction are left out: this is a fresh start.
    const person = describeProfile({ ...((data || {}) as unknown as ProfileForAI), id: user.id, ai_summary: null, prompt_answer: null })

    if (said.length < STORY_QUESTIONS.length) {
        try {
            const { question } = await callGeminiJson<{ question: string }>({
                fast: true,
                logPrefix: '[profile]',
                responseSchema: { type: 'OBJECT', properties: { question: { type: 'STRING' } }, required: ['question'] },
                prompt: `You are Kintsu, a warm friend who introduces people. You are getting to know someone.

WHAT YOU KNOW:
${person}

You asked: "${STORY_QUESTIONS[0]}"
They said: "${said[0]}"

React to something specific they said in a few words, then ask ONE short question that would help you introduce them:
something about how they like spending time with people. Two short sentences in total. Calm and warm, easy on praise and exclamation marks. Don't mention the profile.`,
            })
            return { question: cleanHostMessage(question, 240) ?? STORY_QUESTIONS[1] }
        } catch {
            return { question: STORY_QUESTIONS[1] }
        }
    }

    try {
        const text = await callGemini({
            logPrefix: '[profile]',
            responseMimeType: 'text/plain',
            prompt: `Write how a good friend would introduce this person to someone new.

${person}
In their own words: "${said.join('" and "')}"

Two sentences, three at most. Third person, using their first name once. Warm, specific, a little dry.
Lead with the most interesting real detail. Don't list traits, don't use clichés, and don't invent anything.
If no gender is given, use their name or "they". Return only the text.`,
        })
        return { summary: cleanHostMessage(text, 600) ?? '' }
    } catch {
        return { summary: '' }
    }
}
