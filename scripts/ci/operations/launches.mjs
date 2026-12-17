import ts from 'typescript'

// Detect direct child_process calls and common wrappers. A missing static
// edge never grants permission to launch a subprocess.
export function processCalls(tree) {
  const scopes = new Map()
  const commands = []

  const moduleName = (n) =>
    /^(?:node:)?child_process$/.test(n) ? '*' : undefined

  const text = (n) => n?.getText(tree)

  function bind(name, value) {
    let scope = name.parent

    while (
      scope &&
      !ts.isFunctionLike(scope) &&
      !ts.isBlock(scope) &&
      !ts.isSourceFile(scope)
    ) {
      scope = scope.parent
    }

    if (!scopes.has(scope)) {
      scopes.set(scope, new Map())
    }

    scopes.get(scope).set(name.text, value)
  }

  function collect(n) {
    if (
      ts.isImportDeclaration(n) &&
      moduleName(n.moduleSpecifier.text) &&
      !n.importClause?.isTypeOnly
    ) {
      const group = n.importClause?.namedBindings

      if (n.importClause?.name) {
        bind(n.importClause.name, { method: '*' })
      }

      if (group && ts.isNamespaceImport(group)) {
        bind(group.name, { method: '*' })
      }

      if (group && ts.isNamedImports(group)) {
        for (const item of group.elements) {
          bind(item.name, { method: (item.propertyName ?? item.name).text })
        }
      }
    }

    if (ts.isVariableDeclaration(n)) {
      if (ts.isIdentifier(n.name)) {
        bind(n.name, { node: n.initializer })
      }

      if (ts.isObjectBindingPattern(n.name)) {
        for (const item of n.name.elements) {
          bind(item.name, {
            node: n.initializer,
            property: (item.propertyName ?? item.name).text
          })
        }
      }
    }

    if (ts.isParameter(n) && ts.isIdentifier(n.name)) {
      bind(n.name, {})
    }

    ts.forEachChild(n, collect)
  }

  collect(tree)

  function origin(n, seen = new Set()) {
    if (!n || seen.has(n)) {
      return
    }

    seen.add(n)
    if (ts.isIdentifier(n)) {
      for (let current = n.parent; current; current = current.parent) {
        const binding = scopes.get(current)?.get(n.text)

        if (!binding) {
          continue
        }

        if (binding.method) {
          return binding.method
        }

        const result = origin(binding.node, seen)

        return result === '*' && binding.property ? binding.property : result
      }
    }

    if (
      ts.isParenthesizedExpression(n) ||
      ts.isAwaitExpression(n) ||
      ts.isAsExpression(n)
    ) {
      return origin(n.expression, seen)
    }

    if (ts.isCallExpression(n)) {
      const name = text(n.expression)

      if (['require', 'import', 'process.getBuiltinModule'].includes(name)) {
        return moduleName(n.arguments[0]?.text)
      }

      if (/(?:^|\.)promisify$/.test(name)) {
        return origin(n.arguments[0], seen)
      }

      if (name.endsWith('.bind')) {
        return origin(n.expression.expression, seen)
      }
    }

    if (ts.isPropertyAccessExpression(n) || ts.isElementAccessExpression(n)) {
      const base = origin(n.expression, seen)
      const field =
        n.name?.text ??
        (n.argumentExpression && ts.isStringLiteralLike(n.argumentExpression)
          ? n.argumentExpression.text
          : undefined)

      if (base === '*') {
        return field === 'default' ? '*' : (field ?? 'unknown')
      }

      if (base && ['call', 'apply', 'bind'].includes(field)) {
        return base
      }
    }
  }

  return {
    commands,

    observe(node, literal) {
      const method = origin(node.expression)

      if (
        !method ||
        !/^(?:exec|execFile|spawn|fork)(?:Sync)?$|^unknown$/.test(method)
      ) {
        return
      }

      const expression = text(node.expression)

      if (expression.endsWith('.bind')) {
        return
      }

      const args = node.arguments.slice(expression.endsWith('.call') ? 1 : 0)
      const argv = args.slice(0, 2).flatMap((value) => literal(value))

      commands.push({ method, argv, expression: text(node) })
    }
  }
}
