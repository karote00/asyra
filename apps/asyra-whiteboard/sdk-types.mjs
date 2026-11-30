import process from 'node:process'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import { URL, fileURLToPath } from 'node:url'

const require = createRequire(import.meta.url)
const app = fileURLToPath(new URL('.', import.meta.url))
const root = path.resolve(app, '../..')

export async function buildPublicTypes(outDir) {
  const scratch = path.join(root, 'tmp/whiteboard')

  await mkdir(scratch, { recursive: true })
  await mkdir(outDir, { recursive: true })
  const temporary = await mkdtemp(path.join(scratch, 'declarations-'))

  try {
    const config = path.join(temporary, 'emit.json')

    await writeFile(
      config,
      JSON.stringify({
        extends: path.join(app, 'tsconfig.json'),
        compilerOptions: {
          declaration: true,
          emitDeclarationOnly: true,
          noEmit: false,
          noCheck: true,
          rootDir: path.join(app, 'src'),
          outDir: temporary
        },
        files: [path.join(app, 'src/workspace/embedded.ts')],
        include: []
      })
    )
    execFileSync(
      process.execPath,
      [require.resolve('typescript/bin/tsc'), '-p', config],
      { stdio: 'inherit' }
    )
    const entry = path.join(temporary, 'public.d.ts')

    await writeFile(
      entry,
      `export * from './workspace/embedded.js'
export type { NodeDefinition } from './domain/extensions.js'
export type { BoardNode, BoardValues, NodeFields, NodeKind } from './domain/model.js'
export type { PortableDocument } from './persistence/document.js'
export type { BoardJournal } from './persistence/journal.js'
export type { AssetRepository, AssetRecord, PortableAsset } from './assets/store.js'
export type { Tool } from './controllers/board.js'
export type { SharedPublication } from '@asyra/core'
`
    )
    const tsconfigFilePath = path.join(temporary, 'rollup.json')

    await writeFile(
      tsconfigFilePath,
      JSON.stringify({
        compilerOptions: {
          module: 'esnext',
          moduleResolution: 'bundler',
          target: 'es2022',
          strict: true,
          skipLibCheck: true
        },
        files: [entry]
      })
    )
    const { Extractor, ExtractorConfig } = require('@microsoft/api-extractor')
    const settings = ExtractorConfig.prepare({
      configObjectFullPath: path.join(temporary, 'api-extractor.json'),
      packageJsonFullPath: path.join(app, 'package.json'),
      configObject: {
        projectFolder: root,
        mainEntryPointFilePath: entry,
        bundledPackages: [
          '@asyra/core',
          '@asyra/utils',
          '@asyra/factory',
          '@asyra/reactive-events',
          '@asyra/render',
          '@asyra/render-engine',
          '@asyra/selection',
          '@asyra/scene-tree',
          '@asyra/props-manager',
          '@asyra/system-context',
          'rxjs'
        ],
        compiler: { tsconfigFilePath },
        apiReport: { enabled: false },
        docModel: { enabled: false },
        tsdocMetadata: { enabled: false },
        dtsRollup: {
          enabled: true,
          untrimmedFilePath: path.join(outDir, 'runtime.d.ts')
        },
        messages: {
          extractorMessageReporting: {
            'ae-forgotten-export': { logLevel: 'none' },
            'ae-missing-release-tag': { logLevel: 'none' }
          }
        }
      }
    })

    if (!Extractor.invoke(settings, { localBuild: true }).succeeded) {
      throw new Error('Whiteboard public type rollup failed')
    }

    const declarations = await readFile(
      path.join(outDir, 'runtime.d.ts'),
      'utf8'
    )

    if (/from ['"]@asyra\/|import\(['"]@asyra\//.test(declarations)) {
      throw new Error('Whiteboard declarations retain a workspace dependency')
    }
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
}
