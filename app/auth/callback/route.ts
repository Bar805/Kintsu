import { NextRequest, NextResponse } from 'next/server'
import type { EmailOtpType } from '@supabase/supabase-js'
import { createClient } from '@/utils/supabase/server'

/** Where the link in the sign-up email lands. */
export async function GET(req: NextRequest) {
    const { searchParams, origin } = new URL(req.url)
    const code = searchParams.get('code')
    const tokenHash = searchParams.get('token_hash')
    const type = searchParams.get('type') as EmailOtpType | null

    const supabase = await createClient()
    let ok = false
    if (code) {
        ok = !(await supabase.auth.exchangeCodeForSession(code)).error
    } else if (tokenHash && type) {
        ok = !(await supabase.auth.verifyOtp({ token_hash: tokenHash, type })).error
    }

    // A code that can't be used means the email was confirmed on another device: they just need to sign in.
    // No code at all means the link expired.
    return NextResponse.redirect(`${origin}${ok ? '/dashboard' : code ? '/?link=confirmed' : '/?link=expired'}`)
}
