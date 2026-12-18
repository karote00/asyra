import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import {
  mkdir,
  mkdtemp,
  symlink,
  writeFile,
  copyFile,
  rm
} from 'node:fs/promises'
import { createRequire } from 'node:module'
import path from 'node:path'
import process from 'node:process'
const repo = path.resolve(import.meta.dirname, '../../..')
const sdk = path.join(repo, 'sdk/bim')
const require = createRequire(path.join(sdk, 'package.json'))
const scratch = path.join(
  path.dirname(
    execFileSync(
      'git',
      ['rev-parse', '--path-format=absolute', '--git-common-dir'],
      { cwd: repo, encoding: 'utf8' }
    ).trim()
  ),
  'tmp/bim-sdk'
)

const invoke = (cmd, args, cwd) =>
  execFileSync(cmd, args, {
    cwd,
    stdio: 'pipe',
    encoding: 'utf8',
    env: {
      ...process.env,
      TMPDIR: scratch,
      npm_config_cache: path.join(scratch, 'npm')
    }
  })

export async function installConsumer(t) {
  await mkdir(scratch, { recursive: true })
  const root = await mkdtemp(path.join(scratch, 'consumer-'))

  t.after(() => rm(root, { recursive: true, force: true }))
  const archive = JSON.parse(
    invoke(
      'npm',
      ['pack', '--ignore-scripts', '--json', '--pack-destination', root],
      sdk
    )
  )[0]

  assert.ok(
    archive.files.some(({ path }) => path === 'dist/workspace/workspace.js')
  )
  assert.ok(!archive.files.some(({ path }) => path.startsWith('src/')))
  await writeFile(
    path.join(root, 'package.json'),
    JSON.stringify({ private: true, type: 'module' })
  )
  invoke(
    'npm',
    [
      'install',
      '--offline',
      '--ignore-scripts',
      '--no-audit',
      '--no-fund',
      '--no-package-lock',
      './' + archive.filename
    ],
    root
  )
  // Supply the fixture's host peers explicitly, even in a linked checkout.
  const modules = path.join(root, 'node_modules')

  await mkdir(path.join(modules, '@types'), { recursive: true })
  for (const name of [
    'react',
    'react-dom',
    '@types/react',
    '@types/react-dom'
  ]) {
    await symlink(
      path.dirname(require.resolve(name + '/package.json')),
      path.join(modules, name),
      'junction'
    )
  }

  await copyFile(
    path.join(import.meta.dirname, 'host.tsx'),
    path.join(root, 'host.tsx')
  )
  await writeFile(
    path.join(root, 'index.html'),
    '<div id="left" style="height:640px"><span hidden>Keep me</span></div><div id="right"></div><script type="module" src="./host.tsx"></script>'
  )
  await t.test('portable public declarations and SSR-safe entry points', () => {
    invoke(
      process.execPath,
      [
        require.resolve('typescript/bin/tsc'),
        '--strict',
        '--noEmit',
        '--jsx',
        'react-jsx',
        '--target',
        'es2022',
        '--module',
        'esnext',
        '--moduleResolution',
        'bundler',
        '--types',
        'react,react-dom',
        'host.tsx'
      ],
      root
    )
    invoke(
      process.execPath,
      [
        '--input-type=module',
        '-e',
        `import { createElement } from 'react'
      import {renderToString} from 'react-dom/server'
      import {BimWorkspace} from '@asyra/bim/react'
      if(renderToString(createElement(BimWorkspace))!=='') throw Error('Do not start a workspace during SSR')`
      ],
      root
    )
  })

  return root
}
