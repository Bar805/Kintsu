/**
 * Builds the click-through preview: the app's real screens and real logic in one page, with a made-up
 * database in the browser and the viewer's own Claude account as the AI.
 *
 *   node preview/build.mjs [output folder]
 */
import { build } from 'esbuild'
import fs from 'node:fs'
import path from 'node:path'
import postcss from 'postcss'
import tailwind from '@tailwindcss/postcss'

const root = path.resolve(import.meta.dirname, '..')
const out = path.resolve(process.argv[2] || path.join(root, 'out/preview'))
const shim = f => path.join(root, 'preview/shims', f)
const swaps = [
    [/^@supabase\/(ssr|supabase-js)$/, 'supabase.ts'], [/^next\/(link|navigation|server|cache|headers)$/, 'next.tsx'],
    [/^(@\/lib|\.)\/ai$/, 'ai.ts'], [/^(@\/lib|\.)\/prompt-loader$/, 'prompts.ts'],
]

const { outputFiles } = await build({
    entryPoints: [path.join(root, 'preview/main.tsx')], bundle: true, write: false, minify: true, format: 'iife', target: 'es2022', charset: 'utf8',
    jsx: 'automatic', loader: { '.md': 'text' }, logLevel: 'warning', absWorkingDir: root,
    define: {
        'process.env.NODE_ENV': '"production"', 'process.env.NEXT_PUBLIC_TRIO_USER_ID': '"00000000-0000-4000-8000-000000000255"',
        'process.env.NEXT_PUBLIC_SUPABASE_URL': '""', 'process.env.NEXT_PUBLIC_SUPABASE_ANON_KEY': '""', 'process.env.SUPABASE_SERVICE_ROLE_KEY': '""',
        'process.env.GOOGLE_API_KEY': '"example places only"', 'process.env': '{}',
    },
    plugins: [{
        name: 'preview',
        setup(b) {
            for (const [filter, file] of swaps) b.onResolve({ filter }, a => (a.importer.includes('/preview/shims/') || (a.path.startsWith('.') && !a.importer.includes('/lib/')) ? null : { path: shim(file) }))
            // Practice people normally exist only on your own computer. Here everyone is one.
            b.onLoad({ filter: /lib\/practice\.ts$/ }, a => ({ loader: 'ts', contents: fs.readFileSync(a.path, 'utf8').replace("process.env.NODE_ENV === 'development'", 'true') }))
            b.onLoad({ filter: /app\/actions\/profile\.ts$/ }, a => ({ loader: 'ts', contents: fs.readFileSync(a.path, 'utf8').replace('/storage/`)', '`)').replace("${process.env.NEXT_PUBLIC_SUPABASE_URL}`)", "data:image/`)") }))
        },
    }],
})

const font = fs.readFileSync(path.join(root, 'node_modules/@fontsource-variable/jost/files/jost-latin-wght-normal.woff2')).toString('base64')
const source = fs.readFileSync(path.join(root, 'app/globals.css'), 'utf8') + fs.readFileSync(path.join(root, 'preview/preview.css'), 'utf8')
const { css } = await postcss([tailwind({ base: root, optimize: true })]).process(source, { from: path.join(root, 'app/globals.css') })

fs.mkdirSync(out, { recursive: true })
fs.writeFileSync(path.join(out, 'index.html'), `<!DOCTYPE html>
<html lang="en"><head><meta charset="utf-8"><title>Kintsu, to click through</title>
<meta name="claude:search" content="A working preview of the Kintsu introductions app, for trying every screen and leaving comments. A phone in the middle and a list of screens beside it: joining, being introduced, chatting and your profile. Warm Bauhaus and 70s colors.">
<meta name="viewport" content="width=device-width,initial-scale=1">
<style>@font-face{font-family:"Jost Variable";font-weight:100 900;font-display:swap;src:url(data:font/woff2;base64,${font}) format("woff2")}
${css}</style></head><body><div id="root"></div><script>${outputFiles[0].text.replaceAll('</script', '<\\/script')}</script></body></html>`)
console.log('Built', path.join(out, 'index.html'), Math.round(fs.statSync(path.join(out, 'index.html')).size / 1024), 'KB')
