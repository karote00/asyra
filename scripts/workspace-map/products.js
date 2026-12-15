// Product copy is editorial. Entrypoints, direct package use, template
// ownership and SDK direction come from the same graph as the link view.
export function products({
  canvas,
  nodes,
  box,
  textAt,
  icon,
  action,
  el,
  colors,
  ink,
  muted,
  select
}) {
  const apps = nodes.filter((n) => n.group === 'apps')
  const groups = [
    ['2D', 'Canvas editors', '#275dbe', '#e6efff'],
    ['3D', 'Spatial applications', '#136e68', '#def3ed'],
    ['Custom', 'Custom surfaces', '#6942a7', '#efe9fc'],
    ['Web', 'Website', '#a05122', '#fceddf']
  ].map((group) => [
    ...group,
    apps
      .filter((n) => n.profile === group[0])
      .sort((a, b) => a.position - b.position)
      .map((n) => [n.slug, n.domain])
  ])
  const base = ['core', 'preset', 'utils']

  const short = (n) => n.id.split('/').at(-1)

  const order = groups.flatMap((g) =>
    g[4].map(([id, domain]) => ({
      app: apps.find((n) => n.slug === id),
      id,
      domain
    }))
  )
  const seen = new Set(order.map((o) => o.app))

  if (seen.has(undefined) || seen.size !== apps.length) {
    throw new Error('Assign each app to a product profile')
  }

  const byId = new Map(nodes.map((n) => [n.id, n]))

  const targets = (n) =>
    n.edges
      .filter(([, kind]) => kind === 'dependencies')
      .map(([id]) => byId.get(id))

  const has = (n, key) => targets(n).some((t) => short(t) === key)

  const left = 212
  const width = 179

  const center = (i) => left + i * width + width / 2

  const title = (x, y, str, size = 20, color = ink, weight = 600) =>
    textAt(canvas, x, y, str, size, color, weight, 'middle')

  function line(x, y, end, color = '#7688ad') {
    el(canvas, 'path', {
      d: 'M' + x + ' ' + y + 'V' + (end - 6),
      stroke: color,
      'stroke-width': 2.5
    })
    el(canvas, 'path', { d: 'M' + x + ' ' + end + 'l-6 -10h12z', fill: color })
  }

  function row(y, number, name, subtitle) {
    textAt(canvas, 42, y, number, 16, '#586eae', 650)
    textAt(canvas, 42, y + 31, name, 23, ink, 650)
    textAt(canvas, 42, y + 57, subtitle, 16, muted)
  }

  function link(n, x, y, w, h, name, fill, color, size = 18) {
    const g = el(canvas, 'g', { 'data-node': n.id })

    box(g, x, y, w, h, fill, '#cad3e5', 9)
    textAt(
      g,
      x + w / 2,
      y + h / 2 + size * 0.34,
      name,
      size,
      color,
      600,
      'middle'
    )
    el(g, 'title').textContent = n.id
    action(g, n.id, () => select(n))
  }

  function packageByName(key) {
    return nodes.find((n) => n.group === 'packages' && short(n) === key)
  }

  textAt(
    canvas,
    1994,
    57,
    apps.length +
      ' APPS    /    ' +
      nodes.filter((n) => n.group === 'create-app').length +
      ' CLIs    /    ' +
      nodes.filter((n) => n.group === 'sdk').length +
      ' SDK PACKAGES',
    18,
    muted,
    620,
    'end',
    { 'letter-spacing': 1.35 }
  )
  row(180, '01', 'Products', 'App domains')
  row(373, '02', 'Delivery', 'From app source')
  row(548, '03', 'Direct use', 'Runtime packages')
  row(842, '04', 'Preset', 'Startup profile')
  row(965, '05', 'Foundation', 'Shared packages')
  const labels = {
    bim: 'BIM',
    fieldscope: 'FieldScope',
    'starter-app': 'Starter',
    'framework-site': 'Site'
  }

  const display = (key) => labels[key] ?? key[0].toUpperCase() + key.slice(1)

  const groupColors = []
  let start = 0

  for (const [profile, name, color, fill, items] of groups) {
    const x = left + start * width + 5
    const w = items.length * width - 10

    box(canvas, x, 104, w, 41, fill, 'none', 10)
    title(x + w / 2, 131, name, 19, color)
    groupColors.push(...items.map(() => [color, fill]))

    if (profile !== 'Web') {
      const pkg = packageByName('preset')
      const appList = order.slice(start, start + items.length)

      if (!appList.every(({ app }) => has(app, 'preset'))) {
        throw new Error('Verify the preset profile for ' + name)
      }

      link(pkg, x, 822, w, 77, 'Preset - ' + profile, fill, color, 23)
      line(x + w / 2, 899, 943)
    }

    start += items.length
  }

  const names = {
    'ai-agent-runtime': 'AI Agent runtime',
    'domain-knowledge': 'Domain knowledge',
    'render-engine-pixi': 'Pixi engine',
    'sdk-components': 'SDK components'
  }

  for (const [i, { app, id, domain }] of order.entries()) {
    const x = center(i)
    const [color, fill] = groupColors[i]
    const card = el(canvas, 'g', { 'data-node': app.id })

    box(card, x - 84, 160, 168, 131, 'white', '#cbd4e7', 14)
    box(card, x - 23, 173, 46, 46, fill, 'none', 12)
    icon(card, x - 15, 181, id, color, 30)
    textAt(card, x, 248, display(id), 22, ink, 650, 'middle')
    textAt(card, x, 274, domain, 16, muted, 460, 'middle')
    action(card, app.id, () => select(app))
    const sharedWith = nodes.filter(
      (n) =>
        ['templates', 'sdk'].includes(n.group) &&
        n.edges.some(([to]) => to === app.id)
    )
    const cli = nodes.find(
      (n) =>
        n.group === 'create-app' &&
        n.edges.some(([to]) => sharedWith.some((t) => t.id === to))
    )
    const sdk = sharedWith.find((n) => n.group === 'sdk')

    line(x, 291, 328, color)
    box(canvas, x - 84, 329, 168, 125, '#fff', '#d7deee', 12)
    title(
      x,
      358,
      id === 'framework-site' ? 'Next.js site' : 'Standalone app',
      17,
      ink
    )
    if (cli) {
      link(
        cli,
        x - 75,
        373,
        150,
        32,
        'Create App CLI',
        '#fff1dc',
        '#934608',
        16
      )
    }

    if (sdk) {
      link(
        sdk,
        x - 75,
        411,
        150,
        32,
        display(id) + ' SDK',
        '#ede7ff',
        '#5737a0',
        16
      )
    }

    if (!sdk && !cli) {
      title(
        x,
        410,
        id === 'framework-site' ? 'Site only' : 'App only',
        16,
        muted,
        440
      )
    }

    line(x, 454, 490, color)
    const direct = targets(app).filter((n) => !base.includes(short(n)))

    box(canvas, x - 84, 491, 168, 294, 'white', '#d1d9eb', 12)
    const extras = app.external.filter((key) => key === 'three')
    const items = [...direct, ...extras]

    if (!items.length) {
      title(x, 633, 'Base only', 17, muted, 520)
    }

    for (const [j, t] of items.entries()) {
      const y = 508 + j * 43

      if (typeof t === 'string') {
        title(x, y + 23, 'Three.js', 17, muted, 530)
        continue
      }

      const key = short(t)
      const pkgName = names[key] ?? display(key.replaceAll('-', ' '))

      link(
        t,
        x - 78,
        y,
        156,
        36,
        pkgName,
        t.group === 'sdk' ? '#eee8ff' : fill,
        t.group === 'sdk' ? colors.sdk : color,
        pkgName.length > 14 ? 15 : 17
      )
    }

    if (has(app, 'preset')) {
      line(x, 785, 821, color)
    } else {
      line(x, 785, 821, color)
      box(canvas, x - 84, 822, 168, 77, fill, '#e3d9cb', 10)
      title(x, 855, 'No Preset', 18, color)
      title(x, 880, 'No Core', 16, color, 450)
      line(x, 899, 1031, color)
    }
  }

  const core = packageByName('core')
  const utils = packageByName('utils')
  const consumers = order.filter(({ app }) => has(app, 'core'))

  if (
    consumers.some((o, i) => o !== order[i]) ||
    !order.every(({ app }) => has(app, 'utils'))
  ) {
    throw new Error('Update shared package spans')
  }

  const coreWidth = width * consumers.length - 10

  link(
    core,
    left + 5,
    944,
    coreWidth,
    61,
    '@asyra/core    -    ' + consumers.length + ' Apps use Core directly',
    '#202d54',
    'white',
    23
  )
  link(
    utils,
    left + 5,
    1032,
    width * apps.length - 10,
    53,
    '@asyra/utils    -    All ' + apps.length + ' Apps',
    '#e5eaf4',
    ink,
    20
  )
  line(left + coreWidth / 2, 1005, 1031)
  textAt(
    canvas,
    42,
    1137,
    'Direct use includes internal runtime packages and Three.js. Shared packages appear once below.',
    17,
    muted
  )
  textAt(
    canvas,
    1994,
    1137,
    'Select a product or package to trace its dependencies.',
    17,
    muted,
    500,
    'end'
  )
}
