import fs from 'node:fs'
import { isTestData, testDataProofs } from './browser-routing.mjs'
import { relativeImports } from '../test-impact.mjs'
import path from 'node:path'
import { execFileSync } from 'node:child_process'
import { createHash } from 'node:crypto'
import {
  matchesPattern,
  isWorkspaceLocalInput,
  projectInput,
  relationshipPolicy
} from '../ci-scope.mjs'
import { workspaceLockInputs } from '../ci-input-impact.mjs'
import { ARTIFACT_APPS } from '../production-artifact-targets.mjs'
import {
  browserConsumers,
  discoveryRunner,
  discoveryRunners
} from './pull-request-policy.cjs'
import { publicSourceDigest } from '../docs/public-source-digest.mjs'
import { hash } from './browser-results.cjs'

const digest = (value) => hash(JSON.stringify(value))

// A staged entry already contains the Git blob for a future commit. Overlay
// working files with the same encoding so committing a tested edit is neutral.
function snapshot(root) {
  const git = (...args) =>
    execFileSync('git', args, {
      cwd: root,
      encoding: 'utf8',
      maxBuffer: 32 * 1024 * 1024
    })
      .split('\0')
      .filter(Boolean)

  const algorithm = git('rev-parse', '--show-object-format')[0].trim()
  const files = new Map()

  for (const row of git('ls-files', '--stage', '-z')) {
    const match = /^(\d+) ([a-f0-9]+) 0\t([\s\S]+)$/.exec(row)

    if (!match) {
      throw new Error('Unmerged browser input')
    }

    files.set(match[3], match[1] + ' ' + match[2])
  }

  for (const file of [
    ...git('diff', '--name-only', '--no-renames', '-z', '--'),
    ...git('ls-files', '--others', '--exclude-standard', '-z')
  ]) {
    const absolute = path.join(root, file)
    const stat = fs.lstatSync(absolute, { throwIfNoEntry: false })

    if (!stat) {
      files.delete(file)
      continue
    }

    if (!stat.isFile() && !stat.isSymbolicLink()) {
      throw new Error('Unsupported browser input: ' + file)
    }

    const bytes = stat.isSymbolicLink()
      ? Buffer.from(fs.readlinkSync(absolute))
      : fs.readFileSync(absolute)
    const regularMode = stat.mode & 0o111 ? '100755' : '100644'
    const mode = stat.isSymbolicLink() ? '120000' : regularMode
    const oid = createHash(algorithm)
      .update('blob ' + bytes.length + '\0')
      .update(bytes)
      .digest('hex')

    files.set(file, mode + ' ' + oid)
  }

  return [...files.keys()].sort().map((file) => [file, files.get(file)])
}

export function browserRoots(command, graph) {
  const { id, env, evidence } = command
  let roots

  if (evidence.type === 'workspace') {
    roots = [graph.find((w) => w.name === id)?.directory]
  } else if (env?.ARTIFACT_APPS) {
    roots = JSON.parse(env.ARTIFACT_APPS).map(
      (app) => ARTIFACT_APPS.find((a) => a.id === app)?.root
    )
  } else if (id === 'e2e-discovery') {
    roots = [
      ...new Set(
        Object.entries(relationshipPolicy.browserCadence.discovery)
          .filter(([file]) => command.args.includes(file))
          .flatMap(([, contract]) => contract.owners)
      )
    ]
    if (!roots.length) {
      throw new Error('Unresolved discovery inputs')
    }
  } else if (id.startsWith('e2e-bim-')) {
    roots = ['apps/asyra-bim']
  } else if (relationshipPolicy.e2eSuites.some((s) => 'e2e-' + s.id === id)) {
    roots = ['apps/asyra-design']
  } else {
    throw new Error('Unknown browser command: ' + id)
  }

  return roots
}

function commandOwners(command, graph) {
  const { id } = command
  const roots = browserRoots(command, graph)
  const owners = new Map()

  const visit = (w) => {
    if (!w) {
      throw new Error('Unresolved browser owner: ' + id)
    }

    if (owners.has(w.directory)) {
      return
    }

    owners.set(w.directory, w)
    for (const name of w.dependencies) {
      visit(graph.find((entry) => entry.name === name))
    }
  }

  for (const dir of roots) {
    visit(graph.find((w) => w.directory === dir))
  }

  return { roots, owners }
}

