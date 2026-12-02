"""Measure registered Blender silhouettes against the fixed five photographic outlines."""
import argparse
from pathlib import Path
from runpy import run_path

import numpy as np
from PIL import Image
from scipy import ndimage

REVIEW = run_path(str(Path(__file__).with_name('review-armchair-edge-overlay.py')))


def silhouettes(view, directory):
    review = REVIEW['REVIEW']
    spec = review['SPEC']
    with Image.open(review['PHOTO']['PATTERN'].parent / spec['source']) as source:
        photo = review['PHOTO']['registered_photo'](source.crop(spec[view]['crop']))
    chair = REVIEW['photographic_mask'](photo)
    with Image.open(directory / (view+'.png')) as render:
        alpha = render.getchannel('A')
        alpha = alpha.crop(REVIEW['whole_chair_bounds'](render))
        alpha = alpha.resize((round(480*alpha.width/alpha.height), 480), Image.Resampling.LANCZOS)
    canvas = Image.new('L', photo.size)
    canvas.paste(alpha, ((600-alpha.width)//2, 10))
    return chair, np.asarray(canvas) >= 128


def evaluate(directory):
    errors = {}
    for view in REVIEW['TRACES']:
        photo, model = silhouettes(view, directory)
        a, b = (mask ^ ndimage.binary_erosion(mask) for mask in (photo, model))
        distances = np.r_[ndimage.distance_transform_edt(~a)[b], ndimage.distance_transform_edt(~b)[a]]
        errors[view] = float(distances.mean())
        print(f'{view:14s} mean {distances.mean():5.2f} px, 95th percentile {np.percentile(distances,95):5.2f} px')
        if view == 'right':
            errors['rise'] = abs(int(np.flatnonzero(photo[:,370])[0])-int(np.flatnonzero(model[:,370])[0]))
        if view == 'top':
            errors['front width'] = max(abs(np.flatnonzero(photo[400])[[0,-1]] -
                                            np.flatnonzero(model[400])[[0,-1]]))
    print(f'Right rise at x=370: {errors["rise"]} px. Overhead outer arm edges at y=400: {errors["front width"]} px maximum.')
    return errors


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('renders', type=Path)
    parser.add_argument('--previous', type=Path, help='Require a lower mean error in every view than the preceding revision.')
    parser.add_argument('--cushion-samples', type=Path,
                        help='Also check the removable cushion against its four visible photographic outlines.')
    args = parser.parse_args()
    current = evaluate(args.renders)
    failures = [name for name in ('rise', 'front width') if current[name] > 3]
    if args.previous:
        previous = evaluate(args.previous)
        failures.extend(view for view in REVIEW['TRACES'] if current[view] >= previous[view])
    if args.cushion_samples:
        review_seat = run_path(str(Path(__file__).with_name('review-armchair-removable-seat.py')))
        try:
            review_seat['seat_errors'](args.cushion_samples, verify=True, finished=True)
        except ValueError as error:
            failures.append(str(error))
    if failures:
        raise SystemExit('Photographic alignment outside tolerance: '+', '.join(failures))
