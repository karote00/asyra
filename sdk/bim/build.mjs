import { buildEditorPackage } from '../../scripts/sdk-editor-package.mjs'
import { workspace } from './app.definition.mjs'
import { readFile } from 'node:fs/promises'
import path from 'node:path'

await buildEditorPackage(import.meta.url, {
  workspace,

  async finish({ output }) {
    const types = await readFile(path.join(output, 'runtime.d.ts'), 'utf8')

    if (/\b(?:CoreRawData|ModelRuntime|MemberGeometry)\b/.test(types)) {
      throw new Error('Private modeling details leaked into the host API')
    }
  }
})
