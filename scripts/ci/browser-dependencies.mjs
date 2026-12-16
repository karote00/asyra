import path from 'node:path'
import fs from 'node:fs'
import ts from 'typescript'
import { projectResolver } from './operations/resolve.mjs'
import { workspaceProviders } from './operations/providers.mjs'
import { readImports } from './operations/module-imports.mjs'
import { testCadence } from '../ci-cadence.mjs'
import { matchesPattern } from './browser-inputs.mjs'

export function selectUpstreamBrowserProofs(
  directory,
  inputs,
  files,
  root,
  registered,
  contract = testCadence.isolatedBrowserProofs?.[directory]
) {
  if (!contract || !inputs.length) {
    return null
  }

  const invalid = (message) => {
    throw new Error(message + ' - ' + directory)
  }

  const inventory = contract.inventoryRoots.flatMap((relative) => {
    const base = path.join(root, directory, relative)

    if (!fs.existsSync(base)) {
      return []
    }

    return fs
      .readdirSync(base, { recursive: true, withFileTypes: true })
      .filter((entry) => entry.isFile())
      .map((entry) =>
        path
          .relative(
            path.join(root, directory),
            path.join(entry.parentPath, entry.name)
          )
          .split(path.sep)
          .join('/')
      )
  })
  const specs = inventory.filter(
    (file) =>
      /\.(?:spec|test)\.[cm]?[jt]sx?$/.test(file) &&
      (file.startsWith('e2e/') || file.endsWith('.browser.spec.ts'))
  )

  if (
    contract.groups.some((group) =>
      group.sourcePatterns.some(
        (pattern) =>
          !inventory.some((file) => matchesPattern(file, pattern).matched)
      )
    )
  ) {
    return invalid('Unresolved browser proof mapping')
  }

  const targets = contract.groups.flatMap((group) => {
    const sources = inventory.filter(
      (file) =>
        /\.[cm]?[jt]sx?$/.test(file) &&
        (!file.includes('/__tests__/') ||
          group.sourcePatterns.includes(file)) &&
        group.sourcePatterns.some(
          (pattern) => matchesPattern(file, pattern).matched
        )
    )

    return specs
      .filter((file) =>
        group.proofPatterns.some(
          (pattern) => matchesPattern(file, pattern).matched
        )
      )
      .map((file) => ({ file, inputs: sources }))
  })

  if (
    !targets.length ||
    targets.some(({ inputs }) => !inputs.length) ||
    new Set(targets.map(({ file }) => file)).size !== targets.length
  ) {
    return invalid('Unresolved browser proof mapping')
  }

  const proofs = targets.map(({ file }) => file)
  const included = new Set(inputs)

  const read = (file) => fs.readFileSync(path.join(root, file), 'utf8')

  const providers = workspaceProviders(files, read)
  const { project, resolve } = projectResolver(
    files,
    read,
    providers,
    () => false
  )
  const back = new Map()
  const seen = new Set()

  function visit(file) {
    if (seen.has(file) || !/\.[cm]?[jt]sx?$/.test(file)) {
      return
    }

    seen.add(file)
    const absolute = path.join(root, file)
    const tree = ts.createSourceFile(
      absolute,
      read(file),
      ts.ScriptTarget.Latest,
      true
    )
    const parsed = readImports(ts, absolute, true, tree)

    if (parsed.uncertain) {
      if (!parsed.expressions.length) {
        invalid('Unresolved import in ' + file)
      }

      for (const specifier of injectedModules(tree, parsed.expressions)) {
        const target = resolve(file, specifier, undefined, directory)

        if (!target.file) {
          invalid('Unresolved browser module ' + specifier + ' in ' + file)
        }

        if (!back.has(target.file)) {
          back.set(target.file, new Set())
        }

        back.get(target.file).add(file)
        visit(target.file)
      }
    }

    for (const [name, typeOnly] of parsed.specifiers) {
      if (typeOnly) {
        continue
      }

      const value = resolve(file, name, project(path.dirname(file)))

      if (value.external) {
        continue
      }

      if (!value.file) {
        invalid('Unresolved ' + name + ' in ' + file)
      }

      if (!back.has(value.file)) {
        back.set(value.file, new Set())
      }

      back.get(value.file).add(file)
      visit(value.file)
    }
  }

  for (const target of targets) {
    for (const member of [target.file, ...target.inputs]) {
      visit(directory + '/' + member)
    }
  }

  for (const file of included) {
    for (const next of back.get(file) ?? []) {
      included.add(next)
    }
  }

  const actual = targets.filter((target) =>
    [target.file, ...target.inputs].some((file) =>
      included.has(directory + '/' + file)
    )
  )
  const unknown = specs.filter(
    (file) => !proofs.includes(file) && !registered.has(file)
  )

  if (unknown.length) {
    return invalid('Unregistered browser proof: ' + unknown.join(', '))
  }

  return {
    inputs: actual.map(({ file }) => directory + '/' + file).sort(),
    source: inputs.join(', '),
    reason: 'isolated-browser-dependency'
  }
}

// Playwright serializes the second argument of page.evaluate into its page.
// Resolve imports bound to that argument or an enclosing literal constant.
export function injectedModules(tree, expressions) {
  const modules = []

  function resolveArgument(ref) {
    if (!ts.isIdentifier(ref)) {
      return
    }

    for (let node = ref.parent; node; node = node.parent) {
      if (ts.isBlock(node) || ts.isSourceFile(node)) {
        for (const row of node.statements) {
          if (row.pos >= ref.pos || !ts.isVariableStatement(row)) {
            continue
          }

          for (const binding of row.declarationList.declarations) {
            if (binding.name.getText(tree) === ref.text) {
              if (!(row.declarationList.flags & ts.NodeFlags.Const)) {
                return
              }

              return binding.initializer
            }
          }
        }
      }

      if (ts.isFunctionLike(node) && node.parameters.length) {
        const [parameter] = node.parameters
        const call = node.parent

        if (
          !ts.isCallExpression(call) ||
          !call.expression.getText(tree).endsWith('.evaluate')
        ) {
          return
        }

        const argument = call.arguments[1]

        if (!argument) {
          return
        }

        if (parameter.name.getText(tree) === ref.text) {
          return argument
        }

        if (
          ts.isObjectBindingPattern(parameter.name) &&
          ts.isObjectLiteralExpression(argument)
        ) {
          const key = parameter.name.elements.find(
            (f) => f.name.getText(tree) === ref.text
          )

          if (key) {
            const original = key.propertyName?.getText(tree) ?? ref.text
            const member = argument.properties.find(
              (p) => p.name?.getText(tree) === original
            )

            return member?.initializer
          }
        }

        return
      }
    }
  }

  function visit(node) {
    if (
      ts.isCallExpression(node) &&
      node.expression.kind === ts.SyntaxKind.ImportKeyword
    ) {
      const [ref] = node.arguments

      if (ref && !ts.isStringLiteralLike(ref)) {
        const target = resolveArgument(ref)

        if (
          !target ||
          !ts.isStringLiteralLike(target) ||
          !target.text.startsWith('/src/')
        ) {
          throw Error(
            'Unresolved browser import ' +
              ref.getText(tree) +
              ' in ' +
              tree.fileName
          )
        }

        modules.push(target.text)
      }
    }

    ts.forEachChild(node, visit)
  }

  visit(tree)
  if (modules.length !== expressions.length) {
    throw Error('Incomplete dynamic imports - ' + tree.fileName)
  }

  return modules
}
