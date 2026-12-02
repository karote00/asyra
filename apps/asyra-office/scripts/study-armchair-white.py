"""Build the editable white armchair with background Blender. Run with system Python and
--sheet after rendering to pair all five views with the approved photographs.
"""
import json
import math
from pathlib import Path
import sys
from runpy import run_path

ROOT = Path(__file__).resolve().parents[3]
ASSETS = ROOT / 'assets/asyra-office/models'
LOUNGE = ASSETS / 'lounge-furnishings'
OUT = LOUNGE / 'review'
CAPTURES = ROOT / '.yarn/armchair-reconstruction/white-model'
ROLL_STUDY = '--photo-roll' in sys.argv
if ROLL_STUDY:
    CAPTURES = CAPTURES.with_name('arm-roll')

RIG = json.loads((LOUNGE / 'armchair-review-camera.json').read_text())
VIEWS = {
    'front': (0, RIG['front']['elevationDegrees'], RIG['front']['verticalFov']),
    'right': (RIG['side']['azimuthDegreesFromFront'], RIG['side']['elevationDegrees'], RIG['side']['verticalFov']),
    'back': (180, RIG['back']['elevationDegrees'], RIG['back']['verticalFov']),
    'top': (0, 89.999, 1),
    'three-quarter': (RIG['azimuthDegreesFromFront'], RIG['elevationDegrees'], 1),
}


