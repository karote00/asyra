import ts from 'typescript'
import { runtimeExports } from './runtime-exports.mjs'

// Retain only serializable facts. Do not evaluate project config during routing.
export function vitestSettings(file, tree) {
  if (!file.endsWith('/vitest.config.ts')) {
    return
  }

  const settings = { aliases: {} }

  function visit(node) {
    if (ts.isPropertyAssignment(node)) {
      const key = node.name.text

      if (key === 'environment') {
        if (settings.environment || !ts.isStringLiteralLike(node.initializer)) {
          settings.invalid = true
        } else {
          settings.environment = node.initializer.text
        }
      }

      if (key === 'alias') {
        const mapping = node.initializer

        if (!ts.isObjectLiteralExpression(mapping)) {
          settings.invalid = true

          return
        }

        for (const property of mapping.properties) {
          const name = property.name?.text
          const call = property.initializer

          if (
            !name?.startsWith('@asyra/') ||
            !call ||
            !ts.isCallExpression(call) ||
            call.expression.getText(tree) !== 'packageSource' ||
            ![1, 2].includes(call.arguments.length) ||
            !call.arguments.every(
              (arg) => ts.isStringLiteralLike(arg) && /^[\w/-]+$/.test(arg.text)
            ) ||
            Object.hasOwn(settings.aliases, name)
          ) {
            settings.invalid = true
            continue
          }

          const [workspace, entry = 'index'] = call.arguments.map(
            (arg) => arg.text
          )

          settings.aliases[name] =
            'packages/' + workspace + '/src/' + entry + '.ts'
        }
      }
    }

    ts.forEachChild(node, visit)
  }

  visit(tree)

  return settings
}

export function testRuntime(row, links, providers, names) {
  const [file, config] = row.roots
  const settings = links(config).vitest ?? { aliases: {} }
  const directives = links(file).directives ?? []
  const flag = row.args.indexOf('--environment')
  const cli = flag >= 0 ? row.args[flag + 1] : undefined
  const environment = directives[0] ?? cli ?? settings.environment ?? 'node'

  if (
    settings.invalid ||
    directives.length > 1 ||
    [settings.environment, cli, ...directives].some(
      (value) => value !== undefined && !['jsdom', 'node'].includes(value)
    )
  ) {
    throw new Error('Unresolved Vitest environment or alias - ' + file)
  }

  row.environment = environment
  row.tools = ['vite', 'vitest', ...(environment === 'jsdom' ? ['jsdom'] : [])]
  for (const [alias, target] of Object.entries(settings.aliases)) {
    if (!names.has(target) || !alias.startsWith('@asyra/')) {
      throw new Error('Unknown Vitest target - ' + alias)
    }
  }

  return runtimeExports(providers, names, config, settings.aliases)
}
