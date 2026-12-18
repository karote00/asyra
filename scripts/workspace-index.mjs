import { layout } from './workspace-map/overview.js'
import { draw } from './workspace-map/diagram.js'
import { start } from './workspace-map/map.js'
import { products } from './workspace-map/products.js'
import fs from 'node:fs'
import path from 'node:path'
import { fileURLToPath } from 'node:url'
import {
  workspaceCatalog,
  dependencyFields,
  isWorkspaceShortcut
} from './workspace-catalog.mjs'

const build = (tasks) => 'yarn gen:turbo:check && turbo run ' + tasks.join(' ')

const qualified = (w) => w.name + '#' + w.buildTask

const read = (root, file) => fs.readFileSync(path.join(root, file), 'utf8')

const json = (root, file) => JSON.parse(read(root, file))

function commands(root, w) {
  const { name, slug, group, scripts, dir } = w

  const run = (task) => {
    if (!scripts[task]) {
      throw new Error(name + ' must declare ' + task)
    }

    return 'yarn workspace ' + name + ' ' + task
  }

  if (group === 'apps' || group === 'experiments') {
    return {
      ['start:' + slug]: run(scripts.dev ? 'dev' : 'start'),
      ['build:' + slug]: build([qualified(w)]),
      ['lint:' + slug]: scripts.lint ? run('lint') : 'yarn eslint ' + dir,
      ['typecheck:' + slug]: run('typecheck'),
      ['test:' + slug]: run('test:local'),
      ['test:' + slug + ':ci']: run('test:ci'),
      ['test:e2e:' + slug]: run('test:e2e'),
      ...(scripts['test:e2e:ci']
        ? { ['test:e2e:' + slug + ':ci']: run('test:e2e:ci') }
        : {})
    }
  }

  if (group === 'sdk') {
    return {
      ['build:sdk:' + slug]: build([qualified(w)]),
      ...(w.manifest.private
        ? {}
        : { ['release:sdk:' + slug]: 'node scripts/release-sdk.mjs ' + slug }),
      ...Object.fromEntries(
        [
          ['test:sdk:' + slug, 'test:local'],
          ['test:sdk:' + slug + ':ci', 'test:ci'],
          ['typecheck:sdk:' + slug, 'typecheck'],
          ['lint:sdk:' + slug, 'lint'],
          ['test:e2e:sdk:' + slug, 'test:e2e:consumer']
        ]
          .filter(([, task]) => Object.hasOwn(scripts, task))
          .map(([key, task]) => [key, run(task)])
      )
    }
  }

  if (group === 'create-app') {
    const { bin } = w.manifest
    const entries = typeof bin === 'string' ? [bin] : Object.values(bin)

    if (
      entries.length !== 1 ||
      !/^\.\/bin\/[a-z0-9-]+\.js$/.test(entries[0]) ||
      !fs.statSync(path.join(root, dir, entries[0])).isFile()
    ) {
      throw new Error('Invalid generator entry ' + dir)
    }

    return {
      ['create:' + slug]: 'node ' + dir + '/' + entries[0].slice(2),
      ['release:create-app:' + slug]:
        'node scripts/release-create-app.js --prod=' + slug,
      ['release:full:' + slug]: 'node scripts/release-full.js --prod=' + slug
    }
  }

  return {}
}