def sheet():
    from PIL import Image, ImageDraw, ImageFont
    import numpy as np
    review = run_path(str(Path(__file__).with_name('review-armchair-panels.py')))
    register = review['registered_photo']
    photo_targets = review['targets']()

    def photo_overlap(mask, target):
        image = Image.fromarray(mask)
        chair = image.crop(image.getbbox())
        width = round(480 * chair.width / chair.height)
        registered = Image.new('1', (600, 500))
        registered.paste(chair.resize((width, 480), Image.Resampling.NEAREST),
                         ((600 - width) // 2, 10))
        return review['agreement'](np.asarray(registered), target)

    traces = json.loads((LOUNGE / 'armchair-photo-panels.json').read_text())
    source = Image.open(LOUNGE / traces['source'])
    plate = Image.new('RGB', (1240, 2780), '#f4f3ef')
    draw = ImageDraw.Draw(plate)
    title = ImageFont.load_default(size=28)
    for x, text in [(12, 'Approved reference'), (628, 'Blender - white model')]:
        draw.text((x, 9), text, fill='#282a2a', font=title)
    for index, name in enumerate(VIEWS):
        y = 58 + 545*index
        draw.text((12, y), name.replace('-', ' ').title(), fill='#323737', font=ImageFont.load_default(size=20))
        plate.paste(register(source.crop(traces[name]['crop'])), (10, y+30))
        rgba = Image.open(CAPTURES / (name+'.png')).convert('RGBA')
        with np.load(OUT/'armchair-white-baseline.npz', allow_pickle=False) as baseline:
            preferred = baseline[name+'_parts'] != 0
        rendered = np.asarray(rgba.getchannel('A').resize(preferred.shape[::-1], Image.Resampling.LANCZOS)) >= 128
        overlap = np.count_nonzero(preferred & rendered) / np.count_nonzero(preferred | rendered)
        target = photo_targets[name][0]
        before = photo_overlap(preferred, target)
        after = photo_overlap(rendered, target)
        print(f'{name} photo silhouette {before:.2%} -> {after:.2%}')
        # Allow a one-pixel registration difference at the chair boundary.
        if after < before - .004 or (name in ('right', 'three-quarter') and after <= before):
            raise ValueError(f'{name}: photo silhouette failed the five-view comparison')
        if overlap < .985:
            raise ValueError(f'{name}: rendered silhouette overlap {overlap:.1%}')
        bbox = rgba.getchannel('A').point(lambda a: 255 if a >= 128 else 0).getbbox()
        chair = rgba.crop(bbox)
        chair = chair.resize((round(480*chair.width/chair.height), 480), Image.Resampling.LANCZOS)
        panel = Image.new('RGB', (600, 500), '#e5e6e4')
        panel.paste(chair, ((600-chair.width)//2, 10), chair)
        plate.paste(panel, (628, y+30))
        print(name, 'projected width/height', round((bbox[2]-bbox[0])/(bbox[3]-bbox[1]), 3))
    plate.save(OUT / 'armchair-white-model-five-views.jpg', quality=95, subsampling=0)


if '--sheet' in sys.argv:
    if ROLL_STUDY:
        import numpy as np
        review = run_path(str(Path(__file__).with_name('review-armchair-roll.py')))
        with np.load(CAPTURES/'samples.npz') as current, np.load(CAPTURES.with_name('white-model')/'samples.npz') as prior:
            review['check_pair'](prior,current)
            review['comparison_images'](prior,current)
    else:
        sheet()
    sys.exit(0)

import bpy
import bmesh
from mathutils import Vector

def check_seat_fit(shell, cushion):
    from mathutils.bvhtree import BVHTree
    deps = bpy.context.evaluated_depsgraph_get()
    inside = BVHTree.FromObject(shell, deps)
    pad_surface = BVHTree.FromObject(cushion, deps)
    gaps = []
    for sign in (-1, 1):
        direction = Vector((sign, 0, 0))
        for y in (-.28, -.24, -.15, -.04, .035, .105):
            start = Vector((0, y, .29))
            arm_hit = inside.ray_cast(start, direction)[0]
            pad_hit = pad_surface.ray_cast(start, direction)[0]
            assert arm_hit is not None and pad_hit is not None
            gap = (arm_hit - pad_hit).dot(direction)
            assert 0 <= gap <= .005, (y, sign, gap)
            gaps.append(gap)
    print('Cushion clearance across twelve flank samples (mm):',
          round(min(gaps)*1000, 1), 'to', round(max(gaps)*1000, 1))


check_study = run_path(str(Path(__file__).with_name('check-armchair-white.py')))['check_study']

if '--verify' in sys.argv:
    if ROLL_STUDY:
        import numpy as np
        sample = run_path(str(Path(__file__).with_name('check-armchair-white.py')))['sample_study']
        with np.load(CAPTURES/'samples.npz') as saved:
            for name, actual in sample().items():
                if not np.array_equal(actual, saved[name]):
                    raise ValueError(f'{name}: saved study differs from the reviewed surfaces')
    else:
        check_study(exact='--exact' in sys.argv)
    check_seat_fit(bpy.data.objects['Continuous arms, back and seat deck'],
                   bpy.data.objects['Inset crowned seat'])
    sys.exit(0)

bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
white = bpy.data.materials.new('Matte white study')
white.diffuse_color = (.78, .78, .78, 1)
white.use_nodes = True
shader = white.node_tree.nodes.get('Principled BSDF')
shader.inputs['Base Color'].default_value = white.diffuse_color
shader.inputs['Roughness'].default_value = .78


def surface(name, vertices, faces, subdivision=2):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    bm = bmesh.new()
    bm.from_mesh(mesh)
    assert all(edge.is_manifold for edge in bm.edges), name
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    mesh.materials.append(white)
    for polygon in mesh.polygons:
        polygon.use_smooth = True
    smooth = obj.modifiers.new('Upholstery limit surface', 'SUBSURF')
    smooth.levels = subdivision
    smooth.render_levels = subdivision
    return obj


def tub():
    # Right-hand centreline of the roll in plan, local outward normal angle,
    # half-thickness and upper height. The crown rises in side view, then
    # follows the broad rounded rear corners in plan.
    right = [
        (.314,-.332 if ROLL_STUDY else -.327, 0,.009,.355), (.314,-.325, 0,.022,.375),
        (.314,-.316, 0,.032,.395), (.314,-.296, 1,.041,.405),
        (.313,-.253, 3,.044,.410), (.305,-.163, 5,.045,.414),
        (.290,-.055, 7,.049,.427), (.274,.045, 9,.051,.460),
        (.258,.119,14,.050,.523), (.249,.181,24,.049,.623),
        (.236,.229,41,.048,.673), (.214,.262,62,.047,.689),
        (.168,.277,79,.050,.687), (.093,.281,88,.052,.691),
    ]
    stations = right + [(0,.282,90,.052,.692)] + [
        (-x,y,180-angle,w,h) for x,y,angle,w,h in reversed(right)]
    vertices, rings, faces = [], [], []
    # All sections share these elevations on the inner and outer faces.
    # The continuous lower frame is lofted from this same boundary.
    cross = [(1,0),(1.035,.18),(1.03,.52),(.97,.78),(.80,.93),
             (.43,.992),(0,1),(-.43,.992),(-.80,.93),(-.97,.78),
             (-1.03,.52),(-1.035,.18),(-1,0)]
    for x,y,angle,w,h in stations:
        nx,ny=math.cos(math.radians(angle)),math.sin(math.radians(angle))
        ring=[]
        if ROLL_STUDY:
            # Support the forearm across the level run and begin its rise earlier.
            h += .010 * math.exp(-((y + .105) / .245) ** 2)
            h += .010 * math.exp(-((y - .108) / .100) ** 2)
        for radius,t in cross:
            z=.205+(h-.205)*t
            front=max(0,min(1,(-y-.12)/.20))
            # Sweep the tall end of the arm back while keeping its low nose
            # beside the cushion. The shape is common to both surfaces.
            turn=min(1,max(0,(z-.185)/.215))
            retreat=(.018 if ROLL_STUDY else .062)*front**2*turn*turn*(3-2*turn)
            # The lining wraps forward at both rear quarters. The centre
            # of the back retains its gentler lumbar bow.
            corner=math.exp(-((abs(x)-.203)/.060)**2)
            lining=.030*ny*corner*max(0,-radius)*(1-t**2)
            rake=.080*ny*(1-t)+lining
            # Round the end into the lining while preserving the lower flank
            # that controls how much cushion shows beside the near arm.
            crown = max(0, min(1, (z - .355) / .043))
            crown = crown ** 2 * (3 - 2 * crown)
            nose = front ** 2 * crown
            retreat -= .016 * nose * (.50 - .65 * radius)
            crest = max(0, min(1, (z - .380) / .020))
            retreat -= .007 * front * crest ** 2
            z += .002 * t ** 3 * math.exp(-((y - .086) / .087) ** 2)
            ring.append(len(vertices))
            width = radius * w + .004 * nose
            if ROLL_STUDY:
                width += .003 * math.exp(-((y-.18)/.11)**2) * t**3
                retreat += .002 * front**2 * max(0, 1-((z-.27)/.095)**2)**2
                if radius > 0 and .52 < t < 1:
                    z -= 1.2 * max(0, h-.43) * (1-t) * radius
            vertices.append((x + width * nx, y + radius*w*ny - rake + retreat, z))
        rings.append(ring)
    for a,b in zip(rings,rings[1:]):
        for j in range(len(cross)-1):
            faces.append((a[j],a[j+1],b[j+1],b[j]))
    # Small quad fans continue the curvature across the two round terminals.
    # Each inside face meets the seat deck at the same vertices.
    for ring in (rings[0],rings[-1]):
        for j in range(len(cross)//2):
            quad=(ring[j],ring[j+1],ring[-2-j],ring[-1-j])
            faces.append(tuple(dict.fromkeys(quad)))
    def vertex(co):
        vertices.append(tuple(co))
        return len(vertices)-1
    def strip(a,b):
        faces.extend((a[j],a[j+1],b[j+1],b[j]) for j in range(len(a)-1))
    # The seat deck fills the U in plan. The outer footprint and across-front
    # edge descend together, keeping the apron and arms a single closed mesh.
    rows=[]
    for i in range(len(right)):
        a,b=rings[i][-1],rings[-1-i][-1]
        v1,v2=Vector(vertices[a]),Vector(vertices[b])
        row=[a]
        for f in (.06,.19,.5,.81,.94):
            co=v1.lerp(v2,f)
            # The rail is recessed under the cushion, with a soft return into
            # either end. Its nearly level lower edge is visible in FRONT.
            co.y+=.002*(4*f*(1-f))**.65*max(0,(-co.y-.12)/.20)
            row.append(vertex(co))
        row.append(b)
        if rows: strip(rows[-1],row)
        rows.append(row)
    for a,b in zip(rows[-1],rows[-1][1:]):
        faces.append((a,b,rings[len(right)][-1]))
    boundary=[r[0] for r in rings]+list(reversed(rows[0]))
    last=boundary
    for z,scale in [(.195,1),(.156,.993),(.136,.987),
                    (.125,.979),(.121,.959),(.120,.88)]:
        row=[vertex((vertices[i][0]*scale,vertices[i][1]*scale,z)) for i in boundary]
        strip(last+[last[0]],row+[row[0]])
        last=row
    faces.append(tuple(last))
    return surface('Continuous arms, back and seat deck', vertices, faces, 3)


def pad(shell):
    from mathutils.bvhtree import BVHTree
    # Pattern the cheek against the actual finished inside arm at mid-height.
    # Front corners have their own tangent arcs; the rear follows the inner back.
    deps=bpy.context.evaluated_depsgraph_get()
    liner=BVHTree.FromObject(shell,deps)
    def inside(origin,axis):
        hit=liner.ray_cast(Vector(origin),Vector(axis))[0]
        if hit is None:
            raise ValueError(f'Missing inside upholstery at {origin}')
        return hit.dot(Vector(axis))-.001

    flank=[]
    for y in (-.286,-.25,-.18,-.10,-.02,.045,.078,.102):
        flank.append((inside((0,y,.28),(1,0,0)),y))
    back=[]
    for x in (.192,.183,.169,.14,.085,0):
        back.append((x,inside((x,-.03,.28),(0,1,0))))
    nose=flank[0][0]
    right=[(0,-.331),(.12,-.330),(.205,-.328),
           (nose-.025,-.325),(nose-.012,-.320),(nose-.004,-.311),
           (nose,-.299)]+flank+back
    outline=right+[(-x,y) for x,y in reversed(right[1:-1])]
    rings,vertices,faces=[],[],[]
    for scale,z in [(.67,.203),(.95,.203),(.989,.210),(1,.232),
                    (1,.285),(.993,.315),(.971,.338),(.91,.353),
                    (.76,.362),(.48,.366),(.21,.367)]:
        ring=[]
        for x,y in outline:
            ring.append(len(vertices))
            front_bow = .023 * max(0,min(1,(-y-.18)/.153))**2 if ROLL_STUDY else 0
            if ROLL_STUDY:
                # Keep the bottom seated on the rail as the upper cushion bows forward.
                rise = min(1,max(0,(z-.203)/.081))
                front_bow *= .16 + .84 * rise**2 * (3-2*rise)
            crown_lift = .011 * max(0,min(1,(z-.205)/.12)) if ROLL_STUDY else 0
            vertices.append((scale*x,-.082+scale*(y+.082) - front_bow,
                             z+crown_lift+.011*(1-(x/.28)**2)*math.exp(-((z-.341)/.028)**2)))
        rings.append(ring)
    size=len(outline)
    for lo,hi in zip(rings,rings[1:]):
        faces.extend((lo[j],lo[(j+1)%size],hi[(j+1)%size],hi[j]) for j in range(size))
    faces.extend((tuple(reversed(rings[0])),tuple(rings[-1])))
    return surface('Inset crowned seat',vertices,faces)


def feet():
    spec = json.loads((ASSETS/'furniture/furniture-model-spec.json').read_text())
    parts = next(m['components'] for m in spec['modules'] if m['moduleId']=='lounge-armchair')
    for part in parts:
        if part['primitive'] != 'tapered-round-leg':
            continue
        a,b = Vector(part['bottomCentre']), Vector(part['topCentre'])
        vertices,faces = [],[]
        for t, factor in [(0,.90),(.012,1),(.045,1),(.96,1),(1,.93)]:
            p = a.lerp(b,t)
            r = .5*factor*((1-t)*part['bottomWidth']+t*part['topWidth'])
            for i in range(24):
                angle = i*math.tau/24
                vertices.append((p.x+r*math.cos(angle),p.y+r*math.sin(angle),p.z))
        for i in range(4):
            for j in range(24):
                k = (j+1)%24
                faces.append((i*24+j,i*24+k,(i+1)*24+k,(i+1)*24+j))
        faces.extend((tuple(reversed(range(24))),tuple(range(96,120))))
        surface(part['partId'],vertices,faces,2)


shell=tub()
cushion=pad(shell)
if ROLL_STUDY:
    for obj in (shell, cushion):
        for vert in obj.data.vertices:
            vert.co.x *= 1 + .009 * min(1,max(0,(.20-vert.co.y)/.30))
            vert.co.y *= .986
        obj.data.update()
    bpy.context.view_layer.update()
check_seat_fit(shell, cushion)
feet()
scene.render.engine = 'CYCLES'
scene.cycles.samples = 24
scene.cycles.use_denoising = True
scene.render.resolution_x = scene.render.resolution_y = 860
scene.render.resolution_percentage = 100
scene.render.film_transparent = True
scene.world = bpy.data.worlds.new('Neutral studio')
scene.world.use_nodes=True
scene.world.node_tree.nodes['Background'].inputs[0].default_value=(.55,.55,.55,1)
scene.world.node_tree.nodes['Background'].inputs[1].default_value=.095
target = Vector((0,0,.345))
for pos,power,size in [((-1.9,-1.7,2.5),190,1.30),((2.4,-.6,2),48,1.7),((0,2.3,2.4),110,1.7)]:
    bpy.ops.object.light_add(type='AREA',location=pos)
    light = bpy.context.object
    light.data.energy,light.data.shape,light.data.size = power,'DISK',size
    light.rotation_euler=(target-light.location).to_track_quat('-Z','Y').to_euler()
CAPTURES.mkdir(parents=True, exist_ok=True)
cameras = {}
for name,(yaw,pitch,fov) in VIEWS.items():
    az,el=math.radians(yaw),math.radians(pitch)
    direction=Vector((math.sin(az)*math.cos(el),-math.cos(az)*math.cos(el),math.sin(el)))
    distance=.94/(2*math.tan(math.radians(fov)/2))
    bpy.ops.object.camera_add(location=target+direction*distance)
    camera=bpy.context.object
    camera.name = name.title()+' review'
    camera.data.angle=math.radians(fov)
    camera.rotation_euler=(math.pi/2-el,0,az)
    cameras[name]=camera
scene.camera=cameras['three-quarter']
scene.render.filepath='//armchair-white-model.png'
for screen in bpy.data.screens:
    for area in screen.areas:
        if area.type=='VIEW_3D':
            area.spaces.active.region_3d.view_perspective='CAMERA'
bpy.ops.object.select_all(action='DESELECT')
bpy.context.view_layer.objects.active=scene.objects['Continuous arms, back and seat deck']
bpy.context.preferences.filepaths.save_version=0
if ROLL_STUDY:
    import numpy as np
    sample = run_path(str(Path(__file__).with_name('check-armchair-white.py')))['sample_study']
    np.savez_compressed(CAPTURES/'samples.npz', **sample())
else:
    check_study()
filename = 'armchair-roll-study.blend' if ROLL_STUDY else 'armchair-white-model.blend'
bpy.ops.wm.save_as_mainfile(filepath=str(LOUNGE/filename))
for name,camera in cameras.items():
    scene.camera=camera
    scene.render.filepath=str(CAPTURES/(name+'.png'))
    bpy.ops.render.render(write_still=True)
