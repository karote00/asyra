import { existsSync } from 'node:fs'
import { URL } from 'node:url'

// Playwright treats testMatch values as globs. Only literal, existing App
// specs may cross the process boundary into the CI configuration.
export function selectedBrowserFiles(inputs: unknown): string[] {
  if (!Array.isArray(inputs) || !inputs.length) {
    throw new Error('Empty BIM browser selection')
  }

  const files = new Set<string>()

  for (const input of inputs) {
    if (typeof input !== 'string') {
      throw new Error('Invalid BIM browser selection')
    }

    const file = input.replace(/^apps\/asyra-bim\//, '')

    if (
      !/^e2e\/[a-z0-9-]+\.spec\.ts$/.test(file) ||
      !existsSync(new URL(file, import.meta.url))
    ) {
      throw new Error('Invalid BIM browser selection ' + file)
    }

    if (files.has(file)) {
      throw new Error('Duplicate BIM browser selection ' + file)
    }

    files.add(file)
  }

  return [...files]
}
