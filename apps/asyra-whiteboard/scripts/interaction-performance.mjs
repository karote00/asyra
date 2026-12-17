/* global document, window, MessageChannel, MouseEvent, WheelEvent, performance, requestAnimationFrame, WebGL2RenderingContext */
// After react:build, run node scripts/interaction-performance.mjs 40000 120 mixed
// Optional fourth argument sets the device pixel ratio (1 or 2).
// Profiles include mixed, default (180x120 shapes) and compact (40x32 shapes).
// Chrome renders the production bundle. Input goes through the App's normal DOM
// listeners, with one changing input per frame and no Playwright IPC in the loop.
import { Buffer } from 'node:buffer'
import console from 'node:console'
import process from 'node:process'
import { URL, fileURLToPath } from 'node:url'
import assert from 'node:assert/strict'
import { readFile } from 'node:fs/promises'
import { chromium } from '@playwright/test'

const count = Number(process.argv[2] ?? 40000)
const samples = Number(process.argv[3] ?? 120)
const profile = process.argv[4] ?? 'mixed'
const deviceScaleFactor = Number(process.argv[5] ?? 1)

assert([1, 2].includes(deviceScaleFactor))
assert(Number.isInteger(count) && count >= 2200)
assert(Number.isInteger(samples) && samples >= 20)
assert(['mixed', 'compact', 'default'].includes(profile))
const large = profile !== 'compact'
const stepX = large ? 220 : 72,
  stepY = large ? 160 : 60
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({
  deviceScaleFactor,
  viewport: { width: 1440, height: 1000 }
})
const errors = []

page.on('console', (m) => {
  if (m.type() === 'error') {
    errors.push(m.text().slice(0, 180))
  }
})
page.on('pageerror', (error) => {
  errors.push(error.message)
  console.error(error.message)
})

async function exportBoard() {
  const file = page.waitForEvent('download')

  await page.getByRole('button', { name: 'Export JSON', exact: true }).click()
  const download = await file
  const result = JSON.parse(await readFile(await download.path(), 'utf8'))

  await download.delete()

  return result
}

async function importBoard() {
  await page.getByRole('button', { name: 'Rectangle', exact: true }).click()
  await page.mouse.move(350, 240)
  await page.mouse.down()
  await page.mouse.move(510, 360)
  await page.mouse.up()
  const fixture = await exportBoard()
  const { sceneTree: tree } = fixture.core
  const workspace = tree.elements[tree.workspace]
  const template = tree.elements[workspace.children[0]]
  const base = fixture.core.props[template.props['board-data']]

  tree.elements = { [workspace.id]: workspace }
  const props = Object.fromEntries(
    Object.entries(fixture.core.props).filter(([id]) => id !== base.id)
  )

  fixture.core.props = props
  workspace.children = []
  const kinds =
    profile === 'mixed'
      ? ['rectangle', 'ellipse', 'note', 'arrow', 'draw']
      : ['rectangle', 'ellipse', 'rectangle']

  for (let i = 0; i < count; i++) {
    const id = 'element-' + i,
      propertyId = 'property-' + i
    const kind = kinds[i % kinds.length]

    tree.elements[id] = { ...template, id, props: { 'board-data': propertyId } }
    workspace.children.push(id)
    props[propertyId] = {
      ...base,
      id: propertyId,
      kind,
      text: kind === 'note' ? 'Workshop ' + i : '',
      fill: kind === 'note' ? '#fef08a' : '#ffffff',
      points: ['draw', 'arrow'].includes(kind)
        ? [
            { x: 0, y: 0 },
            { x: 180, y: 120 }
          ]
        : [],
      start:
        kind === 'arrow'
          ? { targetId: 'element-' + (i - 1), u: 1, v: 0.5 }
          : null,
      width: large ? 180 : 40,
      height: large ? 120 : 32,
      x: 320 + (i % 200) * stepX,
      y: 200 + Math.floor(i / 200) * stepY
    }
  }

  await page.getByLabel('Import JSON', { exact: true }).setInputFiles({
    name: 'board.json',
    mimeType: 'application/json',
    buffer: Buffer.from(JSON.stringify(fixture))
  })
  await page
    .getByRole('status', { name: 'Board objects' })
    .filter({ hasText: count + ' objects' })
    .waitFor({ state: 'attached', timeout: 0 })
}

