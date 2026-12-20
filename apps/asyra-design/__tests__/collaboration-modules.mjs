import { registerHooks, stripTypeScriptTypes } from 'node:module'
import { URL } from 'node:url'

// Only these public, environment-independent document modules may enter a service.
export const backendDocumentEntries = [
  'app-protocol-types',
  'document-canonical-reducer',
  'document-persistence-error',
  'document-persistence-observation',
  'document-publication',
  'initial-document',
  'protocol',
  'wire-values'
].map((name) => '@asyra/collaboration/document/' + name)

// Scope TypeScript resolution to the two server fixture source directories.
// Remove the hook as soon as their static dependencies have loaded.
const roots = ['../src/collaboration/', '../server/'].map(
  (dir) => new URL(dir, import.meta.url).href
)

const local = (url) =>
  roots.some((root) => url?.startsWith(root)) && url.endsWith('.ts')

export async function collaborationModules() {
  const hooks = registerHooks({
    resolve(specifier, context, next) {
      if (
        local(context.parentURL) &&
        specifier.startsWith('.') &&
        !/\.[\w]+$/.test(specifier)
      ) {
        const target = new URL(specifier + '.ts', context.parentURL)

        if (local(target.href)) {
          return next(specifier + '.ts', context)
        }
      }

      return next(specifier, context)
    },

    load(url, context, next) {
      if (!local(url)) {
        return next(url, context)
      }

      const result = next(url, { ...context, format: 'module' })

      return {
        ...result,
        format: 'module',
        source: stripTypeScriptTypes(String(result.source), {
          mode: 'transform',
          sourceUrl: url
        })
      }
    }
  })

  try {
    const protocol = await import('@asyra/collaboration/document/protocol')
    const backend = await import('../server/document-backend.ts')

    return { protocol, backend }
  } finally {
    hooks.deregister()
  }
}
