import fs from 'node:fs'
import path from 'node:path'
import assert from 'node:assert/strict'
import { gzipSync, gunzipSync } from 'node:zlib'
import { digest, validateCandidate } from '../planning/identity.mjs'
import { packPlan, unpackPlan } from '../planning/dispatch.mjs'

function write(file, text) {
  fs.mkdirSync(path.dirname(file), { recursive: true })
  fs.writeFileSync(file, gzipSync(text, { level: 1 }), {
    mode: 0o600,
    flag: 'wx'
  })
}

function read(file) {
  assert.ok(
    fs.lstatSync(file).isFile() && fs.realpathSync(file) === path.resolve(file)
  )

  return gunzipSync(fs.readFileSync(file), {
    maxOutputLength: 512 * 1024 * 1024
  }).toString('utf8')
}

export function storePlan(dir, plan) {
  const { output, content } = packPlan(plan)

  validateCandidate(plan.identity)
  write(path.join(dir, 'plan.gz'), content)

  return output
}

export function readPlan(dir, token, current) {
  const plan = unpackPlan(read(path.join(dir, 'plan.gz')), token)

  validateCandidate(current)
  assert.deepEqual(plan.identity, current)

  return plan
}

function name(id) {
  assert.match(id, /^g(?:0|[1-9]\d{0,2})$/)

  return id + '.gz'
}

function check(plan, group, key) {
  assert.ok(plan.groups.some((item) => item.id === group.id))
  assert.deepEqual(group.identity, plan.identity)
  assert.equal(group.plan, key)
  assert.equal(group.status, 'success')
}

export function storeGroup(dir, plan, group) {
  check(plan, group, digest(plan))
  write(path.join(dir, 'groups', name(group.id)), JSON.stringify(group))
}

export function verifyWorkerStatus(plan, status) {
  assert.equal(
    status,
    plan.groups.length ? 'success' : 'skipped',
    'Unexpected worker outcome'
  )
}

export function readGroups(dir, plan) {
  const folder = path.join(dir, 'groups')
  const files = fs.existsSync(folder) ? fs.readdirSync(folder) : []

  assert.deepEqual(
    files.sort(),
    plan.groups.map(({ id }) => name(id)).sort(),
    'Missing or surplus group files'
  )
  const key = digest(plan)

  return plan.groups.map(({ id }) => {
    const result = JSON.parse(read(path.join(folder, name(id))))

    assert.equal(result.id, id)
    check(plan, result, key)

    return result
  })
}
