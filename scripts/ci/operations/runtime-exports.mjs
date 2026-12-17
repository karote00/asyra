import { posix as path } from 'node:path'

// Runtime consumers must load published JavaScript exports, never the type
// declarations or source approximations used by the compiler.
export function runtimeExports(
  providers,
  names,
  config = 'node',
  aliases = {}
) {
  return {
    key: config,

    resolve(specifier) {
      if (Object.hasOwn(aliases, specifier)) {
        return { file: aliases[specifier] }
      }

      const name = specifier
        .split('/')
        .slice(0, specifier.startsWith('@') ? 2 : 1)
        .join('/')
      const provider = providers.get(name)

      if (!provider) {
        return
      }

      const key = '.' + specifier.slice(name.length)
      const target = provider.runtime[key]
      const owner = path.dirname(provider.manifest)

      if (target?.startsWith(owner + '/dist/')) {
        return { manifest: provider.manifest, build: owner }
      }

      if (target && names.has(target)) {
        return { manifest: provider.manifest, file: target }
      }

      return {}
    }
  }
}
