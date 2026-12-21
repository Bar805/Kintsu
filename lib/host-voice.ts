import { parseJsonReply } from './gemini'

const MAX_LENGTH = 400

/** Signs that backstage text (reasoning, scores, templates, code) got into a message. */
const BACKSTAGE = [
    /[{}\[\]`]/,
    /\b(?:MSG|INT|THOUGHT)\s*#\s*\d+/i,
    /\b(?:salienc|stimul(?:us|i)\b|interject|system [12]\b|motivation score)/i,
    /\b(?:score|category|reasoning|threshold|should_?speak|internal thought)\s*[:=]/i,
    /\b(?:trio|kintsu|the host|the ai|i)\s+(?:should|will|would|can|must|'ll)?\s*(?:not speak|stay silent|stay quiet|remain silent|keep quiet|speak now)\b/i,
    /\bUser [AB12]\b/,
    /\bas an ai\b/i,
]

/**
 * The only door between the AI and a chat. Returns a message that is safe to show,
 * or null if it isn't. When this returns null, the host says nothing.
 */
export function cleanHostMessage(raw: unknown, maxLength = MAX_LENGTH): string | null {
    if (typeof raw !== 'string') return null
    let text = raw.trim()

    if (/^(?:```|\{)/.test(text)) {
        try {
            const inner = parseJsonReply<{ message?: unknown; reply?: unknown }>(text)
            const message = inner.message ?? inner.reply
            if (typeof message !== 'string') return null
            text = message.trim()
        } catch {
            return null
        }
    }

    text = text
        .replace(/^(?:trio|kintsu)(?: host)?\s*:\s*/i, '')
        .replace(/^["“]([\s\S]*)["”]$/, '$1')
        .replace(/\*\*/g, '')
        .trim()

    if (!text || text.length > maxLength) return null
    if (BACKSTAGE.some(pattern => pattern.test(text))) return null
    return text
}
