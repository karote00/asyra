import { describe, it, expect } from 'vitest'
import type { SharedPublication } from '@asyra/factory'
import { createSession } from '../../init/session'
import { documentPublication } from '../../persistence/publication'

describe('ordered canonical application', () => {
  it('reapplies own acknowledged fields in server order without echo or history', async () => {
    const publications: SharedPublication[] = []
    const session = createSession({
      onPublication: (value) => {
        const p = documentPublication(value)

        if (p) {
          publications.push(p)
        }
      }
    })

    try {
      await session.start(document.createElement('div'))
      const id = session.commands.create('note')
      const create = publications[0]

      if (!create) {
        throw new Error('Missing creation')
      }

      await session.applyPublication(create, true)
      expect(session.core.getCanonicalElementCount()).toBe(1)
      session.commands.update([id], { fill: '#ff0000' })
      const red = publications.at(-1)

      session.commands.update([id], { fill: '#0000ff' })
      const blue = publications.at(-1)

      if (!red || !blue) {
        throw new Error('Missing fields')
      }

      const count = publications.length,
        history = session.core.getUndoHistoryDepth()

      await session.applyPublication(red)
      expect(session.projection.get(id)?.fill).toBe('#ff0000')
      await session.applyPublication(blue, true)
      expect(session.projection.get(id)?.fill).toBe('#0000ff')
      expect(publications).toHaveLength(count)
      expect(session.core.getUndoHistoryDepth()).toBe(history)
      await session.undo()
      expect(session.projection.get(id)?.fill).toBe('#ff0000')
    } finally {
      await session.dispose()
    }
  })
})

describe('ordered insertion acknowledgements', () => {
  it('moves an optimistic creation to its authoritative insertion slot', async () => {
    const publications: SharedPublication[] = []
    const session = createSession({
      onPublication: (p) => {
        const value = documentPublication(p)

        if (value) {
          publications.push(value)
        }
      }
    })

    try {
      await session.start(document.createElement('div'))
      const first = session.commands.create('note')
      const second = session.commands.create('note')
      const publication = publications.at(-1)

      if (!publication) {
        throw new Error('Missing creation')
      }

      const ordered = structuredClone(publication)

      for (const slice of ordered.slices) {
        for (const batch of slice.batches) {
          for (const delivery of batch.deliveries) {
            const payload = delivery.payload as {
              data?: { id?: string }
              index?: number
            }

            if (payload.data?.id === second) {
              payload.index = 0
            }
          }
        }
      }

      await session.applyPublication(ordered, true)
      const workspace = session.core.getElementData(
        session.core.getCurrentWorkspaceId()
      )

      expect(
        workspace && 'children' in workspace ? workspace.children : []
      ).toEqual([second, first])
      expect(session.core.getUndoHistoryDepth()).toBe(2)
    } finally {
      await session.dispose()
    }
  })
})
