/* eslint-disable @typescript-eslint/no-require-imports -- Shared by scope and the standalone source audits. */
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

const designEntrypoints =
  'apps/asyra-design/__tests__/test-entrypoints.test.mjs'

const { checkHandoff } = require('./naming/text.mjs')

const { checkDeadline, checkSyntax } = require('./operations/timing.mjs')

function checkDeadlines(files) {
  for (const file of files) {
    if (!/\.(?:test|spec|browser-test|cases)\.[cm]?[jt]sx?$/.test(file)) {
      continue
    }

    const text = readFileSync(path.resolve(__dirname, '../..', file), 'utf8')

    if (/timeout|,\s*[1-9][\d_]*\s*[,)]/i.test(text)) {
      checkDeadline(
        ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false)
      )
    }
  }
}

// Reuse the syntax tree already parsed while following executable links.
function checkRevisionSource(file, text) {
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false)

  assert.equal(
    tree.parseDiagnostics.length,
    0,
    'Invalid source syntax - ' + file
  )
  if (/\.(?:browser-test|cases)\.[cm]?[jt]sx?$/.test(file)) {
    checkDeadline(tree)
  }
}

function checkTestSource(tree) {
  const { fileName: file, text } = tree

  checkSyntax(tree)

  if (file === designEntrypoints) {
    checkHandoff(file, text)
  }
}

module.exports = {
  checkRevisionSource,
  checkDeadlines,
  checkTestSource,
  checkHandoff,
  designEntrypoints
}
