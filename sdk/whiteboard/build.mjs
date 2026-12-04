import { buildEditorPackage } from '../../scripts/sdk-editor-package.mjs'
import path from 'node:path'
import { transformWithEsbuild } from 'vite'
import { workspace } from './app.definition.mjs'
import { readFile, stat, writeFile } from 'node:fs/promises'

await buildEditorPackage(import.meta.url, {
  workspace,

  async finish({ output }) {
    const loader = [
      'index.js',
      'generated/api.js',
      'workspace.js',
      'workspace-host.js',
      'commands.js',
      'command-button.js',
      'customization.js',
      'node-views.js'
    ]

    for (const file of loader) {
      const destination = path.join(output, file)
      const { code } = await transformWithEsbuild(
        await readFile(destination, 'utf8'),
        file,
        { minify: true, target: 'es2022' }
      )

      await writeFile(destination, code)
    }

    for (const files of [
      loader,
      [
        'react.js',
        'react-scope.js',
        'react-editor.js',
        'react-adapter.js',
        'react-composition.js',
        'react-controls.js'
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
