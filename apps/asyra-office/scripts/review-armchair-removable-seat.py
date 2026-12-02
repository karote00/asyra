"""Measure the removable cushion and render registered shell and assembly evidence."""
import argparse
import hashlib
import json
import sys
from pathlib import Path
from runpy import run_path

import numpy as np

SEAT = 'Inset crowned seat'
HERE = Path(__file__).resolve().parent


def fingerprint():
    import bpy

    obj = bpy.context.scene.objects[SEAT]
    graph = bpy.context.evaluated_depsgraph_get()
    digest = hashlib.sha256()
    digest.update(np.asarray(obj.matrix_world, dtype='<f8').tobytes())
    for mesh in (obj.data, obj.evaluated_get(graph).data):
        for items, field, width, dtype in (
            (mesh.vertices, 'co', 3, '<f4'), (mesh.edges, 'vertices', 2, '<i4'),
            (mesh.loops, 'vertex_index', 1, '<i4'), (mesh.polygons, 'loop_total', 1, '<i4')
        ):
            values = np.empty(len(items) * width, dtype=dtype)
            items.foreach_get(field, values)
            digest.update(values.tobytes())
    return digest.hexdigest()


def check(source):
    expected = source.read_text().strip()
    actual = fingerprint()
    if actual != expected:
        raise ValueError(f'Baseline seat or transform changed: {actual} != {expected}')
    print(f'Baseline seat and transform verified: {actual}')


def render(directory, source):
    import bpy

    check(source)
    seat = bpy.context.scene.objects[SEAT]
    render_views = run_path(str(HERE / 'review-armchair-whole.py'))['render']
    initial = seat.hide_render
    try:
        for hidden, group in ((True, 'shell'), (False, 'assembled')):
            seat.hide_render = hidden
            render_views(directory / group)
    finally:
        seat.hide_render = initial
    check(source)
    model = Path(bpy.data.filepath)
    (directory / 'source.json').write_text(json.dumps({
        'blend': model.name, 'sha256': hashlib.sha256(model.read_bytes()).hexdigest(),
        'seat': fingerprint(),
        'frames': {str(path.relative_to(directory)): hashlib.sha256(path.read_bytes()).hexdigest()
                   for path in sorted(directory.glob('*/*.png'))}
    }, indent=2) + '\n')


def inspect_assembly():
    import bpy
    from mathutils import Vector
    from mathutils.bvhtree import BVHTree

    scene = bpy.context.scene
    graph = bpy.context.evaluated_depsgraph_get()
    shell, seat = (BVHTree.FromObject(scene.objects[name], graph) for name in
                   ('Continuous arms, back and seat deck', SEAT))

    def hit(surface, origin, direction):
        point = surface.ray_cast(origin, direction)[0]
        if point is None:
            raise ValueError(f'Missing assembly surface at {origin} along {direction}')
        return point

    clearances = {'side': [], 'rear': [], 'deck': []}
    for height in (.29, .31):
        for side in (-1, 1):
            direction = Vector((side, 0, 0))
            for y in np.linspace(-.28, .105, 32):
                origin = (0, y, height)
                clearances['side'].append((hit(shell, origin, direction) -
                                           hit(seat, origin, direction)).dot(direction))
        for angle in np.linspace(-1.08, 1.08, 45):
            origin = (0, -.095, height)
            direction = Vector((np.sin(angle), np.cos(angle), 0))
            clearances['rear'].append((hit(shell, origin, direction) -
                                       hit(seat, origin, direction)).dot(direction))
    for x in np.linspace(-.24, .24, 25):
        rail = hit(shell, (x, -1, .199), (0, 1, 0))
        nose = hit(seat, (x, -1, .278), (0, 1, 0))
        start = max(rail.y + .020, nose.y + .025)
        for y in (start, start + .020, -.21, -.12, -.04, .04):
            deck = hit(shell, (x, y, .261), (0, 0, -1))
            bottom = hit(seat, (x, y, .150), (0, 0, 1))
            clearances['deck'].append(bottom.z - deck.z)
    failures = []
    for name, distances in clearances.items():
        low, high = np.array([min(distances), max(distances)]) * 1000
        print(f'{name}: {len(distances)} clearances, {low:.2f} to {high:.2f} mm')
        minimum, maximum = (-.15, .60) if name == 'deck' else (0, 5)
        if low < minimum or high > maximum:
            failures.append(name)
    if failures:
        raise ValueError('Outside assembly clearance limits: ' + ', '.join(failures))


