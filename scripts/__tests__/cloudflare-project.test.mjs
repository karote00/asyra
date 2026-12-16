import assert from 'node:assert/strict'
import path from 'node:path'
import { mkdtemp, mkdir, rm } from 'node:fs/promises'
import test from 'node:test'
import { ensureProject } from '../cloudflare-release-guidance.mjs'

test('project admission validates existing fixed projects and their identity', async () => {
  const result = {
    name: 'asyra-design',
    production_branch: 'main',
    subdomain: 'asyra-design.pages.dev'
  }

  {
    const calls = []

    await ensureProject('asyra-design', {
      accountId: 'a'.repeat(32),
      token: 'test-token',

      request: async (url, options) => {
        calls.push({ url, options })

        return {
          ok: true,

          json: async () => ({ success: true, result })
        }
      }
    })
    assert.equal(calls.length, 1)
    assert.ok(calls[0].url.endsWith('/pages/projects/asyra-design'))
    assert.equal(calls[0].options.redirect, 'error')
  }

  for (const status of [401, 403, 429, 500]) {
    let count = 0

    await assert.rejects(
      ensureProject('asyra-design', {
        accountId: 'a'.repeat(32),
        token: 'test-token',

        request: async () => {
          count++

          return { ok: false, status }
        }
      }),
      /request failed/
    )
    assert.equal(count, 1, 'An uncertain failure must not create a project')
  }

  for (const mismatch of [
    { name: 'other' },
    { production_branch: 'other' },
    { subdomain: 'other.pages.dev' },
    { source: { type: 'github' } }
  ]) {
    await assert.rejects(
      ensureProject('asyra-design', {
        accountId: 'a'.repeat(32),
        token: 'test-token',

        request: async () => ({
          ok: true,

          json: async () => ({
            success: true,
            result: { ...result, ...mismatch }
          })
        })
      })
    )
  }
})

test('direct project creation stops before POST without matching release guidance', async (t) => {
  const tmp = path.resolve(import.meta.dirname, '../../tmp')

  await mkdir(tmp, { recursive: true })
  const root = await mkdtemp(path.join(tmp, 'missing-guidance-'))

  t.after(() => rm(root, { recursive: true, force: true }))
  const calls = []

  await assert.rejects(
    ensureProject('asyra-design', {
      root,
      accountId: 'a'.repeat(32),
      token: 'test-token',

      request: async (url, options) => {
        calls.push(options.method ?? 'GET')

        return { status: 404 }
      }
    }),
    /Missing release guidance/
  )
  assert.deepEqual(calls, ['GET'])
})
