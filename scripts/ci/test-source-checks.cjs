/* eslint-disable @typescript-eslint/no-require-imports -- Shared by scope and the standalone source audits. */
const assert = require('node:assert/strict')
const { readFileSync } = require('node:fs')
const path = require('node:path')
const ts = require('typescript')

const designEntrypoints =
  'apps/asyra-design/__tests__/test-entrypoints.test.mjs'
const fixtureHarness = 'scripts/__tests__/app-update-fixtures.test.mjs'

function checkHandoff(file, text) {
  assert.doesNotMatch(
    text,
    /flow[-_ ]?inspector|inspector[-_ ]flow|conversation-scope\.mjs|verify-conversation\.mjs|plan-flow-documents/i,
    file
  )
}

function checkFixtureLimits(harness) {
  assert.match(
    harness,
    /command === 'test'\s*\? \['--testTimeout=0', '--hookTimeout=0'\]\s*: \[\]/,
    fixtureHarness
  )
  assert.match(harness, /fixture,\s*command,\s*\.\.\.options/, fixtureHarness)
}

function checkDeadline(source) {
  const file = source.fileName
  const timed = []

  function inspect(node) {
    if (ts.isCallExpression(node)) {
      const name = node.expression.getText(source)

      const add = () =>
        timed.push(
          file +
            '#' +
            (source.getLineAndCharacterOfPosition(node.getStart(source)).line +
              1)
        )

      if (
        name === 'test.setTimeout' &&
        node.arguments[0]?.getText(source) !== '0'
      ) {
        add()
      }

      if (
        /^(?:test|it|describe|before|after|beforeEach|afterEach)(?:\.(?:skip|only|before|after|beforeEach|afterEach|describe|configure))*$/.test(
          name
        )
      ) {
        for (const arg of node.arguments) {
          if (ts.isNumericLiteral(arg) && Number(arg.text) > 0) {
            add()
          }

          if (!ts.isObjectLiteralExpression(arg)) {
            continue
          }

          if (
            arg.properties.some(
              (p) =>
                (p.name?.text ?? p.name?.getText(source)) === 'timeout' &&
                !['0', 'Infinity'].includes(p.initializer?.getText(source))
            )
          ) {
            add()
          }
        }
      }
    }

    ts.forEachChild(node, inspect)
  }

  inspect(source)
  assert.deepEqual(timed, [], 'Functional deadline - ' + timed.join(', '))
}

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

  assert.equal(tree.parseDiagnostics.length, 0, 'Invalid test syntax - ' + file)
  checkDeadline(tree)
  if (file === designEntrypoints) {
    checkHandoff(file, text)
  }

  if (file === fixtureHarness) {
    checkFixtureLimits(text)
  }
}

module.exports = {
  checkRevisionSource,
  checkDeadlines,
  checkTestSource,
  checkHandoff,
  checkFixtureLimits,
  designEntrypoints,
  fixtureHarness
}
