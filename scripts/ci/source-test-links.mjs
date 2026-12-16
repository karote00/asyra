import path from 'node:path'
import ts from 'typescript'

// Only evaluate literal data flows into executable calls. Mentioning a test in
// a routing table or a negative assertion must never cause the test to run.
export function executableLinks(file, source, review) {
  const tree =
    typeof source === 'string'
      ? ts.createSourceFile(file, source, ts.ScriptTarget.Latest, false)
      : source

  review?.(tree)
  const bindings = new Map()
  const aliases = new Map()
  const links = []

  const imports = (value) => links.push({ specifier: value })

  const argument = (node, seen = new Set()) => {
    if (!node || seen.has(node)) {
      return []
    }

    if (
      ts.isPropertyAccessExpression(node) &&
      node.getText(tree) === 'process.execPath'
    ) {
      return ['node']
    }

    if (ts.isStringLiteralLike(node)) {
      return [node.text]
    }

    const more = (item) => argument(item, new Set(seen).add(node))

    if (ts.isIdentifier(node)) {
      return more(bindings.get(node.text))
    }

    if (ts.isArrayLiteralExpression(node)) {
      return node.elements.flatMap(more)
    }

    if (ts.isSpreadElement(node) || ts.isParenthesizedExpression(node)) {
      return more(node.expression)
    }

    if (ts.isConditionalExpression(node)) {
      return [...more(node.whenTrue), ...more(node.whenFalse)]
    }

    if (
      ts.isBinaryExpression(node) &&
      node.operatorToken.kind === ts.SyntaxKind.PlusToken
    ) {
      const left = more(node.left)
      const right = more(node.right)

      if (left.length === 1 && right.length === 1) {
        return [left[0] + right[0]]
      }
    }

    if (ts.isTemplateExpression(node)) {
      let value = node.head.text

      for (const part of node.templateSpans) {
        const choice = more(part.expression)

        if (choice.length !== 1) {
          return []
        }

        value += choice[0] + part.literal.text
      }

      return [value]
    }

    if (ts.isNewExpression(node) && node.expression.getText(tree) === 'URL') {
      return more(node.arguments?.[0])
    }

    if (
      ts.isCallExpression(node) &&
      /(?:^|\.)(?:resolve|join|fileURLToPath)$/.test(
        node.expression.getText(tree)
      )
    ) {
      const parts = node.arguments.flatMap(more)

      return parts.length ? [path.join(...parts)] : []
    }

    return []
  }

  // Follow function values as well as import names. Reading the callee
  // never evaluates the project module or executes a child process.
  function callee(expression, seen = new Set()) {
    if (!expression || seen.has(expression)) {
      return ''
    }

    seen.add(expression)
    if (ts.isIdentifier(expression)) {
      if (aliases.has(expression.text)) {
        return aliases.get(expression.text)
      }

      const value = bindings.get(expression.text)

      if (
        value &&
        (ts.isIdentifier(value) ||
          ts.isPropertyAccessExpression(value) ||
          ts.isElementAccessExpression(value) ||
          ts.isParenthesizedExpression(value))
      ) {
        return callee(value, seen)
      }

      return expression.text
    }

    if (ts.isPropertyAccessExpression(expression)) {
      return expression.name.text
    }

    if (ts.isElementAccessExpression(expression)) {
      return argument(expression.argumentExpression)[0]
    }

    if (ts.isParenthesizedExpression(expression)) {
      return callee(expression.expression, seen)
    }

    return expression.getText(tree)
  }

  const walk = (node) => {
    if (
      ts.isBlock(node) ||
      ts.isForOfStatement(node) ||
      ts.isForInStatement(node) ||
      ts.isFunctionLike(node)
    ) {
      const outer = new Map(bindings)
      const names = new Map(aliases)

      for (const param of node.parameters ?? []) {
        if (ts.isIdentifier(param.name)) {
          bindings.delete(param.name.text)
          aliases.delete(param.name.text)
        }
      }

      ts.forEachChild(node, walk)
      bindings.clear()
      aliases.clear()
      outer.forEach((value, key) => bindings.set(key, value))
      names.forEach((value, key) => aliases.set(key, value))

      return
    }

    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const kind = ts.isImportDeclaration(node) ? node.importClause : node

      if (!kind?.isTypeOnly && node.moduleSpecifier) {
        imports(node.moduleSpecifier.text)
      }

      const specifiers = node.importClause?.namedBindings

      if (specifiers && ts.isNamedImports(specifiers)) {
        for (const item of specifiers.elements) {
          if (item.propertyName) {
            aliases.set(item.name.text, item.propertyName.text)
          }
        }
      }
    }

    if (ts.isVariableDeclaration(node) && ts.isIdentifier(node.name)) {
      bindings.set(node.name.text, node.initializer)
      aliases.delete(node.name.text)
    }

    if (
      ts.isVariableDeclaration(node) &&
      ts.isObjectBindingPattern(node.name)
    ) {
      for (const { name, propertyName } of node.name.elements) {
        if (ts.isIdentifier(name) && propertyName) {
          aliases.set(name.text, propertyName.text)
        }
      }
    }

    if (ts.isCallExpression(node)) {
      const expr = node.expression.getText(tree)
      const name = callee(node.expression)

      if (
        /^(?:readFileSync|readFile|createReadStream|openSync|open)$/.test(name)
      ) {
        for (const read of argument(node.arguments[0])) {
          links.push({ read })
        }
      } else if (['import', 'require'].includes(name)) {
        argument(node.arguments[0]).forEach(imports)
      } else if (/^(?:spawn|execFile|exec|fork)(?:Async|Sync)?$/.test(name)) {
        const argv = node.arguments
          .slice(0, 2)
          .flatMap((item) => argument(item))

        links.push({ argv })
      } else if (
        /^(?:chromium|firefox|webkit)\.launch(?:Server|PersistentContext)?$/.test(
          expr
        )
      ) {
        links.push({ argv: ['playwright', 'test'] })
      }
    }

    ts.forEachChild(node, walk)
  }

  walk(tree)

  return links
}
