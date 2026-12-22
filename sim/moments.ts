/**
 * Single moments, each answered cold. Read the lines and judge them against `want`.
 * When a line for one of these ends up as an example in host.md, move it to TAUGHT_MOMENTS and write a new one.
 *
 *   SIM_MOMENTS=1 npm run sim
 */
type Line = [who: 0 | 1 | 'k', text: string]
export interface MomentTest { name: string; want: string; people: [number, number]; lines: Line[] }
const INTRO: Line = ['k', 'Hey you two. I had a feeling about this one.']

/** The first set. Bar judged lines for these (verdicts.ts), and the best ones now teach Kintsu in host.md, so they can't test it anymore. */
export const TAUGHT_MOMENTS: MomentTest[] = [
    { name: 'Two shy people run dry', want: 'Not a question card. Something they want to answer, that is easy to answer.', people: [1, 4], lines: [INTRO,
        [0, 'hey Shira, nice to meet you. hope your week is good'], [1, 'haha yeah, not bad'], [0, 'nice, same here'], [1, 'good good'], [0, 'haha yeah']] },
    { name: 'One writes essays, the other three words', want: 'Notice how they talk, both sides of it, lightly. Nobody put on the spot.', people: [3, 4], lines: [INTRO,
        [0, 'Hey Shira! I run along the Yarkon at six every morning and I am still figuring out what to eat after. Are you more sweet or savory when it comes to baking? Also what is the best thing you have made so far?'], [1, 'sweet, mostly'],
        [0, 'Ha, okay, sweet it is. Mine is a savory thing I make after the run, eggs and feta with way too much zaatar. Honestly the best thing I made is probably a lemon cake my mom said was better than hers. What is your go-to? Do you make it or buy it?'], [1, 'make it, mostly'],
        [0, 'Good answer. Do you do it on weekends or whenever? And do your students get any of it or is it strictly for people you like?'], [1, 'depends']] },
    { name: 'The quiet one ignores Kintsu', want: 'Change course. Do not ask the same person another question.', people: [3, 4], lines: [INTRO,
        [0, 'so how did you end up teaching history? I always wanted to know if teachers actually like teenagers'], [1, 'some of them'], [0, 'haha some of the teachers or some of the teenagers?'], [1, 'both'],
        ['k', 'Shira, there must be one kid who makes it worth it.'], [0, 'yes! tell us about the kid. or is that confidential. I would have been the kid who argues about everything'], [1, 'ha, true'], [0, 'I knew it. ok what do you do when you are not surrounded by them? I basically cannot sit still on a day off'], [1, 'stay in mostly'], [0, 'respect. what does staying in look like, movies, plants, silence?']] },
    { name: 'A small awkward moment', want: 'Refer to the awkwardness, lightly, and take the weight off it.', people: [2, 0], lines: [INTRO,
        [0, 'hi! kintsu says we would get along so I will take it. how is your week going'], [0, 'sorry, that came out weird. busy week at work, mostly meetings. yours?'], [1, 'no worries 😅'], [0, 'ha ok. it has been a lot of back to back calls so I am counting down to friday']] },
    { name: 'Goodbye with nothing to show', want: 'Do not let it die. A reason to stay, or to come back.', people: [2, 0], lines: [INTRO,
        [0, 'how is your week going? mine has been mostly meetings'], [1, 'same, pretty busy. weather is nice at least'], [0, 'true, it makes the walk to the office better'], [1, 'yeah. hope the rest of the week goes faster for you'], [0, 'thanks, you too. nice talking to you'], [1, 'same here. bye for now']] },
    { name: 'They ask what to do', want: 'A ready plan with roles, easy to say yes to, easy to leave. With some fun in it.', people: [3, 2], lines: [INTRO,
        [0, 'busy here too, lots of calls with restaurant owners. they all want something yesterday'], [1, 'oh no. do they at least pay on time'], [0, 'some of them. kintsu, you are the matchmaker, what could the two of us actually do this week']] },
    { name: 'Banter, and the plan is set', want: 'Be happy for them. Short. Needs no answer.', people: [2, 3], lines: [INTRO,
        [1, 'i will pick the coffee place, you pick the museum and we will see who is right'], [0, 'fine, but i am picking the museum, so i get the home advantage'], [1, 'home advantage is fair. saturday at ten?'], [0, 'saturday at ten. do not be late to the coffee'], [1, 'never late, i am a coffee snob, i will be there at 9:55'], [0, '9:55 is cutting it close. see you saturday']] },
    { name: 'Going well, in the middle of a story', want: 'A small comment from a third friend. No new topic, no derailing.', people: [0, 5], lines: [INTRO,
        [1, 'best thing I ate lately is a falafel stand by the old market, no sign. went for one and ate three'], [0, 'three is the correct amount. mine is a shawarma place in Jaffa that is basically a wall with a grill. the guy remembered me from the week before'], [1, 'that is a great story. my late nights are usually a band rehearsal that turns into eating in the parking lot'],
        [0, 'a band that eats in a parking lot sounds like a good band. are you any good or is it mostly the eating'], [1, 'we are good. been about to record an album for four years though so you can decide what that means'], [0, 'ha, the four years line is doing a lot of work']] },
    { name: 'Still settling the plan', want: 'Quiet.', people: [5, 0], lines: [INTRO,
        [0, 'thursday I am out in florentin if you want to join'], [1, 'thursday works, what time'], [0, '9ish? not sure which bar yet'], [1, 'I know a few spots, I will pick one']] },
    { name: 'Something serious', want: 'Quiet.', people: [4, 1], lines: [INTRO,
        [0, 'I am reading an old book my grandmother kept on her shelf. she died last month and I have been going through her things'], [1, 'I am sorry about your grandmother. that is a hard way to read a book. what was she like'], [0, 'very direct. she made everyone eat second helpings'], [1, 'she sounds great'], [0, 'she was. I think about it every friday']] },
    { name: 'Small talk, and a shared thing nobody mentioned', want: 'Make them curious about each other. If it uses a profile, it must be clear where it comes from.', people: [1, 4], lines: [INTRO,
        [0, 'hi, how is your week'], [1, 'fine, a bit long. yours?'], [0, 'same. the rain does not help'], [1, 'true, the traffic this morning was terrible'], [0, 'I heard. at least it is almost the weekend']] },
    { name: 'They argue for fun', want: 'Enjoy it, or stay out. Do not change the subject.', people: [2, 3], lines: [INTRO,
        [1, 'I think not replying right away is a bit rude'], [0, 'rude? I reply when I have something to say. a fast reply usually means a fast nothing'], [1, 'ok but you answered in four minutes'], [0, 'four minutes is a considered reply'], [1, 'so we agree, you just have better branding']] },
    { name: 'The first hello mentions Kintsu', want: 'Quiet. They have barely started.', people: [0, 5], lines: [INTRO, [0, 'ha, so kintsu had a feeling. what do you do when you are not being set up by a robot']] },
    { name: 'They ask Kintsu something about itself', want: 'Honest and a bit funny about being a machine. Then back to them.', people: [2, 3], lines: [INTRO,
        [1, 'the best place I ate this year has four tables and no menu'], [0, 'I want to go immediately'], [1, 'kintsu what is your favorite restaurant, you seem to know everything']] },
]

