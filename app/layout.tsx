import type { Metadata, Viewport } from 'next'
import '@fontsource-variable/jost'
import './globals.css'
import { Toaster } from 'sonner'

export const metadata: Metadata = {
    title: 'Kintsu',
    description: 'Meet someone worth knowing.',
}

export const viewport: Viewport = {
    width: 'device-width',
    initialScale: 1,
    viewportFit: 'cover',
    interactiveWidget: 'resizes-content',
    themeColor: '#EFE4D0',
}

export default function RootLayout({ children }: Readonly<{ children: React.ReactNode }>) {
    return (
        <html lang="en">
            <body>
                {/* A phone-width column. On a computer it sits in the middle instead of stretching. */}
                <div className="relative mx-auto h-dvh max-w-[480px] overflow-hidden bg-paper">{children}</div>
                <Toaster
                    position="top-center"
                    toastOptions={{ style: { background: '#38211A', color: '#EFE4D0', border: 0, borderRadius: 8, fontFamily: 'var(--font-sans)', fontSize: 16 } }}
                />
            </body>
        </html>
    )
}
