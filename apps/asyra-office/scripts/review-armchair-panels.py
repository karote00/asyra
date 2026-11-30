"""Measure the visible upholstered panels of the shipped mesh in the five photo views."""
import argparse
import hashlib
import json
from itertools import product
from pathlib import Path

import numpy as np
from PIL import Image, ImageDraw

ROOT = Path(__file__).resolve().parents[3]
PATTERN = ROOT / "assets/asyra-office/models/lounge-furnishings/armchair-photo-panels.json"
EXPORT = ROOT / "apps/asyra-office/src/assets/generated/lounge-upholstery.json"
RIG = json.loads((PATTERN.parent/"armchair-review-camera.json").read_text())
CAMERAS = {
    "front": (0, RIG["front"]["elevationDegrees"], RIG["front"]["verticalFov"]),
    "right": (RIG["side"]["azimuthDegreesFromFront"], RIG["side"]["elevationDegrees"], RIG["side"]["verticalFov"]),
    "back": (180, RIG["back"]["elevationDegrees"], RIG["back"]["verticalFov"]),
    "top": (0, 89.999, 1),
    "three-quarter": (RIG["azimuthDegreesFromFront"], RIG["elevationDegrees"], 1),
}


def load_mesh(path):
    parts = json.loads(path.read_bytes())["assets"]["lounge-armchair"]
    vertices, triangles, ids = [], [], []
    offset = 0
    for part_index, part in enumerate(parts):
        points = np.array(part["mesh"]["positions"]).reshape(-1, 3)
        faces = np.array(part["mesh"]["indices"]).reshape(-1, 3)
        vertices.extend(points)
        triangles.extend(faces + offset)
        ids.extend([part_index] * len(faces))
        offset += len(points)
    return np.array(vertices), np.array(triangles), np.array(ids)


def projection(points, pose):
    yaw, elevation, fov = np.radians(pose)
    eye = np.array([np.sin(yaw)*np.cos(elevation), -np.cos(yaw)*np.cos(elevation), np.sin(elevation)])
    right = np.array([np.cos(yaw), np.sin(yaw), 0])
    up = np.cross(eye, right)
    bounds = np.stack((points.min(axis=0), points.max(axis=0)))
    center = bounds.mean(axis=0)
    corners = np.array(list(product(*bounds.T))) - center
    distance = max(corners@eye + np.maximum(abs(corners@up), abs(corners@right)*1620/2100)/(.90*np.tan(fov/2)))
    local = points-center
    depth = local@eye
    axes = np.stack((right, -up))
    screen = (local@axes.T) / (1-depth[:, None]/distance)
    scale = 480/np.ptp(screen[:, 1])
    translation = np.array([300 - scale*(screen[:, 0].max()+screen[:, 0].min())/2, 10-scale*screen[:, 1].min()])
    return screen*scale+translation, depth, (eye, axes, center, distance, scale)


