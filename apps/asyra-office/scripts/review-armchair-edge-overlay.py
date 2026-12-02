"""Transfer fixed photographic edge traces onto the five registered Blender renders."""
import argparse
import base64
from io import BytesIO
from pathlib import Path
from runpy import run_path

import numpy as np
from PIL import Image, ImageDraw, ImageFont
from scipy import ndimage

# Cubic Bezier paths in the registered 600 x 500 photograph. Each group after
# the starting point supplies two handles and an endpoint. Occluded lines end
# where they disappear. The silhouette is sampled separately from the photo.
TRACES = {
    'front': {
        'boundary': {
            'Loose cushion': '100 266 101 235 147 222 193 218 253 212 362 213 411 219 457 223 494 235 499 261 501 279 501 310 497 324 494 335 470 337 448 337 345 339 225 339 144 337 123 337 103 333 101 323 98 306 98 277 100 266',
            'Left shoulder join': '98 180 102 170 105 162 115 163 136 162 147 187 152 225',
            'Right shoulder join': '502 180 498 170 495 162 485 163 464 162 453 187 448 225',
            'Shell above feet': '75 397 169 399 434 399 526 397',
            'Left foot overlap': '122 399 119 409 116 416 113 423',
            'Right foot overlap': '478 399 481 409 484 416 487 423',
        },
        'seam': {
            'Left outer roll': '93 185 72 185 61 199 60 222 57 257 58 344 60 367 60 382 65 392 74 396',
            'Right outer roll': '507 185 528 185 539 199 540 222 543 257 542 344 540 367 540 382 535 392 526 396',
            'Cushion upper boxing': '102 260 204 258 398 259 498 260',
            'Cushion lower boxing': '103 323 195 327 398 327 497 324',
        },
    },
    'right': {
        'boundary': {
            'Exposed cushion against near arm': '94 229 85 244 80 263 78 284 76 306 74 325 72 338',
            'Near arm crown above exposed seat': '94 229 106 194 140 201 183 196 235 191 287 186 325 165 362 144 387 101 419 67 448 38 478 20 507 14',
            'Shell above feet': '85 402 169 404 357 404 449 402',
            'Rear foot overlap': '408 405 411 418 417 433 424 444',
        },
        'seam': {
            'Outer roll': '87 401 78 398 86 360 88 325 90 290 91 248 110 234 126 219 156 221 195 216 251 210 302 208 348 177 385 150 407 109 437 80 472 46 508 35 537 27',
            'Panel dart': '348 177 359 214 381 265 402 295 425 326 453 359 450 397',
            'Upper roll join': '329 159 336 164 341 170 348 177',
            'Exposed cushion boxing': '62 261 67 256 73 252 81 250',
        },
    },
    'back': {
        'boundary': {
            'Left arm against rear cover': '89 186 82 217 87 276 90 313 93 351 94 386 103 401',
            'Right arm against rear cover': '511 186 518 217 513 276 510 313 507 351 506 386 497 401',
            'Lower shell above feet': '94 398 100 405 133 405 172 405 259 405 381 405 439 405 472 405 496 405 505 397',
            'Left foot overlap': '102 402 100 413 98 422 96 430',
            'Right foot overlap': '498 402 500 413 502 422 504 430',
        },
        'seam': {
            'Rear crown': '124 47 133 34 170 33 205 31 263 27 339 28 395 31 435 33 467 35 480 47',
        },
    },
    'top': {
        'boundary': {
            'Loose cushion': '145 165 154 150 193 144 231 144 290 141 369 142 410 148 434 151 450 156 456 166 465 202 488 389 499 459 501 472 496 477 483 481 450 491 153 491 119 482 104 479 98 474 100 461 113 377 136 197 145 165',
            'Left shoulder join': '98 76 99 97 130 116 144 165',
            'Right shoulder join': '503 76 501 97 472 117 456 165',
        },
        'seam': {
            'Left roll': '97 65 98 78 96 90 91 103 77 144 68 244 59 322 52 391 44 453 56 470',
            'Right roll': '504 65 503 78 505 90 510 103 524 144 533 244 542 322 549 391 557 453 545 470',
            'Cushion front boxing': '101 465 106 475 118 476 147 478 225 483 382 483 456 478 483 476 493 475 499 465',
            'Rear crown': '97 66 98 21 166 14 245 13 365 10 472 15 497 49 502 55 504 61 504 67',
        },
    },
    'three-quarter': {
        'boundary': {
            'Loose cushion': '54 255 54 244 57 235 69 229 96 209 157 204 205 202 243 201 279 202 305 205 274 211 257 239 252 275 248 300 246 323 243 345 213 344 111 318 71 305 60 301 55 298 55 287 53 277 53 264 54 255',
            'Near arm front below cushion': '241 402 238 385 241 363 243 345',
            'Near arm crown above cushion': '305 205 334 197 368 191 396 181 433 167 451 147 472 112 505 60 528 39 553 32',
            'Far shoulder join': '252 117 270 126 283 169 287 202',
            'Shell above feet': '51 352 128 373 212 396 247 405 254 408 264 409 277 407 340 398 468 378 522 368',
        },
        'seam': {
            'Outer roll': '265 406 274 369 273 294 286 258 296 226 310 224 339 218 386 208 432 205 469 174 496 147 535 68 562 42',
            'Panel dart': '469 174 479 207 497 257 508 284 522 317 532 341 529 361',
            'Upper roll join': '453 159 459 164 464 170 469 174',
            'Cushion upper boxing': '58 241 117 250 194 275 250 278',
            'Cushion lower boxing': '59 297 103 311 193 335 243 341',
        },
    },
}

