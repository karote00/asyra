export function start(window, layout, draw, products) {
  const { document } = window
  const nodes = JSON.parse(document.getElementById('graph').textContent)
  const byId = new Map(nodes.map((n) => [n.id, n]))
  const main = document.querySelector('main')
  let diagram
  let scale = 1
  let mode
  let current
  let deep = false

  function commands(n) {
    const dialog = document.getElementById('commands')

    dialog.querySelector('h2').textContent = n.id
    const section = dialog.querySelector('section')

    section.replaceChildren()
    for (const [title, list] of [
      ['Direct dependencies', n.edges.map(([id, type]) => id + ' - ' + type)],
      [
        'Used by',
        nodes
          .filter((other) => other.edges.some(([id]) => id === n.id))
          .map((other) => other.id)
      ],
      [
        'Root commands',
        n.aliases?.map(
          (k) => 'yarn ' + k + (k.startsWith('release:') ? ' --plan' : '')
        )
      ],
      ['Package scripts', n.scripts],
      ['External packages', n.external]
    ]) {
      if (!list?.length) {
        continue
      }

      const heading = document.createElement('h3')

      heading.textContent = title
      section.append(heading)
      for (const name of list) {
        const code = document.createElement('code')

        code.textContent = name
        section.append(code)
      }
    }

    dialog.showModal()
  }

  const get = (id) => document.getElementById(id)

  const field = get('search')

  function options() {
    const list = get('owners')

    list.replaceChildren()
    for (const n of nodes) {
      if (mode === 'build' && !n.task) {
        continue
      }

      const item = document.createElement('option')

      item.value = n.id
      item.label = diagram.label(n)
      list.append(item)
    }
  }

  function reset() {
    field.value = ''
    current = undefined
    render('products')
  }

  function show(n) {
    current = n
    field.value = n?.id ?? ''
    if (mode === 'products') {
      render('dependencies')
    } else {
      diagram.highlight?.(current, deep)
    }

    get('details').disabled = !current
  }

  function resize() {
    const { width, height } = diagram.canvas.viewBox.baseVal
    const factor =
      Math.min(main.clientWidth / width, main.clientHeight / height) * scale

    diagram.canvas.style.width = width * factor + 'px'
    diagram.canvas.style.height = height * factor + 'px'
  }

  function render(next) {
    mode = next
    scale = 1
    if (mode === 'products' || (mode === 'build' && !current?.task)) {
      current = undefined
      field.value = ''
    }

    for (const b of document.querySelectorAll('[data-mode]')) {
      b.setAttribute('aria-pressed', String(b.dataset.mode === mode))
    }

    get('details').disabled = !current
    get('depth').disabled = mode === 'products'
    const model = layout(nodes, mode === 'build')

    diagram = draw(
      document,
      { ...model, nodes, products: mode === 'products' ? products : null },
      (n) => show(current === n ? undefined : n),
      (n) => {
        if (!current) {
          diagram.highlight(n, deep)
        }
      },
      commands
    )
    diagram.highlight?.(current, deep)
    options()
    resize()
    main.scrollTo(0, 0)
  }

  for (const btn of document.querySelectorAll('[data-mode]')) {
    btn.onclick = () => render(btn.dataset.mode)
  }

  get('depth').onclick = () => {
    deep = !deep
    get('depth').setAttribute('aria-pressed', String(deep))
    diagram.highlight?.(current, deep)
  }

  get('details').onclick = () => {
    if (current) {
      commands(current)
    }
  }

  field.oninput = () => {
    if (!field.value && current) {
      show()

      return
    }

    const node = byId.get(field.value)

    if (node && (mode !== 'build' || node.task)) {
      show(node)
    }
  }

  field.onkeydown = (e) => {
    if (e.key !== 'Enter') {
      return
    }

    const match = [...get('owners').options].find((o) =>
      (o.value + ' ' + o.label)
        .toLowerCase()
        .includes(field.value.toLowerCase())
    )

    if (match) {
      field.value = match.value
      field.oninput()
    }
  }

  function zoom(next) {
    const ratio = next / scale
    const x =
      (main.scrollLeft + main.clientWidth / 2) * ratio - main.clientWidth / 2
    const y =
      (main.scrollTop + main.clientHeight / 2) * ratio - main.clientHeight / 2

    scale = next
    resize()
    main.scrollTo(x, y)
  }

  get('in').onclick = () => zoom(Math.min(12, scale * 1.3))
  get('out').onclick = () => zoom(Math.max(1, scale / 1.3))
  get('fit').onclick = () => zoom(1)
  get('save').onclick = () => {
    const svg = diagram.canvas.cloneNode(true)

    svg.removeAttribute('style')
    const file = new window.Blob(
      [new window.XMLSerializer().serializeToString(svg)],
      {
        type: 'image/svg+xml'
      }
    )
    const anchor = document.createElement('a')

    anchor.href = window.URL.createObjectURL(file)
    anchor.download =
      'workspace-' +
      (current ? current.dir.split('/').at(-1) + '-' : '') +
      mode +
      '.svg'
    anchor.click()
    setTimeout(() => window.URL.revokeObjectURL(anchor.href), 1000)
  }

  window.addEventListener('keydown', (e) => {
    if (e.key === 'Escape' && !get('commands').open) {
      reset()
    }
  })
  window.addEventListener('resize', resize)
  reset()
}
