"""Check the photographed front upholstery details at the five-view review scale.

Run --sample in Blender, then --photos with the image-review Python environment.
The whole-chair reviewer separately checks the other projections and sections.
"""
from pathlib import Path
from runpy import run_path
import sys

import numpy as np


def sample(output):
    import bpy
    from mathutils.bvhtree import BVHTree

    scene = bpy.context.scene
    graph = bpy.context.evaluated_depsgraph_get()
    chair = scene.objects['Continuous arms, back and seat deck']
    body = []
    for obj in scene.objects:
        if obj.type == 'MESH':
            evaluated = obj.evaluated_get(graph)
            points = np.empty((len(evaluated.data.vertices), 3), dtype=np.float32)
            evaluated.data.vertices.foreach_get('co', points.ravel())
            world = np.asarray(obj.matrix_world)
            body.append(points @ world[:3, :3].T + world[:3, 3])
            if obj == chair:
                shell = body[-1]
    body = np.vstack(body)

    def registered(view, points):
        camera = np.asarray(scene.objects[view + ' review'].matrix_world.inverted())

        def project(vertices):
            local = vertices @ camera[:3, :3].T + camera[:3, 3]
            return local[:, :2] / -local[:, 2:3] * [1, -1]

        frame = project(body)
        origin = [(frame[:, 0].min() + frame[:, 0].max()) / 2, frame[:, 1].min()]
        return (project(points) - origin) * (480 / np.ptp(frame[:, 1])) + [300, 10]

    def guides(name):
        obj = scene.objects[name]
        return [np.asarray([obj.matrix_world @ pt.co.to_3d() for pt in line.points])
                for line in obj.data.splines]

    surface = BVHTree.FromObject(chair, graph)
    eye = np.asarray(scene.objects['Front review'].matrix_world.translation)
    visible = []
    for line in guides('Inside shoulder joins'):
        for point in line:
            hit = surface.ray_cast(eye, point - eye)[0]
            if hit is not None and np.linalg.norm(np.asarray(hit) - point) < .003:
                visible.append(point)
    if not visible or registered('Front', np.asarray(visible))[:, 1].min() < 149:
        raise ValueError('The visible shoulder join must stay below the broad back panel')

    # Resolve short folds on the visible upper shoulder that whole-chair masks
    # cannot detect. Cast from the registered front camera on both flanks.
    camera = scene.objects['Front review'].matrix_world
    origin = np.asarray(camera.translation)
    axes = np.asarray(camera.to_3x3())
    calibration = registered('Front', np.array([origin - axes[:, 2],
                                                origin - axes[:, 2] + axes[:, 0]]))
    scale = calibration[1, 0] - calibration[0, 0]
    residuals = []
    for row in range(38, 97, 3):
        for side in (-1, 1):
            hits = []
            for distance in np.arange(238, 100, -.5):
                u, v = (np.array([300 + side * distance, row]) - calibration[0]) / scale
                hit = surface.ray_cast(origin, axes @ [u, -v, -1])[0]
                if hit is not None:
                    hits.append(np.asarray(hit))
                    if len(hits) == 50:
                        break
            if len(hits) != 50:
                raise ValueError('Missing upper backrest section')
            points = np.asarray(hits)
            # Measure the normal distance to the chord in 3D. Eye-axis depth
            # exaggerates curvature where the sightline grazes the rounded edge.
            chord = points[11:47] - points[5:41]
            offsets = points[8:44] - points[5:41]
            normal_distance = (np.linalg.norm(np.cross(chord, offsets), axis=1) /
                               np.linalg.norm(chord, axis=1))
            # An indentation recedes from the eye between the chord endpoints.
            # The convex roll at the silhouette has the opposite sign.
            middle = (points[5:41] + points[11:47]) / 2
            recession = (points[8:44] - middle) @ -axes[:, 2]
            residuals.extend(normal_distance * np.sign(recession))
    peak_mm = max(residuals) * 1000
    print(f'Upper shoulder maximum inward section-to-chord distance: {peak_mm:.2f} mm')
    if peak_mm > .30:
        raise ValueError('The upper backrest has a narrow fold inside its front silhouette')

    # A continuous rear cover is convex across its width, even below the top
    # stitch. Short concentric hollows on either side must not pass on outline.
    rear_dents = []
    for height in np.linspace(.18, .59, 18):
        for x in np.linspace(-.245, .245, 33):
            section = [surface.ray_cast((x + offset, 1, height), (0, -1, 0))[0]
                       for offset in (-.025, 0, .025)]
            if any(point is None for point in section):
                raise ValueError('Missing rear upholstery section')
            left, middle, right = section
            rear_dents.append((left.y + right.y) / 2 - middle.y)
    dent_mm = max(rear_dents) * 1000
    print(f'Rear panel maximum inward deviation on 50 mm chords: {dent_mm:.2f} mm')
    if dent_mm > .40:
        raise ValueError('The continuous rear cover contains hollows')

    # The side hollows also interrupt the rear cover in the vertical direction.
    flank_dents = []
    for height in np.linspace(.20, .53, 25):
        # A vertical chord exists only where all three rows cross upholstery.
        # At z=.558 m the +/-300 mm stations project outside both original
        # photographs. Probe the common width of the actual three sections.
        levels = (height - .028, height, height + .028)
        stations = np.linspace(-.32, .32, 65)
        rows = [[surface.ray_cast((x, 1, z), (0, -1, 0))[0] for x in stations]
                for z in levels]
        for row in rows:
            hits = [i for i, point in enumerate(row) if point is not None]
            if (not hits or hits != list(range(hits[0], hits[-1] + 1))
                    or stations[hits[0]] > -.27 or stations[hits[-1]] < .27):
                raise ValueError('Missing or interrupted rear upholstery section')
        for profile in zip(*rows):
            if all(point is not None for point in profile):
                bottom, middle, top = profile
                flank_dents.append((bottom.y + top.y) / 2 - middle.y)
    flank_mm = max(flank_dents) * 1000
    print(f'Rear cover maximum inward deviation on vertical 56 mm chords: {flank_mm:.2f} mm')
    if flank_mm > .55:
        raise ValueError('Rear cover dips below its vertical section chord')

    # Track the lean of the usable inside face independently from the
    # thickness of the back cover and the overhead camera projection.
    lower, upper = [surface.ray_cast((0, -1, z), (0, 1, 0))[0] for z in (.38, .62)]
    if lower is None or upper is None:
        raise ValueError('Missing centre backrest section')
    rake = np.degrees(np.arctan2(upper.y - lower.y, upper.z - lower.z))
    print(f'Inside backrest centre section from vertical: {rake:.2f} degrees')
    if rake > 25:
        raise ValueError('The centre backrest has returned to the over-reclined profile')

    # The photograph shows a short join across the near rolled top. Follow it
    # through the surface hit test; the opposite arm is a different projection.
    side_eye = np.asarray(scene.objects['Right review'].matrix_world.translation)
    near_side = np.sign(side_eye[0])
    lining = next(line for line in guides('Inside shoulder joins')
                  if np.sign(line[:, 0].mean()) == near_side)
    dart = next(line for line in guides('Outer panel darts')
                if np.sign(line[:, 0].mean()) == near_side)
    if np.linalg.norm(lining[0] - dart[0]) > .002:
        raise ValueError('The cross seam and side dart do not meet on the roll')
    visible_join = []
    for point, pixel in zip(lining, registered('Right', lining)):
        hit = surface.ray_cast(side_eye, point - side_eye)[0]
        if hit is not None and np.linalg.norm(np.asarray(hit) - point) < .002:
            visible_join.append(pixel)
    for sign in (-1, 1):
        crowns = []
        for y in (-.275, -.145):
            hits = [surface.ray_cast((sign * x, y, 1), (0, 0, -1))[0]
                    for x in np.linspace(.28, .355, 55)]
            heights = [point.z for point in hits if point is not None]
            if not heights:
                raise ValueError('Missing padded arm crown section')
            crowns.append(max(heights))
        print(f'Arm {sign:+d} crown drop towards the front: {(crowns[1] - crowns[0]) * 1000:.1f} mm')
        if crowns[1] - crowns[0] > .014:
            raise ValueError('The padded arm front falls away too early')

    roll, = guides('Outside roll and rear crown seam')
    stitch = registered('Right', roll[roll[:, 0] > 0])
    nose = registered('Right', shell[(shell[:, 0] > .285) & (shell[:, 1] < -.19)])
    gaps = []
    seam_edge = []
    for row in range(250, 381, 5):
        lip = nose[abs(nose[:, 1] - row) < 2.5, 0]
        thread = stitch[abs(stitch[:, 1] - row) < 2.5, 0]
        if not len(lip) or not len(thread):
            raise ValueError(f'Missing padded nose or stitch at row {row}')
        gaps.append(thread.min() - lip.min())
        seam_edge.append(thread.min())
    print(f'Projected nose band: {min(gaps):.1f} to {max(gaps):.1f} px')
    if min(gaps) < 11 or max(gaps) > 23 or np.ptp(gaps) > 7:
        raise ValueError('The stitch diverges from the upright padded nose')
    # A sharp turn can have a uniform gap if the lip also has the same kink.
    # Compare two adjacent 20-pixel chords along the nearly vertical return.
    angles = np.degrees(np.arctan2(np.diff(seam_edge[::4]), 20))
    turn = np.max(np.abs(np.diff(angles)))
    print(f'Largest change in stitch heading along the upright return: {turn:.1f} degrees')
    if turn > 13:
        raise ValueError('The upright arm stitching has an abrupt bend')
    review = run_path(str(Path(__file__).with_name('check-armchair-white.py')))
    np.savez_compressed(output, right_upper_join=np.asarray(visible_join), **review['sample_study']())


