import { runUnits } from './source-verification.mjs'
const integration = new Set([
  'src/geometry/__tests__/prepare.test.ts',
  'src/persistence/__tests__/geometry-table.test.ts',
  'src/init/__tests__/schema.test.ts'
])

runUnits(
  'catalog',
  78,
  (file) => file.startsWith('src/domain/__tests__/') || integration.has(file)
)
