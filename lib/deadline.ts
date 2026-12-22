/** From here on, the person who has to act sees a countdown instead of a time of day. */
export const COUNTDOWN_HOURS = 5

/**
 * How to say when something ends, at this very moment. Calm while there's plenty of time, a countdown near the end.
 * "tomorrow at 1:43 PM" turns into "today at 1:43 PM" at midnight, and into "4 hr 12 min" five hours before.
 */
export function deadline(at: string | number, now: number, countdown = true): { over: boolean; left: string | null; when: string } {
    const end = new Date(at)
    const ms = end.getTime() - now
    const day = (t: number) => new Date(t).setHours(0, 0, 0, 0)
    const days = Math.round((day(end.getTime()) - day(now)) / 864e5)
    const time = end.toLocaleTimeString([], { hour: 'numeric', minute: '2-digit' })
    const when = days <= 0 ? `today at ${time}` : days === 1 ? `tomorrow at ${time}` : `${end.toLocaleDateString([], { weekday: 'long' })} at ${time}`

    let left: string | null = null
    if (countdown && ms > 0 && ms <= COUNTDOWN_HOURS * 36e5) {
        const minutes = Math.ceil(ms / 6e4)
        const hours = Math.floor(minutes / 60)
        left = minutes <= 1 ? 'less than a minute' : [hours && `${hours} hr`, minutes % 60 && `${minutes % 60} min`].filter(Boolean).join(' ')
    }
    return { over: ms <= 0, left, when }
}
