'use client'

import { useEffect, useRef, useState } from 'react'
import { continueStory } from '@/app/actions/profile'
import { STORY_QUESTIONS } from '@/lib/profile-options'
import { Bubble, Composer, HostLine, HostThinking, Screen, TextButton } from './ui'

/** Three or four questions, then an introduction. */
export default function StoryChat({ header, onSkip, onDone }: { header: React.ReactNode; onSkip?: () => void; onDone: (answers: string[], summary: string) => void }) {
    const [questions, setQuestions] = useState<string[]>([STORY_QUESTIONS[0]])
    const [answers, setAnswers] = useState<string[]>([])
    const [draft, setDraft] = useState('')
    const end = useRef<HTMLDivElement>(null)
    const thinking = answers.length === questions.length

    useEffect(() => { end.current?.scrollIntoView({ behavior: 'smooth', block: 'end' }) }, [questions, answers])

    const send = async () => {
        const text = draft.trim()
        if (!text || thinking) return
        const said = [...answers, text]
        setAnswers(said)
        setDraft('')
        try {
            const next = await continueStory(said, questions)
            if (next.question) setQuestions(q => [...q, next.question!])
            else onDone(said, next.summary || '')
        } catch {
            // Hand the words back so nothing typed is lost
            setAnswers(answers)
            setDraft(text)
        }
    }

    return (
        <Screen
            chat
            header={header}
            bodyClass="flex flex-col"
            footer={
                <>
                    <Composer value={draft} onChange={setDraft} onSend={send} busy={thinking} placeholder="Your answer" />
                    {onSkip && !answers.length && <TextButton onClick={onSkip} className="mt-1 w-full">Skip for now</TextButton>}
                </>
            }
        >
            <div className="mt-auto flex flex-col gap-4 px-5 pt-6 pb-3">
                {questions.map((q, i) => (
                    <div key={i} className="contents">
                        <HostLine>{q}</HostLine>
                        {answers[i] && <Bubble mine>{answers[i]}</Bubble>}
                    </div>
                ))}
                {thinking && <HostThinking />}
                <div ref={end} />
            </div>
        </Screen>
    )
}
