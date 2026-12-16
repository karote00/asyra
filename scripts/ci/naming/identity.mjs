import path from 'node:path'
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

export function identifierSource(relativePath) {
  const pathSegments = relativePath.split('/')

  if (
    pathSegments[0] === 'docs' ||
    pathSegments.some((segment) => ignoredDirectories.has(segment))
  ) {
    return false
  }

  const fileName = path.basename(relativePath)
  const isEnvironmentFile = fileName === '.env' || fileName.startsWith('.env.')

  return sourceExtensions.has(path.extname(fileName)) || isEnvironmentFile
}

export function identityManifest(file) {
  return (
    path.basename(file) === 'package.json' &&
    !file.split('/').some((part) => ignoredDirectories.has(part))
  )
}

export function identityRules({
  repositoryRoot,
  rootManifest,
  referenceAppManifest,
  manifests
}) {
  const repositoryBrand = rootManifest.name

  const toDisplayName = (value) =>
    value
      .split(/[-_]/u)
      .map((segment) => `${segment[0].toUpperCase()}${segment.slice(1)}`)
      .join(' ')

  const repositoryDisplayName = toDisplayName(repositoryBrand)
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
    'scripts/ci/naming/identity.mjs',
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
      'scripts/cloudflare-targets.mjs',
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
            'scripts/ci/naming/identity.mjs',
            'scripts/__tests__/developer-agent-bundle.test.mjs',
            'scripts/__tests__/ci-scope.test.mjs',
            'scripts/ci-relationships.json'
          ].includes(relativePath)) ||
        (token === 'asyra-developer' &&
          [
            'scripts/__tests__/brand-neutral-code.test.mjs',
            'scripts/ci/naming/identity.mjs',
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

  function identifiers(filePath, source) {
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
  }

  return {
    isAllowedPublicIdentity,
    repositoryBrand,
    repositoryDisplayName,
    referenceAppDisplayName,
    canvasComponentName,
    canvasComponentOwners,
    retainedWireIdentityOwnerPaths,
    identifiers
  }
}
