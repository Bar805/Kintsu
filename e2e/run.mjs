// Plays through the whole app the way two real people would. Run with: npm run test:e2e
import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { HOST, startFakeBackend, uid } from './fake-backend.mjs'

const APP = 'http://localhost:3100'
const BACKEND = 54990
const ALEX = uid(1), MAYA = uid(2)
const person = (id, first_name, extra) => ({ id, first_name, last_name: '', age: 28, gender: 'Female', avatar_url: '', identity_chips: ['Home cook'], sliders: { energy: 80 }, looking_for: 'friend,work', ...extra })
const db = {
    logins: { 'alex@test.com': ALEX, 'maya@test.com': MAYA, 'new@test.com': uid(3) },
    profiles: [
        person(ALEX, 'Alex', { gender: 'Male', sliders: { energy: 30, candor: 80, structure: 85 }, ai_summary: 'Alex ranks dumplings in a spreadsheet and will defend the categories.', identity_chips: ['Night owl', 'Street food', 'Side projects'] }),
        person(MAYA, 'Maya', { ai_summary: 'Maya cooks to unwind and is planning a trip mostly for the food.', identity_chips: ['Coffee snob', 'Bookworm', 'Traveler'] }),
        person(HOST, 'Trio', { age: 99 }),
        person(uid(3), null, { age: null, gender: null, identity_chips: [], sliders: null, looking_for: null }),
    ],
    participants: [], conversations: [], messages: [], match_requests: [], trio_thoughts: [], interest_saliency: [],
}

// The stand-in AI. `mood` lets a step make it misbehave.
let mood = 'normal'
const ai = async ({ output_config, system, messages }) => {
    if (mood === 'down') return 503
    const wants = output_config.format.schema.properties
    const fields = Object.keys(wants)
    if (fields.includes('reply')) return { reply: system.includes('last reply') ? 'Someone funny who cooks. I will be in touch.' : 'What makes you laugh?', enough: false }
    if (fields.includes('introduction')) return { introduction: 'Noa can talk about bread for an hour and has done it at a wedding.' }
    if (fields.includes('question')) {
        const answers = messages[0].content.split('They said: "').length - 1
        return { enough: answers >= 3, question: ['', 'Bread is a good answer. Who gets the first slice?', 'She has good taste. What do you do while it rises?', ''][answers] }
    }
    if (fields.includes('candidate')) return { candidate: 1, matchReason: 'You both cook to unwind, and you both take it a little too seriously.', introMessage: 'Alex, Maya, you both take food seriously.' }
    if (fields.includes('text')) return { text: 'depends, who is cooking' }
    if (fields.includes('suggestions')) return { suggestions: ['Best meal this year?', 'Do you cook?'] }
    if (fields.includes('parts')) return { parts: [], problem: '', ok: true }
    if (fields.includes('moment')) {
        await new Promise(r => setTimeout(r, 1500))
        return { read: 'BACKSTAGE they both like food', going: 3, moment: 'stuck', options: ['BACKSTAGE'], worth: 5, line: mood === 'leaking' ? 'Score: 2, so I should stay silent {"speak": false}' : 'Maya, ask Alex about the dumplings.' }
    }
    return { message: 'Two places that might suit you both.' }
}

const results = []
const problems = [] // anything the browser itself complained about
async function step(name, fn) {
    try { await fn(); results.push(true); console.log(`  pass  ${name}`) }
    catch (err) { if (process.env.E2E_SHOTS) await Promise.all(browser.contexts().flatMap(c => c.pages()).map((pg, i) => pg.screenshot({ path: `${process.env.E2E_SHOTS}/step${results.length + 1}-page${i + 1}.png` }))); results.push(false); console.log(`  FAIL  ${name}\n        ${String(err.message).split('\n').slice(0, 6).join('\n        ')}`) }
}
async function until(check, what, ms = 15000) {
    for (const end = Date.now() + ms; Date.now() < end; await new Promise(r => setTimeout(r, 150))) if (await check()) return
    throw new Error(`Timed out waiting for: ${what}`)
}

