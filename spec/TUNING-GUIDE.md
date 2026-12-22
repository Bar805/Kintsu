# Tuning how Kintsu speaks in a chat

After each message, if enough messages have passed or someone wrote "Kintsu", the AI is asked one question
(`prompts/cognitive-workflow/host.md`): what is happening, what would you say, and how much would it add (1 to 5)?
The code then decides. All dials are in `lib/cognitive-config.ts`.

| Dial | What it does |
|---|---|
| `MIN_MESSAGES_BETWEEN` | How long it waits after speaking |
| `SPEAK_FROM` | How good a line must be in each kind of moment. A moment that isn't listed means silence |
| `SETTLE_MS` | How long it waits for a second message before thinking |

Set `COGNITIVE_MODE=CHATTY` or `QUIET` to try another temperament.

- Speaks too much: raise the numbers in `SPEAK_FROM`.
- Too quiet: lower `stuck` and `small_talk`.
- Says odd things: change `host.md`, mostly its examples.

Run `npm run sim` before and after any change and read the conversations. In the app, every line it considered is in the `trio_thoughts` table, with the reason.
