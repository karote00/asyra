"""Validate the complete editable clay chair and its five photographic projections.

In Blender, --sample writes surface evidence, --verify rechecks it and --render
captures the five saved cameras. In the image-review Python environment,
--photos scores the source masks and --sheet pairs the photographs and renders.
"""
import json
from pathlib import Path
from runpy import run_path
import sys

import numpy as np


def check_seams(scene, graph, upholstery, surface):
    material = upholstery.data.materials[0]
    nodes = material.node_tree.nodes
    shader = next(node for node in nodes if node.type == 'BSDF_PRINCIPLED')
    normals = shader.inputs['Normal'].links
    if not normals or normals[0].from_node.type != 'BUMP' or not normals[0].from_node.inputs['Height'].is_linked:
        raise ValueError('The shell has no pressed upholstery seams')

    group = upholstery.modifiers['Seam compression'].node_group
    curves = {node.inputs['Object'].default_value.name: node.inputs['Object'].default_value
              for node in group.nodes if node.type == 'OBJECT_INFO'}
    def paths(name, count):
        guide = curves[name]
        if guide.type != 'CURVE' or len(guide.data.splines) != count:
            raise ValueError(f'{name}: incorrect number of seam paths')
        lines = [np.array([guide.matrix_world @ point.co.to_3d() for point in spline.points])
                 for spline in guide.data.splines]
        for line in lines:
            if max(surface.find_nearest(p)[3] for p in line[::4]) > .003:
                raise ValueError(f'{name}: seam leaves the upholstered surface')
        if count == 2 and not np.allclose(lines[0] * [-1, 1, 1], lines[1], atol=.001):
            raise ValueError(f'{name}: the two sides do not match')
        return lines

    roll, = paths('Outside roll and rear crown seam', 1)
    if min(roll[0, 0], -roll[-1, 0]) < .28 or max(roll[[0, -1], 2]) > .16:
        raise ValueError('The outer roll must reach the bottom return of both arm fronts')
    if not np.any((abs(roll[:, 0]) < .005) & (roll[:, 1] > .28) & (roll[:, 2] > .60)):
        raise ValueError('The roll no longer continues across the back')
    darts = paths('Outer panel darts', 2)
    for dart in darts:
        if np.linalg.norm(roll - dart[0], axis=1).min() > .003 or dart[-1, 2] > .16:
            raise ValueError('A side dart misses the roll or the lower return')
    linings = paths('Inside shoulder joins', 2)
    for lining in linings:
        if lining[0, 2] - lining[-1, 2] < .15 or lining[-1, 2] > .35:
            raise ValueError('An inside join stops above the cushion')
        for point in lining[::6]:
            normal = surface.find_nearest(point)[1]
            if normal.x * np.sign(point[0]) > .25 and normal.z < .6:
                raise ValueError('An inside join crossed onto the outside arm panel')

    # Register all guides with the whole chair. Independent centering of a
    # stitch line would erase the placement error that this check measures.
    vertices = []
    for obj in scene.objects:
        if obj.type == 'MESH':
            mesh = obj.evaluated_get(graph).data
            xyz = np.empty((len(mesh.vertices), 3), dtype=np.float32)
            mesh.vertices.foreach_get('co', xyz.ravel())
            world = np.asarray(obj.matrix_world)
            vertices.append(xyz @ world[:3, :3].T + world[:3, 3])
    body = np.vstack(vertices)
    segments = {'outside': roll[roll[:, 0] > 0], 'rear': roll[roll[:, 1] > .28],
                'dart': darts[0], 'inside': linings[0]}
    fixture = (Path(__file__).resolve().parents[3] / 'assets/asyra-office/models/'
               'lounge-furnishings/review/armchair-seam-traces.json')
    for view, targets in json.loads(fixture.read_text())['views'].items():
        camera = np.asarray(scene.objects[view.title() + ' review'].matrix_world.inverted())
        def project(points):
            local = points @ camera[:3, :3].T + camera[:3, 3]
            return local[:, :2] / -local[:, 2:3] * [1, -1]
        frame = project(body)
        scale = 480 / np.ptp(frame[:, 1])
        offset = [300 - scale*(frame[:, 0].min()+frame[:, 0].max())/2, 10 - scale*frame[:, 1].min()]
        for name, target in targets.items():
            line = project(segments[name]) * scale + offset
            distances = np.linalg.norm(np.asarray(target['points'])[:, None] - line, axis=2)
            error = distances.min(axis=1).mean()
            print(f'{view} {name} seam: mean photographic landmark distance {error:.2f} px')
            if error > target['maxMeanPixels']:
                raise ValueError(f'{view} {name} seam misses the photographic landmarks')


