import { createClient } from '@/utils/supabase/server'
import { redirect } from 'next/navigation'
import Welcome from '@/components/Welcome'

export default async function Home() {
    const supabase = await createClient()
    const { data: { user } } = await supabase.auth.getUser()
    if (user) redirect('/dashboard')
    return <Welcome />
}
