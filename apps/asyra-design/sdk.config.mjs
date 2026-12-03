import path from 'node:path'
import { URL, fileURLToPath } from 'node:url'
import { prepare } from './sdk-types.mjs'

const root = fileURLToPath(new URL('.', import.meta.url))

export const workspace = {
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
}
