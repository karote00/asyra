"""Compare visible upholstery in the approved photographs and actual app captures."""
import argparse
from pathlib import Path
import numpy as np
from PIL import Image

ROOT = Path(__file__).resolve().parents[3]
SOURCE = ROOT / 'assets/asyra-office/models/furniture/source/side-source-reset/five-views-v3-wider.png'
LIVE = ROOT / 'apps/asyra-office/test-results/lounge-materials-lounge-armchair-material-microscope'
VIEWS = {'front': (0,0,475,460), 'right': (480,0,922,460), 'back': (923,0,1374,460),
         'top': (0,515,610,1075), 'three-quarter': (620,510,1374,1055)}


def lab(rgb):
    s = rgb / 255
    linear = np.where(s <= .04045, s/12.92, ((s+.055)/1.055)**2.4)
    xyz = linear @ np.array([[.4124564,.3575761,.1804375],
                             [.2126729,.7151522,.0721750],
                             [.0193339,.1191920,.9503041]]).T / [.95047,1,1.08883]
    f = np.where(xyz > (6/29)**3,np.cbrt(xyz),xyz/(3*(6/29)**2)+4/29)
    return np.stack((116*f[...,1]-16,500*(f[...,0]-f[...,1]),200*(f[...,1]-f[...,2])),axis=-1)


def sample(image, front):
    pixels = np.asarray(image.convert('RGB'),dtype=float)
    r,g,b = pixels.transpose(2,0,1)
    cloth = (r>95)&(r-g>42)&(g-b>17)
    yy,xx = np.where(cloth)
    if not len(xx):
        raise ValueError('No orange cloth pixels found')
    median = np.median(pixels[cloth],axis=0)
    if not front:
        return median, []
    # Front leg highlights can also be orange. End the measurement at the
    # bottom of the wide upholstered body in both camera projections.
    body_rows = np.flatnonzero(cloth.sum(axis=1) > .4*cloth.sum(axis=1).max())
    width,height = np.ptp(xx)+1, body_rows[-1]-yy.min()+1
    rolls = []
    for low,high in [(0.035,.075),(.925,.965)]:
        crest, panel = [], []
        for x in range(int(xx.min()+low*width),int(xx.min()+high*width)+1):
            column = np.flatnonzero(cloth[:,x])
            if len(column):
                start = column[0]
                for out, a, b in [(crest,.012,.055),(panel,.25,.34)]:
                    rows = column[(column >= start+a*height)&(column <= start+b*height)]
                    out.extend(pixels[rows,x])
        if not crest or not panel:
            raise ValueError('Front arm roll or panel is outside the capture')
        rolls.append(float(lab(np.median(crest,axis=0))[0]-lab(np.median(panel,axis=0))[0]))
    return median, rolls


def main():
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('--check',action='store_true')
    args = parser.parse_args()
    with Image.open(SOURCE) as reference:
        errors, roll_errors = [], []
        for name,box in VIEWS.items():
            target,roll = sample(reference.crop(box),name=='front')
            with Image.open(LIVE/f'lounge-armchair-{name}.png') as capture:
                actual,live_roll = sample(capture,name=='front')
            delta = np.linalg.norm(lab(target)-lab(actual))
            errors.append(delta)
            print(f'{name:14} reference {target.astype(int)}   app {actual.astype(int)}   delta E76 {delta:.2f}')
            if roll:
                roll_errors = np.abs(np.array(roll)-live_roll)
                print('Front roll minus side panel, L*: reference',np.round(roll,1),'app',np.round(live_roll,1))
    print(f'Mean of five view medians: {np.mean(errors):.2f}')
    if args.check and (np.mean(errors)>6 or max(errors)>11 or max(roll_errors)>2):
        raise SystemExit('Chair colour or arm-roll response outside the five-view comparison tolerance')


if __name__ == '__main__':
    main()
