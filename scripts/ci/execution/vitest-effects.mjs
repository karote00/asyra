import { viteBindings, cssBindings } from './tool-process.mjs'
import assert from 'node:assert/strict'
import fs from 'node:fs'
import path from 'node:path'
import { runtimeReadFlags } from './grants.mjs'
import { verifyFixture } from './vitest-fixture.mjs'

function configModules(op) {
  if (
    !op.tools.includes('vite') ||
    !op.inputs.some((file) =>
      /^vite\.config\.[cm]?[jt]s$/.test(path.posix.relative(op.owner, file))
    )
  ) {
    return []
  }

  return op.tools.includes('@tailwindcss/vite')
    ? [...viteBindings, ...cssBindings]
    : [...viteBindings]
}

function imageModule(version) {
  assert.match(version, /^\d+\.\d+\.\d+$/)
  const name = 'sharp-' + process.platform + '-' + process.arch

  return '@img/' + name + '/lib/' + name + '-' + version + '.node'
}

export function moduleGrants(op, tool, flags) {
  if (op.thread) {
    assert.equal(op.thread.tool, '@visioncortex/vtracer')
    assert.ok(op.tools.includes(op.thread.tool))
    assert.ok(Number.isSafeInteger(op.thread.count) && op.thread.count > 0)
    flags.push('--allow-worker')
  }

  const nativeModules = configModules(op)
  const loaders = nativeModules.length ? ['vite'] : []

  if (nativeModules.length && op.tools.includes('@tailwindcss/vite')) {
    loaders.push('@tailwindcss/vite')
  }

  if (op.tools.includes('sharp')) {
    loaders.push('sharp')
    const manifest = path.join(tool.path, 'sharp/package.json')
    const { version } = JSON.parse(fs.readFileSync(manifest, 'utf8'))

    assert.equal(version, op.imageVersion)
    nativeModules.push(imageModule(version))
  }

  if (nativeModules.length) {
    flags.push('--allow-addons', ...runtimeReadFlags(loaders))
  }

  return nativeModules
}

export function verifyEffects(op, observed, pid) {
  assert.ok(Array.isArray(observed.threads))
  assert.equal(observed.threads.length, op.thread?.count ?? 0)
  const seen = new Set()

  for (const event of observed.threads) {
    const { threadId } = event

    assert.ok(
      Number.isSafeInteger(threadId) && threadId > 0 && !seen.has(threadId)
    )
    seen.add(threadId)
    assert.deepEqual(event, {
      threadId,
      tool: op.thread.tool,
      program: op.thread.program
    })
  }

  verifyFixture(op.fixture, observed.fixture, pid, observed.pid)

  const allowed = configModules(op)

  assert.ok(Array.isArray(observed.nativeModules))
  if (allowed.length) {
    assert.ok(
      observed.nativeModules.includes(allowed[0]),
      'Missing Rolldown observation'
    )
  }

  for (const file of observed.nativeModules) {
    if (op.tools.includes('sharp') && file.startsWith('@img/sharp-')) {
      assert.equal(file, imageModule(op.imageVersion))
    } else {
      assert.ok(allowed.includes(file), 'Unexpected test module - ' + file)
    }
  }
}
