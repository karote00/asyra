import fs from 'node:fs'
import path from 'node:path'
import { workspaceCatalog } from '../workspace-catalog.mjs'

// A linked checkout's .git file survives Yarn cleanup and branch switches.
// Its identity changes when a directory is retired and reused.
export function checkoutId(directory) {
  const file = fs.lstatSync(path.join(directory, '.git'), {
    bigint: true,
    throwIfNoEntry: false
  })

  if (file?.isFile()) {
    return [file.dev, file.ino, file.birthtimeNs].join('-')
  }
}

function existingCheckout() {
  const file = path.join(import.meta.dirname, '../existing-worktrees.json')

  return JSON.parse(fs.readFileSync(file, 'utf8')).includes(checkoutId('.'))
}

function fail(file, reason) {
  throw new Error(`Worktree isolation - ${file}: ${reason}`)
}

// This check must work before Yarn is installed. Do not import project packages
// or use require.resolve(), which can silently fall back to the main checkout.
export function checkWorktree({ beforeInstall = false } = {}) {
  const root = fs.realpathSync('.')
  const checked = new Map()

  function local(file) {
    if (checked.has(file)) {
      return checked.get(file)
    }

    const stat = fs.lstatSync(file, { throwIfNoEntry: false })
    let target

    if (stat) {
      try {
        target = fs.realpathSync.native(file)
      } catch {
        fail(file, 'unresolvable link')
      }

      const first = path.relative(root, target).split(path.sep)[0]

      if (
        !target.startsWith(root + path.sep) ||
        ['.worktrees', '.git'].includes(first)
      ) {
        fail(file, 'resolves outside this checkout')
      }
    }

    checked.set(file, target)

    return target
  }

  function owned(file) {
    const target = local(file)

    if (target && target !== path.resolve(file)) {
      fail(file, 'expected a checkout-owned path')
    }

    return target
  }

  // Traverse physical directories only. Yarn links back to workspaces and
  // bin targets must stay local, including links deep inside a dependency.
  function checkLinks(dir) {
    for (const child of fs.readdirSync(dir, { withFileTypes: true })) {
      if (child.isDirectory()) {
        checkLinks(path.join(dir, child.name))
      } else if (child.isSymbolicLink()) {
        local(path.join(dir, child.name))
      }
    }
  }

  const scanned = new Set()

  function checkTree(dir) {
    if (!scanned.has(dir) && owned(dir)) {
      scanned.add(dir)
      checkLinks(dir)
    }
  }

  owned('.yarn')
  owned('.yarn/install-state.gz')
  owned('.yarn/cache')
  checkTree('node_modules')
  const state = owned('node_modules/.yarn-state.yml')

  if (!beforeInstall && !state) {
    fail(
      'node_modules',
      'missing local install. Run yarn install --immutable here'
    )
  }

  if (process.env.NODE_PATH) {
    fail('NODE_PATH', 'remove external package search paths')
  }

  owned('package.json')
  const manifest = JSON.parse(fs.readFileSync('package.json', 'utf8'))

  for (const pattern of manifest.workspaces) {
    const group = pattern.split('/')[0]

    if (!/^[a-z0-9-]+$/.test(group)) {
      fail(pattern, 'invalid workspace root')
    }

    owned(group)
    owned(path.join(group, 'package.json'))
    checkTree(path.join(group, 'node_modules'))
    if (pattern.endsWith('/*')) {
      for (const entry of fs.readdirSync(group, { withFileTypes: true })) {
        if (entry.isSymbolicLink()) {
          owned(path.join(group, entry.name))
        } else if (entry.isDirectory()) {
          owned(path.join(group, entry.name, 'package.json'))
        }
      }
    }
  }

  const workspaces = workspaceCatalog(root)
  const owners = new Map(
    workspaces.map(({ name, dir }) => [name, path.resolve(dir)])
  )

  for (const { dir, manifest: data } of [
    { dir: '.', manifest },
    ...workspaces
  ]) {
    checkTree(path.join(dir, 'node_modules'))
    checkTree(path.join(dir, 'dist'))
    if (beforeInstall) {
      continue
    }

    const dependencies = new Set([
      ...Object.keys(data.dependencies ?? {}),
      ...Object.keys(data.devDependencies ?? {})
    ])

    if (dir === '.') {
      for (const name of owners.keys()) {
        dependencies.add(name)
      }
    }

    for (const name of dependencies) {
      if (
        !/^(?:@[^/]+\/)?[^/]+$/.test(name) ||
        name.split('/').some((part) => part.startsWith('.'))
      ) {
        fail(name, 'invalid package name')
      }

      let at = dir
      let file = path.join(at, 'node_modules', name)

      while (!local(file) && at !== '.') {
        at = path.dirname(at)
        file = path.join(at, 'node_modules', name)
      }

      if (!local(file) || !local(path.join(file, 'package.json'))) {
        fail(name, 'missing local install for ' + dir)
      }

      if (owners.has(name) && local(file) !== owners.get(name)) {
        fail(file, 'workspace resolves to the wrong owner')
      }
    }
  }
}

if (import.meta.main) {
  const mode = process.argv[2]

  if (
    process.argv.length > 3 ||
    ![undefined, '--before-install', '--initial-checkout', '--commit'].includes(
      mode
    )
  ) {
    throw new Error('Unexpected worktree check arguments')
  }

  if (mode !== '--commit' || !existingCheckout()) {
    checkWorktree({
      beforeInstall:
        mode === '--before-install' || mode === '--initial-checkout'
    })
  }

  if (mode === '--initial-checkout') {
    console.error(
      'Worktree isolation enabled. Never borrow node_modules, workspace links or dist.\n' +
        'Run yarn install --immutable here, then yarn hooks:install. Before tests or builds, run\n' +
        'node "$(git rev-parse --git-path hooks/worktree-guard/ci/worktree-isolation.mjs)"'
    )
  }
}
