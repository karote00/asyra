import { posix as path } from 'node:path'
export const consumers = [
  'fixtures/adoption-priority-consumer',
  'fixtures/app-update-text-consumer',
  'fixtures/app-update-text-cross-version',
  'fixtures/app-update-text-subsequent'
]

export const lintIgnores = [
  // Generated outputs are a lint policy. Git visibility cannot hide authored code.
  '**/dist/**',
  '**/coverage/**',
  '**/tmp/**',
  '**/.turbo/**',
  '**/.next/**',
  '**/.artifacts/**',
  '**/.app-data/**',
  '**/test-results/**',
  '**/playwright-report/**',
  '**/target/**',
  'apps/*/distribution/**',
  'apps/*/visual-review-records/**',
  'experiments/*/distribution/**',
  'experiments/*/visual-review-records/**',
  'apps/asyra-framework-site/out/**',
  '.ci-workspace-results/**',
  '.worktrees/**',
  '.context-rag/**',
  '.yarn/**',
  '.pnp.*',
  'create-app/*/template/**',
  '.claude/**/*',
  'docs/**/*',
  'tools/flow-inspector/workspace/generated/**/*',
  'tools/flow-inspector/workspace/workspace-bundle.data.js',
  '**/*.md',
  '**/*.mdx',
  '**/next-env.d.ts'
]

export const lintSource = (file) =>
  (/\.(?:[cm]?[jt]s|tsx)$/.test(file) ||
    path.matchesGlob(file, 'tools/flow-inspector/src/**/*.jsx')) &&
  !lintIgnores.some((pattern) => path.matchesGlob(file, pattern))
