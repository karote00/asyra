import type { Core } from '@asyra/core'
import type { Member } from '../domain/member.js'
import { isIdentityScale } from '../geometry/scale.js'
import { ViewKeys } from '../init/view-keys.js'
import type { HierarchyRow } from './hierarchy.js'
import type { ModelProjection } from './model.js'

export type TreeViewRow = HierarchyRow & { title: string }
export interface TreeView extends Record<string, unknown> {
  changed: readonly { id: string; row: TreeViewRow | null }[]
  structure: boolean
  rows: ReadonlyMap<string, TreeViewRow>
  roots: readonly string[]
}
export interface InspectorValue extends Record<string, unknown> {
  value: string
  mixed: boolean
}
interface Field {
  dependencies: ReadonlySet<keyof Member>
  read: (member: Member) => string
  values: Map<string, string>
  counts: Map<string, number>
}

/** One runtime's derived UI values; canonical writes remain Feature-owned. */
export class ModelUIProjection {
  private readonly selected = new Map<string, Member>()

  private readonly locked = new Set<string>()

  private readonly rows = new Map<string, TreeViewRow>()

  private readonly fields = new Map<string, Field>()

  private readonly releases: (() => void)[] = []

  constructor(
    private readonly core: Core,
    private readonly model: ModelProjection
  ) {
    core.defineUIProperty(ViewKeys.tree, {
      defaultValue: { changed: [], structure: true, rows: this.rows, roots: [] }
    })
    core.defineUIProperty(ViewKeys.memberCount, {
      defaultValue: model.rows.size
    })
    core.defineUIProperty(ViewKeys.inspectorLayout, {
      defaultValue: { ids: [], kind: '' }
    })
    core.defineUIProperty(ViewKeys.inspectorLocked, { defaultValue: false })
    core.defineUIProperty(ViewKeys.inspectorFill, { defaultValue: null })
    core.defineUIProperty(ViewKeys.inspectorFields, { defaultValue: {} })
    model.listeners.add(this.changed)
    model.hierarchy.listeners.add(this.hierarchyChanged)
    this.releases.push(
      core.onUIPropertyChange<string[]>(ViewKeys.selectedMembers, (ids) =>
        this.select(ids)
      )
    )
  }

  get first(): Member | undefined {
    return this.selected.values().next().value
  }

  private publishLayout() {
    const member = this.first

    this.core.setUIProperty(ViewKeys.inspectorLayout, {
      ids: [...this.selected.keys()],
      kind: member
        ? `${member.role}:${member.geometry.kind}:${isIdentityScale(member.scale) && member.geometry.kind !== 'affine-solid'}`
        : ''
    })
  }

  private publishFill() {
    this.core.setUIProperty(ViewKeys.inspectorFill, this.first?.fill ?? null)
  }

  private select(ids: readonly string[]) {
    this.selected.clear()
    this.locked.clear()
    for (const id of ids) {
      const member = this.model.rows.get(id)?.member

      if (member) {
        this.selected.set(id, member)
        if (this.model.hierarchy.isLocked(id)) {
          this.locked.add(id)
        }
      }
    }

    for (const field of this.fields.values()) {
      field.values.clear()
      field.counts.clear()
      for (const [id, member] of this.selected) {
        this.updateValue(field, id, member)
      }
    }

    this.publishFields(this.fields.keys())

    this.core.setUIProperty(ViewKeys.inspectorLocked, this.locked.size > 0)
    this.publishFill()
    this.publishLayout()
  }

  private updateValue(field: Field, id: string, member?: Member) {
    const previous = field.values.get(id)
    const next = member ? field.read(member) : undefined

    if (previous === next) {
      return
    }

    if (previous !== undefined) {
      const remaining = (field.counts.get(previous) ?? 0) - 1

      if (remaining) {
        field.counts.set(previous, remaining)
      } else {
        field.counts.delete(previous)
      }
    }

    if (next === undefined) {
      field.values.delete(id)
    } else {
      field.values.set(id, next)
      field.counts.set(next, (field.counts.get(next) ?? 0) + 1)
    }
  }

  private publishFields(keys: Iterable<string>) {
    const previous =
      this.core.getUIProperty<Record<string, InspectorValue>>(
        ViewKeys.inspectorFields
      ) ?? {}
    let next = previous

    for (const key of keys) {
      const field = this.fields.get(key)

      if (!field) {
        continue
      }

      const value =
        field.counts.size === 1 ? (field.counts.keys().next().value ?? '') : ''
      const mixed = field.counts.size > 1

      if (previous[key]?.value === value && previous[key]?.mixed === mixed) {
        continue
      }

      if (next === previous) {
        next = { ...previous }
      }

      next[key] = { value, mixed }
    }

    if (next !== previous) {
      this.core.setUIProperty(ViewKeys.inspectorFields, next)
    }
  }