def check_boxing():
    """Probe the lower front corners where a pinched cheek can form a projecting flap."""
    import bpy
    from mathutils.bvhtree import BVHTree

    seat = bpy.context.scene.objects[SEAT]
    surface = BVHTree.FromObject(seat, bpy.context.evaluated_depsgraph_get())
    advances = []
    for x in np.linspace(-.265, .265, 55):
        hits = [surface.ray_cast((x, -.75, z), (0, 1, 0))[0] for z in (.24, .29)]
        if any(point is None for point in hits):
            raise ValueError(f'Missing front boxing at {x:.3f} m')
        lower, middle = hits
        advances.append((middle.y - lower.y, x))
    advance, x = max(advances)
    print(f'Largest forward flare below the front boxing: {1000*advance:.1f} mm at x={x:.3f} m')
    if advance > .005:
        raise ValueError('Lower cushion corner flares forward of its boxing')

    # Raking light exposed a diagonal hollow even when the cushion outline fit
    # the photograph. A transverse section should descend from its crown.
    rises = []
    for y in np.linspace(-.31, -.11, 21):
        for side in (-1, 1):
            section = [surface.ray_cast((side*x, y, .60), (0, 0, -1))[0]
                       for x in np.linspace(0, .20, 41)]
            if any(point is None for point in section):
                raise ValueError('Missing cushion surface inside the crowned panel')
            heights = np.array([point.z for point in section])
            rises.append(float(np.max(heights - np.minimum.accumulate(heights))))
    print(f'Largest outward rise after a hollow in the cushion crown: {max(rises)*1000:.2f} mm')
    if max(rises) > .0015:
        raise ValueError('A transverse hollow divides the cushion crown')


def check_separation():
    import bpy
    from mathutils.bvhtree import BVHTree

    scene = bpy.context.scene
    graph = bpy.context.evaluated_depsgraph_get()
    shell, cushion = (BVHTree.FromObject(scene.objects[name], graph) for name in
                      ('Continuous arms, back and seat deck', SEAT))
    intersections = len(shell.overlap(cushion))
    if intersections:
        raise ValueError(f'The separate cushion intersects the chair at {intersections} face pairs')
    gaps = []
    for x in np.linspace(-.16, .16, 17):
        for y in np.linspace(-.29, .02, 17):
            deck = shell.ray_cast((x, y, .263), (0, 0, -1))[0]
            underside = cushion.ray_cast((x, y, .13), (0, 0, 1))[0]
            if deck is None or underside is None:
                raise ValueError('Missing central weight-bearing surface')
            gaps.append((underside.z - deck.z) * 1000)
    median = float(np.median(gaps))
    if min(gaps) < 0 or median > 1:
        raise ValueError(f'Cushion is unsupported at the central bearing surface: {median:.2f} mm')
    print(f'Zero intersecting face pairs; {len(gaps)} central bearing samples, median {median:.2f} mm')
    # The central bearing can pass while the apron retreats behind the loose
    # cushion and exposes a deep shadow across the entire front boxing.
    returns = []
    for x in np.linspace(-.20, .20, 21):
        nose = cushion.ray_cast((x, -.75, .278), (0, 1, 0))[0]
        if nose is None:
            raise ValueError('Missing front boxing at the bearing station')
        y = nose.y + .028
        underside = cushion.ray_cast((x, y, .13), (0, 0, 1))[0]
        apron = shell.ray_cast((x, y, .25), (0, 0, -1))[0]
        if underside is None or apron is None:
            raise ValueError('Missing apron below the front boxing')
        returns.append((underside.z - apron.z) * 1000)
    print(f'Front bearing 28 mm behind the nose: {min(returns):.2f} to {max(returns):.2f} mm')
    if min(returns) < 0 or max(returns) > 8:
        raise ValueError('The front cushion return lacks close support from the apron')


def sample(destination):
    sample_study = run_path(str(HERE / 'check-armchair-white.py'))['sample_study']
    np.savez_compressed(destination, **sample_study())


def check_cameras(previous, current):
    with np.load(previous) as before, np.load(current) as after:
        names = [name for name in before.files if name.endswith('_rig')]
        if len(names) != 5 or any(not np.array_equal(before[name], after[name]) for name in names):
            raise ValueError('Five-view camera registration changed')
    print('All five camera origins and viewing rays match the previous study')


def reference_seat(overlay, view):
    from PIL import Image, ImageDraw

    if view == 'right':
        target = overlay['REVIEW']['TARGETS'][view][1]
    else:
        cubic = overlay['TRACES'][view]['boundary']['Loose cushion']
        points = np.fromstring(cubic, sep=' ').reshape(-1, 2)
        t = np.linspace(0, 1, 65)[:, None]
        outline = []
        for i in range(0, len(points)-1, 3):
            a, b, c, d = points[i:i+4]
            curve = (1-t)**3*a + 3*(1-t)**2*t*b + 3*(1-t)*t*t*c + t**3*d
            outline.extend(map(tuple, curve.round().astype(int)))
        region = Image.new('1', overlay['SIZE'])
        ImageDraw.Draw(region).polygon(outline, fill=1)
        target = np.asarray(region)
    return target


