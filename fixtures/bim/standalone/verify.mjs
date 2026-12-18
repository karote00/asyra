// Explicit local check. Unlike the offline consumer check, npm installs the host packages.
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdir, mkdtemp, realpath, rm } from 'node:fs/promises'
import path from 'node:path'
import { createRequire } from 'node:module'
import { pathToFileURL } from 'node:url'
import process from 'node:process'
import { chromium } from '@playwright/test'
import { install } from './projects.mjs'

const archive = path.resolve(process.argv[2])
const git = execFileSync(
  'git',
  ['rev-parse', '--path-format=absolute', '--git-common-dir'],
  { cwd: import.meta.dirname, encoding: 'utf8' }
)
const scratch = path.join(path.dirname(git.trim()), 'tmp/bim-sdk')

async function verify(browser, root, kind) {
  const dir = await install(root, archive, kind)
  const local = createRequire(path.join(dir, 'package.json'))

  for (const dependency of [
    '@asyra/bim',
    'vite',
    ...(kind === 'react' ? ['react', 'react-dom', 'typescript'] : [])
  ]) {
    const resolved = await realpath(local.resolve(dependency))

    assert.ok(resolved.startsWith(dir + path.sep), resolved)
  }

  execFileSync('npm', ['run', 'build'], {
    cwd: dir,
    stdio: 'inherit',
    env: {
      ...process.env,
      TMPDIR: root,
      npm_config_cache: path.join(root, 'npm-cache')
    }
  })
  const { preview } = await import(pathToFileURL(local.resolve('vite')).href)
  const server = await preview({
    root: dir,
    configFile: false,
    preview: { port: 0, host: '127.0.0.1' }
  })

  try {
    const page = await browser.newPage({
      viewport: { width: 1440, height: 900 }
    })
    const errors = []

    page.on('pageerror', (error) => errors.push(error.message))
    page.setDefaultTimeout(0)
    await page.goto(server.resolvedUrls.local[0])

    const button = (name) => page.getByRole('button', { name, exact: true })

    if (kind === 'js') {
      await page.getByRole('treeitem', { name: /Tower tiers/ }).waitFor()
      await button('Danjiang Bridge').click()
      await page
        .getByRole('treeitem', { name: /Danjiang Bridge/ })
        .first()
        .waitFor()
    } else {
      await button('Lagoon').click()
      assert.equal(await button('Lagoon').getAttribute('aria-pressed'), 'true')
      await button('Corner column').click()
      const input = page.getByRole('spinbutton', { name: 'X position' })
      const x = await input.inputValue()

      await input.fill('4.1')
      await input.press('Enter')
      await button('Undo').click()
      assert.equal(await input.inputValue(), x)
      await button('Redo').click()
      assert.equal(await input.inputValue(), '4.1')
      await button('Dark theme').click()
      await button('Built-in editor').click()
      await button('Fit model').waitFor()
      await button('Built-in editor').click()
      assert.equal(await input.inputValue(), '4.1')
      await page.setViewportSize({ width: 390, height: 844 })
      await button('Frame model').click()
      await button('Redwood').click()
      assert.equal(await button('Redwood').getAttribute('aria-pressed'), 'true')
      assert.equal(await page.getByRole('status').count(), 0)
    }

    assert.deepEqual(errors, [])
    await page.close()
  } finally {
    await server.close()
  }
}

await mkdir(scratch, { recursive: true })
const root = await mkdtemp(path.join(scratch, 'install-'))

try {
  const browser = await chromium.launch({ channel: 'chrome' })
  const guard = globalThis.setTimeout(() => {
    void browser.close()
  }, 300000)

  try {
    for (const kind of ['js', 'react']) {
      await verify(browser, root, kind)
    }
  } finally {
    globalThis.clearTimeout(guard)
    await browser.close()
  }
} finally {
  await rm(root, { recursive: true, force: true })
}
