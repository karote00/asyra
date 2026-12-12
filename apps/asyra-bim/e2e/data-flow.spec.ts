import { test, expect } from '@playwright/test'
import { SharedDataChannelNames, type SceneTreeChange } from '@asyra/utils'
import { createColumn } from './member-input.js'

for (const field of [
  'position',
  'rotation',
  'fill',
  'geometry',
  'role',
  'name'
] as const) {
  test(`editing ${field} publishes only that semantic field`, async ({
    page
  }) => {
    await page.goto('/')
    await expect(page.locator('#status')).toContainText('Ready')
    await createColumn(page)
    const result = await page.evaluate(
      ({ field, sceneChannel }) => {
        const runtime = window.modelStudio
        const row = [...runtime.model.rows.values()][0]
        const member = row.member
        const propertyKeys: string[] = []
        const sceneKeys: string[] = []
        const releasePublication = runtime.core.subscribeToSharedPublication(
          (publication) => {
            for (const slice of publication.slices) {
              for (const batch of slice.batches) {
                for (const delivery of batch.deliveries) {
                  const payload = delivery.payload as { key?: string }

                  if (typeof payload.key === 'string') {
                    propertyKeys.push(payload.key)
                  }
                }
              }
            }
          }
        )

        runtime.core.registerDataChannelObserver<SceneTreeChange>({
          name: 'test.scene-fields',
          channel: sceneChannel,

          onBatch: (changes) => {
            for (const change of changes) {
              if ('changes' in change && Array.isArray(change.changes)) {
                for (const value of change.changes) {
                  sceneKeys.push(value.key)
                }
              }
            }
          }
        })

        try {
          const next = structuredClone(member) as {
            -readonly [K in keyof typeof member]: (typeof member)[K]
          }

          switch (field) {
            case 'position':
              next.position = [1, 2, 3]
              break
            case 'rotation':
              next.rotation = [0, Math.sin(0.1), 0, Math.cos(0.1)]
              break
            case 'fill':
              next.fill = { ...next.fill, color: '#123456' }
              break
            case 'geometry':
              if (next.geometry.kind === 'affine-solid') {
                throw new Error('Expected primitive fixture')
              }

              next.geometry = { ...next.geometry, height: 7 }
              break
            case 'role':
              next.role = 'edited-role'
              break
            case 'name':
              next.name = 'Renamed member'
              break
          }

          runtime.actions.edit(row.id, next)

          return {
            propertyKeys: [...new Set(propertyKeys)],
            sceneKeys: [...new Set(sceneKeys)]
          }
        } finally {
          releasePublication()
          runtime.core.unregisterDataChannelObserver('test.scene-fields')
        }
      },
      { field, sceneChannel: SharedDataChannelNames.SCENE_TREE }
    )

    const changed = field === 'position' ? ['x', 'y', 'z'] : [field]

    expect(result.propertyKeys).toEqual(field === 'name' ? [] : changed)
    expect(result.sceneKeys).toEqual(field === 'name' ? ['name'] : [])
  })
}

test('position updates leave filtered scene-tree DOM untouched', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await createColumn(page)
  await page.locator('#search').fill('Column')
  const result = await page.evaluate(async () => {
    const runtime = window.modelStudio
    const row = [...runtime.model.rows.values()][0]
    const tree = document.querySelector('#members')

    if (!tree) {
      throw new Error('Missing scene tree')
    }

    const observer = new MutationObserver(() => undefined)

    observer.observe(tree, {
      subtree: true,
      attributes: true,
      characterData: true,
      childList: true
    })
    try {
      runtime.actions.edit(row.id, { ...row.member, position: [2, 3, 4] })

      return observer.takeRecords().map((record) => ({
        type: record.type,
        attribute: record.attributeName
      }))
    } finally {
      observer.disconnect()
    }
  })

  expect(result).toEqual([])
})

