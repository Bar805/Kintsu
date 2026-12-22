/** What is happening in a chat, as the host sees it. */
export const MOMENTS = ['asked', 'serious', 'planning', 'closing', 'stuck', 'lopsided', 'small_talk', 'flowing'] as const
export type Moment = (typeof MOMENTS)[number]

/** Dials for how the host behaves in a chat. See spec/TUNING-GUIDE.md. */
export const COGNITIVE_CONFIG = {
  /** People's messages that must pass after the host speaks before it may speak again. Grows by 2 each time it has spoken. */
  MIN_MESSAGES_BETWEEN: 4,
  /** Wait this long after a message, and drop the turn if another one arrives. */
  SETTLE_MS: 2500,
  /** How many messages it reads back. */
  CONTEXT_MESSAGES: 14,
  /**
   * How good a line must be (1 to 5) before the host says it, in each kind of moment.
   * Higher means quieter. A moment that isn't listed means it never speaks then.
   */
  SPEAK_FROM: { asked: 1, stuck: 2, lopsided: 3, small_talk: 3, flowing: 5 } as Partial<Record<Moment, number>>,
}

export const EXPERIMENTAL_CONFIGS = {
  CHATTY: { ...COGNITIVE_CONFIG, MIN_MESSAGES_BETWEEN: 3, SPEAK_FROM: { asked: 1, stuck: 1, lopsided: 2, small_talk: 2, flowing: 4 } as Partial<Record<Moment, number>> },
  QUIET: { ...COGNITIVE_CONFIG, MIN_MESSAGES_BETWEEN: 6, SPEAK_FROM: { asked: 1, stuck: 3, lopsided: 4, small_talk: 4 } as Partial<Record<Moment, number>> },
}

export function getCognitiveConfig() {
  const mode = process.env.COGNITIVE_MODE as keyof typeof EXPERIMENTAL_CONFIGS
  return EXPERIMENTAL_CONFIGS[mode] ?? COGNITIVE_CONFIG
}