function commandContract({ id, env = {}, args, executable, evidence }) {
  const options = Object.fromEntries(
    Object.entries(env).filter(
      ([key]) =>
        !key.startsWith('CI_SCOPE_') &&
        ![
          'WORKSPACE_CHECK_RESULTS_DIRECTORY',
          'CI_RELATIONSHIP_MAP_DIGEST',
          'CI_WORKSPACE_MATRIX_ITEM',
          'PLAYWRIGHT_JSON_OUTPUT_FILE'
        ].includes(key)
    )
  )
  const selection = env.CI_WORKSPACE_MATRIX_ITEM
    ? JSON.parse(env.CI_WORKSPACE_MATRIX_ITEM)
    : null

  if (selection) {
    delete selection.inputPaths
    for (const kind of ['lintSelection', 'testSelection', 'e2eSelection']) {
      delete selection[kind].reason
    }
  }

  const proof = { ...evidence }

  delete proof.path

  return { id, executable, args, options, selection, proof }
}

function executionEnvironment(env, dirs) {
  return Object.entries(env)
    .filter(
      ([key]) =>
        /^(CI$|TZ$|LANG$|NODE_|PLAYWRIGHT_|APP_|E2E_|VITE_|CHROME_|DISPLAY$|WEBGL_|RENDER_|TRACKED_ROLE$)/.test(
          key
        ) ||
        (dirs.has('apps/asyra-framework-site') &&
          /^(SITE_|GOOGLE_|NEXT_PUBLIC_)/.test(key)) ||
        (dirs.has('apps/starter-app') && key === 'STARTER_APP_URL') ||
        (dirs.has('apps/asyra-design') &&
          /^(DESIGN_|RUN_|DOCUMENT_|NAVIGATION_|CAPTURE_|ENDPOINT_|LOAD_CPU_|FLOW_)/.test(
            key
          )) ||
        (dirs.has('apps/asyra-sim') && key === 'QUAKE_PROFILE') ||
        (dirs.has('apps/asyra-bim') && /^(BIM_|MODEL_)/.test(key)) ||
        (dirs.has('apps/asyra-office') && key.startsWith('OFFICE_'))
    )
    .sort(([a], [b]) => a.localeCompare(b))
}

