"""Sweep the editable upholstery in Blender. Run with --python-exit-code 1."""

from pathlib import Path
import sys

import bpy
from mathutils.bvhtree import BVHTree
from mathutils.kdtree import KDTree
import numpy as np


PITCH = .003
# Angular limits for variation between adjacent arc-length-normalized turns.
SCALES = ((1, 4.0), (3, 10.0))
SHELL = 'Continuous arms, back and seat deck'


def stitch_samples(scene):
    samples = []
    for name in ['Outside roll and rear crown seam', 'Outer panel darts', 'Inside shoulder joins']:
        for spline in scene.objects[name].data.splines:
            points = np.array([scene.objects[name].matrix_world @ point.co.to_3d()
                               for point in spline.points])
            for a, b in zip(points, points[1:]):
                steps = max(1, int(np.ceil(np.linalg.norm(b - a) / .001)))
                samples.extend(np.linspace(a, b, steps, endpoint=False))
            samples.append(points[-1])
    index = KDTree(len(samples))
    for key, point in enumerate(samples):
        index.insert(point, key)
    index.balance()
    return index


def capture(surface, origin, horizontal, vertical, direction, columns, rows, stitches):
    depth = np.full((len(rows), len(columns)), np.nan)
    coords = np.meshgrid(columns, rows)
    origins = origin + coords[0][:, :, None] * horizontal + coords[1][:, :, None] * vertical
    for row, scanline in enumerate(origins):
        for col, eye in enumerate(scanline):
            hit, normal, _, distance = surface.ray_cast(eye, direction)
            if hit is None or normal.dot(direction) > -.55:
                continue
            x, y, z = hit
            # The straight front cross rail and the deck supporting the loose
            # seat occupy the central 560 mm below the bearing surface.
            if z < .13 or (z < .224 and abs(x) < .280 and y < .13):
                continue
            if stitches is not None and stitches.find(hit)[2] < .020:
                continue
            depth[row, col] = distance
    return depth, origins


def sweep(depth, origins, direction, row_step, col_step, limit, contacts, shoulders=False):
    # Four consecutive contacts travel along a straight section plane. Scale
    # the two turns to the shorter arc so a round roll can turn progressively.
    rows, cols = depth.shape
    r = np.arange(max(0, -3 * row_step), min(rows, rows - 3 * row_step))
    c = np.arange(max(0, -3 * col_step), min(cols, cols - 3 * col_step))
    heights = np.stack([depth[np.ix_(r + k * row_step, c + k * col_step)] for k in range(4)])
    span = PITCH * np.hypot(row_step, col_step)
    dz = np.diff(heights, axis=0)
    segments = np.hypot(span, dz)
    arcs = (segments[:-1] + segments[1:]) / 2
    turns = np.diff(np.arctan2(dz, span), axis=0) / arcs
    delta = np.degrees(np.abs(turns[0] - turns[1]) * arcs.min(axis=0))
    delta[segments.max(axis=0) > span / .55] = np.nan
    # A long stride must follow the same skin throughout, including contacts
    # between the four measuring points. A silhouette break is not a bend.
    stride = max(abs(row_step), abs(col_step))
    if stride > 1:
        dr, dc = row_step // stride, col_step // stride
        previous = depth[np.ix_(r, c)]
        for i in range(1, 3 * stride + 1):
            current = depth[np.ix_(r + i*dr, c + i*dc)]
            dz_step = current - previous
            delta[~np.isfinite(dz_step) | (np.hypot(span/stride, dz_step) > span/stride/.55)] = np.nan
            previous = current
    if shoulders:
        # Centre of the four physical contacts on either rising arm/upper-back junction.
        first = origins[np.ix_(r, c)]
        last = origins[np.ix_(r + 3 * row_step, c + 3 * col_step)]
        centre = (first + last) / 2 + heights.mean(axis=0)[..., None] * direction
        x, y, z = centre.transpose(2, 0, 1)
        delta[(abs(x) <= .160) | (y <= -.155) | (z <= .360)] = np.nan
    if not np.isfinite(delta).any():
        return None
    if contacts is not None:
        us, vs = np.where(delta > .60 * limit)
        if len(us):
            points = []
            for k in range(4):
                eyes = origins[r[us] + k * row_step, c[vs] + k * col_step]
                points.append(eyes + heights[k, us, vs, None] * direction)
            contacts.append((np.stack(points, axis=1), direction, span, limit))

    i, j = np.unravel_index(np.nanargmax(delta), delta.shape)
    a, b = r[i] + row_step, c[j] + col_step
    return delta, origins[a, b] + depth[a, b] * direction


