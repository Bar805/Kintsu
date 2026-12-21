// Plays through the whole app the way two real people would. Run with: npm run test:e2e
import { spawn } from 'node:child_process'
import assert from 'node:assert/strict'
import { chromium } from 'playwright'
import { HOST, startFakeBackend, uid } from './fake-backend.mjs'

const APP = 'http://localhost:3100'
const BACKEND = 54990
const ALEX = uid(1), MAYA = uid(2)
const person = (id, first_name, extra) => ({ id, first_name, last_name: 'T', age: 28, gender: 'Female', avatar_url: '', identity_chips: ['Foodie'], sliders: { social_battery: 80 }, ...extra })
const db = {
    logins: { 'alex@test.com': ALEX, 'maya@test.com': MAYA, 'new@test.com': uid(3) },
    profiles: [person(ALEX, 'Alex'), person(MAYA, 'Maya'), person(HOST, 'Trio', { age: 99 }), person(uid(3), '', { age: null, identity_chips: [] })],
    participants: [], conversations: [], messages: [], match_requests: [], trio_thoughts: [], interest_saliency: [],
}

// The stand-in AI. `mood` lets a step make it misbehave.
let mood = 'normal'
const ai = async ({ generationConfig, system_instruction }) => {
    if (mood === 'down') return 503
    const wants = generationConfig.responseSchema || {}
    const fields = Object.keys(wants.properties || wants.items?.properties || {})
    if (fields.includes('enough')) return { reply: system_instruction.parts[0].text.includes('last reply') ? 'Someone funny who cooks. I will be in touch.' : 'What makes you laugh?', enough: false }
    if (fields.includes('candidate')) return { candidate: 1, matchReason: 'Both love food\nBoth are curious\nBoth are night owls', introMessage: 'Alex, Maya, you both take food seriously.' }
    if (fields.includes('suggestions')) return { suggestions: ['Best meal this year?', 'Do you cook?'] }
    if (fields.includes('score')) return [{ idea: 1, reasoning: 'good', score: 5 }]
    if (fields.includes('message')) {
        await new Promise(r => setTimeout(r, 1500))
        return { message: mood === 'leaking' ? 'Score: 2, so I should stay silent {"speak": false}' : 'Maya, ask Alex about the dumplings.' }
    }
    if (wants.type === 'ARRAY') return [{ category: 'shared_interest', content: 'BACKSTAGE they both like food' }]
    return { category: 'connection', content: 'BACKSTAGE hype them' }
}

const results = []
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
        SUPABASE_SERVICE_ROLE_KEY: 'service', GOOGLE_API_KEY: 'fake', GEMINI_URL: `http://127.0.0.1:${BACKEND}/gemini`, NEXT_PUBLIC_TRIO_USER_ID: HOST, COGNITIVE_MODE: '',
    },
})
let browser
try {
    await until(() => fetch(APP).then(r => r.ok, () => false), 'the app to start', 90000)
    browser = await chromium.launch({ executablePath: process.env.CHROME_PATH || undefined, args: ['--no-sandbox'] })
    const signIn = async email => {
        const page = await (await browser.newContext({ viewport: { width: 390, height: 844 } })).newPage()
        page.setDefaultTimeout(20000)
        await page.goto(APP)
        await page.waitForTimeout(1500)
        await page.fill('input[type=email]', email)
        await page.fill('input[type=password]', 'password')
        await page.click('button[type=submit]')
        await page.waitForURL('**/dashboard**')
        return page
    }
    const say = async (page, text) => {
        await page.fill('input[placeholder="Type a message..."]', text)
        await page.keyboard.press('Enter')
    }
    const alex = await signIn('alex@test.com')
    const maya = await signIn('maya@test.com')
    const people = () => db.messages.filter(m => !m.is_ai_generated)
    const hostLines = () => db.messages.filter(m => m.is_ai_generated).map(m => m.content)

    await step('sign-up works from start to finish, and turns away anyone under 18', async () => {
        const page = await signIn('new@test.com')
        await page.waitForURL('**/profile')
        const names = page.locator('input[type=text]')
        await names.nth(0).fill('Kid'); await names.nth(1).fill('T')
        await page.selectOption('select', 'Other')
        await page.fill('input[type=number]', '16')
        assert(await page.locator('button:has-text("Continue")').isDisabled())
        await page.fill('input[type=number]', '18')
        assert(await page.locator('button:has-text("Continue")').isEnabled())

        // ...and an adult can go all the way through
        await names.nth(0).fill('Noa')
        await page.click('button:has-text("Continue")')
        await page.getByText('Your Vibe').waitFor()
        await page.click('button:has-text("Continue")')
        await page.click('text=Night Owl')
        await page.click('button:has-text("Continue")')
        await page.click('button:has-text("Save Profile")')
        await page.getByText('Request Connection').waitFor()
        const saved = db.profiles.find(p => p.id === uid(3))
        assert.deepEqual([saved.first_name, saved.age, saved.identity_chips], ['Noa', 18, ['Night Owl']])
        db.profiles.splice(db.profiles.indexOf(saved), 1) // keep her out of the next steps
    })

    await step('an AI outage in the interview gives the words back', async () => {
        await alex.click('text=Request Connection')
        mood = 'down'
        await say(alex, 'someone funny')
        await until(async () => await alex.inputValue('input[placeholder="Type a message..."]') === 'someone funny', 'the text to come back')
        mood = 'normal'
    })

    await step('an unfinished interview is still there after leaving', async () => {
        await alex.keyboard.press('Enter')
        await alex.getByText('What makes you laugh?').waitFor()
        await alex.reload()
        await alex.click('text=Request Connection')
        await alex.getByText('someone funny').waitFor()
        await alex.getByText('What makes you laugh?').waitFor()
    })

    await step('the interview ends by itself and finds a match', async () => {
        await say(alex, 'dry humour')
        await alex.getByText('What makes you laugh?').nth(1).waitFor()
        await say(alex, 'and cooks')
        await alex.getByText('I will be in touch').waitFor()
        await until(() => db.match_requests[0].status === 'pending_approval', 'a match')
        assert.equal(db.match_requests.length, 1)
        assert.equal(db.match_requests[0].matched_user_id, MAYA)
    })

    await step('the other person accepts, and the host introduces them', async () => {
        await maya.reload()
        await maya.click('text=Match Found')
        await maya.getByText('Both love food').waitFor()
        await maya.click('text=Let\'s chat')
        await maya.getByText('you both take food seriously').waitFor()
        await maya.getByText('Best meal this year?').waitFor() // icebreakers show up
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

    await step('backstage text never reaches the chat', async () => {
        mood = 'leaking'
        const before = db.trio_thoughts.length
        for (const [page, text] of [[maya, 'a'], [alex, 'b'], [maya, 'c'], [alex, 'd']]) { await say(page, text); await page.waitForTimeout(600) }
        await until(() => db.trio_thoughts.length > before, 'the host to consider speaking')
        await new Promise(r => setTimeout(r, 5000))
        assert.equal(hostLines().length, 2)
        assert(!hostLines().join().includes('BACKSTAGE'))
        mood = 'normal'
    })

    await step('a used-up email link explains itself instead of showing an error page', async () => {
        const page = await browser.newPage()
        await page.goto(`${APP}/auth/callback`)
        await page.getByText('That link has expired').waitFor()
    })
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
