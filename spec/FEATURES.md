# What Kintsu does

Bar's list of what must not disappear. Build on these. Before removing or changing one, tell him plainly what changes and why, then update this file.

## Being introduced
- Ask for a date, a friend or a work contact, then a short interview (`AskKintsu`, `chatWithMatchmaker`)
- **Who can meet whom** (`couldMeet` in `lib/profile-options.ts`, checked by code, never by the AI). For a date, pick any of women, men and non-binary. Both people must have picked each other. All three means everyone, and only then is someone who would rather not say their gender included; they are told so where they turn dates on. Friends and work ignore gender
- Kintsu picks one person or says nobody fits (`lib/find-match.ts`). Never someone you already talk to, or who already passed
- The other person has 24 hours to answer. If they pass, the asker isn't told and the search goes on
- A search that gets stuck ends after five minutes and can be tried again. A request can be withdrawn
- Kintsu writes the first message in the chat, naming both people (`introMessage`)

## In a chat
- **The 24-hour clock:** both people must write within 24 hours or the chat closes. It stops for good once both have (`accept-match.ts`, `sendMessage`, `archiveExpiredConversations`). Closed chats stay readable. The person who still has to write sees "by tomorrow at 1:43 PM", which becomes "today" at midnight and a countdown for the last five hours. The one who is waiting only sees the time (`lib/deadline.ts`)
- **"Would you meet them in person?" / "I would":** was the "Interested?" button. Secret until both say yes, and can be undone until then. Then Kintsu suggests two real places with map links (`chat-suggestions.ts`)
- **When every message was sent is always saved** (`messages.created_at`), and Kintsu reads it: pauses, the time now, and how long each person usually takes. It is not shown to people, on purpose
- Ideas for a first message, and ideas for a reply on request. A tap puts one in the box to edit, with the cursor at the end, and the line above says so. It is never sent by itself (`app/api/suggestions`)
- Kintsu as the third friend: when it speaks and how recent lines count against it (`TUNING-GUIDE.md`)
- Kintsu comes back after a silence (`check-in.md`)
- **The Conversations list on Home:** chats that close unless you write come first, soonest first, with the time left. Then the ones where it's your turn, with an orange dot. Then the rest, and "Ones that closed" at the bottom (`lib/chat-order.ts`). Bar chose this over a separate Chats tab, so nobody misses a message
- Tap the name to see who you're talking to

## You
- **The sign-up chat** (`story.md`, `introduction.md`): three questions, or four if needed. The introduction needs real details from different parts of someone's life, and what it's like to spend time with them. Each question goes to what is missing and assumes nothing they haven't said. The introduction never hands their own sentences back. Painful things are never passed on
- The dials are neutral: the ring is always full, in two colors, and the dial sets the split. All five fit on one screen
- Your name builds itself in tiles as you type, up to 17 letters, with the age always last (`NamePlate`)
- A person's pattern gets its colors from their first name and its shapes from their dials, so people without a photo can be told apart in a list
- Name, age (18+), gender, photo, what you're open to, five dials with a live pattern, up to five badges or your own, and an introduction Kintsu writes from a few questions

## Changed from the first version (April 2026)
- The countdown that ticked by the second is now a sentence that keeps up with the time, and a calmer countdown for the last five hours
- The "Interested?" button used to be there from the first moment. Now it appears once both have written
- The time under each message is no longer shown (still saved, see above)
- The reason for a match was three bullets. Now it is one or two sentences
- Settings is gone: sign out moved to You, and the other rows and the bell did nothing
- The "Online" label is gone: it was always on, whether they were online or not
- Last name is no longer asked. Three writing prompts became a two-question chat with Kintsu
- Kintsu's older thinking (interest ranking, message memory, two thinking systems) became one step that reads the profiles and the chat
