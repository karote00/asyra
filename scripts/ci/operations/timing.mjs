import assert from 'node:assert/strict'
import ts from 'typescript'

export function checkDeadline(source) {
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

const cases = /\.(?:test|spec|cases|browser-test)\.[cm]?[jt]sx?$/
export const configName = /\bvitest(?:\.\w+)?\.config\.[cm]?[jt]s$/
export const frozenConfig =
  /^fixtures\/app-update-text-(consumer|subsequent)\/vitest\.config\.ts$/

export function reviewedSource(file) {
  return (
    cases.test(file) ||
    configName.test(file) ||
    (/(?:^|\/)(?:tools|scripts|bin)\//.test(file) &&
      /\.[cm]?[jt]sx?$/.test(file))
  )
}

function property(object, key) {
  if (!object || !ts.isObjectLiteralExpression(object)) {
    return
  }

  let value

  for (const item of object.properties) {
    if (
      ts.isSpreadAssignment(item) ||
      (item.name && ts.isComputedPropertyName(item.name))
    ) {
      value = undefined
    } else if (item.name?.text === key) {
      value = ts.isPropertyAssignment(item) ? item.initializer : undefined
    }
  }

  return value
}

function checkDefaults(tree) {
  const assignments = tree.statements.filter(ts.isExportAssignment)
  let config = assignments.length === 1 && assignments[0].expression

  if (config && ts.isCallExpression(config)) {
    const name = config.expression.getText(tree)

    config =
      (name === 'defineConfig' && config.arguments.length === 1) ||
      (name === 'mergeConfig' && config.arguments.length === 2)
        ? config.arguments.at(-1)
        : undefined
  }

  const test = property(config, 'test')

  for (const key of ['testTimeout', 'hookTimeout']) {
    const value = property(test, key)

    assert.ok(
      value && ts.isNumericLiteral(value) && value.text === '0',
      'Invalid Vitest defaults - ' + tree.fileName + ' - ' + key
    )
  }
}

export function checkSyntax(tree) {
  const file = tree.fileName

  if (!reviewedSource(file)) {
    return
  }

  assert.equal(
    tree.parseDiagnostics.length,
    0,
    'Invalid source syntax - ' + file
  )
  if (cases.test(file)) {
    checkDeadline(tree)
  }

  if (configName.test(file) && !frozenConfig.test(file)) {
    checkDefaults(tree)
  }

  if (file === 'scripts/__tests__/app-update-fixtures.test.mjs') {
    let registered = false

    const inspect = (node) => {
      if (
        ts.isCallExpression(node) &&
        node.expression.getText(tree) === 'test'
      ) {
        registered = true
      }

      ts.forEachChild(node, inspect)
    }

    inspect(tree)
    assert.ok(registered, 'Missing fixture registration - ' + file)
  }
}