def raster(points, triangles, pose):
    screen, depth, camera = projection(points, pose)
    tris = screen[triangles]
    near = np.ceil(tris.min(axis=1)).astype(int).clip([0, 0], [599, 499])
    far = np.floor(tris.max(axis=1)).astype(int).clip([0, 0], [599, 499])
    sizes = (far-near+1).clip(1)
    # Rasterise similar-size triangles together. Use reciprocal camera depth so
    # an arm in front of the seat masks it at every pixel of their intersection.
    bins = np.ceil(np.log2(sizes)).astype(int)
    groups = bins[:, 0]*16+bins[:, 1]
    inv_depth = 1/(1-depth/camera[3])
    buffer = np.zeros(600*500, dtype=np.int64)
    stride = len(triangles)+1
    for group in np.unique(groups):
        ids = np.flatnonzero(groups==group)
        width, height = 2**bins[ids[0]]
        pixels_y, pixels_x = np.indices((height,width))
        batch = max(1, 200000//(width*height))
        for start in range(0,len(ids),batch):
            rows = ids[start:start+batch]
            a, b, c = tris[rows].transpose(1, 0, 2)
            x = near[rows,0,None]+pixels_x.ravel()
            y = near[rows,1,None]+pixels_y.ravel()
            e1, e2 = (b-a).T, (c-a).T
            det = e1[0]*e2[1]-e1[1]*e2[0]
            finite = abs(det)>1e-10
            det = np.where(finite,det,1)[:,None]
            dx, dy = x-a[:,0,None], y-a[:,1,None]
            u = (dx*e2[1,:,None]-dy*e2[0,:,None])/det
            v = (dy*e1[0,:,None]-dx*e1[1,:,None])/det
            hit = finite[:,None] & (u>=0) & (v>=0) & (u+v<=1) & (x<600) & (y<500)
            za, zb, zc = inv_depth[triangles[rows]].T
            z = za[:,None]+u*(zb-za)[:,None]+v*(zc-za)[:,None]
            face, sample = np.nonzero(hit)
            resolved = np.rint(z[hit]*1e10).astype(np.int64)*stride+rows[face]+1
            np.maximum.at(buffer,600*y[face,sample]+x[face,sample],resolved)
    return (buffer.reshape(500,600)%stride)-1, camera


def targets():
    pattern = json.loads(PATTERN.read_text())
    photo = Image.open(PATTERN.parent/pattern["source"]).convert("RGB")
    result = {}
    for name in CAMERAS:
        crop = np.array(photo.crop(pattern[name]["crop"]), dtype=int)
        red, green, blue = crop.transpose(2, 0, 1)
        mask = Image.fromarray((red-green>12) & (red-blue>23))
        mask = mask.crop(mask.getbbox())
        width = round(mask.width*480/mask.height)
        canvas = Image.new("1", (600, 500))
        canvas.paste(mask.resize((width,480), Image.Resampling.NEAREST), ((600-width)//2,10))
        seat = Image.new("1", canvas.size)
        if "seat" in pattern[name]:
            ImageDraw.Draw(seat).polygon([tuple(p) for p in pattern[name]["seat"]], fill=1)
        result[name] = np.asarray(canvas), np.asarray(seat)
    return result


def agreement(mask, target):
    return np.count_nonzero(mask & target)/np.count_nonzero(mask | target)


def evaluate(points, faces, ids, references):
    scores = {}
    for name, pose in CAMERAS.items():
        pixels, _ = raster(points, faces, pose)
        body, seat = references[name]
        visible = pixels >= 0
        scores[name] = {"whole": round(agreement(visible, body), 4)}
        if seat.any():
            cushion = visible & (ids[pixels]==1)
            scores[name]["seat"] = round(agreement(cushion,seat),4)
            # Report displacement separately. Acceptance always uses the unshifted mesh.
            from scipy.signal import correlate
            y,x = np.nonzero(cushion | seat)
            box = np.s_[y.min():y.max()+1,x.min():x.max()+1]
            overlap = correlate(seat[box].astype(float),cushion[box].astype(float),method="fft")
            peak = np.unravel_index(overlap.argmax(),overlap.shape)
            offset = np.asarray(peak)-np.asarray(cushion[box].shape)+1
            matched = round(overlap[peak])
            scores[name]["bestTranslationPixels"] = offset[::-1].tolist()
            scores[name]["seatAfterTranslation"] = round(matched/(seat.sum()+cushion.sum()-matched),4)
    return scores


def registered_photo(image):
    rgb = image.convert("RGB")
    red, green, blue = np.array(rgb,dtype=int).transpose(2,0,1)
    mask = Image.fromarray((red-green>12)&(red-blue>23))
    chair = rgb.crop(mask.getbbox())
    width = round(chair.width*480/chair.height)
    plate = Image.new("RGB",(600,500),rgb.getpixel((rgb.width//2,2)))
    plate.paste(chair.resize((width,480),Image.Resampling.LANCZOS),((600-width)//2,10))
    return plate


def photo_pairs(scores, export):
    from PIL import ImageFont

    pattern = json.loads(PATTERN.read_text())
    source = Image.open(PATTERN.parent/pattern["source"])
    live = ROOT/"apps/asyra-office/test-results/lounge-materials-lounge-armchair-material-microscope"
    out = PATTERN.parent/"review"
    pair = Image.new("RGB",(1240,2790),"#f1efeb")
    ink = ImageDraw.Draw(pair)
    title = ImageFont.load_default(size=28)
    label = ImageFont.load_default(size=20)
    ink.text((12,10),"Approved photograph",font=title,fill="#232120")
    ink.text((628,10),"Office - Blender chair",font=title,fill="#232120")
    for index,name in enumerate(CAMERAS):
        y = 58+index*545
        ink.text((12,y),name.replace("-"," ").title(),font=label,fill="#3b3734")
        pair.paste(registered_photo(source.crop(pattern[name]["crop"])),(10,y+30))
        with Image.open(live/f"lounge-armchair-{name}.png") as capture:
            pair.paste(registered_photo(capture),(628,y+30))
    pair.save(out/"armchair-photo-pairs.jpg",quality=95,subsampling=0)

    # Crop the same registered rectangle in each column, at the plate's pixel scale.
    # Keep the actual shadows where the two pieces of upholstery meet.
    details = Image.new("RGB",(780,535),"#f1efeb")
    notes = ImageDraw.Draw(details)
    for x, caption in ((10,"Approved photograph"),(395,"Office - Blender chair")):
        notes.text((x,7),caption,font=label,fill="#232120")
    for row,(view,box) in enumerate((
        ("front",(32,158,406,373)),
        ("three-quarter",(30,162,404,377)),
    )):
        y = 41+row*247
        notes.text((10,y),view.replace("-"," ").title(),font=label,fill="#3b3734")
        plate_y = 88+tuple(CAMERAS).index(view)*545
        for column,start_x in ((10,10),(628,395)):
            left,top,right,bottom = box
            crop = pair.crop((column+left,plate_y+top,column+right,plate_y+bottom))
            details.paste(crop,(start_x,y+27))
    details.save(out/"armchair-front-contact.jpg",quality=95,subsampling=0)
    record = {"meshSha256":hashlib.sha256(export.read_bytes()).hexdigest(),
              "sourceSha256":hashlib.sha256((PATTERN.parent/pattern["source"]).read_bytes()).hexdigest(),
              "method":"Intersection over union in the full registered frame at 480 px chair height. Whole includes the feet. Seat uses the visible cushion surface after depth testing.",
              "views":scores}
    (out/"armchair-visible-panels.json").write_text(json.dumps(record,indent=2)+"\n")


if __name__ == "__main__":
    parser = argparse.ArgumentParser(description=__doc__)
    parser.add_argument("--mesh", type=Path, default=EXPORT)
    parser.add_argument("--check", action="store_true")
    parser.add_argument("--report", action="store_true", help="Write the source and live Office photo pairs and measurements.")
    args = parser.parse_args()
    scores = evaluate(*load_mesh(args.mesh), targets())
    print(json.dumps(scores, indent=2))
    if args.report:
        photo_pairs(scores,args.mesh)
    # In the oblique view the near arm exposes the boxing and most of the seat top.
    # The side photograph reveals only a sliver of the front upholstery.
    if args.check and (scores["three-quarter"]["seat"] < .88 or scores["right"]["seat"] < .65):
        raise SystemExit("Visible cushion and near-arm occlusion diverge from the source photographs.")