COLORS = {'outline': '#009e82', 'boundary': '#1675c9', 'seam': '#ba2472'}
SIZE = (600, 500)
SCALE = 3
REVIEW = run_path(str(Path(__file__).with_name('review-armchair-roll.py')))


def photographic_mask(photo):
    rgb = np.array(photo, dtype=int)
    red, green, blue = rgb.transpose(2, 0, 1)
    upholstery = (red-green > 12) & (red-blue > 23)
    dark_wood = (red < 130) & (green < 105) & (blue < 100)
    mask = upholstery | dark_wood
    labels, _ = ndimage.label(mask)
    chair = labels == np.bincount(labels[mask]).argmax()
    # Keep the spaces between the legs. Small dark holes in the upholstery
    # and wood represent image texture, not separate physical edges.
    return ndimage.binary_fill_holes(chair)


def trace_layer(photo, view, *, shell_only=False):
    chair = photographic_mask(photo)
    layer = Image.new('RGBA', tuple(x*SCALE for x in SIZE))
    up = np.asarray(Image.fromarray(chair.astype('uint8')*255).resize(layer.size, Image.Resampling.BICUBIC)) > 127
    contour = ndimage.binary_dilation(up, iterations=2) ^ ndimage.binary_erosion(up, iterations=2)
    layer.paste(COLORS['outline'], (0, 0, *layer.size), Image.fromarray(contour))
    pen = ImageDraw.Draw(layer)
    for group, paths in TRACES[view].items():
        for name, path in paths.items():
            if shell_only and (name == 'Loose cushion' or name.startswith(('Cushion ', 'Exposed cushion '))):
                continue
            points = np.fromstring(path, sep=' ').reshape(-1, 2)
            if (len(points)-1) % 3:
                raise ValueError(f'Incomplete cubic in {view} {name}')
            t = np.linspace(0, 1, 45)[:, None]
            line = []
            for i in range(0, len(points)-1, 3):
                a, b, c, d = points[i:i+4]
                curve = (1-t)**3*a + 3*(1-t)**2*t*b + 3*(1-t)*t*t*c + t**3*d
                line.extend(map(tuple, (curve*SCALE).round().astype(int)))
            pen.line(line, fill=COLORS[group], width=4)
    return layer.resize(SIZE, Image.Resampling.LANCZOS)


def data_uri(image, fmt):
    data = BytesIO()
    image.save(data, format=fmt)
    return 'data:image/'+fmt.lower()+';base64,'+base64.b64encode(data.getvalue()).decode()


def whole_chair_bounds(image):
    alpha = image.getchannel('A')
    bounds = alpha.point(lambda value: 255 if value >= 128 else 0).getbbox()
    if bounds is None:
        raise ValueError('The chair render contains no visible geometry')
    left, top, right, bottom = bounds
    if min(left, top, image.width - right, image.height - bottom) < 1:
        raise ValueError('Chair meets the image border. Fit the full chair before registration.')
    if round(480 * (right - left) / (bottom - top)) > 600:
        raise ValueError('The full chair exceeds the width of the registered photograph')
    return bounds


