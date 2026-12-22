# Tuning Kintsu

- **Who it is:** `lib/kintsu-character.ts`. Used everywhere it speaks: chats, introductions, the matchmaking chat, sign-up.
- **What it does in a chat:** `prompts/cognitive-workflow/host.md`. It reads the room, grades the conversation as a whole, names the moment, writes three lines and picks one. The examples there shape its voice more than the rules do.
- **When it may speak:** `SPEAKS` in `lib/cognitive-config.ts`. Each moment has the least a line must be worth, how many messages must pass first, and whether it can happen only once. A moment that isn't listed means silence (planning, serious, a warm goodbye).
- **Who writes:** Haiku reads every message. When there is something to say, Sonnet writes the line. `HOST_WRITER=cheap` leaves it all to Haiku.
- **The sense check:** `prompts/cognitive-workflow/check.md`. A fresh reader takes the line apart and has to say what each piece means and why it fits. It looks for sense, never for particular words. A rejected line gets one more try, then silence.
- **Temperament:** `COGNITIVE_MODE=CHATTY` or `QUIET`.

## Checking a change

1. `SIM_MOMENTS=1 npm run sim`: single moments from `sim/moments.ts`, each with what a good Kintsu would do. Quick and cheap. Never use lines from these as examples in the prompts.
2. `SIM_VERDICTS=1 npm run sim`: does the sense check agree with Bar's verdicts, and does it catch nonsense it has never seen? Add his new verdicts to `sim/verdicts.ts`.
3. `npm run sim`: whole conversations.

Read the lines out loud. Would they smile, or want to answer? Is it easy to answer? Does it come from this conversation?
