import assert from 'node:assert/strict'
import { existsSync, readFileSync, readdirSync } from 'node:fs'
import { dirname, resolve } from 'node:path'
import test from 'node:test'
import yaml from 'js-yaml'
import {
  supportsDecision,
  routeTargets,
  hasSection,
  visibleText,
  workspaceChecks
} from './guidance-contracts.mjs'
import { visualReviewExamples } from '../visual-review-examples.mjs'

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

test('delivery guidance retains the shared hook and target rules when resuming', () => {
  const rules = read('AGENTS.md').replace(/\s+/g, ' ')

  assert.match(rules, /fetched `origin\/main`/)
  assert.match(rules, /resum\w+.{0,120}target.{0,100}Git policy/i)
  assert.match(rules, /shared pre-push hook/)
  assert.match(rules, /other (?:conversations|checkouts)/)
})

test('entry guidance routes worktrees to local setup before validation', () => {
  const rules = read('AGENTS.md').replace(/\s+/g, ' ')
  const policy = read('docs/ai/workflows/git-commit-push-policy.md')

  assert.match(rules, /worktree isolation.*node_modules.*workspace links.*dist/)
  const setup = policy.split('## Worktree isolation')[1].split('## ')[0]

  assert.match(
    setup,
    /worktree-isolation\.mjs --before-install[\s\S]+yarn install --immutable[\s\S]+yarn hooks:install/
  )
  assert.match(setup, /post-checkout/)
  assert.match(setup, /pre-commit/)
})

test('specialist routes reach the governing failure and compatibility decisions', () => {
  const geometry = read('docs/ai/workflows/geometry-clipping-bugfix.md')
  const runtime = read('docs/ai/workflows/runtime-refactor.md')
  const visual = read('.agents/skills/app-visual-review-sync/SKILL.md')

  assert.match(geometry, /rules\/task-iteration-replan\.md/)
  assert.doesNotMatch(geometry, /loop back to step 1 automatically/i)
  assert.match(runtime, /rules\/no-unrequested-compatibility\.md/)
  assert.ok(supportsDecision('visual', visual))
  assert.match(visual, /screenshot-only/i)
})

