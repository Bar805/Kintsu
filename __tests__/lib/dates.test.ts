import { describe, expect, it } from 'vitest'
import { couldMeet, datesWith, dateWords, isOpenToFormat, readOpenTo, toggleDate, writeOpenTo, type DateKind } from '@/lib/profile-options'

const KINDS: DateKind[] = ['women', 'men', 'nonbinary']
// Every way to tap the three buttons
const PICKS = Array.from({ length: 7 }, (_, n) => KINDS.filter((_, i) => (n + 1) & (1 << i)))
const save = (kinds: DateKind[]) => kinds.reduce<string | null>((p, k) => toggleDate(p, k), null)!
const PEOPLE = [['Female', 'women'], ['Male', 'men'], ['Non-binary', 'nonbinary'], ['Prefer not to say', null], [null, null]] as const

describe('who can be introduced for a date', () => {
    it('is right for every pair of people: each must have picked the other', () => {
        // Written out separately from the app's own rule, so the two can disagree
        const picked = (kinds: DateKind[], is: DateKind | null) => (is ? kinds.includes(is) : kinds.length === 3)
        let checked = 0, yes = 0
        for (const [gender, is] of PEOPLE) for (const kinds of PICKS) for (const [otherGender, otherIs] of PEOPLE) for (const otherKinds of PICKS) {
            const a = { gender, looking_for: writeOpenTo({ date: save(kinds), friend: true, work: false }) }
            const b = { gender: otherGender, looking_for: writeOpenTo({ date: save(otherKinds), friend: false, work: true }) }
            const expected = picked(kinds, otherIs) && picked(otherKinds, is)
            expect(couldMeet('date', a, b), JSON.stringify([a, b])).toBe(expected)
            expect(couldMeet('date', b, a)).toBe(expected) // never depends on who asked
            checked++; if (expected) yes++
        }
        expect(checked).toBe(1225)
        expect(yes).toBe((3 * 4 + 2 * 1) ** 2) // 4 of the 7 choices include any one gender, 1 includes people who won't say
    })

    it('never offers a date to someone who did not say yes to dates, whatever their gender', () => {
        for (const [gender] of PEOPLE) for (const looking_for of ['friend,work', '', null, 'Someone to hike with']) {
            expect(couldMeet('date', { gender: 'Female', looking_for: 'date:everyone' }, { gender, looking_for })).toBe(false)
        }
    })

    it('ignores gender for friends and work', () => {
        for (const [gender] of PEOPLE) {
            expect(couldMeet('friend', { gender, looking_for: 'date:women' }, { gender: 'Male', looking_for: 'date:men,friend' })).toBe(true)
            expect(couldMeet('work', { gender, looking_for: 'friend' }, { gender: 'Non-binary', looking_for: 'friend' })).toBe(false)
        }
    })
})

describe('picking who to date', () => {
    it('is the same in any order, turns three into everyone, and none into no answer', () => {
        expect(save(['nonbinary', 'women'])).toBe('women+nonbinary')
        expect(save(['nonbinary', 'men', 'women'])).toBe('everyone')
        expect(toggleDate('everyone', 'men')).toBe('women+nonbinary')
        expect(toggleDate('men', 'men')).toBeNull()
    })
    it('saves and reads back every choice, including ones saved before', () => {
        for (const kinds of PICKS) {
            const text = writeOpenTo({ date: save(kinds), friend: true, work: false })
            expect(isOpenToFormat(text)).toBe(true)
            expect(datesWith(readOpenTo(text).date)).toEqual(kinds)
        }
        for (const old of ['women', 'men', 'everyone']) expect(readOpenTo(`date:${old},friend`).date).toBe(old)
        expect(datesWith('everyone')).toEqual(KINDS)
        for (const bad of ['date:', 'date:women+', 'date:cats', 'date:everyone+men']) expect(isOpenToFormat(bad)).toBe(false)
    })
    it('reads well', () => {
        expect(dateWords('women+nonbinary')).toBe('women and non-binary people')
        expect(dateWords('everyone')).toBe('everyone')
    })
})
