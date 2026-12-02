"""Compose reference/current/baseline review evidence without changing source images.

Uses the existing local Pillow and NumPy analysis environment. Run after the
background Blender section-review script. Images are evidence, not model assets.
"""
from pathlib import Path
import json
import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy.ndimage import binary_fill_holes, label

ROOT = Path(__file__).resolve().parents[3]
OUT = ROOT / 'assets/asyra-office/models/lounge-furnishings/review'
SOURCE = ROOT / 'assets/asyra-office/models/furniture/source/side-source-reset/five-views-v3-wider.png'
reference = Image.open(SOURCE).convert('RGB')
font = ImageFont.load_default(size=20)
small = ImageFont.load_default(size=14)
views = {
    'front': (0, 0, 475, 460),
    'right': (480, 0, 922, 460),
    'back': (923, 0, 1374, 460),
    'top': (0, 515, 610, 1075),
    'three-quarter': (620, 510, 1374, 1055),
}
sheet = Image.new('RGB', (1440, 1880), '#eeeeeb')
draw = ImageDraw.Draw(sheet)
for x, title in [(15, 'Approved source'), (495, 'Rejected tall arms'), (975, 'Current Blender geometry')]:
    draw.text((x, 12), title, fill='#252525', font=font)
draw.text((15, 42), 'Source controls form. Front/side/oblique model cameras approximate the source elevation; no calibrated-camera claim.', fill='#333333', font=small)


