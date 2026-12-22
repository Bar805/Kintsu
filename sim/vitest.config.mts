import path from 'node:path'
import { defineConfig } from 'vitest/config'

// Borrowed only because it can run the app's own code outside the app. These are conversations, not pass/fail tests.
export default defineConfig({
    resolve: { alias: { '@': path.resolve(__dirname, '..') } },
    test: { include: ['sim/run.ts'], environment: 'node', testTimeout: 3 * 60 * 60 * 1000, disableConsoleIntercept: true, reporters: ['./sim/quiet-reporter.mjs'] },
})
