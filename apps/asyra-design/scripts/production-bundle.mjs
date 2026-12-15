import path from 'node:path'
import { build } from 'vite'

const root = path.resolve(import.meta.dirname, '..')

// The three bundle contracts alone share a Node test process. Inherit the
// application's environment for the default build. Explicitly disabling the
// endpoint and configuring a URL are two distinct production graphs.
export function createProductionBundles(compile) {
  const pending = new Map()

  return function productionBundle(options) {
    const key = options ? options.endpoint : null

    if (!pending.has(key)) {
      const result = compile({
        root,
        configFile: path.resolve(root, 'vite.config.ts'),
        mode: 'production',
        logLevel: 'silent',
        ...(options
          ? {
              define: {
                'import.meta.env.VITE_COLLABORATION_WS_URL':
                  JSON.stringify(key) ?? 'undefined'
              }
            }
          : {}),
        build: { emptyOutDir: false, write: false }
      }).then((output) =>
        (Array.isArray(output) ? output : [output]).flatMap(
          (item) => item.output
        )
      )

      pending.set(key, result)
    }

    return pending.get(key)
  }
}

export const productionBundle = createProductionBundles(build)
