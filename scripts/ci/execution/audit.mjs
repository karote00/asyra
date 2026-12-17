import { URL } from 'node:url'
import assert from 'node:assert/strict'
import path from 'node:path'
import fs from 'node:fs'
import { spawnSync } from 'node:child_process'
import { isolatedTree } from './materialize.mjs'
import { dependencyManifest } from '../operations/advisories.mjs'
import { readFindings, runAudit } from '../../security-audit.mjs'
import { isDigest } from '../planning/identity.mjs'

const required = ['recursive', 'direct']

function command(scope) {
  assert.ok(required.includes(scope))

  return [
    'npm',
    'audit',
    '--all',
    ...(scope === 'recursive' ? ['--recursive'] : []),
    '--severity',
    'high',
    '--json',
    '--no-deprecations'
  ]
}

export function verifyAudit(
  { operation, tools, advisories },
  { pid, observed }
) {
  assert.equal(operation.id, 'audit:dependencies')
  assert.deepEqual(operation.args, ['security:audit'])
  assert.deepEqual(tools, [])
  assert.ok(isDigest(advisories))
  assert.equal(observed.advisories, advisories)
  assert.equal(observed.pid, pid)
  assert.equal(observed.scans.length, 2)
  const started = new Set([pid])

  for (const [i, scope] of required.entries()) {
    const scan = observed.scans[i]

    assert.equal(scan.scope, scope)
    assert.deepEqual(scan.args, command(scope))
    assert.ok(
      Number.isSafeInteger(scan.pid) && scan.pid > 0 && !started.has(scan.pid)
    )
    started.add(scan.pid)
    assert.equal(scan.signal, null)
    assert.equal(scan.error, undefined)
    assert.equal(typeof scan.stderr, 'string')
    assert.equal(typeof scan.stdout, 'string')
    const findings = readFindings({ ...scan, status: scan.exitCode })

    assert.equal(scan.findings, findings.length)
    if (scope === 'direct') {
      assert.equal(findings.length, 0, 'Direct advisory')
    }
  }

  assert.equal(
    observed.status,
    observed.scans[0].findings ? 'passed-with-transitive-findings' : 'passed'
  )
}

export function audit({ item, source, parent }) {
  const { operation: op, key, advisories } = item

  assert.equal(op.runner, 'audit')
  assert.equal(op.cwd, '.')
  assert.ok(isDigest(advisories))
  assert.deepEqual(
    source.bytes('scripts/security-audit.mjs'),
    fs.readFileSync(new URL('../../security-audit.mjs', import.meta.url)),
    'Audit policy differs from worker'
  )

  const emit = (stream) => (message) => stream.write(message)

  return isolatedTree({ op, parent, source }, ({ cwd }) => {
    for (const file of op.inputs.filter(
      (f) => path.basename(f) === 'package.json'
    )) {
      const manifest = dependencyManifest(JSON.parse(source.bytes(file)))

      assert.deepEqual(manifest, op.projects[file])
      const target = path.join(cwd, file)

      fs.unlinkSync(target)
      fs.writeFileSync(target, JSON.stringify(manifest), {
        flag: 'wx',
        mode: 0o444
      })
    }

    let next = 0
    const result = runAudit({
      cwd,
      parent: path.join(parent, 'advisories'),

      scan(name, args, options) {
        assert.equal(name, 'yarn')
        assert.deepEqual(args, command(required[next++]))
        assert.equal(options.cwd, cwd)

        return spawnSync('yarn', args, {
          ...options,
          env: {
            PATH: process.env.PATH,
            HOME: process.env.HOME,
            TMPDIR: cwd,
            LANG: 'C',
            CI: 'true',
            COREPACK_ENABLE_NETWORK: '0',
            COREPACK_ENABLE_AUTO_PIN: '0',
            YARN_IGNORE_PATH: 'true',
            YARN_ENABLE_TELEMETRY: 'false',
            YARN_ENABLE_SCRIPTS: 'false',
            YARN_GLOBAL_FOLDER: path.join(cwd, '.state')
          }
        })
      },

      stdout: emit(process.stdout),
      stderr: emit(process.stderr)
    })
    const { directory: target, summary, exitCode } = result

    assert.equal(
      exitCode,
      0,
      'Audit failure - ' + summary.status + ' - ' + target
    )
    const scans = JSON.parse(
      fs.readFileSync(path.join(target, 'summary.json'))
    ).scans.map((scan) => ({
      ...scan,
      stdout: fs.readFileSync(
        path.join(target, scan.scope + '.ndjson'),
        'utf8'
      ),
      stderr: fs.readFileSync(
        path.join(target, scan.scope + '.stderr.log'),
        'utf8'
      )
    }))
    const pid = process.pid
    const observed = { pid, advisories, scans, status: summary.status }
    const report = { id: op.id, key, status: 'passed', pid, observed }

    verifyAudit(item, report)

    return report
  })
}
