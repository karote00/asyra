import { test, expect } from '@playwright/test'
import { createColumn } from './member-input.js'

test.describe.configure({ timeout: 0 })

test('mounted position controls declare their computation and dependencies to UI Context', async ({
  page
}, info) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await createColumn(page)
  await expect(page.locator('[name=position-0]')).toBeVisible()
  const definitions = await page.evaluate(() => {
    const { registry } =
      window.modelStudio.core.getPresetDependencies().uiContext

    return registry.getSelectionTriggeredKeys().map((key) => {
      const registration = registry.getRegistration(key)

      return {
        key,
        aggregate: registration?.aggregate === true,
        compute: typeof registration?.compute === 'function',
        trigger: registration?.triggers
      }
    })
  })

  await info.attach('registered-properties', {
    body: JSON.stringify(definitions),
    contentType: 'application/json'
  })
  for (const [index, axis] of ['x', 'y', 'z'].entries()) {
    expect(
      definitions.find(
        (definition) => definition.key === 'model.inspector.position-' + index
      )
    ).toMatchObject({
      aggregate: true,
      compute: true,
      trigger: {
        action: 'updateElementComputedData',
        keys: [axis, 'geometry', 'scale', 'rotation'],
        onSelectionChange: true
      }
    })
  }
})

test('tree and selection use the canonical UI Context projections', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await createColumn(page)
  const evidence = await page.evaluate(() => {
    const r = window.modelStudio
    const ids = r.core.getUIProperty<string[]>('flattenedElementIds')
    const map =
      r.core.getUIProperty<Record<string, { name: string }>>('elementDataMap')
    const selected = r.core.getUIProperty<Set<string>>('elementSelection')
    const [id] = r.model.rows.keys()

    return { ids, name: map?.[id]?.name, selected: [...(selected ?? [])], id }
  })

  expect(evidence.ids).toContain(evidence.id)
  expect(evidence.name).toBeTruthy()
  expect(evidence.selected).toEqual([evidence.id])
})

test('toolbar reflects system-owned tool changes and creation completion', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.click('#create-box')
  await expect(page.locator('#create-box')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  expect(
    await page.evaluate(() =>
      window.modelStudio.core.getSystemProperty('primaryTool')
    )
  ).toBe('create-box')
  await page.locator('#viewport').click({ position: { x: 260, y: 260 } })
  await expect(page.locator('#mode-select')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await expect(page.locator('#create-box')).toHaveAttribute(
    'aria-pressed',
    'false'
  )
  await page.evaluate(() =>
    window.modelStudio.core.setSystemProperty('primaryTool', 'orbit')
  )
  await expect(page.locator('#mode-orbit')).toHaveAttribute(
    'aria-pressed',
    'true'
  )
  await expect(page.locator('#mode-select')).toHaveAttribute(
    'aria-pressed',
    'false'
  )
})

test('reordering an unselected sibling keeps selected UI input and values intact', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  for (let i = 0; i < 3; i++) {
    await createColumn(page)
  }

  const evidence = await page.evaluate(() => {
    const r = window.modelStudio
    const [selected, , moved] = [...r.model.rows.keys()]

    r.actions.selectMany([selected])
    const { uiContext } = r.core.getPresetDependencies()
    const original = uiContext.recomputeSelectionProperties
    let renewals = 0

    uiContext.recomputeSelectionProperties = function (...args) {
      renewals++

      return original.apply(this, args)
    }

    const before = uiContext.get('model.inspector.position-0')

    try {
      r.actions.moveHierarchy({
        elementIds: [moved],
        targetParentId: r.core.getCurrentWorkspaceId(),
        targetIndex: 0
      })

      return {
        renewals,
        selected,
        ids: [...(r.core.getSelection('element')?.getSelectedIds() ?? [])],
        before,
        after: uiContext.get('model.inspector.position-0'),
        first: r.model.hierarchy.rows.get(r.core.getCurrentWorkspaceId())
          ?.children?.[0],
        moved
      }
    } finally {
      uiContext.recomputeSelectionProperties = original
    }
  })

  expect(evidence.renewals).toBe(0)
  expect(evidence.ids).toEqual([evidence.selected])
  expect(typeof evidence.before).toBe('number')
  expect(evidence.after).toBe(evidence.before)
  expect(evidence.first).toBe(evidence.moved)
})
