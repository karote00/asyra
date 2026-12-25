import { openAssets, referencedAssets } from '../assets/store'
import { settleCooperativeRenderSlice } from '@asyra/reactive-events'
import type { createSession } from '../init/session'
import { DOCUMENT_VERSION } from '../domain/model'
import { readPortableDocument, type PortableDocument } from './document'
import { openJournal } from './journal'

export async function captureDocument(
  session: ReturnType<typeof createSession>
): Promise<PortableDocument> {
  const core = await session.core.save()
  const ids = referencedAssets(core)
  const assets = ids.length ? await session.assets?.export(ids) : []

  if (ids.length && !assets) {
    throw new Error('Missing image provider')
  }

  return { version: DOCUMENT_VERSION, core, assets }
}

export async function exportDocument(
  session: ReturnType<typeof createSession>
) {
  return new Blob([JSON.stringify(await captureDocument(session), null, 2)], {
    type: 'application/json'
  })
}

export async function importDocument(file: File): Promise<string> {
  if (file.size > 64 * 1024 * 1024) {
    throw new Error('Document exceeds 64 MiB')
  }

  const document = readPortableDocument(await file.text())
  const assets = await openAssets()

  try {
    await assets.import(document.assets ?? [])
    await assets.prepare(referencedAssets(document.core))
  } finally {
    await assets.dispose()
  }

  const id = crypto.randomUUID()
  const journal = await openJournal(id)

  try {
    await journal.initialize(document.core)
  } finally {
    journal.close()
  }

  return id
}

export async function exportPng(session: ReturnType<typeof createSession>) {
  if (!session.projection.getIds().length) {
    throw new Error('Add an object before exporting PNG')
  }

  await settleCooperativeRenderSlice()
  const snapshot = session.projection.labelViewport.capture(() =>
    session.core.captureElementSnapshot(
      session.core.getCurrentWorkspaceId(),
      1024
    )
  )

  if (!snapshot.dataUrl) {
    throw new Error('The renderer could not capture the board')
  }

  return snapshot.dataUrl
}

export function download(value: Blob | string, name: string) {
  const url = typeof value === 'string' ? value : URL.createObjectURL(value)
  const link = document.createElement('a')

  link.href = url
  link.download = name
  link.click()
  if (typeof value !== 'string') {
    setTimeout(() => URL.revokeObjectURL(url), 1000)
  }
}
