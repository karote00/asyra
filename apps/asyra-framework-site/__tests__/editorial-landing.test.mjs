import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import test from 'node:test'

import {
  siteRoot,
  appRoot,
  readAppFile,
  listFiles
} from './editorial-files.mjs'
test('the website preserves the accepted landing owner beside the supporting platform', async () => {
  const appFiles = (await listFiles(appRoot)).filter((entry) =>
    /\.(?:css|tsx|ts)$/.test(entry)
  )

  for (const ownerFile of [
    'error.tsx',
    'globals.css',
    'layout.tsx',
    'not-found.tsx',
    'page.tsx',
    'robots.ts',
    'sitemap.ts'
  ]) {
    assert.ok(appFiles.includes(ownerFile), ownerFile)
  }

  assert.ok(appFiles.includes('atlas/page.tsx'))
  assert.ok(appFiles.includes('docs/page.tsx'))
  assert.ok(appFiles.includes('releases/page.tsx'))
  assert.ok((await listFiles(path.join(siteRoot, 'components'))).length > 0)
  assert.ok((await listFiles(path.join(siteRoot, 'workers'))).length > 0)
  assert.ok(
    (await listFiles(path.join(siteRoot, 'lib'))).includes('site-origin.ts')
  )
})

test('the landing owns a reproducible and size-bounded product evidence derivative', async () => {
  const [source, derivative, builder] = await Promise.all([
    readFile(
      path.join(
        siteRoot,
        '../asyra-design/brand/asyra-design-7076-product-evidence.jpg'
      )
    ),
    readFile(
      path.join(
        siteRoot,
        'public/product-evidence/asyra-design-7076-product-evidence.webp'
      )
    ),
    readFile(path.join(siteRoot, 'scripts/build-product-evidence.py'), 'utf8')
  ])

  assert.equal(
    createHash('sha256').update(source).digest('hex'),
    'bb9903dd93dbdf7a5ae4220bea223bfa35ad1748ca1e42752622354545e2e470'
  )
  assert.equal(
    createHash('sha256').update(derivative).digest('hex'),
    'da7371971cd6d248408579cf286207673086d5aa20a0b5df8fe48d5a2b34bf52'
  )
  assert.ok(derivative.byteLength < 100_000)
  assert.match(builder, /image\.size != \(1280, 720\)/)
  assert.match(builder, /quality=86/)
})

test('the retired change-impact sections do not contribute to the landing narrative', async () => {
  const page = await readAppFile('page.tsx')

  assert.doesNotMatch(page, /ImpactPreview|proof--change|visible-change/i)
  assert.doesNotMatch(
    page,
    /Change one part|Know what it affects before you commit/i
  )
})

test('the footer stays focused on navigation without redundant legal metadata', async () => {
  const source = [
    await readAppFile('page.tsx'),
    await readAppFile('layout.tsx'),
    await readAppFile('not-found.tsx'),
    await readFile(path.join(siteRoot, 'components', 'site-footer.tsx'), 'utf8')
  ].join('\n')
  const css = await readAppFile('globals.css')

  assert.doesNotMatch(
    source,
    /2025|2026|MIT License|Open source|Asyra Systems?|Inc\.|Company/i
  )
  assert.doesNotMatch(css, /\.project-identity/)
})

test('metadata falls back to the canonical HTTPS origin', async () => {
  const source = await readFile(
    path.join(siteRoot, 'lib', 'site-origin.ts'),
    'utf8'
  )

  assert.ok(source.includes('https://asyra.dev'))
  assert.doesNotMatch(source, /http:\/\/127\.0\.0\.1:3020/)
})

test('metadata identifies the Framework for canvas-based and domain-driven tools', async () => {
  const layout = await readAppFile('layout.tsx')

  assert.match(
    layout,
    /Asyra - Framework for canvas-based and domain-driven tools/
  )
  assert.match(layout, /canvas-based editors/)
  assert.match(layout, /visual tools/)
  assert.match(layout, /BIM workspaces/)
  assert.match(layout, /domain products/)
})

