import {
  buildEditorPackage,
  copyEditorFiles
} from '../../scripts/sdk-editor-package.mjs'
import path from 'node:path'
import {
  editorDefines,
  verifyEditorBindings
} from '../../scripts/sdk-workspace-build.mjs'
import { workspace } from './app.definition.mjs'
import { copyFile, writeFile } from 'node:fs/promises'
import { build } from 'vite'
await buildEditorPackage(import.meta.url, {
  workspace,
  includeInputs: true,

  async finish({ root, inputs, compiled, output }) {
    await copyEditorFiles(path.join(compiled, 'src'), output)
    for (const name of [
      'runtime.d.ts',
      'canvas-engine.d.ts',
      'document-store.d.ts'
    ]) {
      await copyFile(
        path.join(compiled, 'build-inputs', name),
        path.join(output, name)
      )
    }

    await build({
      root,
      configFile: false,
      publicDir: false,
      build: {
        outDir: output,
        emptyOutDir: false,
        target: 'es2022',
        lib: {
          entry: path.join(inputs, 'document-store.ts'),
          formats: ['es'],

          fileName: () => 'document-store.js'
        }
      }
    })

    // Each borrowed canvas needs its own framework module state. Evaluate the bundled
    // engine and factory inside createRuntime for each new canvas.
    const built = await build({
      root,
      configFile: false,
      publicDir: false,
      define: editorDefines,
      build: {
        write: false,
        target: 'es2022',
        reportCompressedSize: false,
        lib: {
          entry: path.join(inputs, 'runtime.ts'),
          name: 'canvasRuntime',
          formats: ['iife']
        },
        rolldownOptions: { output: { codeSplitting: false } }
      }
    })
    const script = built[0].output.find((entry) => entry.type === 'chunk').code

    verifyEditorBindings(script)
    await writeFile(
      path.join(output, 'runtime.js'),
      'export function createRuntime(editorBindings) {\n' +
        script +
        '\nreturn canvasRuntime.createRuntime(editorBindings)\n}\n'
    )
  }
})
