"""Compare actual white-study surfaces to the preferred five-view Blender baseline.

Run with Blender in background mode on the saved study. Pass --exact after --
when verifying a restoration. The reviewer only reads the reference fixture.
"""
from pathlib import Path
import sys

import bpy
import numpy as np
from mathutils import Vector

BASELINE = (Path(__file__).resolve().parents[3] / 'assets/asyra-office/models/'
            'lounge-furnishings/review/armchair-white-baseline.npz')
VIEWS = ('front', 'right', 'back', 'top', 'three-quarter')
PARTS = ('Continuous arms, back and seat deck', 'Inset crowned seat',
         'foot-1', 'foot-2', 'foot-3', 'foot-4')
SIZE = 320


def sample_view(scene, graph, name):
    camera = scene.objects[name.title() + ' review']
    if camera.data.type != 'PERSP':
        raise ValueError(f'{name}: expected the fixed perspective camera')
    origin = camera.matrix_world.translation
    corners = [camera.matrix_world @ corner - origin
               for corner in camera.data.view_frame(scene=scene)]
    # Blender view_frame order: top right, bottom right, bottom left, top left.
    right = corners[0] - corners[3]
    down = corners[2] - corners[3]
    axis = camera.matrix_world.to_quaternion() @ Vector((0, 0, -1))
    rig = np.array([tuple(origin), *(tuple(v.normalized()) for v in corners)])
    part_ids = np.zeros((SIZE, SIZE), dtype=np.uint8)
    depth = np.zeros((SIZE, SIZE), dtype=np.uint16)
    offsets = [right * ((x + .5) / SIZE) for x in range(SIZE)]
    ids = {part: i for i, part in enumerate(PARTS, 1)}
    for y in range(SIZE):
        start = corners[3] + down * ((y + .5) / SIZE)
        for x, offset in enumerate(offsets):
            hit, point, _, _, obj, _ = scene.ray_cast(graph, origin, start + offset)
            if hit:
                part_ids[y, x] = ids[obj.name]
                millimetres = round((point - origin).dot(axis) * 1000)
                if not 0 < millimetres <= 65535:
                    raise ValueError(f'{name}: depth is outside the fixture range')
                depth[y, x] = millimetres
    return rig, part_ids, depth


def sample_study():
    scene = bpy.context.scene
    if {obj.name for obj in scene.objects if obj.type == 'MESH'} != set(PARTS):
        raise ValueError('Expected the shell, cushion and four feet')
    for name in PARTS:
        for modifier in scene.objects[name].modifiers:
            if modifier.type == 'SUBSURF' and modifier.levels != modifier.render_levels:
                raise ValueError(f'{name}: preview and render subdivision must match')
    graph = bpy.context.evaluated_depsgraph_get()
    fields = ('rig', 'parts', 'depth')
    return {view + '_' + field: value for view in VIEWS
            for field, value in zip(fields, sample_view(scene, graph, view))}


def arm_starts(data, view):
    """Image columns of the visible near and far upper arm noses."""
    origin, top_right, _, bottom_left, top_left = data[view + '_rig']
    camera_axis = (top_right + bottom_left)
    camera_axis /= np.linalg.norm(camera_axis)
    rows, cols = np.nonzero(data[view + '_parts'] == 1)
    rays = (top_left + (top_right - top_left) * ((cols[:, None] + .5) / SIZE)
            + (bottom_left - top_left) * ((rows[:, None] + .5) / SIZE))
    depth = data[view + '_depth'][rows, cols] * .001
    x, y, z = (origin + rays * (depth / (rays @ camera_axis))[:, None]).T
    nose = (y < -.12) & (z > .36)
    # Trace the forward curve at six consecutive physical heights. A single
    # foremost column can belong to a different point as the roll changes.
    far = (x < -.18) & (y < -.12)
    edge = []
    for bottom in (.354, .362, .370, .378, .386, .394):
        strip = cols[far & (z >= bottom) & (z < bottom + .008)]
        if strip.size < 3:
            raise ValueError(f'{view}: far arm missing at {bottom:.3f} m')
        edge.append(int(np.partition(strip, 2)[2]))
    # Require several samples in the leading column to suppress tangencies.
    starts = tuple(int(np.flatnonzero(np.bincount(cols[nose & side], minlength=SIZE) >= 3)[0])
                   for side in (x > .18, x < -.18))
    return starts, np.array(edge)


def check_study(exact=False):
    actual = sample_study()
    failures = []
    with np.load(BASELINE, allow_pickle=False) as baseline:
        for view in VIEWS:
            if not np.allclose(actual[view+'_rig'], baseline[view+'_rig'], atol=1e-6, rtol=0):
                failures.append(f'{view}: camera moved')
                continue
            new, old = actual[view+'_parts'], baseline[view+'_parts']
            depth_delta = np.abs(actual[view+'_depth'].astype(int) - baseline[view+'_depth'])
            for index, part in enumerate(('whole',) + PARTS):
                before = old == index if index else old != 0
                after = new == index if index else new != 0
                common = before & after
                union = before | after
                changed = np.count_nonzero(before ^ after)
                if np.count_nonzero(before) < 50 and index >= 3:
                    if changed > 2:
                        failures.append(f'{view} {part}: {changed} changed samples')
                elif union.any():
                    overlap = np.count_nonzero(common) / np.count_nonzero(union)
                    if overlap < (.985 if index == 0 else .96):
                        failures.append(f'{view} {part}: visible overlap {overlap:.1%}')
                if index in (1, 2) and common.any():
                    displaced = np.mean(depth_delta[common] > 6)
                    if displaced > .02:
                        failures.append(f'{view} {part}: {displaced:.1%} of shared area moved over 6 mm')
            if view in ('right', 'three-quarter') and not exact:
                before, old_curve = arm_starts(baseline, view)
                after, new_curve = arm_starts(actual, view)
                advance = old_curve - new_curve
                print(f'{view} visible near/far arm columns {before} -> {after}, '
                      f'visible seat samples {np.sum(new == 2)}')
                print(f'{view} far roll advance by height: {advance.tolist()}')
                if after[1] > before[1] or np.any(advance < 0) or np.mean(advance) < 1:
                    failures.append(f'{view}: far upper arm must emerge earlier')
            if exact and (not np.array_equal(new, old) or depth_delta.any()):
                failures.append(f'{view}: restoration differs from stored geometry samples')
    if failures:
        raise ValueError('White model shape regression\n' + '\n'.join(failures))
    print('White model: five fixed cameras, silhouettes, visible parts and depths passed'
          + (' with exact sampled geometry.' if exact else '.'))


if __name__ == '__main__':
    if '--samples' in sys.argv:
        destination = Path(sys.argv[sys.argv.index('--samples') + 1])
        np.savez_compressed(destination, **sample_study())
    else:
        check_study('--exact' in sys.argv)
