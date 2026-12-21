# Tuning the host

All dials are in `lib/cognitive-config.ts`. Set `COGNITIVE_MODE` in `.env.local` to `CHATTY`, `SELECTIVE`, `FAST` or `QUALITY` to try a preset.

| It feels like | Change |
|---|---|
| The host talks too much | Raise `SELECTION_THRESHOLD` (4 to 4.5) or `MIN_MESSAGES_BETWEEN` |
| The host never talks | Lower `SELECTION_THRESHOLD` to 3.5 |
| It interrupts fast exchanges | Raise `SETTLE_MS` |
| It brings up old topics | Lower `INTEREST_DECAY` |
| The tone is off | Edit `lib/trio-config.ts` and `prompts/cognitive-workflow/articulation.md` |
| It picks the wrong moments | Edit `prompts/cognitive-workflow/thought-evaluation.md` |

Every idea the host had, said or not, is saved in the `trio_thoughts` table with its score and the reason. Read those before changing a number.
