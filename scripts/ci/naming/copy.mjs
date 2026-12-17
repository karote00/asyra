import assert from 'node:assert/strict'
const productPaths = [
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

const capabilityPaths = [
  'README.md',
  'docs/ai/framework/website/visual-reimagine/concept-manifest.json',
  'docs/ai/framework/website/visual-reimagine/handoff.md',
  'docs/public/build/render-boundary.md',
  'docs/public/index.md',
  'docs/public/start/custom-composition.md'
]

export const requiredCopy = new Set([
  ...productPaths,
  ...capabilityPaths,
  ...[
    'package.json',
    'apps/asyra-design/README.md',
    'apps/asyra-design/index.html',
    'apps/asyra-design/server/ai-domain-prompt.ts',
    'create-app/asyra-design/README.md',
    'create-app/asyra-design/bin/index.js',
    'create-app/asyra-design/template/README.md',
    'create-app/asyra-design/template/index.html',
    'packages/core/package.json',
    'create-app/asyra-design/package.json'
  ]
])

export function checkCopy(
  file,
  source,
  { repositoryDisplayName, referenceAppDisplayName }
) {
  if (
    file.startsWith('docs/ai/') &&
    !file
      .split('/')
      .some((segment) =>
        ['archive', 'archives', 'complete', 'completed', 'decisions'].includes(
          segment
        )
      )
  ) {
    const genericReferenceAppName = new RegExp(
      `(?<!${repositoryDisplayName} )Design App`,
      'u'
    )

    assert.doesNotMatch(source, genericReferenceAppName, file)
  }

  if (productPaths.includes(file)) {
    const legacyPositioning =
      /reference[- ](?:app|product)|recommended beginner entrance/iu

    assert.doesNotMatch(source, legacyPositioning, file)
  }

  if (capabilityPaths.includes(file)) {
    assert.doesNotMatch(source, /\bVR\b/u, file)
  }

  switch (file) {
    case 'package.json': {
      const rootManifest = JSON.parse(source)

      assert.match(rootManifest.description, /framework/iu)
      assert.doesNotMatch(
        rootManifest.description,
        /^An open-source design tool/u
      )

      break
    }

    case 'apps/asyra-design/README.md': {
      const appReadme = source

      assert.match(
        appReadme,
        new RegExp(`^# ${referenceAppDisplayName}$`, 'mu')
      )
      assert.match(
        appReadme,
        new RegExp(
          `${referenceAppDisplayName}[\\s\\S]*${repositoryDisplayName}\\s+Framework`,
          'u'
        )
      )
      break
    }

    case 'apps/asyra-design/index.html': {
      const appHtml = source

      assert.match(
        appHtml,
        new RegExp(`<title>${referenceAppDisplayName}</title>`, 'u')
      )
      break
    }

    case 'apps/asyra-design/server/ai-domain-prompt.ts': {
      const appDomainPrompt = source

      assert.match(appDomainPrompt, new RegExp(referenceAppDisplayName, 'u'))
      break
    }

    case 'create-app/asyra-design/README.md': {
      const cliReadme = source

      assert.match(
        cliReadme,
        new RegExp(`\\*\\*${referenceAppDisplayName}\\*\\*`, 'u')
      )
      break
    }

    case 'create-app/asyra-design/bin/index.js': {
      const cliSource = source

      assert.match(cliSource, /product\.title/u)
      break
    }

    case 'create-app/asyra-design/template/README.md': {
      const templateReadme = source

      assert.match(
        templateReadme,
        new RegExp(`^# ${referenceAppDisplayName}`, 'mu')
      )
      break
    }

    case 'create-app/asyra-design/template/index.html': {
      const templateHtml = source

      assert.match(
        templateHtml,
        new RegExp(`<title>${referenceAppDisplayName}</title>`, 'u')
      )
      break
    }

    case 'packages/core/package.json': {
      const coreManifest = JSON.parse(source)

      assert.match(
        coreManifest.description,
        new RegExp(`\\b${repositoryDisplayName}\\b`, 'u')
      )
      break
    }

    case 'create-app/asyra-design/package.json': {
      const cliManifest = JSON.parse(source)

      assert.equal(cliManifest.editor.title, referenceAppDisplayName)
      break
    }
  }
}
