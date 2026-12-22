# What Kintsu does

Bar's list of what must not disappear. Build on these. Before removing or changing one, tell him plainly what changes and why, then update this file.

## Being introduced
- Ask for a date, a friend or a work contact, then a short interview (`AskKintsu`, `chatWithMatchmaker`)
- Kintsu picks one person or says nobody fits (`lib/find-match.ts`). Never someone you already talk to, or who already passed
- The other person has 24 hours to answer. If they pass, the asker isn't told and the search goes on
- A search that gets stuck ends after five minutes and can be tried again. A request can be withdrawn
- Kintsu writes the first message in the chat, naming both people (`introMessage`)

## In a chat
- **The 24-hour clock:** both people must write within 24 hours or the chat closes. It stops for good once both have (`accept-match.ts`, `sendMessage`, `archiveExpiredConversations`). Closed chats stay readable
- **"Would you meet them in person?" / "I would":** was the "Interested?" button. Secret until both say yes, and can be undone until then. Then Kintsu suggests two real places with map links (`chat-suggestions.ts`)
- Ideas for a first message, and ideas for a reply on request (`app/api/suggestions`)
- Kintsu as the third friend: when it speaks and how recent lines count against it (`TUNING-GUIDE.md`)
- Kintsu comes back after a silence (`check-in.md`)
- Tap the name to see who you're talking to

## You
- Name, age (18+), gender, photo, what you're open to, five dials with a live pattern, up to five badges or your own, and an introduction Kintsu writes from two questions

## Changed from the first version (April 2026)
- The countdown that ticked by the second is now a sentence with the day and time it closes
- The "Interested?" button used to be there from the first moment. Now it appears once both have written
- The time under each message is gone
- The reason for a match was three bullets. Now it is one or two sentences
- Settings is gone: sign out moved to You, and the other rows and the bell did nothing
- The "Online" label is gone: it was always on, whether they were online or not
- Last name is no longer asked. Three writing prompts became a two-question chat with Kintsu
- Kintsu's older thinking (interest ranking, message memory, two thinking systems) became one step that reads the profiles and the chat
