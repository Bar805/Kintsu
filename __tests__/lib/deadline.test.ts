import { describe, expect, it } from 'vitest'
import { deadline } from '@/lib/deadline'

const at = (day: number, hour: number, minute = 0) => new Date(2026, 11, day, hour, minute).getTime()

describe('saying when something ends', () => {
    const end = at(23, 13, 43)
    it.each([
        ['the day before', at(22, 14), null, /^tomorrow at 1:43/],
        ['one minute before midnight', at(22, 23, 59), null, /^tomorrow at/],
        ['one minute after midnight', at(23, 0, 1), null, /^today at 1:43/],
        ['five hours before', at(23, 8, 43), '5 hr', /^today at/],
        ['later', at(23, 11, 31), '2 hr 12 min', /^today at/],
        ['near the end', at(23, 13, 20), '23 min', /^today at/],
    ])('%s', (_, now, left, when) => {
        const d = deadline(end, now)
        expect(d.left).toBe(left)
        expect(d.when).toMatch(when)
        expect(d.over).toBe(false)
    })
    it('counts down across midnight, stays calm for someone who can only wait, and ends', () => {
        expect(deadline(at(24, 1), at(23, 22)).left).toBe('3 hr')
        expect(deadline(at(24, 1), at(23, 22), false)).toMatchObject({ left: null, when: expect.stringMatching(/^tomorrow at 1:00/) })
        expect(deadline(end, end - 20_000).left).toBe('less than a minute')
        expect(deadline(end, end)).toMatchObject({ over: true, left: null })
    })
})
