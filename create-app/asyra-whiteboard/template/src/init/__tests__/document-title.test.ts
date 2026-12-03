import { it, expect, vi } from 'vitest'
import { createSession } from '../session'
import { publicationChanges } from '../../persistence/publication'

it('renames canonical workspace once, projects history and reloads the saved title', async () => {
  const session = createSession()
  let saved

  try {
    await session.start(document.createElement('div'))
    const previous = session.title.get()
    const changed = vi.fn()
    const scan = vi.fn(session.core.getAllElementData.bind(session.core))

    session.core.getAllElementData = scan

    session.title.subscribe(changed)
    session.commands.rename('Workshop - Q1')
    expect(session.title.get()).toBe('Workshop - Q1')
    expect(changed).toHaveBeenCalledTimes(1)
    expect(scan).not.toHaveBeenCalled()
    expect(session.projection.worldBuilds).toBe(0)
    expect(session.projection.outlineBuilds).toBe(0)
    expect(session.projection.labelBuilds).toBe(0)
    expect(session.core.getUndoHistoryDepth()).toBe(1)
    session.commands.rename('Workshop - Q1')
    expect(session.core.getUndoHistoryDepth()).toBe(1)
    expect(() => session.commands.rename('  ')).toThrow()
    await session.undo()
    expect(session.title.get()).toBe(previous)
    await session.redo()
    saved = await session.core.save()
    expect(saved.sceneTree.elements[saved.sceneTree.workspace]?.name).toBe(
      'Workshop - Q1'
    )
    changed.mockClear()
    session.commands.create('rectangle')
    expect(changed).not.toHaveBeenCalled()
  } finally {
    await session.dispose()
  }

  const reopened = createSession({ document: saved })

  try {
    await reopened.start(document.createElement('div'))
    expect(reopened.title.get()).toBe('Workshop - Q1')
  } finally {
    await reopened.dispose()
  }
})

it('admits rename publications through the same remote and read-only policy', async () => {
  const publications: Parameters<typeof publicationChanges>[0][] = []
  const session = createSession({ onPublication: (p) => publications.push(p) })
  let saved
  let update

  try {
    await session.start(document.createElement('div'))
    saved = await session.core.save()
    session.commands.rename('Shared planning')
    update = publications.at(-1)
    if (!update) {
      throw new Error('Missing rename publication')
    }

    expect(publicationChanges(update)[0]?.[0]?.kind).toBe('element-data')
  } finally {
    await session.dispose()
  }

  const peer = createSession({ document: saved, readOnly: true })

  try {
    await peer.start(document.createElement('div'))
    expect(() => peer.commands.rename('Forbidden')).toThrow('read-only')
    if (!update) {
      throw new Error('Missing rename publication')
    }

    await peer.applyPublication(update)
    expect(peer.title.get()).toBe('Shared planning')
    expect(peer.core.getUndoHistoryDepth()).toBe(0)
  } finally {
    await peer.dispose()
  }
})

it('settles own and concurrent renames in server order without echo or new history', async () => {
  const outbound: Parameters<typeof publicationChanges>[0][] = []
  const session = createSession({ onPublication: (p) => outbound.push(p) })

  try {
    await session.start(document.createElement('div'))
    session.commands.rename('Local title')
    const local = outbound.at(-1)

    if (!local) {
      throw new Error('Missing rename publication')
    }

    const remote = structuredClone(local)

    for (const slice of remote.slices) {
      for (const batch of slice.batches) {
        for (const delivery of batch.deliveries) {
          const value = delivery.payload as {
            changes?: { key: string; after: unknown }[]
          }

          for (const field of value.changes ?? []) {
            if (field.key === 'name') {
              field.after = 'Peer title'
            }
          }
        }
      }
    }

    const count = outbound.length

    await session.applyPublication(local, true)
    expect(session.title.get()).toBe('Local title')
    await session.applyPublication(remote)
    expect(session.title.get()).toBe('Peer title')
    await session.applyPublication(local, true)
    expect(session.title.get()).toBe('Local title')
    expect(outbound).toHaveLength(count)
    expect(session.core.getUndoHistoryDepth()).toBe(1)
  } finally {
    await session.dispose()
  }
})
