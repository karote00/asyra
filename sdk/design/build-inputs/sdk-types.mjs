import path from 'node:path'

import { copyFile, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import {
  DEFAULT_COMPONENT_DEFINITIONS,
  TEXT_COMPONENT_DEFINITION
} from '@asyra/preset'

const require = createRequire(import.meta.url)

export async function prepare(temp, { app, outDir }) {
  const types = [
    ...DEFAULT_COMPONENT_DEFINITIONS,
    TEXT_COMPONENT_DEFINITION
  ].map((component) => JSON.stringify(component.type))

  await writeFile(
    path.join(outDir, 'element-types.d.ts'),
    'export type BuiltinElementType = ' + types.join(' | ') + '\n'
  )
  const entry = path.join(temp, 'workspace/common.d.ts')

  // Ship the same standalone catalog in the host SDK and embedded app.
  for (const [folder, registry] of [
    ['properties', 'inspector-registry'],
    ['workspace', 'component-registry']
  ]) {
    const source = await readFile(
      path.join(app, 'src', folder, registry + '.ts'),
      'utf8'
    )
    const ts = require('typescript')
    const { outputText } = ts.transpileModule(source, {
      compilerOptions: {
        target: ts.ScriptTarget.ES2022,
        module: ts.ModuleKind.ESNext
      }
    })

    await writeFile(path.join(outDir, registry + '.js'), outputText)
    await copyFile(
      path.join(temp, folder, registry + '.d.ts'),
      path.join(outDir, registry + '.d.ts')
    )
  }

  return entry
}
