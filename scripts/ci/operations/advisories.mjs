import assert from 'node:assert/strict'
import yaml from 'js-yaml'

// The worker gives Yarn only these fields. Script text and documentation
// cannot become audit inputs through package discovery.
const properties = [
  'name',
  'version',
  'private',
  'dependencies',
  'devDependencies',
  'peerDependencies',
  'optionalDependencies',
  'dependenciesMeta',
  'peerDependenciesMeta',
  'resolutions',
  'workspaces',
  'packageManager',
  'os',
  'cpu',
  'libc',
  'installConfig'
]

export function dependencyManifest(manifest) {
  return Object.fromEntries(
    properties
      .filter((key) => Object.hasOwn(manifest, key))
      .map((key) => [key, manifest[key]])
  )
}

export function auditDeclaration(files, read, providers) {
  const projects = Object.create(null)
  const root = JSON.parse(read('package.json'))

  assert.equal(
    root.scripts['security:audit'],
    'node scripts/security-audit.mjs'
  )
  assert.equal(root.packageManager, 'yarn@4.3.1')
  const config = yaml.safeLoad(read('.yarnrc.yml'))

  assert.equal(config.nodeLinker, 'node-modules')
  assert.ok(
    Object.keys(config).every((key) =>
      ['enableGlobalCache', 'nodeLinker'].includes(key)
    ),
    'Review audit settings'
  )
  for (const file of [
    'package.json',
    ...[...providers.values()].map((p) => p.manifest).sort()
  ]) {
    projects[file] = dependencyManifest(
      file === 'package.json' ? root : JSON.parse(read(file))
    )
  }

  return {
    id: 'audit:dependencies',
    runner: 'audit',
    owner: '.',
    cwd: '.',
    events: ['local', 'pr', 'main', 'daily'],
    args: ['security:audit'],
    projects,
    inputs: [
      ...Object.keys(projects),
      'scripts/security-audit.mjs',
      'yarn.lock',
      '.yarnrc.yml',
      ...files.filter((f) => f.startsWith('.yarn/patches/'))
    ]
  }
}
