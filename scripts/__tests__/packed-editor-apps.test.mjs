import { chromium } from '@playwright/test'
import { preview } from 'vite'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { mkdtempSync, readFileSync, rmSync, writeFileSync } from 'node:fs'
import { URL } from 'node:url'
import path from 'node:path'
import test from 'node:test'
import { validateFrameworkReleasePackageArtifacts } from '../release-package-artifacts.js'

const read = (file) => JSON.parse(readFileSync(file, 'utf8'))

async function checkCanvas(app, product, launchURL) {
  const server = await preview({
    root: app,
    configFile: false,
    build: { outDir: 'dist/frontend' },
    preview: { host: '127.0.0.1', port: 0, open: false }
  })

  try {
    const browser = await chromium.launch({ channel: 'chrome' })

    try {
      const page = await browser.newPage()
      const { port } = server.httpServer.address()
      const target = new URL(launchURL)

      target.hostname = '127.0.0.1'
      target.port = String(port)
      await page.goto(target.href)
      const host =
        product === 'asyra-design'
          ? page.getByTestId('canvas-host')
          : page.getByRole('application', { name: 'Whiteboard canvas' })

      await host.waitFor({ state: 'visible' })
      // Whiteboard positions the interactive surface above the engine canvas.
      // Verify the renderer covers the input center regardless of DOM nesting.
      await page.waitForFunction(
        (surface) => {
          const box = surface.getBoundingClientRect()
          const x = box.left + box.width / 2
          const y = box.top + box.height / 2

          return [...surface.ownerDocument.querySelectorAll('canvas')].some(
            (canvas) => {
              const rect = canvas.getBoundingClientRect()

              return (
                canvas.width > 0 &&
                canvas.height > 0 &&
                canvas.checkVisibility({
                  checkOpacity: true,
                  checkVisibilityCSS: true
                }) &&
                rect.left < x &&
                rect.right > x &&
                rect.top < y &&
                rect.bottom > y
              )
            }
          )
        },
        await host.elementHandle()
      )
      assert.equal(page.frames().length, 1)
    } finally {
      await browser.close()
    }
  } finally {
    await server.close()
  }
}

for (const product of ['asyra-design', 'asyra-whiteboard']) {
  test(
    product + ' installed CLI builds against packed public dependencies',
    async () => {
      const root = process.cwd()
      const cli = path.resolve('create-app', product)
      const manifest = read(path.join(cli, 'package.json'))
      const { packages } = validateFrameworkReleasePackageArtifacts({
        repositoryRoot: root
      })
      const host = mkdtempSync(path.resolve('tmp/editor-install-'))
      const app = path.join(host, 'example')

      const run = (cwd, command, ...args) =>
        execFileSync(command, args, { cwd, stdio: 'inherit' })

      try {
        run(
          root,
          process.execPath,
          'scripts/release-template.js',
          '--prod=' + product,
          '--check'
        )
        run(cli, 'npm', 'pack', '--silent', '--pack-destination', host)
        writeFileSync(
          path.join(host, 'package.json'),
          JSON.stringify({
            private: true,
            dependencies: {
              [manifest.name]:
                'file:./' + manifest.name + '-' + manifest.version + '.tgz'
            }
          })
        )
        writeFileSync(path.join(host, 'yarn.lock'), '')
        writeFileSync(
          path.join(host, '.yarnrc.yml'),
          'nodeLinker: node-modules\nenableTransparentWorkspaces: false\n'
        )
        run(host, 'yarn', 'install', '--no-immutable')
        const bin = path.join(
          host,
          'node_modules/.bin',
          Object.keys(manifest.bin)[0]
        )

        const create = (name) =>
          run(host, bin, name, '--package-manager=yarn', '--no-install')

        assert.throws(() => create('../invalid'))
        create('example')
        assert.throws(() => create('example'))
        assert.deepEqual(
          readFileSync(path.join(app, '.env')),
          readFileSync(path.join(cli, 'template/.env.example'))
        )
        const file = path.join(app, 'package.json')
        const pkg = read(file)

        assert.deepEqual(pkg, read(path.join(cli, 'template/package.json')))
        pkg.resolutions = {}
        for (const artifact of packages) {
          const name = artifact.packageName
          const target = 'file:' + path.relative(app, artifact.tarballPath)

          pkg.resolutions[name] = target
          for (const deps of [pkg.dependencies, pkg.devDependencies]) {
            if (deps[name]) {
              assert.equal(deps[name], artifact.version)
              deps[name] = target
            }
          }
        }

        writeFileSync(file, JSON.stringify(pkg))
        run(app, 'yarn', 'install', '--no-immutable')
        run(app, 'yarn', 'typecheck')
        run(app, 'yarn', 'react:build')
        await checkCanvas(app, product, manifest.editor.url)
      } finally {
        rmSync(host, { recursive: true, force: true })
      }
    }
  )
}
