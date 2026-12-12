import { readFileSync, readdirSync } from 'node:fs'
import { fileURLToPath } from 'node:url'
import { describe, expect, it } from 'vitest'

const source = fileURLToPath(new URL('../', import.meta.url))

describe('App Framework integration ownership', () => {
  it('Feature modules define behavior and delegate runtime access to common APIs', () => {
    const violations = readdirSync(source)
      .filter((name) => name.endsWith('.ts'))
      .flatMap((name) => {
        const text = readFileSync(`${source}/${name}`, 'utf8')

        return [...text.matchAll(/\bcore\.(\w+)/g)]
          .filter((match) => match[1] !== 'defineFeature')
          .map((match) => `${name}: core.${match[1]}`)
      })

    expect(violations).toEqual([])
  })

  it('UI modules use common APIs instead of the raw Core runtime', () => {
    const ui = fileURLToPath(new URL('../../ui/', import.meta.url))
    const violations = readdirSync(ui)
      .filter((name) => /\.(ts|tsx)$/.test(name))
      .filter((name) => {
        const text = readFileSync(`${ui}/${name}`, 'utf8')

        return /runtime\.(?:core|ui|model)\b|\{[^}\n]*\b(?:core|model)\b[^}\n]*\}\s*=\s*runtime/.test(
          text
        )
      })

    expect(violations).toEqual([])
  })
})
