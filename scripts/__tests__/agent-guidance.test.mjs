import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import test from 'node:test'
import yaml from 'js-yaml'

const read = (file) => readFileSync(file, 'utf8')

const workflows = 'docs/ai/workflows'
const skills = '.agents/skills'

test('each workspace App has a local route from the shared App index', () => {
  const file = 'docs/ai/apps/README.md'
  const routes = read(file)
  const targets = [...routes.matchAll(/\]\(([^)#]+)(?:#[^)]*)?\)/g)].map(
    ([, link]) => resolve(dirname(file), link)
  )

  for (const name of readdirSync('apps')) {
    if (!existsSync(`apps/${name}/package.json`)) {
      continue
    }

    const roots = [`docs/ai/apps/${name}`, `apps/${name}`]

    assert.ok(
      targets.some((target) =>
        roots.some(
          (root) => target.startsWith(resolve(root) + '/') && existsSync(target)
        )
      ),
      name
    )
    const guide = `apps/${name}/AGENTS.md`

    if (existsSync(guide)) {
      assert.ok(targets.includes(resolve(guide)), guide)
    }
  }
})

test('general workflows discover the target App without a fixed product or index service', () => {
  for (const name of [
    'README',
    'feature',
    'refactor',
    'app-feature',
    'bugfix',
    'docs',
    'docs-reality-check',
    'golden-path-enforcement'
  ]) {
    const source = read(`${workflows}/${name}.md`)

    assert.doesNotMatch(source, /apps\/asyra-design|context-rag/, name)
    assert.match(source, /apps\/README\.md/, name)
  }

  for (const file of [
    'docs/ai/framework/WORKFLOW.md',
    'docs/ai/apps/asyra-design/WORKFLOW.md'
  ]) {
    assert.doesNotMatch(read(file), /context-rag/)
  }
})

test('Design standalone instructions use scripts provided by the generated project', () => {
  const root = 'create-app/asyra-design/template'
  const { scripts } = JSON.parse(read(`${root}/package.json`))

  for (const file of ['AGENTS.md', 'docs/development.md']) {
    const guide = read(`${root}/${file}`)

    assert.equal(guide, read(`apps/asyra-design/${file}`))
    const commands = [
      ...guide
        .split('## Verification')[1]
        .split('## ')[0]
        .matchAll(/^yarn ([\w:-]+)/gm)
    ]

    assert.ok(commands.length > 0)
    for (const [, command] of commands) {
      assert.ok(scripts[command], command)
    }
  }
})

test('Codex discovers the repository skills from the documented checkout paths', () => {
  const index = read('docs/ai/skills/README.md')
  const names = new Set()

  for (const directory of readdirSync(skills)) {
    const file = `${skills}/${directory}/SKILL.md`
    const source = read(file)
    const { name, description } = yaml.load(source.split('---')[1])

    assert.equal(name, directory)
    assert.ok(description.trim())
    assert.ok(!names.has(name))
    names.add(name)
    assert.ok(index.includes(`/${name}/SKILL.md`), file)

    for (const [, target] of source.matchAll(
      /`((?:docs|scripts)\/[\w./-]+\.(?:md|mjs|sh))`/g
    )) {
      assert.ok(existsSync(target), `${file} -> ${target}`)
    }
  }

  for (const [, name] of index.matchAll(
    /\.agents\/skills\/([\w-]+)\/SKILL\.md/g
  )) {
    assert.ok(names.has(name), name)
  }

  assert.ok(names.has('agent-improvement-eval'))
})

test('visual review examples use maintained workspace commands and explicit specs', () => {
  const source = read(`${skills}/app-visual-review-sync/SKILL.md`)
  const examples = [
    ...source.matchAll(/yarn workspace (\S+) (\S+) (e2e\/\S+\.spec\.ts)/g)
  ]

  assert.ok(examples.length > 0)
  for (const [, workspace, script, spec] of examples) {
    const app = readdirSync('apps').find((name) => {
      const file = `apps/${name}/package.json`

      return existsSync(file) && JSON.parse(read(file)).name === workspace
    })

    assert.ok(app, workspace)
    assert.ok(
      JSON.parse(read(`apps/${app}/package.json`)).scripts[script],
      script
    )
    assert.match(spec, /^e2e\/[\w/-]+\.spec\.ts$/)
  }
})

test('active guidance links to current local instructions and leaves room for App rules', () => {
  const sources = [
    'AGENTS.md',
    'docs/ai/skills/README.md',
    'docs/ai/tools/agent-evals/README.md',
    ...readdirSync(workflows)
      .filter((name) => name.endsWith('.md'))
      .map((name) => `${workflows}/${name}`)
  ]

  for (const file of sources) {
    const source = read(file)

    for (const [, link] of source.matchAll(/\]\(([^\s)#]+)(?:#[^)]*)?\)/g)) {
      if (!link.includes(':')) {
        assert.ok(
          existsSync(resolve(dirname(file), link)),
          `${file} -> ${link}`
        )
      }
    }

    for (const [, target] of source.matchAll(
      /`(\.agents\/skills\/[\w-]+\/SKILL.md)`/g
    )) {
      assert.ok(existsSync(target), target)
    }
  }

  assert.ok(Buffer.byteLength(read('AGENTS.md')) <= 10 * 1024)
})
