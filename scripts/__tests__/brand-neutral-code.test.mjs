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
const sourceExtensions = new Set([
  '.cjs',
  '.css',
  '.html',
  '.js',
  '.json',
  '.mjs',
  '.sh',
  '.ts',
  '.tsx',
  '.yaml',
  '.yml'
])
const ignoredDirectories = new Set([
  '.git',
  '.turbo',
  '.yarn',
  'coverage',
  'dist',
  'docs',
  'node_modules',
  'playwright-report',
  'test-results'
])

const readJson = (filePath) => JSON.parse(fs.readFileSync(filePath, 'utf8'))

const rootManifest = readJson(path.join(repositoryRoot, 'package.json'))
const repositoryBrand = rootManifest.name

const toDisplayName = (value) =>
  value
    .split(/[-_]/u)
    .map((segment) => `${segment[0].toUpperCase()}${segment.slice(1)}`)
    .join(' ')

const repositoryDisplayName = toDisplayName(repositoryBrand)
const referenceAppManifest = readJson(
  path.join(repositoryRoot, 'apps/asyra-design/package.json')
)
const referenceAppDisplayName = toDisplayName(
  referenceAppManifest.name.split('/').at(-1)
)
const escapedRepositoryBrand = repositoryBrand.replace(
  /[.*+?^${}()|[\]\\]/g,
  '\\$&'
)
const brandedTokenPattern = new RegExp(
  `[A-Za-z0-9_$-]*${escapedRepositoryBrand}[A-Za-z0-9_$-]*`,
  'giu'
)

const selected = authoredInputs()
const files = selected ?? trackedFiles()
const sourceFiles = files
  .filter((relativePath) => {
    const pathSegments = relativePath.split('/')

    if (
      pathSegments[0] === 'docs' ||
      pathSegments.some((segment) => ignoredDirectories.has(segment))
    ) {
      return false
    }

    const fileName = path.basename(relativePath)
    const isEnvironmentFile =
      fileName === '.env' || fileName.startsWith('.env.')

    return sourceExtensions.has(path.extname(fileName)) || isEnvironmentFile
  })
  .map((relativePath) => path.join(repositoryRoot, relativePath))
  .filter((filePath) => fs.existsSync(filePath))

// Identity allowlists depend on the public names in other manifests.
const manifestPaths = (
  selected ? trackedFiles('package.json', '*/package.json') : files
)
  .filter(
    (file) =>
      path.basename(file) === 'package.json' &&
      !file.split('/').some((part) => ignoredDirectories.has(part))
  )
  .map((file) => path.join(repositoryRoot, file))
  .filter((file) => fs.existsSync(file))
const manifests = manifestPaths.map(readJson)
const publicNames = new Set(
  manifests.flatMap((manifest) => [
    ...(typeof manifest.name === 'string' ? [manifest.name] : []),
    ...Object.keys(manifest.bin ?? {})
  ])
)
const publicSlugs = new Set(
  [...publicNames].flatMap((name) => {
    const unscopedName = name.startsWith('@')
      ? name.slice(1).replace('/', '-')
      : name
    const packageSlug = name.startsWith('@') ? name.split('/')[1] : name

    return [name, unscopedName, packageSlug]
  })
)
const publicIdentityDataValues = new Set([
  'asyra-framework',
  'asyra-framework-demo',
  'asyra-landing-original-design-4x',
  'asyra-landing-v04-approved'
])
// Old persisted identifiers are data owned by the explicit load adapter, never
// permission to introduce branded identifiers in current runtime code.
const retainedWireIdentityOwnerPaths = new Set([
  'apps/asyra-sim/src/storage/load-migration.ts',
  'apps/asyra-sim/src/storage/__tests__/load-migration.test.ts',
  'apps/asyra-sim/src/storage/__tests__/legacy-project-fixture.ts'
])
const retainedWireIdentities = new Set(
  [
    'project',
    'trajectory',
    'local-v1',
    'body',
    'candidate',
    'experiment',
    'run-reference',
    'body-properties',
    'candidate-properties',
    'experiment-properties',
    'run-reference-properties'
  ].map((suffix) => `${repositoryBrand}-sim-${suffix}`)
)
// Immutable diagnostic evidence keeps its original schema as provenance. This
// is data for one historical artifact, not an identifier for current code.
const retainedHistoricalEvidenceSchemaOwners = new Set([
  'apps/asyra-sim/evidence/live-200mm-first-contact-a61a7d778/diagnostics.json'
])
const retainedHistoricalEvidenceSchemas = new Set([
  `${repositoryBrand}-sim-live-playback-evidence/v1`
])
const lowercaseIdentityOwnerPaths = new Set([
  'package.json',
  'scripts/__tests__/changeset-all-patch.test.mjs',
  'scripts/__tests__/release-records.test.mjs',
  'scripts/__tests__/create-app-cli.test.mjs',
  'scripts/__tests__/release-automation.test.mjs',
  'scripts/__tests__/test-file-placement.test.mjs',
  'scripts/__tests__/workspace-automation.test.mjs',
  'scripts/release-records.js'
])
const brandOwnedCodePrefixes = Object.freeze([
  'apps/asyra-framework-site/',
  'tools/flow-inspector/'
])
const capitalizedBrandIdentifierPattern = new RegExp(
  String.raw`(?:\b(?:class|const|enum|export|function|import|interface|let|namespace|type|var)\s+|[({,.]\s*)${repositoryDisplayName}(?=\s*(?:[:=,;)\]}]|$))`,
  'u'
)

