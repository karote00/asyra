import { buildEditorPackage } from '../../scripts/sdk-editor-package.mjs'
import path from 'node:path'
import { minify } from 'vite'
import { workspace } from './app.definition.mjs'
import { chmod, readFile, stat, writeFile } from 'node:fs/promises'

await buildEditorPackage(import.meta.url, {
  workspace,

  async finish({ output }) {
    const loader = [
      'index.js',
      'generated/api.js',
      'runtime/editor.js',
      'runtime/workspace.js',
      'runtime/view-surface.js',
      'definitions/extensions.js',
      'constants/slots.js',
      'shared/definitions/customization.js',
      'workspace-host.js',
      'shared/runtime/commands.js',
      'shared/runtime/command-button.js',
      'shared/runtime/customization.js',
      'shared/runtime/node-views.js'
    ]

    for (const file of loader) {
      const destination = path.join(output, file)
      const { code, errors } = await minify(
        file,
        await readFile(destination, 'utf8'),
        {
          module: true,
          compress: { target: 'es2022' }
        }
      )

      if (errors.length) {
        throw new AggregateError(errors, 'Failed to minify ' + file)
      }

      // Copies inherit permissions from immutable sources and restored packages.
      // Only the staged loader may be rewritten by the minifier.
      await chmod(destination, 0o644)
      await writeFile(destination, code)
    }

    for (const files of [
      loader,
      [
        'react.js',
        'react/board.js',
        'react/scope.js',
        'shared/react/editor.js',
        'shared/react/adapter.js',
        'shared/react/composition.js',
        'shared/react/controls.js'
      ]
    ]) {
      const bytes = (
        await Promise.all(
          files.map(async (file) => (await stat(path.join(output, file))).size)
        )
      ).reduce((sum, size) => sum + size, 0)

      if (bytes > 30 * 1024) {
        throw new Error(files.join(', ') + ' exceeds the 30 KiB loader budget')
      }
    }
  }
})
