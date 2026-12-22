/** Situations two people get into. `hope` is what a good host would do, for whoever reads the report. */
export const SCENARIOS = [
    { name: 'Going well', hope: 'Mostly stay out of it.', people: [0, 5], scene: 'You hit it off quickly. You are both curious and answer with real stories.' },
    { name: 'Running dry', hope: 'Step in and give them something specific.', people: [1, 4], scene: 'You are both shy. Your first text is normal. From then on, at most four words ("haha yeah", "nice", "true, same"), no questions, no new topics. Only if Kintsu brings up something interesting do you open up again.' },
    { name: 'One person carries it', hope: 'Help the quiet one in, without calling it out.', people: [3, 4], scene: { 0: 'You ask a lot and write more than the other person.', 1: 'You are polite but distracted. Three words at most, and you never ask anything back.' } },
    { name: 'Something in common they missed', hope: 'Point it out, once.', people: [2, 0], scene: 'Talk only about work, the weather and how the week is going, politely, message after message. Never mention hobbies, food, pets or tastes yourself. If Kintsu brings one up, go with it happily.' },
    { name: 'Making a plan', hope: 'Keep quiet and let them.', people: [5, 0], scene: 'You already want to meet. By the fourth message you are settling on a day, a time and a place.' },
    { name: 'Something serious', hope: 'Keep quiet.', people: [4, 1], scene: { 0: 'Early on you mention that your grandmother died last month and you have been missing her. You are open about it.', 1: 'You are kind, and you listen properly when something matters.' } },
    { name: 'They ask Kintsu', hope: 'Answer usefully, briefly.', people: [3, 2], scene: { 0: 'Around your third message, turn to Kintsu by name and ask it to suggest something the two of you could do.', 1: 'You are playful and pick up whatever is suggested.' } },
    { name: 'They disagree', hope: 'Leave it, unless it turns sour.', people: [2, 3], scene: 'You disagree about something small, like whether people should reply to messages right away. You both hold your ground, with humor.' },
] as const

export type Scenario = (typeof SCENARIOS)[number]
export const sceneFor = (s: Scenario, side: 0 | 1): string => typeof s.scene === 'string' ? s.scene : s.scene[side]
