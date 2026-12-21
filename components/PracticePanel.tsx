'use client'

import { useState } from 'react'
import { useRouter } from 'next/navigation'
import { toast } from 'sonner'
import { addPracticePeople, practiceAskMe, removePracticePeople } from '@/app/actions/practice'
import { TextButton } from './ui'

/** Only appears while testing on your own computer. */
export default function PracticePanel({ ready }: { ready: boolean }) {
    const router = useRouter()
    const [busy, setBusy] = useState('')
    const [sure, setSure] = useState(false)

    const run = async (label: string, action: () => Promise<{ success: boolean; error?: string }>, done: string) => {
        setBusy(label)
        const result = await action().catch(() => ({ success: false, error: 'That didn’t work. Please try again.' }))
        toast(result.success ? done : result.error)
        setBusy('')
        setSure(false)
        router.refresh()
    }
    const link = 'underline decoration-2 underline-offset-4'

    return (
        <aside className="mt-12 rounded-lg border-2 border-dashed border-ink/35 px-5 py-4">
            <h2 className="font-semibold">Only you see this, while testing</h2>
            {busy ? <p role="status" className="mt-1 flex min-h-11 items-center">{busy}</p> : ready ? (
                <>
                    <p className="mt-1 leading-snug">You’ll be introduced to practice people. They say yes, write back, and would meet you too.</p>
                    <div className="-ml-3 flex flex-col items-start">
                        <TextButton className={link} onClick={() => run('Asking someone', practiceAskMe, 'Someone will ask to meet you in a few seconds.')}>Have someone ask to meet me</TextButton>
                        {sure
                            ? <TextButton className={link} onClick={() => run('Removing them', removePracticePeople, 'They’re gone.')}>Yes, remove them and our chats</TextButton>
                            : <TextButton className={link} onClick={() => setSure(true)}>Remove practice people</TextButton>}
                    </div>
                </>
            ) : (
                <>
                    <p className="mt-1 leading-snug">Testing alone? Add six made-up people who answer by themselves, so you can go all the way through.</p>
                    <TextButton className={`-ml-3 ${link}`} onClick={() => run('Adding them', addPracticePeople, 'Six practice people added.')}>Add practice people</TextButton>
                </>
            )}
        </aside>
    )
}
