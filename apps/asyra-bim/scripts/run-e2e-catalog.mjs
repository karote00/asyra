import { verifyBrowser } from './verify-browser.mjs'
verifyBrowser(
  'catalog',
  [
    'component-creation',
    'drag-creation',
    'creation-lifecycle',
    'creation-visible-resize',
    'creation-volume',
    'resize-reversal',
    'resize-inspector',
    'semantic-creation',
    'default-creation'
  ].map((name) => 'e2e/' + name + '.spec.ts')
)
