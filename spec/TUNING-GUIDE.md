# Tuning Kintsu

- **Who it is:** `lib/kintsu-character.ts`. Used everywhere it speaks: chats, introductions, the matchmaking chat, sign-up.
- **What it does in a chat:** `prompts/cognitive-workflow/host.md`. It reads the room, grades the conversation as a whole, names the moment, writes three lines and picks one. The examples there shape its voice more than the rules do.
- **When it may speak:** `SPEAKS` in `lib/cognitive-config.ts`. Each moment has the least a line must be worth, how many messages must pass first, and whether it can happen only once. A moment that isn't listed means silence (planning, serious, a warm goodbye).
- **Who writes:** Haiku. With `HOST_WRITER=better`, Haiku still reads every message, and Sonnet writes when there is something to say.
- **Temperament:** `COGNITIVE_MODE=CHATTY` or `QUIET`.

## Checking a change

1. `SIM_MOMENTS=1 npm run sim`: the 14 moments Bar commented on, in `sim/moments.ts`, each with what a good Kintsu would do. Quick and cheap. When he dislikes a line, add that moment.
2. `npm run sim`: whole conversations.

Read the lines out loud. Would they smile, or want to answer? Is it easy to answer? Does it come from this conversation?
