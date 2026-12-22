# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Architecture

**Kintsu** is a social matchmaking app where an AI persona ("Trio") facilitates 1:1 conversations between matched users. Built with Next.js App Router, Supabase, and Claude.

### Stack

- **Next.js 14+** with App Router, TypeScript (strict), Tailwind CSS v4
- **Supabase** for auth, PostgreSQL database, real-time subscriptions
- **Claude API** (`claude-haiku-5-5`) for all AI features, called from `lib/ai.ts`. Google is only used for Places
- **Framer Motion** for animations, **Sonner** for toasts

### Supabase Patterns

- **Admin client** (service role key) is used only for Trio system messages — bypasses RLS
- **Regular client** (anon key) for all user-facing operations with RLS enforced
- `NEXT_PUBLIC_TRIO_USER_ID` is a special system user ID for Trio's messages
- Real-time channels subscribe to `messages`, `match_requests`, `conversations` table changes

### AI Integration

- The AI is retried twice when it is busy (429 or 5xx), never for a bad key or missing credit
- Every JSON answer is held to a schema (`askAIJson`)
- Console logging prefixed with `[ai]`, `[suggestions]`, `[matchmaker]`, `[cognitive]`

### Environment Variables (.env.local)

- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-side only)
- `ANTHROPIC_API_KEY` (Claude)
- `GOOGLE_API_KEY` (Google Places, optional)
- `NEXT_PUBLIC_TRIO_USER_ID` (Trio system user)

### Theme Colors

In `app/globals.css`. The first version's cream, sand, rust and charcoal are gone

### Spec Programming

The spec directory contains documentation for the project's workflow, data models and other logic description. A human should be able to read this directory to understand the implementation logic without reading code. The documentation files should be as concise as possible (less than 300 lines) and broken down if needed. Every time a new feature is added, th spec documentations should also have corresponding update.

## Design language (read before adding a screen)

- Bauhaus shapes in 1970s colors. Tokens are in `app/globals.css`, drawings in `components/art.tsx`, shared pieces in `components/ui.tsx`. Use those before making new ones.
- One question per screen, one main button at the bottom, nothing decorative that looks tappable.
- Text is 16px or larger. No all-caps labels, no pill-shaped tags, no emoji in the interface.
- Kintsu speaks as "I", in plain sentences. Buttons say what the person means ("I would", "Not this time"), not what the system does.
- Everything about dials, badges and what people are open to lives in `lib/profile-options.ts`.
- Dating rules are enforced by `couldMeet` in code, never left to the AI.

## How the AI host works (read before touching it)

- `lib/ai.ts` is the only place that calls the AI. Use `askAIJson` with a schema.
- `lib/host-voice.ts` (`cleanHostMessage`) is the only door between the AI and a chat. Every AI line shown to people must pass through it. If it returns null, the host stays quiet.
- `lib/host-workflow.ts` decides whether the host speaks. It runs in `after()`, so sending a message never waits for it. Free checks run before any AI call.
- `lib/find-match.ts` picks matches. `lib/profile-context.ts` is how every feature describes a person to the AI. New profile fields go there once.
- Prompt files may only contain `{{UPPERCASE}}` placeholders that the code fills in. A test enforces this.
- `lib/practice.ts` holds practice people for testing alone. They run only in development and only on accounts marked `(practice)`. Never answer for a real account.
- Kintsu is a character, not a feature: a third friend at the table, defined in `lib/kintsu-character.ts`. Never a question card, never a narrator. See `spec/TUNING-GUIDE.md` before touching how it talks.
- `npm run sim` has bots talk while the real host listens (real AI, no database) and writes a report to `test conversations/`. Run it before and after changing the host's prompts or dials.
- Pass `fast: true` only for replies someone is waiting on: it skips thinking. Every caller must handle failure. In the matchmaking interview, say honestly that the AI isn't responding. Never fill in with a stock question: matching depends on real answers. 
- `message_memory` is no longer written or read. The table can stay.

## Before you change or remove something
- `__tests__/promises.test.ts` holds the rules people rely on: the 24 hours, the secret "I would", who may answer, no second introduction to someone who passed. Run `npm run test:run` before every commit. If one fails, fix the app, not the test. Changing a promise is Bar's decision.
- Add a test for every new rule, and break the code once to see the test fail.
- Files in `spec/` with a "From the first version" note describe April 2026. Don't rebuild from them.
- `spec/FEATURES.md` lists what the app does. Read it first, build on what exists, and never drop a feature silently: tell Bar in plain words what changes, and update the list.
- `node preview/build.mjs <folder>` builds one page with the real screens and logic, a made-up database and the viewer's own Claude account as the AI. Bar clicks through it and comments. His comments there are answered on the page itself, sometimes with an edit: before publishing a new build, read the comments and the live page, and bring any edit into the app first. A new screen or state gets a scene in `preview/scenes.ts`.