def seat_errors(source, destination=None, *, verify=False, finished=False):
    from PIL import Image, ImageDraw, ImageFont, ImageOps
    from scipy import ndimage

    overlay = run_path(str(HERE / 'review-armchair-edge-overlay.py'))
    if destination:
        plate = Image.new('RGB', (1235, 1090), '#f7f6f3')
        draw = ImageDraw.Draw(plate)
        label = ImageFont.load_default(size=20)
        draw.text((12, 8), 'Visible cushion outline', fill='#233540', font=ImageFont.load_default(size=28))
        draw.text((12, 48), 'Magenta: photograph. Cyan: model. White: coincident edges. Back: cushion hidden.', fill='#233540', font=label)
        review = overlay['REVIEW']
        spec = review['SPEC']
        with Image.open(review['PHOTO']['PATTERN'].parent / spec['source']) as original:
            photos = {view: review['PHOTO']['registered_photo'](original.crop(spec[view]['crop'])) for view in spec if view in overlay['TRACES']}
        slot = 0
    with np.load(source) as data:
        for view in overlay['TRACES']:
            visible = overlay['REVIEW']['traces'](data, view)[1]
            if view == 'back':
                if verify and visible.any():
                    raise ValueError('Cushion visible through the rear cover')
                print(f'Back: {visible.sum()} visible registered cushion pixels')
                continue
            target = reference_seat(overlay, view)
            edges = [mask ^ ndimage.binary_erosion(mask) for mask in (target, visible)]
            if not edges[1].any():
                if verify:
                    raise ValueError(f'{view}: missing visible cushion')
                print(f'{view}: cushion completely occluded, zero visible overlap')
                continue
            distances = np.r_[ndimage.distance_transform_edt(~edges[0])[edges[1]],
                              ndimage.distance_transform_edt(~edges[1])[edges[0]]]
            overlap = np.count_nonzero(target & visible) / np.count_nonzero(target | visible)
            if destination:
                panel = np.array(ImageOps.colorize(photos[view].convert('L'), '#0b1016', '#8b939b'))
                ref, model = (ndimage.binary_dilation(edge, iterations=1) for edge in edges)
                panel[ref] = (255, 74, 160)
                panel[model] = (50, 238, 247)
                panel[ref & model] = (255, 255, 255)
                x, y = 12 + (slot % 2) * 610, 88 + (slot // 2) * 500
                draw.text((x, y), f'{view.replace("-", " ").title()}  -  mean {distances.mean():.2f} px', fill='#233540', font=label)
                # Keep the entire visible cushion, including its foremost pixels.
                panel = Image.fromarray(panel)
                bounds = Image.fromarray(ref | model).getbbox()
                area = (max(0, bounds[0]-26), max(0, bounds[1]-26),
                        min(panel.width, bounds[2]+26), min(panel.height, bounds[3]+26))
                detail = ImageOps.contain(panel.crop(area), (596, 454))
                plate.paste(detail, (x+(596-detail.width)//2, y+30+(454-detail.height)//2))
                slot += 1
            if view == 'three-quarter':
                # The far front corner must sit inside the far arm at the photographed height.
                band = slice(255, 296)
                if not visible[band].any(axis=1).all():
                    raise ValueError('Missing visible cushion at the oblique nose stations')
                nose = np.abs(target[band].argmax(axis=1) - visible[band].argmax(axis=1)).mean()
                print(f'Three-quarter forward edge: {nose:.2f} px')
                if finished and nose > 4:
                    raise ValueError('Oblique cushion nose projects past its photographic outline')
            if view == 'top':
                rows, cols = np.ogrid[:target.shape[0], :target.shape[1]]
                regions = (
                    ('rear', rows < 185, 13.21),
                    ('front left', (rows > 435) & (cols < 180), 11.43),
                    ('front right', (rows > 435) & (cols > 420), 11.34),
                )
                for name, region, previous in regions:
                    samples = [ndimage.distance_transform_edt(~a)[b & region]
                               for a, b in (edges, edges[::-1])]
                    if any(part.size == 0 for part in samples):
                        raise ValueError(f'Missing overhead cushion edge at {name}')
                    error = np.concatenate(samples).mean()
                    print(f'Top {name}: {error:.2f} px')
                    if (finished and error > 3) or (verify and error >= previous):
                        raise ValueError(f'Overhead cushion {name} misses its photographic outline')
            if verify:
                baseline = {'front': 3.30, 'right': 10.57, 'top': 8.25, 'three-quarter': 8.88}
                if finished:
                    baseline = {'front': 3.30, 'right': 4.50, 'top': 2.00, 'three-quarter': 5.00}
                if distances.mean() >= baseline[view] or (view == 'right' and overlap < (.60 if finished else .50)):
                    raise ValueError(f'{view}: visible cushion misses its photographic outline')
            print(f'{view}: visible cushion IoU {overlap:.3f}, mean contour distance {distances.mean():.2f} px')
    if destination:
        plate.save(destination)


def check_width():
    import bpy

    obj = bpy.context.scene.objects['Continuous arms, back and seat deck']
    shell = obj.evaluated_get(bpy.context.evaluated_depsgraph_get())
    points = np.empty((len(shell.data.vertices), 3), dtype=np.float32)
    shell.data.vertices.foreach_get('co', points.ravel())
    width = np.ptp(points @ np.asarray(shell.matrix_world)[0, :3]) * 1000
    print(f'Evaluated upholstered shell width: {width:.3f} mm')
    if abs(width - 713) > .1:
        raise ValueError('Shell outside the 713 mm width tolerance')


def sheet(directory, destination, *, revised=False, clean=False):
    from PIL import Image, ImageDraw, ImageFont

    overlay = run_path(str(HERE / 'review-armchair-edge-overlay.py'))
    review = overlay['REVIEW']
    spec = review['SPEC']
    plate = Image.new('RGB', (1840, 2725), '#f7f6f3')
    draw = ImageDraw.Draw(plate)
    heading = ImageFont.load_default(size=25)
    label = ImageFont.load_default(size=19)
    for i, name in enumerate(('Original photograph', 'Chair shell only', 'Revised cushion fitted' if revised else 'Baseline seat fitted')):
        draw.text((10 + i*610, 8), name, fill='#263238', font=heading)
    if not clean:
        draw.text((10, 45), 'Green: full photographic silhouette. Blue: part edges. Magenta: seams. Cushion traces appear only with the cushion.',
                  fill='#34444a', font=label)
    with Image.open(review['PHOTO']['PATTERN'].parent / spec['source']) as raw:
        for row, view in enumerate(overlay['TRACES']):
            photo = review['PHOTO']['registered_photo'](raw.crop(spec[view]['crop']))
            if not clean:
                layer = overlay['trace_layer'](photo, view)
                shell_layer = overlay['trace_layer'](photo, view, shell_only=True)
            y = 79 + row*528
            draw.text((10, y), view.replace('-', ' ').title(), fill='#263238', font=label)
            plate.paste(photo, (10, y+24))
            with Image.open(directory/'assembled'/(view+'.png')) as assembled:
                bounds = overlay['whole_chair_bounds'](assembled)
                size = assembled.size
            for i, group in enumerate(('shell', 'assembled'), start=1):
                with Image.open(directory/group/(view+'.png')) as image:
                    if image.size != size:
                        raise ValueError(f'{view}: unequal render size')
                    # Both images use the assembled bounds even if removing the pad changes the silhouette.
                    crop = image.convert('RGBA').crop(bounds)
                crop = crop.resize((round(480*crop.width/crop.height), 480), Image.Resampling.LANCZOS)
                panel = Image.new('RGBA', photo.size, '#b8bbba')
                panel.alpha_composite(crop, ((600-crop.width)//2, 10))
                if not clean:
                    panel = Image.alpha_composite(panel, shell_layer if group == 'shell' else layer)
                plate.paste(panel, (10+i*610, y+24))
    plate.save(destination, quality=96, subsampling=0)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('mode', choices=('fingerprint', 'check', 'render', 'sample', 'assembly', 'check-separation', 'boxing', 'cameras', 'seat-errors', 'check-seat', 'check-finished-seat', 'width', 'sheet', 'revised-sheet', 'clean-sheet'))
    parser.add_argument('paths', type=Path, nargs='*')
    args = parser.parse_args(sys.argv[sys.argv.index('--')+1:] if '--' in sys.argv else None)
    if args.mode == 'fingerprint':
        args.paths[0].write_text(fingerprint()+'\n')
    elif args.mode == 'check':
        check(*args.paths)
    elif args.mode == 'render':
        render(*args.paths)
    elif args.mode == 'boxing':
        check_boxing()
    elif args.mode == 'assembly':
        inspect_assembly()
    elif args.mode == 'check-separation':
        check_separation()
    elif args.mode == 'sample':
        sample(*args.paths)
    elif args.mode == 'cameras':
        check_cameras(*args.paths)
    elif args.mode == 'width':
        check_width()
    elif args.mode in ('seat-errors', 'check-seat', 'check-finished-seat'):
        seat_errors(*args.paths, verify=args.mode != 'seat-errors', finished=args.mode == 'check-finished-seat')
    else:
        sheet(*args.paths, revised=args.mode != 'sheet', clean=args.mode == 'clean-sheet')
