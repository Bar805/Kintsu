import checkIn from '../../prompts/cognitive-workflow/check-in.md'
import check from '../../prompts/cognitive-workflow/check.md'
import introduction from '../../prompts/cognitive-workflow/introduction.md'
import story from '../../prompts/cognitive-workflow/story.md'
import host from '../../prompts/cognitive-workflow/host.md'
const files: Record<string, string> = { 'check-in.md': checkIn, 'check.md': check, 'host.md': host, 'story.md': story, 'introduction.md': introduction }
export async function loadPrompt(name: string, variables: Record<string, string> = {}) {
    if (!files[name]) throw new Error(`The preview doesn't know the prompt ${name}. Add it to preview/shims/prompts.ts`)
    return Object.entries(variables).reduce((text, [k, v]) => text.replaceAll(`{{${k}}}`, v), files[name])
}
