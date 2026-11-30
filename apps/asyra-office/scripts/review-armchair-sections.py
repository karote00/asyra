"""Render source-aligned chair views from the completed authoring file.

Run Blender background with lounge-upholstery.blend and this script. These are
review artifacts only: they never alter or replace canonical model geometry.
"""
import bpy
import json
import math
from pathlib import Path
from mathutils import Vector

ROOT = Path(__file__).resolve().parents[3]
OUTPUT = ROOT / 'assets/asyra-office/models/lounge-furnishings/review'
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = 16
scene.render.resolution_x = 720
scene.render.resolution_y = 720
scene.render.resolution_percentage = 100
scene.render.film_transparent = False
scene.world.color = (.5, .5, .5)
scene.view_settings.view_transform = 'Standard'
for obj in scene.objects:
    obj.hide_render = not any(c.name == 'lounge-armchair' for c in obj.users_collection)
for location,power,size in [((2,-3,4),180,4),((-3,-1,2),80,3),((0,3,3),120,3)]:
    bpy.ops.object.light_add(type='AREA',location=location)
    light=bpy.context.object
    light.data.energy=power
    light.data.shape='DISK'
    light.data.size=size
    light.rotation_euler=(Vector((0,0,.35))-light.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add()
camera=bpy.context.object
camera.data.type='ORTHO'
camera.data.ortho_scale=.88
scene.camera=camera
gray=bpy.data.materials.new('Review clay')
gray.diffuse_color=(.5,.5,.5,1)
gray.use_nodes=True
gray.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(.2,.2,.2,1)
gray.node_tree.nodes.get('Principled BSDF').inputs['Roughness'].default_value=.7
views={'front':(0,-3,.35),'right':(3,0,.35),'back':(0,3,.35),'top':(0,0,3),'three-quarter':(2,-3,1.8),'front-reference':(0,-1.9,.60),'right-reference':(3,-.20,.76)}
review = json.loads((OUTPUT.parent/'armchair-review-camera.json').read_text())
azimuth = math.radians(review['azimuthDegreesFromFront'])
elevation = math.radians(review['elevationDegrees'])
views['three-quarter-reference'] = (3*math.sin(azimuth), -3*math.cos(azimuth), .35+3*math.tan(elevation))
# Use the same photo elevations and perspective distances for the two
# lateral cloth ridges and the visible fore/aft foot separation.
for name,key,yaw in [('front-reference','front',0),('right-reference','side',review['side']['azimuthDegreesFromFront']),('back','back',180)]:
    distance=.94/(2*math.tan(math.radians(review[key]['verticalFov'])/2))
    pitch = math.radians(review[key]['elevationDegrees'])
    yaw = math.radians(yaw)
    views[name] = (distance*math.sin(yaw)*math.cos(pitch),-distance*math.cos(yaw)*math.cos(pitch),.35+distance*math.sin(pitch))
for name,position in views.items():
    camera.data.type='PERSP' if name in ('front-reference','right-reference','back') else 'ORTHO'
    camera.data.lens=36*(Vector(position)-Vector((0,0,.35))).length/.94
    camera.data.ortho_scale=1.05 if name.startswith('three-quarter') else .88
    camera.location=position
    camera.rotation_euler=(Vector((0,0,.35))-camera.location).to_track_quat('-Z','Y').to_euler()
    for mode in ['clay','color']:
        scene.view_layers[0].material_override=gray if mode=='clay' else None
        scene.render.filepath=str(OUTPUT/f'armchair-{name}-{mode}.png')
        bpy.ops.render.render(write_still=True)
        if name=='three-quarter' and mode=='color':
            bpy.data.images['Render Result'].save_render(str(OUTPUT/'lounge-armchair-model-review.png'))
print('Rendered orthographic, oblique and reference-camera chair review views.')


# Show projection-aware landmarks beside an approximate centre-plane profile.
# Neither curve is a calibrated projection of the source photograph.
import base64
mesh=json.loads((ROOT/'apps/asyra-office/src/assets/generated/lounge-upholstery.json').read_text())['assets']['lounge-armchair'][0]['mesh']
points=mesh['positions']
triangles=[[points[v*3:v*3+3] for v in mesh['indices'][i:i+3]] for i in range(0,len(mesh['indices']),3)]
upper,lower=[],[]
for i in range(121):
    y=(-.302+i*.604/120)*.65/.61
    hits=[]
    for tri in triangles:
        for a,b in zip(tri,tri[1:]+tri[:1]):
            if (a[1]-y)*(b[1]-y)<0:
                hits.append(a[2]+(y-a[1])/(b[1]-a[1])*(b[2]-a[2]))
    if hits:
        x=494+(y+.325)*419/.65-480
        upper.append((x,453-max(hits)*426/.69))
        lower.append((x,453-min(hits)*426/.69))
path=' '.join(f'{x:.2f},{y:.2f}' for x,y in upper)
landmarks=[(575,165,193),(630,160,187),(685,146,177),(740,106,149),(795,51,89),(850,29,42)]
far=' '.join(f'{x-480},{a}' for x,a,b in landmarks)
near=' '.join(f'{x-480},{b}' for x,a,b in landmarks)
mean=' '.join(f'{x-480},{(a+b)/2}' for x,a,b in landmarks)
reference=base64.b64encode((ROOT/'assets/asyra-office/models/furniture/source/side-source-reset/five-views-v3-wider.png').read_bytes()).decode()
svg=f"""<svg xmlns="http://www.w3.org/2000/svg" width="920" height="520" viewBox="0 0 920 520">
<rect width="920" height="520" fill="white"/>
<defs><image id="reference" width="1374" height="1145" href="data:image/png;base64,{reference}"/></defs>
<text x="20" y="24" font-family="sans-serif" font-size="17">Side reference - far / near crowns</text>
<text x="480" y="24" font-family="sans-serif" font-size="17">Centre-plane estimate / exported profile</text>
<svg x="0" y="36" width="450" height="460" viewBox="480 0 450 460"><use href="#reference"/><polyline points="{far}" transform="translate(480,0)" fill="none" stroke="#007e91" stroke-width="2"/><polyline points="{near}" transform="translate(480,0)" fill="none" stroke="#a444a0" stroke-width="2"/></svg>
<svg x="460" y="36" width="450" height="460" viewBox="0 0 450 460">
<polyline points="{mean}" fill="none" stroke="#a444a0" stroke-width="3" stroke-dasharray="5 4"/><polyline points="{path}" fill="none" stroke="#007e91" stroke-width="2"/></svg>
<text x="20" y="512" font-family="sans-serif" font-size="12">Dashed: mean of near/far landmarks. Solid: world-height profile. Approximate depth mapping; allow 25 mm projection uncertainty.</text>
</svg>"""
(OUTPUT/'armchair-side-overlay.svg').write_text(svg)