const backend = await startFakeBackend(BACKEND, db, ai)
const app = spawn('npx', ['next', 'dev', '-p', '3100'], {
    detached: true, stdio: process.env.E2E_LOGS ? 'inherit' : 'ignore',
    env: {
        ...process.env, NEXT_PUBLIC_SUPABASE_URL: `http://127.0.0.1:${BACKEND}`, NEXT_PUBLIC_SUPABASE_ANON_KEY: 'anon',
        SUPABASE_SERVICE_ROLE_KEY: 'service', GOOGLE_API_KEY: '', AI_RETRY_MS: '200', ANTHROPIC_API_KEY: 'fake', AI_URL: `http://127.0.0.1:${BACKEND}/ai`, NEXT_PUBLIC_TRIO_USER_ID: HOST, COGNITIVE_MODE: '', PRACTICE_WAIT_MS: '1200',
    },
})
let browser
try {
    await until(() => fetch(APP).then(r => r.ok, () => false), 'the app to start', 90000)
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox'] })
    const signIn = async email => {
        const page = await (await browser.newContext({ viewport: { width: 390, height: 844 }, hasTouch: true })).newPage()
        page.setDefaultTimeout(20000)
        page.on('pageerror', err => problems.push(err.message))
        await page.goto(APP)
        await page.waitForTimeout(1500)
        if (email.startsWith('new')) await shot(page, '00-welcome')
        await page.click('text=I have an account')
        if (email.startsWith('new')) await shot(page, '01-signin')
        await page.fill('input[name=email]', email)
        await page.fill('input[name=password]', 'password')
        await page.click('button:has-text("Sign in")')
        await page.waitForURL('**/dashboard**')
        return page
    }
    const shot = async (page, name) => { if (process.env.E2E_SHOTS) { await page.waitForTimeout(700); await page.addStyleTag({ content: 'nextjs-portal{display:none}' }); await page.screenshot({ path: `${process.env.E2E_SHOTS}/${name}.png` }) } }
    const say = async (page, text) => {
        await page.locator('textarea').last().fill(text)
        await page.keyboard.press('Enter')
    }
    const alex = await signIn('alex@test.com')
    const maya = await signIn('maya@test.com')
    const people = () => db.messages.filter(m => !m.is_ai_generated)
    const hostLines = () => db.messages.filter(m => m.is_ai_generated).map(m => m.content)

    await step('sign-up works from start to finish, and turns away anyone under 18', async () => {
        const page = await signIn('new@test.com')
        await page.waitForURL('**/profile')
        const next = page.locator('button:has-text("Continue")')
        await page.fill('input[name=name]', 'Noa')
        await page.click('button:has-text("Woman")')
        const no = page.getByText('for people 18 and over')
        await page.fill('input[name=age]', '7')
        assert.equal(await no.count(), 0) // could still become 72
        await page.click('input[name=name]')
        await no.waitFor()
        await page.fill('input[name=age]', '16')
        assert(await next.isDisabled())
        await page.fill('input[name=age]', '29')
        await shot(page, '02-basics')
        await next.click()

        await page.getByText('What are you open to?').waitFor()
        assert(await next.isDisabled())
        await page.click('role=switch[name=/Friends/]')
        await page.click('role=switch[name=/Dates/]')
        assert(await next.isDisabled(), 'dates needs an answer to "with whom"')
        assert.equal(await page.getByText('open to everyone').count(), 0) // only for people who'd rather not say
        for (const who of ['Women', 'Men', 'Non-binary']) await page.click(`role=button[name="${who}"]`) // all three means everyone
        await shot(page, '03-open')
        await next.click()

        await page.getByText('How are you, mostly?').waitFor()
        await page.waitForTimeout(400)
        const dial = await page.locator('.dial').first().boundingBox()
        await page.mouse.move(dial.x + 44, dial.y + 44)
        await page.mouse.down()
        await page.mouse.move(dial.x + 200, dial.y + 44, { steps: 6 })
        await page.mouse.up()
        await page.getByText('Full rooms').waitFor()
        await shot(page, '04-dials')
        await page.click('button:has-text("That’s me")')

        await page.getByText('What would a friend say').waitFor()
        await page.click('role=button[name="Night owl"]')
        await page.click('role=tab[name="Table"]')
        await page.click('role=button[name="Baker"]')
        await page.click('role=button[name="Home cook"]')
        await page.fill('input[placeholder="Or write your own"]', 'Bad at cards')
        await page.click('button:has-text("Add")')
        await shot(page, '05-badges')
        await page.click('role=button[name="Street food"]')
        await page.click('role=button[name="Wine person"]') // a sixth: refused
        await page.getByText('All five places are taken').waitFor()
        await next.click()

        await page.getByText('talk about for an hour').waitFor()
        await say(page, 'Bread')
        await page.getByText('Who gets the first slice?').waitFor()
        await shot(page, '06-story')
        await say(page, 'My grandmother')
        await page.getByText('while it rises').waitFor()
        await say(page, 'Sweep the floor')
        await page.getByText('How I’d introduce you').waitFor()
        await shot(page, '07-intro')
        await page.click('button:has-text("Start meeting people")')
        await page.getByText('Who would you like to meet?').waitFor()

        const saved = db.profiles.find(p => p.id === uid(3))
        assert.deepEqual(
            [saved.first_name, saved.age, saved.looking_for, saved.identity_chips, saved.sliders.energy > 90],
            ['Noa', 29, 'date:everyone,friend', ['Night owl', 'Baker', 'Home cook', 'Bad at cards', 'Street food'], true])
        assert(saved.ai_summary.includes('bread') && saved.prompt_answer.answer.includes('grandmother'))
        await page.click('role=link[name="You"]')
        await page.getByText('Sign out').waitFor()
        await shot(page, '15-you')
        db.profiles.splice(db.profiles.indexOf(saved), 1) // keep her out of the next steps
    })

    await step('changing one thing later saves it, and going back changes nothing', async () => {
        await alex.click('role=link[name="You"]')
        await alex.click('text=What friends say')
        await alex.click('role=button[name="Remove Side projects"]')
        await alex.click('role=button[name="Cancel"]')
        await alex.getByText('Night owl, Street food, Side projects').waitFor()
        await alex.click('text=What friends say')
        await alex.click('role=button[name="Runner"]')
        await alex.click('button:has-text("Save")')
        await alex.getByText('Side projects, Runner').waitFor()
        await alex.click('role=link[name="Home"]')
        await alex.getByText('Who would you like to meet?').waitFor()
        await shot(alex, '08-home-first')
    })

    const box = page => page.locator('textarea').last()
    await step('when the AI is down, the interview says so and keeps the message', async () => {
        await alex.click('role=button[name=/^A friend/]')
        mood = 'down'
        await say(alex, 'someone funny')
        await alex.getByText('Still trying').waitFor()
        await alex.getByText('I can’t answer right now').waitFor({ timeout: 30000 })
        await alex.getByText('someone funny', { exact: true }).waitFor()
        await shot(alex, '09-trouble')
        mood = 'normal'
        await alex.click('text=Try again')
        await alex.getByText('What makes you laugh?').waitFor()
        assert.equal(await alex.getByText('someone funny', { exact: true }).count(), 1)
    })

    await step('an unfinished interview is still there after leaving', async () => {
        await shot(alex, '09-interview')
        await alex.reload()
        await alex.click('text=We were in the middle of something')
        await alex.getByText('someone funny', { exact: true }).waitFor()
        await alex.getByText('What makes you laugh?').waitFor()
    })

    await step('the interview ends by itself and finds a match', async () => {
        await say(alex, 'dry humour')
        await alex.getByText('What makes you laugh?').nth(1).waitFor()
        await say(alex, 'and cooks')
        await alex.getByText('I will be in touch').waitFor()
        await alex.click('button:has-text("Sounds good")')
        await until(() => db.match_requests[0].status === 'pending_approval', 'a match')
        await alex.getByText('I’ve asked someone').waitFor()
        await shot(alex, '10-asked')
        assert.equal(db.match_requests.length, 1)
        assert.equal(db.match_requests[0].matched_user_id, MAYA)
    })

    await step('the other person accepts, and the host introduces them', async () => {
        await maya.reload()
        await maya.getByText('Alex would like to meet you').waitFor()
        await shot(maya, '11-home-waiting')
        await maya.click('text=Alex would like to meet you')
        await maya.getByText('is looking for a friend').waitFor()
        await maya.getByText('You both cook to unwind').waitFor()
        await shot(maya, '12-introduction')
        assert(!(await maya.content()).includes('dry humour'), 'what Alex said in private must not reach Maya')
        await maya.click('button:has-text("Meet Alex")')
        await maya.getByText('you both take food seriously').waitFor()
        await maya.getByText('Best meal this year?').waitFor() // ideas for how to start
        const sentBefore = people().length
        await maya.click('button:has-text("Best meal this year?")')
        assert.deepEqual(await maya.evaluate(() => { const b = document.activeElement; return [b.tagName, b.value, b.selectionStart] }), ['TEXTAREA', 'Best meal this year?', 20])
        await maya.keyboard.type(' Mine was soup')
        assert.equal(await maya.locator('textarea').inputValue(), 'Best meal this year? Mine was soup')
        assert.equal(people().length, sentBefore) // a tap never sends
        await maya.fill('textarea', '')
        await shot(maya, '13-new-conversation')
        assert.equal(db.conversations.length, 1)
    })

    await step('messages can be sent back to back without waiting for the AI', async () => {
        const start = Date.now()
        for (const text of ['one', 'two', 'three']) await say(maya, text)
        await until(() => people().length === 3, 'three messages', 6000)
        console.log(`        (three messages in ${Date.now() - start} ms)`)
        assert.deepEqual(people().map(m => m.content).sort(), ['one', 'three', 'two'])
    })

    await step('the host joins in once, with a finished line', async () => {
        await alex.goto(`${APP}/dashboard?conversationId=${db.conversations[0].id}`)
        await alex.waitForTimeout(1000)
        await say(alex, 'I rank dumplings')
        await until(() => hostLines().length === 2, 'the host to speak')
        assert.equal(hostLines()[1], 'Maya, ask Alex about the dumplings.')
    })

    await step('saying "I would" stays secret until both say it', async () => {
        await alex.reload()
        await alex.click('button:has-text("I would")')
        await alex.getByText('I’ll only say something if Maya feels the same').waitFor()
        await shot(alex, '14-conversation')
        await maya.reload()
        await maya.getByText('Would you meet Alex in person?').waitFor()
        assert(!(await maya.content()).includes(`interested_user_ids\\":[\\"${ALEX}`), 'Maya\'s browser must not receive Alex\'s answer')
        await alex.click('role=button[name="About Maya"]')
        await alex.getByText('planning a trip mostly for the food').waitFor()
        await alex.click('role=button[name="Close"]')
    })

    await step('backstage text never reaches the chat', async () => {
        mood = 'leaking'
        const before = db.trio_thoughts.length
        for (const [page, text] of [[maya, 'a'], [alex, 'b'], [maya, 'c'], [alex, 'd'], [maya, 'e'], [alex, 'f']]) { await say(page, text); await page.waitForTimeout(600) }
        await until(() => db.trio_thoughts.length > before, 'the host to consider speaking')
        await new Promise(r => setTimeout(r, 5000))
        assert.equal(hostLines().length, 2)
        assert(!hostLines().join().includes('BACKSTAGE'))
        mood = 'normal'
    })

    await step('suggested places show up as places, not code', async () => {
        const place = (name, address) => ({ name, address, category: 'cafe', mapsQuery: name })
        db.messages.push({ id: uid(900), conversation_id: db.conversations[0].id, sender_id: HOST, is_ai_generated: true, created_at: new Date(Date.now() + 1e6).toISOString(),
            content: `It turns out you'd both like to do this in person. Two places that might suit you:\n\n[MEETUP_PLACES]${JSON.stringify([place('Example Dumpling House', '12 Sample Street'), place('Example Coffee Bar', '40 Sample Avenue')])}[/MEETUP_PLACES]` })
        await alex.reload()
        await alex.getByText('Example Dumpling House').waitFor()
        assert(!(await alex.locator('main').innerText()).includes('MEETUP'))
        await shot(alex, '16-places')
    })

    await step('the 24-hour clock stops once both have written, and closes a chat where they didn’t', async () => {
        const saved = db.conversations[0]
        assert.equal(saved.timer_expires_at, null)
        const [a, b] = db.participants.filter(p => p.conversation_id === saved.id).map(p => p.user_id)
        const open = { ...saved, id: uid(950), user_ids_who_messaged: [], interested_user_ids: [], meetup_suggested: false, timer_expires_at: new Date(Date.now() + 36e5).toISOString() }
        db.conversations.push(open)
        db.participants.push(...[a, b].map(user_id => ({ conversation_id: open.id, user_id })))
        await alex.goto(`${APP}/dashboard?conversationId=${open.id}`)
        await alex.getByText(/hr left|min left/).waitFor() // under five hours: a countdown
        await alex.getByText('or this one closes').waitFor()
        open.timer_expires_at = new Date(Date.now() - 1000).toISOString()
        await alex.reload()
        await alex.getByText('didn’t both say hello in time').waitFor()
        assert.equal(open.is_active, false)
        assert.equal(saved.is_active, true)
        db.conversations.pop(); db.participants.splice(-2)
    })

    await step('every screen fits a small phone', async () => {
        await alex.setViewportSize({ width: 320, height: 568 })
        for (const path of ['/dashboard', '/dashboard/profile', `/dashboard?conversationId=${db.conversations[0].id}`]) {
            await alex.goto(APP + path)
            await alex.waitForTimeout(500)
            assert(await alex.evaluate(() => document.documentElement.scrollWidth <= innerWidth && [...document.querySelectorAll('.overflow-y-auto')].every(el => el.scrollWidth <= el.clientWidth)), `${path} is too wide`)
        }
        await alex.goto(`${APP}/dashboard/profile`)
        await alex.click('text=How you are')
        await alex.getByText('How are you, mostly?').waitFor()
        await alex.waitForTimeout(400)
        assert(await alex.evaluate(() => { const e = document.querySelector('.dial-screen'); return e.scrollHeight <= e.clientHeight }), 'the dials need scrolling')
        await shot(alex, '17-small-dials')
        await alex.click('role=button[name="Cancel"]')
        await alex.click('text=What friends say')
        await shot(alex, '18-small-badges')
        await alex.setViewportSize({ width: 1280, height: 800 })
        await alex.goto(`${APP}/dashboard`)
        await shot(alex, '19-computer')
        await alex.setViewportSize({ width: 390, height: 844 })
    })

    await step('someone can change their mind and stop a search', async () => {
        await alex.goto(`${APP}/dashboard`)
        await alex.click('role=button[name=/^A date/]')
        await alex.click('role=button[name="Women"]')
        await alex.click('role=button[name="Non-binary"]')
        await alex.click('button:has-text("Continue")')
        await alex.getByText('easy to be around').waitFor()
        assert.equal(db.profiles.find(p => p.id === ALEX).looking_for, 'date:women+nonbinary,friend,work')
        for (const text of ['kind', 'curious', 'around 30']) { await say(alex, text); await alex.waitForTimeout(900) }
        await alex.click('button:has-text("Sounds good")')
        await alex.getByText('Nobody I’d stand behind yet').waitFor() // Maya never said yes to dates
        await alex.click('button:has-text("Ask again")')
        await alex.getByText('Who would you like to meet?').waitFor()
        await shot(alex, '08-home')
    })

    await step('one person can practice the whole way through alone', async () => {
        await alex.goto(`${APP}/dashboard`)
        await alex.click('text=Add practice people')
        await alex.getByText('They say yes, write back').waitFor()
        await shot(alex, '20-practice')
        await alex.click('role=button[name="A friend"]')
        for (const text of ['drinks', 'food', 'talk']) { await say(alex, text); await alex.waitForTimeout(900) }
        await alex.click('button:has-text("Sounds good")')
        await until(() => db.conversations.length === 2, 'the practice person to say yes')
        const chat = db.conversations[1].id
        const partner = db.participants.find(p => p.conversation_id === chat && p.user_id !== ALEX).user_id
        assert.equal(db.profiles.find(p => p.id === partner).last_name, '(practice)', 'nobody real is asked while practicing')
        await alex.goto(`${APP}/dashboard?conversationId=${chat}`)
        await alex.waitForTimeout(600)
        await say(alex, 'hungry?')
        await until(() => db.messages.some(m => m.conversation_id === chat && m.sender_id === partner), 'the practice person to write back')
        await alex.reload()
        await alex.click('button:has-text("I would")')
        await until(() => db.messages.some(m => m.conversation_id === chat && m.content.startsWith('You both said')), 'Kintsu to say you both would') // no maps here, so no places

        await alex.goto(`${APP}/dashboard`)
        await alex.click('text=Have someone ask to meet me')
        await until(() => db.match_requests.some(r => r.matched_user_id === ALEX && r.status === 'pending_approval'), 'someone to ask')
        await alex.reload()
        await alex.getByText('would like to meet you').waitFor()
        await alex.click('text=Remove practice people')
        await alex.click('text=Yes, remove them')
        await alex.getByText('Add practice people').waitFor()
        assert(!db.profiles.some(p => p.last_name === '(practice)') && db.conversations.length === 1 && db.profiles.some(p => p.id === MAYA))
    })

    await step('a used-up email link explains itself instead of showing an error page', async () => {
        const page = await browser.newPage()
        await page.goto(`${APP}/auth/callback`)
        await page.getByText('That link has expired').waitFor()
    })
    await step('the browser reported no errors along the way', async () => assert.deepEqual([...new Set(problems)], []))
} catch (err) {
    results.push(false)
    console.error(err)
} finally {
    await browser?.close()
    backend.close()
    try { process.kill(-app.pid) } catch { }
}
console.log(`\n${results.filter(Boolean).length} of ${results.length} steps passed`)
process.exit(results.every(Boolean) ? 0 : 1)
