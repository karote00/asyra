import assert from 'node:assert/strict'
import { spawnSync } from 'node:child_process'
import {
  existsSync,
  mkdirSync,
  mkdtempSync,
  readFileSync,
  rmSync,
  writeFileSync
} from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
)

test('create-app installs once and hands the selected package manager a runnable start command', () => {
  const cli = readFileSync(
    path.join(repositoryRoot, 'create-app/asyra-design/bin/index.js'),
    'utf8'
  )

  assert.doesNotMatch(cli, /console\.log\('\x20{2}yarn dev'\)/)
  assert.match(cli, /yarn:\s*'yarn start'/)
  assert.match(cli, /npm:\s*'npm run start'/)
  assert.match(cli, /pnpm:\s*'pnpm start'/)
  assert.match(cli, /yarn:\s*'yarn install'/)
  assert.match(cli, /npm:\s*'npm install'/)
  assert.match(cli, /pnpm:\s*'pnpm install'/)
  assert.match(
    cli,
    /packageManager === 'yarn'[\s\S]*\.yarnrc\.yml[\s\S]*nodeLinker: node-modules/
  )
  const manifest = JSON.parse(
    readFileSync(
      path.join(repositoryRoot, 'create-app/asyra-design/package.json'),
      'utf8'
    )
  )

  assert.equal(manifest.editor.url, 'http://localhost:3000/?fileId=my-design')
  assert.match(cli, /product\.url/)

  const readme = readFileSync(
    path.join(repositoryRoot, 'create-app/asyra-design/README.md'),
    'utf8'
  )

  assert.match(readme, /Node\.js 24\.x/)
  assert.doesNotMatch(readme, /yarn install/)
  assert.doesNotMatch(readme, /npm install/)
  assert.doesNotMatch(readme, /pnpm install/)
  assert.match(readme, /yarn start/)
  assert.match(readme, /npm run start/)
  assert.match(readme, /pnpm start/)
  assert.match(readme, /http:\/\/localhost:3000\/\?fileId=my-design/)
  assert.doesNotMatch(readme, /react:start/)
})

test('create-app supports deterministic package-manager selection and rejects unsafe targets', () => {
  const cliPath = path.join(
    repositoryRoot,
    'create-app/asyra-design/bin/index.js'
  )
  const cli = readFileSync(cliPath, 'utf8')

  assert.match(cli, /--package-manager/)
  assert.match(cli, /yarn.*npm.*pnpm/s)
  assert.match(cli, /yarn:\s*\['install', '--no-immutable'\]/)
  assert.match(cli, /pnpm:\s*\['install', '--no-frozen-lockfile'\]/)

  mkdirSync(path.join(repositoryRoot, 'tmp'), { recursive: true })
  const testRoot = mkdtempSync(
    path.join(repositoryRoot, 'tmp', 'create-app-target-test-')
  )
  const invocationRoot = path.join(testRoot, 'invocation')

  mkdirSync(invocationRoot)

  try {
    const createPrefixedTarget = spawnSync(
      process.execPath,
      [cliPath, 'create-valid-app', '--package-manager=unsupported'],
      {
        cwd: invocationRoot,
        encoding: 'utf8'
      }
    )

    assert.notEqual(createPrefixedTarget.status, 0)
    assert.match(
      `${createPrefixedTarget.stderr}${createPrefixedTarget.stdout}`,
      /unsupported package manager/i,
      'a legitimate create-* project name must remain the target argument'
    )

    const result = spawnSync(
      process.execPath,
      [cliPath, '../escaped', '--package-manager=yarn'],
      {
        cwd: invocationRoot,
        encoding: 'utf8'
      }
    )

    assert.notEqual(result.status, 0)
    assert.match(`${result.stderr}${result.stdout}`, /project name.*directory/i)
    assert.equal(existsSync(path.join(testRoot, 'escaped')), false)
  } finally {
    rmSync(testRoot, { recursive: true, force: true })
  }
})

test('Design installs with the package manager selected for the generated project', () => {
  const temporary = path.join(repositoryRoot, 'tmp')

  mkdirSync(temporary, { recursive: true })
  const directory = mkdtempSync(path.join(temporary, 'design-managers-'))

  try {
    for (const [name, version] of Object.entries({
      npm: '11.0.0',
      pnpm: '9.15.0',
      yarn: '4.3.1'
    })) {
      const manager = path.join(directory, name)

      writeFileSync(
        manager,
        `#!/usr/bin/env node
import fs from 'node:fs'
if (process.argv[2] === '--version') console.log('${version}')
else if (JSON.parse(fs.readFileSync('package.json')).packageManager !== '${name}@${version}') process.exit(1)
`,
        { mode: 0o755 }
      )
      const result = spawnSync(
        process.execPath,
        [
          path.join(repositoryRoot, 'create-app/asyra-design/bin/index.js'),
          'project-' + name,
          '--package-manager=' + name
        ],
        {
          cwd: directory,
          env: {
            ...process.env,
            PATH: directory + path.delimiter + process.env.PATH
          },
          encoding: 'utf8'
        }
      )

      assert.equal(result.status, 0, result.stderr)
      assert.equal(
        JSON.parse(
          readFileSync(path.join(directory, 'project-' + name, 'package.json'))
        ).packageManager,
        name + '@' + version
      )
    }
  } finally {
    rmSync(directory, { recursive: true, force: true })
  }
})