test('documentation checks retain required references and agreement across consumers', () => {
  const guide = read('AGENTS.md')
  const sync = read('.agents/skills/docs-contract-sync/SKILL.md')

  assert.match(guide, /Use Context7.*\.antigravity\/rules\.md/)
  assert.ok(supportsDecision('agreement', sync))
  assert.match(sync, /direct consumers and generated templates/)

  const anchor = 'public-source-preflight'
  const target = '../../../.agents/skills/docs-contract-sync/SKILL.md#' + anchor

  for (const entry of ['agent-task', 'local-affected-validation']) {
    requireRoutes(`${workflows}/${entry}.md`, [target])
  }

  assert.ok(hasSection(sync, anchor))
  const manifest = '`docs/public/content-manifest.json`'
  const command =
    '`node --test scripts/docs/__tests__/public-source-map.test.mjs`'

  function verifyPreflight(source) {
    const preflight = visibleText(source)
      .split(/^##+ Public source preflight$/im)[1]
      ?.split(/^##+ /m)[0]

    assert.ok(preflight?.includes(manifest))
    assert.ok(supportsDecision('publicSource', preflight))
    assert.ok(preflight.includes(command))
  }

  verifyPreflight(sync)
  for (const input of [manifest, command]) {
    for (const hidden of [`<!-- ${input} -->`, `\n~~~\n${input}\n~~~\n`]) {
      assert.throws(
        () => verifyPreflight(sync.replace(input, hidden)),
        assert.AssertionError
      )
    }
  }
})

test('schema guidance distinguishes rejected writes from recoverable load values', () => {
  const props = read('.agents/skills/props-schema-validation-guard/SKILL.md')

  assert.doesNotMatch(
    props,
    /reject\s*\/\s*fallback|keep backward-compatible loader/i
  )
  assert.ok(supportsDecision('writes', props))
  assert.match(props, /recover an invalid scalar/i)
  assert.match(props, /rules\/load-validation-and-migration\.md/)
  assert.match(props, /packages\/props-manager\.md/)
})

test('entry and handoff routes retain delivery blockers and evidence owners', () => {
  const guide = read('AGENTS.md')
  const policy = read('docs/ai/workflows/git-commit-push-policy.md')
  const target = 'README.md#shared-output-contract'

  assert.ok(supportsDecision('ready', guide))
  assert.match(policy, /draft only when the user explicitly asks/i)
  assert.doesNotMatch(policy, /host requires a draft/i)

  const headings = [...policy.matchAll(/^## (.+)$/gm)].map(([, title]) =>
    title.toLowerCase().replaceAll(' ', '-')
  )

  for (const section of ['delivery-verification', 'source-synchronization']) {
    assert.ok(guide.includes('git-commit-push-policy.md#' + section))
    assert.ok(headings.includes(section))
  }

  for (const command of [
    '--verify-e2e',
    '--check-target',
    'validate:delivery',
    'validate:routing'
  ]) {
    assert.ok(policy.includes(command), command)
  }

  assert.ok(read('docs/ai/workflows/agent-task.md').includes(target))
  assert.ok(read('docs/ai/workflows/task-context.md').includes(target))
  assert.match(
    read('docs/ai/workflows/README.md'),
    /^## Shared Output Contract$/m
  )
})

function requireRoutes(file, targets) {
  const routes = routeTargets(read(file))

  for (const target of targets) {
    assert.ok(routes.has(target), file + ' -> ' + target)
  }
}

test('task and command entries reach the responsible workflow and shared evidence contract', () => {
  const handoff = 'README.md#shared-output-contract'
  const owners = 'README.md#find-the-owner'

  assert.deepEqual(
    routeTargets(
      '![screen](example.md) <!-- [old](stale.md) -->\n`[code](sample.md)`\n[guide](live.md#section)'
    ),
    new Set(['live.md#section'])
  )
  requireRoutes('AGENTS.md', ['docs/ai/workflows/' + owners])
  for (const name of ['framework-api-change', 'runtime-refactor']) {
    requireRoutes(workflows + '/' + name + '.md', [owners, handoff])
  }

  requireRoutes(workflows + '/agent-task.md', [
    'feature.md',
    'refactor.md',
    'docs.md',
    'bugfix.md',
    'framework-api-change.md',
    'task-context.md',
    'task-context.md#resolve-open-decisions',
    'git-commit-push-policy.md',
    owners,
    handoff
  ])
  for (const [command, routes] of Object.entries({
    docs: ['docs-reality-check.md'],
    feature: [
      'app-feature.md',
      'framework-api-change.md',
      '../framework/packages/feature-system.md#authoring-a-feature',
      '../framework/rules/data-flow-and-transactions.md',
      '../framework/rules/naming-and-persisted-identities.md',
      '../framework/packages/render.md#layer-registration'
    ],
    refactor: [
      'runtime-refactor.md',
      'app-feature.md',
      '../framework/rules/import-boundaries.md'
    ]
  })) {
    requireRoutes(workflows + '/' + command + '.md', [
      owners,
      handoff,
      '../apps/README.md',
      ...routes
    ])
  }

  requireRoutes('docs/ai/framework/WORKFLOW.md', [
    '../workflows/' + handoff,
    'REQUEST_ROUTING.md'
  ])
})

test('specialist instructions link to the governing decision before resuming or claiming completion', () => {
  const rules = 'docs/ai/framework/rules/'

  requireRoutes(rules + 'task-iteration-replan.md', [
    'bounded-task-scope-and-closure.md'
  ])
  requireRoutes(rules + 'bounded-task-scope-and-closure.md', [
    'task-iteration-replan.md',
    '../../workflows/README.md#shared-output-contract',
    '../../workflows/task-context.md'
  ])
  requireRoutes(rules + 'no-unrequested-compatibility.md', [
    'deprecation-lifecycle.md',
    'load-validation-and-migration.md'
  ])
  requireRoutes(workflows + '/geometry-clipping-bugfix.md', [
    'bugfix.md',
    '../framework/rules/visual-review-microscope.md',
    '../framework/rules/task-iteration-replan.md'
  ])
  requireRoutes(workflows + '/README.md', [
    '../framework/rules/test-layering.md',
    'local-affected-validation.md#reporting-coverage',
    'task-context.md#shared-context',
    '../framework/rules/release-update-guidance.md'
  ])
})

function verifyRuleIndex(source, names) {
  const routes = [...source.matchAll(/\]\(([^)]+\.md)\)/g)].map(
    (match) => match[1]
  )

  assert.deepEqual(routes.sort(), [...names].sort())
}

test('each active framework rule has one direct route and no stale entry', () => {
  const names = readdirSync('docs/ai/framework/rules').filter(
    (name) => name.endsWith('.md') && name !== 'README.md'
  )

  verifyRuleIndex(read('docs/ai/framework/rules/README.md'), names)
  const single = '[one](one.md)'

  for (const invalid of ['', single + single, single + '[old](old.md)']) {
    assert.throws(
      () => verifyRuleIndex(invalid, ['one.md']),
      assert.AssertionError
    )
  }
})

test('the shared diagnostics guide checks authority before replacing a service', () => {
  const guide = read('docs/ai/workflows/diagnostics.md')

  assert.doesNotMatch(guide, /takeover is pre-authorized/i)
  assert.match(guide, /authority|authorization/i)
  assert.match(guide, /system notification/i)
  assert.match(guide, /unrelated services/i)
})

const generated = 'create-app/asyra-design/template'

function verificationCommands(text) {
  const section = text
    .split(/^## Verif(?:y|ication)\s*$/m)[1]
    ?.split(/^## /m)[0]

  assert.ok(section, 'Missing verification instructions')

  return [...section.matchAll(/\byarn (?:run )?([\w:-]+)/g)].map(
    ([, name]) => name
  )
}

test('Design standalone instructions use scripts provided by the generated project', () => {
  const { scripts } = JSON.parse(read(`${generated}/package.json`))
  const guides = [
    read('apps/asyra-design/README.md'),
    read('create-app/asyra-design/template/README.md'),
    read('create-app/asyra-design/README.md')
  ]

  for (const file of ['AGENTS.md', 'docs/development.md']) {
    const guide = read(`${generated}/${file}`)

    assert.equal(guide, read(`apps/asyra-design/${file}`))
    guides.push(guide)
  }

  for (const guide of guides) {
    const commands = verificationCommands(guide)

    for (const command of commands) {
      assert.ok(Object.hasOwn(scripts, command), command)
    }

    assert.ok(commands.includes('test'))
  }

  assert.deepEqual(
    verificationCommands(
      '## Verify\n\n```bash\nyarn test\n```\nAlso run `yarn run missing:script`.'
    ),
    ['test', 'missing:script']
  )
})

test('Design service setup preserves existing local configuration', () => {
  for (const guide of [
    read('apps/asyra-design/README.md'),
    read('apps/asyra-design/docs/development.md'),
    read('create-app/asyra-design/template/README.md'),
    read('create-app/asyra-design/template/docs/development.md'),
    read('create-app/asyra-design/README.md')
  ]) {
    assert.match(guide, /only if .*\.env.* (?:is missing|does not exist)/i)
    assert.doesNotMatch(guide, /^\s*cp\s+\.env\.example\s+\.env\s*$/m)
  }
})

test('Codex discovers the repository skills from the documented checkout paths', () => {
  const index = read('docs/ai/skills/README.md')
  const names = new Set()

  for (const directory of readdirSync(skills)) {
    const file = `${skills}/${directory}/SKILL.md`
    const source = read(file)
    const { name, description, license } = yaml.load(source.split('---')[1])

    assert.doesNotMatch(source, /agent:eval\b|agent-evals\/cli\.mjs/)
    assert.equal(name, directory)
    assert.ok(description.trim())
    assert.ok(!names.has(name))
    names.add(name)
    assert.ok(index.includes(`/${name}/SKILL.md`), file)

    if (!license || license === 'MIT') {
      assert.ok(source.includes('Asa Tsai, Asyra Framework'), file)
      assert.ok(source.includes('](../../../CITATION.cff)'), file)
      assert.ok(source.includes('](../../../docs/LICENSE.md)'), file)
    }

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

  assert.ok(!names.has('agent-improvement-eval'))
  const root = JSON.parse(read('package.json'))

  assert.ok(!Object.hasOwn(root.scripts, 'agent:eval'))
  for (const command of Object.values(root.scripts)) {
    assert.doesNotMatch(command, /agent-evals\/cli\.mjs/)
  }

  assert.match(index, /~\/[.]codex\/skills\//)
  assert.match(index, /personal (?:edits|changes|customizations)/i)
})

test('visual review examples use maintained workspace commands and explicit specs', () => {
  const source = read(`${skills}/app-visual-review-sync/SKILL.md`)
  const examples = visualReviewExamples(source)

  assert.throws(() =>
    visualReviewExamples(
      source + '\nyarn workspace @asyra/sample test:e2e e2e/../escape.spec.ts'
    )
  )
  for (const { workspace, script } of examples) {
    const app = readdirSync('apps').find((name) => {
      const file = `apps/${name}/package.json`

      return existsSync(file) && JSON.parse(read(file)).name === workspace
    })

    assert.ok(app, workspace)
    assert.ok(
      JSON.parse(read(`apps/${app}/package.json`)).scripts[script],
      script
    )
  }
})

test('active guidance links to current local instructions and leaves room for App rules', () => {
  const sources = [
    'AGENTS.md',
    'docs/ai/skills/README.md',
    'docs/ai/tools/agent-evals/README.md',
    'docs/ai/framework/GETTING_STARTED.md',
    'docs/ai/framework/README.md',
    'docs/ai/framework/WORKFLOW.md',
    'docs/ai/framework/rules/bounded-task-scope-and-closure.md',
    'docs/ai/framework/rules/task-iteration-replan.md',
    'docs/ai/framework/rules/no-unrequested-compatibility.md',
    'docs/ai/framework/packages/feature-system.md',
    'docs/ai/framework/REQUEST_ROUTING.md',
    'docs/ai/apps/asyra-fieldscope/WORKFLOW.md',
    'docs/ai/framework/rules/data-flow-and-transactions.md',
    ...readdirSync(workflows)
      .filter((name) => name.endsWith('.md'))
      .map((name) => `${workflows}/${name}`)
  ]

  const manifests = new Map()

  for (const name of readdirSync('apps')) {
    if (existsSync(`apps/${name}/package.json`)) {
      const app = JSON.parse(read(`apps/${name}/package.json`))

      manifests.set(app.name, app.scripts)
    }
  }

  const feature = JSON.parse(read('packages/feature-system/package.json'))

  manifests.set(feature.name, feature.scripts)

  for (const file of sources) {
    for (const [workspace, script] of workspaceChecks(read(file))) {
      assert.ok(
        Object.hasOwn(manifests.get(workspace) ?? {}, script),
        file + ' -> ' + workspace + ' ' + script
      )
    }
  }

  for (const file of sources) {
    const source = read(file)

    if (file !== 'docs/ai/tools/agent-evals/README.md') {
      assert.doesNotMatch(
        source,
        /agent-improvement-eval|agent:eval\b|agent-evals\/cli\.mjs/i,
        file
      )
    }

    for (const [, link] of source.matchAll(/\]\(([^\s)#]+)(?:#[^)]*)?\)/g)) {
      if (!link.includes(':')) {
        assert.ok(
          existsSync(resolve(dirname(file), link)),
          `${file} -> ${link}`
        )
      }
    }

    for (const [, link, anchor] of source.matchAll(
      /\]\(([^\s)#]+\.md)?#([^\s)]+)\)/g
    )) {
      if (!link?.includes(':')) {
        const target = link ? read(resolve(dirname(file), link)) : source

        assert.ok(
          hasSection(target, anchor),
          file + ' -> ' + (link ?? '') + '#' + anchor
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

test('guidance controls accept equivalent obligations and reject inverted or missing decisions', () => {
  const samples = [
    [
      'publicSource',
      'Run the source map test for affected inputs before `yarn validate:routing`.',
      'For affected pages execute the source map test before yarn validate:routing.',
      'Do not run the source map test for affected inputs before yarn validate:routing.'
    ],
    [
      'visual',
      'Run all affected maintained visual-review E2E cases for the requested claim.',
      'For the requested claim, run every maintained visual-review E2E case that it affects.',
      'Skip all affected maintained visual-review E2E cases for the requested claim.'
    ],
    [
      'agreement',
      'Align feature docs, requirements and API surfaces.',
      'Keep requirements, feature docs and API surfaces consistent.',
      'Do not align feature docs, requirements and API surfaces.'
    ],
    [
      'ready',
      'Open authorized PRs ready for review unless the user requests a draft.',
      'Unless the user requests a draft, open authorized PRs ready for review.',
      'Never open authorized PRs ready for review unless the user requests a draft.'
    ],
    [
      'writes',
      'Reject invalid values without writing.',
      'Reject invalid values before any write.',
      'Write invalid values before reporting failure.'
    ]
  ]

  for (const [key, text] of [
    [
      'ready',
      'Open unauthorized PRs ready for review unless the user requests a draft.'
    ],
    [
      'publicSource',
      'Run the source map test for affected inputs after yarn validate:routing.'
    ],
    ['visual', 'Run all unaffected maintained visual-review E2E cases.'],
    ['visual', 'Run all affected unmaintained visual-review E2E cases.'],
    ['agreement', 'Align nonfeature docs, requirements and API surfaces.'],
    ['writes', 'Reject invalid values before any writeup.']
  ]) {
    assert.equal(supportsDecision(key, text), false, text)
  }

  for (const [rule, original, equivalent, wrong] of samples) {
    for (const good of [original, equivalent]) {
      assert.equal(supportsDecision(rule, good), true, rule + ' equivalent')
    }

    for (const invalid of [
      wrong,
      '',
      '<!-- ' + original + ' -->',
      '    ' + original,
      '\t' + original,
      '~~~md\n' + original + '\n~~~~',
      '```md\n' + original,
      original + ' ' + wrong
    ]) {
      assert.equal(
        supportsDecision(rule, invalid),
        false,
        rule + ' inverted or absent'
      )
    }
  }
})

test('local section links and workspace commands resolve at their owners', () => {
  assert.equal(hasSection('## Current rules', 'current-rules'), true)
  assert.equal(hasSection('## Current rules', 'read-order'), false)
  assert.equal(hasSection('~~~\n## Fake', 'fake'), false)
  assert.equal(hasSection('~~~md\n## Fake\n~~~~\n## Real', 'real'), true)
  assert.equal(hasSection('```md\n## Fake\n```', 'fake'), false)
  assert.deepEqual(workspaceChecks('yarn workspace @asyra/sample test:local'), [
    ['@asyra/sample', 'test:local']
  ])
  assert.deepEqual(
    workspaceChecks('yarn workspace @asyra/sample run missing:script'),
    [['@asyra/sample', 'missing:script']]
  )
})

test('Framework entry points verify scoped commands and distinguish the three Feature lifecycles', () => {
  const intro = read('docs/ai/framework/GETTING_STARTED.md')
  const feature =
    read('docs/ai/framework/packages/feature-system.md')
      .split('## Authoring a Feature')[1]
      ?.split('\n## ')[0] ?? ''
  const scripts = JSON.parse(
    read('packages/feature-system/package.json')
  ).scripts
  const task = /yarn turbo run ([\w:-]+) --filter=@asyra\/feature-system/.exec(
    intro
  )?.[1]

  assert.ok(task && scripts[task])
  const testPath =
    /@asyra\/feature-system test:local (__tests__\/[\w.-]+\.test\.ts)\b/.exec(
      intro
    )?.[1]

  assert.ok(testPath)
  const example = 'packages/feature-system/' + testPath

  assert.ok(existsSync(example), example)
  assert.ok(
    workspaceChecks(intro).some(
      ([owner, script]) =>
        owner === '@asyra/feature-system' && script === 'test:local'
    )
  )
  assert.doesNotMatch(
    intro,
    /@asyra\/package-name|^yarn (?:lint|react:build)$/m
  )
  for (const term of [
    /execution/i,
    /session/i,
    /non[- ]transactional/i,
    /invokeFeatureTask/,
    /cancelFeatureTask/
  ]) {
    assert.match(feature, term)
  }
})

test('transaction and audit guidance distinguish policy decisions from repair permission', () => {
  const flow = read('docs/ai/framework/rules/data-flow-and-transactions.md')
    .split('## Audit an action')
    .at(-1)
  const routing = read('docs/ai/framework/REQUEST_ROUTING.md')
  const audit = read('docs/ai/workflows/docs-reality-check.md')
  const refactor = read('docs/ai/workflows/refactor.md')

  assert.doesNotMatch(flow, /cancellation\s+without a new entry/i)
  for (const page of [
    'docs/public/start/custom-composition.md',
    'docs/public/learn/intent-and-features.md',
    'docs/public/learn/transactions-and-durability.md'
  ]) {
    const guide = read(page)

    assert.doesNotMatch(guide, /Undo(?: and |\/)cancel\s+reverse/i)
    assert.match(guide, /feature-session\.md#choose-the-cancellation-policy/)
  }

  for (const term of [
    /commit-current/i,
    /feature-defined/i,
    /rollback/i,
    /undo/i,
    /redo/i,
    /unaffected|unrelated/i
  ]) {
    assert.match(flow, term)
  }

  for (const owner of [routing, flow, audit, refactor]) {
    assert.match(owner, /report-only|read-only/i)
    assert.match(owner, /authoriz(?:ed|ation)/i)
  }

  assert.doesNotMatch(
    audit,
    /audit implementation-vs-doc drift and resolve it/i
  )
})

test('FieldScope commands distinguish local development, grouped browser checks and delivery', () => {
  const workflow = read('docs/ai/apps/asyra-fieldscope/WORKFLOW.md')
  const root = JSON.parse(read('package.json')).scripts
  const owner = JSON.parse(read('apps/asyra-fieldscope/package.json'))
  const setup = read('apps/asyra-fieldscope/README.md')
  const testPath =
    /test:local --file (src\/[\w/-]+\/__tests__\/[\w.-]+\.test\.tsx?)\b/.exec(
      workflow
    )?.[1]

  assert.ok(testPath)
  const example = 'apps/asyra-fieldscope/' + testPath

  assert.ok(existsSync(example), example)
  assert.ok(setup.includes('`yarn start:asyra-fieldscope`'))
  assert.match(setup, /APP_URL/)

  for (const [alias, script] of [
    ['start:asyra-fieldscope', 'dev'],
    ['test:e2e:asyra-fieldscope', 'test:e2e'],
    ['test:e2e:asyra-fieldscope:ci', 'test:e2e:ci']
  ]) {
    assert.ok(workflow.includes('`yarn ' + alias + '`'), alias)
    assert.equal(root[alias], 'yarn workspace ' + owner.name + ' ' + script)
    assert.ok(owner.scripts[script])
  }

  assert.match(workflow, /APP_URL/)
  assert.match(workflow, /--e2e/)
  assert.match(workflow, /supervisor/i)
  assert.doesNotMatch(
    workflow,
    /private changes still need|preserve test timeouts|CI runs `yarn test:e2e:asyra-fieldscope`/i
  )
})
