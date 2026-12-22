import fs from 'fs/promises'
import path from 'path'

/**
 * Load a prompt template from the prompts/cognitive-workflow directory
 * and substitute variables.
 *
 * @param filename - Name of the prompt file (e.g., 'host.md')
 * @param variables - Key-value pairs for variable substitution (e.g., { MESSAGES: '...' })
 * @returns The processed prompt with all {{VARIABLE}} placeholders replaced
 */
export async function loadPrompt(
  filename: string,
  variables: Record<string, string> = {}
): Promise<string> {
  try {
    // Read the prompt file
    const promptPath = path.join(process.cwd(), 'prompts', 'cognitive-workflow', filename)
    let promptContent = await fs.readFile(promptPath, 'utf-8')

    // Substitute all {{VARIABLE}} placeholders
    for (const [key, value] of Object.entries(variables)) {
      const placeholder = `{{${key}}}`
      promptContent = promptContent.replaceAll(placeholder, value)
    }

    return promptContent
  } catch (error) {
    console.error(`[prompt-loader] Error loading prompt ${filename}:`, error)
    throw new Error(`Failed to load prompt: ${filename}`)
  }
}
