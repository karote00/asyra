"""Check whether two fixed photographic marks can project from one physical stitch.

In Blender, export the two saved camera matrices with --cameras OUTPUT.json.
With Python, pass the JSON, the five-render directory, and an output PNG.
Use --source-detail OUTPUT.png to check the fixed drawing against the photo alone.
"""
import json
import sys
from pathlib import Path

import numpy as np


def export_cameras(output):
    import bpy

    scene = bpy.context.scene
    renders = scene.render
    graph = bpy.context.evaluated_depsgraph_get()
    cameras = {}
    for view in ('right', 'three-quarter'):
        camera = scene.objects[view.title() + ' review']
        projection = camera.calc_matrix_camera(
            graph, x=renders.resolution_x, y=renders.resolution_y,
            scale_x=renders.pixel_aspect_x, scale_y=renders.pixel_aspect_y)
        cameras[view] = np.array(projection @ camera.matrix_world.inverted()).tolist()
    guide = scene.objects['Outer panel darts']
    points = guide.data.splines[0].points
    ends = [list(guide.matrix_world @ points[index].co.to_3d()) for index in (0, -1)]
    output.write_text(json.dumps({'cameras': cameras, 'ends': ends}))


def registered_projection(clip, image, bounds):
    width, height = image.size
    x0, y0, x1, y1 = bounds
    new_width = round(480 * (x1 - x0) / (y1 - y0))
    sx, sy = new_width / (x1 - x0), 480 / (y1 - y0)
    return np.array([sx * width / 2 * clip[0] + (sx * (width / 2 - x0) + (600 - new_width) // 2 - .5) * clip[3],
                     -sy * height / 2 * clip[1] + (sy * (height / 2 - y0) + 9.5) * clip[3],
                     clip[3]])


def corresponding_line(first, second, pixel):
    # All points on the first camera ray share a line in the second camera.
    centre = np.linalg.svd(first)[2][-1]
    ray_point = np.linalg.pinv(first) @ np.r_[pixel, 1.]
    line = np.cross(second @ centre, second @ ray_point)
    return line / np.linalg.norm(line[:2])


def compare(calibration, renders, output):
    from PIL import Image, ImageDraw, ImageFont
    from runpy import run_path

    review = run_path(str(Path(__file__).with_name('review-armchair-edge-overlay.py')))
    source = review['REVIEW']
    projection, traces, photos = [], [], []
    for view in ('right', 'three-quarter'):
        clip = calibration['cameras'][view]
        with Image.open(renders / (view + '.png')) as image:
            projection.append(registered_projection(np.array(clip), image, review['whole_chair_bounds'](image)))
        traces.append(np.fromstring(review['TRACES'][view]['seam']['Panel dart'], sep=' ').reshape(-1, 2))
        with Image.open(source['PHOTO']['PATTERN'].parent / source['SPEC']['source']) as image:
            photos.append(source['PHOTO']['registered_photo'](image.crop(source['SPEC'][view]['crop'])))
    # Validate image conventions and the direction of the construction with a 3D witness.
    witness = np.array([.29, .04, .46, 1.])
    pair = [p @ witness for p in projection]
    test = corresponding_line(*projection, pair[0][:2] / pair[0][2])
    if abs(test @ (pair[1] / pair[1][2])) > 1e-6:
        raise ValueError('The two projections disagree for a known world point')
    sheet = Image.new('RGB', (1200, 796), '#faf9f6')
    caption = ImageDraw.Draw(sheet)
    font = ImageFont.load_default(size=20)
    for row, (index, label) in enumerate([(0, 'Arm roll junction'), (-1, 'Lower dart end')]):
        marks = [trace[index] for trace in traces]
        line = corresponding_line(*projection, marks[0])
        signed = line @ np.r_[marks[1], 1.]
        nearest = marks[1] - signed * line[:2]
        world = np.r_[calibration['ends'][row], 1.]
        projected = [matrix @ world for matrix in projection]
        sewn = [point[:2] / point[2] for point in projected]
        residuals = [float(np.linalg.norm(model - mark)) for model, mark in zip(sewn, marks)]
        top = 14 + row * 374
        for i, (photo, mark) in enumerate(zip(photos, marks)):
            left = max(0, min(int(mark[0]) - 138, photo.width - 276))
            box = (left, int(mark[1]) - 64, left + 276, int(mark[1]) + 64)
            panel = photo.crop(box).resize((552, 256), Image.Resampling.LANCZOS)
            pen = ImageDraw.Draw(panel)

            def local(point):
                return tuple((np.asarray(point) - box[:2]) * 2)

            if i == 1:
                direction = np.array([-line[1], line[0]])
                pen.line([local(nearest - direction * 400), local(nearest + direction * 400)],
                         fill='#067389', width=3)
                pen.line([local(mark), local(nearest)], fill='#772d78', width=3)
            jx, jy = local(sewn[i])
            pen.line((jx-7, jy, jx+7, jy), fill='#16283a', width=3)
            pen.line((jx, jy-7, jx, jy+7), fill='#16283a', width=3)
            cx, cy = local(mark)
            pen.ellipse((cx-7, cy-7, cx+7, cy+7), outline='#78216b', width=3)
            x = 18 + i * 600
            sheet.paste(panel, (x, top + 36))
            caption.text((x, top), f"{['Right', 'Three-quarter'][i]} - {label}",
                         fill='#222222', font=font)
        caption.text((18, top + 304),
                     f'Model to traced mark: {residuals[0]:.1f} px (right), {residuals[1]:.1f} px (three-quarter).',
                     fill='#222222', font=font)
        caption.text((18, top + 333),
                     f'Distance from the oblique mark to the right-camera ray: {abs(signed):.1f} px.',
                     fill='#222222', font=font)
        print(f'{label}: right {residuals[0]:.2f} px, three-quarter {residuals[1]:.2f} px, ray {abs(signed):.2f} px')
    caption.text((18, 761), 'Purple circle = photographic trace. Cross = saved stitch. Teal line = projected right-camera ray.',
                 fill='#222222', font=font)
    sheet.save(output)


def source_detail(output):
    from PIL import Image, ImageDraw, ImageFont
    from scipy import ndimage
    from runpy import run_path

    overlay = run_path(str(Path(__file__).with_name('review-armchair-edge-overlay.py')))
    review = overlay['REVIEW']
    spec = review['SPEC']
    sheet = Image.new('RGB', (1010, 356), '#faf9f6')
    caption = ImageDraw.Draw(sheet)
    font = ImageFont.load_default(size=18)
    with Image.open(review['PHOTO']['PATTERN'].parent / spec['source']) as raw:
        for column, (view, group, name) in enumerate([
                ('top', 'seam', 'Rear crown'),
                ('three-quarter', 'boundary', 'Shell above feet')]):
            photo = review['PHOTO']['registered_photo'](raw.crop(spec[view]['crop']))
            mask = overlay['photographic_mask'](photo)
            distances = ndimage.distance_transform_edt(~mask)
            knots = np.fromstring(overlay['TRACES'][view][group][name], sep=' ').reshape(-1, 2)
            t = np.linspace(0, 1, 1001)[:, None]
            segments = [((1-t)**3 * a + 3*(1-t)**2*t * b + 3*(1-t)*t*t * c + t**3 * e)
                        for a, b, c, e in (knots[i:i+4] for i in range(0, len(knots)-1, 3))]
            points = np.concatenate(segments)
            delta = ndimage.map_coordinates(distances, points[:, ::-1].T, order=1)
            index = np.argmax(delta)
            x, y = np.rint(points[index]).astype(int)
            box = (x-40, y-20, x+40, y+20)
            marked = Image.alpha_composite(photo.convert('RGBA'), overlay['trace_layer'](photo, view))
            detail = marked.crop(box).resize((480, 240), Image.Resampling.NEAREST)
            left = 15 + 505 * column
            sheet.paste(detail, (left, 42))
            caption.text((left, 12), f'{view.title()} - {name}', font=font, fill='#222222')
            caption.text((left, 293), f'Trace to nearest chair pixel: {delta[index]:.2f} px',
                         font=font, fill='#222222')
            print(f'{view} {name}: {delta[index]:.2f} px at {points[index].round(2).tolist()}')
    caption.text((15, 327), 'Green outline and coloured traces are from the reference photograph. Enlarged 6x.',
                 font=font, fill='#222222')
    sheet.save(output)


if __name__ == '__main__':
    if '--cameras' in sys.argv:
        export_cameras(Path(sys.argv[sys.argv.index('--cameras') + 1]))
    elif '--source-detail' in sys.argv:
        source_detail(Path(sys.argv[sys.argv.index('--source-detail') + 1]))
    else:
        calibration, directory, png = map(Path, sys.argv[1:])
        compare(json.loads(calibration.read_text()), directory, png)