// Public Agent distribution identities are data only, in their exact owners.
const pluginIdentityOwners = new Set([
  'scripts/__tests__/brand-neutral-code.test.mjs',
  '.agents/plugins/marketplace.json',
  '.claude-plugin/marketplace.json',
  'plugins/asyra-skill/.codex-plugin/plugin.json',
  'plugins/asyra-skill/.claude-plugin/plugin.json',
  'plugins/asyra-skill/bundle.config.json',
  'plugins/asyra-skill/skills/asyra-skill/bundle.json',
  'scripts/developer-agent-bundle.mjs',
  'scripts/__tests__/developer-agent-bundle.test.mjs',
  'scripts/ci-relationships.json',
  'scripts/__tests__/ci-scope.test.mjs'
])

// The public Design component is exported to applications under this name.
const canvasComponentName = toDisplayName(repositoryBrand) + 'Canvas'
const canvasComponentOwners = new Set([
  'sdk/sdk-components/src/react.ts',
  'fixtures/canvas/standalone-react.js'
])

const designComponentOwners = new Set([
  'sdk/design/src/react/board.ts',
  'fixtures/canvas/examples/DesignBoard.tsx'
])

const isAllowedPublicIdentity = (token, line, filePath) => {
  const escapedToken = token.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')
  const relativePath = path.relative(repositoryRoot, filePath)

  const siteOwner = [
    '.github/workflows/site-cloudflare.yml',
    '.github/__tests__/site-cloudflare.test.mjs'
  ].includes(relativePath)
  const appOwner = [
    'scripts/app-cloudflare.mjs',
    'scripts/__tests__/app-cloudflare.test.mjs'
  ].includes(relativePath)

  if (token === repositoryBrand && (siteOwner || appOwner)) {
    const host = appOwner ? String.raw`(?:design|fieldscope|sim)\.` : ''
    const withoutOrigin = line.replace(
      new RegExp(
        String.raw`https://${host}${escapedRepositoryBrand}\.dev(?=['"\s\\])`,
        'gu'
      ),
      ''
    )

    if (withoutOrigin !== line && !withoutOrigin.match(brandedTokenPattern)) {
      return true
    }
  }

  if (
    token === canvasComponentName &&
    canvasComponentOwners.has(relativePath)
  ) {
    return true
  }

  if (
    token === referenceAppDisplayName.replaceAll(' ', '') &&
    designComponentOwners.has(relativePath)
  ) {
    return true
  }

  if (
    relativePath === 'scripts/agent-evals/catalog.mjs' &&
    token === 'asyra-skill' &&
    line.trim() === "'plugins/asyra-skill/skills/asyra-skill/SKILL.md'"
  ) {
    return true
  }

  if (
    pluginIdentityOwners.has(relativePath) &&
    (token === 'asyra-skill' ||
      (token === 'asyra-agent' &&
        [
          'scripts/__tests__/brand-neutral-code.test.mjs',
          'scripts/__tests__/developer-agent-bundle.test.mjs',
          'scripts/__tests__/ci-scope.test.mjs',
          'scripts/ci-relationships.json'
        ].includes(relativePath)) ||
      (token === 'asyra-developer' &&
        [
          'scripts/__tests__/brand-neutral-code.test.mjs',
          'scripts/ci-relationships.json',
          'scripts/__tests__/ci-scope.test.mjs'
        ].includes(relativePath)) ||
      (token === repositoryBrand &&
        [
          '.agents/plugins/marketplace.json',
          '.claude-plugin/marketplace.json',
          'scripts/__tests__/developer-agent-bundle.test.mjs',
          'scripts/developer-agent-bundle.mjs'
        ].includes(relativePath))) &&
    new RegExp(`(['"])[^'"\\n]*${escapedToken}[^'"\\n]*\\1`, 'u').test(line)
  ) {
    return true
  }

  if (
    retainedWireIdentityOwnerPaths.has(relativePath) &&
    retainedWireIdentities.has(token) &&
    new RegExp(`(['"])${escapedToken}\\1`, 'u').test(line)
  ) {
    return true
  }

  if (
    retainedHistoricalEvidenceSchemaOwners.has(relativePath) &&
    [...retainedHistoricalEvidenceSchemas].some((schema) => {
      const [schemaToken] = schema.split('/')

      return token === schemaToken && line.trim() === `"schema": "${schema}",`
    })
  ) {
    return true
  }

  if (
    brandOwnedCodePrefixes.some((prefix) => relativePath.startsWith(prefix))
  ) {
    return true
  }

  if (
    publicIdentityDataValues.has(token) &&
    new RegExp(`(['"])[^'"\\n]*${escapedToken}[^'"\\n]*\\1`, 'u').test(line)
  ) {
    return true
  }

  if (token === repositoryDisplayName) {
    return !capitalizedBrandIdentifierPattern.test(line)
  }

  if (token === repositoryDisplayName.toUpperCase()) {
    return true
  }

  if (token === repositoryBrand) {
    return (
      line.includes(`@${repositoryBrand}`) ||
      line.includes(`https://github.com/karote00/${repositoryBrand}`) ||
      (path.basename(filePath) === 'package.json' &&
        new RegExp(`(['"])${escapedRepositoryBrand}\\1`, 'u').test(line)) ||
      (lowercaseIdentityOwnerPaths.has(relativePath) &&
        new RegExp(`/${escapedRepositoryBrand}(?:/|['"])`, 'u').test(line)) ||
      (lowercaseIdentityOwnerPaths.has(relativePath) &&
        new RegExp(`(['"])${escapedRepositoryBrand}\\1`, 'u').test(line))
    )
  }

  for (const slug of publicSlugs) {
    if (token === slug) {
      return true
    }

    if (
      token.startsWith(`${slug}-`) &&
      /^\d/u.test(token.slice(slug.length + 1))
    ) {
      return true
    }
  }

  return false
}

