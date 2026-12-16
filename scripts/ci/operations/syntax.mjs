import { processCalls } from './launches.mjs'
import { dataReads } from './reads.mjs'
import ts from 'typescript'
import { executableLinks } from '../source-test-links.mjs'
import { readImports } from './module-imports.mjs'

// Parse without importing the module or evaluating its test setup. Type-only
// references also affect the type checks that share the same source graph.
export function fileLinks(file, text) {
  const tree = ts.createSourceFile(file, text, ts.ScriptTarget.Latest, true)
  const parsed = readImports(ts, file, false, tree)
  const modules = new Set(parsed.specifiers.map(([s]) => s))
  const { reads, relative, computedReads } = dataReads(file, tree)
  const { commands, observe } = processCalls(tree)
  const links = executableLinks(file, tree, undefined, observe)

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
    reads,
    relative,
    commands,
    computedReads,
    computedImports: parsed.expressions,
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