def sample(output, verify=False):
    import bmesh
    import bpy
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree

    review = run_path(str(Path(__file__).with_name('check-armchair-white.py')))
    scene = bpy.context.scene
    graph = bpy.context.evaluated_depsgraph_get()
    for name in review['PARTS']:
        obj = scene.objects[name]
        mesh = bmesh.new()
        try:
            mesh.from_mesh(obj.data)
            if any(not edge.is_manifold for edge in mesh.edges):
                raise ValueError(f'{name}: open or non-manifold control surface')
            if any(not face.smooth for face in mesh.faces):
                raise ValueError(f'{name}: flat shading on subdivided upholstery or feet')
        finally:
            mesh.free()
        if name.startswith('foot-'):
            foot = obj.evaluated_get(graph)
            floor = min((foot.matrix_world @ v.co).z for v in foot.data.vertices)
            if abs(floor) > .0001:
                raise ValueError(f'{name}: ground contact at {floor:.5f} m')

    shell, seat = [BVHTree.FromObject(scene.objects[name], graph) for name in review['PARTS'][:2]]
    check_seams(scene, graph, scene.objects[review['PARTS'][0]], shell)
    # Measure vertical sections against their own end-to-end chord so a
    # slight rake is distinguishable from a bulging cushion face.
    face_bows, face_rakes = [], []
    for x in np.linspace(-.23, .23, 13):
        depths = [seat.ray_cast((x, -1, z), (0, 1, 0))[0].y for z in np.linspace(.249, .322, 21)]
        chord = np.linspace(depths[0], depths[-1], len(depths))
        face_bows.append(max(abs(depths - chord)) * 1000)
        face_rakes.append(abs(np.degrees(np.arctan2(depths[-1] - depths[0], .073))))
    roll = scene.objects['Outside roll and rear crown seam'].data.splines[0]
    points = np.array([point.co[:3] for point in roll.points])
    reversals = []
    for side in (-1, 1):
        flank = points[(points[:, 0]*side > .26) & (points[:, 2] > .31)]
        for y in np.linspace(-.20, .10, 13):
            seam_z = flank[np.argmin(abs(flank[:, 1] - y)), 2]
            levels = np.linspace(seam_z - .057, seam_z - .010, 12)
            widths = [side*shell.ray_cast((side, y, z), (-side, 0, 0))[0].x for z in levels]
            headings = np.degrees(np.arctan2(np.diff(widths), np.diff(levels)))
            reversals.append(max(np.diff(headings)))
    print(f'Front boxing bow {max(face_bows):.2f} mm, rake {max(face_rakes):.2f} degrees; '
          f'outer panel reverse turn {max(reversals):.2f} degrees')
    if max(face_bows) > 1 or max(face_rakes) > 7:
        raise ValueError('Cushion boxing must have a flat, slightly raked front')
    if max(reversals) > 2:
        raise ValueError('Secondary ridge below an exterior arm seam')
    # Measure the shell from the front, overhead and inside the shoulders.
    # The projected edges must turn progressively in both camera directions.
    back_stations = np.linspace(-.25, .25, 51)
    crest, rear = [], []
    for x in back_stations:
        upper = [shell.ray_cast((x, y, 1), (0, 0, -1))[0] for y in np.linspace(.12, .37, 101)]
        outer = [shell.ray_cast((x, 1, z), (0, -1, 0))[0] for z in np.linspace(.34, .69, 141)]
        if not any(hit is not None for hit in upper) or not any(hit is not None for hit in outer):
            raise ValueError(f'Missing backrest contour at {x:.3f} m')
        crest.append(max(hit.z for hit in upper if hit is not None))
        rear.append(max(hit.y for hit in outer if hit is not None))
    for profile, depths, limit in [('upper rim', crest, 13), ('rear plan', rear, 6)]:
        headings = np.degrees(np.arctan2(np.diff(depths), np.diff(back_stations)))
        turns = np.diff(headings)
        if max(abs(turns)) > limit or (profile == 'rear plan' and max(turns) > .5):
            raise ValueError(f'Backrest {profile} turns {min(turns):.2f} to {max(turns):.2f} '
                             'degrees per 10 mm of width')
        print(f'Backrest {profile}: peak heading change {max(abs(turns)):.2f} degrees per 10 mm')

    # Sample by arc length so that a steep lining on the inside of each arm
    # is measured at the same physical spacing as the flatter center panel.
    for height, limit in ((.50, 24), (.54, 20), (.58, 16)):
        for side in (-1, 1):
            xs = np.linspace(.04, .259, 220)
            hits = [shell.ray_cast((side*x, -1, height), (0, 1, 0))[0] for x in xs]
            if any(hit is None for hit in hits):
                raise ValueError('Missing inner shoulder section')
            curve = np.column_stack((xs, [hit.y for hit in hits]))
            length = np.r_[0, np.cumsum(np.linalg.norm(np.diff(curve, axis=0), axis=1))]
            stations = np.arange(0, length[-1] - .001, .01)
            dx, dy = (np.diff(np.interp(stations, length, axis)) for axis in curve.T)
            peak = max(abs(np.diff(np.degrees(np.arctan2(dy, dx)))))
            if peak > limit:
                raise ValueError(f'Inner shoulder turns {peak:.2f} degrees over 10 mm at {height} m')
            print(f'Inner shoulder at {height:.2f} m, side {side}: peak turn {peak:.2f} degrees')
    # Short chords detect local hollows even when the visible mask fits the photo.
    dents = []
    for x in np.linspace(-.19, .19, 11):
        for y in np.linspace(-.31, .06, 17):
            for dx, dy in ((0, .035), (.035, 0), (.025, .025), (.025, -.025)):
                points = [seat.ray_cast((x + t*dx, y + t*dy, .55), (0, 0, -1))[0]
                          for t in (-1, 0, 1)]
                if any(point is None for point in points):
                    raise ValueError('Missing upper cushion section')
                a, middle, b = points
                dents.append(((a.z + b.z) / 2 - middle.z) * 1000)
    if max(dents) > .35:
        raise ValueError(f'Cushion crown dips below its chord by {max(dents):.2f} mm')
    print(f'{len(dents)} crown chords: maximum depression {max(0., max(dents)):.2f} mm')
    # Check signed changes of heading over the full cushion nose. Straight
    # runs joined by short fillets can still pass the crown and mask checks.
    nose_stations = np.linspace(-.28, .28, 29)
    def cushion_front_section(height):
        hits = [seat.ray_cast((x, -1, height), (0, 1, 0))[0] for x in nose_stations]
        if any(hit is None for hit in hits):
            raise ValueError(f'Missing cushion nose at height {height}')
        return [hit.y for hit in hits]

    sections = {f'{z:.3f} m': cushion_front_section(z) for z in (.250, .278, .305)}
    sections['overhead outline'] = np.min(
        [cushion_front_section(z) for z in np.linspace(.237, .331, 48)], axis=0)
    for section, depths in sections.items():
        headings = np.arctan2(np.diff(depths), np.diff(nose_stations))
        turns = np.degrees(np.diff(headings))
        if turns.min() < .35 or turns.max() > 4.5 or np.max(np.abs(np.diff(turns))) > 1.5:
            raise ValueError(f'Interrupted cushion front curve at {section}: '
                             f'heading changes {turns.min():.2f} to {turns.max():.2f} degrees')
        print(f'Cushion front at {section}: heading changes '
              f'{turns.min():.2f} to {turns.max():.2f} degrees per 20 mm')
    # A straight upholstered cross rail joins the arm ends. Its face has a
    # frame-owned datum across the span and through the height of the flat panel.
    rail_depths = []
    for x in np.linspace(-.28, .28, 33):
        for z in (.149, .167, .185, .203, .215):
            front = shell.ray_cast((x, -1, z), (0, 1, 0))[0]
            if front is None:
                raise ValueError('Missing front cross rail')
            rail_depths.append(front.y)
    deviation = np.ptp(rail_depths) * 1000
    if deviation > .6:
        raise ValueError(f'Front rail face spans {deviation:.2f} mm in depth')
    print(f'{len(rail_depths)} front face samples span {deviation:.2f} mm in depth')

    # Check the entire front profile, including the rounded top and bottom
    # returns. A flat vertical section alone could hide a bowed leading lip.
    leading_profile = []
    for x in np.linspace(-.28, .28, 33):
        depths = []
        for z in np.linspace(.122, .250, 129):
            hit = shell.ray_cast((x, -1, z), (0, 1, 0))[0]
            if hit is not None:
                depths.append(hit.y)
        leading_profile.append(min(depths))
    profile_span = np.ptp(leading_profile) * 1000
    if profile_span > 2:
        raise ValueError(f'Bare rail outline bows by {profile_span:.2f} mm in plan')
    print(f'Bare rail outline depth range across 560 mm: {profile_span:.2f} mm')

    overhang = []
    for x in np.linspace(-.24, .24, 25):
        rail = shell.ray_cast((x, -1, .19), (0, 1, 0))[0]
        face = seat.ray_cast((x, -1, .278), (0, 1, 0))[0]
        if rail is None or face is None:
            raise ValueError('Missing cushion or rail at the front')
        overhang.append((rail.y - face.y) * 1000)
    if not 5 < overhang[12] < 35 or np.ptp(overhang) < 10:
        raise ValueError('Expected a projecting cushion nose with separate rounded corners')
    print(f'Cushion projection: center {overhang[12]:.2f} mm, range {min(overhang):.2f} to {max(overhang):.2f} mm')
    # Measure the occupied interface, starting behind the free lower roll at its
    # front edge. A broad rear contact alone could hide a suspended cushion nose.
    bearing = []
    for x in np.linspace(-.24, .24, 25):
        leading = shell.ray_cast((x, -1, .199), (0, 1, 0))[0]
        nose = seat.ray_cast((x, -1, .278), (0, 1, 0))[0]
        if leading is None or nose is None:
            raise ValueError('Missing support or cushion')
        bearing_start = max(leading.y + .020, nose.y + .025)
        for y in (bearing_start, bearing_start + .020, -.21, -.12, -.04, .04):
            deck = shell.ray_cast((x, y, .261), (0, 0, -1))[0]
            pad = seat.ray_cast((x, y, .150), (0, 0, 1))[0]
            if deck is None or pad is None:
                raise ValueError(f'Missing bearing surface at {x}, {y}')
            bearing.append((pad.z - deck.z) * 1000)
    if min(bearing) < -.15 or max(bearing) > .6:
        raise ValueError(f'Cushion-to-deck clearance: {min(bearing):.2f} to {max(bearing):.2f} mm')
    print(f'{len(bearing)} deck clearances: {min(bearing):.2f} to {max(bearing):.2f} mm')
    # The separate cushion rolls back above the base at its free edge.
    # Measure from the face so a rail overhang cannot impersonate this return.
    relief = []
    for x in np.linspace(-.20, .20, 17):
        face = seat.ray_cast((x, -1, .265), (0, 1, 0))[0]
        if face is None:
            raise ValueError(f'Missing free cushion edge at {x}')
        underside = seat.ray_cast((x, face.y + .004, .15), (0, 0, 1))[0]
        bearing_point = seat.ray_cast((x, face.y + .024, .15), (0, 0, 1))[0]
        if underside is None or bearing_point is None:
            raise ValueError(f'Missing cushion return at {x}')
        relief.append((underside.z - bearing_point.z) * 1000)
    if min(relief) < 2 or max(relief) > 8:
        raise ValueError(f'Free cushion edge rise: {min(relief):.2f} to {max(relief):.2f} mm')
    print(f'{len(relief)} free edge rises: {min(relief):.2f} to {max(relief):.2f} mm')
    # Check the lower front face independently of the freely crowned upper
    # surface. Anchor the three samples to the local support height.
    setbacks, rises = [], []
    for x in (0, .12, .20):
        face = []
        rail_front = shell.ray_cast((x, -1, .199), (0, 1, 0))[0]
        if rail_front is None:
            raise ValueError(f'Missing rail at {x}')
        support = shell.ray_cast((x, rail_front.y + .012, .261), (0, 0, -1))[0]
        if support is None:
            raise ValueError(f'Missing support at {x}')
        for height in support.z + np.array([.023, .048, .073]):
            hit = seat.ray_cast((x, -1, height), (0, 1, 0))[0]
            if hit is None:
                raise ValueError(f'Missing front boxing at {x}, {height}')
            face.append(hit.y)
        setbacks.extend((face[0] - face[1], face[2] - face[1]))
        nose = seat.ray_cast((x, face[1] + .006, .5), (0, 0, -1))[0]
        crown = seat.ray_cast((x, face[1] + .096, .5), (0, 0, -1))[0]
        if nose is None or crown is None:
            raise ValueError(f'Missing cushion crown at {x}')
        rises.append(crown.z - nose.z)
    if min(rises) < .012:
        raise ValueError(f'Missing crown above the front face: {min(rises) * 1000:.1f} mm')
    print(f'Crown rise behind front face: {min(rises)*1000:.1f} to {max(rises)*1000:.1f} mm')
    if max(abs(distance) for distance in setbacks) > .006:
        raise ValueError(f'Front boxing rolls away by {max(map(abs, setbacks)) * 1000:.1f} mm')
    print(f'Maximum front boxing setback: {max(map(abs, setbacks)) * 1000:.1f} mm')
    gaps = []
    for side in (-1, 1):
        direction = Vector((side, 0, 0))
        for y in np.linspace(-.28, .105, 32):
            origin = Vector((0, y, .29))
            arm = shell.ray_cast(origin, direction)[0]
            pad = seat.ray_cast(origin, direction)[0]
            if arm is None or pad is None:
                raise ValueError(f'Missing cushion or lining at {side}, {y}')
            gaps.append((arm - pad).dot(direction) * 1000)
    if min(gaps) < 0 or max(gaps) > 5:
        raise ValueError(f'Cushion clearance outside 0–5 mm: {min(gaps):.2f} to {max(gaps):.2f}')
    print(f'64 cushion clearances: {min(gaps):.2f} to {max(gaps):.2f} mm')
    rear_gaps = []
    for height in (.29, .31):
        origin = Vector((0, -.095, height))
        for angle in np.linspace(-1.08, 1.08, 45):
            direction = Vector((np.sin(angle), np.cos(angle), 0))
            back = shell.ray_cast(origin, direction)[0]
            pad = seat.ray_cast(origin, direction)[0]
            if back is None or pad is None:
                raise ValueError('Missing cushion-to-back contact surface')
            rear_gaps.append((back - pad).dot(direction) * 1000)
    if min(rear_gaps) < 0 or max(rear_gaps) > 5:
        raise ValueError(f'Rear cushion clearance: {min(rear_gaps):.2f} to {max(rear_gaps):.2f} mm')
    print(f'90 rear clearances: {min(rear_gaps):.2f} to {max(rear_gaps):.2f} mm')
    surfaces = review['sample_study']()
    if verify:
        with np.load(output, allow_pickle=False) as expected:
            for name, current in surfaces.items():
                if not np.array_equal(current, expected[name]):
                    raise ValueError(f'{name}: saved surface or camera differs from the reviewed study')
    else:
        np.savez_compressed(output, **surfaces)


