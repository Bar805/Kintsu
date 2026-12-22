export interface Line { id: string; who: string; text: string; host: boolean }
export interface Thought { after: string; moment: string; idea: string; score: number; why: string; said: boolean }
export interface Conversation { name: string; hope: string; round: number; lines: Line[]; thoughts: Thought[]; errors: string[] }

const esc = (s: string) => s.replace(/[&<>"]/g, c => `&#${c.charCodeAt(0)};`)

export function report(chats: Conversation[], note: string): string {
    const spoke = (c: Conversation) => c.lines.slice(1).filter(l => l.host).length
    return `<!doctype html><html lang="en"><meta charset="utf-8"><meta name="viewport" content="width=device-width"><title>Kintsu test conversations</title>
<style>
body{background:#EFE4D0;color:#38211A;font:17px/1.45 Jost,Futura,"Century Gothic",sans-serif;max-width:720px;margin:0 auto;padding:32px 20px 80px}
h1{font-size:34px;line-height:1.1;margin:0 0 8px}h2{font-size:25px;margin:56px 0 0}a{color:inherit}
table{border-collapse:collapse;width:100%;margin:24px 0}td,th{text-align:left;padding:9px 8px 9px 0;border-bottom:1px solid #38211a33;vertical-align:top}
.line{margin:7px 0;max-width:80%;width:fit-content;background:#fff;border-radius:8px;padding:9px 14px}.b{margin-left:auto;background:#E3D3B8}
.host{max-width:none;width:auto;background:#1B5658;color:#fff;margin:16px 0}.who{font-size:14px;opacity:.75;display:block}
details{margin:5px 0 12px;font-size:15px}summary{cursor:pointer;padding:6px 0}li{margin:7px 0}.err{background:#BF4720;color:#fff;padding:9px 14px;border-radius:8px}
</style>
<h1>Kintsu test conversations</h1><p>Two bots talking, with the real Kintsu listening. ${esc(note)}</p>
<table><tr><th>Situation</th><th>What we hope for</th><th>Times it spoke</th></tr>
${chats.map((c, i) => `<tr><td><a href="#c${i}">${esc(c.name)}${c.round > 1 ? ` (${c.round})` : ''}</a></td><td>${esc(c.hope)}</td><td>${spoke(c)} in ${c.lines.filter(l => !l.host).length} messages</td></tr>`).join('\n')}</table>
${chats.map((c, i) => {
        const first = c.lines.find(l => !l.host)?.who
        return `<h2 id="c${i}">${esc(c.name)}${c.round > 1 ? ` (${c.round})` : ''}</h2><p>We hope: ${esc(c.hope)}</p>
${c.errors.map(e => `<p class="err">${esc(e)}</p>`).join('')}
${c.lines.map(l => {
            const held = c.thoughts.filter(t => t.after === l.id)
            const said = held.some(t => t.said)
            return `<div class="line ${l.host ? 'host' : l.who === first ? '' : 'b'}" dir="auto"><span class="who">${esc(l.who)}</span>${esc(l.text)}</div>` +
                (held.length ? `<details><summary>${said ? 'Why Kintsu spoke here' : 'Kintsu thought about speaking, and didn’t'}</summary><ul>${held.map(t => `<li><b>${esc(t.moment.replace('_', ' '))}, worth ${t.score} of 5.</b> ${esc(t.idea)}<br>${esc(t.why || '').replace(/\n/g, '<br>')}</li>`).join('')}</ul></details>` : '')
        }).join('\n')}`
    }).join('\n')}</html>`
}
