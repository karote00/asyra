import { pathExpression } from './path-expression.mjs'
import { posix as path } from 'node:path'
import ts from 'typescript'

// Treat module URL paths and working-directory paths separately. Never infer
// filesystem access from a domain method such as indexedDB.open().
export function dataReads(file, tree) {
  const probes = []
  const declarationWrites = []
  const reads = new Set()
  const computedReads = new Set()
  const fsNames = new Set()
  const functions = new Map()
  const calls = new Map()
  const values = new Map()
  // This marker cannot occur in a valid OS path.
  const checkout = '/\0'

  function scope(node) {
    while (
      node &&
      !ts.isBlock(node) &&
      !ts.isSourceFile(node) &&
      !ts.isFunctionLike(node) &&
      !ts.isForOfStatement(node) &&
      !ts.isForStatement(node)
    ) {
      node = node.parent
    }

    return node
  }

  function binding(node) {
    for (let parent = node.parent; parent; parent = parent.parent) {
      const locals = values.get(parent)

      if (locals?.has(node.text)) {
        return locals.get(node.text)
      }

      if (
        ts.isFunctionLike(parent) &&
        parent.parameters.some((p) => p.name.getText(tree) === node.text)
      ) {
        return
      }
    }
  }

  const method = /^(?:open|openSync|readFile|readFileSync|createReadStream)$/

  const fsModule = (module) => /^(?:node:)?fs(?:\/promises)?$/.test(module)

  const text = (node) => node?.getText(tree)

  const callsOf = (name) => calls.get(name) ?? []

  function collect(node) {
    if (ts.isImportDeclaration(node) && fsModule(node.moduleSpecifier.text)) {
      const binding = node.importClause?.namedBindings

      if (node.importClause?.name) {
        fsNames.add(node.importClause.name.text)
      }

      if (binding && ts.isNamespaceImport(binding)) {
        fsNames.add(binding.name.text)
      }

      if (binding && ts.isNamedImports(binding)) {
        for (const item of binding.elements) {
          functions.set(item.name.text, (item.propertyName ?? item.name).text)
        }
      }
    }

    if (ts.isVariableDeclaration(node)) {
      const val = node.initializer

      if (ts.isIdentifier(node.name)) {
        const parent = scope(node)

        if (!values.has(parent)) {
          values.set(parent, new Map())
        }

        const locals = values.get(parent)

        locals.set(
          node.name.text,
          locals.has(node.name.text) ||
            !(node.parent.flags & ts.NodeFlags.Const)
            ? undefined
            : val
        )
      }

      if (
        val &&
        ts.isCallExpression(val) &&
        text(val.expression) === 'require' &&
        fsModule(val.arguments[0]?.text)
      ) {
        if (ts.isIdentifier(node.name)) {
          fsNames.add(node.name.text)
        }

        if (ts.isObjectBindingPattern(node.name)) {
          for (const field of node.name.elements) {
            functions.set(
              field.name.text,
              (field.propertyName ?? field.name).text
            )
          }
        }
      }
    }

    if (ts.isCallExpression(node)) {
      const name = text(node.expression)

      if (!calls.has(name)) {
        calls.set(name, [])
      }

      calls.get(name).push(node)
    }

    ts.forEachChild(node, collect)
  }

  collect(tree)

  const { resolve, moduleTargets } = pathExpression({
    file,
    tree,
    checkout,
    binding
  })
  const imports = []
  const setup = new Set()
  const unresolvedSetup = new Set()
  const runnerConfig = /(?:^|\/)vitest(?:\.[^/]+)?\.config\.[cm]?[jt]s$/.test(
    file
  )

  function visit(node, fn) {
    if (ts.isFunctionLike(node)) {
      fn = node
    }

    if (
      runnerConfig &&
      (ts.isPropertyAssignment(node) ||
        ts.isShorthandPropertyAssignment(node)) &&
      ['setupFiles', 'globalSetup'].includes(node.name.text)
    ) {
      const value = node.initializer ?? node.name
      const paths = ts.isArrayLiteralExpression(value)
        ? value.elements
        : [value]

      for (const arg of paths) {
        const options = moduleTargets(arg)

        if (!options.length) {
          unresolvedSetup.add(text(arg))
        }

        for (const name of options) {
          if (name.startsWith('/') || name.includes('\\')) {
            unresolvedSetup.add(name)
          } else {
            setup.add(name.startsWith('.') ? name : './' + name)
          }
        }
      }
    }

    if (ts.isCallExpression(node)) {
      const expression = text(node.expression)

      if (
        ['import', 'require'].includes(expression) &&
        node.arguments[0] &&
        !ts.isStringLiteralLike(node.arguments[0])
      ) {
        const arg = node.arguments[0]
        const choices = moduleTargets(arg)

        if (choices.length) {
          imports.push({ expression: text(arg), choices })
        }
      }

      const callee = node.expression
      const directCall = ts.isIdentifier(callee)
      let member = expression
      let receiver

      if (ts.isPropertyAccessExpression(callee)) {
        member = callee.name.text
        receiver = callee.expression
      } else if (
        ts.isElementAccessExpression(callee) &&
        ts.isStringLiteralLike(callee.argumentExpression)
      ) {
        member = callee.argumentExpression.text
        receiver = callee.expression
      }

      if (
        receiver &&
        ts.isPropertyAccessExpression(receiver) &&
        receiver.name.text === 'promises'
      ) {
        receiver = receiver.expression
      }

      const source = text(receiver)
      const command = directCall ? (functions.get(member) ?? member) : member
      const fsCall = directCall
        ? functions.has(member)
        : fsNames.has(source) || source === 'fs'

      if (fsCall && command === 'writeFile' && node.arguments.length >= 2) {
        const dest = node.arguments[0]

        if (
          ts.isCallExpression(dest) &&
          text(dest.expression) === 'path.join' &&
          dest.arguments.length === 2 &&
          text(dest.arguments[0]) === 'outDir'
        ) {
          const file = dest.arguments[1]

          if (ts.isStringLiteral(file) && /^[\w-]+\.d\.ts$/.test(file.text)) {
            declarationWrites.push(file.text)
          }
        }
      }

      let kind

      if (/^(?:exists|access)(Sync)?$/.test(command)) {
        kind = 'presence'
      } else if (/^(?:readdir|opendir)(Sync)?$/.test(command)) {
        kind = 'listing'
      } else if (
        /^(?:stat|lstat|readlink|realpath|copyFile|cp)(Sync)?$/.test(command)
      ) {
        kind = 'metadata'
      }

      const isRead = fsCall
        ? method.test(command) || kind
        : directCall && method.test(member) && !member.startsWith('open')

      if (isRead && node.arguments[0]) {
        const arg = node.arguments[0]
        const direct = resolve(arg, new Map())

        function add(value) {
          if (!kind) {
            if (value === undefined) {
              computedReads.add(text(arg))
            } else {
              reads.add(path.normalize(value))
            }

            return
          }

          if (value === undefined) {
            probes.push({ kind, expression: text(arg) })

            return
          }

          if (/^realpath(Sync)?$/.test(command)) {
            if (value === checkout || path.normalize(value) === checkout) {
              return
            }

            kind = 'presence'
          }

          const normal = path.normalize(value)
          const name = normal !== '/' ? normal.replace(/\/$/, '') : normal
          const rooted = name.startsWith(checkout + '/') || name === checkout

          probes.push({
            kind,
            relative: !rooted,
            path: rooted ? name.slice(checkout.length + 1) || '.' : name
          })
        }

        if (direct !== undefined) {
          add(direct)
        } else {
          const owner = fn?.name ?? fn?.parent?.name
          const references = callsOf(owner?.text)
          const mapped = references.map((call) => {
            const params = new Map(
              fn.parameters.map((p, i) => [
                p.name.text,
                resolve(call.arguments[i], new Map())
              ])
            )

            return resolve(arg, params)
          })

          if (!mapped.length || mapped.includes(undefined)) {
            add(undefined)
          }

          for (const value of mapped) {
            if (value !== undefined) {
              add(value)
            }
          }
        }
      }
    }

    ts.forEachChild(node, (child) => visit(child, fn))
  }

  visit(tree)

  const absolute = new Set()
  const relative = new Set()

  for (const file of reads) {
    if (file.startsWith(checkout + '/')) {
      absolute.add(file.slice(checkout.length + 1))
    } else {
      relative.add(file)
    }
  }

  return {
    probes,
    declarationWrites,
    reads: absolute,
    relative,
    computedReads,
    imports,
    setup,
    unresolvedSetup
  }
}
