import type { MemberField } from '../common-apis/property-edits.js'
import type { Member, Geometry } from '../domain/member.js'
import type { ComponentKind, ComponentField } from '../domain/components.js'
import type { ModelTool, CameraView } from '../domain/tools.js'
import type { MemberCoordinates } from '../domain/member-properties.js'
import type { ElementView } from '../derived-state/ui.js'

export type {
  MemberField,
  Member,
  Geometry,
  ComponentKind,
  ComponentField,
  CameraView,
  ModelTool,
  ElementView
}
export type MemberEdit = Partial<Member & MemberCoordinates>
export type Demo = 'taipei' | 'bridge' | 'multi-101'
export type Theme = 'light' | 'dark'
export interface Presentation {
  hideUI?: boolean
  toolbar?: boolean
  panels?: boolean
  header?: boolean
  viewCube?: boolean
}
export interface Observations {
  tool: ModelTool
  selection: readonly string[]
  treeIds: readonly string[]
  hovered: string | null
  x: number | 'mixed' | null
  y: number | 'mixed' | null
  z: number | 'mixed' | null
  revision: number
  dirty: boolean
  saved: boolean
  saveError: string
  status: string
}
export interface WorkspaceSettings {
  storageKey?: string
  document?: string
  theme?: Theme
  status?: string
  presentation: Presentation
  replace(value: string, status: string): Promise<void>
}
export interface EmbeddedModel {
  getTool(): ModelTool
  setTool(tool: ModelTool): Promise<void>
  getSelection(): readonly string[]
  select(ids: readonly string[]): void
  getIds(): readonly string[]
  getElement(id: string): Readonly<ElementView> | undefined
  getMember(id: string): Member | undefined
  componentFields(kind: ComponentKind): readonly ComponentField[]
  createComponent(
    kind: ComponentKind,
    values?: Readonly<Record<string, string | number>>
  ): Promise<string>
  addMembers(members: readonly Member[], parentId?: string): readonly string[]
  updateMember(id: string, fields: MemberEdit): void
  updateMembers(changes: readonly { id: string; values: MemberEdit }[]): void
  editSelection(field: MemberField, text: string): void
  updateMetadata(
    id: string,
    values: { name?: string; lock?: boolean; visible?: boolean }
  ): void
  remove(ids: readonly string[]): void
  group(): string
  ungroup(): readonly string[]
  duplicate(): readonly string[]
  undo(): Promise<void>
  redo(): Promise<void>
  fit(ids?: readonly string[]): void
  view(direction: CameraView): void
  save(): Promise<string>
  retrySaving(): Promise<void>
  reopen(): Promise<void>
  load(document: string): Promise<void>
  loadDemo(id: Demo): Promise<void>
  read<K extends keyof Observations>(key: K): Observations[K]
  observe<K extends keyof Observations>(
    key: K,
    receive: (value: Observations[K]) => void
  ): () => void
  setPresentation(options: Presentation): void
  setTheme(theme: Theme): void
  destroy(): Promise<void>
}
