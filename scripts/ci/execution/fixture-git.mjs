import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { spawnSync } from 'node:child_process'
import { consumeGit } from './node-probes.mjs'

// These are argv tokens, never shell commands. Only exact fixture-local
// history operations are admitted. Keep Git outside the source repository.
const forms = [
  /^init -q$/,
  /^config user\.name (?:Fixture|Release fixture)$/,
  /^config user\.email (?:release-)?fixture@example\.test$/,
  /^add \.$/,
  /^commit (?:--allow-empty )?-qm [\w .,-]+$/,
  /^checkout -q --detach SHA$/,
  /^merge --squash SHA$/,
  /^update-ref refs\/remotes\/origin\/main SHA$/,
  /^revert --no-edit HEAD$/,
  /^merge-base (?:--is-ancestor )?SHA (?:SHA|refs\/remotes\/origin\/main)$/,
  /^rev-parse (?:HEAD|(?:--verify --end-of-options )?SHA\^\{(?:commit|tree)\})$/,
  /^diff --name-only (?:--no-renames )?-z SHA(?: SHA)? --$/,
  /^ls-files (?:--cached )?--others --exclude-standard -z$/,
  /^ls-tree -r --name-only -z SHA$/,
  /^ls-tree --name-only SHA -- scripts\/cloudflare-release-guidance\.mjs$/,
  /^show SHA:(?:(?:apps|create-app|packages)\/[\w-]+\/package\.json|docs\/ai\/framework\/decisions\/releases\/unreleased\.md)$/
]

const taskForms = [
  /^init -q -b feature\/task$/,
  /^config user\.name Task Context Test$/,
  /^config user\.email task-context@example\.test$/,
  /^branch (?:--show-current|-m main)$/,
  /^merge-base --is-ancestor SHA HEAD$/,
  /^show SHA:docs\/ai\/framework\/plans\/(?:example|unmerged)\.md$/
]
const freezeForms = [
  /^ls-files --cached --others --exclude-standard -z -- apps\/asyra-design packages domain-knowledge package\.json yarn\.lock \.yarnrc\.yml$/
]

const safetyForms = [
  /^init -q -b (?:main|codex\/(?:ordinary-work|unsafe-command-proof|different-repository))$/,
  /^config user\.name Agent Safety Test$/,
  /^config user\.email agent-safety@example\.test$/,
  /^add (?:-- )?tracked\.txt$/,
  /^branch --show-current$/,
  /^rev-parse (?:--show-toplevel|--path-format=absolute --git-common-dir)$/
]
const linkPattern =
  /^tmp\/agent-safety-(?:link|mixed)-[\w-]+\/(?:feature|second-feature)$/

// A fixture can only remove links it created earlier in this run.
function worktreeChange(links, cwd, args) {
  const adding = args[1] === 'add'
  const target = args[adding ? 5 : 3]

  assert.match(path.relative(process.cwd(), target), linkPattern)
  assert.equal(path.resolve(target), target)
  assert.equal(fs.realpathSync(path.dirname(target)), path.dirname(target))
  if (adding) {
    assert.deepEqual(args, [
      'worktree',
      'add',
      '-q',
      '-b',
      args[4],
      target,
      'HEAD'
    ])
    assert.match(
      args[4],
      /^codex\/(?:linked-feature|mixed-targets|second-feature|merge-destination)$/
    )
    assert.ok(!links.has(target) && !fs.existsSync(target))

    return () => links.set(target, cwd)
  }

  assert.deepEqual(args, ['worktree', 'remove', '--force', target])
  assert.equal(links.get(target), cwd)
  assert.equal(fs.realpathSync(target), target)

  return () => links.delete(target)
}

export function gitFixture(counts) {
  const links = new Map()
  const initialized = new Set()

  return function run({ file, method, args, cwd }) {
    assert.ok(file === 'git' && method === 'execFileSync')
    assert.ok(
      Array.isArray(args) &&
        args.every(
          (value, i) =>
            typeof value === 'string' &&
            !/[\0\r\n]|SHA/.test(value) &&
            (!/\s/.test(value) ||
              (i === args.length - 1 && ['commit', 'config'].includes(args[0])))
        )
    )
    const [action] = args

    assert.ok(
      counts[action] ||
        Object.keys(counts).some(
          (k) => k.startsWith(action + ' ') && counts[k] > 0
        )
    )
    const command = args.join(' ').replace(/\b[a-f0-9]{40}\b/g, 'SHA')

    const relative = path.relative(process.cwd(), cwd)
    const linked = links.has(cwd)
    const safety = /^tmp\/agent-safety-hook-[\w-]+$/.test(relative)
    const permitted = linked ? [] : [...forms]
    let complete

    if (safety || linked) {
      assert.ok(counts.worktree !== undefined)
      if (action === 'worktree') {
        assert.ok(safety)
        complete = worktreeChange(links, cwd, args)
      }

      if (linked) {
        assert.ok(['branch', 'rev-parse'].includes(action))
      }

      permitted.push(...safetyForms)
    }

    if (relative.startsWith('tmp/consumer-git-')) {
      permitted.push(/^rev-parse --abbrev-ref HEAD$/)
    }

    if (relative.startsWith('tmp/task-context-')) {
      permitted.push(...taskForms)
    }

    if (relative.startsWith('tmp/source-freeze-')) {
      permitted.push(...freezeForms)
    }

    assert.ok(
      complete || permitted.some((form) => form.test(command)),
      'Unplanned Git arguments - ' + command
    )

    if (!safety && !linked) {
      assert.match(
        relative,
        /^tmp\/(?:consumer-git|changeset-version|framework-publisher-fixture|release-guidance|task-context|source-freeze|closeout-history)-[\w-]+$/
      )
    }

    assert.equal(cwd, path.resolve(relative))
    assert.equal(fs.realpathSync(cwd), cwd)
    const git = path.join(cwd, '.git')

    if (linked) {
      assert.ok(initialized.has(links.get(cwd)) && fs.lstatSync(git).isFile())
      const root = path.join(
        links.get(cwd),
        '.git',
        'worktrees',
        path.basename(cwd)
      )

      assert.equal(fs.readFileSync(git, 'utf8').trim(), 'gitdir: ' + root)
      assert.equal(fs.realpathSync(root), root)
    } else if (action === 'init') {
      assert.ok(!initialized.has(cwd) && !fs.existsSync(git))
      initialized.add(cwd)
    } else {
      assert.ok(initialized.has(cwd) && fs.lstatSync(git).isDirectory())
    }

    const env = fixtureEnvironment(cwd)
    const { error, status, pid, stdout, stderr } = spawnSync('git', args, {
      cwd,
      env,
      encoding: 'utf8',
      maxBuffer: 1024 * 1024
    })

    if (error) {
      throw error
    }

    if (status === 0) {
      complete?.()
    }

    const event = { probe: 'git', pid, action, status }

    consumeGit(counts, event)

    return { event, stdout, stderr }
  }
}

export function fixtureEnvironment(cwd) {
  return {
    PATH: process.env.PATH,
    LANG: 'C',
    TZ: 'UTC',
    GIT_CONFIG_NOSYSTEM: '1',
    GIT_CONFIG_GLOBAL: '/dev/null',
    GIT_CEILING_DIRECTORIES: path.dirname(cwd),
    GIT_CONFIG_COUNT: '1',
    GIT_CONFIG_KEY_0: 'core.hooksPath',
    GIT_CONFIG_VALUE_0: '/dev/null',
    GIT_TERMINAL_PROMPT: '0',
    GIT_ALLOW_PROTOCOL: ''
  }
}