def place(image, x, y, source=False):
    rgb=np.asarray(image).astype(float)
    if source:
        mask=(rgb[:,:,0]-rgb[:,:,2]>25)&(rgb[:,:,0]>rgb[:,:,1]*1.08)
    else:
        background=rgb[0,0]
        mask=np.max(np.abs(rgb-background),axis=2)>12
    yy,xx=np.where(mask)
    image = image.crop((xx.min(),yy.min(),xx.max()+1,yy.max()+1))
    image.thumbnail((455, 315), Image.Resampling.LANCZOS)
    sheet.paste(image, (x + (455-image.width)//2, y + (315-image.height)//2))


metrics = {}
for index, (view, box) in enumerate(views.items()):
    y = 80 + index * 355
    draw.text((15, y), view, fill='#222222', font=font)
    source = reference.crop(box)
    angle = view + '-reference' if view in ['front', 'right', 'three-quarter'] else view
    old = Image.open(OUT / f'armchair-before-low-arm-{angle}.png').convert('RGB')
    current = Image.open(OUT / f'armchair-{angle}-clay.png').convert('RGB')
    # Render cameras are fixed. Fit each silhouette crop while preserving aspect.
    place(source, 10, y+28, source=True)
    place(old, 490, y+28)
    place(current, 970, y+28)
    model = Image.open(OUT / f'armchair-{view}-color.png').convert('RGB')

    def body_mask(image, source=False):
        rgb = np.asarray(image).astype(float)
        r, g, b = rgb[:,:,0], rgb[:,:,1], rgb[:,:,2]
        mask = (r > 1.15*g) & (g > 1.15*b) & (r > 70)
        # Foot material shares the orange hue; exclude it by the ground/body
        # calibration for orthographic views rather than silently counting it.
        if view in ['front','right','back']:
            mask[374 if source else 542:,:]=False
        components,count=label(mask)
        sizes=np.bincount(components.ravel()); sizes[0]=0
        mask=binary_fill_holes(components==sizes.argmax())
        yy, xx = np.where(mask)
        if not len(xx):
            raise RuntimeError('Missing orange upholstery mask')
        mask = Image.fromarray((mask*255).astype('uint8')).crop((xx.min(), yy.min(), xx.max()+1, yy.max()+1))
        return np.asarray(mask.resize((320,320), Image.Resampling.NEAREST)) > 0

    if view == 'three-quarter':
        metrics[view] = {'measurement': None, 'reason': 'The oblique camera is estimated from the feet. Compare the unwarped silhouette and projected aspect instead of normalizing the outline.'}
        continue

    a, b = body_mask(source, source=True), body_mask(model)
    metrics[view] = {'normalizedBodySilhouetteIoU': round(float(np.logical_and(a,b).sum()/np.logical_or(a,b).sum()), 4)}

sheet.save(OUT / 'armchair-multiview-comparison.png')
exported = json.loads((ROOT / 'apps/asyra-office/src/assets/generated/lounge-upholstery.json').read_text())
(OUT / 'armchair-multiview-comparison.json').write_text(json.dumps({
    'source': str(SOURCE.relative_to(ROOT)),
    'sourceSha256': exported['sourceSha256'],
    'triangles': sum(len(part['mesh']['indices'])//3 for part in exported['assets']['lounge-armchair']),
    'method': 'Metrics use true orthographic model renders, separately from the elevated comparison images. Orange body masks normalized to their own bounding boxes; dimensions and interior form are checked separately. Projection differences remain. IoU alone is not acceptance.',
    'views': metrics,
}, indent=2)+'\n')
print(json.dumps(metrics))

# Preserve a compact six-direction record of the actual app, when requested.
# This is composed from the maintained E2E screenshots, never a substitute renderer.
import sys
if '--app-contact-sheet' in sys.argv:
    results = ROOT / 'apps/asyra-office/test-results/lounge-materials-lounge-armchair-material-microscope'
    contact = Image.new('RGB', (1440, 920), '#eeeeeb')
    labels = ImageDraw.Draw(contact)
    for index, view in enumerate(['front', 'right', 'back', 'top', 'bottom', 'three-quarter']):
        capture = Image.open(results / f'lounge-armchair-{view}.png').convert('RGB')
        capture.thumbnail((470, 410), Image.Resampling.LANCZOS)
        x, y = (index % 3)*480, (index // 3)*460
        labels.text((x+15, y+10), f'App - {view}', fill='#222222', font=font)
        contact.paste(capture, (x+(480-capture.width)//2, y+42+(410-capture.height)//2))
    contact.save(OUT / 'armchair-app-six-views.png')

    # Source and asset-review cameras have different elevations. Preserve the
    # individual image proportions and normalize displayed height only.
    evidence = Image.new('RGB', (1260, 1635), '#f0efec')
    labels = ImageDraw.Draw(evidence)
    for col,title in enumerate(['Approved reference', 'Blender - reference elevation', 'Office app - preset camera']):
        labels.text((18+col*420,14),title,font=font,fill='#242421')
    for row,(view,box) in enumerate(views.items()):
        y = 52+row*315
        angle = view+'-reference' if view in ('front','right','three-quarter') else view
        labels.text((18,y),view.replace('-',' ').title(),font=small,fill='#343430')
        for col,picture in enumerate([
            reference.crop(box), Image.open(OUT/f'armchair-{angle}-color.png'),
            Image.open(results/f'lounge-armchair-{view}.png')
        ]):
            picture=picture.convert('RGB')
            pixels=np.asarray(picture).astype(float)
            if col==1:
                mask=np.max(np.abs(pixels-pixels[0,0]),axis=2)>12
            else:
                red,green,blue=pixels.transpose((2,0,1))
                mask=(red-green>12)&(red-blue>23)
            yy,xx=np.where(mask)
            crop=picture.crop((xx.min(),yy.min(),xx.max()+1,yy.max()+1))
            crop.thumbnail((390,277),Image.Resampling.LANCZOS)
            evidence.paste(crop,(col*420+(420-crop.width)//2,y+25+(277-crop.height)//2))
    evidence.save(OUT/'armchair-delivery-five-views.png')

    if '--photo-landmarks' in sys.argv:
        from scipy.ndimage import binary_erosion

        result = Image.new('RGB',(1440,1960),'#f0efec')
        captions = ImageDraw.Draw(result)
        for column,title in enumerate(('Approved photograph','Office - current export','Office - photo outline in cyan')):
            captions.text((column*480+18,12),title,font=font,fill='#242421')
        for row,(view,box) in enumerate(views.items()):
            top = 45+row*380
            captions.text((18,top),view.replace('-',' ').title(),font=small,fill='#343430')
            masks = []
            images = []
            for frame in (reference.crop(box),Image.open(results/f'lounge-armchair-{view}.png')):
                frame = frame.convert('RGB')
                r,g,b = np.asarray(frame,dtype=float).transpose(2,0,1)
                mask = (r-g>12)&(r-b>23)
                y,x = np.where(mask)
                mask = binary_fill_holes(mask[y.min():y.max()+1,x.min():x.max()+1])
                crop = frame.crop((x.min(),y.min(),x.max()+1,y.max()+1))
                # A uniform scale and the same floor line preserve width error.
                size = (round(335*crop.width/crop.height),335)
                images.append(crop.resize(size,Image.Resampling.LANCZOS))
                masks.append(np.asarray(Image.fromarray(mask).resize(size,Image.Resampling.NEAREST)))
            for col,frame in enumerate((images[0],images[1],images[1])):
                result.paste(frame,(col*480+(480-frame.width)//2,top+25))
            outline = masks[0] & ~binary_erosion(masks[0],iterations=2)
            x = 960+(480-outline.shape[1])//2
            result.paste('#1e9baf',(x,top+25,x+outline.shape[1],top+360),Image.fromarray(outline))
        result.save(OUT/'armchair-photo-landmarks.png')
        if '--compare-photo-sheet' in sys.argv:
            previous = Image.open(sys.argv[sys.argv.index('--compare-photo-sheet')+1])
            if previous.size != result.size:
                raise ValueError('Previous capture sheet must use the same framing and five poses')
            paired = Image.new('RGB',(1920,result.height),'#f0efec')
            paired.paste(result.crop((0,0,480,result.height)),(0,0))
            paired.paste(previous.crop((480,0,960,result.height)),(480,0))
            paired.paste(result.crop((480,0,1440,result.height)),(960,0))
            labels = ImageDraw.Draw(paired)
            labels.rectangle((480,0,1439,40), fill='#f0efec')
            labels.text((498,12),'Office - previous export',font=font,fill='#242421')
            labels.text((978,12),'Office - current export',font=font,fill='#242421')
            paired.save(OUT/'armchair-panel-fit-five-views.png')

    colour_review = '--color-baseline' in sys.argv
    if colour_review or '--prior-app-sheet' in sys.argv:
        # Preserve the current camera column from the earlier delivery. The
        # comparison uses native pixels from both captures with no retouching.
        flag = '--color-baseline' if colour_review else '--prior-app-sheet'
        earlier = Image.open(sys.argv[sys.argv.index(flag) + 1])
        if earlier.size != evidence.size:
            raise ValueError('Expected a delivery sheet with the same five camera rows')
        comparison = evidence.copy()
        comparison.paste(earlier.crop((840, 45, 1260, 1635)), (420, 45))
        labels = ImageDraw.Draw(comparison)
        labels.rectangle((420, 0, 1259, 44), fill='#f0efec')
        labels.text((438, 14), 'Office app - before colour match' if colour_review else 'Office app - previous fabric', font=font, fill='#242421')
        labels.text((858, 14), 'Office app - revised colour' if colour_review else 'Office app - revised fabric', font=font, fill='#242421')
        filename = 'armchair-colour-comparison.png' if colour_review else 'armchair-nap-comparison.png'
        comparison.save(OUT / filename)

    matched_views = '--matched-shape-baseline' in sys.argv
    if '--shape-baseline' in sys.argv or matched_views:
        from scipy.ndimage import binary_erosion

        flag = '--matched-shape-baseline' if matched_views else '--shape-baseline'
        previous = Image.open(sys.argv[sys.argv.index(flag) + 1])
        shape = Image.new('RGB', (1680, 1635), '#f0efec')
        shape.paste(evidence.crop((0, 0, 420, 1635)), (0, 0))
        shape.paste(previous.crop((840, 0, 1260, 1635)), (420, 0))
        shape.paste(evidence.crop((840, 0, 1260, 1635)), (840, 0))
        labels = ImageDraw.Draw(shape)
        labels.rectangle((420, 0, 1679, 45), fill='#f0efec')
        for column, title in enumerate(['Office - previous shape', 'Office - revised shape',
                                        'Blender - reference outline in cyan'], start=1):
            labels.text((420*column+18, 14), title, font=font, fill='#242421')
        for row,(view,box) in enumerate(views.items()):
            angle = view+'-reference' if view in ('front','right','three-quarter') else view
            model = Image.open(OUT/f'armchair-{angle}-clay.png').convert('RGB')
            model_rgb = np.asarray(model).astype(float)
            my,mx = np.where(np.max(np.abs(model_rgb-model_rgb[0,0]),axis=2)>12)
            photo = np.asarray(reference.crop(box)).astype(float)
            red,green,blue = photo.transpose((2,0,1))
            mask = (red-green>12) & (red-blue>23)
            mask = binary_fill_holes(mask)
            sy,sx = np.where(mask)
            # Use one scale and a floor datum. Independent X/Y scaling would
            # erase the proportion errors this overlay is intended to show.
            sw,sh = np.ptp(sx)+1,np.ptp(sy)+1
            mw,mh = np.ptp(mx)+1,np.ptp(my)+1
            scale = min(380/mw, 265/max(mh,sh*mw/sw))
            size = (round(mw*scale),round(mh*scale))
            x = 1260+(420-size[0])//2
            bottom = 52+row*315+300
            shape.paste(model.crop((mx.min(),my.min(),mx.max()+1,my.max()+1)).resize(size, Image.Resampling.LANCZOS),
                        (x,bottom-size[1]))
            contour_size = (size[0],round(sh*size[0]/sw))
            silhouette = Image.fromarray(mask[sy.min():sy.max()+1,sx.min():sx.max()+1]).resize(contour_size)
            solid = np.asarray(silhouette)
            line = solid & ~binary_erosion(solid, iterations=2)
            shape.paste('#23cacc',(x,bottom-contour_size[1],x+contour_size[0],bottom),Image.fromarray(line))
        labels.text((438,52+4*315),'Reference camera - 60 degrees' if matched_views else 'Previous camera - 45 degrees',fill='#343430',font=small)
        labels.text((858,52+4*315),'Reference camera - 60 degrees',fill='#343430',font=small)
        if '--check-proportions' in sys.argv:
            filename = 'armchair-proportions-five-views.png'
        else:
            filename = 'armchair-roll-five-views.png' if matched_views else 'armchair-shape-comparison.png'
        shape.save(OUT / filename)

    if '--matched-shape-baseline' in sys.argv:
        detail = Image.new('RGB',(800,720),'#f0efec')
        labels = ImageDraw.Draw(detail)
        for column,title in enumerate(['Approved reference','Revised Office model']):
            labels.text((column*400+18,14),title,font=font,fill='#242421')
        for row,(view,centre_x,centre_y) in enumerate([('front',.12,.49),('three-quarter',.47,.63)]):
            for column,picture in enumerate([reference.crop(views[view]),Image.open(results/f'lounge-armchair-{view}.png')]):
                picture = picture.convert('RGB')
                r,g,b = np.asarray(picture,dtype=float).transpose(2,0,1)
                y,x = np.where((r-g>12)&(r-b>23))
                chair = picture.crop((x.min(),y.min(),x.max()+1,y.max()+1))
                # A single pixels-per-chair-height scale preserves the photographed curvatures.
                chair = chair.resize((round(630*chair.width/chair.height),630),Image.Resampling.LANCZOS)
                left = max(0,min(chair.width-375,round(centre_x*chair.width)-187))
                top = round(centre_y*630)-145
                crop = chair.crop((left,top,left+375,top+290))
                detail.paste(crop,(column*400+12,75+row*335))
            labels.text((18,49+row*335),view.replace('-',' ').title(),font=small,fill='#343430')
        detail.save(OUT/('armchair-proportions-detail.png' if '--check-proportions' in sys.argv else 'armchair-roll-detail.png'))

    if '--check-proportions' in sys.argv:
        def aspect(image):
            r, g, b = np.asarray(image.convert('RGB'), dtype=float).transpose(2, 0, 1)
            y, x = np.where((r-g > 12) & (r-b > 23))
            return (np.ptp(x)+1) / (np.ptp(y)+1)

        # Cardinal views constrain width and depth independently. The oblique
        # view includes both dimensions and the projected foot contacts.
        limits = {'front': .04, 'right': .065, 'back': .05, 'top': .055, 'three-quarter': .09}
        failures = []
        for view, limit in limits.items():
            target = aspect(reference.crop(views[view]))
            actual = aspect(Image.open(results / f'lounge-armchair-{view}.png'))
            error = actual / target - 1
            print(f'{view}: source {target:.3f}, Office {actual:.3f}, error {error:+.1%}')
            if abs(error) > limit:
                failures.append(view)
        if failures:
            raise ValueError(f'Chair silhouette outside the reference envelope: {", ".join(failures)}')

    if '--check-seat-opening' in sys.argv:
        from scipy.ndimage import gaussian_filter1d

        def opening(image):
            rgb = np.asarray(image.convert('RGB'), dtype=float)
            r,g,b = rgb.transpose(2,0,1)
            yy,xx = np.where((r-g>12)&(r-b>23))
            red = r[yy.min():yy.max()+1,xx.min():xx.max()+1]
            h,w = red.shape
            margins = []
            for depth in (.42,.50,.60,.70,.80,.88):
                band = red[round(h*(depth-.005)):round(h*(depth+.005))+1].mean(axis=0)
                band = gaussian_filter1d(band,w*.002)
                lo,hi = round(.04*w),round(.28*w)
                # Dark upholstery contact trough on either side of the seat.
                margins.append([(0.5-(lo+np.argmin(edge[lo:hi]))/w)*713
                                for edge in (band,band[::-1])])
            return np.array(margins)

        target = opening(reference.crop(views['top']))
        actual = opening(Image.open(results/'lounge-armchair-top.png'))
        print('Top seat half-widths (mm), source / app:',target.round(1).tolist(),actual.round(1).tolist())
        if np.min(np.diff(actual,axis=0)) < -1.5 or np.max(np.abs(target-actual)) > 10:
            raise ValueError('Seat contact should widen smoothly towards the front in the approved top view')

    if '--check-seat-toes' in sys.argv:
        def toe_gaps(frame):
            r,g,b = np.asarray(frame.convert('RGB'),dtype=float).transpose(2,0,1)
            mask = (r-g>12)&(r-b>23)
            y,x = np.where(mask)
            mask = mask[y.min():y.max()+1,x.min():x.max()+1]
            height,width = mask.shape
            gaps = []
            for t in (.945,.955,.965):
                row = mask[round(t*(height-1))]
                # At the front of the plan view measure the exposed floor strip
                # directly between the cushion corner and each padded arm end.
                gaps.append([np.count_nonzero(~side[round(.085*width):round(.23*width)])/width
                             for side in (row,row[::-1])])
            return np.array(gaps)

        source_gaps = toe_gaps(reference.crop(views['top']))
        office_gaps = toe_gaps(Image.open(results/'lounge-armchair-top.png'))
        error = np.max(np.abs(office_gaps-source_gaps))*713
        print(f'Maximum front corner opening difference: {error:.1f} mm at the approved width')
        if error > 8:
            raise ValueError('Front cushion corners expose a strip of floor between the upholstered parts')

    if '--camera-baseline' in sys.argv:
        # Compare only camera pose: both Office captures show the same geometry.
        before = Path(sys.argv[sys.argv.index('--camera-baseline') + 1])
        comparison = Image.new('RGB',(1260,435),'#f0efec')
        captions = ImageDraw.Draw(comparison)
        for column,(title,picture) in enumerate([
            ('Approved reference',reference.crop(views['three-quarter'])),
            ('Previous camera - 45 degrees',Image.open(before)),
            ('Revised camera - 60 degrees',Image.open(results/'lounge-armchair-three-quarter.png'))
        ]):
            picture = picture.convert('RGB')
            r,g,b = np.asarray(picture,dtype=float).transpose((2,0,1))
            yy,xx = np.where((r-g>12)&(r-b>23))
            chair = picture.crop((xx.min(),yy.min(),xx.max()+1,yy.max()+1))
            chair.thumbnail((400,360),Image.Resampling.LANCZOS)
            comparison.paste(chair,(column*420+(420-chair.width)//2,58+(360-chair.height)//2))
            captions.text((column*420+16,16),title,font=font,fill='#242421')
        comparison.save(OUT/'armchair-oblique-camera-comparison.png')

    if '--check-panel-fit' in sys.argv:
        from scipy.ndimage import gaussian_filter

        def panel_measurements(image):
            rgb = np.asarray(image.convert('RGB'), dtype=float)
            r, g, b = rgb.transpose(2, 0, 1)
            y, x = np.where((r-g > 12) & (r-b > 23))
            field = image.crop((x.min(), y.min(), x.max()+1, y.max()+1))
            field = np.asarray(field.convert('RGB').resize((500, 500), Image.Resampling.LANCZOS))[:, :, 0]
            field = gaussian_filter(field.astype(float), 1.8)
            centre = field[90:205, 230:270].mean(axis=1)
            seat_back = (90 + np.argmin(centre))/500
            relief = []
            # Paired cloth samples on either side of the visible top-panel joins.
            for side in [field, field[:, ::-1]]:
                depths = []
                for fraction, station in [(.19, .15), (.24, .177), (.273, .19)]:
                    row = side[round(fraction*500)]
                    centre_x = round(station*500)
                    valley = centre_x-5 + np.argmin(row[centre_x-5:centre_x+8])
                    depths.append((row[valley-11]+row[valley+11])/2-row[valley])
                relief.append(np.median(depths))
            return seat_back, np.array(relief)

        target, target_relief = panel_measurements(reference.crop(views['top']))
        actual, actual_relief = panel_measurements(Image.open(results/'lounge-armchair-top.png'))
        print(f'Seat to back contact at centre: reference {target:.3f}, Office {actual:.3f} of depth')
        print('Inner corner relief, reference / Office:', target_relief.round(1), actual_relief.round(1))
        if abs(actual-target) > .018 or np.any(np.abs(actual_relief/target_relief-1) > .37):
            raise ValueError('Seat depth or inner panel tuck differs from the approved top photograph')

    if '--check-supports' in sys.argv:
        from scipy.ndimage import gaussian_filter1d

        def chair_crop(image):
            rgb = np.asarray(image.convert('RGB'), dtype=float)
            r,g,b = rgb.transpose(2,0,1)
            y,x = np.where((r-g>12)&(r-b>23))
            return rgb[y.min():y.max()+1,x.min():x.max()+1]

        def feet_at_height(image):
            r,g,b = chair_crop(image).transpose(2,0,1)
            mask = (r-g>12)&(r-b>23)
            h,w = mask.shape
            counts = []
            for row in (.85,.875):
                xs = np.flatnonzero(mask[round(h*row)])
                groups = np.split(xs, np.flatnonzero(np.diff(xs)>w*.008)+1)
                counts.append(sum(len(group)>w*.018 for group in groups))
            return counts

        def cushion_edge(image):
            red = chair_crop(image)[:,:,0]
            h,w = red.shape
            col = gaussian_filter1d(red[:,round(w*.46):round(w*.54)].mean(axis=1),h*.004)
            lo,hi = round(h*.35),round(h*.47)
            return (lo+np.argmax(np.gradient(col)[lo:hi]))/h

        ref_feet = feet_at_height(reference.crop(views['right']))
        live_feet = feet_at_height(Image.open(results/'lounge-armchair-right.png'))
        ref_edge = cushion_edge(reference.crop(views['front']))
        live_edge = cushion_edge(Image.open(results/'lounge-armchair-front.png'))
        print(f'Side foot silhouettes, reference / Office: {ref_feet} / {live_feet}')
        print(f'Front seat crown, reference / Office: {ref_edge:.3f} / {live_edge:.3f}')
        if live_feet != ref_feet or abs(ref_edge-live_edge)>.016:
            raise ValueError('Visible support contacts or front cushion height differ from photograph')
