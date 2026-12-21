'use client'

import { useRef, useState } from 'react'
import { toast } from 'sonner'
import { createClient } from '@/utils/supabase/client'
import { updateAvatar } from '@/app/actions/profile'
import { TextButton } from './ui'

export default function PhotoButton({ userId, hasPhoto, onChange }: { userId: string; hasPhoto: boolean; onChange: (url: string) => void }) {
    const input = useRef<HTMLInputElement>(null)
    const [busy, setBusy] = useState(false)

    const save = async (url: string) => {
        const result = await updateAvatar(url)
        if (result.success) onChange(url)
        else toast(result.error)
    }

    const upload = async (file?: File) => {
        if (!file) return
        if (file.size > 5 * 1024 * 1024) { toast('That photo is over 5 MB. Try a smaller one.'); return }
        setBusy(true)
        const { storage } = createClient()
        const path = `${userId}/${Date.now()}.${file.name.split('.').pop()}`
        const { error } = await storage.from('avatars').upload(path, file)
        if (error) toast('That photo didn’t upload. Please try again.')
        else await save(storage.from('avatars').getPublicUrl(path).data.publicUrl)
        setBusy(false)
    }

    return (
        <>
            <input ref={input} type="file" accept="image/*" hidden onChange={e => { upload(e.target.files?.[0]); e.target.value = '' }} />
            <TextButton disabled={busy} onClick={() => input.current?.click()} className="underline decoration-2 underline-offset-4">
                {busy ? 'Uploading' : hasPhoto ? 'Change photo' : 'Add a photo'}
            </TextButton>
            {hasPhoto && !busy && <TextButton onClick={() => save('')}>Remove</TextButton>}
        </>
    )
}
