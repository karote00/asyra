import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import ts from 'typescript'
import { relativeImports } from '../test-impact.mjs'
import { forbiddenSource } from './source-test-policy.cjs'
import policy from '../ci-relationships.json' with { type: 'json' }

const { driverRoots, launcherRoots } =
  policy.repositoryScriptGroups.validationInventory

function checkDrivers(roots, read) {
  const queue = new Set(roots)
  const drivers = []

  for (const file of queue) {
    const source = read(file).text
    const { importedFiles } = ts.preProcessFile(source, true, true)

    for (const { fileName } of importedFiles) {
      if (
        /^(?:@playwright\/test|playwright(?:-core)?|puppeteer)(?:\/|$)/.test(
          fileName
        )
      ) {
        drivers.push(file)
      } else if (fileName.startsWith('.')) {
        const target = path.join(path.dirname(file), fileName)

        if (!target.endsWith('.json')) {
          queue.add(target)
        }
      }
    }
  }

  assert.deepEqual(drivers, [])
}

function checkLaunchers(roots, read) {
  const queue = new Set(roots)
  const violations = new Set()

  for (const file of queue) {
    const tree = read(file)

    const inspect = (node) => {
      if (ts.isCallExpression(node)) {
        const callee = node.expression.getText(tree).split('.').at(-1)

        if (
          (callee === 'resolve' || callee === 'require') &&
          node.arguments.some(
            (arg) =>
              ts.isStringLiteralLike(arg) &&
              /^(?:@playwright\/test|playwright)\/cli/.test(arg.text)
          )
        ) {
          violations.add(file)
        }

        if (
          /^(?:execFile|exec|spawn|fork)(?:Sync)?$/.test(callee) &&
          /run-(?:collaboration-)?e2e(?:-ci)?\.(?:sh|mjs)|['"]playwright['"]\s*,\s*['"]test['"]/.test(
            node.getText(tree)
          )
        ) {
          violations.add(file)
        }
      }

      ts.forEachChild(node, inspect)
    }

    inspect(tree)
    for (const specifier of relativeImports(file, tree)) {
      const target = path.join(path.dirname(file), specifier)

      if (/\.[cm]?[jt]sx?$/.test(target)) {
        queue.add(target)
      }
    }
  }

  assert.deepEqual([...violations].sort(), [])
}

// These two contracts include type references and CLI resolution in addition
// to ordinary executable imports. Only traverse their affected roots. Keep
// the parsed files for the caller's graph walk, never across revisions.
export function checkImportRoots(
  selected,
  read = (file) => fs.readFileSync(file, 'utf8')
) {
  const trees = new Map()

  const parse = (file) => {
    if (!trees.has(file)) {
      assert.ok(!forbiddenSource(file), 'Forbidden test dependency - ' + file)
      const text = read(file)

      assert.equal(typeof text, 'string', file)
      trees.set(
        file,
        ts.createSourceFile(file, text, ts.ScriptTarget.Latest, false)
      )
    }

    return trees.get(file)
  }

  checkDrivers(
    driverRoots.filter((f) => selected.has(f)),
    parse
  )
  checkLaunchers(
    launcherRoots.filter((f) => selected.has(f)),
    parse
  )

  return trees
}
