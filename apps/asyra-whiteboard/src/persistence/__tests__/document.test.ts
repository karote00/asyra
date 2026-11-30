import { describe, it, expect } from 'vitest'
import { createSession } from '../../init/session'
import { readPortableDocument } from '../document'
import { DOCUMENT_VERSION, BOARD_PROPERTY } from '../../domain/model'

describe('portable document admission', () => {
  it('admits the canonical saved board and rejects invalid fields without changing it', async () => {
    const session = createSession()

    try {
      await session.start(globalThis.document.createElement('div'))
      const id = session.commands.create('note', { text: 'Portable note' })
      const core = await session.core.save()
      const document = { version: DOCUMENT_VERSION, core }

      expect(readPortableDocument(JSON.stringify(document)).core).toEqual(core)
      const property = Object.values(core.props).find(
        (value) => value.type === BOARD_PROPERTY
      )

      expect(property).toBeDefined()
      if (property) {
        Object.assign(property, { width: -1 })
      }

      expect(() => readPortableDocument(JSON.stringify(document))).toThrow()
      expect(session.projection.get(id)?.width).toBe(200)
      expect(() =>
        readPortableDocument(JSON.stringify({ version: 99, core }))
      ).toThrow('Unsupported')
    } finally {
      await session.dispose()
    }
  })
})

it('rejects broken identities, hierarchy, property references and bindings before replacement', async () => {
  const session = createSession()

  try {
    await session.start(globalThis.document.createElement('div'))
    const a = session.commands.create('rectangle')
    const b = session.commands.create('note', { x: 300 })

    session.commands.group([a, b])
    const saved = { version: DOCUMENT_VERSION, core: await session.core.save() }

    expect(() => readPortableDocument(JSON.stringify(saved))).not.toThrow()

    const mutate = (change: (value: typeof saved) => void) => {
      const value = structuredClone(saved)

      change(value)
      expect(() => readPortableDocument(JSON.stringify(value))).toThrow()
    }

    mutate((d) => {
      d.core.sceneTree.elements[a].id = 'mismatch'
    })
    mutate((d) => {
      d.core.sceneTree.elements[a].parentId = a
    })
    mutate((d) => {
      d.core.sceneTree.elements[a].props = { 'board-data': 'missing' } as never
    })
    mutate((d) => {
      Reflect.deleteProperty(d.core.sceneTree.elements, a)
    })
    mutate((d) => {
      d.core.sceneTree.workspace = 'missing'
    })
    mutate((d) => {
      const prop = Object.values(d.core.props).find(
        (p) => p.type === BOARD_PROPERTY
      )

      Object.assign(prop ?? {}, { start: { targetId: 'missing', u: 0, v: 0 } })
    })
    mutate((d) => {
      const prop = Object.values(d.core.props).find(
        (p) => p.type === BOARD_PROPERTY
      )

      Object.assign(prop ?? {}, { kind: 'frame' })
    })
    expect(session.core.getCanonicalElementCount()).toBe(3)
  } finally {
    await session.dispose()
  }
})
