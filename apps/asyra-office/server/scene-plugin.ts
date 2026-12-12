import { createHash } from 'node:crypto'
import { gzipSync } from 'node:zlib'
import { createServer, type Plugin } from 'vite'

async function compile(root: string) {
  // Use the same TS, JSON and artwork URL loaders for dev and production.
  const compiler = await createServer({
    root,
    configFile: false,
    envFile: false,
    appType: 'custom',
    server: { middlewareMode: true, ws: false, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true }
  })

  try {
    const { prepareScene } = await compiler.ssrLoadModule(
      '/server/prepare-scene.ts'
    )
    const { bytes, labels } = prepareScene()
    const source = gzipSync(bytes, { level: 3 })
    const hash = createHash('sha256').update(source).digest('hex').slice(0, 16)
    const inputs = new Set(
      compiler.environments.ssr.moduleGraph.fileToModulesMap.keys()
    )

    return {
      fileName: 'assets/office-' + hash + '.bin',
      source,
      inputs,
      labels
    }
  } finally {
    await compiler.close()
  }
}

type Asset = Awaited<ReturnType<typeof compile>>

export function scenePlugin(): Plugin {
  let root: string
  let build: boolean
  let asset: Asset | undefined
  let pending: Promise<Asset> | undefined
  let watch: ((files: string[]) => void) | undefined

  // Only publish the latest generation. Concurrent tabs share the same build.
  async function current(): Promise<Asset> {
    const generation = (pending ??= compile(root))
    const result = await generation

    if (generation !== pending) {
      return current()
    }

    if (asset !== result) {
      asset = result
      watch?.([...result.inputs])
    }

    return result
  }

  return {
    name: 'office-scene',

    configResolved(config) {
      root = config.root
      build = config.command === 'build'
    },

    async buildStart() {
      pending = undefined
      const snapshot = await current()

      if (build) {
        for (const file of snapshot.inputs) {
          this.addWatchFile(file)
        }

        this.emitFile({
          type: 'asset',
          fileName: snapshot.fileName,
          source: snapshot.source
        })
      }
    },

    configureServer(server) {
      watch = (files) => server.watcher.add(files)
      server.middlewares.use((req, res, next) => {
        if (!asset || req.url !== '/' + asset.fileName) {
          next()

          return
        }

        res.setHeader('Content-Type', 'application/octet-stream')
        res.setHeader('Content-Length', asset.source.byteLength)
        res.setHeader('Cache-Control', 'public, max-age=31536000, immutable')
        res.end(asset.source)
      })
    },

    handleHotUpdate({ file, server }) {
      if (!asset?.inputs.has(file)) {
        return
      }

      // Leave Vite's hot update stack before rebuilding on the next document request.
      pending = undefined
      server.ws.send({ type: 'full-reload' })

      return []
    },

    async transformIndexHtml() {
      const snapshot = await current()
      const data = JSON.stringify({
        url: './' + snapshot.fileName,
        labels: snapshot.labels
      }).replaceAll('<', '\\u003c')

      return [
        {
          tag: 'script',
          injectTo: 'head-prepend',
          attrs: {
            id: 'office-scene',
            type: 'application/json'
          },
          children: data
        }
      ]
    }
  }
}
