import { checkSyntax } from './timing.mjs'
import { vitestCases } from './vitest-cases.mjs'
import { vitestSettings } from './vitest-inputs.mjs'
import { nodeRegistrations } from './node-cases.mjs'
import { internalImports } from '../dependency-source.mjs'
import { processCalls } from './launches.mjs'
import { dataReads } from './reads.mjs'
import ts from 'typescript'
import { executableLinks } from '../source-test-links.mjs'
import { readImports } from './module-imports.mjs'

// Parse without importing the module or evaluating its test setup. Type-only
// references also affect the type checks that share the same source graph.
export function fileLinks(file, text) {
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)

  checkSyntax(tree)
  const parsed = readImports(ts, file, true, tree)
  const erased = new Set(
    parsed.specifiers.filter(([, type]) => type).map(([name]) => name)
  )

  for (const [name, type] of parsed.specifiers) {
    if (!type) {
      erased.delete(name)
    }
  }

  const modules = new Set(parsed.specifiers.map(([s]) => s))
  const {
    probes,
    declarationWrites,
    reads,
    relative,
    computedReads,
    imports,
    setup,
    unresolvedSetup
  } = dataReads(file, tree)

  for (const name of setup) {
    modules.add(name)
  }

  const computedImports = [...parsed.expressions, ...unresolvedSetup]

  for (const { expression, choices } of imports) {
    const index = computedImports.indexOf(expression)

    if (index !== -1) {
      computedImports.splice(index, 1)
    }

    for (const target of choices) {
      modules.add(target)
    }
  }

  const { commands, observe } = processCalls(tree)
  const ssr = []
  const links = executableLinks(file, tree, undefined, (node, literal) => {
    observe(node, literal)
    if (
      ts.isCallExpression(node) &&
      ts.isPropertyAccessExpression(node.expression) &&
      node.expression.name.text === 'ssrLoadModule'
    ) {
      const [entry] = node.arguments

      ssr.push(entry && ts.isStringLiteralLike(entry) ? entry.text : null)
    }
  })

  for (const link of links) {
    if (link.specifier) {
      modules.add(link.specifier)
    }

    if (link.runner || link.argv?.[0] === 'playwright') {
      commands.push(link)
    }
  }

  return {
    modules,
    ssr,
    erased: [...erased],
    vitestCases: /\.(?:test|spec)\.[cm]?[jt]sx?$/.test(file)
      ? vitestCases(tree)
      : [],
    vitest: vitestSettings(file, tree),
    directives: [
      ...text.matchAll(/@(?:vitest|jest)-environment\s+([\w-]+)\b/g)
    ].map((match) => match[1]),
    workspaceImports: internalImports(tree),
    registrations: text.includes('node:test') ? nodeRegistrations(tree) : [],
    probes,
    declarationWrites,
    reads,
    relative,
    commands,
    computedReads,
    computedImports,
    unresolved: parsed.uncertain && !parsed.expressions.length,
    invalid: tree.parseDiagnostics.length > 0
  }
}

export function configInfo(file, text) {
  const { config, error } = ts.parseConfigFileTextToJson(file, text)

  if (error || !config || typeof config !== 'object') {
    throw new Error('Invalid project configuration - ' + file)
  }

  return config
}
