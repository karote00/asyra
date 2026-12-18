// Mirrors on the right keep internal package links out of the product
// fan-out. Both occurrences refer to one workspace and share selection.
export function layout(nodes, build) {
  const visible = nodes.filter((n) => !build || n.task)
  const byId = new Map(visible.map((n) => [n.id, n]))
  const edges = []

  for (const n of visible) {
    const targets = new Map()

    for (const [name, kind] of build
      ? n.builds.map((id) => [id, 'build'])
      : n.edges) {
      if (!byId.has(name)) {
        throw new Error('Unknown dependency ' + name)
      }

      if (!targets.has(name)) {
        targets.set(name, [])
      }

      targets.get(name).push(kind)
    }

    for (const [to, kinds] of targets) {
      edges.push({ from: n.id, to, kinds })
    }
  }

  const rows = []
  const titles = []

  const rank = (n, order) => {
    const i = order.indexOf(n.dir.split('/').at(-1))

    return i < 0 ? order.length : i
  }

  const list = (key, order = []) =>
    visible
      .filter((n) => n.group === key)
      .sort((a, b) => rank(a, order) - rank(b, order))

  const put = (n, x, y, w, ref = false) => rows.push({ n, x, y, w, ref })

  const packages = list('packages', [
    'ai-agent-runtime',
    'collaboration',
    'design-system',
    'feature-system',
    'factory',
    'input-system',
    'ui-context',
    'props-manager',
    'scene-tree',
    'reactive-events',
    'persistence',
    'core',
    'preset',
    'utils',
    'selection',
    'render',
    'render-engine',
    'render-engine-pixi',
    'system-context'
  ])
  const destinations = [...list('domain-knowledge'), ...packages]
  const owners = new Set(destinations.map((n) => n.id))
  const targets = new Set(
    edges.filter((e) => owners.has(e.from)).map((e) => e.to)
  )
  const templates = list('templates')
  const apps = list('apps', [
    'asyra-framework-site',
    'asyra-design',
    'asyra-bim',
    'asyra-office',
    'asyra-whiteboard',
    'starter-app',
    'asyra-fieldscope',
    'asyra-sim',
    'asyra-quake'
  ])
  const sdk = list('sdk', [
    'design',
    'whiteboard',
    'sdk-components',
    'simulation'
  ])
  const blocks = [
    ['Templates', templates],
    ['Applications', apps],
    ['Experiments', list('experiments')],
    ['SDK packages', sdk]
  ].filter(([, items]) => items.length)
  const area = Math.max(
    destinations.length * 54,
    targets.size * 58,
    blocks.reduce((sum, [, items]) => sum + items.length * 53 + 51, 0) - 51
  )
  const height = area + 201

  const span = (items, i) =>
    155 + (i * (area - 52)) / Math.max(items.length - 1, 1)

  const entryX = 410
  const packageX = 1100
  const mirrorX = 1740
  let y = 155
  const step =
    (area - (blocks.length - 1) * 51) /
    blocks.flatMap(([, items]) => items).length

  for (const [title, items] of blocks) {
    titles.push([entryX, y - 39, title, items.length])
    for (const n of items) {
      put(n, entryX, y, 266)
      y += step
    }

    y += 51
  }

  const clis = list('create-app')

  if (clis.length) {
    titles.push([42, 116, 'Create App CLIs', clis.length])
  }

  for (const cli of clis) {
    const template = edges.find(
      (e) => e.from === cli.id && e.kinds.includes('template')
    )

    put(cli, 42, rows.find((r) => r.n.id === template.to).y, 312)
  }

  titles.push([packageX, 116, 'Package owners', destinations.length])
  destinations.forEach((n, i) => put(n, packageX, span(destinations, i), 272))
  const mirrors = [...targets].map((id) => byId.get(id))

  const average = (n) => {
    const inputs = rows.filter(
      (r) =>
        owners.has(r.n.id) &&
        edges.some((e) => e.to === n.id && e.from === r.n.id)
    )

    return inputs.reduce((a, b) => a + b.y, 0) / inputs.length
  }

  mirrors.sort((a, b) => average(a) - average(b))
  titles.push([mirrorX, 116, 'Package targets', mirrors.length])
  mirrors.forEach((n, i) => put(n, mirrorX, span(mirrors, i), 256, true))
  const originals = new Map(rows.filter((r) => !r.ref).map((r) => [r.n.id, r]))
  const refs = new Map(rows.filter((r) => r.ref).map((r) => [r.n.id, r]))

  if (originals.size !== visible.length) {
    throw new Error('Assign every workspace a diagram position')
  }

  for (const e of edges) {
    e.a = originals.get(e.from)
    e.b = owners.has(e.from) ? refs.get(e.to) : originals.get(e.to)
  }

  // Each end has its own port. Preserve vertical order within the port to
  // avoid crossings near labels, even on heavily used packages.
  const loops = edges
    .filter((e) => e.a.x === e.b.x)
    .sort((a, b) => Math.abs(a.a.y - a.b.y) - Math.abs(b.a.y - b.b.y))

  const side = (e, from) => {
    if (e.a.x === e.b.x) {
      return 'loop'
    }

    return from ? 'out' : 'in'
  }

  const offsets = new Map()

  for (const e of edges) {
    for (const from of [true, false]) {
      const end = from ? e.a : e.b
      const key = end.x + '-' + end.y + side(e, from)

      if (!offsets.has(key)) {
        offsets.set(key, [])
      }

      offsets.get(key).push({ edge: e, from, y: from ? e.b.y : e.a.y })
    }
  }

  for (const bundle of offsets.values()) {
    bundle.sort((a, b) => a.y - b.y)
    bundle.forEach(({ edge, from }, i) => {
      edge[from ? 'start' : 'end'] =
        (i - (bundle.length - 1) / 2) * Math.min(10, 35 / bundle.length)
    })
  }

  for (const e of edges) {
    const start = e.a.y + e.start
    const end = e.b.y + e.end

    if (e.a.x === e.b.x) {
      const rail = entryX - 24 - loops.indexOf(e) * 8
      const delta = end < start ? -9 : 9

      e.d =
        'M' +
        entryX +
        ' ' +
        start +
        ' H' +
        (rail + 9) +
        ' q-9 0 -9 ' +
        delta +
        ' V' +
        (end - delta) +
        ' q0 ' +
        delta +
        ' 9 ' +
        delta +
        ' H' +
        (entryX - 2)
    } else {
      const x = e.a.x + e.a.w
      const endX = e.b.x - 2
      const gap = (endX - x) * 0.45

      e.d =
        'M' +
        x +
        ' ' +
        start +
        ' C' +
        (x + gap) +
        ' ' +
        start +
        ' ' +
        (endX - gap) +
        ' ' +
        end +
        ' ' +
        endX +
        ' ' +
        end
    }
  }

  return {
    rows,
    titles,
    height,
    edges,
    build,
    legendY: build ? 143 : 155 + templates.length * step
  }
}
