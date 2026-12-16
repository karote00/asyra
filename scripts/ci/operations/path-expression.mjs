import { posix as path } from 'node:path'
import ts from 'typescript'

export function pathExpression({ file, tree, checkout, binding }) {
  const directory = path.join(checkout, path.dirname(file))

  const text = (node) => node?.getText(tree)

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

      if (['pathname', 'href'].includes(node.name.text)) {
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

      if (/(?:^|\.)pathToFileURL$/.test(name)) {
        const value = more(node.arguments[0])

        if (value?.startsWith(checkout + '/')) {
          return value
        }

        return
      }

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

  function alternatives(arg) {
    const direct = resolve(arg, new Map())

    if (direct !== undefined) {
      return [direct]
    }

    if (
      ts.isTemplateExpression(arg) &&
      /^\.{1,2}\/[^?#]+[?#]/.test(arg.head.text)
    ) {
      return [arg.head.text.split(/[?#]/)[0]]
    }

    for (let current = arg.parent; current; current = current.parent) {
      if (!ts.isForOfStatement(current)) {
        continue
      }

      const item = current.initializer.declarations?.[0]

      if (
        !item ||
        !ts.isIdentifier(item.name) ||
        !(current.initializer.flags & ts.NodeFlags.Const) ||
        !ts.isArrayLiteralExpression(current.expression)
      ) {
        continue
      }

      const values = current.expression.elements.map((v) =>
        resolve(v, new Map())
      )

      if (!values.length || values.includes(undefined)) {
        continue
      }

      const options = values.map((v) =>
        resolve(arg, new Map([[item.name.text, v]]))
      )

      if (!options.includes(undefined)) {
        return options
      }
    }

    return []
  }

  function moduleTargets(arg) {
    const list = alternatives(arg)

    return list.map((value) => {
      const name = value.split(/[?#]/)[0]

      if (!name.startsWith(checkout + '/')) {
        return name
      }

      const relative = path.relative(directory, name)

      return relative.startsWith('../') ? relative : './' + relative
    })
  }

  return { resolve, moduleTargets, alternatives }
}
