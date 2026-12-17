import { execFileSync } from 'node:child_process'
import { mkdir, writeFile } from 'node:fs/promises'
import path from 'node:path'
import { fileURLToPath, URL } from 'node:url'
import { build } from 'vite'

const app = fileURLToPath(new URL('../', import.meta.url))
const common = execFileSync('git', ['rev-parse', '--git-common-dir'], {
  cwd: app,
  encoding: 'utf8'
}).trim()
const output = path.join(
  path.dirname(path.resolve(app, common)),
  'tmp/bim-drag-session/production-app'
)

// The two DEV guards expose the existing E2E runtime references only.
// Vite build still compiles production dependencies and minifies the App.
await build({
  root: app,
  mode: 'production',
  define: { 'import.meta.env.DEV': 'true' },
  build: {
    outDir: output,
    emptyOutDir: true,
    sourcemap: true,
    // The Playwright fixture must subscribe to the same diagnostic channel
    // as the App. A standalone bundle would create a second channel.
    rolldownOptions: {
      input: {
        index: path.join(app, 'index.html'),
        counters: path.join(app, 'e2e/fixtures/render-counters.ts')
      },
      output: {
        entryFileNames: (chunk) =>
          chunk.name === 'counters'
            ? 'e2e/fixtures/render-counters.js'
            : 'assets/[name]-[hash].js'
      }
    }
  }
})
await mkdir(output, { recursive: true })
await writeFile(
  path.join(output, 'performance-build.json'),
  JSON.stringify({
    mode: 'production',
    testAccess: 'existing-runtime-references',
    source: execFileSync('git', ['rev-parse', 'HEAD'], {
      cwd: app,
      encoding: 'utf8'
    }).trim(),
    includesWorkingTree: true
  })
)
