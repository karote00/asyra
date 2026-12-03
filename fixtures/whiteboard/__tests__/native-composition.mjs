import assert from 'node:assert/strict'
import { expect } from '@playwright/test'
import { withConsumer } from './consumer-support.mjs'

export async function verifyPolicy() {
  await withConsumer('readme', async (page) => {
    await page.waitForFunction(() => globalThis.fixture)
    const result = await page.evaluate(async () => {
      const { editor } = globalThis.fixture

      await editor.setTool('rectangle')
      const pending = editor.setReadOnly(true)
      const awaited = typeof pending?.then === 'function'

      await pending
      const tool = editor.getTool()

      await editor.setReadOnly(false)

      return { awaited, tool, editable: !editor.getReadOnly() }
    })

    assert.deepEqual(result, { awaited: true, tool: 'select', editable: true })
  })
}

export async function verifyComposition(development) {
  await withConsumer(
    'readme',
    async (page) => {
      await page.waitForFunction(() => globalThis.fixture)
      await expect(page.locator('#board canvas')).toHaveCount(1)
      await expect(page.locator('iframe')).toHaveCount(0)
      const frame = page.locator('#board [data-workspace-host]')
      const canvas = frame.locator('canvas')

      await expect(canvas).toHaveCount(1)
      const before = await canvas.elementHandle()

      await page.evaluate(() => {
        const board = globalThis.fixture.editor

        board.updateUI({
          tools: ['arrow', 'select'],
          inspectorSections: ['stroke', 'position']
        })
        const a = board.create('rectangle', { x: 100, width: 100 })
        const b = board.create('rectangle', { x: 300, width: 150 })

        board.select([a, b])
        globalThis.fixture.ids = [a, b]
      })
      const tools = frame
        .getByRole('navigation', { name: 'Drawing tools' })
        .getByRole('button')

      await expect(tools).toHaveCount(2)
      const panel = frame.getByRole('complementary')

      await expect(panel).toBeVisible()
      const panelStyle = await panel.evaluate((node) => {
        const style = globalThis.getComputedStyle(node)

        return {
          border: style.borderTopWidth,
          shadow: style.boxShadow,
          bottom: node.getBoundingClientRect().bottom
        }
      })
      const zoom = await frame
        .getByRole('navigation', { name: 'Zoom controls' })
        .boundingBox()

      assert.ok(
        panelStyle.bottom < zoom.y,
        'Inspector must clear zoom controls inside a shorter host'
      )
      assert.equal(panelStyle.border, '1px')
      assert.notEqual(panelStyle.shadow, 'none')
      await expect(tools.first()).toHaveAccessibleName('Arrow')
      await expect(frame.getByLabel('Fill hex', { exact: true })).toHaveCount(0)
      await expect(frame.getByLabel('Width', { exact: true })).toHaveAttribute(
        'placeholder',
        'Mixed'
      )
      assert.deepEqual(
        await frame
          .locator('aside section')
          .evaluateAll((nodes) =>
            nodes.map((n) => n.getAttribute('aria-label'))
          ),
        ['Stroke', 'Position']
      )
      const values = await page.evaluate(async () => {
        const { editor, ids } = globalThis.fixture
        const seen = []

        const read = () => editor.getInspectorValue('width')

        seen.push(read())
        const stop = editor.observeInspectorValue('width', () =>
          seen.push(read())
        )

        editor.update(ids, { fill: '#ff8800' })
        editor.update(ids, { width: 120 })
        await editor.undo()
        stop()
        await editor.redo()
        for (const invalid of [
          { tools: ['arrow', 'arrow'] },
          { inspectorSections: ['fake'] }
        ]) {
          let rejected = false

          try {
            editor.updateUI(invalid)
          } catch {
            rejected = true
          }

          if (!rejected) {
            throw new Error('Accepted invalid UI selection')
          }
        }

        await editor.setReadOnly(true)
        await editor.setReadOnly(false)

        return seen
      })

      assert.deepEqual(values, [
        { state: 'mixed' },
        { state: 'value', value: 120 },
        { state: 'mixed' }
      ])
      await page.locator('#board').evaluate((host) => {
        host.style.width = '800px'
      })
      await expect.poll(() => canvas.evaluate((c) => c.clientWidth)).toBe(800)
      assert.equal(await before.evaluate((node) => node.isConnected), true)
      await page.evaluate(async () => {
        const { editor, ids } = globalThis.fixture

        await editor.replaceDocument(await editor.getDocument())
        editor.select(ids)
      })
      await expect(canvas).toHaveCount(1)
      await expect(tools).toHaveCount(2)
      await expect(frame.getByLabel('Width', { exact: true })).toHaveValue(
        '120'
      )
      await expect(frame.getByLabel('Fill hex', { exact: true })).toHaveCount(0)
    },
    { development }
  )
}

