import { runUnits } from './source-verification.mjs'
runUnits('geometry', 14, (file) => file.startsWith('src/geometry/__tests__/'), [
  'packages/preset/src/spatial/spatial-contract.ts',
  'packages/preset/src/spatial/surface-contract.ts'
])