export function browserKeys(plan, commands, root, env = process.env) {
  if (!commands.length) {
    return []
  }

  const files = snapshot(root).filter(([file]) => projectInput(file))

  const tracked = new Map(files)

  const read = (file) => fs.readFileSync(path.join(root, file))

  const has = (file) => fs.existsSync(path.join(root, file))

  const manifest = has('package.json') ? JSON.parse(read('package.json')) : {}
  const lock = has('yarn.lock')
    ? workspaceLockInputs(read('yarn.lock').toString(), manifest)
    : null
  const memo = new Map()

  function once(file, compute) {
    if (!memo.has(file)) {
      memo.set(file, compute())
    }

    return memo.get(file)
  }

  const publicFiles = new Set(
    has('docs/public/content-manifest.json')
      ? JSON.parse(read('docs/public/content-manifest.json')).pages.flatMap(
          (p) => p.sources
        )
      : []
  )
  const turbo = ['turbo.json', 'turbo.base.json']
    .filter(has)
    .map((file) => JSON.parse(read(file)))
  const runtime = [
    process.version,
    process.platform,
    process.arch,
    manifest.packageManager,
    manifest.engines,
    manifest.scripts?.['react:build']
  ]

  const runnerSpecific = new Set(
    Object.values(discoveryRunners).map((r) => r.input)
  )

  return commands.map((command) => {
    const contract = commandContract(command)
    const { roots, owners } = commandOwners(
      command,
      plan.relationshipMap.workspaceGraph
    )
    const discovery = command.id === 'e2e-discovery'
    const discoveryInputs = discovery
      ? Object.entries(relationshipPolicy.browserCadence.discovery)
          .filter(([test]) => command.args.includes(test))
          .flatMap(([test, rule]) => [
            discoveryRunner(test).input,
            ...rule.patterns
          ])
      : []
    const production = Boolean(command.env?.ARTIFACT_APPS)
    const inputs = relationshipPolicy.browserCadence.runnerInputs
    const workspace = command.evidence.type === 'workspace'
    const runners = new Set([
      ...inputs.common,
      ...(workspace ? inputs.workspace : []),
      ...(production ? inputs.production : []),
      ...(command.evidence.type === 'playwright' ||
      (workspace &&
        !browserConsumers.has(roots[0]) &&
        contract.selection?.e2eSelection.mode !== 'not-selected')
        ? inputs.playwright
        : [])
    ])
    const website = owners.has('apps/asyra-framework-site')
    const selected =
      contract.proof.files ?? contract.selection?.e2eSelection.inputs ?? []
    const deps = [...owners.values()].map((w) => [
      w.name,
      lock && once('lock:' + w.name, () => digest(lock(w)))
    ])
    const rules = relationshipPolicy.workspaceInputRules.filter((r) =>
      owners.has(r.workspaceDirectory)
    )
    const sources = []
    const suite = relationshipPolicy.e2eSuites.find(
      (s) => 'e2e-' + s.id === command.id
    )
    const buildOnly =
      contract.selection?.testSelection.mode === 'not-selected' &&
      contract.selection.e2eSelection.mode === 'not-selected'

    for (const [file, oid] of files) {
      const dir = file.split('/', 2).join('/')
      const external = rules.some(
        (rule) =>
          rule.pattern.split('/')[0] === file.split('/')[0] &&
          matchesPattern(file, rule.pattern).matched
      )
      const shared =
        relationshipPolicy.sharedInputPaths.includes(file) ||
        runners.has(file) ||
        file.startsWith('.yarn/patches/')
      const runner =
        command.args.includes(file) ||
        (discovery &&
          discoveryInputs.some(
            (pattern) => matchesPattern(file, pattern).matched
          )) ||
        (production &&
          [
            'scripts/cloudflare-targets.mjs',
            'scripts/cloudflare-headers.mjs'
          ].includes(file)) ||
        (production &&
          /^scripts\/(?:production-artifact-|__tests__\/production-artifacts\.browser)/.test(
            file
          )) ||
        (website && file === 'scripts/docs/public-source-digest.mjs') ||
        (owners.has('apps/asyra-design') &&
          /^(domain-knowledge\/|scripts\/run-(?:collaboration-)?e2e\.sh)/.test(
            file
          ))
      const source = website && publicFiles.has(file)

      if (!shared && !external && !runner && !source && !owners.has(dir)) {
        continue
      }

      if (!shared && !external && !runner && !source) {
        if (/\.md$/i.test(file) && !file.includes('/knowledge/')) {
          continue
        }

        if (isWorkspaceLocalInput(file)) {
          continue
        }

        if (
          isTestData(file) &&
          !testDataProofs(file, dir).some(
            (proof) =>
              selected.includes(proof) || selected.includes(dir + '/' + proof)
          )
        ) {
          continue
        }

        // Discovery helpers do not execute in the product runner. If a spec
        // imports one directly the dependency walk below still includes it.
        if (!discovery && /\/__tests__\/playwright-[^/]+\.mjs$/.test(file)) {
          continue
        }

        const browserInput =
          file.includes('/e2e/') || /\/playwright[.-]/.test(file)

        if (
          browserInput &&
          !discovery &&
          (!roots.includes(dir) || production || buildOnly)
        ) {
          continue
        }

        if (
          suite &&
          /\/playwright[.-]/.test(file) &&
          relationshipPolicy.e2eSuites.some((s) =>
            s.supportInputs.includes(file)
          ) &&
          !suite.supportInputs.includes(file)
        ) {
          continue
        }

        if (
          !browserConsumers.has(dir) &&
          /\.test\.[cm]?[jt]sx?$/.test(file) &&
          !file.includes('/e2e/')
        ) {
          continue
        }

        if (
          /\.spec\.[cm]?[jt]sx?$/.test(file) &&
          !discovery &&
          !browserConsumers.has(dir)
        ) {
          if (
            !roots.includes(dir) ||
            production ||
            (selected.length &&
              !selected.some((s) => file === s || file === dir + '/' + s))
          ) {
            continue
          }
        }
      }

      const publicManifest =
        /(^|\/)package\.json$/.test(file) &&
        ((source && !owners.has(dir)) ||
          (owners.has(dir) &&
            !browserConsumers.has(dir) &&
            !roots.includes(dir)) ||
          (owners.has(dir) &&
            !browserConsumers.has(dir) &&
            !contract.selection?.e2eSelection.inputs.length &&
            !command.args.includes('test:e2e:ci') &&
            !discovery))

      sources.push([
        file,
        publicManifest
          ? once(file, () => publicSourceDigest(file, read(file)))
          : oid
      ])
    }

    // Runner wrappers and selected specifications can import helpers outside
    // their owner or in a normally excluded test directory.
    const included = new Set(sources.map(([file]) => file))
    const queue = new Set(
      sources
        .map(([file]) => file)
        .filter(
          (file) =>
            command.args.includes(file) ||
            (discovery && runnerSpecific.has(file)) ||
            file.includes('/e2e/') ||
            /\/playwright[.-]/.test(file) ||
            file.endsWith('.browser.spec.ts') ||
            (production && file.startsWith('scripts/production-artifact-'))
        )
    )

    for (const file of queue) {
      if (!/\.[cm]?[jt]sx?$/.test(file)) {
        continue
      }

      const imports = once('imports:' + file, () =>
        relativeImports(path.join(root, file))
      )

      for (const specifier of imports) {
        const target = path.join(path.dirname(file), specifier)
        const base = target.replace(/\.js$/, '')
        const dependency = [
          target,
          ...['.ts', '.tsx', '.js', '.mjs', '.cjs', '.json'].flatMap((ext) => [
            base + ext,
            base + '/index' + ext
          ])
        ].find((f) => tracked.has(f))

        if (
          !dependency ||
          (runnerSpecific.has(dependency) &&
            !runners.has(dependency) &&
            !discoveryInputs.includes(dependency))
        ) {
          continue
        }

        if (!included.has(dependency)) {
          // A workspace runner imports the shared cadence table for admission.
          // A repository tooling install cannot affect a browser producer.
          let input = tracked.get(dependency)

          if (dependency === 'scripts/ci-relationships.json') {
            // The browser validator reads isolated proof groups. The effective
            // selection is already in the command. Source-only test groups
            // and unrelated owners do not change browser execution.
            const policy = once('relationships', () =>
              JSON.parse(read(dependency))
            )

            input = digest(
              [...owners.keys()]
                .sort()
                .map((dir) => [dir, policy.isolatedBrowserProofs?.[dir]])
            )
          } else if (dependency === 'scripts/ci/test-cadence.json') {
            const policy = once('cadence', () => JSON.parse(read(dependency)))

            input = digest(
              [...owners.keys()]
                .sort()
                .map((dir) => [
                  dir,
                  policy.browser?.[dir],
                  policy.browserChecks?.consumerWorkspaces?.includes(dir)
                ])
            )
          }

          sources.push([dependency, input])
          included.add(dependency)
        }

        queue.add(dependency)
      }
    }

    for (const dir of ['', ...owners.keys()]) {
      for (const name of [
        '.env',
        '.env.local',
        '.env.test',
        '.env.test.local',
        '.env.development',
        '.env.development.local',
        '.env.production',
        '.env.production.local'
      ]) {
        const file = path.join(dir, name)

        if (has(file)) {
          sources.push([file, once(file, () => hash(read(file)))])
        }
      }
    }

    const tasks = turbo.map(({ tasks = {}, ...settings }) => [
      settings,
      Object.entries(tasks).filter(([task]) =>
        [...owners.values()].some(
          (w) => task.startsWith(w.name + '#') || task === w.buildTask
        )
      )
    ])

    return digest({
      runtime,
      tasks,
      env: executionEnvironment(env, owners),
      contract,
      deps,
      sources
    })
  })
}
