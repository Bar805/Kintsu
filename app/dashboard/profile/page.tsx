import { redirect } from 'next/navigation'
import { createClient } from '@/utils/supabase/server'
import { getProfile } from '@/app/actions/profile'
import { isProfileComplete } from '@/lib/profile-options'
import You from './You'

export default async function ProfilePage() {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (!user) redirect('/')

    const profile = await getProfile(user.id)
    if (!profile) {
        return (
            <main className="flex h-full flex-col justify-center gap-3 px-7">
                <h1 className="text-[34px] leading-tight font-medium">We couldn’t load your profile</h1>
                <p className="text-xl leading-snug">Please refresh the page. If it keeps happening, sign out and in again.</p>
            </main>
        )
    }
    return <You profile={profile} setup={!isProfileComplete(profile)} />
}
