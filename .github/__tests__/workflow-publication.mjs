import assert from 'node:assert/strict'
import path from 'node:path'
import {
  blocking,
  condition,
  checkpoint,
  directory,
  expression as ref,
  lines,
  requireValues,
  runContext
} from './workflow-values.mjs'

const enabled = "steps.current.outputs.publish == 'true'"
const provider = {
  CLOUDFLARE_API_TOKEN: ref('secrets.CLOUDFLARE_API_TOKEN'),
  CLOUDFLARE_ACCOUNT_ID: ref('vars.CLOUDFLARE_ACCOUNT_ID')
}

function deployTarget(command, root, expected, project, context) {
  assert.ok(typeof command === 'string' && !/[\n\r\t]/.test(command), context)
  const args = command.match(/(?:\$\{\{[^}]+\}\}|[^\s$])+/g) ?? []

  assert.equal(args.join(' '), command.trim().replace(/ +/g, ' '), context)
  const [pages, deploy, folder, ...flags] = args

  assert.equal(pages, 'pages', context)
  assert.equal(deploy, 'deploy', context)
  assert.deepEqual(
    flags.sort(),
    [
      '--project-name=' + project,
      '--branch=main',
      '--commit-hash=' + ref('env.SOURCE_SHA')
    ].sort(),
    context
  )
  // Only parent navigation out of the isolated CLI directory is permitted.
  // Do not collapse unknown path components, expressions or symlinks.
  assert.ok(
    !folder.startsWith('/') && !/[^./]\/(?:\.\/)*\.\.(?:\/|$)/.test(folder),
    context
  )
  assert.equal(
    path.posix.join(directory(root), folder).replace(/\/$/, ''),
    expected,
    context
  )
}

function siteVerification(run) {
  const [ready, smoke, marker, ...rest] = lines(run)

  return (
    !rest.length &&
    ready === 'node scripts/wait-for-http.mjs "$SITE_URL" HEAD 60000' &&
    smoke === 'node apps/asyra-framework-site/scripts/production-smoke.mjs' &&
    marker ===
      [
        `node --input-type=module -e "import assert from 'node:assert/strict';`,
        `const response = await fetch(process.env.SITE_URL + '/deployment-version.json', { cache: 'no-store' });`,
        'assert.equal(response.status, 200);',
        'assert.equal((await response.json()).sourceSha, process.env.SOURCE_SHA);"'
      ].join(' ')
  )
}

export function checkPublication(workflow, job, kind, context) {
  const app = kind === 'app'
  const owner = app ? ref('matrix.app') : "'asyra-framework'"
  const project = app ? ref('matrix.project') : owner
  const source = { SOURCE_SHA: ref('github.sha') }
  // The website owner checks the canonical public origin. Every
  // publication and smoke check must agree with that same site.
  const origin = app ? ref('matrix.origin') : workflow.env.NEXT_PUBLIC_SITE_URL

  assert.ok(origin, context + ' - deployment origin')
  const target = app ? { DEPLOYED_APP: owner } : { SITE_URL: origin }
  const approved = job.environment

  assert.equal(approved?.name, 'website-production', context)
  assert.equal(approved.url, origin, context)
  if (!app) {
    assert.equal(job.env?.RELEASE_OWNER, 'asyra-framework', context)
  }

  const download = job.steps.find((s) =>
    s.uses?.startsWith('actions/download-artifact@')
  )
  const expected = path.posix
    .join(download.with.path, app ? owner : '.')
    .replace(/\/$/, '')

  const gate = (mode) =>
    checkpoint(
      workflow,
      job,
      {
        run:
          'node scripts/cloudflare-release-guidance.mjs ' + mode + ' ' + owner,
        when: enabled,
        env: {
          ...source,
          ...provider,
          ...(mode === 'restore' ? { GH_REPO: ref('github.repository') } : {})
        }
      },
      context
    )

  const prepare = gate('prepare')
  const restore = gate('restore')
  const check = gate('check')
  const checkpointIndex = job.steps.findIndex(
    (s) => s.id === 'guidance-checkpoint'
  )

  assert.ok(
    restore < prepare && prepare < checkpointIndex && checkpointIndex < check,
    context
  )
  const authorized = new Set([restore, prepare, check])

  if (app) {
    const ensure = checkpoint(
      workflow,
      job,
      {
        run: 'node scripts/app-cloudflare.mjs ensure-project "$DEPLOYED_APP"',
        when: enabled,
        env: { ...provider, ...target }
      },
      context
    )

    authorized.add(ensure)
    assert.ok(ensure > checkpointIndex && ensure < check, context)
  }

  const deploy = job.steps.find((s) => s.id === 'deploy')

  assert.ok(deploy?.uses?.startsWith('cloudflare/wrangler-action@'), context)
  blocking(deploy, context)
  assert.equal(condition(deploy.if), enabled, context)
  requireValues(runContext(workflow, job, deploy).env, source, context)
  const { command, workingDirectory, ...options } = deploy.with

  assert.deepEqual(
    options,
    {
      apiToken: provider.CLOUDFLARE_API_TOKEN,
      accountId: provider.CLOUDFLARE_ACCOUNT_ID,
      wranglerVersion: '4.149.0',
      packageManager: 'npm'
    },
    context
  )
  assert.equal(directory(workingDirectory), 'tmp/cloudflare-cli', context)
  deployTarget(command, workingDirectory, expected, project, context)

  const verify = checkpoint(
    workflow,
    job,
    {
      id: 'verify',
      when: enabled,
      env: { ...source, ...target },
      ...(app
        ? { run: 'node scripts/app-cloudflare.mjs verify "$DEPLOYED_APP"' }
        : { match: siteVerification })
    },
    context
  )
  const record = checkpoint(
    workflow,
    job,
    {
      run: 'node scripts/cloudflare-release-guidance.mjs record ' + owner,
      when: "always() && steps.deploy.outcome != 'skipped' && steps.deploy.outcome != ''",
      env: {
        ...source,
        DEPLOYMENT_ID: ref('steps.deploy.outputs.pages-deployment-id'),
        DEPLOY_OUTCOME: ref('steps.deploy.outcome'),
        VERIFY_OUTCOME: ref('steps.verify.outcome')
      }
    },
    context
  )

  assert.ok(
    check < job.steps.indexOf(deploy) &&
      job.steps.indexOf(deploy) < verify &&
      verify < record,
    context + ' - publish order'
  )

  return authorized
}