function mapNodes(root, workspaces, aliases) {
  const profiles = json(root, 'scripts/workspace-map/profiles.json')
  const names = new Set(workspaces.map((w) => w.name))
  const tasks = json(root, 'turbo.json').tasks

  function node(id, dir, group, manifest) {
    const edges = []
    const external = []

    for (const field of dependencyFields) {
      for (const name of Object.keys(manifest[field] ?? {})) {
        if (names.has(name)) {
          edges.push([name, field])
        } else {
          external.push(name)
        }
      }
    }

    return {
      id,
      dir,
      group,
      edges,
      external: [...new Set(external)].sort(),
      scripts: Object.keys(manifest.scripts ?? {}).sort()
    }
  }

  const nodes = workspaces.map((w) => {
    const entry = node(w.name, w.dir, w.group, w.manifest)

    entry.slug =
      w.group === 'apps'
        ? w.slug.replace(w.name.split('/')[0].slice(1) + '-', '')
        : w.slug

    if (w.group === 'apps') {
      const groups = Object.keys(profiles).filter((key) =>
        Object.hasOwn(profiles[key], entry.slug)
      )

      if (groups.length !== 1) {
        throw new Error('Expected one product profile for ' + w.name)
      }

      entry.profile = groups[0]
      const group = profiles[entry.profile]

      entry.position = Object.keys(group).indexOf(entry.slug)
      entry.domain = group[entry.slug]
    }

    entry.aliases = Object.keys(aliases.get(w))
    if (w.buildTask) {
      entry.task = qualified(w)
      entry.builds = tasks[entry.task].dependsOn.map(
        (task) => task.split('#')[0]
      )
    }

    return entry
  })

  for (const cli of workspaces.filter((w) => w.group === 'create-app')) {
    const config = json(root, 'release-configs/' + cli.slug + '.json')
    const app = nodes.find((n) => n.dir === config.src && n.group === 'apps')

    if (!app || config.dest !== cli.dir + '/template') {
      throw new Error('Invalid template source or destination for ' + cli.name)
    }

    const template = node(
      config.dest,
      config.dest,
      'templates',
      json(root, config.dest + '/package.json')
    )

    template.slug = app.slug
    template.edges.push([app.id, 'source'])
    nodes.find((n) => n.id === cli.name).edges.push([template.id, 'template'])
    nodes.push(template)
  }

  return nodes
}

export function workspaceFiles(root) {
  const workspaces = workspaceCatalog(root)
  const aliases = new Map(workspaces.map((w) => [w, commands(root, w)]))

  const all = (group) =>
    build(workspaces.filter((w) => w.group === group).map(qualified))

  const manifest = json(root, 'package.json')
  const generated = {
    'react:build': all('apps'),
    'build:sdk': all('sdk'),
    ...Object.assign({}, ...aliases.values())
  }
  // This namespace is generated, including removal of retired product aliases.
  const owners = new Set(workspaces.map((w) => w.dir))
  const manual = Object.entries(manifest.scripts).filter(
    ([key]) =>
      (!Object.hasOwn(generated, key) && !isWorkspaceShortcut(key, owners)) ||
      ['workspaces:sync', 'workspaces:check'].includes(key)
  )

  manifest.scripts = { ...generated, ...Object.fromEntries(manual) }
  const data = JSON.stringify(mapNodes(root, workspaces, aliases)).replaceAll(
    '<',
    '\\u003c'
  )
  const html = read(root, 'scripts/workspace-map/index.html')
    .replace('/* styles */', () => read(root, 'scripts/workspace-map/map.css'))
    .replace(
      '/* client */',
      () =>
        '(' +
        start +
        ')(window, ' +
        layout +
        ', ' +
        draw +
        ', ' +
        products +
        ')'
    )
    .replace('<!-- graph -->', () => data)

  return new Map([
    ['package.json', JSON.stringify(manifest, null, 2) + '\n'],
    ['docs/workspace-map.html', html]
  ])
}

if (process.argv[1] === fileURLToPath(import.meta.url)) {
  const root = path.resolve(import.meta.dirname, '..')
  const mode = process.argv[2]

  if (!['--check', '--write'].includes(mode)) {
    throw new Error('Expected --check or --write')
  }

  for (const [file, content] of workspaceFiles(root)) {
    if (mode === '--write') {
      fs.writeFileSync(path.join(root, file), content)
    } else if (read(root, file) !== content) {
      throw new Error(file + ' is stale. Run yarn workspaces:sync.')
    }
  }
}
