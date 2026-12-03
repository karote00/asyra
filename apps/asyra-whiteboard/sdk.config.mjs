import path from 'node:path'
import { URL, fileURLToPath } from 'node:url'
import process from 'node:process'
import { writeFile, readFile, readdir, stat } from 'node:fs/promises'
import { gzipSync } from 'node:zlib'
import { prepare } from './sdk-types.mjs'

const root = fileURLToPath(new URL('.', import.meta.url))

export const workspace = {
  root,
  packageName: '@asyra/whiteboard',
  entry: 'workspace.ts',
  runtime: 'BoardWorkspaceRuntime',
  types: {
    files: ['workspace/embedded.ts'],
    filename: 'runtime.d.ts',

    prepare
  },

  async validate(script, assets, { outDir, entry, resolve }) {
    const canvasEntry = resolve('@asyra/canvas')
    const runtimeGzipBytes = gzipSync(script.code).length

    if (runtimeGzipBytes > 8 * 1024 * 1024) {
      throw new Error('Whiteboard runtime exceeds the 8 MiB gzip budget')
    }

    if (
      !script.modules[canvasEntry.split(path.sep).join('/')]?.renderedLength
    ) {
      throw new Error('The embedded workspace must use @asyra/canvas')
    }

    for (const [id, module] of Object.entries(script.modules)) {
      if (
        module.renderedLength &&
        (id.includes('/server/') || id.includes('/ai-agent-runtime/'))
      ) {
        throw new Error(
          'Server or AI runtime entered the embedded board: ' + id
        )
      }
    }

    const dependencies = new Map()

    for (const [id, module] of Object.entries(script.modules)) {
      if (
        !module.renderedLength ||
        id.startsWith('\0') ||
        !id.includes('/node_modules/')
      ) {
        continue
      }

      let folder = path.dirname(id.split('?')[0])

      while (folder.includes('/node_modules')) {
        try {
          const manifest = JSON.parse(
            await readFile(path.join(folder, 'package.json'), 'utf8')
          )

          if (
            manifest.name &&
            !manifest.name.startsWith('@asyra/') &&
            !dependencies.has(manifest.name)
          ) {
            const files = (await readdir(folder)).filter((name) =>
              /^(licen[sc]e|notice)(\.|$)/i.test(name)
            )
            const texts = []

            for (const file of files) {
              const source = path.join(folder, file)

              if ((await stat(source)).isFile()) {
                texts.push(await readFile(source, 'utf8'))
              }
            }

            if (!texts.length) {
              const supplied = path.join(
                path.dirname(entry),
                'licenses',
                manifest.name.replace('/', '-') + '.txt'
              )

              texts.push(await readFile(supplied, 'utf8'))
            }

            dependencies.set(
              manifest.name,
              manifest.name + ' ' + manifest.version + '\n' + texts.join('\n')
            )
          }

          if (manifest.name) {
            break
          }
        } catch (error) {
          if (error.code !== 'ENOENT') {
            throw error
          }
        }

        folder = path.dirname(folder)
      }
    }

    await writeFile(
      path.join(outDir, 'THIRD_PARTY_NOTICES.txt'),
      [...dependencies.entries()]
        .sort(([a], [b]) => a.localeCompare(b))
        .map(([, text]) => text)
        .join('\n\n----------------------------------------\n\n')
    )

    process.stdout.write(
      JSON.stringify({ runtimeGzipBytes, assets: assets.length }) + '\n'
    )
  }
}
