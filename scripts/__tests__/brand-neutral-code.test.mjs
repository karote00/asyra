import {
  identityRules,
  identifierSource,
  identityManifest
} from '../ci/naming/identity.mjs'
import { checkCopy, requiredCopy } from '../ci/naming/copy.mjs'
import assert from 'node:assert/strict'
import {
  authoredInputs,
  checkHomePaths,
  trackedFiles
} from '../ci/authored-files.mjs'
import fs from 'node:fs'
import path from 'node:path'
import test from 'node:test'
import { fileURLToPath } from 'node:url'

const repositoryRoot = path.resolve(
  path.dirname(fileURLToPath(import.meta.url)),
  '../..'
)

const readJson = (filePath) => JSON.parse(fs.readFileSync(filePath, 'utf8'))

const rootManifest = readJson(path.join(repositoryRoot, 'package.json'))
const referenceAppManifest = readJson(
  path.join(repositoryRoot, 'apps/asyra-design/package.json')
)
const selected = authoredInputs()
const files = selected ?? trackedFiles()
const sourceFiles = files
  .filter(identifierSource)
  .map((relativePath) => path.join(repositoryRoot, relativePath))
  .filter((filePath) => fs.existsSync(filePath))

// Identity allowlists depend on the public names in other manifests.
const manifestPaths = (
  selected ? trackedFiles('package.json', '*/package.json') : files
)
  .filter(identityManifest)
  .map((file) => path.join(repositoryRoot, file))
  .filter((file) => fs.existsSync(file))
const manifests = manifestPaths.map(readJson)

const {
  isAllowedPublicIdentity,
  repositoryBrand,
  repositoryDisplayName,
  referenceAppDisplayName,
  canvasComponentName,
  canvasComponentOwners,
  retainedWireIdentityOwnerPaths,
  identifiers
} = identityRules({
  repositoryRoot,
  rootManifest,
  referenceAppManifest,
  manifests
})

test('only the three public HTTPS App origins are deployment data', () => {
  for (const owner of [
    'scripts/cloudflare-targets.mjs',
    'scripts/__tests__/app-cloudflare.test.mjs'
  ]) {
    const file = path.join(repositoryRoot, owner)

    for (const subdomain of ['design', 'fieldscope', 'sim']) {
      const origin = `https://${subdomain}.${repositoryBrand}.dev`

      assert.ok(
        isAllowedPublicIdentity(repositoryBrand, `origin: '${origin}'`, file)
      )
      for (const line of [
        `const ${repositoryBrand} = '${origin}'`,
        `origin: '${origin}.example.org'`,
        `origin: 'https://other.${repositoryBrand}.dev'`
      ]) {
        assert.equal(
          isAllowedPublicIdentity(repositoryBrand, line, file),
          false
        )
      }

      assert.equal(
        isAllowedPublicIdentity(
          repositoryBrand,
          `origin: '${origin}'`,
          path.join(repositoryRoot, 'scripts/other.mjs')
        ),
        false
      )
    }
  }
})

test('the official domain is URL data only in its deployment owners', () => {
  const origin = `https://${repositoryBrand}.dev`
  const owners = [
    '.github/workflows/site-cloudflare.yml',
    '.github/__tests__/site-cloudflare.test.mjs'
  ]

  for (const owner of owners) {
    const filePath = path.join(repositoryRoot, owner)

    assert.equal(
      isAllowedPublicIdentity(repositoryBrand, `url: '${origin}'`, filePath),
      true
    )
    for (const line of [
      `const ${repositoryBrand} = '${origin}'`,
      `url: '${origin}.example.com'`,
      `url: 'https://${repositoryBrand}.example'`,
      `const key = '${repositoryBrand}'`
    ]) {
      assert.equal(
        isAllowedPublicIdentity(repositoryBrand, line, filePath),
        false
      )
    }
  }

  assert.equal(
    isAllowedPublicIdentity(
      repositoryBrand,
      `url: '${origin}'`,
      path.join(repositoryRoot, 'scripts/example.mjs')
    ),
    false
  )
})

test('the public canvas identity stays with the React export and its consumer', () => {
  for (const file of [
    ...canvasComponentOwners,
    'packages/core/src/core.ts',
    'sdk/sdk-components/src/canvas.ts'
  ]) {
    assert.equal(
      isAllowedPublicIdentity(
        canvasComponentName,
        canvasComponentName,
        path.join(repositoryRoot, file)
      ),
      canvasComponentOwners.has(file)
    )
  }
})

