import path from 'node:path'
import ts from 'typescript'

// Only evaluate literal data flows into executable calls. Mentioning a test in
// a routing table or a negative assertion must never cause the test to run.
export function executableLinks(file, source, review, observeCall) {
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

  // Track the module as well as the member. Ordinary application methods
  // named run are unrelated to programmatic Node test discovery.
  function testModule(value, seen = new Set()) {
    if (!value || seen.has(value)) {
      return false
    }

    seen.add(value)
    if (ts.isIdentifier(value)) {
      return (
        aliases.get(value.text) === 'node:test' ||
        testModule(bindings.get(value.text), seen)
      )
    }

    if (ts.isParenthesizedExpression(value) || ts.isAwaitExpression(value)) {
      return testModule(value.expression, seen)
    }

    return (
      ts.isCallExpression(value) &&
      ['require', 'import'].includes(value.expression.getText(tree)) &&
      argument(value.arguments[0]).includes('node:test')
    )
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

    if (
      ts.isPropertyAccessExpression(expression) ||
      ts.isElementAccessExpression(expression)
    ) {
      const member = ts.isPropertyAccessExpression(expression)
        ? expression.name.text
        : argument(expression.argumentExpression)[0]

      if (member === 'require' || member === 'import') {
        if (
          member === 'require' &&
          callee(expression.expression, seen) === 'module'
        ) {
          return 'require'
        }

        return ''
      }

      return member === 'run' && testModule(expression.expression)
        ? 'node:test.run'
        : member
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

    if (
      ts.isImportEqualsDeclaration(node) &&
      !node.isTypeOnly &&
      ts.isExternalModuleReference(node.moduleReference)
    ) {
      const id = node.moduleReference.expression.text

      imports(id)
      aliases.set(node.name.text, id)
    }

    if (ts.isImportDeclaration(node) || ts.isExportDeclaration(node)) {
      const kind = ts.isImportDeclaration(node) ? node.importClause : node

      if (!kind?.isTypeOnly && node.moduleSpecifier) {
        imports(node.moduleSpecifier.text)
      }

      const specifiers = node.importClause?.namedBindings

      const nodeTest = node.moduleSpecifier?.text === 'node:test'

      if (nodeTest && node.importClause?.name) {
        aliases.set(node.importClause.name.text, 'node:test')
      }

      if (nodeTest && specifiers && ts.isNamespaceImport(specifiers)) {
        aliases.set(specifiers.name.text, 'node:test')
      }

      if (specifiers && ts.isNamedImports(specifiers)) {
        for (const item of specifiers.elements) {
          if (nodeTest && (item.propertyName ?? item.name).text === 'run') {
            aliases.set(item.name.text, 'node:test.run')
          } else if (item.propertyName) {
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
        if (
          ts.isIdentifier(name) &&
          (propertyName ?? name).text === 'run' &&
          testModule(node.initializer)
        ) {
          aliases.set(name.text, 'node:test.run')
        } else if (ts.isIdentifier(name) && propertyName) {
          aliases.set(name.text, propertyName.text)
        }
      }
    }

    if (ts.isCallExpression(node)) {
      const expr = node.expression.getText(tree)
      const name = callee(node.expression)

      observeCall?.(node, argument)

      if (
        /^(?:readFileSync|readFile|createReadStream|openSync|open)$/.test(name)
      ) {
        for (const read of argument(node.arguments[0])) {
          links.push({ read })
        }
      } else if (name === 'node:test.run') {
        links.push({ runner: name })
      } else if (
        ['import', 'require'].includes(name) ||
        expr === 'require.resolve'
      ) {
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