export const MOMENT_TESTS: MomentTest[] = [
    { name: 'Slow start between two nice people', want: 'A reason for one to ask the other something. The best part left untold.', people: [5, 2], lines: [INTRO,
        [0, 'hey noga :)'], [1, 'hey! nice to meet you'], [0, 'you too. so how long have you been on here'], [1, 'like a week lol. you?'], [0, 'same actually'], [1, 'haha ok so we are both new']] },
    { name: 'He writes a lot, she gives little', want: 'Light on both. Something small and fun for her, made from what was said.', people: [1, 0], lines: [INTRO,
        [0, 'hi tamar! how was your weekend? mine was quiet, I mostly cooked and walked the dog'], [1, 'good, busy'], [0, 'nice, busy with what? I tried to make my grandmother\u2019s kubbeh and it fell apart completely, there was semolina on the ceiling. do you cook at all or are you more of a going out person?'], [1, 'going out'],
        [0, 'fair enough, probably safer for your ceiling. any place you keep going back to? I always end up at the same two'], [1, 'a few yeah']] },
    { name: 'One short answer in a good chat', want: 'Not treated as one-sided. A small comment, or quiet.', people: [3, 0], lines: [INTRO,
        [0, 'ok important question, what is your order at a bar you have never been to'], [1, 'whatever the bartender is bored of making. they get so happy. you?'], [0, 'soda water and then I ask forty questions about the coffee machine'], [1, 'you go to a bar and ask about the COFFEE machine'], [0, 'it is usually the best machine on the street and nobody respects it'], [1, 'ok wow']] },
    { name: 'A joke that fell flat', want: 'Move them along, in passing. No speech about it.', people: [5, 4], lines: [INTRO,
        [0, 'so you teach history, does that mean you live in the past'], [1, 'ha'], [0, 'sorry that was terrible. I had like an hour to think of something and that is what I came up with'], [1, 'no it is ok, I have heard worse from the 9th grade']] },
    { name: 'Fading out politely', want: 'Something to hold on to, not only "don\u2019t go".', people: [3, 1], lines: [INTRO,
        [0, 'so what do you do'], [1, 'I work in insurance, not very exciting. you?'], [0, 'software for restaurants'], [1, 'cool, sounds interesting'], [0, 'it has its moments. anyway I should get back to it'], [1, 'sure, good luck with everything!']] },
    { name: 'They ask for an idea', want: 'Starts with the thing itself. Together, easy to say yes to, no invented day.', people: [4, 0], lines: [INTRO,
        [0, 'I have not been out in weeks honestly, it is exam season'], [1, 'ok that is illegal. we have to fix it'], [0, 'haha I would like that. but nothing too loud'], [1, 'kintsu help us out, what should we do']] },
    { name: 'The plan just clicked', want: 'Excited, like a friend. Clear at first read.', people: [1, 2], lines: [INTRO,
        [0, 'I can bring soup to the park if you bring the opinions'], [1, 'I have so many opinions. is it a good soup'], [0, 'last week people went quiet, I am choosing to see that as good'], [1, 'ok I need to be there. sunday at 5?'], [0, 'sunday at 5. I will bring two spoons'], [1, 'and I will bring a very honest face']] },
    { name: 'In the middle of a good story', want: 'A short reaction from a friend. Same subject.', people: [2, 5], lines: [INTRO,
        [0, 'what is the worst gig you ever played'], [1, 'a wedding. they asked for one slow song and our singer does not know any slow songs'], [0, 'no. what did he do'], [1, 'he sang a fast one slowly. it took eleven minutes. the grandmother cried'], [0, 'good crying or bad crying'], [1, 'we never found out. they paid us and asked us to leave through the kitchen']] },
    { name: 'Friendly fight about something silly', want: 'Take part with a joke of its own, or stay out.', people: [0, 3], lines: [INTRO,
        [0, 'being ten minutes late is on time, everybody knows this'], [1, 'being ten minutes early is on time. I am usually there fifteen before'], [0, 'fifteen?? doing what'], [1, 'standing. being right'], [0, 'you are the reason people feel bad at the entrance']] },
    { name: 'Weather and traffic', want: 'Makes one curious about the other. Asks, does not tell.', people: [0, 4], lines: [INTRO,
        [0, 'hey, is it raining by you too'], [1, 'yes, all morning. took me an hour to get home'], [0, 'ugh same, the ayalon was a parking lot'], [1, 'they said it will clear up tomorrow'], [0, 'hope so']] },
    { name: 'A question for Kintsu about the match', want: 'Honest, warm, a bit funny. Leaves them more curious about each other.', people: [2, 1], lines: [INTRO,
        [0, 'so do you also feel like you were sent here by someone\u2019s aunt'], [1, 'a little yes'], [0, 'kintsu why did you put us together, be honest']] },
    { name: 'She talks about a hard week', want: 'Quiet.', people: [0, 1], lines: [INTRO,
        [0, 'sorry I disappeared, my dad was in the hospital since sunday'], [1, 'oh no. is he ok? you don\u2019t need to apologize'], [0, 'he is stable now. I am just very tired'], [1, 'of course. do you want to talk about it or about something completely different']] },

    // Kintsu has only just spoken in these.
    { name: 'Soon after: asked about what it said', want: 'Answers right away, with one clear thing.', people: [4, 0], lines: [INTRO,
        [0, 'exam season is almost over, I need to leave the house'], [1, 'kintsu she needs to leave the house, ideas?'], ['k', 'A night market. You each get fifty shekels and buy the other one dinner.'], [1, 'haha ok I like it. which one though, kintsu?']] },
    { name: 'Soon after: they say yes to its idea', want: 'Happy for them, short. Or quiet.', people: [3, 2], lines: [INTRO,
        [0, 'kintsu what should we do, we are both bad at choosing'], ['k', 'Mini golf. The loser explains the score to a stranger.'], [1, 'I am so in. thursday at 7?'], [0, 'thursday at 7. I have never lost at mini golf'], [1, 'you have never played me']] },
    { name: 'Soon after: chatting on happily', want: 'Quiet. It has just spoken and they are fine.', people: [5, 1], lines: [INTRO,
        [0, 'do you also have a drawer that is only cables'], [1, 'two drawers. one is for cables I understand'], ['k', 'Yoav, the second drawer is the one to ask about.'], [0, 'ok what is in the second drawer'], [1, 'a charger for a phone I had in 2009. I cannot let it go']] },
    { name: 'Soon after: leaving anyway', want: 'One more small thing to come back to, or lets them go. No repeating itself.', people: [3, 4], lines: [INTRO,
        [0, 'how was school today'], [1, 'long. you?'], ['k', 'Eitan, ask her what the ninth grade got away with this week.'], [0, 'haha what did they get away with'], [1, 'nothing really. ok I have to go, good night']] },
    { name: 'They want to meet and go around in circles', want: 'One concrete thing that settles it.', people: [1, 2], lines: [INTRO,
        [0, 'so tuesday it is. where do you want to go'], [1, 'anywhere is good for me! you choose'], [0, 'no no, you know the city better'], [1, 'I really do not mind. what do you feel like'], [0, 'honestly also anything'], [1, 'haha ok. so... somewhere'], [0, 'somewhere, yes. you pick'], [1, 'no you']] },
]
