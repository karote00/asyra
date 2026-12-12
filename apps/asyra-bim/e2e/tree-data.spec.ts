import { test, expect } from '@playwright/test'

test.beforeEach(async ({ page }) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  for (let i = 0; i < 3; i++) {
    await page.click('#create-box')
    await page.locator('#viewport').click({ position: { x: 260, y: 260 } })
  }
})

test('tree row data changes retain controls and unrelated row identities', async ({
  page
}) => {
  const result = await page.evaluate(() => {
    const studio = window.modelStudio
    const rows = [
      ...document.querySelectorAll<HTMLElement>('#members [data-id]')
    ]
    const children = rows.map((row) => [...row.childNodes])
    const id = rows[0].dataset.id

    if (!id) {
      throw new Error('Missing row identity')
    }

    studio.actions.edit(id, { name: 'Renamed member' })

    return {
      names: rows.map((row) => row.textContent),
      retained: rows.map((row, i) =>
        children[i].every((child, n) => row.childNodes[n] === child)
      )
    }
  })

  expect(result.names[0]).toContain('Renamed member')
  expect(result.retained).toEqual([true, true, true])
})

test('adding a member does not rebuild already mounted row controls', async ({
  page
}) => {
  const result = await page.evaluate(() => {
    const studio = window.modelStudio
    const rows = [
      ...document.querySelectorAll<HTMLElement>('#members [data-id]')
    ]
    const children = rows.map((row) => [...row.childNodes])

    studio.actions.add([
      { ...[...studio.model.rows.values()][0].member, name: 'Added member' }
    ])

    return {
      count: document.querySelectorAll('#members [data-id]').length,
      retained: rows.map((row, i) =>
        children[i].every((child, n) => row.childNodes[n] === child)
      )
    }
  })

  expect(result.count).toBe(4)
  expect(result.retained).toEqual([true, true, true])
})

test('pose and camera changes do not publish tree content work', async ({
  page
}) => {
  const result = await page.evaluate(async () => {
    const studio = window.modelStudio
    const records: MutationRecord[] = []
    const observer = new MutationObserver((batch) => records.push(...batch))

    const host = document.querySelector('#members')

    if (!host) {
      throw new Error('Missing tree')
    }

    observer.observe(host, {
      childList: true,
      subtree: true,
      characterData: true
    })
    const row = [...studio.model.rows.values()][0]
    const builds = studio.model.preparation.builds

    studio.actions.edit(row.id, { position: [2, 3, 4] })
    studio.actions.orbit(0.1, 0.1)
    await new Promise(requestAnimationFrame)
    observer.disconnect()

    return {
      mutations: records.length,
      builds: studio.model.preparation.builds - builds
    }
  })

  expect(result).toEqual({ mutations: 0, builds: 0 })
})

test('metadata flags retain geometry and unrelated tree rows across history', async ({
  page
}) => {
  const result = await page.evaluate(() => {
    const studio = window.modelStudio
    const before = [...studio.model.rows.values()]
    const sibling = studio.model.hierarchy.rows.get(before[1].id)
    const read = studio.core.getElementComputedData.bind(studio.core)
    let reads = 0

    studio.core.getElementComputedData = (...args) => {
      reads++

      return read(...args)
    }

    const builds = studio.model.preparation.builds

    studio.actions.metadata(before[0].id, { lock: true, visible: false })
    studio.core.getElementComputedData = read
    const flags = {
      locked: studio.model.hierarchy.isLocked(before[0].id),
      visible: studio.model.hierarchy.isVisible(before[0].id)
    }

    return {
      flags,
      reads,
      builds: studio.model.preparation.builds - builds,
      retained: before.every((row) => studio.model.rows.get(row.id) === row),
      siblingRetained: studio.model.hierarchy.rows.get(before[1].id) === sibling
    }
  })

  expect(result).toEqual({
    flags: { locked: true, visible: false },
    reads: 0,
    builds: 0,
    retained: true,
    siblingRetained: true
  })
  await page.click('#undo')
  await expect(
    page
      .locator('#members [data-id]')
      .first()
      .getByRole('button', { name: 'Lock element', exact: true })
  ).toBeVisible()
  await expect(
    page
      .locator('#members [data-id]')
      .first()
      .getByRole('button', { name: 'Hide element', exact: true })
  ).toBeVisible()
})

test('unrelated hierarchy insertion does not republish resolved selection', async ({
  page
}) => {
  const count = await page.evaluate(() => {
    const r = window.modelStudio
    const row = [...r.model.rows.values()][0]

    r.actions.selectMany([row.id])
    let count = 0
    const release = r.core.onUIPropertyChange('model.selected-members', () => {
      count++
    })

    count = 0
    r.actions.add([{ ...row.member, name: 'Unrelated member' }])
    release()

    return count
  })

  expect(count).toBe(0)
})
