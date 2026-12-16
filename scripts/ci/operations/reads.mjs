import { posix as path } from 'node:path'
import ts from 'typescript'

// Treat module URL paths and working-directory paths separately. Never infer
// filesystem access from a domain method such as indexedDB.open().
export function dataReads(file, tree) {
  const reads = new Set()
  const computedReads = new Set()
  const fsNames = new Set()
  const functions = new Map()
  const calls = new Map()
  const values = new Map()
  // This marker cannot occur in a valid OS path.
  const checkout = '/\0'
  const directory = path.join(checkout, path.dirname(file))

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

    if (ts.isVariableDeclaration(node) && node.initializer) {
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

  function resolve(node, params, seen = new Set()) {
    if (!node || seen.has(node)) {
      return
    }

    seen.add(node)

    const more = (value) => resolve(value, params, new Set(seen))

    if (ts.isStringLiteralLike(node)) {
      return node.text.includes('\0') ? undefined : node.text
    }

    if (ts.isPropertyAccessExpression(node)) {
      if (text(node) === 'import.meta.dirname') {
        return directory
      }

      if (
        text(node) === 'import.meta.filename' ||
        text(node) === 'import.meta.url'
      ) {
        return path.join(checkout, file)
      }

      if (node.name.text === 'pathname') {
        return more(node.expression)
      }
    }

    if (ts.isTemplateExpression(node)) {
      let value = node.head.text

      for (const item of node.templateSpans) {
        const part = more(item.expression)

        if (part === undefined) {
          return
        }

        value += part + item.literal.text
      }

      return value
    }

    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.PlusToken
    ) {
      const left = more(node.left),
        right = more(node.right)

      if (left !== undefined && right !== undefined) {
        return left + right
      }
    }

    if (ts.isParenthesizedExpression(node) || ts.isAsExpression(node)) {
      return more(node.expression)
    }

    if (ts.isIdentifier(node)) {
      if (node.text === '__dirname') {
        return directory
      }

      if (params.has(node.text)) {
        return params.get(node.text)
      }

      return more(binding(node))
    }

    if (
      ts.isNewExpression(node) &&
      text(node.expression) === 'URL' &&
      node.arguments?.length === 2
    ) {
      const value = more(node.arguments[0])

      const base = more(node.arguments[1])

      if (
        value !== undefined &&
        base?.startsWith(checkout + '/') &&
        !/^(?:\/|[a-z]+:)|[?#%\\]/i.test(value)
      ) {
        return path.join(base.endsWith('/') ? base : path.dirname(base), value)
      }
    }

    if (ts.isCallExpression(node)) {
      const name = text(node.expression)

      if (name === 'process.cwd') {
        return '.'
      }

      if (/(?:^|\.)fileURLToPath$/.test(name)) {
        return text(node.arguments[0]) === 'import.meta.url'
          ? path.join(checkout, file)
          : more(node.arguments[0])
      }

      if (/(?:^|\.)dirname$/.test(name)) {
        const value = more(node.arguments[0])

        if (value !== undefined) {
          return path.dirname(value)
        }
      }

      if (/(?:^|\.)(?:join|resolve)$/.test(name)) {
        const parts = node.arguments.map(more)

        if (parts.every((p) => p !== undefined)) {
          const last = parts.findLastIndex((p) => path.isAbsolute(p))

          return path.join(
            ...(name.endsWith('resolve') && last >= 0
              ? parts.slice(last)
              : parts)
          )
        }
      }
    }
  }

  function visit(node, fn) {
    if (ts.isFunctionLike(node)) {
      fn = node
    }

    if (ts.isCallExpression(node)) {
      const expression = text(node.expression)
      const dot = expression.lastIndexOf('.')
      const member = expression.slice(dot + 1)
      const source = expression.slice(0, dot).replace(/\.promises$/, '')
      const isRead =
        dot === -1
          ? method.test(functions.get(member) ?? member) &&
            (functions.has(member) || !member.startsWith('open'))
          : method.test(member) && (fsNames.has(source) || source === 'fs')

      if (isRead && node.arguments[0]) {
        const arg = node.arguments[0]
        const direct = resolve(arg, new Map())

        if (direct !== undefined) {
          reads.add(path.normalize(direct))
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
            computedReads.add(text(arg))
          }

          for (const value of mapped) {
            if (value !== undefined) {
              reads.add(path.normalize(value))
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

  return { reads: absolute, relative, computedReads }
}
