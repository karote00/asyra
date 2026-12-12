import { writeFile } from 'node:fs/promises'
import { expect as baseExpect, test } from '@playwright/test'
import type { probeStandardSpatialRendering } from './fixtures/standard-render.js'

const expect = baseExpect.configure({ timeout: 0 })

test.describe.configure({ timeout: 0 })

test('BIM members use the standard Framework scene projection', async ({
  page
}) => {
  await page.goto('/')
  await expect(page.locator('#status')).toContainText('Ready')
  await page.click('#taipei')
  await expect(page.locator('#status')).toContainText(
    'public-source reconstruction'
  )
  const projected = await page.evaluate(() => {
    const { core, model } = window.modelStudio
    const id = model.rows.keys().next().value

    if (!id) {
      throw new Error('The landmark has no member to project')
    }

    return {
      id,
      canonical: Boolean(core.getElementData(id)),
      projected: core.hasProjectedElement(id)
    }
  })

  expect(projected.canonical).toBe(true)
  expect(projected.projected).toBe(true)
})

for (const kind of ['member', 'spatial'] as const) {
  test(`${kind} standard registration applies canonical changes and history to the retained mesh`, async ({
    page
  }, info) => {
    await page.goto('/e2e/fixtures/standard-render.html')
    const result = (await page.evaluate(async (kind) => {
      const path = '/e2e/fixtures/standard-render.ts'
      const fixture = await import(/* @vite-ignore */ path)

      return fixture.probeStandardSpatialRendering(kind)
    }, kind)) as Awaited<ReturnType<typeof probeStandardSpatialRendering>>

    await writeFile(
      info.outputPath('handoff.json'),
      JSON.stringify(result, null, 2)
    )
    expect(result.projected).toBe(true)
    expect(result.controlPosition).toBe(5)
    expect(result.receipt.changed).toBe(true)
    expect(result.property).toEqual(result.expected)
    expect(result.visibilityApplied).toBe(true)
    expect(result.sameMesh).toBe(true)
    expect(result.initial).toEqual([0, 0, 0])
    expect(result.canonical).toEqual(result.expected)
    const expected =
      kind === 'spatial'
        ? [{ key: 'position', before: result.initial, after: result.expected }]
        : ['x', 'y', 'z'].map((key, index) => ({
            key,
            before: 0,
            after: result.expected[index]
          }))

    expect(result.moveCalls).toEqual(
      expected.map((field) => ({
        id: result.id,
        argumentCount: kind === 'member' ? 3 : 4,
        ...field
      }))
    )

    expect.soft(result.moved).toEqual(result.expected)
    expect.soft(result.undone).toEqual(result.initial)
    expect.soft(result.redone).toEqual(result.expected)
  })
}