test('the public llms discovery surface mirrors the generated documentation inventory', async () => {
  const websiteLlms = await readFile(
    path.join(siteRoot, 'public', 'llms.txt'),
    'utf8'
  )
  const generatedLlms = await readFile(
    path.join(siteRoot, '..', '..', 'docs', 'public', 'llms.txt'),
    'utf8'
  )

  const entries = (source) => [
    ...source.matchAll(/^- \[([^\]]+)\]\(([^)]+)\): (.+)$/gm)
  ]

  const repositoryEntries = entries(generatedLlms)
  const websiteEntries = entries(websiteLlms)

  assert.equal(websiteEntries.length, repositoryEntries.length)
  for (const [
    index,
    [, title, href, description]
  ] of websiteEntries.entries()) {
    const [, repositoryTitle, repositoryHref, repositoryDescription] =
      repositoryEntries[index]

    assert.equal(title, repositoryTitle)
    assert.equal(description, repositoryDescription)
    assert.equal(
      href,
      repositoryHref === 'index.md'
        ? '/docs'
        : `/docs/${repositoryHref.slice(0, -3)}`
    )
  }

  assert.match(websiteLlms, /^# Asyra Framework/m)
  assert.doesNotMatch(websiteLlms, /docs\/ai\//)
})

test('local artwork sources are Git-ignored and run only through the opt-in artwork gate', async () => {
  const ignore = await readFile(
    path.join(siteRoot, '..', '..', '.gitignore'),
    'utf8'
  )
  const packageJson = JSON.parse(
    await readFile(path.join(siteRoot, 'package.json'), 'utf8')
  )

  assert.match(ignore, /^apps\/asyra-framework-site\/artwork\/$/m)
  assert.match(
    ignore,
    /^apps\/asyra-framework-site\/public\/illustrations\/\*$/m
  )
  assert.match(
    ignore,
    /^!apps\/asyra-framework-site\/public\/illustrations\/\*-photoroom-\*\.webp$/m
  )
  assert.match(
    ignore,
    /^!apps\/asyra-framework-site\/public\/illustrations\/poc-storyboard-stage-\*\.png$/m
  )
  assert.equal(
    packageJson.scripts['test:artwork:local'],
    'LOCAL_ARTWORK_TESTS=1 node --test __tests__/domain-rail-artwork.test.mjs __tests__/artwork-history.test.mjs __tests__/artwork-restorations.test.mjs'
  )
  assert.doesNotMatch(packageJson.scripts['test:ci'], /LOCAL_ARTWORK/)
})

