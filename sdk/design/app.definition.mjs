import { defineApp } from '../../scripts/sdk-generate.mjs'
import path from 'node:path'
import { createRequire } from 'node:module'
import { prepare } from './build-inputs/sdk-types.mjs'

const root = path.dirname(
  path.dirname(
    createRequire(import.meta.url).resolve('@asyra/asyra-design/workspace')
  )
)

export const workspace = defineApp({
  api: {
    custom: [
      'createNode',
      'updateSelectedNodes',
      'getUI',
      'uiKeys',
      'setPresentation',
      'reset',
      'observeKeys',
      'features',
      'isFeatureEnabled',
      'setDisabledFeatures',
      'runAction',
      'toolGroups',
      'common'
    ],
    commands: [
      'setTool',
      'drawRectangle',
      'drawOval',
      'select',
      'deleteSelectedElement',
      'zoomFit',
      'group',
      'ungroup',
      'updateElement',
      'undo',
      'redo',
      'save'
    ],
    queries: ['getTool', 'getSelection'],
    subscriptions: ['observe'],
    selection: { method: 'observe', key: 'elementSelection' }
  },
  root,
  packageName: '@asyra/design',
  entry: 'workspace.ts',
  ambientTypes: ['src/types.d.ts'],
  runtime: 'DesignWorkspaceRuntime',
  types: {
    files: ['workspace/common.ts', 'workspace/component-registry.ts'],
    filename: 'common.d.ts',
    packages: ['@asyra/preset'],

    prepare
  },

  validate(entryChunk) {
    for (const [id, module] of Object.entries(entryChunk.modules)) {
      if (
        module.renderedLength &&
        (id.includes('/ai-agent-runtime/') ||
          id.startsWith(path.join(root, 'src/ai/conversation')) ||
          id.includes('/app/ai-conversation-panel.'))
      ) {
        throw new Error(
          'Conversation module in the embedded Design workspace: ' + id
        )
      }
    }
  }
})
