import { ViewKeys } from '../init/view-keys.js'
import type { InspectorValue } from '../derived-state/ui.js'
import { bindPropertyInput } from './property-input.js'
import { rotationDegrees, rotationFromDegrees } from '../domain/rotation.js'
import { isIdentityScale } from '../geometry/scale.js'
import {
  createResize,
  resizeMember,
  objectResizeFrame
} from '../domain/resize.js'
import type { Point } from '../geometry/solids.js'
import { bindFillPicker } from './fill-picker.js'
import { type Member, type MemberPropertyField } from '../domain/member.js'
import type { ModelRuntime } from '../init/runtime.js'
import { readMemberSource } from '../common-apis/member-source.js'

/** Display evaluated values; explicit edits preserve untouched authored components. */
export function bindProperties(form: HTMLFormElement, runtime: ModelRuntime) {
  const fields = form.querySelector<HTMLElement>('#fields')

  if (!fields) {
    throw new Error('Missing property fields')
  }

  const controls = new Map<
    string,
    {
      property: keyof Member
      input: HTMLInputElement
      update: (value: string, mixed?: boolean, disabled?: boolean) => void
      dispose: () => void
      read: (m: Member) => string
      write: (m: Member, value: string) => Member
    }
  >()
  let memberIds: string[] = []
  let memberId: string | undefined
  let kind: string | undefined
  let committing = false
  const dimensionSources = new WeakMap<
    Member,
    ReturnType<typeof createResize>
  >()

  const source = (m: Member) => {
    let dimensionSource = dimensionSources.get(m)

    if (!dimensionSource) {
      dimensionSource = createResize(
        m,
        runtime.model.preparation.prepare(m).shape,
        m.position,
        objectResizeFrame(m)
      )
      dimensionSources.set(m, dimensionSource)
    }

    return dimensionSource
  }

  let picker: ReturnType<typeof bindFillPicker> | undefined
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

  const sync = (member: Member, changes?: ReadonlySet<keyof Member>) => {
    for (const { property, input, update } of controls.values()) {
      if (
        changes &&
        !changes.has(property) &&
        !(
          property === 'scale' &&
          (changes.has('geometry') || changes.has('rotation'))
        )
      ) {
        continue
      }

      if (committing && document.activeElement === input) {
        continue
      }

      const value = runtime.core.getUIProperty<Record<string, InspectorValue>>(
        ViewKeys.inspectorFields
      )?.[input.name]

      if (value) {
        update(
          value.value,
          value.mixed,
          runtime.core.getUIProperty<boolean>(ViewKeys.inspectorLocked) ?? false
        )
      }

      input.removeAttribute('aria-invalid')
    }

    if (!changes || changes.has('fill')) {
      picker?.update(member.fill)
    }
  }

  const commit = (input: HTMLInputElement, value = input.value): boolean => {
    const control = controls.get(input.name),
      member = current()

    if (!control || !member || !memberId) {
      return true
    }

    try {
      if (!value.trim()) {
        throw new Error('A value is required')
      }

      committing = true
      const authored = readMemberSource(
        runtime.core,
        memberIds,
        control.property === 'scale'
          ? ['position', 'rotation', 'scale', 'geometry']
          : [control.property as MemberPropertyField]
      )

      runtime.actions.editMany(
        memberIds.map((id) => {
          const presented = runtime.model.rows.get(id)?.member
          const source = authored.get(id)

          if (!presented || !source) {
            throw new Error('Member is unavailable')
          }

          const current = { ...presented, ...source }
          const next = control.write(current, value)

          return {
            id,
            values: Object.fromEntries(
              (Object.keys(next) as (keyof Member)[])
                .filter((key) => next[key] !== current[key])
                .map((key) => [key, next[key]])
            )
          }
        })
      )
      input.removeAttribute('aria-invalid')
      const latest = current()

      if (latest) {
        committing = false
        sync(latest, new Set([control.property]))
      }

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
    property: keyof Member,
    label: string,
    name: string,
    read: (m: Member) => string,
    write: (m: Member, value: string) => Member,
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
    const axisLabels: Partial<Record<keyof Member, string>> = {
      position: 'Position',
      rotation: 'Rotation',
      scale: 'Extent'
    }
    const control = bindPropertyInput(
      host,
      name,
      axis ? `${axisLabels[property]} ${label}` : label,
      numeric,
      (value) => commit(control.input, value),
      {
        prefix: axis ? label : undefined,
        suffix: unit,
        value: '',
        mixed: false,
        disabled:
          runtime.core.getUIProperty<boolean>(ViewKeys.inspectorLocked) ?? false
      }
    )
    const { input } = control

    const release = runtime.ui.observeField(
      name,
      new Set<keyof Member>(
        property === 'scale' ? ['scale', 'geometry', 'rotation'] : [property]
      ),
      read,
      (value) => {
        if (!committing || document.activeElement !== input) {
          control.update(
            value.value,
            value.mixed,
            runtime.core.getUIProperty<boolean>(ViewKeys.inspectorLocked) ??
              false
          )
          input.removeAttribute('aria-invalid')
        }
      }
    )

    controls.set(name, {
      property,
      ...control,
      read,
      write,

      dispose: () => {
        release()
        control.dispose()
      }
    })

    return input
  }

  const section = (title: string) => {
    const heading = document.createElement('h3')

    heading.className =
      'col-span-2 border-t border-line pt-4 text-xs font-semibold first:border-0 first:pt-0'
    heading.textContent = title
    fields.append(heading)
  }

  const render = (
    selection?: string | readonly string[],
    changes?: ReadonlySet<keyof Member>
  ) => {
    const ids =
      typeof selection === 'string' ? [selection] : [...(selection ?? [])]
    const selectionChanged =
      ids.length !== memberIds.length ||
      ids.some((id, i) => id !== memberIds[i])

    memberIds = ids
    const id = ids[0]
    const member = runtime.ui.first

    if (!member) {
      memberId = undefined
      kind = undefined
      controls.forEach((control) => control.dispose())
      fields.replaceChildren()
      controls.clear()
      picker?.dispose()
      picker = undefined

      return
    }

    if (
      !selectionChanged &&
      id === memberId &&
      kind ===
        `${member.role}:${member.geometry.kind}:${isIdentityScale(member.scale) && member.geometry.kind !== 'affine-solid'}`
    ) {
      sync(member, changes)

      return
    }

    picker?.dispose()
    picker = undefined
    memberId = id
    kind = `${member.role}:${member.geometry.kind}:${isIdentityScale(member.scale) && member.geometry.kind !== 'affine-solid'}`
    controls.forEach((control) => control.dispose())
    fields.replaceChildren()
    controls.clear()
    section('Layout')
    ;['X', 'Y', 'Z'].forEach((axis, i) =>
      field(
        'position',
        axis,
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
    if (
      memberIds.length === 1 ||
      !isIdentityScale(member.scale) ||
      member.geometry.kind === 'affine-solid'
    ) {
      section('Dimensions')
    }

    if (
      !isIdentityScale(member.scale) ||
      member.geometry.kind === 'affine-solid'
    ) {
      ;['X', 'Y', 'Z'].forEach((axis, index) =>
        field(
          'scale',
          axis,
          `extent-${index}`,
          (m) => String(source(m).size[index]),
          (m, text) => {
            const current = source(m)
            const size = current.size.map((v, i) =>
              i === index ? Number(text) : v
            ) as unknown as Point
            const anchor = m.position.map(
              (v, i) => v + current.min[i]
            ) as unknown as Point

            return resizeMember({ ...current, anchor }, size)
          },
          true
        )
      )
    }

    for (const [key, value] of Object.entries(member.geometry)) {
      if (
        key === 'kind' ||
        memberIds.length > 1 ||
        !isIdentityScale(member.scale) ||
        member.geometry.kind === 'affine-solid'
      ) {
        continue
      }

      const dimensionLabel =
        member.role === 'beam' && key === 'height'
          ? 'Length'
          : key.replace(/([A-Z])/g, ' $1').replace(/^./, (c) => c.toUpperCase())

      const numericFields = (value: unknown, path: string[], label: string) => {
        if (typeof value !== 'number') {
          if (value && typeof value === 'object') {
            Object.entries(value).forEach(([part, child]) => {
              const segment = Array.isArray(value)
                ? String(Number(part) + 1)
                : part

              numericFields(child, [...path, part], `${label} ${segment}`)
            })
          }

          return
        }

        field(
          'geometry',
          label,
          `geometry-${path.join('-')}`,
          (m) => {
            let value: unknown = m.geometry

            for (const part of path) {
              value = (value as Record<string, unknown>)[part]
            }

            return String(value)
          },
          (m, text) => {
            const geometry = structuredClone(m.geometry)
            let target = geometry as unknown as Record<string, unknown>

            for (const part of path.slice(0, -1)) {
              target = target[part] as Record<string, unknown>
            }

            target[path[path.length - 1]] = Number(text)

            return { ...m, geometry }
          },
          true,
          fields,
          key === 'profile' || key === 'cornerRatio' ? '' : 'm'
        )
      }

      numericFields(value, [key], dimensionLabel)
    }

    section('Fill')
    const row = document.createElement('div')

    row.className =
      'col-span-2 relative grid grid-cols-[32px_minmax(0,1fr)_72px] items-end gap-2'
    const pickerHost = document.createElement('div')

    row.append(pickerHost)
    if (id) {
      picker = bindFillPicker(pickerHost, runtime, id, () => memberIds)
    }

    const colorParent = document.createElement('div')
    const opacityParent = document.createElement('div')

    row.append(colorParent, opacityParent)
    field(
      'fill',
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
      'fill',
      'Opacity',
      'fill-opacity',
      (m) => String(m.fill.opacity * 100),
      (m, value) => ({
        ...m,
        fill: { ...m.fill, opacity: Number(value) / 100 }
      }),
      true,
      opacityParent,
      '%'
    )

    opacity.min = '0'
    opacity.max = '100'
    fields.append(row)
    section('Other')
    field(
      'role',
      'Category',
      'role',
      (m) => m.role,
      (m, value) => ({ ...m, role: value })
    )
    const rotationLabel = document.createElement('div')

    rotationLabel.className = 'col-span-2 text-[11px] text-muted'
    rotationLabel.textContent = 'Rotation'
    fields.append(rotationLabel)
    ;['X', 'Y', 'Z'].forEach((axis, index) =>
      field(
        'rotation',
        axis,
        `rotation-${index}`,
        (m) => String(rotationDegrees(m.rotation)[index]),
        (m, value) => {
          const angles = rotationDegrees(m.rotation)

          angles[index] = Number(value)

          return { ...m, rotation: rotationFromDegrees(angles) }
        },
        true,
        fields,
        '°'
      )
    )
    sync(member)
  }

  listeners.push(
    runtime.core.onUIPropertyChange(ViewKeys.inspectorLocked, () => {
      const member = current()

      if (member) {
        sync(member)
      }
    })
  )
  listeners.push(
    runtime.core.onUIPropertyChange(ViewKeys.inspectorFill, () => {
      const member = current()

      if (member) {
        picker?.update(member.fill)
      }
    })
  )

  listen(form, 'submit', (event) => event.preventDefault())
  listen(form, 'keydown', (event) => {
    const key = event as KeyboardEvent

    if (key.isComposing) {
      return
    }

    const input = event.target

    if (key.key === 'Escape') {
      event.preventDefault()
      event.stopPropagation()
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

  return {
    render,

    dispose: () => {
      picker?.dispose()
      controls.forEach((control) => control.dispose())
      listeners.forEach((release) => release())
    }
  }
}