  observeField(
    name: string,
    dependencies: ReadonlySet<keyof Member>,
    read: (member: Member) => string,
    receive: (value: InspectorValue) => void
  ) {
    const key = name
    const field: Field = {
      dependencies,
      read,
      values: new Map(),
      counts: new Map()
    }

    for (const [id, member] of this.selected) {
      this.updateValue(field, id, member)
    }

    if (this.fields.has(key)) {
      throw new Error(`Inspector field already observed: ${key}`)
    }

    this.fields.set(key, field)
    this.publishFields([key])
    let previous: InspectorValue | undefined
    const release = this.core.onUIPropertyChange<
      Record<string, InspectorValue>
    >(ViewKeys.inspectorFields, (values) => {
      const value = values[key]

      if (value && value !== previous) {
        previous = value
        receive(value)
      }
    })

    return () => {
      release()
      this.fields.delete(key)
      const values = {
        ...this.core.getUIProperty<Record<string, InspectorValue>>(
          ViewKeys.inspectorFields
        )
      }

      Reflect.deleteProperty(values, key)
      this.core.setUIProperty(ViewKeys.inspectorFields, values)
    }
  }

  private changed = (
    ids: readonly string[],
    membership: boolean,
    changes: ReadonlyMap<string, ReadonlySet<keyof Member>>
  ) => {
    let layout = false,
      fill = false
    const dirty = new Set<string>()
    const treeIds: string[] = []
    const first = this.selected.keys().next().value

    for (const id of ids) {
      const changed = changes.get(id)

      if (membership || changed?.has('role') || changed?.has('geometry')) {
        treeIds.push(id)
      }

      if (!this.selected.has(id)) {
        continue
      }

      const member = this.model.rows.get(id)?.member

      if (member) {
        this.selected.set(id, member)
      } else {
        this.selected.delete(id)
        this.locked.delete(id)
        layout = true
      }

      for (const [key, field] of this.fields) {
        if (
          !member ||
          !changed ||
          [...field.dependencies].some((key) => changed.has(key))
        ) {
          this.updateValue(field, id, member)
          dirty.add(key)
        }
      }

      if (id === first) {
        layout ||=
          !member ||
          (!!changed &&
            (changed.has('role') ||
              changed.has('geometry') ||
              changed.has('scale')))
        fill ||= !member || !!changed?.has('fill')
      }
    }

    this.publishFields(dirty)

    if (membership) {
      this.core.setUIProperty(ViewKeys.memberCount, this.model.rows.size)
    }

    if (treeIds.length) {
      this.publishTree(treeIds, false)
    }

    if (fill) {
      this.publishFill()
    }

    if (layout) {
      this.publishLayout()
    }
  }

  private publishTree(ids: readonly string[], structure: boolean) {
    const changed: { id: string; row: TreeViewRow | null }[] = []

    for (const id of ids) {
      const source = this.model.hierarchy.rows.get(id)

      if (!source) {
        if (this.rows.delete(id)) {
          changed.push({ id, row: null })
        }

        continue
      }

      const member = this.model.rows.get(id)?.member
      const title = member
        ? `${member.role} - ${member.geometry.kind}`
        : source.name
      const previous = this.rows.get(id)

      if (
        previous &&
        Object.keys(source).every(
          (key) =>
            source[key as keyof HierarchyRow] ===
            previous[key as keyof HierarchyRow]
        ) &&
        previous.title === title
      ) {
        continue
      }

      const row = { ...source, title }

      this.rows.set(id, row)
      changed.push({ id, row })
    }

    if (changed.length || structure) {
      this.core.setUIProperty(ViewKeys.tree, {
        changed,
        structure,
        rows: this.rows,
        roots: this.model.hierarchy.roots
      })
    }
  }

  private hierarchyChanged = (
    ids: readonly string[],
    structure: boolean,
    flags: readonly string[] = []
  ) => {
    this.publishTree(ids, structure)
    for (const id of flags) {
      if (!this.selected.has(id)) {
        continue
      }

      if (this.model.hierarchy.isLocked(id)) {
        this.locked.add(id)
      } else {
        this.locked.delete(id)
      }
    }

    if (flags.length) {
      this.core.setUIProperty(ViewKeys.inspectorLocked, this.locked.size > 0)
    }
  }

  dispose() {
    this.releases.forEach((release) => release())
    this.model.listeners.delete(this.changed)
    this.model.hierarchy.listeners.delete(this.hierarchyChanged)
    this.fields.clear()
    this.selected.clear()
    this.locked.clear()
    this.rows.clear()
  }
}