test('non-geometric edits retain geometry preparation and selection feedback', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await createColumn(page)
  await page.mouse.move(0, 0)
  const result = await page.evaluate(async () => {
    const runtime = window.modelStudio

    await new Promise((resolve) =>
      requestAnimationFrame(() => requestAnimationFrame(resolve))
    )
    const row = [...runtime.model.rows.values()][0]
    const prepare = runtime.model.preparation.prepare.bind(
      runtime.model.preparation
    )
    let preparations = 0

    runtime.model.preparation.prepare = (...args) => {
      preparations++

      return prepare(...args)
    }

    const before = runtime.getSelectionFeedback().draws

    try {
      runtime.actions.edit(row.id, {
        ...row.member,
        fill: { ...row.member.fill, color: '#123456' }
      })
      await new Promise((resolve) =>
        requestAnimationFrame(() => requestAnimationFrame(resolve))
      )

      return {
        preparations,
        draws: runtime.getSelectionFeedback().draws - before,
        shapeRetained: runtime.model.rows.get(row.id)?.shape === row.shape
      }
    } finally {
      runtime.model.preparation.prepare = prepare
    }
  })

  expect(result).toEqual({ preparations: 0, draws: 0, shapeRetained: true })
})

test('normal partial edits consume computed detail directly and retain unrelated rows', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await createColumn(page)
  await createColumn(page)
  const result = await page.evaluate(() => {
    const runtime = window.modelStudio
    const [first, second] = [...runtime.model.rows.values()]
    const read = runtime.core.getElementComputedData.bind(runtime.core)
    const reads: { id: string; fields: readonly string[] | undefined }[] = []

    runtime.core.getElementComputedData = (id, fields) => {
      reads.push({ id, fields })

      return read(id, fields)
    }

    try {
      runtime.actions.edit(first.id, { position: [2, 3, 4] })

      return {
        reads,
        siblingRetained: runtime.model.rows.get(second.id) === second,
        shapeRetained: runtime.model.rows.get(first.id)?.shape === first.shape
      }
    } finally {
      runtime.core.getElementComputedData = read
    }
  })

  expect(result.siblingRetained).toBe(true)
  expect(result.shapeRetained).toBe(true)
  expect(result.reads).toEqual([])
})

test('adding and undoing one member retain unrelated landmark hierarchy', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.click('#taipei')
  await expect(page.locator('#status')).toContainText(
    'public-source reconstruction'
  )
  const result = await page.evaluate(async () => {
    const runtime = window.modelStudio
    const template = [...runtime.model.rows.values()][0].member
    const children = runtime.core.getElementChildren.bind(runtime.core)
    const read = runtime.core.getElementData.bind(runtime.core)
    let childrenReads = 0
    let dataReads = 0

    runtime.core.getElementChildren = (...args) => {
      childrenReads++

      return children(...args)
    }

    runtime.core.getElementData = (...args) => {
      dataReads++

      return read(...args)
    }

    const count = runtime.model.rows.size

    try {
      runtime.actions.add([{ ...template, name: 'Added member' }])
      const added = runtime.model.rows.size

      await runtime.actions.undo()

      return {
        childrenReads,
        dataReads,
        added,
        restored: runtime.model.rows.size,
        count
      }
    } finally {
      runtime.core.getElementChildren = children
      runtime.core.getElementData = read
    }
  })

  expect(result.added).toBe(result.count + 1)
  expect(result.restored).toBe(result.count)
  expect(result.childrenReads).toBeLessThanOrEqual(4)
  expect(result.dataReads).toBeLessThanOrEqual(4)
})

test('Inspector position changes write only dependent controls', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await createColumn(page)
  const writes = await page.evaluate(async () => {
    const inputs = [
      ...document.querySelectorAll<HTMLInputElement>('#properties input')
    ]
    const descriptors = inputs.map((input) =>
      Object.getOwnPropertyDescriptor(input, 'value')
    )
    const writes: string[] = []

    inputs.forEach((input, index) => {
      const descriptor = descriptors[index]
      const name = input.name

      if (!descriptor?.set) {
        throw new Error('Missing shared input value setter')
      }

      Object.defineProperty(input, 'value', {
        ...descriptor,

        set(value: string) {
          writes.push(name)
          descriptor.set?.call(input, value)
        }
      })
    })
    try {
      const runtime = window.modelStudio
      const row = [...runtime.model.rows.values()][0]

      runtime.actions.edit(row.id, { position: [2, 3, 4] })
      await new Promise(requestAnimationFrame)
      await new Promise(requestAnimationFrame)

      return writes
    } finally {
      inputs.forEach((input, index) => {
        const descriptor = descriptors[index]

        if (descriptor) {
          Object.defineProperty(input, 'value', descriptor)
        }
      })
    }
  })

  expect(writes.sort()).toEqual(['position-0', 'position-1', 'position-2'])
})
