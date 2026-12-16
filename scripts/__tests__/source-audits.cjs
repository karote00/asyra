/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require('node:assert/strict')
const { existsSync, readFileSync } = require('node:fs')
const path = require('node:path')
const {
  checkDeadlines,
  checkHandoff,
  checkRevisionSource
} = require('../ci/test-source-checks.cjs')
const root = path.resolve(__dirname, '../..')

const read = (file) => readFileSync(path.join(root, file), 'utf8')

function checkBrowserDefaults(files) {
  const missing = []

  for (const file of files) {
    if (
      /\bplaywright(?:\.[\w-]+)?\.config\.[cm]?[jt]s$/.test(file) ||
      file.endsWith('/performance.config.ts')
    ) {
      const text = read(file)

      if (
        !/^ {2}timeout: 0\b/m.test(text) &&
        !(
          /\.\.\.(?:ordinary(?:Config)?|base)\b|defineConfig\(config,/.test(
            text
          ) && !/^ {2}timeout:/m.test(text)
        )
      ) {
        missing.push(file)
      }
    }
  }

  assert.deepEqual(missing, [])
}

function checkHosting(files, load = read) {
  for (const file of new Set(files)) {
    if (/^create-app\/[^/]+\/template\//.test(file)) {
      continue
    }

    if (load === read && !existsSync(path.join(root, file))) {
      continue
    }

    if (
      /\/(__tests__|docs)\/|CHANGELOG\.md$|\.lock$|\.(png|jpg|jpeg|webp|svg|woff2?|pdf|zip)$/i.test(
        file
      )
    ) {
      continue
    }

    assert.doesNotMatch(file, /vercel/i)
    if (
      !/\.(?:[cm]?js|tsx?|json|ya?ml|md)$|(?:^|\/)\.env\.example$|\.gitignore$/.test(
        file
      )
    ) {
      continue
    }

    if (file === 'scripts/ci-relationships.json') {
      const policy = JSON.parse(load(file))

      assert.deepEqual(
        policy.repositoryScriptGroups.retiredHostingInputs.patterns,
        ['vercel.json', '.vercelignore']
      )
      delete policy.repositoryScriptGroups.retiredHostingInputs
      assert.doesNotMatch(JSON.stringify(policy), /vercel/i)
    } else {
      assert.doesNotMatch(load(file), /vercel|npx skills (?:add|update)/i, file)
    }
  }
}

// Apply the content part of each repository-wide contract to edited files.
// Membership and file modes are verified by the revision producer.
function reviewRevisionInputs(files, readFile = read) {
  const reviewed = []

  for (const file of files) {
    let text

    const load = () => (text ??= readFile(file))

    if (
      /^(?:apps|packages|create-app)\//.test(file) ||
      [
        'docs/public/start/install-skill.md',
        'docs/ai/workflows/app-cloudflare.md'
      ].includes(file)
    ) {
      checkHosting([file], load)
    }

    if (
      /^(?:docs\/ai\/workflows\/[^/]+\.md|apps\/asyra-bim\/scripts\/verify-(?:app|creation|geometry)\.mjs)$/.test(
        file
      )
    ) {
      checkHandoff(file, load())
    }

    if (
      /(?:^|\/)(?:tools|scripts|bin)\/|\.cases\.[cm]?[jt]sx?$/.test(file) &&
      /\.[cm]?[jt]sx?$/.test(file) &&
      !/\.(?:test|spec)\.[cm]?[jt]sx?$/.test(file)
    ) {
      checkRevisionSource(file, load())
    }

    reviewed.push(file)
  }

  return reviewed.sort()
}

module.exports = {
  reviewRevisionInputs,
  checkDeadlines,
  checkBrowserDefaults,
  checkHosting
}
