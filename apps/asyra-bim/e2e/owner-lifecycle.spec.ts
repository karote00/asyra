import { modelReader } from './stored-model.js'
import { test, expect as baseExpect } from '@playwright/test'
import { createColumn } from './member-input.js'

const expect = baseExpect.configure({ timeout: 0 })

test.describe.configure({ timeout: 0 })

test('all member owners stay independent through duplication, deletion, Undo and reopening', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await createColumn(page)
  const read = await modelReader(page)
  const evidence = await read.evaluate(async (storedModel) => {
    const r = window.modelStudio
    const [id, original] = [...r.model.rows][0]

    if (original.member.geometry.kind === 'affine-solid') {
      throw new Error('Expected column')
    }

    r.actions.selectMany([id])
    const [copy] = r.actions.duplicate()
    const slots = r.core
      .getComponentPropertyRelations('model-member')
      .map(({ propertyName }) => propertyName)

    const ownerIds = () =>
      r.core
        .readElementPropertyTargets(
          [id, copy].flatMap((elementId) =>
            slots.map((propertyName) => ({ elementId, propertyName, path: [] }))
          )
        )
        .map(({ propertyId }) => propertyId)

    const before = ownerIds()

    r.actions.edit(copy, {
      position: [4, 5, 6],
      rotation: [0, Math.sin(0.1), 0, Math.cos(0.1)],
      scale: [2, 0.5, 3],
      geometry: {
        ...original.member.geometry,
        height: original.member.geometry.height + 2
      },
      fill: { ...original.member.fill, color: '#aabbcc', opacity: 0.6 },
      role: 'copy-role'
    })
    const edited = r.model.rows.get(copy)?.member
    const unchangedOriginal = r.model.rows.get(id) === original

    r.actions.remove([copy])
    const removed = !r.model.rows.has(copy)

    await r.actions.undo()
    const restored = r.model.rows.get(copy)?.member
    const after = ownerIds()

    await r.actions.save()
    const encoded = await storedModel()

    if (!encoded) {
      throw new Error('Missing durable document')
    }

    const stored = JSON.parse(encoded)

    return {
      id,
      copy,
      original: original.member,
      edited,
      unchangedOriginal,
      removed,
      restored,
      before,
      after,
      storedTypes: Object.values(
        stored.core.props as Record<string, { type: string }>
      ).map(({ type }) => type),
      version: stored.version
    }
  })

  await read.dispose()
  expect(evidence.unchangedOriginal && evidence.removed).toBe(true)
  expect(evidence.before).toHaveLength(12)
  expect(new Set(evidence.before).size).toBe(12)
  expect(evidence.after).toEqual(evidence.before)
  expect(evidence.restored).toEqual(evidence.edited)
  expect(evidence.version).toBe('8.0.0')
  expect(evidence.storedTypes).toEqual([
    'model-member-data',
    'model-member-data'
  ])
  await page.reload()
  await expect(page.locator('#status')).toContainText('Ready')
  const loaded = await page.evaluate(({ id, copy }) => {
    const r = window.modelStudio
    const slots = r.core
      .getComponentPropertyRelations('model-member')
      .map(({ propertyName }) => propertyName)
    const ids = r.core
      .readElementPropertyTargets(
        [id, copy].flatMap((elementId) =>
          slots.map((propertyName) => ({ elementId, propertyName, path: [] }))
        )
      )
      .map(({ propertyId }) => propertyId)

    return {
      original: r.model.rows.get(id)?.member,
      copy: r.model.rows.get(copy)?.member,
      uniqueOwners: new Set(ids).size
    }
  }, evidence)

  expect(loaded).toEqual({
    original: evidence.original,
    copy: evidence.edited,
    uniqueOwners: 12
  })
})
