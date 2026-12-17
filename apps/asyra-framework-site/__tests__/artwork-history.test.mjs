import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { env } from 'node:process'
import test from 'node:test'

import { siteRoot, readAppFile, listFiles } from './editorial-files.mjs'
const localArtworkTest = env.LOCAL_ARTWORK_TESTS === '1' ? test : test.skip

localArtworkTest(
  'local design history preserves prior derivatives without selecting them',
  async () => {
    const page = await readAppFile('page.tsx')
    const assets = await listFiles(
      path.join(siteRoot, 'public', 'illustrations')
    )

    const v04Assets = assets.filter((asset) => asset.includes('-v04-'))

    assert.deepEqual(v04Assets, [
      'closing-core-v04-1440.webp',
      'closing-core-v04-480.webp',
      'closing-core-v04-960.webp',
      'domain-rail-v04-1280.webp',
      'domain-rail-v04-2048.webp',
      'domain-rail-v04-3200.webp',
      'grow-v04-1280.webp',
      'grow-v04-1920.webp',
      'grow-v04-720.webp',
      'hero-core-v04-1536.webp',
      'hero-core-v04-2400.webp',
      'hero-core-v04-960.webp',
      'one-source-v04-1280.webp',
      'one-source-v04-1920.webp',
      'one-source-v04-720.webp',
      'same-path-v04-1280.webp',
      'same-path-v04-1920.webp',
      'same-path-v04-720.webp',
      'visible-change-v04-1280.webp',
      'visible-change-v04-1920.webp',
      'visible-change-v04-720.webp'
    ])
    const v05Assets = assets.filter((asset) => asset.includes('-v05-'))

    assert.deepEqual(v05Assets, [
      'closing-core-v05-1440.webp',
      'closing-core-v05-480.webp',
      'closing-core-v05-960.webp',
      'domain-rail-v05-1600.webp',
      'domain-rail-v05-3200.webp',
      'domain-rail-v05-4800.webp',
      'grow-v05-1280.webp',
      'grow-v05-1920.webp',
      'grow-v05-720.webp',
      'hero-core-v05-1536.webp',
      'hero-core-v05-2400.webp',
      'hero-core-v05-960.webp',
      'one-source-v05-1280.webp',
      'one-source-v05-1920.webp',
      'one-source-v05-720.webp',
      'same-path-v05-1280.webp',
      'same-path-v05-1920.webp',
      'same-path-v05-720.webp',
      'visible-change-v05-1280.webp',
      'visible-change-v05-1920.webp',
      'visible-change-v05-720.webp'
    ])
    const v06Assets = assets.filter((asset) => asset.includes('-v06-'))

    assert.deepEqual(v06Assets, [
      'closing-core-v06-1254.webp',
      'closing-core-v06-480.webp',
      'closing-core-v06-960.webp',
      'domain-rail-v06-1600.webp',
      'domain-rail-v06-3200.webp',
      'domain-rail-v06-4800.webp',
      'grow-v06-1200.webp',
      'grow-v06-1500.webp',
      'grow-v06-720.webp',
      'hero-core-v06-1080.webp',
      'hero-core-v06-1400.webp',
      'hero-core-v06-720.webp',
      'one-source-v06-1280.webp',
      'one-source-v06-1536.webp',
      'one-source-v06-720.webp',
      'same-path-v06-1280.webp',
      'same-path-v06-1774.webp',
      'same-path-v06-720.webp',
      'visible-change-v06-1280.webp',
      'visible-change-v06-1900.webp',
      'visible-change-v06-720.webp'
    ])
    const v07ClosingAssets = assets.filter((asset) =>
      asset.startsWith('closing-core-v07-')
    )

    assert.deepEqual(v07ClosingAssets, [
      'closing-core-v07-1440.webp',
      'closing-core-v07-2880.webp',
      'closing-core-v07-960.webp'
    ])
    const v08ClosingAssets = assets.filter((asset) =>
      asset.startsWith('closing-core-v08-')
    )

    assert.deepEqual(v08ClosingAssets, [
      'closing-core-v08-1440.webp',
      'closing-core-v08-2400.webp',
      'closing-core-v08-960.webp'
    ])
    const v09ClosingAssets = assets.filter(
      (asset) =>
        asset.startsWith('closing-core-v09-') && !asset.includes('-photoroom-')
    )

    assert.deepEqual(v09ClosingAssets, [
      'closing-core-v09-1280.webp',
      'closing-core-v09-1536.webp',
      'closing-core-v09-960.webp'
    ])
    const v12Assets = assets.filter((asset) => asset.includes('-v12-'))

    assert.deepEqual(v12Assets, [
      'closing-core-v12-1280.webp',
      'closing-core-v12-1536.webp',
      'closing-core-v12-960.webp',
      'domain-rail-v12-1600.webp',
      'domain-rail-v12-3200.webp',
      'domain-rail-v12-4800.webp',
      'domain-rail-v12-desktop-4800.webp',
      'grow-v12-1200.webp',
      'grow-v12-1500.webp',
      'grow-v12-720.webp',
      'hero-core-v12-1080.webp',
      'hero-core-v12-1400.webp',
      'hero-core-v12-720.webp',
      'hero-core-v12-desktop-1400.webp',
      'one-source-v12-1280.webp',
      'one-source-v12-1536.webp',
      'one-source-v12-720.webp',
      'one-source-v12-desktop-1536.webp',
      'same-path-v12-1280.webp',
      'same-path-v12-1774.webp',
      'same-path-v12-720.webp'
    ])
    for (const name of [
      'hero-core-v08-desktop-photoroom',
      'domain-rail-v08-desktop-photoroom',
      'grow-photoroom',
      'same-path-photoroom',
      'one-source-v08-desktop-photoroom',
      'closing-core-v09-photoroom'
    ]) {
      assert.match(page, new RegExp(`name=["']${name}["']`))
    }

    assert.doesNotMatch(page, /desktopName=/)
    assert.match(page, /srcSet=/)
    assert.doesNotMatch(page, /domainNames|domain-names/)
    assert.doesNotMatch(page, /<svg|<canvas|lucide|\.png/i)
  }
)

