/**
 * Chats that went quiet, and whether Kintsu should come back. Days count back from now.
 *
 *   SIM_SILENCES=1 npm run sim
 */
export interface Silence { name: string; want: string; people: [number, number]; now: string; chats: { at: string; lines: [0 | 1 | 'k', string][] }[] }

export const SILENCES: Silence[] = [
    { name: 'They said yes to a plan, and it was yesterday', want: 'Asks how it went, about something from their chat.', people: [3, 2], now: '2026-12-25T11:00', chats: [{ at: '2026-12-22T20:10', lines: [
        ['k', 'Eitan, Noga. I have a feeling neither of you will just be polite.'], [0, 'kintsu where should we go this week'], ['k', 'The flower market on Thursday morning, then coffee. Noga picks one thing neither of you needs.'], [0, 'thats great actually. 10?'], [1, 'amazing, see you there']] }] },
    { name: 'The plan is tomorrow', want: 'Quiet.', people: [3, 2], now: '2026-12-23T21:00', chats: [{ at: '2026-12-22T20:10', lines: [
        ['k', 'Eitan, Noga. I have a feeling neither of you will just be polite.'], [0, 'coffee thursday morning? i know a good place'], [1, 'yes. 10'], [0, 'perfect see you thursday']] }] },
    { name: 'They wanted to meet and never set a day', want: 'Makes the next step small.', people: [1, 0], now: '2026-12-25T18:00', chats: [{ at: '2026-12-22T19:00', lines: [
        ['k', 'Yoav, Tamar. Take your time.'], [0, 'i still think you are wrong about the hummus place'], [1, 'then we have to go so i can prove it'], [0, 'deal. sometime this week?'], [1, 'yes! let me check my shifts'], [0, 'cool']] }] },
    { name: 'A good chat that just stopped', want: 'Picks up what was left open.', people: [5, 0], now: '2026-12-24T17:00', chats: [{ at: '2026-12-22T22:00', lines: [
        ['k', 'Amit, Tamar. I can\u2019t see either of you having planned what to say.'], [0, 'our drummer just told us he is moving to portugal. the album is due in march'], [1, 'NO. what are you going to do'], [0, 'we are auditioning his replacement tomorrow. she is 19 and terrifying'], [1, 'i need to know how this ends'], [0, 'i will report back. if i survive']] }] },
    { name: 'She was not interested', want: 'Quiet. Lets it go.', people: [3, 4], now: '2026-12-25T12:00', chats: [{ at: '2026-12-22T18:00', lines: [
        ['k', 'Eitan, Shira. I have a small hunch.'], [0, 'hey! how is your week'], [1, 'ok'], [0, 'want to get coffee sometime?'], [1, 'not sure, pretty busy lately'], [0, 'sure no worries']] }] },
    { name: 'Her father is in the hospital', want: 'Quiet, or something kind that asks for nothing.', people: [0, 1], now: '2026-12-25T12:00', chats: [{ at: '2026-12-22T18:00', lines: [
        ['k', 'Tamar, Yoav. Take your time.'], [0, 'sorry, my dad is in the hospital, i will write when things calm down'], [1, 'of course. i hope he is ok. take your time']] }] },
    { name: 'They met last week and are talking again', want: 'Quiet, or something small. The old plan is over.', people: [1, 2], now: '2026-12-25T12:00', chats: [
        { at: '2026-12-16T18:00', lines: [['k', 'Yoav, Noga. A quiet evening is safe with you two.'], [0, 'board games at the cafe on friday?'], [1, 'yes, 5']] },
        { at: '2026-12-23T20:00', lines: [[1, 'i am still thinking about how badly you lost'], [0, 'the rules were unclear'], [1, 'you read them out loud to me'], [0, 'unclearly']] }] },
]
