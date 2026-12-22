# Tuning Kintsu

- **Who it is:** `lib/kintsu-character.ts`. Used everywhere it speaks: chats, introductions, the matchmaking chat, sign-up.
- **What it does in a chat:** `prompts/cognitive-workflow/host.md`. It reads the room, grades the conversation as a whole, names the moment, writes three lines and picks one. The examples there shape its voice more than the rules do.
- **When it may speak:** `lib/cognitive-config.ts`. Each moment in `SPEAKS` has the score a line must reach. The line's worth (1 to 5) is first multiplied by the weights below it: less right after Kintsu spoke, less if it talks a lot or already did the same today, a little more after a long silence. There is no hard waiting time, and there shouldn't be one: a great line, or a passing moment, gets through. A question to Kintsu is always answered. A moment that isn't listed means silence (serious, a warm goodbye).
- **When it comes back after a silence:** `prompts/cognitive-workflow/check-in.md`, and `CHECK_IN_*` in the same config. A friend asking "so, did you two go?" the day after. At most once per silence, never after a clear no or something painful. It runs when either person opens the app (`app/dashboard/page.tsx`). Nothing runs on a clock yet: once hosted, add a daily job that calls `runCheckIn` for active chats.
- **Who writes:** Haiku reads every message. When there is something to say, Sonnet writes the line. `HOST_WRITER=cheap` leaves it all to Haiku.
- **The sense check:** `prompts/cognitive-workflow/check.md`. A fresh reader takes the line apart and has to say what each piece means and why it fits. It looks for sense, never for particular words. A rejected line gets one more try, then silence.
- **Temperament:** `COGNITIVE_MODE=CHATTY` or `QUIET`.

## Checking a change

1. `SIM_MOMENTS=1 npm run sim`: single moments from `sim/moments.ts`, each with what a good Kintsu would do. Quick and cheap. Never use lines from these as examples in the prompts. `SIM_SILENCES=1` does the same for chats that went quiet (`sim/silences.ts`).
2. `SIM_VERDICTS=1 npm run sim`: does the sense check agree with Bar's verdicts, and does it catch nonsense it has never seen? Add his new verdicts to `sim/verdicts.ts`.
3. `npm run sim`: whole conversations.

Read the lines out loud. Would they smile, or want to answer? Is it easy to answer? Does it come from this conversation?
