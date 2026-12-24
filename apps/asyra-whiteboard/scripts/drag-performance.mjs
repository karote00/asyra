/* global window, document, performance, MouseEvent, requestAnimationFrame, MessageChannel, WebGL2RenderingContext */
// node scripts/drag-performance.mjs all 40000 1000 120 1 32
// node scripts/drag-performance.mjs except-one 40000 1000 120 1 32
// node scripts/drag-performance.mjs connections 40000 300 120 1 16 1000
// Set DRAG_TRAJECTORY=both, x, y or mixed to vary the actual changed fields.
// Set REMOTE_FRAME=1 in except-one mode to add a separate stationary frame.
// Set SHAPES_ONLY=1 to replace arrows with rectangles at the same positions.
// Preserve the same count, drag targets and selection across both trials.
// Set MEASURE_HISTORY=1 to verify Undo, Redo and an ordinary inverse move.
// Set REPEAT_DRAG=1 with MEASURE_HISTORY=1 to compare first and repeated input.
// Set COMPARE_PROGRESSIVE=1 with MEASURE_HISTORY=1 to probe Core on an idle session.
// Arguments: mode, elements, links, samples, DPR, inverse zoom, moving sources + peers.
// Run from the app directory. The benchmark entry mounts the production App
// with a deterministic document. No probe ships in the normal App build.
import { profileRelease } from './release-profile.mjs'
import assert from 'node:assert/strict'
import process from 'node:process'
import console from 'node:console'
import { build } from 'vite'
import { chromium } from '@playwright/test'

const allScale = (mode) => (mode === 'connections' ? 16 : 32)

const mode = process.argv[2] ?? 'all'
const [
  count = 40000,
  links = 1000,
  samples = 120,
  dpr = 1,
  scale = allScale(mode),
  moving = links
] = process.argv.slice(3).map(Number)
const shapesOnly = process.env.SHAPES_ONLY === '1'
const routeCount = shapesOnly ? 0 : links
const all = mode === 'all'
const linkedOnly = mode === 'connections'
const selectedCount = linkedOnly
  ? moving
  : count - Number(mode === 'except-one')

assert(
  ['all', 'connections', 'except-one'].includes(mode) &&
    links > 0 &&
    moving >= links &&
    count >= links * 2 + moving &&
    (mode !== 'except-one' || count > links * 3) &&
    samples > 0 &&
    scale > 0
)
const progressive = process.env.COMPARE_PROGRESSIVE === '1'

assert(!progressive || process.env.MEASURE_HISTORY === '1')
const repeat = process.env.REPEAT_DRAG === '1'

assert(
  !repeat ||
    (process.env.MEASURE_HISTORY === '1' && process.env.PROFILE_RELEASE !== '1')
)
const profileStage =
  process.env.PROFILE_DRAG_STAGE ||
  (process.env.PROFILE_RELEASE === '1' ? 'release' : undefined)

if (profileStage) {
  assert.ok(
    ['first', 'steady', 'release', 'undo', 'redo'].includes(profileStage)
  )
  if (profileStage === 'undo' || profileStage === 'redo') {
    assert.equal(process.env.MEASURE_HISTORY, '1')
  }
}

const { output } = await build({
  configFile: 'vite.build.config.ts',
  logLevel: 'error',
  build: {
    write: false,
    ...(profileStage ? { minify: false } : {}),
    rolldownOptions: { input: 'scripts/drag-workspace.mjs' }
  }
})
const browser = await chromium.launch({ channel: 'chrome' })
const page = await browser.newPage({
  viewport: { width: 1440, height: 1000 },
  deviceScaleFactor: dpr
})
const errors = []