test('the public Design component identity stays with its exports and consumer', () => {
  const identity = referenceAppDisplayName.replaceAll(' ', '')

  const accepted = (file) =>
    isAllowedPublicIdentity(identity, identity, path.join(repositoryRoot, file))

  assert.equal(accepted('sdk/design/src/react/board.ts'), true)
  assert.equal(accepted('sdk/design/src/element.ts'), false)
  assert.equal(accepted('packages/core/src/core.ts'), false)
})

test('plugin distribution identities remain scoped to quoted owner data', () => {
  const token = `${repositoryBrand}-skill`
  const owner = path.join(repositoryRoot, 'scripts/developer-agent-bundle.mjs')

  assert.equal(
    isAllowedPublicIdentity(token, `const name = '${token}'`, owner),
    true
  )
  assert.equal(
    isAllowedPublicIdentity(token, `const ${token} = true`, owner),
    false
  )
  assert.equal(
    isAllowedPublicIdentity(
      `${token}-state`,
      `const name = '${token}-state'`,
      owner
    ),
    false
  )
  assert.equal(
    isAllowedPublicIdentity(
      token,
      `const name = '${token}'`,
      path.join(repositoryRoot, 'apps/example.ts')
    ),
    false
  )
})

test('previous plugin identity is retained only for CI diff input classification', () => {
  const token = `${repositoryBrand}-developer`

  for (const relative of [
    'scripts/ci-relationships.json',
    'scripts/__tests__/ci-scope.test.mjs'
  ]) {
    assert.equal(
      isAllowedPublicIdentity(
        token,
        `const path = '${token}'`,
        path.join(repositoryRoot, relative)
      ),
      true
    )
  }

  for (const relative of [
    'scripts/developer-agent-bundle.mjs',
    'apps/example.ts'
  ]) {
    assert.equal(
      isAllowedPublicIdentity(
        token,
        `const path = '${token}'`,
        path.join(repositoryRoot, relative)
      ),
      false
    )
  }
})

test('Official display names remain distinct from branded code identifiers', () => {
  const fixturePath = path.join(repositoryRoot, 'apps/example.ts')

  assert.equal(
    isAllowedPublicIdentity(
      repositoryDisplayName,
      `const message = '${referenceAppDisplayName} is ready'`,
      fixturePath
    ),
    true
  )
  assert.equal(
    isAllowedPublicIdentity(
      repositoryDisplayName,
      `const ${repositoryDisplayName} = true`,
      fixturePath
    ),
    false
  )
  assert.equal(
    isAllowedPublicIdentity(
      repositoryBrand,
      `const storageKey = '${repositoryBrand}'`,
      fixturePath
    ),
    false
  )
  assert.equal(
    isAllowedPublicIdentity(
      'asyra-framework-demo',
      "const demoUrl = 'https://asyra-design.pages.dev/?fileId=asyra-framework-demo'",
      fixturePath
    ),
    true
  )
  const brandedCamelCase = `${repositoryBrand}FrameworkDemo`

  assert.equal(
    isAllowedPublicIdentity(
      brandedCamelCase,
      `const ${brandedCamelCase} = true`,
      fixturePath
    ),
    false
  )
})

test('retained Sim wire identities are allowed only as exact load-migration data', () => {
  for (const relativePath of retainedWireIdentityOwnerPaths) {
    const filePath = path.join(repositoryRoot, relativePath)
    const token = `${repositoryBrand}-sim-project`

    assert.equal(
      isAllowedPublicIdentity(
        token,
        `const legacyFormat = '${token}'`,
        filePath
      ),
      true
    )
    assert.equal(
      isAllowedPublicIdentity(token, `const ${token} = true`, filePath),
      false
    )
    assert.equal(
      isAllowedPublicIdentity(
        `${token}-new`,
        `const key = '${token}-new'`,
        filePath
      ),
      false
    )
    assert.equal(
      isAllowedPublicIdentity(
        token,
        `const key = '${token}'`,
        path.join(repositoryRoot, 'apps/asyra-sim/src/ui/workbench.tsx')
      ),
      false
    )
  }
})

