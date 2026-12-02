"""Measure visible arm crowns on fixed-camera ray samples against registered photos."""
import json
from pathlib import Path
from runpy import run_path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import distance_transform_edt

PHOTO = run_path(str(Path(__file__).with_name('review-armchair-panels.py')))
SPEC = json.loads(PHOTO['PATTERN'].read_text())
TARGETS = PHOTO['targets']()
# The lower line of the roll on the near side panel, traced on the source.
# This is a construction cue. Its image does not supply a measured surface normal.
PANEL_LINE = {
    'right': [(112,238),(138,222),(185,218),(224,215),(256,209),(300,199),
              (335,184),(355,169),(380,144),(405,118),(435,88),(466,63),(494,47)],
    'three-quarter': [(269,336),(275,289),(285,251),(308,229),(350,216),
                      (384,210),(414,201),(443,184),(466,160),(490,124),(519,85)],
}


def registered(mask, bbox):
    x0,y0,x1,y1 = bbox
    width = round(480 * (x1-x0) / (y1-y0))
    panel = Image.new('1', (600,500))
    panel.paste(Image.fromarray(mask).crop(bbox).resize((width,480), Image.Resampling.NEAREST),
                ((600-width)//2,10))
    return np.asarray(panel)


def camera_points(rig, depth, row, col):
    origin = rig[0]
    corners = rig[1:]
    # A shifted perspective camera has four unequal corner-ray lengths at
    # unit optical depth. Recover the rectangle before interpolating pixels.
    # Opposite corners of that rectangle have the same vector sum.
    _, _, vectors = np.linalg.svd(corners.T * np.array([1, -1, 1, -1]))
    lengths = vectors[-1]
    if lengths[0] < 0:
        lengths = -lengths
    if np.any(lengths <= 0):
        raise ValueError('Camera corner rays do not form a perspective rectangle')
    tr, br, bl, tl = corners * lengths[:, None]
    axis = np.cross(tr - tl, br - tr)
    axis /= np.linalg.norm(axis)
    if axis @ tl < 0:
        axis = -axis
    rays = (tl + (tr-tl)*(col[..., None]+.5)/depth.shape[1]
            + (bl-tl)*(row[..., None]+.5)/depth.shape[0])
    return origin + rays * (depth[row, col]*.001 / (rays @ axis))[..., None]


def traces(data, name):
    parts, depth, rig = (data[name+'_'+field] for field in ('parts','depth','rig'))
    row, col = np.indices(parts.shape)
    xyz = camera_points(rig, depth, row, col)
    # Adjacent hits on different surfaces must not produce a false roll normal.
    dv,du = np.gradient(xyz,axis=(0,1))
    normal = np.cross(dv,du)
    normal /= np.maximum(1e-12,np.linalg.norm(normal,axis=2))[...,None]
    valid = (np.linalg.norm(du,axis=2)<.015) & (np.linalg.norm(dv,axis=2)<.015)
    bbox = Image.fromarray(parts!=0).getbbox()
    shell = (parts==1) & (xyz[...,0]>.105) & (xyz[...,2]>.30)
    layers = [parts!=0, parts==2, shell,
              shell & valid & (abs(normal[...,0])>.93),
              (parts==1) & (xyz[...,0]<-.105) & (xyz[...,2]>.30)]
    return [registered(layer,bbox) for layer in layers]


def upper_edge(mask):
    edge = np.zeros_like(mask)
    cols = np.where(mask.any(axis=0))[0]
    edge[np.argmax(mask[:,cols],axis=0),cols] = True
    return edge


def trace_error(points, edge):
    line = Image.new('1',(600,500))
    ImageDraw.Draw(line).line(points,fill=1)
    return float(np.mean(distance_transform_edt(~edge)[np.asarray(line)]))


def measure(data):
    scores = {}
    for view,(outline,seat) in TARGETS.items():
        body,cushion,near,outer,far = traces(data,view)
        scores[view] = result = {'outline':PHOTO['agreement'](body,outline)}
        if seat.any():
            result['seat'] = PHOTO['agreement'](cushion,seat)
        if view in PANEL_LINE:
            result['near'] = trace_error([tuple(p) for p in SPEC[view]['nearCrown']], upper_edge(near))
            result['panel'] = trace_error(PANEL_LINE[view],upper_edge(outer))
            start,end = (103,410) if view=='right' else (48,320)
            xs = np.arange(start,end)
            reference = upper_edge(outline)
            target = list(zip(xs.tolist(),np.argmax(reference[:,xs],axis=0).tolist()))
            result['far'] = trace_error(target,upper_edge(far))
            result['far_span'] = float(far[:,xs].any(axis=0).mean())
    return scores


def verify(scores, previous):
    for view in scores:
        if scores[view]['outline'] < previous[view]['outline']-.012:
            raise ValueError(f'{view}: overall shape regressed')
        if 'seat' in scores[view] and scores[view]['seat'] < previous[view]['seat']-.03:
            raise ValueError(f'{view}: visible cushion regressed')
    if scores['right']['seat'] <= previous['right']['seat'] or scores['three-quarter']['seat'] <= previous['three-quarter']['seat']:
        raise ValueError('Exposed cushion must move closer to the reference in both arm views')
    for view in PANEL_LINE:
        if scores[view]['far_span'] < previous[view]['far_span']:
            raise ValueError(f'{view}: far arm occlusion increased')
        for name in ('near','far'):
            if scores[view][name] > .85 * previous[view][name]:
                raise ValueError(f'{view}: {name} arm needs at least 15% lower photo error')


def check_pair(original, current):
    for view in TARGETS:
        if not np.allclose(original[view+'_rig'],current[view+'_rig'],atol=1e-6,rtol=0):
            raise ValueError(f'{view}: camera mismatch')
    verify(measure(current),measure(original))


def registered_render(path):
    rgba = Image.open(path).convert('RGBA')
    crop = rgba.crop(rgba.getchannel('A').point(lambda value: 255 if value >= 128 else 0).getbbox())
    crop = crop.resize((round(480*crop.width/crop.height),480),Image.Resampling.LANCZOS)
    result = Image.new('RGB',(600,500),'#dedfdd')
    result.paste(crop,((600-crop.width)//2,10),crop)
    return result


def comparison_images(old_data, new_data):
    model_dir = PHOTO['PATTERN'].parent
    captures = PHOTO['ROOT']/'.yarn/armchair-reconstruction'
    src = Image.open(model_dir/SPEC['source'])
    font = ImageFont.load_default(size=24)
    sheet = Image.new('RGB',(1832,2780),'#f6f4f0')
    zoom = Image.new('RGB',(1832,1050),'#f6f4f0')
    for canvas in (sheet,zoom):
        draw = ImageDraw.Draw(canvas)
        for i,title in enumerate(('Reference photograph','Previous white model','Rebuilt arm roll')):
            draw.text((12+i*607,12),title,font=font,fill='#252929')
    zoom_draw = ImageDraw.Draw(zoom)
    for i,name in enumerate(TARGETS):
        panels = [PHOTO['registered_photo'](src.crop(SPEC[name]['crop'])),
                  registered_render(captures/'white-model'/(name+'.png')),
                  registered_render(captures/'arm-roll'/(name+'.png'))]
        y = 53+544*i
        ImageDraw.Draw(sheet).text((12,y),name.replace('-',' ').title(),font=font,fill='#252929')
        for j,im in enumerate(panels):
            sheet.paste(im,(9+607*j,y+33))
        if name not in PANEL_LINE:
            continue
        y = 58 if name=='right' else 548
        box = (57,54,475,345) if name=='right' else (145,74,533,344)
        zoom_draw.text((12,y),name.replace('-',' ').title()+' - arm detail',font=font,fill='#252929')
        for j,im in enumerate(panels):
            im=im.copy()
            if j==0:
                ink=ImageDraw.Draw(im)
                ink.line([tuple(pt) for pt in SPEC[name]['nearCrown']],fill='#009894',width=2)
                ink.line(PANEL_LINE[name],fill='#ac377c',width=2)
            else:
                _,_,near,outer,far=traces((old_data,new_data)[j-1],name)
                pixels=np.array(im)
                for area,color in [(near,(0,152,148)),(outer,(172,55,124)),(far,(22,79,178))]:
                    yy,xx=np.where(upper_edge(area))
                    pixels[yy,xx]=color
                    pixels[np.minimum(yy+1,499),xx]=color
                im=Image.fromarray(pixels)
            zoom.paste(im.crop(box).resize((600,418), Image.Resampling.LANCZOS),(9+607*j,y+36))
    zoom_draw.text((12,1008),'Teal: near crown     Blue: visible far arm on mesh     Magenta: panel line on photo / outward-facing surface on mesh',font=ImageFont.load_default(size=20),fill='#252929')
    for canvas,name in ((sheet,'armchair-roll-five-views'),(zoom,'armchair-roll-microscope')):
        canvas.save(model_dir/'review'/(name+'.jpg'),quality=95,subsampling=0)


if __name__=='__main__':
    import argparse
    parser=argparse.ArgumentParser(description=__doc__)
    parser.add_argument('samples',type=Path)
    parser.add_argument('--previous',type=Path)
    parser.add_argument('--images',action='store_true',help='Draw synchronized photo and Blender comparisons')
    args=parser.parse_args()
    with np.load(args.samples) as current:
        scores=measure(current)
    print(json.dumps(scores,indent=2))
    if args.previous:
        with np.load(args.previous) as original:
            with np.load(args.samples) as current:
                check_pair(original,current)
                if args.images:
                    comparison_images(original,current)
