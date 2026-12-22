import type { ConversationWithDetails } from '@/types/database'

type Chat = Pick<ConversationWithDetails, 'is_active' | 'timer_expires_at' | 'user_ids_who_messaged' | 'your_turn' | 'last_activity'>

/** The clock is running and this person hasn't written yet, so the chat closes unless they do. */
export const mustWrite = (chat: Chat, me: string) =>
    chat.is_active && Boolean(chat.timer_expires_at) && !chat.user_ids_who_messaged.includes(me)

/**
 * Chats that will close unless you write come first, soonest first. Then the ones where it's your turn.
 * Then the rest. Newest first within the last two.
 */
export function inOrder<T extends Chat>(chats: T[], me: string): T[] {
    const group = (c: T) => (mustWrite(c, me) ? 0 : c.is_active && c.your_turn ? 1 : 2)
    return [...chats].sort((a, b) =>
        group(a) - group(b)
        || (group(a) === 0 ? Date.parse(a.timer_expires_at!) - Date.parse(b.timer_expires_at!) : 0)
        || (b.last_activity || '').localeCompare(a.last_activity || ''))
}
