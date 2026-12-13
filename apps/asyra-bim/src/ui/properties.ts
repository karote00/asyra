import { ViewKeys } from '../init/view-keys.js'
import type { InspectorLayout, InspectorValue } from '../derived-state/ui.js'
import { bindPropertyInput } from './property-input.js'
import { bindFillPicker } from './fill-picker.js'
import type { SolidFill } from '../domain/fill.js'
import type { MemberField } from '../common-apis/property-edits.js'
import type { ModelRuntime } from '../init/runtime.js'

/** Controls consume UI Context parameters and submit field intents only. */
export function bindProperties(form: HTMLFormElement, runtime: ModelRuntime) {
  const fields = form.querySelector<HTMLElement>('#fields')

  if (!fields) {
    throw new Error('Missing property fields')
  }

  const controls = new Map<
    string,
    ReturnType<typeof bindPropertyInput> & { field: MemberField }
  >()
  const subscriptions: (() => void)[] = []
  const releases: (() => void)[] = []
  let targetIds: string[] = []
  let committing = false
  let picker: ReturnType<typeof bindFillPicker> | undefined

  const locked = () =>
    runtime.apis.getUIProperty<boolean>(ViewKeys.inspectorLocked) ?? false

  const refresh = () => {
    for (const [name, control] of controls) {
      const value = runtime.apis.readInspectorField(name, control.field)

      control.update(value.value, value.mixed, locked())
    }
  }

  const updateFill = () => {
    const fill = runtime.apis.getUIProperty<
      SolidFill & Record<string, unknown>
    >(ViewKeys.inspectorFill)

    if (fill) {
      picker?.update(fill)
    }
  }

  const clear = () => {
    subscriptions.splice(0).forEach((release) => release())
    controls.forEach((control) => control.dispose())
    controls.clear()
    picker?.dispose()
    picker = undefined
    fields.replaceChildren()
  }

  const commit = (input: HTMLInputElement, value = input.value): boolean => {
    const control = controls.get(input.name)

    if (!control || !targetIds.length) {
      return true
    }

    try {
      committing = true
      runtime.actions.editField(targetIds, control.field, value)
      input.removeAttribute('aria-invalid')
      const latest = runtime.apis.readInspectorField(input.name, control.field)

      control.update(latest.value, latest.mixed, locked())
      runtime.status('Member updated')

      return true
    } catch (error) {
      input.setAttribute('aria-invalid', 'true')
      runtime.status(
        `Not applied - ${error instanceof Error ? error.message : String(error)}`
      )

      return false
    } finally {
      committing = false
    }
  }

  const field = (
    definition: MemberField,
    label: string,
    name: string,
    numeric = false,
    parent = fields,
    unit = numeric ? 'm' : undefined
  ) => {
    const wrapper = document.createElement('label')

    wrapper.className = `flex min-w-0 flex-col gap-1.5 text-[11px] text-muted ${numeric ? '' : 'col-span-2'}`
    const axis = /^[XYZ]$/.test(label)

    wrapper.textContent = axis ? '' : label
    const host = document.createElement('div')

    wrapper.append(host)
    parent.append(wrapper)
    const axisLabels: Record<string, string> = {
      position: 'Position',
      rotation: 'Rotation',
      scale: 'Extent'
    }
    // UI Context delivers the current value synchronously on subscription.
    // Mount with that value once, then forward only subsequent field changes.
    let initial: InspectorValue | undefined

    let receive = (value: InspectorValue) => {
      initial = value
    }

    subscriptions.push(
      runtime.apis.observeInspectorField(name, definition, (value) =>
        receive(value)
      )
    )
    if (!initial) {
      throw new Error(`Missing initial inspector value for ${name}`)
    }

    const control = bindPropertyInput(
      host,
      name,
      axis ? `${axisLabels[definition.property]} ${label}` : label,
      numeric,
      (value) => commit(control.input, value),
      {
        prefix: axis ? label : undefined,
        suffix: unit,
        value: initial.value,
        mixed: initial.mixed,
        disabled: locked()
      }
    )

    receive = (value: InspectorValue) => {
      if (!committing || document.activeElement !== control.input) {
        control.update(value.value, value.mixed, locked())
        control.input.removeAttribute('aria-invalid')
      }
    }

    controls.set(name, { ...control, field: definition })

    return control.input
  }

  const section = (title: string) => {
    const heading = document.createElement('h3')

    heading.className =
      'col-span-2 border-t border-line pt-4 text-xs font-semibold first:border-0 first:pt-0'
    heading.textContent = title
    fields.append(heading)
  }

  const render = () => {
    const layout = runtime.apis.getUIProperty<InspectorLayout>(
      ViewKeys.inspectorLayout
    )

    clear()
    targetIds = layout?.ids ?? []
    if (!layout || !targetIds.length) {
      return
    }

    section('Layout')
    ;['X', 'Y', 'Z'].forEach((axis, i) =>
      field({ property: 'position', axis: i }, axis, `position-${i}`, true)
    )
    if (layout.group) {
      return
    }

    if (layout.dimensions !== 'none') {
      section('Dimensions')
    }

    if (layout.dimensions === 'extent') {
      ;['X', 'Y', 'Z'].forEach((axis, i) =>
        field({ property: 'scale', axis: i }, axis, `extent-${i}`, true)
      )
    }

    for (const { path, label, unit } of layout.geometryFields) {
      field(
        { property: 'geometry', path },
        label,
        `geometry-${path.join('-')}`,
        true,
        fields,
        unit
      )
    }

    section('Fill')
    const row = document.createElement('div')

    row.className =
      'col-span-2 relative grid grid-cols-[32px_minmax(0,1fr)_72px] items-end gap-2'
    const pickerHost = document.createElement('div')

    row.append(pickerHost)
    picker = bindFillPicker(pickerHost, runtime, targetIds[0], () => targetIds)
    const colorParent = document.createElement('div')
    const opacityParent = document.createElement('div')

    row.append(colorParent, opacityParent)
    field(
      { property: 'fill', key: 'color' },
      'Hex',
      'fill-color',
      false,
      colorParent
    )
    const opacity = field(
      { property: 'fill', key: 'opacity' },
      'Opacity',
      'fill-opacity',
      true,
      opacityParent,
      '%'
    )

    opacity.min = '0'
    opacity.max = '100'
    fields.append(row)
    section('Other')
    field({ property: 'role' }, 'Category', 'role')
    const rotationLabel = document.createElement('div')

    rotationLabel.className = 'col-span-2 text-[11px] text-muted'
    rotationLabel.textContent = 'Rotation'
    fields.append(rotationLabel)
    ;['X', 'Y', 'Z'].forEach((axis, i) =>
      field(
        { property: 'rotation', axis: i },
        axis,
        `rotation-${i}`,
        true,
        fields,
        '°'
      )
    )
    updateFill()
  }

  releases.push(
    runtime.apis.onUIPropertyChange(ViewKeys.inspectorLocked, () => {
      refresh()
      updateFill()
    })
  )
  releases.push(
    runtime.apis.onUIPropertyChange(ViewKeys.inspectorFill, updateFill)
  )

  const submit = (event: Event) => event.preventDefault()

  const keydown = (event: KeyboardEvent) => {
    if (event.isComposing) {
      return
    }

    if (event.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
      refresh()
    }

    if (event.key === 'Enter' && event.target instanceof HTMLInputElement) {
      event.preventDefault()
      commit(event.target)
    }
  }

  form.addEventListener('submit', submit)
  form.addEventListener('keydown', keydown)

  return {
    render,

    dispose: () => {
      clear()
      releases.forEach((release) => release())
      form.removeEventListener('submit', submit)
      form.removeEventListener('keydown', keydown)
    }
  }
}
