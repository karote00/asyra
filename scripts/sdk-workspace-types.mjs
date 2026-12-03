import process from 'node:process'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, readFile, rm, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'

const require = createRequire(import.meta.url)

export async function emitWorkspaceTypes({
  app,
  outDir,
  files,
  filename,
  packages = [],
  prepare
}) {
  const root = path.resolve(app, '../..')
  const scratch = path.join(root, 'tmp/sdk-types')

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
        files: files.map((file) => path.join(app, 'src', file)),
        include: []
      })
    )
    execFileSync(
      process.execPath,
      [require.resolve('typescript/bin/tsc'), '-p', config],
      { stdio: 'inherit' }
    )

    const entry = await prepare(temporary, { app, outDir })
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
          'rxjs',
          ...packages
        ],
        compiler: { tsconfigFilePath },
        apiReport: { enabled: false },
        docModel: { enabled: false },
        tsdocMetadata: { enabled: false },
        dtsRollup: {
          enabled: true,
          untrimmedFilePath: path.join(outDir, filename)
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
      throw new Error('Workspace public type rollup failed')
    }

    const declarations = await readFile(path.join(outDir, filename), 'utf8')

    if (/from ['"]@asyra\/|import\(['"]@asyra\//.test(declarations)) {
      throw new Error('Workspace declarations retain a workspace dependency')
    }
  } finally {
    await rm(temporary, { recursive: true, force: true })
  }
}
