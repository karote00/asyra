"""Measure local ripples on the broad clay panels, in millimetres.

Run in background Blender. Compare physical depths to the cubic interpolant
through four neighbouring samples. Panel bounds avoid the rounded silhouette;
the distance to an actual stitch excludes deliberately compressed fabric.
"""
import sys
from pathlib import Path
from runpy import run_path

import bpy
from mathutils import Vector
from mathutils.bvhtree import BVHTree
import numpy as np


def inspect():
    scene = bpy.context.scene
    graph = bpy.context.evaluated_depsgraph_get()
    shell = BVHTree.FromObject(scene.objects['Continuous arms, back and seat deck'], graph)
    seat = BVHTree.FromObject(scene.objects['Inset crowned seat'], graph)
    review = run_path(str(Path(__file__).with_name('review-armchair-surface.py')))
    stitches = review['stitch_samples'](scene)
    charts = [
        ('left side', shell, 0, -1, (1, -.265, .110), (2, .185, .395)),
        ('right side', shell, 0, 1, (1, -.265, .110), (2, .185, .395)),
        ('outer back', shell, 1, 1, (0, -.255, .255), (2, .192, .583)),
        ('inner back', shell, 1, -1, (0, -.202, .202), (2, .439, .630)),
        ('cushion crown', seat, 2, 1, (0, -.205, .205), (1, -.314, .010)),
    ]
    results = {}
    for name, surface, axis, sign, horizontal, vertical in charts:
        u, lo, hi = horizontal
        v, bottom, top = vertical
        columns = np.arange(lo, hi, .003)
        rows = np.arange(bottom, top, .003)
        depths = np.full((len(rows), len(columns)), np.nan)
        direction = np.zeros(3)
        direction[axis] = -sign
        origin = np.zeros(3)
        origin[axis] = sign
        for j, height in enumerate(rows):
            origin[v] = height
            for i, width in enumerate(columns):
                origin[u] = width
                point, normal, _, _ = surface.ray_cast(origin, direction)
                if point is None or normal[axis] * sign < .8:
                    continue
                if surface == shell and stitches.find(point)[2] < .016:
                    continue
                depths[j, i] = point[axis]
        errors = []
        for field in (depths, depths.T):
            for stride in (4, 7):
                windows = np.lib.stride_tricks.sliding_window_view(field, 4*stride + 1, axis=1)
                valid = np.isfinite(windows).all(axis=-1)
                delta = windows[valid][:, ::stride] @ np.array([1, -4, 6, -4, 1]) / 6
                errors.extend(np.abs(delta)*1000)
        if len(errors) < 1000:
            raise ValueError(f'Insufficient continuous sections in {name}')
        results[name] = np.percentile(errors, [95, 99, 100])
        print(f'{name}: {len(errors)} samples, P95/P99/peak mm {results[name].round(4)}')
        if surface == seat:
            centre = depths[:, abs(columns) <= .16]
            if not np.isfinite(centre).all():
                raise ValueError('Missing an uninterrupted longitudinal cushion section')
            front = np.maximum.accumulate(centre, axis=0)
            rear = np.maximum.accumulate(centre[::-1], axis=0)[::-1]
            hollow = np.max(np.minimum(front, rear) - centre) * 1000
            results['longitudinal hollow'] = hollow
            print(f'Deepest crown hollow between two longitudinal summits: {hollow:.3f} mm')
    return results


def render_raking(directory):
    """Render the five saved cameras with one movable grazing strip and fill."""
    scene = bpy.context.scene
    directory.mkdir(parents=True, exist_ok=True)
    for lamp in scene.objects:
        if lamp.type == 'LIGHT':
            lamp.hide_render = True

    def area(name, size, energy):
        data = bpy.data.lights.new(name, 'AREA')
        data.shape = 'DISK'
        data.size = size
        data.energy = energy
        lamp = bpy.data.objects.new(name, data)
        scene.collection.objects.link(lamp)
        return lamp

    key = area('Panel inspection strip', .35, 125)
    key.data.shape = 'RECTANGLE'
    key.data.size_y = 1.1
    fill = area('Panel inspection fill', 1.3, 23)
    target = Vector((0, -.04, .34))
    scene.cycles.samples = 14
    scene.render.resolution_x = scene.render.resolution_y = 840
    scene.render.resolution_percentage = 100
    scene.render.film_transparent = True
    views = run_path(str(Path(__file__).with_name('check-armchair-white.py')))['VIEWS']
    for view in views:
        camera = scene.objects[view.title() + ' review']
        scene.camera = camera
        for lamp, offset in ((key, (-1.25, .62, .31)), (fill, (.85, .15, 1.35))):
            lamp.location = target + camera.matrix_world.to_3x3() @ Vector(offset)
            lamp.rotation_euler = (target - lamp.location).to_track_quat('-Z', 'Y').to_euler()
        scene.render.filepath = str((directory / (view + '.png')).resolve())
        bpy.ops.render.render(write_still=True)


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:]
    if len(args) == 2 and args[0] == 'rake':
        render_raking(Path(args[1]))
        raise SystemExit(0)
    stats = inspect()
    if len(args) == 3 and args[0] == 'check':
        with np.load(args[1]) as previous:
            for panel, current in stats.items():
                if panel == 'longitudinal hollow':
                    if current > 1.0:
                        raise ValueError('Two summits and a hollow remain on the loose seat')
                    continue
                # A 1/100 mm floor avoids ratios dominated by quantization on
                # already flat panels. A new isolated ripple must also fail.
                if current[1] > max(.01, .85 * previous[panel][1]):
                    raise ValueError(f'{panel}: upper-tail ripple did not decrease')
                if current[2] > max(.05, previous[panel][2] + .02):
                    raise ValueError(f'{panel}: new local peak')
    elif len(args) != 2 or args[0] != 'measure':
        raise SystemExit('Expected measure OUTPUT, check BASELINE OUTPUT, or rake DIRECTORY')
    np.savez(args[-1], **stats)