export async function verifyReactScope() {
  await withConsumer(
    'react-scope.js',
    async (page) => {
      const first = page.getByRole('button', { name: 'First', exact: true })
      const second = page.getByRole('button', { name: 'Second', exact: true })

      await expect(first).toBeEnabled()
      await expect(second).toBeEnabled()
      assert.equal(page.frames().length, 1)
      assert.equal(
        await page.evaluate(
          () =>
            globalThis.performance
              .getEntriesByType('resource')
              .filter((e) =>
                /\/workspace(?!-assets-)(?:-[\w-]+)?\.js(?:\?|$)/.test(e.name)
              ).length
        ),
        1
      )
      await page.getByRole('application').first().focus()
      await page.keyboard.press('r')
      await expect(
        page.getByRole('button', { name: 'Rectangle', exact: true }).first()
      ).toHaveAttribute('aria-pressed', 'true')
      await expect(
        page.getByRole('button', { name: 'Select', exact: true }).last()
      ).toHaveAttribute('aria-pressed', 'true')
      await first.focus()
      await page.keyboard.press('v')
      await expect(
        page.getByRole('button', { name: 'Rectangle', exact: true }).first()
      ).toHaveAttribute('aria-pressed', 'true')
      await first.click()
      await expect(
        page
          .locator('[data-workspace-host]')
          .first()
          .getByRole('button', { name: 'Rectangle', exact: true })
      ).toHaveAttribute('aria-pressed', 'true')
      await expect(
        page
          .locator('[data-workspace-host]')
          .last()
          .getByRole('button', { name: 'Select', exact: true })
      ).toHaveAttribute('aria-pressed', 'true')
      await page.getByRole('button', { name: 'Close first' }).click()
      await expect(first).toBeDisabled()
      await expect(second).toBeEnabled()
      await expect(page.locator('[data-workspace-host]')).toHaveCount(1)
    },
    { react: true }
  )
}

export async function verifyReplacement() {
  await withConsumer('readme', async (page) => {
    await page.waitForFunction(() => globalThis.fixture)
    const result = await page.evaluate(async () => {
      const { editor } = globalThis.fixture
      const id = editor.create('rectangle', { width: 150 })

      editor.select([id])
      const initial = await editor.getDocument()
      let start, finish
      const started = new Promise((resolve) => {
        start = resolve
      })
      const wait = new Promise((resolve) => {
        finish = resolve
      })
      const pending = editor.replaceDocument(initial, {
        storage: {
          async read() {
            start()
            await wait

            return { checkpoint: null, records: [] }
          },

          initialize: async () => undefined,

          append: async () => undefined,

          close: async () => undefined
        }
      })

      await started
      const tools = ['select', 'hand']

      editor.updateUI({ tools })
      tools.push('arrow')
      await editor.setReadOnly(true)
      finish()
      await pending

      return editor.getReadOnly()
    })

    assert.equal(result, true)
    await expect(
      page
        .locator('[data-workspace-host]')
        .getByRole('navigation', { name: 'Drawing tools' })
        .getByRole('button')
    ).toHaveCount(2)
  })
}
