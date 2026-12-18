import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import path from 'node:path'

export const isRetainedEvidence = (file, bytes, retained) =>
  /^fixtures\/app-update-text-(consumer|subsequent|cross-version)\/evidence\//.test(
    file
  ) && retained[file] === createHash('sha256').update(bytes).digest('hex')

export function checkHomePaths(files, read, retained) {
  return files.filter((file) => {
    const bytes = read(file)

    if (bytes.subarray(0, 8000).includes(0)) {
      return false
    }

    return (
      /\/Users\/[^/]+|\/home\/[^/]+|[A-Za-z]:\\Users\\[^\\]+/.test(
        bytes.toString()
      ) && !isRetainedEvidence(file, bytes, retained)
    )
  })
}

export function repositoryTextViolations(files, read) {
  const invalid = []

  for (const file of files) {
    const code =
      /^(?:scripts|packages)\/.*\.(?:cjs|mjs|js|tsx?)$/.test(file) &&
      !file.endsWith('debug-global-boundary.test.mjs')
    const copy =
      /^readme(?:\.[^.]+)?$/i.test(path.basename(file)) ||
      file.startsWith('docs/public/')

    if (!code && !copy) {
      continue
    }

    const text = read(file)

    if (
      (code && /__[A-Z][A-Za-z0-9_]*__/.test(text)) ||
      (copy && text.includes(String.fromCodePoint(0x2014)))
    ) {
      invalid.push(file)
    }
  }

  return invalid
}

// Match the retired provider without matching the rule's own literal.
const retiredHost = /[v]ercel/i

export function checkDeployment(file, read) {
  if (
    !(
      /^(?:apps|experiments|packages|create-app|scripts|\.github)\//.test(
        file
      ) ||
      [
        'README.md',
        'package.json',
        'docs/public/start/install-skill.md',
        'docs/ai/workflows/app-cloudflare.md'
      ].includes(file) ||
      !file.includes('/')
    ) ||
    /^create-app\/[^/]+\/template\//.test(file) ||
    /\/(__tests__|docs)\/|CHANGELOG\.md$|\.lock$|\.(png|jpg|jpeg|webp|svg|woff2?|pdf|zip)$/i.test(
      file
    )
  ) {
    return
  }

  assert.doesNotMatch(file, retiredHost, 'Retired deployment input - ' + file)
  if (/\.(?:[cm]?js|tsx?|json|ya?ml|md)$|(?:^|\/)\.env\.example$/.test(file)) {
    const text = read(file)

    assert.doesNotMatch(
      text,
      retiredHost,
      'Retired deployment provider - ' + file
    )
    assert.doesNotMatch(
      text,
      /npx skills (?:add|update)/i,
      'Retired deployment command - ' + file
    )
  }
}

export function checkHandoff(file, text) {
  assert.doesNotMatch(
    text,
    /flow[-_ ]?inspector|inspector[-_ ]flow|conversation-scope\.mjs|verify-conversation\.mjs|plan-flow-documents/i,
    'Retired workflow handoff - ' + file
  )
}

export function checkDelivery(file, text) {
  checkDeployment(file, () => text)
  if (
    /^(?:docs\/ai\/workflows\/[^/]+\.md|apps\/asyra-bim\/scripts\/verify-(?:app|creation|geometry)\.mjs|\.github\/workflows\/[^/]+\.ya?ml|apps\/asyra-design\/__tests__\/test-entrypoints\.test\.mjs)$/.test(
      file
    )
  ) {
    checkHandoff(file, text)
  }
}