test('One Source shortens and centers its three view labels before responsive export', async () => {
  const builder = await readFile(
    path.join(siteRoot, 'scripts', 'build-photoroom-assets.py'),
    'utf8'
  )

  for (const [currentLabel, nextLabel, centerX, centerY] of [
    ['3D VIEW', '3D', 273, 84],
    ['LIST VIEW', 'LIST', 273, 469],
    ['DETAIL VIEW', 'DETAIL', 1260, 469]
  ]) {
    assert.match(
      builder,
      new RegExp(
        `\\("${currentLabel}",\\s*"${nextLabel}",\\s*\\(${centerX},\\s*${centerY}\\)\\)`
      )
    )
  }

  assert.match(builder, /def replace_one_source_labels\(/)
  assert.match(builder, /assert_changes_within_regions\(/)
  assert.match(
    builder,
    /if spec\.name == "one-source-v08-desktop-photoroom":\s*source = replace_one_source_labels\(source\)/s
  )
})

test('Domain Rail keeps every card from the immutable supplied master', async () => {
  const builder = await readFile(
    path.join(siteRoot, 'scripts', 'build-photoroom-assets.py'),
    'utf8'
  )
  const expectedDerivativeHashes = {
    'domain-rail-v08-desktop-photoroom-800.webp':
      '534fec545e85dfb3df6ce471e2b3c0dfa6b43ca099eeb24f566941e618c0a44d',
    'domain-rail-v08-desktop-photoroom-1600.webp':
      '57fe0039c9bc25016b8433457dfd3b1c6e0d0d3341e2c2ef627968b0a49f3936',
    'domain-rail-v08-desktop-photoroom-2400.webp':
      'f280f3866fbcc6031da8f879077221d5356a5e7af549907ab81422f26f192841'
  }

  assert.doesNotMatch(
    builder,
    /photoroom-refined|domain-rail-structure-complete/
  )
  assert.equal(
    (builder.match(/"domain-rail-v08-desktop-master-Photoroom\.png"/g) ?? [])
      .length,
    3
  )
  assert.match(builder, /\(0,\s*0,\s*1200,\s*325\)/)
  assert.match(builder, /\(1200,\s*0,\s*2400,\s*325\)/)

  for (const [filename, expectedHash] of Object.entries(
    expectedDerivativeHashes
  )) {
    const asset = await readFile(
      path.join(siteRoot, 'public', 'illustrations', filename)
    )

    assert.equal(
      createHash('sha256').update(asset).digest('hex'),
      expectedHash,
      `${filename} must remain the complete pre-refinement derivative`
    )
  }
})

test('V12 uses deterministic GrabCut masks while preserving source-authored detail and shadows', async () => {
  const builder = await readFile(
    path.join(siteRoot, 'scripts', 'build-transparent-v12-assets.py'),
    'utf8'
  )
  const maskBuilder = await readFile(
    path.join(siteRoot, 'scripts', 'build-algorithmic-v12-masks.py'),
    'utf8'
  )
  const maskRequirements = await readFile(
    path.join(siteRoot, 'scripts', 'requirements-background-removal.txt'),
    'utf8'
  )
  const verifier = await readFile(
    path.join(siteRoot, 'scripts', 'verify-transparent-v12-assets.py'),
    'utf8'
  )

  for (const name of [
    'hero-core-v12',
    'hero-core-v12-desktop',
    'domain-rail-v12',
    'domain-rail-v12-desktop',
    'grow-v12',
    'same-path-v12',
    'one-source-v12',
    'one-source-v12-desktop',
    'closing-core-v12'
  ]) {
    assert.match(builder, new RegExp(`["']${name}["']`))
  }

  assert.match(builder, /maximum_difference\s*!=\s*0/)
  assert.match(builder, /decoded_alpha\[foreground\]\.min\(\)\)\s*<\s*250/)
  assert.match(builder, /max\(corner_alpha\)\s*>\s*2/)
  assert.match(builder, /def load_algorithmic_mask/)
  assert.match(builder, /algorithmic-masks/)
  assert.doesNotMatch(builder, /BiRefNet|professional_alpha/)
  assert.match(builder, /def source_shadow_plate/)
  assert.match(builder, /touches_subject/)
  assert.match(builder, /lossless=True/)
  assert.match(builder, /exact=True/)
  assert.match(maskBuilder, /cv2\.grabCut\(/)
  assert.match(maskBuilder, /cv2\.GC_INIT_WITH_MASK/)
  assert.match(maskBuilder, /sure_foreground/)
  assert.match(maskBuilder, /sure_background|GC_BGD/)
  assert.doesNotMatch(
    `${maskBuilder}\n${maskRequirements}`,
    /torch|transformers|huggingface|birefnet|rembg|onnxruntime/i
  )
  assert.match(maskRequirements, /opencv-python-headless/)
  assert.match(maskRequirements, /Pillow/)
  assert.match(maskRequirements, /scipy/)
  assert.match(verifier, /maximum_pipeline_difference\s*!=\s*0/)
  assert.match(verifier, /maximum_subject_difference\s*!=\s*0/)
  assert.match(verifier, /minimum_subject_alpha\s*<\s*250/)
  assert.match(verifier, /maximum_background_alpha\s*>\s*2/)
  assert.match(verifier, /TRUE ALPHA/)
  assert.match(verifier, /SECTION BACKGROUND/)
})

test('the responsive layout keeps balanced proof spacing without section rules', async () => {
  const [css, tokens] = await Promise.all([
    readAppFile('globals.css'),
    readAppFile('styles/tokens.css')
  ])
  const proofRule = css.match(/\.proof\s*\{([^}]+)\}/s)?.[1] ?? ''
  const sharedHeaderRule =
    css.match(/\.site-header,\s*\.site-frame-header\s*\{([^}]+)\}/s)?.[1] ?? ''

  const baseRule = (selector) => {
    const escaped = selector.replace(/[.*+?^${}()|[\]\\]/g, '\\$&')

    return css.match(new RegExp(`${escaped}\\s*\\{([^}]+)\\}`, 's'))?.[1] ?? ''
  }

  assert.match(tokens, /--paper:\s*var\(--color-paper\)/)
  assert.match(tokens, /--signal-red:\s*var\(--color-red\)/)
  assert.match(tokens, /--page-min-width:\s*320px/)
  assert.match(tokens, /--page-max-width:\s*1720px/)
  assert.match(tokens, /--page-padding-x:\s*clamp\(38px,\s*6\.25vw,\s*64px\)/)
  assert.match(tokens, /--site-header-max-width:\s*var\(--page-max-width\)/)
  assert.match(tokens, /--site-header-padding-x:\s*var\(--page-padding-x\)/)
  assert.match(css, /body\s*\{[^}]*min-width:\s*var\(--page-min-width\)/s)
  for (const selector of [
    '.hero',
    '.poc-story__inner',
    '.proof-stack',
    '.site-footer'
  ]) {
    const rule = baseRule(selector)

    assert.match(rule, /max-width:\s*var\(--page-max-width\)/, selector)
    assert.match(rule, /var\(--page-padding-x\)/, selector)
  }

  assert.match(baseRule('.domains__heading'), /margin:\s*0\s+auto/)
  assert.match(baseRule('.domains__heading'), /width:\s*min\(100%,\s*720px\)/)
  assert.match(
    baseRule('.domains__heading'),
    /padding-inline:\s*var\(--page-padding-x\)/
  )
  assert.match(baseRule('.domains'), /min-height:\s*0/)
  assert.match(
    baseRule('.domains__rail'),
    /margin-top:\s*clamp\(8px,\s*1vw,\s*16px\)/
  )
  assert.match(sharedHeaderRule, /max-width:\s*var\(--site-header-max-width\)/)
  assert.match(sharedHeaderRule, /var\(--site-header-padding-x\)/)
  assert.match(
    baseRule('.closing'),
    /padding:\s*14px\s+var\(--page-content-inset-x\)/
  )
  assert.match(css, /@media\s*\(max-width:\s*1100px\)/)
  assert.match(css, /@media\s*\(max-width:\s*800px\)/)
  assert.match(css, /@media\s*\(max-width:\s*680px\)/)
  assert.doesNotMatch(css, /@media\s*\(max-width:\s*(?:700|760)px\)/)
  assert.doesNotMatch(css, /@media\s*\(max-width:\s*820px\)/)
  assert.match(css, /prefers-reduced-motion/)
  assert.match(proofRule, /min-height:\s*clamp\(220px,\s*25vw,\s*390px\)/)
  assert.match(
    baseRule('.proof-stack'),
    /padding-inline:\s*var\(--page-padding-x\)/
  )
  assert.match(
    css,
    /\.proof,\s*\.proof--visual-first\s*\{[^}]*padding-block:\s*clamp\(32px,\s*6vw,\s*44px\)/s
  )
  assert.doesNotMatch(css, /\.domain-rail\s*\{[^}]*width:\s*clamp\(/s)
  assert.doesNotMatch(proofRule, /border/)
  assert.doesNotMatch(css, /mix-blend-mode:\s*(?:darken|multiply)/)
})

test('the typography uses a modern system sans stack without legacy display serifs', async () => {
  const [css, tokens] = await Promise.all([
    readAppFile('globals.css'),
    readAppFile('styles/tokens.css')
  ])

  assert.match(tokens, /--font-family-display:\s*system-ui,\s*-apple-system/i)
  assert.match(tokens, /--font-family-sans:\s*system-ui,\s*-apple-system/i)
  assert.doesNotMatch(
    `${tokens}\n${css}`,
    /Baskerville|Iowan Old Style|Times New Roman/i
  )
  assert.doesNotMatch(css, /font-family:\s*var\(--serif\)/)

  const headingRules = [
    css.match(/\.hero h1\s*\{([^}]+)\}/s)?.[1] ?? '',
    css.match(/\.proof h2\s*\{([^}]+)\}/s)?.[1] ?? '',
    css.match(/\.closing h2\s*\{([^}]+)\}/s)?.[1] ?? ''
  ]

  for (const rule of headingRules) {
    const weight = Number(rule.match(/font-weight:\s*(\d+)/)?.[1])

    assert.ok(
      weight <= 500,
      `Display weight must stay at 500 or below: ${weight}`
    )
  }

  assert.doesNotMatch(css, /letter-spacing:\s*-(?:0\.0[6-9]|0\.[1-9])em/)
})