async function sample(mode) {
  const result = await page.evaluate(
    async ({ mode, samples, large }) => {
      const canvas = document.querySelector('[data-board-pointer="canvas"]')
      // Dispatch once the frame (including Asyra's render callback) completes.
      // Sending inside rAF itself can interleave samples with the preceding paint.
      const channel = new MessageChannel()

      const next = () =>
        new Promise((resolve) => {
          channel.port1.onmessage = (e) => resolve(e.data)
          requestAnimationFrame((t) => channel.port2.postMessage(t))
        })

      const drag = ['drag', 'multi', 'marquee'].includes(mode)
      const start = mode === 'marquee' ? [300, 180] : [340, 216]

      function mouse(type, x, y) {
        canvas.dispatchEvent(
          new MouseEvent(type, {
            bubbles: true,
            cancelable: true,
            clientX: x,
            clientY: y,
            button: 0,
            buttons: type === 'mouseup' ? 0 : 1
          })
        )
      }

      if (drag) {
        mouse('mousedown', ...start)
      }

      const times = [],
        cost = [],
        renders = [],
        observed = new Set()

      const marker = () =>
        document
          .querySelector('[aria-label="Resize top left"]')
          ?.getBoundingClientRect().top

      let x = 0,
        y = 0
      const warmup = 12
      let t = await next()

      for (let i = 0; i < samples + warmup; i++) {
        if (i === warmup) {
          window.draws = [0, 0]
        }

        if (i >= warmup) {
          times.push(t)
        }

        const before = window.draws[0]
        const a = performance.now()

        if (drag) {
          // End at a deterministic snapped offset, with a distinct input every frame.
          const d =
            (Math.abs(((samples + warmup - 1 - i + 4) % 16) - 8) - 4) * 6

          x =
            mode === 'marquee'
              ? (large ? 1160 : 1020) + d * 3
              : start[0] + 12 + d
          y =
            mode === 'marquee'
              ? (large ? 820 : 785) + d * 3
              : start[1] + 8 + Math.round(d / 2)
          mouse('mousemove', x, y)
        } else {
          const zoom = mode === 'zoom' || mode === 'overview-zoom'

          canvas.dispatchEvent(
            new WheelEvent('wheel', {
              bubbles: true,
              cancelable: true,
              clientX: 620,
              clientY: 410,
              ctrlKey: zoom,
              deltaY: (i % 20 < 10 ? 1 : -1) * (zoom ? 1 : 4)
            })
          )
        }

        if (i >= warmup) {
          cost.push(performance.now() - a)
        }

        t = await next()
        if (i >= warmup) {
          renders.push(window.draws[0] - before)
          observed.add(marker())
        }
      }

      times.push(t)
      if (drag) {
        mouse('mouseup', x, y)
      }

      await next()
      const intervals = times.slice(1).map((t, i) => t - times[i])

      function p95(values) {
        return +values
          .sort((a, b) => a - b)
          [Math.ceil(0.95 * values.length) - 1].toFixed(2)
      }

      channel.port1.close()
      channel.port2.close()

      return {
        mode,
        idle: renders.filter((x) => x === 0).length,
        observed: observed.size,
        drawnFps: +(
          (1000 * renders.filter((x) => x > 0).length) /
          (times.at(-1) - times[0])
        ).toFixed(2),
        draws: window.draws.map((x) => Math.round(x / samples)),
        fps: +((1000 * samples) / (times.at(-1) - times[0])).toFixed(2),
        p95ms: p95(intervals),
        maxMs: Math.max(...intervals).toFixed(1),
        over25ms: intervals.filter((v) => v > 25).length,
        inputP95ms: p95(cost)
      }
    },
    { mode, samples, large }
  )

  console.log(JSON.stringify(result))
  assert(result.drawnFps > 0, mode + ' must draw')
  if (!['multi', 'marquee'].includes(mode)) {
    assert(result.observed > 1, mode + ' must move the selection handle')
  }
}

try {
  const root = new URL('../dist/frontend/', import.meta.url)

  await page.route('http://127.0.0.1:15198/**', async (route) => {
    const url = new URL(route.request().url())
    const path = url.pathname.slice(1) || 'index.html'

    if (!/^(?:index\.html|favicon\.ico|assets\/[A-Za-z0-9._-]+)$/.test(path)) {
      return route.abort()
    }

    if (path === 'favicon.ico') {
      return route.fulfill({ status: 204 })
    }

    await route.fulfill({
      path: fileURLToPath(new URL(path, root))
    })
  })
  await page.addInitScript(() => {
    window.draws = [0, 0]
    for (const fn of ['drawElements', 'drawArrays']) {
      const p = WebGL2RenderingContext.prototype
      const orig = p[fn]

      p[fn] = function (...args) {
        window.draws[0]++
        window.draws[1] += args[fn === 'drawElements' ? 1 : 2]

        return orig.apply(this, args)
      }
    }
  })
  await page.goto('http://127.0.0.1:15198/')
  console.log(
    JSON.stringify({
      count,
      samples,
      profile,
      deviceScaleFactor,
      chrome: browser.version()
    })
  )
  console.log(
    await page.evaluate(() => {
      const gl = document.createElement('canvas').getContext('webgl2')
      const info = gl?.getExtension('WEBGL_debug_renderer_info')

      return info && gl.getParameter(info.UNMASKED_RENDERER_WEBGL)
    })
  )
  await importBoard()
  console.log('Imported')
  await page.mouse.click(340, 216)
  await page.locator('[aria-label="Resize top left"]').waitFor()
  await sample('drag')
  const field = page.getByLabel('X', { exact: true })

  console.log('single', await field.inputValue())
  assert.equal(await field.inputValue(), '330')
  await sample('marquee')
  await sample('multi')
  const { props } = (await exportBoard()).core
  const moved = Object.values(props).filter(
    (v) => v.kind && (v.x - 320) % stepX !== 0
  )

  console.log('Moved', moved.length)
  assert.equal(moved.length, large ? 16 : 100)
  await page.mouse.click(340, large ? 860 : 816)
  await page.locator('[aria-label="Resize top left"]').waitFor()
  await sample('pan')
  await sample('zoom')
  await page.keyboard.press('Shift+1')
  const zoom = await page
    .locator('[aria-label="Zoom controls"] > span')
    .textContent()

  assert(Number.parseFloat(zoom) < 20)
  console.log('Fit', zoom)
  await sample('overview')
  await sample('overview-zoom')
  assert.deepEqual(errors, [])
} finally {
  await browser.close()
}
