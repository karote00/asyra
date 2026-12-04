import { TOOL_IDS, type Tool } from '../controllers/board'

const flags = [
  'hideUI',
  'toolbar',
  'inspector',
  'documentActions',
  'embedded'
] as const
export const INSPECTOR_SECTIONS = [
  'position',
  'fill',
  'stroke',
  'text'
] as const

export type InspectorSection = (typeof INSPECTOR_SECTIONS)[number]
export type WorkspaceViewOptions = Partial<
  Record<(typeof flags)[number], boolean>
> & {
  tools?: readonly Tool[]
  inspectorSections?: readonly InspectorSection[]
}

export function validatePresentation(options: WorkspaceViewOptions = {}) {
  for (const [key, value] of Object.entries(options)) {
    if (key === 'tools' || key === 'inspectorSections') {
      const allowed: readonly string[] =
        key === 'tools' ? TOOL_IDS : INSPECTOR_SECTIONS

      if (
        value !== undefined &&
        (!Array.isArray(value) ||
          !value.length ||
          new Set(value).size !== value.length ||
          Array.from(value).some((item) => !allowed.includes(item)))
      ) {
        throw new Error(
          key +
            ' must be a nonempty list of unique identifiers from ' +
            allowed.join(', ')
        )
      }

      continue
    }

    if (!flags.includes(key as (typeof flags)[number])) {
      throw new Error('Unknown presentation option: ' + key)
    }

    if (value !== undefined && typeof value !== 'boolean') {
      throw new Error(key + ' must be a boolean')
    }
  }
}