test('only the three public HTTPS App origins are deployment data', () => {
  for (const owner of [
    'scripts/app-cloudflare.mjs',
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

test('Public-facing surfaces preserve the official project identities', () => {
  if (
    selected &&
    !selected.some(
      (file) =>
        file.startsWith('apps/asyra-design/') ||
        file.startsWith('create-app/asyra-design/') ||
        ['package.json', 'packages/core/package.json'].includes(file)
    )
  ) {
    return
  }

  const appReadme = fs.readFileSync(
    path.join(repositoryRoot, 'apps/asyra-design/README.md'),
    'utf8'
  )
  const appHtml = fs.readFileSync(
    path.join(repositoryRoot, 'apps/asyra-design/index.html'),
    'utf8'
  )
  const appDomainPrompt = fs.readFileSync(
    path.join(repositoryRoot, 'apps/asyra-design/server/ai-domain-prompt.ts'),
    'utf8'
  )
  const cliReadme = fs.readFileSync(
    path.join(repositoryRoot, 'create-app/asyra-design/README.md'),
    'utf8'
  )
  const cliSource = fs.readFileSync(
    path.join(repositoryRoot, 'create-app/asyra-design/bin/index.js'),
    'utf8'
  )
  const templateReadme = fs.readFileSync(
    path.join(repositoryRoot, 'create-app/asyra-design/template/README.md'),
    'utf8'
  )
  const templateHtml = fs.readFileSync(
    path.join(repositoryRoot, 'create-app/asyra-design/template/index.html'),
    'utf8'
  )
  const coreManifest = readJson(
    path.join(repositoryRoot, 'packages/core/package.json')
  )

  assert.match(appReadme, new RegExp(`^# ${referenceAppDisplayName}$`, 'mu'))
  assert.match(
    appReadme,
    new RegExp(
      `${referenceAppDisplayName}[\\s\\S]*${repositoryDisplayName}\\s+Framework`,
      'u'
    )
  )
  assert.match(
    appHtml,
    new RegExp(`<title>${referenceAppDisplayName}</title>`, 'u')
  )
  assert.match(appDomainPrompt, new RegExp(referenceAppDisplayName, 'u'))
  assert.match(
    cliReadme,
    new RegExp(`\\*\\*${referenceAppDisplayName}\\*\\*`, 'u')
  )
  const cliManifest = JSON.parse(
    fs.readFileSync(
      path.join(repositoryRoot, 'create-app/asyra-design/package.json'),
      'utf8'
    )
  )

  assert.equal(cliManifest.editor.title, referenceAppDisplayName)
  assert.match(cliSource, /product\.title/u)
  assert.match(
    templateReadme,
    new RegExp(`^# ${referenceAppDisplayName}`, 'mu')
  )
  assert.match(
    templateHtml,
    new RegExp(`<title>${referenceAppDisplayName}</title>`, 'u')
  )
  assert.match(
    coreManifest.description,
    new RegExp(`\\b${repositoryDisplayName}\\b`, 'u')
  )
})

test('Active docs do not replace the Asyra Design name with a generic label', () => {
  const genericReferenceAppName = new RegExp(
    `(?<!${repositoryDisplayName} )Design App`,
    'u'
  )
  const violations = files
    .filter((file) => file.startsWith('docs/ai/'))
    .filter((relativePath) =>
      fs.existsSync(path.join(repositoryRoot, relativePath))
    )
    .filter((relativePath) => {
      const segments = relativePath.split('/')

      return !segments.some((segment) =>
        ['archive', 'archives', 'complete', 'completed', 'decisions'].includes(
          segment
        )
      )
    })
    .flatMap((relativePath) => {
      const source = fs.readFileSync(
        path.join(repositoryRoot, relativePath),
        'utf8'
      )

      return source
        .split('\n')
        .flatMap((line, index) =>
          genericReferenceAppName.test(line)
            ? [`${relativePath}:${index + 1}`]
            : []
        )
    })

  assert.deepEqual(violations, [])
})

test('Active entry docs position Asyra Design as one product use, not the Framework default', () => {
  const positioningPaths = [
    'README.md',
    'apps/asyra-design/README.md',
    'apps/asyra-design/docs/README.md',
    'create-app/asyra-design/README.md',
    'docs/ai/apps/asyra-design/API_SURFACES.md',
    'docs/ai/framework/CODING_STANDARDS.md',
    'docs/ai/framework/GETTING_STARTED.md',
    'docs/ai/framework/packages/ai-agent-runtime.md',
    'docs/ai/framework/packages/collaboration.md',
    'docs/ai/framework/website/visual-reimagine/handoff.md',
    'docs/public/cases/asyra-design.md',
    'docs/public/index.md',
    'docs/public/start/create-design-app.md'
  ]
  const legacyPositioning =
    /reference[- ](?:app|product)|recommended beginner entrance/iu

  for (const relativePath of positioningPaths.filter(
    (file) => !selected || selected.includes(file)
  )) {
    const source = fs.readFileSync(
      path.join(repositoryRoot, relativePath),
      'utf8'
    )

    assert.doesNotMatch(source, legacyPositioning, relativePath)
  }

  assert.match(rootManifest.description, /framework/iu)
  assert.doesNotMatch(rootManifest.description, /^An open-source design tool/u)
})

test('Active product positioning does not claim generic VR support', () => {
  const positioningPaths = [
    'README.md',
    'docs/ai/framework/website/visual-reimagine/concept-manifest.json',
    'docs/ai/framework/website/visual-reimagine/handoff.md',
    'docs/public/build/render-boundary.md',
    'docs/public/index.md',
    'docs/public/start/custom-composition.md'
  ]

  for (const relativePath of positioningPaths.filter(
    (file) => !selected || selected.includes(file)
  )) {
    const source = fs.readFileSync(
      path.join(repositoryRoot, relativePath),
      'utf8'
    )

    assert.doesNotMatch(source, /\bVR\b/u, relativePath)
  }
})

test('Programmatic code and configuration use brand-neutral identifiers', () => {
  const violations = sourceFiles.flatMap((filePath) => {
    const source = fs.readFileSync(filePath, 'utf8')

    return source.split('\n').flatMap((line, index) => {
      const matches = line.match(brandedTokenPattern) ?? []

      return matches
        .filter((token) => !isAllowedPublicIdentity(token, line, filePath))
        .map((token) => ({
          file: path.relative(repositoryRoot, filePath),
          line: index + 1,
          token
        }))
    })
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