def render(directory):
    import bpy

    views = run_path(str(Path(__file__).with_name('check-armchair-white.py')))['VIEWS']
    directory.mkdir(parents=True, exist_ok=True)
    scene = bpy.context.scene
    for view in views:
        scene.camera = scene.objects[view.title() + ' review']
        scene.render.filepath = str((directory / (view + '.png')).resolve())
        bpy.ops.render.render(write_still=True)


def photos(source):
    review = run_path(str(Path(__file__).with_name('review-armchair-roll.py')))
    with np.load(source, allow_pickle=False) as samples:
        scores = review['measure'](samples)
        rows = np.arange(40, 151)
        front = review['traces'](samples, 'front')[0]
        def side_angles(mask):
            left = np.argmax(mask[rows], axis=1)
            right = mask.shape[1] - 1 - np.argmax(mask[rows, ::-1], axis=1)
            return np.degrees(np.arctan([np.polyfit(rows, edge, 1)[0] for edge in (-left, right)]))
        actual = side_angles(front)
        expected = side_angles(review['TARGETS']['front'][0])
        print(f'Frontal backrest sides from vertical: {actual.round(2)} degrees; photo {expected.round(2)}')
        top = review['traces'](samples, 'top')[1]
        reference = review['TARGETS']['top'][1]
        columns = np.arange(148, 453)
        rear_error = np.abs(top[:, columns].argmax(axis=0) - reference[:, columns].argmax(axis=0))
        print(f'Overhead rear contact: mean {rear_error.mean():.2f} px, 95th percentile {np.percentile(rear_error, 95):.2f} px')
    failures = []
    if max(abs(actual - expected)) > 1.8:
        failures.append('frontal backrest side inclinations')
    if rear_error.mean() > 3 or np.percentile(rear_error, 95) > 7:
        failures.append('overhead cushion-to-back contact')
    if scores['three-quarter']['seat'] < .93:
        failures.append('three-quarter cushion contour')
    for view, row in scores.items():
        print(view, ' '.join(f'{key}={value:.3f}' for key, value in row.items()))
        if row['outline'] < .90:
            failures.append(f'{view}: outline')
        if 'seat' in row and row['seat'] < (.50 if view == 'right' else .85):
            failures.append(f'{view}: exposed cushion')
        if 'far_span' in row and (row['far_span'] < .98 or row['far'] > 8 or row['near'] > 10):
            failures.append(f'{view}: visible near/far arm crowns')
    if failures:
        raise ValueError(', '.join(failures))


