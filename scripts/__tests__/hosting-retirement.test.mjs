import assert from 'node:assert/strict'
import { readFileSync } from 'node:fs'
import test from 'node:test'
import { checkDelivery } from '../ci/naming/text.mjs'

test('retired provider files and installer commands cannot return under another project root', () => {
  for (const file of [
    'vercel.json',
    '.vercelignore',
    'apps/sample/vercel.json',
    'packages/sample/vercel.ts'
  ]) {
    assert.throws(() => checkDelivery(file, '{}'), /deployment/)
  }

  for (const entry of [
    'README.md',
    'scripts/release.js',
    'docs/public/start/install-skill.md'
  ]) {
    assert.throws(
      () => checkDelivery(entry, 'npx skills add example'),
      /deployment/
    )
    assert.throws(() => checkDelivery(entry, 'vercel'), /deployment/)
  }
})

test('the public homepage and deployment triggers match the current delivery contract', () => {
  const manifest = JSON.parse(readFileSync('package.json', 'utf8'))

  assert.equal(manifest.homepage, 'https://asyra-framework.pages.dev')
  for (const workflow of [
    readFileSync('.github/workflows/app-cloudflare.yml', 'utf8'),
    readFileSync('.github/workflows/site-cloudflare.yml', 'utf8')
  ]) {
    assert.match(workflow, /workflow_dispatch:/)
    assert.doesNotMatch(
      workflow,
      /^ {2}(push|pull_request|workflow_run|schedule):/m
    )
  }
})