page.on('pageerror', (e) => {
  errors.push(e.message)
  console.error(e.message.slice(0, 150))
})
page.on('console', (m) => {
  if (m.type() === 'error') {
    errors.push(m.text().slice(0, 125))
    console.log(errors.at(-1))
  }
})
try {
  await page.route('http://localhost/**', (route) => {
    const path = route.request().url().slice('http://localhost/'.length)

    if (!path) {
      return route.fulfill({
        contentType: 'text/html',
        body:
          '<!doctype html><link rel="icon" href="data:,"><style>body{margin:0;height:100vh}</style>' +
          output
            .filter((a) => a.fileName.endsWith('.css'))
            .map((a) => '<link rel="stylesheet" href="/' + a.fileName + '">')
            .join('') +
          '<script type="module" src="/' +
          output.find((a) => a.isEntry).fileName +
          '"></script>'
      })
    }

    const file = output.find((a) => a.fileName === path)

    return file
      ? route.fulfill({
          body: file.code ?? file.source,
          contentType: file.code ? 'text/javascript' : 'text/css'
        })
      : route.abort()
  })
  await page.addInitScript(() => {
    window.draws = 0
    const gl = WebGL2RenderingContext.prototype
    const draw = gl.drawElements

    gl.drawElements = function (...args) {
      window.draws++

      return draw.apply(this, args)
    }

    const port = new MessageChannel()

    window.next = () =>
      new Promise((resolve) => {
        port.port1.onmessage = (e) => resolve(e.data)
        requestAnimationFrame((t) => port.port2.postMessage(t))
      })
  })
  await page.goto('http://localhost/')
  console.log({
    mode,
    routeCount,
    count,
    links,
    samples,
    dpr,
    scale,
    moving: selectedCount,
    chrome: browser.version()
  })
  await page.evaluate(
    ([n, l, boxes]) => window.openBoard(n, l, boxes),
    [count, links, shapesOnly]
  )
  await page.getByRole('application').focus()
  await page.evaluate(async (scale) => {
    window.board.controller.zoom(1 / scale, { x: 224, y: 224 })
    await window.next()
    await window.next()
  }, scale)
  const trajectory = process.env.DRAG_TRAJECTORY ?? 'both'

  assert(['both', 'x', 'y', 'mixed'].includes(trajectory))
  if (process.env.REMOTE_FRAME === '1') {
    assert(!all, 'A stationary frame requires an explicit selection')
    await page.evaluate(() =>
      window.board.session.commands.create('frame', { x: -50000, y: -50000 })
    )
  }

  console.log('loaded')
  if (all) {
    await page.keyboard.press('ControlOrMeta+a')
  } else if (!linkedOnly) {
    await page.evaluate((size) => {
      window.board.controller.select(
        Array.from({ length: size }, (_, i) => 'node-' + i)
      )
    }, selectedCount)
  } else {
    await page.evaluate(
      ([n, linked]) =>
        window.board.controller.select(
          Array.from(
            { length: n },
            (_, i) => 'node-' + (i < linked ? i * 3 : 2 * linked + i)
          )
        ),
      [moving, links]
    )
  }

  const selected = await page.evaluate(async () => {
    await window.next()
    await window.next()

    return window.board.controller.get('selected').length
  })

  console.log({ selected })
  assert.equal(selected, selectedCount)
  if (profileStage) {
    await page.evaluate((stage) => {
      window.profileStage = stage
    }, profileStage)
    await profileRelease(page, output)
  }

  const drag = page.evaluate.bind(
    page,
    async ({
      samples,
      linkedOnly,
      selectedCount,
      routeCount,
      links,
      count,
      scale,
      moving,
      trajectory,
      profile,
      replay,
      progressive
    }) => {
      const { session, controller } = window.board
      const { core, projection } = session

      if (projection.routes.size !== routeCount) {
        throw new Error('Unexpected number of routes in the drag fixture')
      }

      const target = document.querySelector('[data-board-pointer="canvas"]')

      function mouse(type, dx, dy, buttons = type === 'mouseup' ? 0 : 1) {
        target.dispatchEvent(
          new MouseEvent(type, {
            bubbles: true,
            cancelable: true,
            button: 0,
            buttons,
            clientX: 224 + (128 + dx) / scale,
            clientY: 224 + dy / scale
          })
        )
      }

      const history = core.getUndoHistoryDepth()
      const phases = profile ? window.profileDrag(session) : undefined

      mouse('mousemove', 0, 0, 0)
      await window.next()
      phases?.start('press')
      const before = performance.now()

      mouse('mousedown', 0, 0)
      const pressDispatchMs = performance.now() - before

      await window.next()
      const setupMs = performance.now() - before

      phases?.start('drag')
      const times = [],
        frames = [],
        positions = [],
        routed = []
      const builds = projection.geometryBuilds
      const warmup = Math.min(samples, 10)
      const intervals = [],
        graphs = projection.routingWork.graphBuilds
      let firstProfile

      if (window.profileStage === 'first') {
        await window.startReleaseProfile()
      }

      let t = await window.next()
      const origin = { x: 0, y: 0 }

      const pos = (id) => core.elementLocalToWorkspace('node-' + id, origin)

      const fixedIndex = linkedOnly ? 1 : count - 1
      const fixedStart = pos(fixedIndex)
      let lastX, lastY, firstMovementMs
      let firstMovementFrame = -1
      const startPosition = pos(0)
      const firstDraw = window.draws
      const stopFirstFrame = core.subscribeToFrameComplete(() => {
        const sample = pos(0)

        if (
          window.draws > firstDraw &&
          (sample.x !== startPosition.x || sample.y !== startPosition.y)
        ) {
          firstMovementFrame = performance.now() - firstMotion
          stopFirstFrame()
        }
      })
      const firstMotion = performance.now()

      for (let i = 0; i < samples + warmup; i++) {
        const j = trajectory === 'mixed' ? Math.floor(i / 2) : i
        const horizontal =
          scale === 1 ? 10 + 2 * (i % 10) : scale * (1 + (i % 3))
        const vertical = scale === 1 ? 5 + 2 * (j % 12) : scale * (1 + (j % 4))
        const dx = trajectory === 'y' ? 0 : horizontal,
          dy = trajectory === 'x' ? 0 : vertical
        const draws = window.draws

        const firstInput = i === 0 ? performance.now() : undefined

        if (window.profileStage === 'steady' && i === warmup) {
          await window.startReleaseProfile()
        }

        mouse('mousemove', dx, dy)

        const next = await window.next()

        if (firstInput !== undefined) {
          firstMovementMs = performance.now() - firstInput
        }

        if (
          !firstProfile &&
          ((window.profileStage === 'first' && firstMovementFrame >= 0) ||
            (window.profileStage === 'steady' && i === warmup + 19))
        ) {
          firstProfile = await window.endReleaseProfile()
        }

        intervals.push(next - t)
        if (i >= warmup) {
          times.push(next - t)
          frames.push(window.draws - draws)
          const src = pos(0),
            dst = pos(1)

          const local = core.getElementComputedData('node-0', ['x', 'y'])
          const fixed = selectedCount < count ? pos(fixedIndex) : undefined

          positions.push(
            src.x === 320 + dx &&
              src.y === 200 + dy &&
              local.x === src.x &&
              local.y === src.y &&
              dst.x === 560 + (linkedOnly ? 0 : dx) &&
              (!fixed || (fixed.x === fixedStart.x && fixed.y === fixedStart.y))
          )
          if (routeCount) {
            const arrow = pos(2)
            const path = core.getElementComputedData('node-2', [
              'resolvedPoints'
            ]).resolvedPoints

            routed.push(
              arrow.x + path[0].x === 400 + dx &&
                arrow.y + path[0].y === 230 + dy &&
                arrow.y + path.at(-1).y === 230 + (linkedOnly ? 0 : dy)
            )
          }
        }

        lastX = dx
        lastY = dy
        t = next
      }

      if (firstMovementFrame < 0) {
        stopFirstFrame()
        throw new Error('No rendered frame contained the movement')
      }

      const elapsed = times.reduce((a, b) => a + b)
      const result = {
        pressDispatchMs,
        fps: +((samples * 1000) / elapsed).toFixed(2),
        p95: +times
          .sort((a, b) => a - b)
          [Math.ceil(samples * 0.95) - 1].toFixed(2),
        idle: frames.filter((x) => !x).length,
        stale: positions.filter((x) => !x).length,
        staleRoutes: routed.filter((x) => !x).length,
        builds: projection.geometryBuilds - builds,
        setupMs,
        firstMovementMs,
        firstMovementFrame
      }

      result.warmupMaxMs = Math.max(...intervals.slice(0, warmup))
      result.slowFrames = times.filter((dt) => dt > 25).length
      result.graphs = projection.routingWork.graphBuilds - graphs
      result.badLinks = 0
      for (let i = 0; i < routeCount; i++) {
        const arrow = pos(i * 3 + 2),
          origin = pos(i * 3),
          dest = pos(i * 3 + 1)
        const path = core.getElementComputedData('node-' + (i * 3 + 2), [
          'resolvedPoints'
        ]).resolvedPoints

        if (
          arrow.x + path[0].x !== origin.x + 80 ||
          arrow.y + path[0].y !== origin.y + 30 ||
          arrow.x + path.at(-1).x !== dest.x ||
          arrow.y + path.at(-1).y !== dest.y + 30
        ) {
          result.badLinks++
        }
      }

      // Read the live render transforms outside the timed loop, before
      // pointer release can replace the preview with committed positions.
      const live = Array.from({ length: count }, (_, i) => {
        const id = 'node-' + i
        const rendered = pos(i)
        const local = core.getElementComputedData(id, ['x', 'y'])
        const projected = projection.get(id)

        if (
          rendered.x !== local.x ||
          rendered.y !== local.y ||
          projected.x !== local.x ||
          projected.y !== local.y
        ) {
          throw new Error('Local position differs from the flat scene at ' + id)
        }

        return rendered
      })

      result.badPreview = 0
      const xMove = lastX,
        yMove = lastY

      if (window.profileStage === 'release') {
        await window.startReleaseProfile()
      }

      phases?.start('release')
      result.commitMs = -1
      const unsubscribe = core.subscribeToTransactionStatus((status) => {
        if (status.origin === 'action' && status.status === 'committed') {
          result.commitMs = performance.now() - start
          result.fields = status.changeCount
        }
      })

      const start = performance.now()

      mouse('mouseup', lastX, lastY)
      result.releaseDispatchMs = performance.now() - start
      requestAnimationFrame(() => {
        result.nextFrameMs = performance.now() - start
      })
      await window.next()
      result.releaseFirstFrameMs = performance.now() - start
      await window.next()
      result.releaseMs = performance.now() - start
      unsubscribe()
      const expected = []

      if (firstProfile) {
        result.cpu = firstProfile
      }

      if (window.profileStage === 'release') {
        result.cpu = await window.endReleaseProfile()
      }

      result.history = core.getUndoHistoryDepth() - history
      result.zoom = core.getViewportScale()
      let incorrect = 0
      const saved = await core.save()

      for (let i = 0; i < count; i++) {
        const data =
          saved.props[saved.sceneTree.elements['node-' + i].props.position]
        const source = i < links * 3
        const x = source
          ? 320 + (Math.floor(i / 3) % 40) * 460 + [0, 240, 80][i % 3]
          : 320 + (i % 200) * 120
        const y = source
          ? 200 + Math.floor(i / 120) * 160 + (i % 3 === 2 ? 30 : 0)
          : 200 + Math.ceil(links / 40) * 160 + Math.floor(i / 200) * 100
        const movingSource = source ? i % 3 === 0 : i < links * 2 + moving
        const moves = linkedOnly ? movingSource : i < selectedCount

        if (replay) {
          expected.push({
            id: 'node-' + i,
            x,
            y,
            dx: moves ? xMove : 0,
            dy: moves ? yMove : 0
          })
        }

        if (
          live[i].x !== x + (moves ? lastX : 0) ||
          live[i].y !== y + (moves ? lastY : 0)
        ) {
          result.badPreview++
        }

        if (
          data.x !== x + (moves ? xMove : 0) ||
          data.y !== y + (moves ? yMove : 0)
        ) {
          incorrect++
        }
      }

      if (replay) {
        Object.assign(
          result,
          await window.measureDragHistory({
            history,
            expected,
            phases,
            links: routeCount,
            progressive
          })
        )
      }

      result.phases = phases?.finish()

      return {
        ...result,
        incorrect,
        selected: controller.get('selected').length
      }
    },
    {
      samples,
      linkedOnly,
      selectedCount,
      routeCount,
      links,
      count,
      scale,
      moving,
      trajectory,
      progressive,
      replay: process.env.MEASURE_HISTORY === '1',
      profile: process.env.PROFILE_DRAG === '1'
    }
  )

  for (let trial = 1; trial <= (repeat ? 2 : 1); trial++) {
    const metrics = await drag()

    console.log(JSON.stringify({ ...metrics, trial }))
    assert.deepEqual(errors, [])
    if (shapesOnly) {
      assert.equal(metrics.builds, 0)
    }

    assert.equal(metrics.history, 1)
    assert(metrics.commitMs >= 0)
    assert.equal(metrics.zoom, 1 / scale)
    assert.equal(metrics.selected, selected)
    assert.equal(
      metrics.badPreview +
        metrics.badLinks +
        metrics.incorrect +
        metrics.stale +
        metrics.staleRoutes +
        metrics.idle,
      0
    )
  }
} finally {
  await browser.close()
}
