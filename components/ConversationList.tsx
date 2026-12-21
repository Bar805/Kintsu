'use client'

import { useEffect } from 'react'
import Link from 'next/link'
import { useRouter } from 'next/navigation'
import type { ConversationWithDetails } from '@/types/database'
import { createClient } from '@/utils/supabase/client'
import { Avatar } from './art'

type Props = {
    activeConversations: ConversationWithDetails[]
    archivedConversations: ConversationWithDetails[]
    currentUserId: string
}

export default function ConversationList({ activeConversations, archivedConversations, currentUserId }: Props) {
    const router = useRouter()

    useEffect(() => {
        const supabase = createClient()
        const channel = supabase
            .channel('conversation-list')
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'participants', filter: `user_id=eq.${currentUserId}` }, () => router.refresh())
            .on('postgres_changes', { event: 'INSERT', schema: 'public', table: 'messages' }, () => router.refresh())
            .subscribe()
        return () => { supabase.removeChannel(channel) }
    }, [router, currentUserId])

    const row = (chat: ConversationWithDetails, closed = false) => (
        <li key={chat.id}>
            <Link href={`/dashboard?conversationId=${chat.id}`} className={`flex items-center gap-4 border-b border-ink/20 py-3.5 active:opacity-60 ${closed ? 'opacity-75' : ''}`}>
                <Avatar src={chat.partner_avatar} dials={chat.partner_dials} className="size-14" />
                <span className="min-w-0 flex-1">
                    <span className="block text-lg leading-tight font-semibold">{chat.partner_name || 'Someone'}</span>
                    <span className="block truncate">{chat.last_message || 'Say hello'}</span>
                </span>
            </Link>
        </li>
    )

    if (!activeConversations.length && !archivedConversations.length) return null
    return (
        <section className="mt-10">
            {activeConversations.length > 0 && (
                <>
                    <h2 className="text-2xl font-medium">Conversations</h2>
                    <ul className="mt-1">{activeConversations.map(c => row(c))}</ul>
                </>
            )}
            {archivedConversations.length > 0 && (
                <details className="mt-4">
                    <summary className="flex min-h-11 cursor-pointer items-center font-medium underline decoration-2 underline-offset-4">Ones that closed</summary>
                    <ul>{archivedConversations.map(c => row(c, true))}</ul>
                </details>
            )}
        </section>
    )
}
