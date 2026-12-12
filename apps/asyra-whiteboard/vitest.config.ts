import { defineConfig } from 'vitest/config'
import { fileURLToPath } from 'node:url'

const packageSource = (name: string, entry = 'index') =>
  fileURLToPath(
    new URL(`../../packages/${name}/src/${entry}.ts`, import.meta.url)
  )

export default defineConfig({
  resolve: {
    alias: {
      '@asyra/utils/geometry-bounds': packageSource(
        'utils',
        'render/geometry-bounds'
      ),
      '@asyra/core/contracts': packageSource('core', 'contracts/index'),
      '@asyra/core': packageSource('core'),
      '@asyra/factory': packageSource('factory'),
      '@asyra/feature-system': packageSource('feature-system'),
      '@asyra/input-system': packageSource('input-system'),
      '@asyra/persistence': packageSource('persistence'),
      '@asyra/preset': packageSource('preset'),
      '@asyra/props-manager': packageSource('props-manager'),
      '@asyra/reactive-events': packageSource('reactive-events'),
      '@asyra/render': packageSource('render'),
      '@asyra/render-engine': packageSource('render-engine'),
      '@asyra/render-engine-pixi': packageSource('render-engine-pixi'),
      '@asyra/scene-tree': packageSource('scene-tree'),
      '@asyra/selection': packageSource('selection'),
      '@asyra/system-context': packageSource('system-context'),
      '@asyra/ui-context': packageSource('ui-context'),
      '@asyra/utils': packageSource('utils')
    }
  },
  test: {
    testTimeout: 0,
    hookTimeout: 0,
    environment: 'jsdom',
    globals: true,
    include: ['src/**/*.test.ts', 'src/**/*.test.tsx'],
    setupFiles: ['./src/test-support/setup-canvas.ts']
  }
})
