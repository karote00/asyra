import { mountStudio } from '../ui/studio.js'
import { presentation } from './presentation.js'
import { serializeDocument } from '../persistence/document.js'
import { componentDefinition, componentDefaults } from '../domain/components.js'
import { CameraViews } from '../domain/tools.js'
import { observations } from './observations.js'
import type { WorkspaceSettings, EmbeddedModel } from './types.js'

/** Public embedding boundary. The App owns the commands, documents and UI. */
export async function mount(
  root: HTMLElement,
  settings: WorkspaceSettings
): Promise<EmbeddedModel> {
  const ui = presentation(root, settings.theme)
  const key = settings.storageKey
  const storage =
    key === undefined
      ? null
      : {
          getItem: () => window.localStorage.getItem(key),

          setItem: (_key: string, value: string) =>
            window.localStorage.setItem(key, value)
        }
  const studio = await mountStudio(root, settings.document, {
    storage,
    toggleTheme: ui.toggleTheme,
    replace: settings.replace
  })
  const { actions, apis } = studio.runtime
  const projection = observations(apis)

  const setPresentation = (options: WorkspaceSettings['presentation']) => {
    ui.apply(options, studio.setPane)
  }

  setPresentation(settings.presentation)
  if (!storage) {
    ui.hideStorage()
  }

  if (settings.status) {
    studio.runtime.status(settings.status)
  }

  return {
    ...projection,

    getTool: () => projection.read('tool'),

    setTool: actions.setTool,

    getSelection: () => projection.read('selection'),

    select: (ids) => actions.selectMany(ids),

    getIds: apis.getModelIds,

    getElement: apis.getModelElement,
    getMember: apis.getModelMember,

    componentFields: (kind) => componentDefinition(kind).fields,

    createComponent(kind, values = {}) {
      const defaults = componentDefaults(kind)

      for (const name of Object.keys(values)) {
        if (!Object.hasOwn(defaults, name)) {
          throw new RangeError('Unknown component field: ' + name)
        }
      }

      return actions.createComponent({
        kind,
        values: { ...defaults, ...values }
      })
    },

    addMembers: (members, parentId) => actions.add(members, false, parentId),

    updateMember: (id, fields) => actions.edit(id, fields),

    updateMembers: (changes) => actions.editMany(changes),

    editSelection: (field, text) =>
      actions.editField(projection.read('selection'), field, text),

    updateMetadata: actions.metadata,

    remove: (ids) => actions.remove(ids),

    group: actions.group,
    ungroup: actions.ungroup,
    duplicate: actions.duplicate,
    undo: actions.undo,
    redo: actions.redo,
    fit: actions.fit,

    view(direction) {
      if (!Object.hasOwn(CameraViews, direction)) {
        throw new RangeError('Unknown camera view')
      }

      actions.view(direction)
    },

    async save() {
      return serializeDocument(await apis.save())
    },

    retrySaving: actions.save,
    reopen: actions.reopen,
    load: actions.load,
    loadDemo: studio.loadDemo,
    setPresentation,
    setTheme: ui.setTheme,
    destroy: studio.dispose
  }
}
