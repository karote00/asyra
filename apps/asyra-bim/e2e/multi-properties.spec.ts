import { test, expect } from './render-test.js'

test('mixed selection edits compatible fields atomically and preserves different values on untouched fields', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  for (let i = 0; i < 2; i++) {
    await page.click('#create-box')
    await page
      .locator('#viewport')
      .click({ position: { x: 260 + i * 30, y: 260 } })
  }

  await page.locator('#viewport').focus()
  await page.keyboard.press('Meta+a')
  await expect(page.locator('#properties')).toBeVisible()
  const before = await page.evaluate(() => ({
    positions: [...window.modelStudio.model.rows.values()].map(
      (row) => row.member.position
    ),
    history: window.modelStudio.core.getUndoHistoryDepth()
  }))

  await expect(page.locator('[name=position-0]')).toHaveAttribute(
    'placeholder',
    'Mixed'
  )
  await page.locator('[name=position-0]').fill('12.3456789')
  await page.locator('[name=position-0]').press('Enter')
  const after = await page.evaluate(() => ({
    positions: [...window.modelStudio.model.rows.values()].map(
      (row) => row.member.position
    ),
    history: window.modelStudio.core.getUndoHistoryDepth()
  }))

  expect(after.positions.map((p) => p[0])).toEqual([12.3456789, 12.3456789])
  expect(after.positions.map((p) => p.slice(1))).toEqual(
    before.positions.map((p) => p.slice(1))
  )
  expect(after.history).toBe(before.history + 1)
  await page.click('#undo')
  expect(
    await page.evaluate(() =>
      [...window.modelStudio.model.rows.values()].map(
        (row) => row.member.position
      )
    )
  ).toEqual(before.positions)
})

test('a shared property edit publishes one batch and rejects invalid input before writing', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  for (let i = 0; i < 3; i++) {
    await page.click('#create-box')
    await page.locator('#viewport').click({ position: { x: 260, y: 260 } })
  }

  const result = await page.evaluate(() => {
    const r = window.modelStudio
    const ids = [...r.model.rows.keys()]

    r.actions.selectMany(ids)
    const notices: unknown[] = []
    const unsubscribe = r.core.onUIPropertyChange(
      'model.inspector.position-0',
      (value) => notices.push(value)
    )

    notices.length = 0
    const update = r.core.updateElementProperties.bind(r.core)
    let canonicalCalls = 0
    const payloadFields: string[][] = []

    r.core.updateElementProperties = (...args) => {
      canonicalCalls++
      payloadFields.push(...args[0].map(({ values }) => Object.keys(values)))

      return update(...args)
    }

    r.actions.editMany(
      ids.map((id) => ({ id, values: { position: [1, 2, 3] as const } }))
    )
    const notifications = notices.slice()
    const batchCalls = canonicalCalls

    canonicalCalls = 0
    const writes = notices.length
    let rejected = false

    try {
      r.actions.editMany([
        { id: ids[0], values: { position: [9, 9, 9] } },
        { id: ids[1], values: { position: [NaN, 0, 0] } }
      ])
    } catch {
      rejected = true
    }

    r.core.updateElementProperties = update
    unsubscribe()

    return {
      notifications,
      batchCalls,
      payloadFields,
      invalidCalls: canonicalCalls,
      rejected,
      invalidPublications: notices.length - writes
    }
  })

  expect(result).toEqual({
    notifications: [1],
    batchCalls: 1,
    payloadFields: Array.from({ length: 3 }, () => ['x', 'y', 'z']),
    invalidCalls: 0,
    rejected: true,
    invalidPublications: 0
  })
})

test('multi-selection dimensions reuse geometry preparation once per member', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.click('#create-box')
  await page.locator('#viewport').click({ position: { x: 260, y: 260 } })
  const calls = await page.evaluate(() => {
    const r = window.modelStudio
    const original = [...r.model.rows.values()][0].member
    const ids = r.actions.add(
      Array.from({ length: 20 }, () => ({
        ...original,
        scale: [2, 1, 1] as const
      }))
    )

    r.actions.select(null)
    const preparation = r.model.preparation
    const prepare = preparation.prepare.bind(preparation)
    let calls = 0

    preparation.prepare = (member, previous) => {
      calls++

      return prepare(member, previous)
    }

    try {
      r.actions.selectMany(ids)

      return calls
    } finally {
      preparation.prepare = prepare
    }
  })

  expect(calls).toBe(20)
})
