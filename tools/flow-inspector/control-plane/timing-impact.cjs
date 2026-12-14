/* eslint-disable @typescript-eslint/no-require-imports */
const { isDeepStrictEqual: same } = require('node:util')

// A functional clock belongs to the runner. Reject changes to selectors,
// skip conditions, assertions, fixtures, subprocess limits and server budgets.
function timingOnly(file, before, after) {
  if (!before || !after || before === after) {
    return false
  }

  const spec = /\.(?:test|spec|browser-test)\.[cm]?[jt]sx?$/.test(file)
  const playwright = /\bplaywright(?:\.[\w-]+)?\.config\.[cm]?[jt]s$/.test(file)
  const vitest = /\bvitest(?:\.\w+)?\.config\.[cm]?[jt]s$/.test(file)

  if (!spec && !playwright && !vitest) {
    return false
  }

  const ts = require('typescript')
  const source = ts.createSourceFile(file, before, ts.ScriptTarget.Latest, true)

  if (source.parseDiagnostics.length) {
    return false
  }

  const changes = []

  const replace = (node, value) =>
    changes.push([node.getStart(source), node.end, value])

  function visit(node) {
    if (ts.isCallExpression(node)) {
      const name = node.expression.getText(source)

      if (spec && name === 'test.setTimeout' && node.arguments.length === 1) {
        const arg = node.arguments[0]

        if (
          ts.isNumericLiteral(arg) ||
          (ts.isConditionalExpression(arg) &&
            ts.isNumericLiteral(arg.whenTrue) &&
            ts.isNumericLiteral(arg.whenFalse) &&
            ts.isPropertyAccessExpression(arg.condition))
        ) {
          replace(arg, '0')
        }
      }

      if (
        spec &&
        /^(?:test|it|before|after|beforeEach|afterEach)$/.test(name)
      ) {
        for (const [i, arg] of node.arguments.entries()) {
          if (!i) {
            continue
          }

          if (ts.isNumericLiteral(arg) && i === node.arguments.length - 1) {
            replace(arg, '0')
          }

          if (
            ts.isObjectLiteralExpression(arg) &&
            arg.properties.length === 1
          ) {
            const property = arg.properties[0]

            if (
              property.name?.getText(source) === 'timeout' &&
              property.initializer &&
              ts.isNumericLiteral(property.initializer)
            ) {
              replace(
                arg,
                before.includes('node:test')
                  ? '{ timeout: Infinity }'
                  : '{ timeout: 0 }'
              )
            }
          }
        }
      }
    }

    ts.forEachChild(node, visit)
  }

  if (spec) {
    visit(source)
  }

  if (playwright || vitest) {
    for (const s of source.statements) {
      if (!ts.isExportAssignment(s)) {
        continue
      }

      const config =
        ts.isCallExpression(s.expression) &&
        s.expression.expression.getText(source) === 'defineConfig'
          ? s.expression.arguments[0]
          : s.expression

      if (!config || !ts.isObjectLiteralExpression(config)) {
        continue
      }

      const property = config.properties.find(
        (p) => p.name?.getText(source) === (playwright ? 'timeout' : 'test')
      )

      if (playwright) {
        if (!property) {
          changes.push([
            config.getStart(source) + 1,
            config.getStart(source) + 1,
            '\n  timeout: 0,'
          ])
        } else if (
          property.initializer &&
          ts.isNumericLiteral(property.initializer)
        ) {
          replace(property.initializer, '0')
        }
      }

      if (
        vitest &&
        property?.initializer &&
        ts.isObjectLiteralExpression(property.initializer)
      ) {
        const start = property.initializer.getStart(source) + 1

        changes.push([
          start,
          start,
          '\n    testTimeout: 0,\n    hookTimeout: 0,'
        ])
      }

      if (vitest && !config.properties.length) {
        replace(config, '{ test: { testTimeout: 0, hookTimeout: 0 } }')
      }
    }
  }

  let expected = before

  for (const [a, b, r] of changes.sort(([a], [b]) => b - a)) {
    expected = expected.slice(0, a) + r + expected.slice(b)
  }

  return changes.length > 0 && expected === after
}

// Changes to the shared test inventory may add checks but must preserve
// every existing dependency, command, test and routing rule.
function additionalChecks(file, before, after, oldManifest, newManifest) {
  if (!before || !after) {
    return false
  }

  const prior = JSON.parse(before)
  const next = JSON.parse(after)

  if (file === 'docs/public/generated/source-map.json') {
    if (!additionalChecks('package.json', oldManifest, newManifest)) {
      return false
    }

    const { createHash } = require('node:crypto')

    const sha = (value) => createHash('sha256').update(value).digest('hex')

    const from = sha(oldManifest)
    const to = sha(newManifest)

    if (from === to || before.replaceAll(from, to) !== after) {
      return false
    }

    let count = 0

    for (const page of prior.pages) {
      for (const source of page.sources) {
        if (source.path !== 'package.json') {
          continue
        }

        if (source.sha256 !== from) {
          return false
        }

        source.sha256 = to
        count++
      }
    }

    return count > 0 && same(prior, next)
  }

  if (file === 'package.json') {
    const command = next.scripts['test:scripts']
    const old = prior.scripts['test:scripts']

    if (!command || !old) {
      return false
    }

    next.scripts['test:scripts'] = old
    const words = old.split(' ')

    if (words[0] !== 'node' || words[1] !== '--test') {
      return false
    }

    let index = 0
    let count = 0

    for (const word of command.split(' ')) {
      if (word === words[index]) {
        index++
      } else if (
        index >= 2 &&
        testPath(word) &&
        !words.includes(word) &&
        (index === 2 || testPath(words[index - 1]))
      ) {
        count++
      } else {
        return false
      }
    }

    return index === words.length && count > 0 && same(prior, next)
  }

  if (file !== 'scripts/ci-relationships.json') {
    return false
  }

  const added = next.registeredScriptTests.filter(
    (f) => !prior.registeredScriptTests.includes(f)
  )

  if (!added.length || !added.every(testPath)) {
    return false
  }

  next.registeredScriptTests = next.registeredScriptTests.filter(
    (f) => !added.includes(f)
  )
  for (const [id, group] of Object.entries(next.repositoryScriptGroups)) {
    if (
      !Object.hasOwn(prior.repositoryScriptGroups, id) &&
      group.tests.length &&
      group.tests.every((f) => added.includes(f)) &&
      group.patterns.every(
        (p) => testPath(p) || /\/(?:vitest|playwright)\.config\.ts$/.test(p)
      )
    ) {
      Reflect.deleteProperty(next.repositoryScriptGroups, id)
    }
  }

  return same(prior, next)
}

function testPath(name) {
  return /^[\w/-]+\/__tests__\/[\w-]+\.test\.[cm]js$/.test(name)
}

module.exports = { timingOnly, additionalChecks }
