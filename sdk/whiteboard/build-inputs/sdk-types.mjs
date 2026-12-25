import path from 'node:path'
import { writeFile } from 'node:fs/promises'

export async function prepare(temporary) {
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
export type { SharedPublication } from '@asyra/factory'
`
  )

  return entry
}
