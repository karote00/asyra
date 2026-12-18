export function draw(document, model, select, hover, details) {
  const svgNS = 'http://www.w3.org/2000/svg'
  const main = document.querySelector('main')
  const ink = '#1a2546'
  const muted = '#63718e'
  const colors = {
    'create-app': '#a84b17',
    templates: '#aa4e20',
    sdk: '#6244bb',
    apps: '#176dbe',
    experiments: '#885211',
    'domain-knowledge': '#15756c',
    packages: '#3950a4'
  }
  const types = {
    dependencies: 'Runtime',
    devDependencies: 'Development',
    peerDependencies: 'Peer',
    optionalDependencies: 'Optional',
    source: 'Template source',
    template: 'Bundled template',
    build: 'Build'
  }
  const glyphs = {
    'create-app': 'M3 5h18v14H3z M7 9l3 3-3 3m6 0h4',
    templates: 'M9 3h11v14H9z M5 7H3v14h12v-1 M12 7h5m-5 4h3',
    sdk: 'M12 2 3 7v10l9 5 9-5V7z M3 7l9 5 9-5 M12 12v10 M7.5 4.5l9 5',
    apps: 'M3 3h7v7H3z M14 3h7v7h-7z M3 14h7v7H3z M14 14h7v7h-7z',
    'domain-knowledge': 'M12 6C9 3 5 3 2 4v15q5-2 10 1 5-3 10-1V4q-5-2-10 2v14',
    packages: 'M12 2 1 8l11 6 11-6z M2 12l10 6 10-6 M2 16l10 6 10-6',
    core: 'M9 3h6v6H9z M3 15h6v6H3z M15 15h6v6h-6z M6 15v-3h12v3 M12 9v3',
    preset: 'M3 7h4m6 0h8M3 17h8m6 0h4 M7 4h6v6H7z M11 14h6v6h-6z',
    design: 'M4 20l1-6L16 3l5 5-11 11z M13 6l5 5M5 14l5 5',
    whiteboard: 'M3 4h18v14H3z M9 21h6M12 18v3 M6 14l4-5 3 3 4-5',
    bim: 'M3 21V8l10-5v18M13 8l8 4v9M1 21h22M7 10v1m2 3v1m-2 2v1',
    fieldscope: 'M3 21V3h18v18z M3 11l8 10M3 5l14 16M10 3l11 12M15 3l6 6',
    office: 'M3 7h18v14H3z M8 7V3h8v4M3 12h18 M10 12v2h4v-2',
    sim: 'M1 12h5l4-9 4 18 4-9h5',
    experiments: 'M8 3h8M10 3v7L4 20h16l-6-10V3M8 14h8',
    quake: 'M1 12h4l2-5 3 10 3-14 3 18 2-9h5',
    'framework-site':
      'M2 12a10 10 0 1 1 20 0 10 10 0 1 1-20 0M2 12h20M12 2q-9 10 0 20 9-10 0-20',
    'starter-app': 'M12 3v18M3 12h18M5 5l14 14M5 19 19 5'
  }

  const slug = (n) => n.slug

  const label = (n) => {
    if (n.group === 'create-app') {
      return n.id
    }

    if (n.group === 'packages') {
      return slug(n)
    }

    const name = slug(n)
      .replace(/^sdk-/, '')
      .split('-')
      .map((part) => part[0].toUpperCase() + part.slice(1))
      .join(' ')

    return { Bim: 'BIM', Fieldscope: 'FieldScope' }[name] ?? name
  }

  const el = (parent, tag, attrs = {}) => {
    const item = document.createElementNS(svgNS, tag)

    for (const [key, value] of Object.entries(attrs)) {
      item.setAttribute(key, value)
    }

    parent.append(item)

    return item
  }

  function textAt(
    p,
    x,
    y,
    text,
    size = 18,
    fill = ink,
    weight = 500,
    anchor = 'start',
    extra = {}
  ) {
    const item = el(p, 'text', {
      x,
      y,
      fill,
      'font-size': size,
      'font-weight': weight,
      'text-anchor': anchor,
      ...extra
    })

    item.textContent = text

    return item
  }

  function cap(p, x, y, text, color = muted) {
    return textAt(p, x, y, text.toUpperCase(), 13, color, 650, 'start', {
      'letter-spacing': 1.6
    })
  }

  function box(
    p,
    x,
    y,
    width,
    height,
    fill = 'white',
    stroke = '#ccd4e1',
    rx = 12
  ) {
    return el(p, 'rect', { x, y, width, height, fill, stroke, rx })
  }

  function icon(p, x, y, key, color, size = 22) {
    el(p, 'path', {
      d: glyphs[key] ?? glyphs.packages,
      transform: 'translate(' + x + ' ' + y + ') scale(' + size / 24 + ')',
      stroke: color,
      'stroke-width': 1.8,
      fill: 'none',
      'stroke-linecap': 'round',
      'stroke-linejoin': 'round'
    })
  }

  function action(p, name, run) {
    p.setAttribute('role', 'button')
    p.setAttribute('tabindex', '0')
    p.setAttribute('aria-label', name)
    p.setAttribute('class', 'action')
    p.onclick = run
    p.onkeydown = (e) => {
      if (['Enter', ' '].includes(e.key)) {
        e.preventDefault()
        run()
      }
    }
  }

  const { rows, titles, edges, build, legendY, nodes, products } = model
  const graphTitle = build ? 'Build prerequisites' : 'Workspace dependencies'
  const height = products ? 1170 : model.height

  main.replaceChildren()
  const canvas = el(main, 'svg', {
    xmlns: svgNS,
    viewBox: '0 0 2040 ' + height,
    width: 2040,
    height,
    'font-family':
      'Inter, -apple-system, BlinkMacSystemFont, Segoe UI, Arial, sans-serif',
    'aria-label': 'Workspace dependencies'
  })
  const defs = el(canvas, 'defs')

  el(defs, 'style').textContent =
    '.action{cursor:pointer}.action:hover rect:first-child,.action:focus rect:first-child{stroke:#536ce2;stroke-width:3}.action:focus{outline:none}'
  const dots = el(defs, 'pattern', {
    id: 'dots',
    width: 20,
    height: 20,
    patternUnits: 'userSpaceOnUse'
  })

  el(dots, 'circle', { cx: 1, cy: 1, r: 1, fill: '#e0e6f1' })
  box(canvas, 0, 0, 2040, height, '#f5f7fc', 'none', 0)
  box(canvas, 0, 0, 2040, height, 'url(#dots)', 'none', 0)
  el(canvas, 'path', {
    d: 'M44 69 65 28h12L56 69zm18 0 18-35 6 12-12 23zm20 0 8-16 8 16z',
    fill: '#4251ba'
  })
  textAt(canvas, 114, 65, 'Asyra', 42, ink, 730, 'start', {
    'letter-spacing': -1.5
  })
  textAt(
    canvas,
    262,
    64,
    products ? 'Product architecture' : graphTitle,
    35,
    ink,
    540,
    'start',
    { 'letter-spacing': -1 }
  )
  el(canvas, 'path', { d: 'M239 32v40', stroke: '#a8b3cc' })
  if (products) {
    products({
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
    })

    return {
      canvas,
      label
    }
  }

  textAt(
    canvas,
    1994,
    57,
    rows.filter((r) => !r.ref).length +
      ' NODES     /     ' +
      edges.length +
      ' DIRECT LINKS',
    18,
    muted,
    640,
    'end',
    { 'letter-spacing': 1.4 }
  )
  for (const [x, y, title, count] of titles) {
    textAt(
      canvas,
      x,
      y,
      title + '   ' + String(count).padStart(2, '0'),
      18,
      muted,
      650
    )
  }

  const palette = [
    '#257aab',
    '#8064be',
    '#169389',
    '#bd674f',
    '#5764bc',
    '#377d79',
    '#a55587'
  ]
  const wireLayer = el(canvas, 'g', {})
  const edgeItems = edges.map((e) => {
    const i = rows.findIndex((r) => r.n.id === e.to)
    const color = e.kinds.some((k) => k === 'template' || k === 'source')
      ? '#c56825'
      : palette[i % palette.length]
    const group = el(wireLayer, 'g', { 'data-from': e.from, 'data-to': e.to })
    const pattern = e.kinds.includes('source') ? '4 3' : 'none'
    const dash = e.kinds.includes('devDependencies') ? '6 4' : pattern

    el(group, 'title').textContent =
      e.from + ' → ' + e.to + ' - ' + e.kinds.map((k) => types[k]).join(', ')
    el(group, 'path', {
      d: e.d,
      fill: 'none',
      stroke: '#f5f7fc',
      'stroke-width': 4
    })
    const stroke = el(group, 'path', {
      d: e.d,
      fill: 'none',
      stroke: color,
      'stroke-width': 1.7,
      'stroke-dasharray': dash
    })
    const direction = e.a.x === e.b.x ? -1 : 1
    const sy = e.a.y + e.start
    const ty = e.b.y + e.end

    el(group, 'circle', {
      cx: direction === 1 ? e.a.x + e.a.w : e.a.x,
      cy: sy,
      r: 2.4,
      fill: color
    })
    el(group, 'path', {
      d: 'M' + (e.b.x - 1) + ' ' + ty + 'l-9 -3.9v7.8z',
      fill: color
    })

    return { e, group, stroke }
  })
  const badges = {
    'domain-knowledge': '#d8f3e9',
    templates: '#ffebd9',
    'create-app': '#ffebd9',
    apps: '#e1f0ff',
    experiments: '#fff0cd',
    sdk: '#eee8ff',
    packages: '#e6eafc'
  }
  const tiles = rows.map(({ n, x, y, w, ref }) => {
    const g = el(canvas, 'g', { 'data-node': n.id, 'data-ref': String(ref) })
    const hero = ['core', 'preset'].includes(slug(n)) && !ref
    const rect = box(
      g,
      x,
      y - 21,
      w,
      42,
      hero ? '#222f56' : '#fff',
      hero ? '#222f56' : '#c3ccde',
      9
    )
    const key = n.group === 'apps' ? slug(n) : n.group

    box(g, x + 8, y - 15, 30, 30, hero ? '#455884' : badges[n.group], 'none', 7)
    icon(
      g,
      x + 13,
      y - 10,
      hero ? slug(n) : key,
      hero ? 'white' : colors[n.group],
      20
    )
    const name = label(n)
    const fontsize = n.group === 'create-app' ? 17 : 20
    const txt = textAt(
      g,
      x + 47,
      y + fontsize * 0.33,
      name,
      fontsize,
      hero ? 'white' : ink,
      570
    )

    if (txt.getComputedTextLength() > w - 65) {
      txt.setAttribute(
        'font-size',
        (fontsize * (w - 65)) / txt.getComputedTextLength()
      )
    }

    el(g, 'title').textContent = n.id + ' - ' + n.dir
    action(g, n.id, () => select(n))
    g.onmouseenter = () => hover(n)
    g.onmouseleave = () => hover()
    g.onfocus = () => hover(n)
    g.onblur = () => hover()

    return { n, g, rect }
  })
  const keyY = legendY + 41

  box(canvas, 42, keyY, 272, build ? 119 : 187, '#edf1fa', '#dce2f0', 14)
  cap(canvas, 61, keyY + 31, 'Reading the links')
  for (const [i, caption] of (build
    ? ['Builds first']
    : ['Runtime', 'Development', 'Template']
  ).entries()) {
    const y = keyY + 60 + i * 32
    const color = i === 2 ? '#ba6029' : '#475f9c'

    el(canvas, 'path', {
      d: 'M61 ' + y + 'h48',
      stroke: color,
      'stroke-width': 2.4,
      'stroke-dasharray': i === 1 ? '6 4' : 'none'
    })
    el(canvas, 'path', { d: 'M116 ' + y + 'l-10 -5v10z', fill: color })
    textAt(canvas, 132, y + 6, caption, 18, ink)
  }

  textAt(
    canvas,
    62,
    keyY + (build ? 97 : 164),
    'Consumer → dependency',
    17,
    muted
  )
  const info = el(canvas, 'g', {})
  const panelY = keyY + (build ? 153 : 218)

  textAt(
    canvas,
    42,
    height - 34,
    'Right-hand targets repeat the package owners so every internal dependency has a named endpoint.',
    18,
    muted
  )
  textAt(
    canvas,
    1994,
    height - 34,
    'Select a node to pin its links. Press Esc to reset.',
    18,
    muted,
    500,
    'end'
  )

  function highlight(n, deep) {
    const related = new Set()
    const paths = new Set()

    if (n) {
      related.add(n.id)
      for (const reverse of [false, true]) {
        const queue = new Set([n.id])

        for (const id of queue) {
          for (const edge of edges) {
            if ((reverse ? edge.to : edge.from) !== id) {
              continue
            }

            const target = reverse ? edge.from : edge.to

            related.add(target)
            paths.add(edge)
            if (deep) {
              queue.add(target)
            }
          }
        }
      }
    }

    for (const item of edgeItems) {
      const on = paths.has(item.e)

      const inactive = n ? 0.055 : 0.82

      item.group.setAttribute('opacity', on ? 1 : inactive)
      item.stroke.setAttribute('stroke-width', on ? 3 : 1.7)
      if (on) {
        wireLayer.append(item.group)
      }
    }

    for (const tile of tiles) {
      tile.g.setAttribute('opacity', n && !related.has(tile.n.id) ? 0.38 : 1)
      tile.rect.setAttribute('stroke-width', tile.n === n ? 4 : 1)
      tile.rect.setAttribute('stroke', tile.n === n ? '#4455ea' : '#c9d2e5')
    }

    info.replaceChildren()
    if (!n) {
      cap(info, 44, panelY + 15, 'Explore')
      for (const [i, line] of [
        'Hover to trace links.',
        'Click to pin a node.',
        'Switch to All paths for',
        'indirect connections.'
      ].entries()) {
        textAt(info, 44, panelY + 51 + i * 28, line, 19, muted)
      }

      return
    }

    cap(info, 44, panelY + 10, deep ? 'All paths' : 'Direct links')
    textAt(
      info,
      44,
      panelY + 47,
      label(n),
      Math.min(25, 435 / label(n).length),
      ink,
      660
    )
    const button = el(info, 'g', {})

    box(button, 43, panelY + 64, 258, 39, '#e6e9ff', '#b7c3ee', 8)
    textAt(
      button,
      59,
      panelY + 90,
      'Commands and details ↗',
      17,
      '#3a4799',
      600
    )
    action(button, 'View commands', () => details(n))
    const outgoing = edges.filter((e) => e.from === n.id)
    const incoming = edges.filter((e) => e.to === n.id)
    const names = outgoing.length
      ? outgoing.map((e) => e.b.n)
      : incoming.map((e) => e.a.n)

    cap(
      info,
      44,
      panelY + 143,
      (outgoing.length ? 'Depends on' : 'Used by') + '   ' + names.length
    )
    const limit = Math.floor((height - panelY - 240) / 24)

    for (const [i, other] of names.slice(0, limit).entries()) {
      textAt(info, 46, panelY + 175 + 24 * i, label(other), 17, muted)
    }

    if (names.length > limit) {
      textAt(
        info,
        46,
        panelY + 175 + 24 * limit,
        '+ ' + (names.length - limit) + ' more',
        17,
        muted
      )
    }
  }

  return { highlight, canvas, label }
}
