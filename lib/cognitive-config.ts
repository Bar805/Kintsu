/** What is happening in a chat, as Kintsu sees it. */
export const MOMENTS = ['asked', 'serious', 'planning', 'planned', 'leaving', 'leaving_cold', 'awkward', 'stuck', 'lopsided', 'small_talk', 'flowing'] as const
export type Moment = (typeof MOMENTS)[number]

interface When {
  /** The score a line needs, after the weighting below. Higher means quieter. */
  from: number
  /** The moment passes quickly, so having just spoken counts only half as much. */
  now?: boolean
}
type Temper = Partial<Record<Moment, When>>

/** When Kintsu speaks. A question to Kintsu is always answered. A moment that isn't listed means silence. */
const SPEAKS: Temper = {
  planned: { from: 2.5, now: true },
  leaving_cold: { from: 2, now: true },
  awkward: { from: 2.5, now: true },
  stuck: { from: 2.5 },
  lopsided: { from: 2.7 },
  small_talk: { from: 2.7 },
  flowing: { from: 3 },
  planning: { from: 4.5 }, // only when they can't settle it themselves
}
const shift = (temper: Temper, by: number): Temper =>
  Object.fromEntries(Object.entries(temper).map(([moment, w]) => [moment, { ...w, from: w.from + by }]))

export const COGNITIVE_CONFIG = {
  /** Wait this long after a message, and drop the turn if another one arrives. */
  SETTLE_MS: 2500,
  /** How many messages it reads back. */
  CONTEXT_MESSAGES: 20,
  SPEAKS,

  // ── Weighting. A line's worth (1 to 5) is multiplied by these. Nothing here forbids speaking: a great line gets through. ──
  /** By how many messages people have sent since it last spoke: after 1, 2, 3, 4. From then on nothing is taken off. */
  JUST_SPOKE: [0.6, 0.7, 0.8, 0.9],
  /** Been quiet for more than this many messages: worth a bit more. */
  LONG_SILENCE: { after: 10, times: 1.1 },
  /** It has written more than this share of the last 12 messages: hold back. */
  TALKS_A_LOT: { share: 0.25, times: 0.85 },
  /** It already spoke in this same kind of moment today. */
  SAME_AGAIN: 0.45,
  /** After a pause this long, having spoken before the pause no longer counts. */
  FRESH_START_HOURS: 4,

  // ── Coming back after a silence ──
  /** Nobody has written for this long: see if there is something to come back to. */
  CHECK_IN_AFTER_HOURS: 20,
  /** If there wasn't, look again after this long. */
  CHECK_IN_AGAIN_HOURS: 12,
  /** After this long, let it be. */
  CHECK_IN_UNTIL_DAYS: 14,
}

export const EXPERIMENTAL_CONFIGS = {
  CHATTY: { ...COGNITIVE_CONFIG, SPEAKS: shift(SPEAKS, -0.5) },
  QUIET: { ...COGNITIVE_CONFIG, SPEAKS: shift(SPEAKS, 0.7) },
}

export function getCognitiveConfig() {
  const mode = process.env.COGNITIVE_MODE as keyof typeof EXPERIMENTAL_CONFIGS
  return EXPERIMENTAL_CONFIGS[mode] ?? COGNITIVE_CONFIG
}