localArtworkTest(
  'the supplied Photoroom masters are immutable and build true-alpha responsive assets',
  async () => {
    const artworkRoot = path.join(siteRoot, 'artwork', 'photoroom')
    const expectedHashes = {
      'closing-core-v09-master-Photoroom.png':
        'b78f35da10509c6ed55eff32a8f319742f568dc9f88af347db5b3d2b7bd2de1e',
      'domain-rail-v08-desktop-master-Photoroom.png':
        'e9ef2874deffd9c2b7d7aea3f3230490fe7ebdce91fc4ef2833a111cd94d6465',
      'grow-master-Photoroom.png':
        '89ebbb065abd2ca431452a35445e4f9d1a13232e52d9472ebcdf9000f12c67ea',
      'hero-core-v08-desktop-master-Photoroom.png':
        'c8db8be4eef7fb04068f33eac7ce78e8eda9645970f9c9fe4cb7f2021f7ff71e',
      'one-source-v08-desktop-master-Photoroom.png':
        '4061698e80c1f6f600b1978f8401eb8661aab1472cf47169ebaab8dc7a1c330e',
      'same-path-master-Photoroom.png':
        '60d1071d0f879fdbd42d3c5d0a8cd1ce1c8a5c232d9a2d3f57b9ab96938c2384'
    }
    const assets = await listFiles(
      path.join(siteRoot, 'public', 'illustrations')
    )
    const expectedAssets = [
      'closing-core-v09-photoroom-1280.webp',
      'closing-core-v09-photoroom-1536.webp',
      'closing-core-v09-photoroom-960.webp',
      'domain-rail-v08-desktop-photoroom-1600.webp',
      'domain-rail-v08-desktop-photoroom-2400.webp',
      'domain-rail-v08-desktop-photoroom-800.webp',
      'domain-rail-v08-desktop-photoroom-row-1-1200.webp',
      'domain-rail-v08-desktop-photoroom-row-1-800.webp',
      'domain-rail-v08-desktop-photoroom-row-2-1200.webp',
      'domain-rail-v08-desktop-photoroom-row-2-800.webp',
      'grow-photoroom-1200.webp',
      'grow-photoroom-1518.webp',
      'grow-photoroom-720.webp',
      'hero-core-v08-desktop-photoroom-1080.webp',
      'hero-core-v08-desktop-photoroom-1400.webp',
      'hero-core-v08-desktop-photoroom-720.webp',
      'one-source-v08-desktop-photoroom-1280.webp',
      'one-source-v08-desktop-photoroom-1536.webp',
      'one-source-v08-desktop-photoroom-720.webp',
      'same-path-photoroom-1280.webp',
      'same-path-photoroom-1774.webp',
      'same-path-photoroom-720.webp'
    ]

    assert.deepEqual(await listFiles(artworkRoot), Object.keys(expectedHashes))
    assert.deepEqual(
      assets.filter((asset) => asset.includes('-photoroom-')),
      expectedAssets
    )
    for (const [filename, expectedHash] of Object.entries(expectedHashes)) {
      const master = await readFile(path.join(artworkRoot, filename))

      assert.equal(
        createHash('sha256').update(master).digest('hex'),
        expectedHash
      )
    }

    const builder = await readFile(
      path.join(siteRoot, 'scripts', 'build-photoroom-assets.py'),
      'utf8'
    )

    assert.match(builder, /def premultiplied_resize/)
    assert.match(builder, /def assert_true_alpha/)
    assert.match(builder, /domain-rail-v08-desktop-master-Photoroom\.png/)
    assert.match(builder, /\(0,\s*0,\s*1200,\s*325\)/)
    assert.match(builder, /\(1200,\s*0,\s*2400,\s*325\)/)
    assert.match(builder, /lossless=True/)
    assert.match(builder, /exact=True/)
  }
)