def generate(renders, directory):
    from html import escape

    directory.mkdir(parents=True, exist_ok=True)
    spec = REVIEW['SPEC']
    source = REVIEW['PHOTO']['PATTERN'].parent / spec['source']
    plate = Image.new('RGB', (1240, 110 + len(TRACES)*542), '#f8f7f4')
    draw = ImageDraw.Draw(plate)
    heading = ImageFont.load_default(size=23)
    label = ImageFont.load_default(size=18)
    for x, title in [(12, 'Photograph with reference edges'), (628, 'Same edges on the Blender study')]:
        draw.text((x, 10), title, font=heading, fill='#182735')
    for x, group, title in [(12,'outline','Silhouette'), (184,'boundary','Part boundaries'), (418,'seam','Upholstery seams')]:
        draw.line((x,61,x+30,61), fill=COLORS[group], width=4)
        draw.text((x+37,50), title, font=label, fill='#182735')
    rows = []
    with Image.open(source) as raw:
        for i, view in enumerate(TRACES):
            photo = REVIEW['PHOTO']['registered_photo'](raw.crop(spec[view]['crop']))
            render = renders / (view + '.png')
            with Image.open(render) as image:
                whole_chair_bounds(image)
            clay = REVIEW['registered_render'](render)
            layer = trace_layer(photo, view)
            y = 88+i*542
            title = view.replace('-', ' ').title()
            draw.text((12,y), title, font=label, fill='#182735')
            for x, image in [(12,photo),(628,clay)]:
                plate.paste(Image.alpha_composite(image.convert('RGBA'),layer), (x,y+26))
            line = data_uri(layer, 'PNG')
            panels = ''.join(f'<figure><figcaption>{caption}</figcaption><div class="panel">'
                             f'<img src="{data_uri(image,"PNG")}" alt="{title} {caption}">'
                             f'<img class="line" src="{line}" alt=""></div></figure>'
                             for caption,image in [('Original photograph',photo),('Blender study',clay)])
            rows.append(f'<section id="{view}"><h2>{escape(title)}</h2><div class="pair">{panels}</div></section>')
    plate.save(directory/'armchair-reference-edges.jpg', quality=96, subsampling=0)
    document = """<!doctype html><html lang="en"><meta charset="utf-8">
<meta name="viewport" content="width=device-width, initial-scale=1"><title>Armchair reference edges</title>
<style>*{box-sizing:border-box}body{font:16px system-ui;color:#1d2e38;background:#f8f7f4;margin:auto;padding:18px;max-width:1280px}
h1{font-size:24px;margin:0}h2{font-size:20px;margin:12px 0 6px}header{position:sticky;top:0;background:#f8f7f4;z-index:1;padding:10px 0;border-bottom:1px solid #bec6c7}
nav{display:flex;gap:12px;flex-wrap:wrap;margin-top:6px}a{color:#155267}
.pair{display:grid;grid-template-columns:1fr 1fr;gap:8px}figure{margin:0}figcaption{font-size:14px;margin-bottom:4px}
.panel{position:relative}.panel img{width:100%;height:auto;display:block}.panel .line{position:absolute;inset:0;opacity:var(--opacity,1)}
section{scroll-margin-top:110px}.key{display:inline-block;margin-right:16px}.key b{display:inline-block;width:20px;height:3px;vertical-align:middle}
input{vertical-align:middle}label{display:inline-block}</style>
<h1>Armchair reference edges</h1><header><label>Trace opacity <input id="opacity" type="range" min="0" max="100" value="100"></label>
<span class="key"><b style="background:#009e82"></b> Silhouette</span>
<span class="key"><b style="background:#1675c9"></b> Part boundaries</span>
<span class="key"><b style="background:#ba2472"></b> Upholstery seams</span><nav>"""
    document += ' '.join(f'<a href="#{v}">{v.replace("-"," ").title()}</a>' for v in TRACES)
    document += '</nav></header>'+''.join(rows)
    document += """<script>document.querySelector('#opacity').oninput=e=>document.body.style.setProperty('--opacity',e.target.value/100)</script></html>"""
    (directory/'armchair-reference-edges.html').write_text(document)


if __name__ == '__main__':
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument('render_directory', type=Path)
    parser.add_argument('output_directory', type=Path)
    args = parser.parse_args()
    generate(args.render_directory, args.output_directory)
