import { describe, it, expect, vi, beforeEach } from 'vitest'
import { render, screen } from '@testing-library/react'
import { ConversationWithDetails } from '@/types/database'

// --- Use vi.hoisted so mock variables are available in hoisted vi.mock factories ---
const { mockPush, mockRefresh, mockSignOut, mockRemoveChannel, mockSubscribe } = vi.hoisted(() => ({
    mockPush: vi.fn(),
    mockRefresh: vi.fn(),
    mockSignOut: vi.fn().mockResolvedValue({ error: null }),
    mockRemoveChannel: vi.fn(),
    mockSubscribe: vi.fn().mockReturnValue({ unsubscribe: vi.fn() }),
}))

// Mock next/navigation
vi.mock('next/navigation', () => ({
    useRouter: () => ({ push: mockPush, refresh: mockRefresh }),
    useSearchParams: () => new URLSearchParams(),
}))

// Mock Supabase browser client
vi.mock('@/utils/supabase/client', () => ({
    createClient: () => ({
        auth: { signOut: mockSignOut },
        channel: vi.fn().mockReturnValue({
            on: vi.fn().mockReturnThis(),
            subscribe: mockSubscribe,
        }),
        removeChannel: mockRemoveChannel,
    }),
}))

// --- Import component after mocks ---
import ConversationList from '@/components/ConversationList'

// --- Test data ---
const mockActiveConversations: ConversationWithDetails[] = [
    {
        id: 'conv-1',
        created_at: '2025-06-01T00:00:00Z',
        is_active: true,
        timer_expires_at: null,
        last_message_sender_id: null,
        interested_user_ids: [],
        meetup_suggested: false,
        meetup_trigger_after: null,
        user_ids_who_messaged: [],
        partner_name: 'Alice',
        partner_avatar: '',
    },
    {
        id: 'conv-2',
        created_at: '2025-06-02T00:00:00Z',
        is_active: true,
        timer_expires_at: null,
        last_message_sender_id: null,
        interested_user_ids: [],
        meetup_suggested: false,
        meetup_trigger_after: null,
        user_ids_who_messaged: [],
        partner_name: 'Bob',
        partner_avatar: '',
    },
]

const mockArchivedConversations: ConversationWithDetails[] = [
    {
        id: 'conv-3',
        created_at: '2025-05-15T00:00:00Z',
        is_active: false,
        timer_expires_at: null,
        last_message_sender_id: null,
        interested_user_ids: [],
        meetup_suggested: false,
        meetup_trigger_after: null,
        user_ids_who_messaged: ['user-a'],
        partner_name: 'Charlie',
        partner_avatar: '',
    },
]

describe('ConversationList', () => {
    beforeEach(() => {
        vi.clearAllMocks()
    })

    it('renders active conversation partner names', () => {
        render(
            <ConversationList
                activeConversations={mockActiveConversations}
                archivedConversations={[]}
                currentUserId="test-user-id"
            />
        )

        expect(screen.getByText('Alice')).toBeInTheDocument()
        expect(screen.getByText('Bob')).toBeInTheDocument()
    })

    it('shows nothing when there are no conversations yet', () => {
        const { container } = render(<ConversationList activeConversations={[]} archivedConversations={[]} currentUserId="me" />)
        expect(container).toBeEmptyDOMElement()
    })

    it('shows the latest message', () => {
        render(<ConversationList activeConversations={[{ ...mockActiveConversations[0], last_message: 'You: see you there' }]} archivedConversations={[]} currentUserId="me" />)
        expect(screen.getByText('You: see you there')).toBeInTheDocument()
    })

    it('shows the time left, what they wrote and a dot when the chat closes unless you write', () => {
        const at = new Date(Date.now() + 2 * 36e5).toISOString()
        render(<ConversationList activeConversations={[{ ...mockActiveConversations[0], timer_expires_at: at, user_ids_who_messaged: ['them'], your_turn: true, last_message: 'hello you' }]} archivedConversations={[]} currentUserId="me" />)
        expect(screen.getByText('2 hr left')).toBeInTheDocument()
        expect(screen.getByText('hello you')).toBeInTheDocument()
        expect(screen.getByLabelText('Your turn to write')).toBeInTheDocument()
    })

    it('shows no deadline and no dot when you are the one waiting', () => {
        const at = new Date(Date.now() + 2 * 36e5).toISOString()
        render(<ConversationList activeConversations={[{ ...mockActiveConversations[0], timer_expires_at: at, user_ids_who_messaged: ['me'], last_message: 'You: hi' }]} archivedConversations={[]} currentUserId="me" />)
        expect(screen.queryByText(/left/)).toBeNull()
        expect(screen.queryByLabelText('Your turn to write')).toBeNull()
    })

    it('renders conversation links with correct hrefs', () => {
        render(
            <ConversationList
                activeConversations={mockActiveConversations}
                archivedConversations={[]}
                currentUserId="test-user-id"
            />
        )

        const links = screen.getAllByRole('link')
        expect(links[0]).toHaveAttribute('href', '/dashboard?conversationId=conv-1')
        expect(links[1]).toHaveAttribute('href', '/dashboard?conversationId=conv-2')
    })

    it('subscribes to real-time updates on mount', () => {
        render(
            <ConversationList
                activeConversations={mockActiveConversations}
                archivedConversations={[]}
                currentUserId="test-user-id"
            />
        )

        expect(mockSubscribe).toHaveBeenCalled()
    })

    it('renders archived chats section when archived conversations exist', () => {
        render(
            <ConversationList
                activeConversations={mockActiveConversations}
                archivedConversations={mockArchivedConversations}
                currentUserId="test-user-id"
            />
        )

        expect(screen.getByText('Conversations')).toBeInTheDocument()
        expect(screen.getByText('Ones that closed')).toBeInTheDocument()
        expect(screen.getByText('Charlie')).toBeInTheDocument()
    })

    it('does not render archived section when no archived conversations', () => {
        render(
            <ConversationList
                activeConversations={mockActiveConversations}
                archivedConversations={[]}
                currentUserId="test-user-id"
            />
        )

        expect(screen.getByText('Conversations')).toBeInTheDocument()
        expect(screen.queryByText('Ones that closed')).not.toBeInTheDocument()
    })
})
