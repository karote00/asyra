import { mkdirSync, mkdtempSync, rmSync, writeFileSync } from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { execFileSync } from 'node:child_process'
import { createRequire } from 'node:module'
import test from 'node:test'

const require = createRequire(import.meta.url)

test(
  'context-rag retains its read-only Git service with the security resolution',
  { timeout: Infinity },
  async (t) => {
    const original = process.cwd()
    const parent = path.join(original, 'tmp')

    mkdirSync(parent, { recursive: true })
    const directory = mkdtempSync(path.join(parent, 'consumer-git-'))

    t.after(() => {
      process.chdir(original)
      rmSync(directory, { recursive: true, force: true })
    })
    process.chdir(directory)
    writeFileSync('package.json', '{"private":true}\n')
    const env = {
      PATH: process.env.PATH,
      LANG: 'C',
      GIT_CONFIG_GLOBAL: '/dev/null',
      GIT_CONFIG_NOSYSTEM: '1',
      GIT_CONFIG_COUNT: '1',
      GIT_CONFIG_KEY_0: 'core.hooksPath',
      GIT_CONFIG_VALUE_0: '/dev/null',
      GIT_CEILING_DIRECTORIES: parent
    }

    for (const args of [
      ['init', '-q'],
      ['config', 'user.name', 'Fixture'],
      ['config', 'user.email', 'fixture@example.test'],
      ['add', '.'],
      ['commit', '-qm', 'Consumer test']
    ]) {
      execFileSync('git', args, { env })
    }

    const ragRequire = createRequire(
      require.resolve('context-rag/package.json')
    )
    const { GitService } = ragRequire('./src/services/git.js')
    const service = new GitService({})

    service.git.env({ PATH: env.PATH, LANG: env.LANG, HOME: directory })
    const branch = execFileSync('git', ['rev-parse', '--abbrev-ref', 'HEAD'], {
      encoding: 'utf8',
      env
    }).trim()

    assert.equal(await service.getCurrentBranch(), branch)
    assert.equal(await service.git.diff(['HEAD...HEAD', '--name-only']), '')
    const history = await service.git.log({ file: 'package.json', maxCount: 1 })

    assert.equal(history.all.length, 1)
    assert.match(history.latest.hash, /^[a-f0-9]{40}$/)
  }
)

test('Tailwind source maps preserve mappings with the security resolution', () => {
  const tailwindRequire = createRequire(require.resolve('@tailwindcss/node'))
  const { SourceMapGenerator, SourceMapConsumer } =
    tailwindRequire('source-map-js')
  const generator = new SourceMapGenerator({ file: 'output.css' })

  generator.addMapping({
    generated: { line: 1, column: 0 },
    original: { line: 3, column: 2 },
    source: 'input.css'
  })
  generator.setSourceContent('input.css', '.panel { color: red; }')
  const consumer = new SourceMapConsumer(generator.toJSON())

  assert.deepEqual(consumer.originalPositionFor({ line: 1, column: 0 }), {
    source: 'input.css',
    line: 3,
    column: 2,
    name: null
  })
  assert.equal(consumer.sourceContentFor('input.css'), '.panel { color: red; }')
})

test('concurrently preserves additional arguments through its shell-quote consumer', async () => {
  const { default: concurrently } = await import('concurrently')
  const concurrentlyRequire = createRequire(require.resolve('concurrently'))
  const { quote } = concurrentlyRequire('shell-quote')
  const values = ['a b', "single'quote", '$literal', 'line\nbreak']
  const script = 'process.stdout.write(JSON.stringify(process.argv.slice(1)))'
  const { result, commands } = concurrently(
    [{ command: `${quote([process.execPath, '-e', script])} {@}` }],
    { additionalArguments: values, raw: false }
  )
  let output = ''

  commands[0].stdout.subscribe((chunk) => {
    output += chunk.toString()
  })
  const events = await result

  assert.equal(events[0].exitCode, 0)
  assert.deepEqual(JSON.parse(output), values)
})