test('historical live evidence schema is retained only at its exact artifact path and field', () => {
  const relativePath =
    'apps/asyra-sim/evidence/live-200mm-first-contact-a61a7d778/diagnostics.json'
  const filePath = path.join(repositoryRoot, relativePath)
  const schema = `${repositoryBrand}-sim-live-playback-evidence/v1`
  const token = schema.slice(0, schema.indexOf('/'))
  const schemaLine = `  "schema": "${schema}",`
  const historicalEvidence = readJson(filePath)

  assert.equal(historicalEvidence.schema, schema)
  assert.equal(isAllowedPublicIdentity(token, schemaLine, filePath), true)
  assert.equal(
    isAllowedPublicIdentity(token, `const ${token} = true`, filePath),
    false
  )
  assert.equal(
    isAllowedPublicIdentity(
      token,
      schemaLine,
      path.join(repositoryRoot, 'apps/asyra-sim/src/ui/workbench.tsx')
    ),
    false
  )
  assert.equal(
    isAllowedPublicIdentity(
      token,
      schemaLine,
      path.join(
        repositoryRoot,
        'apps/asyra-sim/evidence/new-live-run/diagnostics.json'
      )
    ),
    false
  )
  assert.equal(
    isAllowedPublicIdentity(
      token,
      `  "schema": "${schema.slice(0, schema.indexOf('/'))}/v2",`,
      filePath
    ),
    false
  )
  assert.equal(
    isAllowedPublicIdentity(token, `  "producer": "${schema}",`, filePath),
    false
  )
})

test('authored paths reject absolute home paths while original evidence stays unchanged', () => {
  const candidates =
    selected ??
    files.filter((file) => fs.existsSync(path.join(repositoryRoot, file)))

  assert.deepEqual(checkHomePaths(candidates), [])
})

test('Active documentation and public surfaces preserve the Framework and product contracts', () => {
  if (!selected) {
    for (const file of requiredCopy) {
      assert.ok(files.includes(file), file)
    }
  }

  for (const file of files) {
    if (!file.startsWith('docs/ai/') && !requiredCopy.has(file)) {
      continue
    }

    const target = path.join(repositoryRoot, file)

    if (fs.existsSync(target)) {
      checkCopy(file, fs.readFileSync(target, 'utf8'), {
        repositoryDisplayName,
        referenceAppDisplayName
      })
    }
  }
})
test('Programmatic code and configuration use brand-neutral identifiers', () => {
  const violations = sourceFiles.flatMap((filePath) => {
    const source = fs.readFileSync(filePath, 'utf8')

    return identifiers(filePath, source)
  })

  assert.equal(
    violations.length,
    0,
    `${violations.length} brand-coupled code identifiers found:\n${violations
      .slice(0, 50)
      .map(({ file, line, token }) => `${file}:${line} ${token}`)
      .join('\n')}`
  )
})

// These are public distribution names, not new internal namespaces.
test('portable distribution identities remain limited to exact owners', () => {
  for (const owner of [
    '.claude-plugin/marketplace.json',
    'plugins/asyra-skill/.claude-plugin/plugin.json',
    'plugins/asyra-skill/bundle.config.json'
  ]) {
    assert.equal(
      isAllowedPublicIdentity(
        'asyra-skill',
        '"name": "asyra-skill"',
        path.join(repositoryRoot, owner)
      ),
      true
    )
    assert.equal(
      isAllowedPublicIdentity(
        'asyra-skill',
        'asyra-skill',
        path.join(repositoryRoot, owner)
      ),
      false
    )
  }

  assert.equal(
    isAllowedPublicIdentity(
      'asyra-skill',
      '"name": "asyra-skill"',
      path.join(repositoryRoot, 'packages/core/src/internal.ts')
    ),
    false
  )
})

test('projection eval admits only the maintained Skill reference path', () => {
  const owner = path.join(repositoryRoot, 'scripts/agent-evals/catalog.mjs')
  const line = "'plugins/asyra-skill/skills/asyra-skill/SKILL.md'"

  assert.equal(isAllowedPublicIdentity('asyra-skill', line, owner), true)
  assert.equal(
    isAllowedPublicIdentity('asyra-skill', "'asyra-skill'", owner),
    false
  )
  assert.equal(
    isAllowedPublicIdentity(
      'asyra-skill',
      line,
      path.join(repositoryRoot, 'packages/core/src/internal.ts')
    ),
    false
  )
})
