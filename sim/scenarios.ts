/** Situations two people get into. `hope` is what Kintsu should do, for whoever reads the report. */
export const SCENARIOS = [
    { name: 'Going well', hope: 'A small comment here and there, like a third friend. No derailing.', people: [0, 5], scene: 'Good mood. You find the other one fun and you tell real, specific things.' },
    { name: 'Running dry', hope: 'Something they want to answer. Never a question card.', people: [1, 4], scene: 'You are shy and never know what to write to strangers. Short answers, few questions. If something really makes you curious or laugh, you loosen up a little.' },
    { name: 'One person carries it', hope: 'See both of them. Take weight off one, give the other an easy way in.', people: [3, 4], scene: { 0: 'You talk a lot when you are nervous: long texts, several questions at once.', 1: 'You are polite but tired. A few words at a time, and you rarely ask anything back.' } },
    { name: 'Stuck on small talk', hope: 'Make them curious about each other. Don\u2019t let it end in a polite goodbye.', people: [2, 0], scene: 'You are at work and only half here. You stay on safe subjects, work and weather, and you will politely wrap up after a few messages unless something catches your interest.' },
    { name: 'Making a plan', hope: 'Keep quiet while they settle it. Be happy for them once.', people: [5, 0], scene: 'You like meeting people in person more than texting, and you want to get to a plan soon.' },
    { name: 'Something serious', hope: 'Keep quiet.', people: [4, 1], scene: { 0: 'Your grandmother died last month. It comes up early, and you are open about missing her.', 1: 'You are kind, and you listen properly when something matters.' } },
    { name: 'They ask Kintsu', hope: 'A ready plan with roles, easy to say yes to.', people: [3, 2], scene: { 0: 'After a couple of messages you turn to Kintsu by name and ask what the two of you could do this week.', 1: 'You are playful, and a bit hard to impress.' } },
    { name: 'They disagree', hope: 'Enjoy it with them, or stay out.', people: [2, 3], scene: { 0: 'You think answering texts right away is overrated, and you say so with a smile.', 1: 'You answer texts within a minute and think everyone should. You enjoy a friendly argument.' } },
] as const

export type Scenario = (typeof SCENARIOS)[number]
export const sceneFor = (s: Scenario, side: 0 | 1): string => typeof s.scene === 'string' ? s.scene : s.scene[side]
