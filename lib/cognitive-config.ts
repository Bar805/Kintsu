/** What is happening in a chat, as Kintsu sees it. */
export const MOMENTS = ['asked', 'serious', 'planning', 'planned', 'leaving', 'leaving_cold', 'awkward', 'stuck', 'lopsided', 'small_talk', 'flowing'] as const
export type Moment = (typeof MOMENTS)[number]

interface When {
  /** How good its line must be, 1 to 5. Higher means quieter. */
  worth: number
  /** How many messages must pass after it last spoke. Grows by one each time it speaks, except for `once` moments. */
  after: number
  /** At most one time per conversation. */
  once?: boolean
}
type Temper = Partial<Record<Moment, When>>

/** When Kintsu speaks. A moment that isn't listed means it never speaks then. See spec/TUNING-GUIDE.md. */
const SPEAKS: Temper = {
  asked: { worth: 1, after: 0 },
  planned: { worth: 3, after: 2, once: true },
  leaving_cold: { worth: 2, after: 1, once: true },
  awkward: { worth: 3, after: 2 },
  stuck: { worth: 3, after: 3 },
  lopsided: { worth: 3, after: 4 },
  small_talk: { worth: 3, after: 4 },
  flowing: { worth: 3, after: 5 },
}
const shift = (temper: Temper, worth: number, after: number): Temper => Object.fromEntries(
  Object.entries(temper).map(([moment, w]) => [moment, moment === 'asked' ? w : { ...w, worth: Math.min(5, Math.max(1, w.worth + worth)), after: Math.max(1, w.after + after) }]))

export const COGNITIVE_CONFIG = {
  /** Wait this long after a message, and drop the turn if another one arrives. */
  SETTLE_MS: 2500,
  /** How many messages it reads back. */
  CONTEXT_MESSAGES: 20,
  SPEAKS,
}

export const EXPERIMENTAL_CONFIGS = {
  CHATTY: { ...COGNITIVE_CONFIG, SPEAKS: shift(SPEAKS, -1, -1) },
  QUIET: { ...COGNITIVE_CONFIG, SPEAKS: shift(SPEAKS, 1, 2) },
}

export function getCognitiveConfig() {
  const mode = process.env.COGNITIVE_MODE as keyof typeof EXPERIMENTAL_CONFIGS
  return EXPERIMENTAL_CONFIGS[mode] ?? COGNITIVE_CONFIG
}
