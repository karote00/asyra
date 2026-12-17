import ts from 'typescript'

// Count literal iteration domains without evaluating a candidate module.
// External parameter sets must be reviewed alongside their data bindings.
function iterations(value, bindings, visited = new Set()) {
  if (!value || visited.has(value)) {
    return null
  }

  const branch = new Set(visited).add(value)

  if (ts.isIdentifier(value)) {
    return iterations(bindings.get(value.text), bindings, branch)
  }

  if (ts.isArrayLiteralExpression(value)) {
    let count = 0

    for (const member of value.elements) {
      if (ts.isSpreadElement(member)) {
        const size = iterations(member.expression, bindings, branch)

        if (!size) {
          return null
        }

        count += size
      } else {
        count++
      }
    }

    return count
  }

  if (
    ts.isCallExpression(value) &&
    value.expression.getText() === 'Object.entries' &&
    ts.isObjectLiteralExpression(value.arguments[0]) &&
    value.arguments[0].properties.every(
      (p) => ts.isPropertyAssignment(p) || ts.isShorthandPropertyAssignment(p)
    )
  ) {
    return value.arguments[0].properties.length
  }

  return null
}

export function nodeRegistrations(tree) {
  const bindings = new Map()
  const labels = new Set()

  for (const node of tree.statements) {
    if (
      ts.isImportDeclaration(node) &&
      node.moduleSpecifier.text === 'node:test'
    ) {
      const clause = node.importClause

      if (clause?.name) {
        labels.add(clause.name.text)
      }

      const group = clause?.namedBindings

      if (group && ts.isNamedImports(group)) {
        for (const item of group.elements) {
          if (
            ['it', 'test', 'default'].includes(
              (item.propertyName ?? item.name).text
            )
          ) {
            labels.add(item.name.text)
          }
        }
      }
    }

    if (
      ts.isVariableStatement(node) &&
      node.declarationList.flags & ts.NodeFlags.Const
    ) {
      for (const item of node.declarationList.declarations) {
        const value = item.initializer

        if (
          value &&
          ts.isCallExpression(value) &&
          value.expression.getText() === 'require' &&
          value.arguments[0]?.text === 'node:test'
        ) {
          if (ts.isIdentifier(item.name)) {
            labels.add(item.name.text)
          } else if (ts.isObjectBindingPattern(item.name)) {
            for (const binding of item.name.elements) {
              if (
                ['test', 'it'].includes(
                  (binding.propertyName ?? binding.name).text
                )
              ) {
                labels.add(binding.name.text)
              }
            }
          }
        }

        if (ts.isIdentifier(item.name)) {
          bindings.set(item.name.text, item.initializer)
        }
      }
    }
  }

  if (!labels.size) {
    return []
  }

  const cases = []

  function visit(n) {
    if (ts.isCallExpression(n) && labels.has(n.expression.getText())) {
      const name = n.arguments[0]
      const point = tree.getLineAndCharacterOfPosition(n.getStart())
      let count = 1
      let external = null
      let guard = false

      for (let cursor = n.parent; cursor !== tree; cursor = cursor.parent) {
        if (ts.isForOfStatement(cursor)) {
          const size = iterations(cursor.expression, bindings)

          if (size) {
            count *= size
          } else if (!external) {
            external = cursor.expression.getText().replace(/\s+/g, ' ')
          } else {
            guard = true
          }
        } else if (ts.isForStatement(cursor)) {
          const match = /^for\s*\(let (\w+) = (\d+); \1 < (\d+); \1\+\+\)/.exec(
            cursor.getText()
          )

          if (!match) {
            guard = true
          } else {
            count *= Number(match[3]) - Number(match[2])
          }
        } else if (!ts.isExpressionStatement(cursor) && !ts.isBlock(cursor)) {
          guard = true
        }
      }

      const title = name && ts.isStringLiteralLike(name) ? name.text : null

      cases.push({
        line: point.line + 1,
        column: point.character + 1,
        title,
        count,
        external,
        guard
      })
    }

    ts.forEachChild(n, visit)
  }

  visit(tree)

  return cases
}

export function nodeRequirements(file, registrations, domains = []) {
  const remaining = [...domains]
  const cases = []

  for (const { line, column, title, count, external, guard } of registrations) {
    const members = external ? remaining.shift() : null

    if (
      guard ||
      !Number.isSafeInteger(count) ||
      count <= 0 ||
      (external &&
        (!members?.length ||
          members.some((value) => typeof value !== 'string' || !value) ||
          new Set(members).size !== members.length)) ||
      (!external && !title && count === 1)
    ) {
      throw new Error(
        'Unreviewed Node registration - ' +
          file +
          ' - ' +
          line +
          ' - ' +
          (external ?? 'conditional')
      )
    }

    cases.push({
      file,
      line,
      column,
      title,
      count: count * (members?.length ?? 1),
      members
    })
  }

  if (remaining.length) {
    throw new Error('Unused Node case domains - ' + file)
  }

  return cases
}