localArtworkTest(
  'V06 masters are immutable high-resolution redraws, not V04 or V05 pixel enlargements',
  async () => {
    const artworkRoot = path.join(siteRoot, 'artwork', 'v06')
    const expectedHashes = {
      'closing-core-master.png':
        '4ec3cdc18242e3a10e8cf2c0fbbf3e2b94ffa517d33c357170cbd39d83583053',
      'domain-card-master.png':
        '1dab863c2a865bc9a1487e6a3164fdf4c174607300d701e619ce90cf30e32f44',
      'domain-rail-background-master.png':
        '402b1e4832b33552c5262ec8319262c51b900a342b0b37beda542dbf88bb87c0',
      'domain-rail-master.png':
        '8108630634dff3cf2ace6038af67f9f91d65bace17edcdf7b91f3f89f80ff3e0',
      'grow-master.png':
        '01ed6a60c5aa40cb981a807aef36ff358ad69b19c94a2e5ef72d17490090dbb3',
      'hero-core-master.png':
        'fde2e6d788a6d175aa9a7b46bf3bbdd3cd4d3f7fccbdfaf638fc3e9af4e7cf81',
      'one-source-master.png':
        '0d745b9e21de08a1abb1ec63df34fc081d69fab9d3711c162aa39dce2f0a9930',
      'same-path-master.png':
        'a3e4ff6dc1f07f338ac11e30d1e4f8275d7a4c825195f3be514fa0c1be8d0b93',
      'visible-change-master.png':
        'c6f3179c94e6d290bcd445da2778b1b169badd2cbe204f33c8e0dc23c3027b7d'
    }

    assert.deepEqual(
      (await listFiles(artworkRoot)).filter((filename) =>
        filename.endsWith('-master.png')
      ),
      Object.keys(expectedHashes)
    )
    for (const [filename, expectedHash] of Object.entries(expectedHashes)) {
      const master = await readFile(path.join(artworkRoot, filename))

      assert.equal(
        createHash('sha256').update(master).digest('hex'),
        expectedHash
      )
    }

    const builder = await readFile(
      path.join(siteRoot, 'scripts', 'build-v06-assets.py'),
      'utf8'
    )

    assert.match(builder, /artwork.*v06/is)
    assert.match(builder, /build_domain_rail/)
    assert.match(builder, /domain-rail-background-master\.png/)
    assert.match(builder, /domain-card-master\.png/)
    assert.match(builder, /DOMAIN_LABEL_Y\s*=\s*362/)
    assert.match(builder, /DOMAIN_LABEL_FONT_SIZE\s*=\s*36/)
    assert.match(
      builder,
      /for index, \(label, icon\) in enumerate\(DOMAIN_ICONS\):[\s\S]*centered_label\([\s\S]*label,[\s\S]*DOMAIN_LABEL_FONT_SIZE,/
    )
    assert.match(builder, /requested width .* exceeds native master width/)
    assert.doesNotMatch(
      builder,
      new RegExp(
        'asyra-landing-v04-approved|artwork[ /\\\\]+v0[45]|REFERENCE\\.crop',
        'i'
      )
    )
  }
)

localArtworkTest(
  'the approved V09 closing concept is immutable and built from its exact reviewed master',
  async () => {
    const master = await readFile(
      path.join(siteRoot, 'artwork', 'v09', 'closing-core-v09-master.png')
    )

    assert.equal(
      createHash('sha256').update(master).digest('hex'),
      'c9b7d0eb316dda45277f0219c29aa4874089d214dd84ee52ac753850b9135ff7'
    )
    assert.match(
      await readFile(
        path.join(siteRoot, 'scripts', 'build-closing-v09-concept.py'),
        'utf8'
      ),
      /EXPECTED_MASTER_HASH/
    )
  }
)

localArtworkTest(
  'V07 rejected desktop masters remain preserved without being selected',
  async () => {
    const css = await readAppFile('globals.css')
    const assets = await listFiles(
      path.join(siteRoot, 'public', 'illustrations')
    )
    const artworkRoot = path.join(siteRoot, 'artwork', 'v07-desktop')
    const expectedMasterHashes = {
      'closing-grid-v07-desktop-master.png':
        '8114483578de1ce7d739dacf75cca3aaf85ef2df0cc2dd2f3500d910c36f1e98',
      'domain-rail-v07-desktop-master.png':
        '44762b86a3c163e51c05f5d7e5fb94308a79724ad1ab3eddefc4d367c5827f10',
      'grow-v07-desktop-master.png':
        '45ba3c092f32f1f665e3fd10b9834265fd2d7714a1b3a33ffbdd7b0b5f3f09a1',
      'hero-core-v07-desktop-master.png':
        '632037c510c87dce7d2b89552c3a1328e8751f8e5955869f2db39ebbe5b87866',
      'one-source-v07-desktop-master.png':
        '4e1a79c6e4b5078b71ca2ee12a1179d12b9cf8ff7eb17470248f3dd25ba0a71d',
      'visible-change-v07-desktop-master.png':
        'c37a919bbdd532c0f8c484599883891410bb7f5ad1721541d87ae58c543f5876'
    }
    const v07DesktopAssets = assets.filter((asset) =>
      asset.includes('-v07-desktop-')
    )

    assert.deepEqual(v07DesktopAssets, [
      'closing-grid-v07-desktop-2400.webp',
      'domain-rail-v07-desktop-4800.webp',
      'grow-v07-desktop-1500.webp',
      'hero-core-v07-desktop-1400.webp',
      'one-source-v07-desktop-1536.webp',
      'visible-change-v07-desktop-1900.webp'
    ])
    assert.deepEqual(
      (await listFiles(artworkRoot)).filter((filename) =>
        filename.endsWith('-master.png')
      ),
      Object.keys(expectedMasterHashes)
    )
    for (const [filename, expectedHash] of Object.entries(
      expectedMasterHashes
    )) {
      const master = await readFile(path.join(artworkRoot, filename))

      assert.equal(
        createHash('sha256').update(master).digest('hex'),
        expectedHash
      )
    }

    assert.doesNotMatch(
      css,
      /@media\s*\(min-width:\s*1101px\)[\s\S]*closing-grid-v07-desktop-2400\.webp/
    )

    const builder = await readFile(
      path.join(siteRoot, 'scripts', 'build-v07-desktop-assets.py'),
      'utf8'
    )

    for (const contract of [
      'compose_raised_blue_fastener',
      'draw_eight_direction_face',
      'draw_round_center',
      'compose_grow_reservoir',
      'enhance_topographic_relief',
      'draw_aligned_legend',
      'build_closing_measurement_grid'
    ]) {
      assert.match(builder, new RegExp(`def ${contract}\\(`))
    }

    assert.match(builder, /DOMAIN_LABEL_FONT_SIZE\s*=\s*36/)
    assert.match(builder, /V07_DESKTOP_WIDTHS/)
    assert.doesNotMatch(
      builder,
      new RegExp('asyra-landing-v04-approved|REFERENCE\\.crop', 'i')
    )
  }
)
