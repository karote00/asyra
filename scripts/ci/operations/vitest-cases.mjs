import ts from 'typescript'

// Inspect declaration sites without importing the test. Literal parameters
// have a static size. The worker measures other arrays once at evaluation,
// before the runner has a chance to filter or skip any of their members.
export function vitestCases(tree) {
  const cases = []
  const labels = new Map([
    ['it', 'it'],
    ['test', 'test'],
    ['describe', 'describe'],
    ['suite', 'suite']
  ])

  for (const node of tree.statements) {
    if (
      !ts.isImportDeclaration(node) ||
      node.moduleSpecifier.text !== 'vitest'
    ) {
      continue
    }

    const imports = node.importClause?.namedBindings

    if (!imports || !ts.isNamedImports(imports)) {
      continue
    }

    for (const item of imports.elements) {
      const name = (item.propertyName ?? item.name).text

      if (labels.has(name)) {
        labels.set(item.name.text, name)
      }
    }
  }

  function identify(call) {
    const target = ts.isCallExpression(call.expression)
      ? call.expression
      : undefined
    const name = (target ?? call).expression.getText()
    const [head, ...steps] = name.split('.')
    const kind = labels.get(head)

    if (!kind) {
      return
    }

    if (!steps.length && !target) {
      return { kind }
    }

    if (steps.length === 1 && steps[0] === 'sequential' && !target) {
      return { kind }
    }

    if (
      steps.length === 1 &&
      steps[0] === 'each' &&
      target?.arguments.length === 1
    ) {
      return { kind, each: target.arguments[0] }
    }

    return { kind, invalid: true }
  }

  function domain(value) {
    while (
      ts.isAsExpression(value) ||
      ts.isParenthesizedExpression(value) ||
      ts.isSatisfiesExpression(value)
    ) {
      value = value.expression
    }

    const start = value.getStart()
    let size = null

    if (
      ts.isArrayLiteralExpression(value) &&
      !value.elements.some(
        (item) => ts.isSpreadElement(item) || ts.isOmittedExpression(item)
      )
    ) {
      size = value.elements.length
    }

    return { key: start, end: value.end, size }
  }

  const line = (position) =>
    tree.getLineAndCharacterOfPosition(position).line + 1

  function visit(n) {
    if (
      !ts.isCallExpression(n) ||
      (n.parent.expression === n && ts.isCallExpression(n.parent))
    ) {
      ts.forEachChild(n, visit)

      return
    }

    const call = identify(n)

    if (!call || !['it', 'test'].includes(call.kind)) {
      ts.forEachChild(n, visit)

      return
    }

    const name = n.arguments[0]
    let invalid = Boolean(!name || call.invalid)
    const domains = call.each ? [domain(call.each)] : []
    const loops = []

    for (let p = n.parent; p !== tree; p = p.parent) {
      if (ts.isBlock(p) || ts.isExpressionStatement(p)) {
        continue
      }

      if (ts.isForOfStatement(p)) {
        domains.unshift(domain(p.expression))
        continue
      }

      if (ts.isForStatement(p)) {
        const range = /^for\s*\(let (\w+) = (\w+); \1 < (\d+); \1\+\+\)/.exec(
          p.getText()
        )

        if (!range) {
          invalid = true
          continue
        }

        loops.unshift(range.slice(1))
        continue
      }

      if (ts.isArrowFunction(p) || ts.isFunctionExpression(p)) {
        const suite = ts.isCallExpression(p.parent)
          ? identify(p.parent)
          : undefined

        if (
          !suite ||
          !['suite', 'describe'].includes(suite.kind) ||
          suite.invalid
        ) {
          invalid = true
        } else {
          if (suite.each) {
            domains.unshift(domain(suite.each))
          }

          p = p.parent
        }

        continue
      }

      invalid = true
    }

    let size = 1

    if (loops.length) {
      const [outer, inner] = loops
      const start = Number(outer[1])
      const stop = Number(outer[2])

      size = stop - start
      if (
        loops.length === 2 &&
        inner[1] === outer[0] &&
        inner[2] === outer[2]
      ) {
        size = (size * (size + 1)) / 2
      } else if (loops.length !== 1) {
        invalid = true
      }

      if (!Number.isSafeInteger(size) || size <= 0) {
        invalid = true
      }
    }

    const title =
      name && ts.isStringLiteralLike(name) && !call.each ? name.text : null

    cases.push({
      line: line(n.getStart()),
      last: line(n.expression.end),
      domains,
      title,
      size,
      invalid: invalid || domains.some((d) => d.size === 0)
    })
  }

  visit(tree)

  return cases
}

export function requireCases(file, cases) {
  if (
    !cases?.length ||
    cases.some(
      (site, i) => site.invalid || (i && cases[i - 1].last >= site.line)
    )
  ) {
    throw new Error(
      'Unverified Vitest registration - ' +
        file +
        ' - ' +
        cases?.find((s) => s.invalid)?.line
    )
  }

  return cases
}
