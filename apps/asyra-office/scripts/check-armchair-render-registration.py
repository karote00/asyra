"""Compare native camera ray ownership with independent rendered part IDs and beauty alpha.

Run Blender in background mode with the study and this script followed by
-- capture DIRECTORY. Then run the script with Python and check DIRECTORY BEAUTIES
against the five untouched assembled renders from that same study.
"""
import hashlib
import json
from pathlib import Path
from runpy import run_path
import sys

import numpy as np

HERE = Path(__file__).resolve().parent
VIEWS = ('front', 'right', 'back', 'top', 'three-quarter')
COLORS = np.array([(0, 0, 0), (255, 0, 0), (0, 255, 0), (0, 0, 255),
                   (255, 255, 0), (255, 0, 255), (0, 255, 255)], dtype=int)


def capture_hits(directory, samples):
    import bpy

    scene = bpy.context.scene
    graph = bpy.context.evaluated_depsgraph_get()
    checks = {}
    for view in VIEWS:
        camera = scene.objects[view.title() + ' review']
        origin = camera.matrix_world.translation
        tr, _, bl, tl = [camera.matrix_world @ corner - origin
                         for corner in camera.data.view_frame(scene=scene)]
        parts = samples[view + '_parts']
        covered = np.argwhere(parts != 0)
        pixels = covered[::max(1, len(covered)//160)]
        positions = []
        for row, col in pixels:
            ray = tl + (tr - tl) * ((col + .5) / parts.shape[1]) + (bl - tl) * ((row + .5) / parts.shape[0])
            hit, point, *_ = scene.ray_cast(graph, origin, ray)
            if not hit:
                raise ValueError(f'{view}: missing native hit at {row}, {col}')
            positions.append(tuple(point))
        checks[view + '_pixels'] = pixels
        checks[view + '_positions'] = np.array(positions)
    np.savez_compressed(directory / 'native-positions.npz', **checks)


def check_hits(directory, samples):
    positions = run_path(str(HERE / 'review-armchair-roll.py'))['camera_points']
    with np.load(directory / 'native-positions.npz') as hits:
        for view in VIEWS:
            row, col = hits[view + '_pixels'].T
            actual = positions(samples[view + '_rig'], samples[view + '_depth'], row, col)
            peak = 1000*np.linalg.norm(actual - hits[view + '_positions'], axis=1).max()
            print(f'{view}: peak native surface position deviation {peak:.3f} mm')
            if peak > .9:
                raise ValueError(f'{view}: reconstructed positions disagree with native ray hits')


def capture(directory):
    import bpy

    review = run_path(str(HERE / 'check-armchair-white.py'))
    scene = bpy.context.scene
    directory.mkdir(parents=True, exist_ok=True)
    samples = review['sample_study']()
    np.savez_compressed(directory / 'native-rays.npz', **samples)
    capture_hits(directory, samples)
    # Use the real render geometry and camera, with an unlit object-ID material.
    material = bpy.data.materials.new('Registered camera part IDs')
    material.use_nodes = True
    nodes = material.node_tree.nodes
    emission = nodes.new('ShaderNodeEmission')
    info = nodes.new('ShaderNodeObjectInfo')
    material.node_tree.links.new(info.outputs['Color'], emission.inputs['Color'])
    material.node_tree.links.new(emission.outputs[0], nodes.get('Material Output').inputs['Surface'])
    scene.view_layers[0].material_override = material
    scene.view_settings.view_transform = 'Raw'
    scene.view_settings.look = 'None'
    scene.view_settings.exposure = 0
    scene.view_settings.gamma = 1
    scene.cycles.samples = 2
    scene.cycles.use_denoising = False
    scene.render.film_transparent = True
    for index, name in enumerate(review['PARTS'], 1):
        scene.objects[name].color = (*[channel/255 for channel in COLORS[index]], 1)
    for view in VIEWS:
        scene.camera = scene.objects[view.title() + ' review']
        scene.render.filepath = str((directory / (view + '.png')).resolve())
        bpy.ops.render.render(write_still=True)
    model = Path(bpy.data.filepath)
    (directory / 'source.json').write_text(json.dumps({
        'blend': model.name, 'sha256': hashlib.sha256(model.read_bytes()).hexdigest()
    }, indent=2) + '\n')


def check(directory, beauties):
    from PIL import Image
    from scipy import ndimage

    def interiors(first, second, valid=True):
        return int(np.count_nonzero(valid & first & ~ndimage.maximum_filter(second, size=3)) +
                   np.count_nonzero(valid & second & ~ndimage.maximum_filter(first, size=3)))

    provenance = json.loads((beauties.parent / 'source.json').read_text())
    capture_source = json.loads((directory / 'source.json').read_text())
    if capture_source['sha256'] != provenance['sha256']:
        raise ValueError('The rendered part IDs and beauty frames came from different Blender files')
    for group in ('shell', 'assembled'):
        for view in VIEWS:
            frame = Path(group) / (view + '.png')
            digest = hashlib.sha256((beauties.parent / frame).read_bytes()).hexdigest()
            if digest != provenance['frames'][str(frame)]:
                raise ValueError(f'{frame}: beauty frame changed after rendering')
    failures = []
    with np.load(directory / 'native-rays.npz') as rays:
        check_hits(directory, rays)
        for view in VIEWS:
            with Image.open(directory / (view+'.png')) as image:
                alpha = np.asarray(image.getchannel('A'))
                part = rays[view+'_parts']
                raster = np.asarray(image.convert('RGBA').resize(
                    (part.shape[1], part.shape[0]), Image.Resampling.NEAREST), dtype=int)
            with Image.open(beauties / (view+'.png')) as image:
                beauty = np.asarray(image.getchannel('A'))
            if alpha.shape != beauty.shape:
                raise ValueError(f'{view}: beauty and ID frame sizes differ')
            ids = np.argmin(np.sum((raster[:, :, None, :3] - COLORS[None, None, 1:])**2, axis=3), axis=2) + 1
            ids[raster[:, :, 3] < 128] = 0
            raw = int(np.count_nonzero(ids != part))
            # At a coverage boundary the multisample renderer and the ray through
            # the exact pixel centre may legitimately choose neighbouring parts.
            # A mixed red/green edge pixel may be numerically nearer the yellow
            # foot ID. Only pure ID samples identify a particular material.
            pure = (np.max(abs(raster[:, :, :3] - COLORS[ids]), axis=2) <= 2) & (raster[:, :, 3] >= 253)
            inner = sum(interiors(ids == i, part == i, pure) for i in range(1, len(COLORS)))
            inner += interiors(raster[:, :, 3] >= 128, part != 0)
            contour = interiors(alpha >= 128, beauty >= 128, (alpha == 255) | (beauty == 255))
            print(f'{view}: {raw} edge/ownership differences, {inner} interior part pixels, '
                  f'{contour} interior beauty-alpha pixels')
            if view == 'top':
                # The photographed overhead silhouette contains upholstery only.
                # A silhouette error averaged over the whole chair can hide both feet.
                exposed_feet = np.count_nonzero(part >= 3)
                print(f'Top: {exposed_feet} native foot pixels visible')
                if exposed_feet:
                    failures.append('exposed feet in the overhead photograph comparison')
            if inner or contour:
                failures.append(view)
    if failures:
        raise ValueError('Independent rendering disagrees in ' + ', '.join(failures))


if __name__ == '__main__':
    arguments = sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else sys.argv[1:]
    if len(arguments) == 2 and arguments[0] == 'capture':
        capture(Path(arguments[1]))
    elif len(arguments) == 3 and arguments[0] == 'check':
        check(Path(arguments[1]), Path(arguments[2]))
    else:
        raise SystemExit('Expected capture DIRECTORY or check DIRECTORY BEAUTIES')
