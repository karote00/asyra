import assert from 'node:assert/strict'
import test from 'node:test'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import {
  checks,
  exampleFile,
  move,
  revision,
  sourceUrl,
  traces
} from '../lib/ci-atlas.ts'
import { stations } from '../lib/ci-stations.ts'

const siteRoot = path.resolve(import.meta.dirname, '..')

const readSiteFile = (file) => readFile(path.join(siteRoot, file), 'utf8')

test('the public trace retains the comparison sample and independent rejection case', () => {
  assert.equal(revision, '204154d4a24f4b1007104f6cbaac41aae85a360c')
  assert.equal(
    exampleFile,
    'apps/asyra-design/__tests__/framework-runtime-boundary.test.mjs'
  )
  assert.deepEqual(checks, [
    'Dependency check',
    'ESLint',
    'File naming',
    'Runtime boundary',
    'App-local naming audit',
    'Debug global audit'
  ])
  assert.deepEqual(
    Object.values(traces).map((row) => [
      row.title,
      row.fresh,
      row.reused,
      row.groups,
      row.members,
      row.rejected,
      row.steps.map((s) => s.station)
    ]),
    [
      ['Cold start', 6, 0, 1, [895, 736], false, ['plan', 'pool', 'verify']],
      ['Push again', 0, 6, 0, [], false, ['plan', 'proof', 'verify']],
      [
        'Change one file',
        6,
        0,
        1,
        [1, 1],
        false,
        ['plan', 'proof', 'pool', 'verify']
      ],
      [
        'Tampered evidence',
        6,
        0,
        1,
        [1, 1],
        true,
        ['plan', 'proof', 'pool', 'verify']
      ]
    ]
  )
  const { steps, summary } = traces.tampered

  assert.match(steps.at(-2).text, /file verification record/i)
  assert.match(summary, /missing a required file verification record/i)
  assert.equal(steps.at(-1).text, summary)
  assert.match(summary, /rejects/)
})

test('every scenario can be replayed and switched at any step without inheriting acceptance', () => {
  for (const [scenario, trace] of Object.entries(traces)) {
    const overview = { scenario, step: null }
    let position = overview

    for (let step = 0; step < trace.steps.length; step++) {
      const previous = position

      position = move(position, 'next')
      assert.deepEqual(position, { scenario, step })
      assert.deepEqual(move(position, 'previous'), step ? previous : position)
      assert.deepEqual(move(position, 'overview'), overview)
      for (const target of Object.keys(traces)) {
        assert.deepEqual(move(position, target), {
          scenario: target,
          step: null
        })
      }

      assert.equal(traces[scenario], trace)
    }

    assert.deepEqual(move(position, 'next'), overview)
  }
})

test('the station artwork leaves both verdicts to the current validation state', async () => {
  const artwork = await readSiteFile('public/engineering/ci-stations.svg')

  assert.match(artwork, /fill="url\(#shield\)"/)
  assert.doesNotMatch(
    artwork,
    /M-24 -89 l16 17 34 -40|M-17 -105l34 34M17 -105l-34 34/
  )
})

test('steps light only reached routes and reserve publication for a successful outcome', () => {
  const paths = {
    cold: ['local', 'run', 'report'],
    identical: ['local', 'read', 'bypass'],
    changed: ['local', 'read', 'run', 'report'],
    tampered: ['local', 'read', 'run', 'report']
  }

  const enabled = (frame) =>
    Object.keys(frame.lit)
      .filter((key) => frame.lit[key])
      .sort()

  for (const [name, path] of Object.entries(paths)) {
    const { overview, steps } = traces[name]

    assert.deepEqual(
      steps.map((step) => step.frame.current),
      path
    )
    for (const [index, { station, frame }] of steps.entries()) {
      assert.equal(frame.active, station)
      assert.deepEqual(enabled(frame), path.slice(0, index + 1).sort())
      assert.equal(frame.decided, station === 'verify')
      assert.equal(frame.blocked, name === 'tampered' && station === 'verify')
    }

    const published = name === 'tampered' ? [] : ['write', 'merge', 'index']

    assert.deepEqual(enabled(overview), [...path, ...published].sort())
    assert.equal(overview.current, undefined)
    assert.equal(overview.rows, steps.at(-1).frame.rows)
  }
})

test('station sources point at the public repository and cover independent workflow families', async () => {
  const sources = new Set(Object.values(stations).flatMap((item) => item.files))

  assert.equal(Object.keys(stations).length, 8)
  for (const file of sources) {
    assert.match(file, /^(?:scripts|\.github\/workflows)\/[\w./-]+$/)
    assert.ok(!file.includes('..'))
    assert.equal(
      sourceUrl(file),
      'https://github.com/karote00/asyra/blob/' + revision + '/' + file
    )
  }

  for (const name of [
    'main',
    'main-integration',
    'production-artifacts',
    'daily',
    'weekly',
    'scheduled',
    'source-schedule',
    'fieldscope-profile',
    'e2e',
    'cloudflare-app-delivery',
    'site-cloudflare',
    'app-cloudflare',
    'design-cloudflare',
    'sim-cloudflare',
    'fieldscope-cloudflare',
    'bim-cloudflare'
  ]) {
    assert.ok(sources.has('.github/workflows/' + name + '.yml'), name)
  }

  assert.match(
    stations.proof.rows.flat().join(' '),
    /from forks and reruns start cold/
  )
  assert.match(stations.manual.lead, /separate/)
  const consumers = await Promise.all([
    readSiteFile('app/atlas/page.tsx'),
    readSiteFile('components/site-footer.tsx'),
    readSiteFile('app/sitemap.ts'),
    readSiteFile('scripts/route-smoke.mjs'),
    readSiteFile('scripts/production-smoke.mjs')
  ])

  for (const content of consumers) {
    assert.match(content, /['"]\/engineering\/ci['"]/)
  }
})
