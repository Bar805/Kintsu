import { redirect } from 'next/navigation'
import { createClient } from '@/utils/supabase/server'
import { after } from 'next/server'
import { runCheckIn } from '@/lib/host-workflow'
import { archiveExpiredConversations, getConversations, getMessages } from '@/app/actions/chat'
import { getActiveMatchRequest, getPendingMatchForUser } from '@/app/actions/matchmaker'
import { getProfile } from '@/app/actions/profile'
import { practiceAllowed, practiceIds } from '@/lib/practice'
import { isProfileComplete } from '@/lib/profile-options'
import AskKintsu from '@/components/AskKintsu'
import ChatWindow from '@/components/ChatWindow'
import ConversationList from '@/components/ConversationList'
import Introduction from '@/components/Introduction'
import PracticePanel from '@/components/PracticePanel'
import Tabs from '@/components/Tabs'
import { Logo } from '@/components/art'

type Props = { searchParams: Promise<{ conversationId?: string }> }

export default async function DashboardPage({ searchParams }: Props) {
    const { conversationId } = await searchParams

    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) redirect('/')

    const profile = await getProfile(user.id)
    if (!isProfileComplete(profile)) redirect('/dashboard/profile')

    await archiveExpiredConversations()
    const conversations = await getConversations()

    // Opening the app is also when Kintsu looks for quiet chats worth coming back to. Nobody waits for it.
    // Once the app is online, a daily job should do this too, for people who haven't opened it.
    after(() => Promise.all(conversations.filter(c => c.is_active).map(c => runCheckIn(c.id))))

    const open = conversations.find(c => c.id === conversationId)
    if (open) return <ChatWindow key={open.id} conversation={open} initialMessages={await getMessages(open.id)} currentUserId={user.id} />

    const [request, introduction, practice] = await Promise.all([getActiveMatchRequest(), getPendingMatchForUser(), practiceIds()])
    return (
        <main className="flex h-full flex-col">
            <div className="quiet-scroll min-h-0 flex-1 overflow-y-auto px-6 pb-8">
                <div className="pt-[max(18px,env(safe-area-inset-top))] pb-6"><Logo /></div>
                <Introduction initial={introduction} myDials={profile?.sliders} />
                <AskKintsu initial={request} lookingFor={profile?.looking_for} gender={profile?.gender} compact={conversations.length > 0 || Boolean(introduction)} />
                <ConversationList
                    activeConversations={conversations.filter(c => c.is_active)}
                    archivedConversations={conversations.filter(c => !c.is_active)}
                    currentUserId={user.id}
                />
                {practiceAllowed() && <PracticePanel ready={practice.length > 0} />}
            </div>
            <Tabs current="home" />
        </main>
    )
}
