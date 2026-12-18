import { defineApp } from '../../scripts/sdk-generate.mjs'
import { createRequire } from 'node:module'
import path from 'node:path'
import { prepare } from './build-inputs/sdk-types.mjs'

const entry = createRequire(import.meta.url).resolve(
  '@asyra/asyra-bim/workspace'
)
export const workspace = defineApp({
  root: path.dirname(path.dirname(entry)),
  packageName: '@asyra/bim',
  entry: 'workspace.ts',
  runtime: 'ModelWorkspaceRuntime',
  api: {
    custom: ['setPresentation', 'setTheme'],
    commands: [
      'setTool',
      'select',
      'createComponent',
      'addMembers',
      'updateMember',
      'updateMembers',
      'editSelection',
      'updateMetadata',
      'remove',
      'group',
      'ungroup',
      'duplicate',
      'undo',
      'redo',
      'fit',
      'view',
      'save',
      'retrySaving',
      'reopen',
      'load',
      'loadDemo'
    ],
    queries: [
      'getTool',
      'getSelection',
      'getIds',
      'getElement',
      'getMember',
      'componentFields',
      'read'
    ],
    subscriptions: ['observe'],
    selection: { method: 'observe', key: 'selection' }
  },
  types: {
    files: ['workspace/types.ts'],
    filename: 'runtime.d.ts',
    prepare
  },

  validate(chunk) {
    if (!Object.hasOwn(chunk.modules, entry)) {
      throw new Error('Missing model workspace entry')
    }
  }
})
