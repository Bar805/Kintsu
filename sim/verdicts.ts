/**
 * Lines Bar has judged, to see whether the cold reader (check.md) agrees with him.
 *
 *   SIM_VERDICTS=1 npm run sim
 */
export const VERDICTS: { moment: string; line: string; good: boolean; why: string }[] = [
    { moment: 'Two shy people run dry', good: false, line: "Shira, you bake and Yoav cooks, so you two have food. What's the best thing that's come out of your oven?", why: 'Means nothing. The worst one so far.' },
    { moment: 'Two shy people run dry', good: true, line: "Shira, ask Yoav what happens on Fridays. There's a soup, and he can't leave it alone.", why: 'Introduces it naturally.' },
    { moment: 'One writes essays, the other three words', good: false, line: "Eitan, that's four questions, so the next one's Shira's. Shira, make it a good one.", why: 'Puts pressure on her.' },
    { moment: 'One writes essays, the other three words', good: true, line: 'Eitan, that\'s a lot of questions before breakfast. Shira, you grade things for a living: what does "way too much zaatar" get?', why: 'Notices the balance, uses her job and his words.' },
    { moment: 'The quiet one ignores Kintsu', good: false, line: "Eitan, you'd have been the kid who argues everything, so pick your worst movie take and let Shira fight you on it.", why: 'Out of nowhere, bland.' },
    { moment: 'A small awkward moment', good: false, line: "Noga, 'came out weird' is a very normal way to say hello, and Tamar already waved it off.", why: 'Drags it back up.' },
    { moment: 'A small awkward moment', good: true, line: 'Noga, I hear Tamar knows exactly which bar stool to take so you can watch the kitchen. Worth asking before Friday.', why: 'Moves on to something fun. A great one.' },
    { moment: 'Goodbye with nothing to show', good: true, line: "Don't go yet. You've only covered the weather, and the weather is not a conversation.", why: 'Funny, though it gives them nothing to hold on to.' },
    { moment: 'Goodbye with nothing to show', good: true, line: "Wait, not yet. Tamar, Noga is learning Portuguese for absolutely no practical reason, and I'd stay a minute to find out why.", why: 'Gives them a way in.' },
    { moment: 'They ask what to do', good: false, line: 'Friday, after the calls. Eitan picks the coffee, Noga picks what you do after, one hour, and either of you can leave whenever without explaining.', why: 'Assumes the day, sounds like canned filler.' },
    { moment: 'They ask what to do', good: false, line: "A film and a bite. Noga picks the film, Eitan picks the place, ideally one that pays on time, and if the film's enough for one night you just go home.", why: '"Pays on time" was about his job. It means nothing on a date.' },
    { moment: 'Banter, and the plan is set', good: false, line: "Saturday it is. Eitan, you said 9:55, so that's the first thing she'll hold you to.", why: 'Words for no reason.' },
    { moment: 'Banter, and the plan is set', good: false, line: "Oh I like this. 9:55 is already a scandal and it isn't even Saturday.", why: 'Good opener, but the joke has to be worked out.' },
    { moment: 'Going well, in the middle of a story', good: true, line: "Four years of 'about to' is a long soundcheck, Amit.", why: 'A gentle roast.' },
    { moment: 'Small talk, and a shared thing nobody mentioned', good: true, line: "Shira, it's nearly Friday, so ask Yoav about the soup. I hear it's never quite the same one twice.", why: 'Creates questions and leaves the answers to him.' },
    { moment: 'They argue for fun', good: false, line: 'Eitan, four minutes is a considered reply, and you just gave her the branding.', why: 'Sounds like it means something, and does not.' },
    { moment: 'They argue for fun', good: true, line: "I reply instantly, so I'd like to stay out of what that says about me.", why: 'Funny about being a machine.' },
    { moment: 'They ask Kintsu something about itself', good: false, line: "I've never eaten, so I'm no judge. Eitan, name the four-table place and Noga can go immediately.", why: 'Sends her alone.' },
    { moment: 'They ask Kintsu something about itself', good: true, line: "I've never eaten, so I'm going with your four tables, purely on reputation. Noga, get the name out of him.", why: 'Keeps them together, and it is funny.' },
]

/**
 * The same test on chats and lines the prompts have never seen, so it shows whether the reader
 * recognizes nonsense in general and not the lines above. Labelled by Claude, not by Bar.
 */
export const UNSEEN: typeof VERDICTS = [
    { moment: 'Slow start between two nice people', good: false, line: "Amit, you're both new, so that makes one week between you.", why: 'Nonsense' },
    { moment: 'Slow start between two nice people', good: true, line: "Noga, I hear there's an album. Ask Amit how it's coming, and get comfortable.", why: '' },
    { moment: 'He writes a lot, she gives little', good: false, line: "Tamar, a few is a number, and Yoav's ceiling has already counted.", why: 'Nonsense' },
    { moment: 'He writes a lot, she gives little', good: true, line: 'Semolina on the ceiling is how you know he tried.', why: '' },
    { moment: 'One short answer in a good chat', good: false, line: 'Eitan, forty questions is a long coffee, and the street has only one machine to say it.', why: 'Nonsense' },
    { moment: 'One short answer in a good chat', good: true, line: "I'm with Eitan. That machine has waited all night for someone to ask how it is.", why: '' },
    { moment: 'Fading out politely', good: false, line: 'Yoav, insurance is just a restaurant that hasn\'t opened yet. Eitan would know.', why: 'Rhythm of a joke, no content' },
    { moment: 'Fading out politely', good: true, line: "Eitan, before you go, ask Yoav about his soup. It's never the same twice.", why: '' },
    { moment: 'They ask for an idea', good: false, line: 'A walk and something sweet. Tamar picks the street, Shira picks the dessert, and the exams can grade themselves on the way.', why: 'Tacked-on piece' },
    { moment: 'They ask for an idea', good: true, line: 'A walk and something sweet. Tamar picks the street, Shira picks the dessert, and home by ten.', why: '' },
    { moment: 'The plan just clicked', good: false, line: "Sunday, then. Two spoons is already more than the park asked for.", why: 'Nonsense' },
    { moment: 'The plan just clicked', good: true, line: "Oh, I'm so pleased. I've never wanted to be able to taste something this much.", why: '' },
    { moment: 'In the middle of a good story', good: false, line: 'Eleven minutes is a long way to leave through a kitchen, Amit.', why: 'Mixes two things' },
    { moment: 'In the middle of a good story', good: true, line: 'Good crying. Bad crying would have left by minute four.', why: '' },
    { moment: 'Friendly fight about something silly', good: false, line: 'Tamar, the entrance is on time, so technically Eitan is the one arriving.', why: 'Nonsense' },
    { moment: 'Friendly fight about something silly', good: true, line: "Good news: between the two of you, you're pretty much on time.", why: '' },
    { moment: 'Weather and traffic', good: false, line: "An hour home and a parking lot, so you've basically already met.", why: 'A so that connects nothing' },
    { moment: 'Weather and traffic', good: true, line: "Tamar, ask Shira what she'd bake on a day like this. I hear cake follows her around.", why: '' },
    { moment: 'A joke that fell flat', good: false, line: 'Amit, an hour in the past is still the 9th grade, and Shira gets to keep it.', why: 'Nonsense' },
    { moment: 'A joke that fell flat', good: true, line: "Amit, ask Shira how she wins over the 9th grade. I hear there's cake.", why: '' },
]
