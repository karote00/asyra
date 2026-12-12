import { Buffer } from 'node:buffer'
import console from 'node:console'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, readFile, writeFile } from 'node:fs/promises'
import { createRequire } from 'node:module'
import { dirname, join, resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { Box3, Quaternion, Vector3 } from 'three'
import { build, createServer } from 'vite'
import { simulate } from './simulate.mjs'

const here = dirname(fileURLToPath(import.meta.url))
const root = resolve(here, '../..')
const git = execFileSync(
  'git',
  ['rev-parse', '--path-format=absolute', '--git-common-dir'],
  { cwd: root, encoding: 'utf8' }
).trim()
const out = join(dirname(git), 'tmp', 'fieldscope-tray-study')

const text = (file) => readFile(join(here, file), 'utf8')

// Only the optional offline study reads this solver from the existing
// locked Three.js type toolchain. No solver code enters the Vite app.
const requireTypes = createRequire(
  createRequire(import.meta.url).resolve('@types/three/package.json')
)
const R = requireTypes('@dimforge/rapier3d-compat')

await R.init()
assert.equal(
  R.version(),
  '0.12.0',
  'Reassess the experiment before changing solver versions'
)
await mkdir(out, { recursive: true })

async function fixture({ shapes, H, offset: { frames } }) {
  const boxes = frames[0].slice(0, -1).map(() => new Box3())
  const last = new Box3()
  const point = new Vector3(),
    rotation = new Quaternion(),
    position = new Vector3()

  for (const [frameIndex, frame] of frames.entries()) {
    for (const [index, [i, x, y, z, ...r]] of frame.entries()) {
      // The released body supplies an obstacle over the last observed second.
      if (index === boxes.length && frameIndex < frames.length - 25) {
        continue
      }

      const box = index === boxes.length ? last : boxes[index]
      const vertices = shapes[i].vertices

      rotation.fromArray(r).normalize()
      position.set(x, y, z)
      for (let n = 0; n < vertices.length; n += 3) {
        box.expandByPoint(
          point.fromArray(vertices, n).applyQuaternion(rotation).add(position)
        )
      }
    }
  }

  const bounds = ({ min, max }) => [
    Math.floor(min.x * 10),
    Math.ceil(max.x * 10),
    Math.floor(min.z * 10),
    Math.ceil(max.z * 10),
    Math.ceil(max.y * 10)
  ]

  const [, x, y, z, ...restOrientation] = frames.at(-1).at(-1)
  const recorded = {
    wallMm: H * 10,
    releaseMm: frames[0]
      .at(-1)
      .slice(1, 4)
      .map((n) => Math.round(n * 10)),
    preload: boxes.map(bounds),
    afterDeposit: bounds(last),
    restCentreMm: [x, y, z].map((n) => Math.round(n * 10000) / 1000),
    restOrientation
  }
  const expected = JSON.parse(
    await text('../../src/engine/__tests__/loaded-tray.json')
  )

  assert.deepEqual(
    JSON.parse(JSON.stringify(recorded)),
    expected,
    'The measured obstacle envelopes changed'
  )
}

function playback({ W, H, D, corner, centre, offset }) {
  const idx = corner.frames[0].map((row) => row[0])
  const trials = [corner, centre, offset].map(({ frames, escapeTime }) => {
    // Keep simulation precision through verification. Quantize playback only.
    const values = new Int16Array(frames.length * idx.length * 7)
    let next = 0

    assert.equal(frames.length, 157)
    for (const frame of frames) {
      assert.equal(frame.length, idx.length)
      for (const [i, row] of frame.entries()) {
        assert.equal(row[0], idx[i])
        for (let k = 1; k <= 7; k++) {
          assert(Number.isFinite(row[k]))
          const n = Math.round(row[k] * (k < 4 ? 1000 : 30000))

          values[next++] = Math.max(-32767, Math.min(32767, n))
        }
      }
    }

    return {
      lost: escapeTime,
      b64: Buffer.from(values.buffer).toString('base64')
    }
  })

  return { W, H, D, idx, trials }
}

async function compare() {
  const server = await createServer({
    root,
    configFile: false,
    server: { middlewareMode: true, hmr: false, watch: null },
    optimizeDeps: { noDiscovery: true },
    appType: 'custom',
    cacheDir: join(out, 'vite')
  })

  try {
    const { commissioned } = await server.ssrLoadModule(
      '/src/engine/__tests__/harvest-greenhouse.ts'
    )
    const { basket } = await server.ssrLoadModule(
      '/src/domain/harvest-basket.ts'
    )
    const { sources } = await commissioned()

    assert.equal(sources.length, 3)
    const models = []

    for (const depth of [basket.wallHeight * 1000, 80]) {
      console.log('Checking tray with wall height in mm', depth)
      const record = simulate(R, sources, basket, depth)

      if (depth === 80) {
        await fixture(record)
      }

      models.push(record)
    }

    assert.equal(models[0].H, 4.4)

    return { shapes: models[0].shapes, models: models.map(playback) }
  } finally {
    await server.close()
  }
}

const data = await compare()

data.notes = [
  'Corner stress test - The incoming tomato crosses the original outer wall after 0.40 s. The taller wall retains it. The corner lies outside the robot’s release options.',
  'Centre release - Both containers retain the fruit. On the deeper tray the mounted gripper would hit the pile while opening. The arm check rejects this path.',
  'Offset release - Both containers retain the fruit. At 120 mm towards the front of the 80 mm tray, one stationary arm sweep cleared the measured load and rim.'
]
const output = await build({
  root,
  configFile: false,
  publicDir: false,
  logLevel: 'error',
  build: {
    write: false,
    lib: {
      entry: join(here, 'viewer.mjs'),
      name: 'TrayStudy',
      formats: ['iife']
    }
  }
})
const script = [output]
  .flat()
  .flatMap((r) => r.output)
  .find((chunk) => chunk.type === 'chunk' && chunk.isEntry)

assert(script, 'Missing viewer entry')
const html = (await text('view.html'))
  .replace('DATAHERE', () => JSON.stringify(data).replaceAll('<', '\\u003c'))
  .replace('CODEHERE', () => script.code.replaceAll('</script', '<\\/script'))
const path = join(out, 'tray-review.html')

await writeFile(path, html)
console.log(
  'Verified both containers, control trials, releases, and the mounted clearance fixture. Replay',
  path
)
