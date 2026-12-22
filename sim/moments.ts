/**
 * Single moments taken from real test conversations, with what Bar said a good Kintsu would do.
 * Kintsu answers each one cold. Read the lines, and judge them against `want`.
 *
 *   SIM_MOMENTS=1 npm run sim
 */
type Line = [who: 0 | 1 | 'k', text: string]
export interface MomentTest { name: string; want: string; people: [number, number]; lines: Line[] }
const INTRO: Line = ['k', 'Hey you two. I had a feeling about this one.']

export const MOMENT_TESTS: MomentTest[] = [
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
