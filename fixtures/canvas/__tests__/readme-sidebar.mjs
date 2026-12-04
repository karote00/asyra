import test from 'node:test'
import { verifyPositionSidebar } from './position-sidebar.mjs'
import { withConsumer } from './packed-consumer.mjs'

import { prepareReactExample } from './readme-example.mjs'

test('packed Design README sidebar moves one Position row and preserves the editor and Undo', async (t) => {
  await withConsumer(
    [
      'sdk/sdk-components',
      'sdk/design',
      'node_modules/react',
      'node_modules/react-dom',
      'node_modules/scheduler',
      'node_modules/@types/react',
      'node_modules/csstype'
    ],
    'first-board.js',
    async (page, cwd) => {
      t.diagnostic('React consumer: ' + cwd)
      await verifyPositionSidebar(page)
    },
    {
      firstInstall: true,
      prepare: prepareReactExample('Show Position in a React sidebar')
    }
  )
})