def render_bands(directory):
    """Expose fabric-panel curvature under identical view-relative inspection bands."""
    scene = bpy.context.scene
    shell = scene.objects[SHELL]
    material = bpy.data.materials.new('Surface inspection bands')
    material.use_nodes = True
    nodes = material.node_tree.nodes
    link = material.node_tree.links.new
    normals = nodes.new('ShaderNodeNewGeometry')
    transform = nodes.new('ShaderNodeVectorTransform')
    transform.vector_type = 'NORMAL'
    transform.convert_from = 'WORLD'
    transform.convert_to = 'CAMERA'
    link(normals.outputs['Normal'], transform.inputs[0])
    direction = nodes.new('ShaderNodeVectorMath')
    direction.operation = 'DOT_PRODUCT'
    direction.inputs[1].default_value = (.75, .46, .48)
    link(transform.outputs[0], direction.inputs[0])
    frequency = nodes.new('ShaderNodeMath')
    frequency.operation = 'MULTIPLY'
    frequency.inputs[1].default_value = 31
    link(direction.outputs['Value'], frequency.inputs[0])
    wave = nodes.new('ShaderNodeMath')
    wave.operation = 'SINE'
    link(frequency.outputs[0], wave.inputs[0])
    contrast = nodes.new('ShaderNodeValToRGB')
    low, high = contrast.color_ramp.elements
    low.position, low.color = .12, (.56, .72, .81, 1)
    high.position, high.color = .65, (.045, .11, .16, 1)
    link(wave.outputs[0], contrast.inputs[0])
    ink = nodes.new('ShaderNodeEmission')
    link(contrast.outputs[0], ink.inputs['Color'])
    link(ink.outputs[0], nodes['Material Output'].inputs['Surface'])

    # Applied in the background review session only. Never save the material
    # over the authored white upholstery.
    for slot in shell.material_slots:
        slot.material = material
    directory.mkdir(parents=True, exist_ok=True)
    scene.render.resolution_percentage = 100
    for view in ['right', 'back', 'three-quarter']:
        scene.camera = scene.objects[view.title() + ' review']
        scene.render.filepath = str((directory / (view + '.png')).resolve())
        bpy.ops.render.render(write_still=True)


def main():
    if '--render-bands' in sys.argv:
        render_bands(Path(sys.argv[sys.argv.index('--render-bands') + 1]))
        return
    export = Path(sys.argv[sys.argv.index('--contacts') + 1]) if '--contacts' in sys.argv else None
    contacts = [] if export else None
    chair = bpy.data.objects[SHELL]
    # Sweep the underlying foam continuously, including the locations of the
    # fabric seams. The separate finished-skin checks measure the seam grooves.
    seams = chair.modifiers['Seam compression']
    shoulders = '--shoulders' in sys.argv
    finished = '--finished' in sys.argv
    stitches = stitch_samples(bpy.context.scene) if finished else None
    original = seams.show_viewport
    try:
        seams.show_viewport = finished
        bpy.context.view_layer.update()
        surface = BVHTree.FromObject(chair, bpy.context.evaluated_depsgraph_get())
    finally:
        seams.show_viewport = original
        bpy.context.view_layer.update()

    centre = np.array([0., 0., .401])
    offset = PITCH / 2 if '--half-step' in sys.argv else 0.
    across = np.arange(-.52, .52, PITCH) + offset
    levels = np.arange(-.43, .43, PITCH) + offset
    charts = [(f'azimuth {a}', (np.cos(a*np.pi/180), np.sin(a*np.pi/180), 0), .9)
              for a in range(0, 360, 45)]
    charts += [('top', (0, 0, -1), .9), ('inside left', (-1, 0, 0), 0),
               ('inside right', (1, 0, 0), 0)]
    for a in range(0, 360, 45):
        yaw = np.radians(a)
        charts.append((f'elevated {a}', (np.cos(yaw)/np.sqrt(2), np.sin(yaw)/np.sqrt(2),
                                         -1/np.sqrt(2)), .9))
    peaks = {k: (0., '', []) for k, _ in SCALES}
    totals = {k: [0, 0] for k, _ in SCALES}
    for name, vector, eye_distance in charts:
        direction = np.asarray(vector, dtype=float)
        horizontal = np.cross(direction, [0, 0, 1])
        if np.linalg.norm(horizontal) < 1e-8:
            horizontal = np.array([1., 0., 0.])
        horizontal /= np.linalg.norm(horizontal)
        vertical = np.cross(horizontal, direction)
        depth, eyes = capture(surface, centre - direction * eye_distance, horizontal, vertical,
                              direction, across, levels, stitches)
        for k, limit in SCALES:
            previous_count = totals[k][0]
            for di, dj in [(0, k), (k, 0), (k, k), (k, -k)]:
                window = sweep(depth, eyes, direction, di, dj, limit, contacts, shoulders)
                if window is None:
                    continue
                scores, position = window
                totals[k][0] += np.isfinite(scores).sum()
                totals[k][1] += (scores > limit).sum()
                peak = np.nanmax(scores)
                if peak > peaks[k][0]:
                    peaks[k] = peak, name, position.round(4).tolist()
            if not shoulders and totals[k][0] == previous_count:
                raise ValueError(f'No continuous upholstery sections for {name} at stride {k}')
    failed = False
    for k, limit in SCALES:
        count, over = totals[k]
        peak, chart, position = peaks[k]
        print(f'{k*3} mm pitch: {count} windows, {over} over {limit:g} degrees, '
              f'peak {peak:.2f} degrees, {chart}, XYZ {position}')
        failed |= count == 0 or over > 0
    if export and contacts:
        points = np.concatenate([entry[0] for entry in contacts])
        directions = np.concatenate([np.tile(d, (len(p), 1)) for p, d, _, _ in contacts])
        spans = np.concatenate([np.full(len(p), span) for p, _, span, _ in contacts])
        limits = np.concatenate([np.full(len(p), limit) for p, _, _, limit in contacts])
        unique, inverse = np.unique(points.reshape(-1, 3).round(6), axis=0, return_inverse=True)
        normals = np.array([surface.find_nearest(point)[1][:] for point in unique])
        np.savez_compressed(export, points=points, normals=normals[inverse].reshape(points.shape),
                            directions=directions, spans=spans, limits=limits)
    if failed:
        raise ValueError('Upholstery curvature changes abruptly under the moving probe')


if __name__ == '__main__':
    main()