def check_cross_seam(visible):
    from scipy.spatial import cKDTree

    overlay = run_path(str(Path(__file__).with_name('review-armchair-edge-overlay.py')))
    marks = overlay['TRACES']['right']['seam']['Upper roll join']
    start, first, second, end = np.fromstring(marks, sep=' ').reshape(4, 2)
    t = np.linspace(0, 1, 81)[:, None]
    reference = ((1-t)**3 * start + 3*t*(1-t)**2 * first +
                 3*t**2*(1-t) * second + t**3 * end)
    if len(visible) < 2:
        raise ValueError('Missing photographed stitch across the near arm roll')
    excess = cKDTree(reference).query(visible)[0].max()
    missing = cKDTree(visible).query(reference)[0].max()
    print(f'Right upper roll join maximum excess and missing span: {excess:.2f}, {missing:.2f} px')
    if max(excess, missing) > 6:
        raise ValueError('The visible cross seam misses the photographic roll join')


def photos(source):
    review = run_path(str(Path(__file__).with_name('review-armchair-roll.py')))
    with np.load(source, allow_pickle=False) as samples:
        check_cross_seam(samples['right_upper_join'])
        seat = review['traces'](samples, 'front')[1]
    reference = review['TARGETS']['front'][1]
    for side, step in [('Left', 1), ('Right', -1)]:
        def edges(mask):
            half = mask[:, ::step]
            cheek = half[266:324]
            crown = half[:, 124:292]
            if not cheek.any(axis=1).all() or not crown.any(axis=0).all():
                raise ValueError(f'{side} cushion contour is missing')
            return cheek.argmax(axis=1), crown.argmax(axis=0), crown[::-1].argmax(axis=0)

        errors = [np.abs(a - b).mean() for a, b in zip(edges(seat), edges(reference))]
        print(f'{side} cheek, crown and lower edge mean errors in pixels: {np.round(errors, 2)}')
        if max(errors) > 3.5:
            raise ValueError(f'{side} cushion cheek, crown or lower edge misses the photograph')


if __name__ == '__main__':
    args = sys.argv[sys.argv.index('--') + 1:] if '--' in sys.argv else sys.argv[1:]
    operation, path = args
    {'--sample': sample, '--photos': photos}[operation](Path(path))
