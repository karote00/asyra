import { createHash } from 'node:crypto'
import { mkdirSync, readFileSync, writeFileSync } from 'node:fs'
import { resolve } from 'node:path'
import { fileURLToPath } from 'node:url'
import { expect, it } from 'vitest'
import { planarRegions } from './planar-region-fixture'
import { representativeSnapshot } from './representative-fixture'

const project = fileURLToPath(new URL('../../../../../../', import.meta.url))

const digest = (value: string) =>
  createHash('sha256').update(value).digest('hex')

it('screens all original source bindings once under the frozen preparation ceiling', async () => {
  const censusPath = process.env.SIM_PLANAR_CENSUS_FILE

  if (!censusPath) {
    throw new Error('Missing reviewed census file path')
  }

  const censusText = readFileSync(censusPath, 'utf8')

  expect(digest(censusText)).toBe(
    'b79710033eadf5263f17b13744c754c58ef353abd65f85fedd318cf940014f99'
  )
  const census = JSON.parse(censusText) as {
    manifest: { inputHash: string }
    work: number
    evaluations: number
    rows: { pair: string; kind: string; traversal: boolean }[]
  }

  expect(census.work).toBe(500197)
  expect(census.evaluations).toBe(20265)
  const snapshot = await representativeSnapshot(0)

  expect(digest(JSON.stringify(snapshot))).toBe(census.manifest.inputHash)
  const required = new Set(
    census.rows
      .filter((r) => r.kind === 'distance' && r.traversal)
      .flatMap((r) => r.pair.split('::'))
  )
  const bindings = snapshot.workcell.bodies.flatMap((body) =>
    body.colliders.map((c) => ({
      key: `${body.id}/${c.id}`,
      geometry: c.geometry
    }))
  )

  expect(bindings).toHaveLength(39)
  const counts: Record<string, number> = {},
    rows: {
      binding: string
      asset: string
      triangles: number
      required: boolean
      state: 'unvisited' | 'running' | 'complete' | 'interrupted'
      start?: number
      end?: number
      result?: ReturnType<typeof planarRegions>
    }[] = bindings.map(({ key, geometry }) => {
      if (geometry.kind !== 'mesh') {
        throw new Error('Expected full original source')
      }

      return {
        binding: key,
        asset: geometry.source.assetId,
        triangles: geometry.indices.length / 3,
        required: required.has(key),
        state: 'unvisited'
      }
    })

  expect(rows.filter((r) => r.required)).toHaveLength(3)
  const started = performance.now()
  let work = 0,
    error: string | undefined

  const tick = (kind: string) => {
    if (performance.now() - started >= 20000) {
      throw new Error('20000 ms preparation limit')
    }

    counts[kind] = (counts[kind] ?? 0) + 1
    if (++work >= 230088) {
      throw new Error('230088 preparation ceiling leaves no query reserve')
    }
  }

  try {
    for (let index = 0; index < bindings.length; index++) {
      const row = rows[index],
        geometry = bindings[index].geometry

      row.state = 'running'
      row.start = work
      tick('binding-admission')
      if (geometry.kind !== 'mesh') {
        throw new Error('Expected mesh')
      }

      const result = planarRegions(geometry, tick)

      tick('binding-publication')
      row.result = result
      row.state = 'complete'
      row.end = work
    }
  } catch (caught) {
    error = caught instanceof Error ? caught.message : String(caught)
    const active = rows.find((r) => r.state === 'running')

    if (active) {
      active.state = 'interrupted'
      active.end = work
    }
  }

  const milliseconds = performance.now() - started
  const complete = rows.every((r) => r.state === 'complete')
  const admitted =
    complete &&
    rows.filter((r) => r.required).every((r) => r.result?.optimisticFourfold)
  const report = {
    baseline: 'b9f4a710c',
    inputHash: census.manifest.inputHash,
    censusSha256: digest(censusText),
    bindings: bindings.length,
    lifetime:
      'fresh complete preparation per binding, no asset aliases; repeated preparation identically charged',
    ceiling: 230088,
    milliseconds,
    work,
    counts,
    complete,
    admitted,
    error,
    rows,
    note: 'Optimistic exact coplanar regions only. No convex union, global intersection, surface witness, collision or G4 conclusion.'
  }

  mkdirSync(resolve(project, 'tmp/capacity'), { recursive: true })
  writeFileSync(
    resolve(project, 'tmp/capacity/planar-region-screen.json'),
    JSON.stringify(report, null, 2) + '\n'
  )
  // eslint-disable-next-line no-console -- bounded formal source-only receipt
  console.info(
    JSON.stringify({
      ...report,
      rows: rows.map(({ result, ...r }) => ({
        ...r,
        regions: result?.regions.length,
        optimisticFourfold: result?.optimisticFourfold
      }))
    })
  )
  expect(work).toBe(Object.values(counts).reduce((a, b) => a + b, 0))
  expect(
    rows
      .filter((r) => r.state !== 'unvisited')
      .reduce((n, r) => {
        if (r.end === undefined || r.start === undefined) {
          throw new Error('Missing charged binding range')
        }

        return n + r.end - r.start
      }, 0)
  ).toBe(work)
  expect(rows.some((r) => r.state === 'running')).toBe(false)
  if (error) {
    expect(admitted).toBe(false)
    expect(error).toMatch(/preparation (ceiling|limit)/)
  } else {
    expect(complete).toBe(true)
    for (const row of rows) {
      if (!row.result) {
        throw new Error('Missing complete region receipt')
      }

      expect(new Set(row.result.regions.flat()).size).toBe(row.triangles)
      expect(row.result.regions.flat().length).toBe(row.triangles)
    }
  }
}, 30000)
