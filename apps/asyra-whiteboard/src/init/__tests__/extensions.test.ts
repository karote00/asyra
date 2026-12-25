import { expect, it } from 'vitest'
import { createSession } from '../session'
import { documentPublication } from '../../persistence/publication'
import { readPortableDocument } from '../../persistence/document'
import { exportDocument } from '../../persistence/transfer'
import type { SharedPublication } from '@asyra/factory'
import type { NodeFields } from '../../domain/model'

const ticket = {
  id: 'ticket',
  name: 'Ticket',
  shape: 'rectangle' as const,
  fields: { status: 'open', estimate: 0, approved: false }
}

it('edits typed node fields through canonical history and preserves clipboard and load', async () => {
  const session = createSession({ nodes: [ticket] })
  let saved = ''
  let id = ''

  try {
    await session.start(document.createElement('div'))
    id = session.commands.createNode('ticket', { x: 30 }, { estimate: 5 })
    const other = session.commands.create('note')
    const builds = session.projection.outlineBuilds
    const reads = session.projection.reads
    let notifications = 0
    const release = session.projection.subscribe(other, () => notifications++)

    session.commands.updateFields([id], { status: 'done' })
    expect(session.projection.get(id)?.fields).toEqual({
      status: 'done',
      estimate: 5,
      approved: false
    })
    expect(session.projection.reads - reads).toBe(1)
    expect(session.projection.outlineBuilds).toBe(builds)
    expect(notifications).toBe(0)
    const depth = session.core.getUndoHistoryDepth()

    session.commands.updateFields([id], { status: 'done' })
    expect(session.core.getUndoHistoryDepth()).toBe(depth)
    await session.undo()
    expect(session.projection.get(id)?.fields.status).toBe('open')
    await session.redo()
    const [copy] = session.commands.paste(session.commands.copy([id]))

    expect(session.projection.get(copy)?.fields).toEqual(
      session.projection.get(id)?.fields
    )
    release()
    const blob = await exportDocument(session)

    saved = await new Promise<string>((resolve, reject) => {
      const reader = new FileReader()

      reader.onload = () => resolve(String(reader.result))
      reader.onerror = () => reject(reader.error)
      reader.readAsText(blob)
    })
  } finally {
    await session.dispose()
  }

  const restoredDocument = readPortableDocument(saved)

  expect(() => createSession({ document: restoredDocument.core })).toThrow(
    'Unknown node type: ticket'
  )
  const restored = createSession({
    document: restoredDocument.core,
    nodes: [ticket]
  })

  try {
    await restored.start(globalThis.document.createElement('div'))
    expect(restored.projection.get(id)?.nodeType).toBe('ticket')
    expect(restored.projection.get(id)?.fields.estimate).toBe(5)
  } finally {
    await restored.dispose()
  }
})

it('rejects invalid schemas and field batches before canonical writes', async () => {
  expect(() => createSession({ nodes: [ticket, ticket] })).toThrow('registered')
  expect(() =>
    createSession({ nodes: [{ ...ticket, id: '__proto__' }] })
  ).toThrow()
  expect(() =>
    createSession({ nodes: [{ ...ticket, fields: { amount: NaN } }] })
  ).toThrow()
  const session = createSession({ nodes: [ticket] })

  try {
    await session.start(document.createElement('div'))
    const id = session.commands.createNode('ticket')
    const plain = session.commands.create('rectangle')
    const depth = session.core.getUndoHistoryDepth()

    const invalid: NodeFields[] = [{ estimate: 'bad' }, { unknown: true }]

    for (const fields of invalid) {
      expect(() => session.commands.updateFields([id], fields)).toThrow()
    }

    expect(() =>
      session.commands.updateFields([id, plain], { status: 'done' })
    ).toThrow()
    expect(() => session.commands.update([id], { nodeType: '' })).toThrow(
      'immutable'
    )
    expect(session.projection.get(id)?.fields.status).toBe('open')
    expect(session.core.getUndoHistoryDepth()).toBe(depth)
  } finally {
    await session.dispose()
  }
})

it('admits remote custom fields through the same schema without echo or local history', async () => {
  const publications: SharedPublication[] = []
  const session = createSession({
    nodes: [ticket],

    onPublication: (value) => {
      const p = documentPublication(value)

      if (p) {
        publications.push(p)
      }
    }
  })

  try {
    await session.start(document.createElement('div'))
    const id = session.commands.createNode('ticket')

    session.commands.updateFields([id], { estimate: 8 })
    const valid = publications.at(-1)

    if (!valid) {
      throw new Error('Missing publication')
    }

    const invalid = structuredClone(valid)

    for (const slice of invalid.slices) {
      for (const batch of slice.batches) {
        for (const delivery of batch.deliveries) {
          const payload = delivery.payload as { key?: string; after?: unknown }

          if (payload.key === 'fields') {
            payload.after = { ...ticket.fields, estimate: 'bad' }
          }
        }
      }
    }

    const count = publications.length
    const depth = session.core.getUndoHistoryDepth()

    await expect(session.applyPublication(invalid)).rejects.toThrow('estimate')
    await session.applyPublication(valid, true)
    expect(session.projection.get(id)?.fields.estimate).toBe(8)
    expect(publications).toHaveLength(count)
    expect(session.core.getUndoHistoryDepth()).toBe(depth)
  } finally {
    await session.dispose()
  }
})