def sheet(render_dir, output, detail_output=None):
    from PIL import Image, ImageDraw, ImageFont

    review = run_path(str(Path(__file__).with_name('review-armchair-roll.py')))
    pattern = review['SPEC']
    source = review['PHOTO']['PATTERN'].parent / pattern['source']
    views = tuple(review['TARGETS'])
    plate = Image.new('RGB', (1224, 74 + len(views) * 540), '#f7f6f3')
    draw = ImageDraw.Draw(plate)
    heading = ImageFont.load_default(size=26)
    label = ImageFont.load_default(size=20)
    draw.text((12, 17), 'Original photographs', font=heading, fill='#272727')
    draw.text((624, 17), 'Blender clay study', font=heading, fill='#272727')
    # Both columns use the same crop in the registered whole-chair coordinate system.
    detail_regions = {'top': (68, 121, 528, 333), 'three-quarter': (27, 172, 332, 359)}
    if detail_output:
        detail = Image.new('RGB', (1224, 886), '#f7f6f3')
        detail_draw = ImageDraw.Draw(detail)
        for left, title in ((12, 'Original photograph'), (624, 'Blender clay study')):
            detail_draw.text((left, 12), title, font=heading, fill='#272727')
        detail_y = 54
    with Image.open(source) as original:
        for row, view in enumerate(views):
            top = 66 + row * 540
            draw.text((12, top), view.replace('-', ' ').title(), font=label, fill='#333333')
            photo = review['PHOTO']['registered_photo'](original.crop(pattern[view]['crop']))
            clay = review['registered_render'](render_dir / (view + '.png'))
            plate.paste(photo, (12, top + 28))
            plate.paste(clay, (624, top + 28))
            if detail_output and view in detail_regions:
                detail_draw.text((12, detail_y), view.replace('-', ' ').title(), font=label, fill='#333333')
                detail_y += 28
                for left, image in ((12, photo), (624, clay)):
                    crop = image.crop(detail_regions[view])
                    height = round(584 * crop.height / crop.width)
                    detail.paste(crop.resize((584, height), Image.Resampling.LANCZOS), (left, detail_y))
                detail_y += height + 20
    plate.save(output, quality=96, subsampling=0)
    if detail_output:
        detail.crop((0, 0, detail.width, detail_y)).save(detail_output, quality=96, subsampling=0)


if __name__ == '__main__':
    arguments = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    mode, *paths = arguments
    if mode == '--sample':
        sample(Path(paths[0]))
    elif mode == '--verify':
        sample(Path(paths[0]), verify=True)
    elif mode == '--render':
        render(Path(paths[0]))
    elif mode == '--photos':
        photos(Path(paths[0]))
    elif mode == '--sheet':
        sheet(*map(Path, paths))
    else:
        raise ValueError('Expected --sample, --verify, --render, --photos or --sheet')
