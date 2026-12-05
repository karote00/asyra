import { admitMember, type Member } from '../domain/member.js'
import type { ModelRuntime } from '../init/runtime.js'

/** Local text drafts; canonical values always come from the current projection. */
export function bindProperties(form: HTMLFormElement, runtime: ModelRuntime) {
  const fields = form.querySelector<HTMLElement>('#fields')

  if (!fields) {
    throw new Error('Missing property fields')
  }

  const controls = new Map<
    string,
    {
      input: HTMLInputElement
      read: (m: Member) => string
      write: (m: Member, value: string) => Member
    }
  >()
  let memberId: string | undefined
  let kind: string | undefined
  let committing = false
  let swatch: HTMLButtonElement | undefined
  let picker: HTMLElement | undefined
  const channels: HTMLInputElement[] = []
  const listeners: (() => void)[] = []

  const listen = (
    target: EventTarget,
    event: string,
    callback: EventListener
  ) => {
    target.addEventListener(event, callback)
    listeners.push(() => target.removeEventListener(event, callback))
  }

  const current = () =>
    memberId ? runtime.model.rows.get(memberId)?.member : undefined

  const closePicker = () => {
    if (picker) {
      picker.hidden = true
    }

    swatch?.setAttribute('aria-expanded', 'false')
  }

  const sync = (member: Member) => {
    for (const { input, read } of controls.values()) {
      if (committing && document.activeElement === input) {
        continue
      }

      input.value = read(member)
      input.removeAttribute('aria-invalid')
    }

    if (swatch) {
      swatch.style.backgroundColor = member.fill.color
    }

    channels.forEach((input, i) => {
      input.value = String(
        parseInt(member.fill.color.slice(1 + i * 2, 3 + i * 2), 16)
      )
    })
  }

  const commit = (input: HTMLInputElement) => {
    const control = controls.get(input.name),
      member = current()

    if (
      !control ||
      !member ||
      !memberId ||
      input.value === control.read(member)
    ) {
      return
    }

    try {
      if (!input.value.trim()) {
        throw new Error('A value is required')
      }

      committing = true
      runtime.actions.edit(
        memberId,
        admitMember(control.write(member, input.value))
      )
      input.removeAttribute('aria-invalid')
      const latest = current()

      if (latest) {
        input.value = control.read(latest)
      }

      runtime.status('Member updated')
    } catch (error) {
      input.setAttribute('aria-invalid', 'true')
      runtime.status(
        `Not applied - ${error instanceof Error ? error.message : String(error)}`
      )
    } finally {
      committing = false
    }
  }

  const field = (
    label: string,
    name: string,
    read: (m: Member) => string,
    write: (m: Member, value: string) => Member,
    numeric = false,
    parent = fields
  ) => {
    const wrapper = document.createElement('label')

    wrapper.className = `flex min-w-0 flex-col gap-1.5 text-[11px] text-muted ${numeric ? '' : 'col-span-2'}`
    wrapper.textContent = label
    const input = document.createElement('input')

    input.className =
      'h-8 min-w-0 w-full text-xs text-ink tabular-nums aria-invalid:border-danger'
    input.name = name
    input.type = numeric ? 'number' : 'text'
    if (numeric) {
      input.step = 'any'
    }

    controls.set(name, { input, read, write })
    wrapper.append(input)
    parent.append(wrapper)

    return input
  }

  const section = (title: string) => {
    const heading = document.createElement('h3')

    heading.className =
      'col-span-2 border-t border-line pt-4 text-xs font-semibold'
    heading.textContent = title
    fields.append(heading)
  }

  const render = (id?: string) => {
    const member = id ? runtime.model.rows.get(id)?.member : undefined

    if (!member) {
      memberId = undefined
      kind = undefined
      fields.replaceChildren()
      controls.clear()
      closePicker()

      return
    }

    if (id === memberId && kind === member.geometry.kind) {
      sync(member)

      return
    }

    memberId = id
    kind = member.geometry.kind
    fields.replaceChildren()
    controls.clear()
    channels.length = 0
    ;['X', 'Y', 'Z'].forEach((axis, i) =>
      field(
        `${axis} position (m)`,
        `position-${i}`,
        (m) => String(m.position[i]),
        (m, value) => ({
          ...m,
          position: m.position.map((n, index) =>
            index === i ? Number(value) : n
          ) as unknown as Member['position']
        }),
        true
      )
    )
    section('Fill')
    const row = document.createElement('div')

    row.className =
      'col-span-2 relative grid grid-cols-[32px_minmax(0,1fr)_72px] items-end gap-2'
    swatch = document.createElement('button')
    swatch.type = 'button'
    swatch.setAttribute('aria-label', 'Fill color picker')
    swatch.setAttribute('aria-expanded', 'false')
    swatch.dataset.fillPicker = 'toggle'
    swatch.className = 'size-8 rounded-md border border-line shadow-inner'
    row.append(swatch)
    const colorParent = document.createElement('div')
    const opacityParent = document.createElement('div')

    row.append(colorParent, opacityParent)
    field(
      'Hex',
      'fill-color',
      (m) => m.fill.color,
      (m, value) => ({
        ...m,
        fill: { ...m.fill, color: value.startsWith('#') ? value : `#${value}` }
      }),
      false,
      colorParent
    )
    const opacity = field(
      'Opacity (%)',
      'fill-opacity',
      (m) => String(m.fill.opacity * 100),
      (m, value) => ({
        ...m,
        fill: { ...m.fill, opacity: Number(value) / 100 }
      }),
      true,
      opacityParent
    )

    opacity.min = '0'
    opacity.max = '100'
    picker = document.createElement('div')
    picker.hidden = true
    picker.setAttribute('role', 'dialog')
    picker.setAttribute('aria-label', 'Fill color')
    picker.className =
      'absolute left-0 right-0 top-full z-20 mt-2 rounded-lg border border-line bg-surface p-3 shadow-xl'
    const title = document.createElement('p')

    title.textContent = 'RGB'
    title.className = 'mb-3 text-xs font-semibold'
    picker.append(title)
    ;['Red', 'Green', 'Blue'].forEach((label, index) => {
      const wrapper = document.createElement('label')

      wrapper.className = 'mb-2 flex items-center gap-3 text-xs text-muted'
      wrapper.textContent = label
      const slider = document.createElement('input')

      slider.type = 'range'
      slider.min = '0'
      slider.max = '255'
      slider.step = '1'
      slider.dataset.fillChannel = String(index)
      slider.className = 'min-w-0 flex-1 accent-accent'
      wrapper.append(slider)
      picker?.append(wrapper)
      channels.push(slider)
    })
    row.append(picker)
    fields.append(row)
    section('Dimensions')
    for (const [key, value] of Object.entries(member.geometry)) {
      if (key === 'kind') {
        continue
      }

      field(
        key === 'openings'
          ? 'Openings (JSON, metres)'
          : `${key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())} (m)`,
        `geometry-${key}`,
        (m) => {
          const v = (m.geometry as unknown as Record<string, unknown>)[key]

          return typeof v === 'number' ? String(v) : JSON.stringify(v)
        },
        (m, text) => ({
          ...m,
          geometry: {
            ...m.geometry,
            [key]: typeof value === 'number' ? Number(text) : JSON.parse(text)
          }
        }),
        typeof value === 'number'
      )
    }

    section('Transform and classification')
    field(
      'Category',
      'role',
      (m) => m.role,
      (m, value) => ({ ...m, role: value })
    )
    field(
      'Rotation quaternion (JSON)',
      'rotation',
      (m) => JSON.stringify(m.rotation),
      (m, value) => ({ ...m, rotation: JSON.parse(value) })
    )
    sync(member)
  }

  listen(form, 'submit', (event) => event.preventDefault())
  listen(form, 'change', (event) => {
    const input = event.target

    if (!(input instanceof HTMLInputElement)) {
      return
    }

    if (input.dataset.fillChannel !== undefined) {
      const color = controls.get('fill-color')?.input

      if (color) {
        color.value = `#${channels.map((c) => Number(c.value).toString(16).padStart(2, '0')).join('')}`
        commit(color)
      }
    } else {
      commit(input)
    }
  })
  listen(form, 'click', (event) => {
    if (event.target === swatch && picker) {
      picker.hidden = !picker.hidden
      swatch?.setAttribute('aria-expanded', String(!picker.hidden))
    }
  })
  listen(form, 'keydown', (event) => {
    const key = event as KeyboardEvent

    if (key.isComposing) {
      return
    }

    const input = event.target

    if (key.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      closePicker()
      const member = current()

      if (member) {
        sync(member)
      }
    }

    if (key.key === 'Enter' && input instanceof HTMLInputElement) {
      event.preventDefault()
      commit(input)
    }
  })
  listen(document, 'pointerdown', (event) => {
    if (
      event.target instanceof Node &&
      !picker?.contains(event.target) &&
      event.target !== swatch
    ) {
      closePicker()
    }
  })

  return {
    render,

    dispose: () => listeners.forEach((release) => release())
  }
}
