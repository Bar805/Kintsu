/** Dials for how the host behaves in a chat. See spec/TUNING-GUIDE.md. */
export const COGNITIVE_CONFIG = {
  /** People's messages that must pass after the host speaks before it may speak again. */
  MIN_MESSAGES_BETWEEN: 4,
  /** Wait this long after a message, and drop the turn if another one arrives. */
  SETTLE_MS: 2500,

  /** How much of an interest's old relevance is kept on each new message (0 to 1). */
  INTEREST_DECAY: 0.7,
  INITIAL_INTEREST_SALIENCY: 0.5,

  SYSTEM1_CONTEXT_MESSAGES: 3,
  SYSTEM1_TEMPERATURE: 0.8,
  SYSTEM2_COUNT: 2,
  SYSTEM2_CONTEXT_MESSAGES: 8,
  SYSTEM2_TOP_INTERESTS: 5,
  SYSTEM2_TOP_THOUGHTS: 3,
  SYSTEM2_TEMPERATURE: 0.5,

  EVALUATION_TEMPERATURE: 0.1,
  /** Lowest score (1 to 5) an idea needs before the host says it. Higher means quieter. */
  SELECTION_THRESHOLD: 4,
  ARTICULATION_TEMPERATURE: 0.7,
}

export const EXPERIMENTAL_CONFIGS = {
  CHATTY: { ...COGNITIVE_CONFIG, SELECTION_THRESHOLD: 3.5, MIN_MESSAGES_BETWEEN: 3 },
  SELECTIVE: { ...COGNITIVE_CONFIG, SELECTION_THRESHOLD: 4.5, MIN_MESSAGES_BETWEEN: 6 },
  FAST: { ...COGNITIVE_CONFIG, SYSTEM2_COUNT: 1, SYSTEM2_CONTEXT_MESSAGES: 5, SYSTEM2_TOP_INTERESTS: 3 },
  QUALITY: { ...COGNITIVE_CONFIG, SYSTEM2_COUNT: 3, SYSTEM2_CONTEXT_MESSAGES: 12, SYSTEM2_TOP_INTERESTS: 8 },
}

export function getCognitiveConfig() {
  const mode = process.env.COGNITIVE_MODE as keyof typeof EXPERIMENTAL_CONFIGS
  return EXPERIMENTAL_CONFIGS[mode] ?? COGNITIVE_CONFIG
}
