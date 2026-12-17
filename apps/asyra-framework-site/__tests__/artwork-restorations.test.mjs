import assert from 'node:assert/strict'
import { createHash } from 'node:crypto'
import { readFile } from 'node:fs/promises'
import path from 'node:path'
import { env } from 'node:process'
import test from 'node:test'

import { siteRoot, readAppFile, listFiles } from './editorial-files.mjs'
const localArtworkTest = env.LOCAL_ARTWORK_TESTS === '1' ? test : test.skip

localArtworkTest(
  'V08 desktop corrections remain preserved after the Photoroom sources replace them',
  async () => {
    const page = await readAppFile('page.tsx')
    const assets = await listFiles(
      path.join(siteRoot, 'public', 'illustrations')
    )
    const artworkRoot = path.join(siteRoot, 'artwork', 'v08-desktop')
    const expectedMasterHashes = {
      'domain-rail-v08-desktop-master.png':
        '8fcf98e56dec188c2268500eb4d13404a2ccc52e7c4b22057c87ed3d213bcf40',
      'grow-v08-desktop-master.png':
        '29d75186a45e1119075283aa9793a4f3e8b2cd39240a84e479649216f09ae839',
      'hero-core-v08-desktop-master.png':
        '9a254630b95c81b1f40dafa3b4eae49a65674cbbe38a1d5edf80dbbe7e7c4415',
      'one-source-v08-desktop-master.png':
        'aad7bc8d6d1243457328887ade6033e77fc86d23af1fc3436cebec94ce785249',
      'visible-change-v08-desktop-master.png':
        '68d553f655fc36e5a1c8e9ab5da26c5cf3ad0f314d2adfd8db99b33e9e57d0f4'
    }
    const v08DesktopAssets = assets.filter(
      (asset) =>
        asset.includes('-v08-desktop-') && !asset.includes('-photoroom-')
    )

    assert.deepEqual(v08DesktopAssets, [
      'domain-rail-v08-desktop-4800.webp',
      'grow-v08-desktop-1500.webp',
      'hero-core-v08-desktop-1400.webp',
      'one-source-v08-desktop-1536.webp',
      'visible-change-v08-desktop-1900.webp'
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

    assert.doesNotMatch(page, /desktopName=/)

    const builder = await readFile(
      path.join(siteRoot, 'scripts', 'build-v08-desktop-assets.py'),
      'utf8'
    )

    for (const contract of [
      'build_hero',
      'draw_reference_domain_icons',
      'restore_reference_domain_rail',
      'compose_integrated_grow_channel',
      'relocate_hero_top_connector',
      'restore_one_source_depth',
      'compose_consistent_visible_change',
      'remove_added_plate_surface_frame',
      'draw_panel_seams',
      'visible_change_public_mask',
      'verify_v08_contract'
    ]) {
      assert.match(builder, new RegExp(`def ${contract}\\(`))
    }

    assert.match(builder, /V08_DESKTOP_WIDTHS/)
    assert.match(builder, /V05_ARTWORK = SITE_ROOT \/ "artwork" \/ "v05"/)
    assert.match(builder, /def compose_hero\([\s\S]*V05_ARTWORK/)
    assert.match(builder, /HERO_CENTERLINE_X\s*=\s*693/)
    assert.match(builder, /return compose_hero\(relocate_connector=True\)/)
    assert.match(builder, new RegExp('asyra-landing-original-design-4x\\.png'))
    assert.match(
      builder,
      /DOMAIN_RAIL_REFERENCE_CROP = \(0, 2451, 3456, 2919\)/
    )
    assert.match(builder, /REFERENCE_DOMAIN_CARD_X_BOUNDS/)
    assert.match(builder, /ONE_SOURCE_LABEL_REGIONS/)
    assert.match(builder, /ONE_SOURCE_DIAGRAM_REGIONS/)
    assert.match(
      builder,
      /return compose_one_source\(28, \(255, 255, 255\), 184, 569, scale_diagrams=True\)/
    )
    assert.match(
      builder,
      /return compose_one_source\(18, \(242, 239, 232\), 167, 552\)/
    )
    assert.match(builder, /scale_one_source_diagram\([\s\S]*0\.70/)
    assert.match(builder, /for box in ONE_SOURCE_DIAGRAM_REGIONS/)
    assert.match(builder, /use_panel_seams:\s*bool\s*=\s*True/)
    assert.match(builder, /VISIBLE_CHANGE_SEAM_REGIONS/)
    assert.match(builder, /VISIBLE_CHANGE_SURFACE_FRAME_REGIONS/)
    assert.match(builder, /public_image\.save\([\s\S]*lossless=True/)
    assert.doesNotMatch(
      builder,
      /DOMAIN_RAIL_EDGE_FEATHER|anchor_domain_rail_edges/
    )
    for (const label of [
      'DESIGN',
      'PHOTOGRAPHY',
      'RESEARCH',
      'EDUCATION',
      'MEDIA',
      'OPERATIONS'
    ]) {
      assert.match(
        builder,
        new RegExp(`REFERENCE_DOMAIN_ICON_BOUNDS[\\s\\S]*${label}`)
      )
    }
  }
)

localArtworkTest(
  'V09 rejected Grow restoration remains preserved without being selected',
  async () => {
    const assets = await listFiles(
      path.join(siteRoot, 'public', 'illustrations')
    )
    const artworkRoot = path.join(siteRoot, 'artwork', 'v09-desktop')
    const v04Reference = await readFile(
      path.join(siteRoot, 'public', 'illustrations', 'grow-v04-1920.webp')
    )

    assert.equal(
      createHash('sha256').update(v04Reference).digest('hex'),
      '490ea5da4235ce86a07aff7e2a7749710537ee3c87364b7a6482603388ae5761'
    )
    assert.deepEqual(
      assets.filter((asset) => asset.includes('grow-v09-desktop-')),
      ['grow-v09-desktop-1500.webp']
    )
    for (const [filename, expectedHash] of Object.entries({
      'grow-v09-desktop-master.png':
        '4843e4e8f7b5ca5a116a46f7b2359a5d61361760f73ab2f5194e34c84bd03ef2',
      'grow-v09-traced-connector.png':
        'b6f721df220ace093a7ecb709a42211d1ae7f72dd5b0c95762444f00d1dcd365'
    })) {
      const artifact = await readFile(path.join(artworkRoot, filename))

      assert.equal(
        createHash('sha256').update(artifact).digest('hex'),
        expectedHash
      )
    }

    const builder = await readFile(
      path.join(siteRoot, 'scripts', 'build-v09-grow-desktop.py'),
      'utf8'
    )

    assert.match(builder, /grow-v04-1920\.webp/)
    assert.match(builder, /grow-master\.png/)
    for (const contract of [
      'extract_approved_connector',
      'restore_reference_pixels',
      'sample_reference_color',
      'render_traced_connector',
      'fit_connector_to_v06_anchors',
      'verify_v09_against_reference'
    ]) {
      assert.match(builder, new RegExp(`def ${contract}\\(`))
    }

    assert.match(builder, /REFERENCE_TRACE/)
    assert.doesNotMatch(builder, /imagegen|generated_images|grow-v05/i)
  }
)

localArtworkTest(
  'V10 rejected procedural Grow remains preserved without being selected',
  async () => {
    const page = await readAppFile('page.tsx')
    const assets = await listFiles(
      path.join(siteRoot, 'public', 'illustrations')
    )
    const artworkRoot = path.join(siteRoot, 'artwork', 'v10-desktop')

    assert.deepEqual(
      assets.filter((asset) => asset.includes('grow-v10-desktop-')),
      ['grow-v10-desktop-1500.webp']
    )
    assert.doesNotMatch(page, /desktopName=["']grow-v10-desktop["']/)
    for (const [filename, expectedHash] of Object.entries({
      'grow-v10-desktop-master.png':
        'afbc06c9d82bcc96d413a2a1a5337629912d68e6a787c802216083fe888a40cd',
      'grow-v10-traced-connector.png':
        'ae7c7c87e40747e1246576e03e4545a1ce437c71b7d52ba1886e31d79ce4ee51'
    })) {
      const artifact = await readFile(path.join(artworkRoot, filename))

      assert.equal(
        createHash('sha256').update(artifact).digest('hex'),
        expectedHash
      )
    }

    const builder = await readFile(
      path.join(siteRoot, 'scripts', 'build-v10-grow-desktop.py'),
      'utf8'
    )

    assert.match(builder, /grow-v04-1920\.webp/)
    assert.match(builder, /grow-master\.png/)
    assert.match(builder, /REFERENCE_LAYERS/)
    for (const layer of [
      'upper_trough',
      'center_pipe',
      'lower_reservoir',
      'bottom_support',
      'left_chrome_collar',
      'middle_clamp',
      'right_clamp'
    ]) {
      assert.match(builder, new RegExp(`["']${layer}["']`))
    }

    for (const contract of [
      'measure_reference_layers',
      'sample_reference_band',
      'render_reference_layer',
      'render_asymmetric_reservoir',
      'render_single_center_tube',
      'render_distinct_collar',
      'verify_v10_layer_contract',
      'verify_rendered_connector_profile'
    ]) {
      assert.match(builder, new RegExp(`def ${contract}\\(`))
    }

    assert.match(builder, /SINGLE_CENTER_TUBE_Y\s*=\s*117/)
    assert.match(builder, /SINGLE_CENTER_TUBE_HEIGHT\s*=\s*4/)
    assert.doesNotMatch(builder, /imagegen|generated_images|grow-v05/i)
  }
)

localArtworkTest(
  'V11 Grow restoration remains preserved while the page selects the supplied transparent Grow source',
  async () => {
    const page = await readAppFile('page.tsx')
    const assets = await listFiles(
      path.join(siteRoot, 'public', 'illustrations')
    )
    const artworkRoot = path.join(siteRoot, 'artwork', 'v11-desktop')

    assert.deepEqual(
      assets.filter((asset) => asset.includes('grow-v11-desktop-')),
      ['grow-v11-desktop-1500.webp']
    )
    assert.doesNotMatch(page, /desktopName=["']grow-v11-desktop["']/)
    assert.doesNotMatch(page, /desktopName=["']grow-v10-desktop["']/)
    assert.match(page, /name=["']grow-photoroom["']/)

    const builder = await readFile(
      path.join(siteRoot, 'scripts', 'build-v11-grow-desktop.py'),
      'utf8'
    )

    assert.match(builder, /grow-v04-1920\.webp/)
    assert.match(builder, /grow-master\.png/)
    for (const contract of [
      'extract_approved_source_pixels',
      'derive_connector_mask_from_reference',
      'deblock_source_pixels',
      'iterative_back_projection',
      'reconstruct_source_pixel_pyramid',
      'fit_source_pixels_to_v06_anchors',
      'measure_source_fidelity',
      'verify_source_texture_fidelity'
    ]) {
      assert.match(builder, new RegExp(`def ${contract}\\(`))
    }

    assert.doesNotMatch(
      builder,
      /ImageDraw|render_(?:gradient|profile|reference_layer)|hardcoded.*color/i
    )
    assert.doesNotMatch(builder, /imagegen|generated_images|grow-v05/i)

    const manifest = JSON.parse(
      await readFile(
        path.join(artworkRoot, 'grow-v11-source-fidelity.json'),
        'utf8'
      )
    )

    assert.equal(manifest.mode, 'source-pixel-pyramid')
    assert.equal(
      manifest.sourceAssetSha256,
      '490ea5da4235ce86a07aff7e2a7749710537ee3c87364b7a6482603388ae5761'
    )
    assert.ok(manifest.roundTripMeanAbsoluteError <= 4)
    assert.ok(manifest.edgeEnergyRatio >= 0.9)
    assert.ok(manifest.edgeEnergyRatio <= 1.35)
    assert.ok(manifest.textureEnergyRatio >= 0.85)
    assert.ok(manifest.textureEnergyRatio <= 1.4)
    assert.ok(manifest.sourcePixelCoverage >= 0.98)
    assert.ok(manifest.backgroundLeakRatio <= 0.01)
    assert.ok(manifest.outsideSupportAlphaRatio <= 0.01)
    assert.ok(manifest.chromaArtifactRatio <= 0.9)
    assert.ok(manifest.lumaArtifactRatio <= 0.95)
    assert.ok(manifest.highResolutionEdgeGain >= 1.4)
    assert.ok(manifest.highResolutionEdgeGain <= 2)
  }
)

localArtworkTest(
  'V12 previews the original mechanical connector style with one centered pipe and only the lower red reservoir',
  async () => {
    const page = await readAppFile('page.tsx')
    const artworkRoot = path.join(siteRoot, 'artwork', 'v12-desktop')
    const builder = await readFile(
      path.join(siteRoot, 'scripts', 'build-v12-grow-connector-preview.py'),
      'utf8'
    )

    assert.doesNotMatch(page, /desktopName=["']grow-v12-desktop["']/)
    assert.deepEqual(await listFiles(artworkRoot), [
      'grow-v12-red-connector-preview.png',
      'grow-v12-two-end-context-preview.png'
    ])
    assert.match(builder, /build-v10-grow-desktop\.py/)
    assert.match(builder, /LOWER_RESERVOIR_TOP\s*=\s*118/)
    assert.match(builder, /CENTER_PIPE_Y\s*=\s*117/)
    assert.match(builder, /LEFT_END_COLLAR_WIDTH\s*=\s*20/)
    assert.match(builder, /RIGHT_END_COLLAR_WIDTH\s*=\s*18/)
    assert.doesNotMatch(builder, /["']middle_clamp["']/)
    for (const contract of [
      'load_v10_renderer',
      'isolate_lower_reservoir',
      'render_one_center_pipe',
      'verify_end_collar_widths',
      'crop_red_connector_preview',
      'restore_context_background_band',
      'verify_context_background_continuity',
      'verify_context_background_neutrality',
      'build_two_end_context_preview',
      'verify_v12_preview'
    ]) {
      assert.match(builder, new RegExp(`def ${contract}\\(`))
    }

    assert.doesNotMatch(builder, /master\.paste\(blank_paper/)
  }
)

localArtworkTest(
  'V13 restores the exact reservoir and pipe widths and matches each joint to its attached module',
  async () => {
    const page = await readAppFile('page.tsx')
    const artworkRoot = path.join(siteRoot, 'artwork', 'v13-desktop')
    const builder = await readFile(
      path.join(siteRoot, 'scripts', 'build-v13-grow-connector-preview.py'),
      'utf8'
    )

    assert.doesNotMatch(page, /desktopName=["']grow-v13-desktop["']/)
    assert.deepEqual(await listFiles(artworkRoot), [
      'grow-v13-red-connector-preview.png',
      'grow-v13-two-end-context-preview.png'
    ])
    assert.match(builder, /build-v12-grow-connector-preview\.py/)
    assert.match(builder, /RESERVOIR_LEFT\s*=\s*49/)
    assert.match(builder, /RESERVOIR_RIGHT\s*=\s*344/)
    assert.match(builder, /V06_PIPE_RED_LEFT\s*=\s*936/)
    assert.match(builder, /V06_PIPE_RED_RIGHT\s*=\s*1140/)
    assert.match(builder, /PIPE_LEFT\s*=\s*53/)
    assert.match(builder, /PIPE_RIGHT\s*=\s*318/)
    assert.match(builder, /LEFT_JOINT_BOX\s*=\s*\(43,\s*101,\s*61,\s*225\)/)
    assert.match(builder, /RIGHT_JOINT_BOX\s*=\s*\(318,\s*101,\s*337,\s*226\)/)
    assert.match(builder, /LEFT_END_STYLE\s*=\s*["']right_clamp["']/)
    assert.match(builder, /RIGHT_END_STYLE\s*=\s*["']left_chrome_collar["']/)
    for (const contract of [
      'resize_pipe_to_two_pipe_width',
      'render_attachment_aware_collars',
      'verify_exact_source_widths',
      'verify_reservoir_pipe_proportions',
      'verify_attachment_materials'
    ]) {
      assert.match(builder, new RegExp(`def ${contract}\\(`))
    }
  }
)

localArtworkTest(
  'V14 rests directly on the red block at left and inserts through one ring into the white block at right',
  async () => {
    const page = await readAppFile('page.tsx')
    const artworkRoot = path.join(siteRoot, 'artwork', 'v14-desktop')
    const builder = await readFile(
      path.join(siteRoot, 'scripts', 'build-v14-grow-connector-preview.py'),
      'utf8'
    )

    assert.doesNotMatch(page, /desktopName=["']grow-v14-desktop["']/)
    assert.deepEqual(await listFiles(artworkRoot), [
      'grow-v14-red-connector-preview.png',
      'grow-v14-two-end-context-preview.png'
    ])
    assert.match(builder, /build-v13-grow-connector-preview\.py/)
    assert.match(
      builder,
      /LEFT_SUPPORT_MODE\s*=\s*["']rests_on_red_block_edge["']/
    )
    assert.match(
      builder,
      /RIGHT_SUPPORT_MODE\s*=\s*["']inserted_through_white_module_ring["']/
    )
    assert.match(builder, /RED_BLOCK_SUPPORT_EDGE\s*=\s*49/)
    assert.match(builder, /WHITE_MODULE_FACE_EDGE\s*=\s*337/)
    assert.match(
      builder,
      /RIGHT_INSERTION_RING_BOX\s*=\s*\(318,\s*101,\s*337,\s*226\)/
    )
    assert.doesNotMatch(builder, /LEFT_JOINT_BOX/)
    for (const contract of [
      'render_right_insertion_ring',
      'verify_left_edge_has_no_joint',
      'verify_right_insertion_depth',
      'verify_v14_support_model'
    ]) {
      assert.match(builder, new RegExp(`def ${contract}\\(`))
    }
  }
)
