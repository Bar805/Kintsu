# CLAUDE.md

This file provides guidance to Claude Code (claude.ai/code) when working with code in this repository.

## Architecture

**Kintsu** is a social matchmaking app where an AI persona ("Trio") facilitates 1:1 conversations between matched users. Built with Next.js App Router, Supabase, and Google Gemini.

### Stack

- **Next.js 14+** with App Router, TypeScript (strict), Tailwind CSS v4
- **Supabase** for auth, PostgreSQL database, real-time subscriptions
- **Google Gemini API** (`@google/generative-ai`) for all AI features
- **Framer Motion** for animations, **Sonner** for toasts

### Supabase Patterns

- **Admin client** (service role key) is used only for Trio system messages — bypasses RLS
- **Regular client** (anon key) for all user-facing operations with RLS enforced
- `NEXT_PUBLIC_TRIO_USER_ID` is a special system user ID for Trio's messages
- Real-time channels subscribe to `messages`, `match_requests`, `conversations` table changes

### AI Integration

- All Gemini calls use retry logic with exponential backoff (2s, 4s, 8s) for 429 rate limits
- Models: `gemini-2.5-flash` (chat, suggestions) and `gemini-2.5-pro` (evaluation)
- JSON response format enforced via `responseMimeType: "application/json"`
- Console logging prefixed with `[ai]`, `[suggestions]`, `[matchmaker]`, `[cognitive]`

### Environment Variables (.env.local)

- `NEXT_PUBLIC_SUPABASE_URL`, `NEXT_PUBLIC_SUPABASE_ANON_KEY`
- `SUPABASE_SERVICE_ROLE_KEY` (server-side only)
- `GOOGLE_API_KEY` (Gemini)
- `NEXT_PUBLIC_TRIO_USER_ID` (Trio system user)

### Theme Colors

cream (#F9F8F4), sand (#E8E6DF), rust (#D95D39), teal (#2B6B6E), mustard (#F0C419), charcoal (#2D2D2D)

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

- `lib/gemini.ts` is the only place that calls Gemini. Use `callGeminiJson` with a schema.
- `lib/host-voice.ts` (`cleanHostMessage`) is the only door between the AI and a chat. Every AI line shown to people must pass through it. If it returns null, the host stays quiet.
- `lib/host-workflow.ts` decides whether the host speaks. It runs in `after()`, so sending a message never waits for it. Free checks run before any AI call.
- `lib/find-match.ts` picks matches. `lib/profile-context.ts` is how every feature describes a person to the AI. New profile fields go there once.
- Prompt files may only contain `{{UPPERCASE}}` placeholders that the code fills in. A test enforces this.
- `lib/practice.ts` holds practice people for testing alone. They run only in development and only on accounts marked `(practice)`. Never answer for a real account.
- `npm run sim` has bots talk while the real host listens (real AI, no database) and writes a report to `test conversations/`. Run it before and after changing the host's prompts or dials.
- Pass `fast: true` to Gemini only for replies someone is waiting on: it races several models and gives up after 10 seconds, so every caller must handle failure. In the matchmaking interview, say honestly that the AI isn't responding. Never fill in with a stock question: matching depends on real answers. Matching and the host's judgement use the stronger model.
- `message_memory` is no longer written or read. The table can stay.
