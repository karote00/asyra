import assert from 'node:assert/strict'
import { checkDeployment } from '../naming/text.mjs'
import { checkDeadline } from '../operations/timing.mjs'
import { readFileSync } from 'node:fs'
import ts from 'typescript'
import path from 'node:path'

const root = path.resolve(import.meta.dirname, '../../..')

const read = (file) => readFileSync(path.join(root, file), 'utf8')

export function checkDeadlines(files) {
  for (const file of files) {
    if (/\.(?:test|spec|browser-test|cases)\.[cm]?[jt]sx?$/.test(file)) {
      const tree = ts.createSourceFile(
        file,
        read(file),
        ts.ScriptTarget.Latest,
        false
      )

      assert.equal(
        tree.parseDiagnostics.length,
        0,
        'Invalid source syntax - ' + file
      )
      checkDeadline(tree)
    }
  }
}

export function checkBrowserDefaults(files) {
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

export function checkHosting(files) {
  for (const file of new Set(files)) {
    checkDeployment(file, read)
  }
}
