/* eslint-disable @typescript-eslint/no-require-imports */
const assert = require('node:assert/strict')
const { existsSync, readFileSync } = require('node:fs')
const path = require('node:path')
const { checkDeadlines } = require('../ci/test-source-checks.cjs')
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

function checkHosting(files) {
  for (const file of new Set(files)) {
    if (/^create-app\/[^/]+\/template\//.test(file)) {
      continue
    }

    if (!existsSync(path.join(root, file))) {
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
      const policy = JSON.parse(read(file))

      assert.deepEqual(
        policy.repositoryScriptGroups.retiredHostingInputs.patterns,
        ['vercel.json', '.vercelignore']
      )
      delete policy.repositoryScriptGroups.retiredHostingInputs
      assert.doesNotMatch(JSON.stringify(policy), /vercel/i)
    } else {
      assert.doesNotMatch(read(file), /vercel|npx skills (?:add|update)/i, file)
    }
  }
}

module.exports = { checkDeadlines, checkBrowserDefaults, checkHosting }
