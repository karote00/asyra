"""Author lounge upholstery in background Blender; export named, closed mesh parts.

Run from any directory with Blender --background --factory-startup --python.
The app consumes the exported artifact only, never this construction recipe.
"""
import bpy
import bmesh
import hashlib
import json
import math
import numpy as np
from pathlib import Path
from mathutils import Vector, Matrix

ROOT = Path(__file__).resolve().parents[3]
FURNITURE = ROOT / 'assets/asyra-office/models/furniture/furniture-model-spec.json'
TEXTILES = ROOT / 'assets/asyra-office/models/textiles/textiles-model-spec.json'
OUTPUT = ROOT / 'apps/asyra-office/src/assets/generated/lounge-upholstery.json'
AUTHORING = ROOT / 'assets/asyra-office/models/lounge-furnishings'
source = json.loads(FURNITURE.read_text())
textiles = json.loads(TEXTILES.read_text())
modules = {m['moduleId']: m for m in source['modules']}
pillow = next(m for m in textiles['modules'] if m['moduleId'] == 'throw-pillow')
bpy.ops.object.select_all(action='SELECT')
bpy.ops.object.delete(use_global=False)


def active(obj):
    bpy.ops.object.select_all(action='DESELECT')
    obj.select_set(True)
    bpy.context.view_layer.objects.active = obj


def apply(obj, modifier):
    active(obj)
    bpy.ops.object.modifier_apply(modifier=modifier.name)


def make_mesh(name, vertices, faces):
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=list(bm.faces))
    bm.to_mesh(mesh)
    bm.free()
    obj = bpy.data.objects.new(name, mesh)
    bpy.context.collection.objects.link(obj)
    return obj


def bevel(obj, radius, segments=7):
    modifier = obj.modifiers.new('Upholstery edge profile', 'BEVEL')
    modifier.width = radius
    modifier.segments = segments
    apply(obj, modifier)


def rounded_component(c):
    bpy.ops.mesh.primitive_cube_add(size=1)
    obj = bpy.context.object
    obj.name = c['partId']
    obj.dimensions = c['size']
    bpy.ops.object.transform_apply(location=False, rotation=False, scale=True)
    bevel(obj, c['radius'])
    if 'wrapDepth' in c:
        subdivision = obj.modifiers.new('Backrest curvature samples', 'SUBSURF')
        subdivision.subdivision_type = 'SIMPLE'
        subdivision.levels = 1
        apply(obj, subdivision)
        for point in obj.data.vertices:
            u = point.co.x / (c['size'][0] / 2)
            v = (point.co.z / c['size'][2]) + .5
            point.co.y -= c['wrapDepth'] * u * u
            point.co.x *= 1 - c['upperWidthReduction'] * v * v
    obj.rotation_euler.x = math.radians(c.get('rotationXDegrees', 0))
    obj.location = c['centre']
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if 'topHeight' in c:
        offset = c['topHeight'] - max(point.co.z for point in obj.data.vertices)
        for point in obj.data.vertices:
            point.co.z += offset
    return obj


def foot(c):
    # Horizontal end sections give splayed feet real planar floor contacts.
    a, b = Vector(c['bottomCentre']), Vector(c['topCentre'])
    n = 32
    vertices = [tuple(centre + Vector((radius*math.cos(i*2*math.pi/n), radius*math.sin(i*2*math.pi/n), 0)))
        for centre,radius in [(a,c['bottomWidth']/2),(b,c['topWidth']/2)] for i in range(n)]
    faces = [list(range(n-1,-1,-1)),list(range(n,2*n))]
    faces += [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    obj=make_mesh(c['partId'],vertices,faces)
    bevel(obj,c['radius'],3)
    return obj


def bezier(points, t):
    p = [Vector(v) for v in points]
    while len(p) > 1:
        p = [a*(1-t)+b*t for a,b in zip(p,p[1:])]
    return p[0]


def arm(c):
    outline = [bezier(curve, i/16) for curve in c['outlineControlYZ'] for i in range(16)]
    n = len(outline)
    vertices = [(c['centreX']+side*c['thickness']/2,p.x,p.y) for side in [-1,1] for p in outline]
    faces = [list(range(n-1,-1,-1)),list(range(n,2*n))]
    faces += [(i,(i+1)%n,(i+1)%n+n,i+n) for i in range(n)]
    obj = make_mesh(c['partId'], vertices, faces)
    active(obj)
    obj.data.remesh_voxel_size = .003
    bpy.ops.object.voxel_remesh()
    smooth = obj.modifiers.new('Upholstery relaxation', 'SMOOTH')
    smooth.factor = .8
    smooth.iterations = 25
    apply(obj, smooth)
    obj.data.calc_loop_triangles()
    decimate = obj.modifiers.new('Master topology', 'DECIMATE')
    decimate.ratio = min(1, 5800/len(obj.data.loop_triangles))
    apply(obj, decimate)
    for p in obj.data.vertices:
        t = max(0,min(1,(p.co.z-c['taperStartZ'])/(c['taperEndZ']-c['taperStartZ'])))
        p.co.x -= (-1 if c['centreX']<0 else 1)*c['taperX']*t*t*(3-2*t)
    return obj


def inflate_membrane(verts, faces, count, boundary):
    # Solve the pressure membrane on its actual XZ domain. Constant-radius
    # inflation instead repeats the square outline's derivative changes as X ridges.
    xy = np.array([(p[0], p[2]) for p in verts[:count]], dtype=float)
    rows, columns, weights = [], [], []
    rhs = np.zeros(count)
    for tri in faces[:len(faces)//2]:
        a, b, c = tri
        q = xy[list(tri)]
        twice_area = abs(float(np.linalg.det(np.stack((q[1]-q[0], q[2]-q[0])))))
        for vertex in tri:
            rhs[vertex] += twice_area / 6
        for left, right, opposite in [(a,b,c),(b,c,a),(c,a,b)]:
            cot = float(np.dot(xy[left]-xy[opposite], xy[right]-xy[opposite])) / twice_area / 2
            rows.extend((left,right)); columns.extend((right,left)); weights.extend((cot,cot))
    rows, columns, weights = np.array(rows), np.array(columns), np.array(weights)
    diagonal = np.bincount(rows, weights=weights, minlength=count)
    free = np.ones(count, dtype=bool)
    free[boundary] = False
    def multiply(value):
        result = diagonal * value - np.bincount(rows, weights=weights*value[columns], minlength=count)
        result[~free] = 0
        return result
    rhs[~free] = 0
    value = np.zeros(count)
    residual = rhs.copy()
    direction = residual.copy()
    squared = float(np.dot(residual,residual))
    for iteration in range(2000):
        product = multiply(direction)
        step = squared / float(np.dot(direction,product))
        value += step * direction
        residual -= step * product
        following = float(np.dot(residual,residual))
        if following < 1e-24: break
        direction = residual + (following/squared) * direction
        squared = following
    else:
        raise RuntimeError('Pillow membrane failed to converge')
    value = np.sqrt(np.maximum(value,0)/value.max()) * .055
    # Preserve exact reflection symmetry independently of triangulation diagonals.
    groups = {}
    for i,(x,z) in enumerate(xy):
        key=(round(abs(x),8),round(abs(z-.16),8))
        groups.setdefault(key,[]).append(i)
    lookup={}
    for ids in groups.values():
        height=float(np.mean(value[ids]))
        for i in ids: lookup[(round(xy[i,0],8),round(xy[i,1],8))]=height
    for i,(x,y,z) in enumerate(verts):
        verts[i]=(x, 0 if y==0 else math.copysign(lookup[(round(x,8),round(z,8))],y), z)


def pillow_surface(intervals, radial, name):
    g = pillow['geometry']
    outline = [bezier(curve, i/n) for curve,n in zip(g['outlineCubicSegments'],intervals) for i in range(n)]
    verts, faces, seam = [], [], []
    for side in [-1,1]:
        centre = len(verts)
        verts.append((0,side*.055,.16))
        previous = []
        for j in range(1,radial+1):
            a = j*math.pi/(2*radial)
            radius = math.sin(a)
            y = 0 if j==radial else side*.055*math.cos(a)
            if j==radial and seam:
                row=seam
            else:
                row=list(range(len(verts),len(verts)+len(outline)))
                verts += [(radius*p.x,y,.16+radius*p.y) for p in outline]
            for i in range(len(row)):
                k=(i+1)%len(row)
                triangles=[(centre,row[i],row[k])] if j==1 else [(previous[i],row[i],row[k]),(previous[i],row[k],previous[k])]
                faces += [tuple(reversed(tri)) if side==-1 else tri for tri in triangles]
            if j==radial: seam=row
            previous=row
    inflate_membrane(verts, faces, 1+radial*len(outline), seam)
    return make_mesh(name, verts, faces)


def assign_material(obj, color, roughness):
    name=f'{color:06x}'
    material=bpy.data.materials.get(name) or bpy.data.materials.new(name)
    material.use_nodes=True
    shader=material.node_tree.nodes.get('Principled BSDF')
    srgb=[((color>>shift)&255)/255 for shift in [16,8,0]]
    linear=[v/12.92 if v<=.04045 else ((v+.055)/1.055)**2.4 for v in srgb]
    shader.inputs['Base Color'].default_value=(*linear,1)
    shader.inputs['Roughness'].default_value=roughness
    obj.data.materials.append(material)


def export(obj):
    for face in obj.data.polygons:
        face.use_smooth = True
    obj.data.update()
    obj.data.calc_loop_triangles()
    bm = bmesh.new()
    bm.from_mesh(obj.data)
    if not all(edge.is_manifold for edge in bm.edges):
        raise RuntimeError(f'Open upholstery surface: {obj.name}')
    bm.free()
    active(obj)
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(66), island_margin=.01)
    bpy.ops.object.mode_set(mode='OBJECT')
    obj.data.calc_loop_triangles()
    uv = obj.data.uv_layers.active.data
    positions, normals, uvs, indices, vertices = [], [], [], [], {}
    for triangle in obj.data.loop_triangles:
        for loop_id in triangle.loops:
            vertex_id = obj.data.loops[loop_id].vertex_index
            point = obj.data.vertices[vertex_id]
            texcoord = tuple(round(v,9) for v in uv[loop_id].uv)
            key = (vertex_id, texcoord)
            if key not in vertices:
                vertices[key] = len(positions)//3
                positions.extend(round(v,9) for v in point.co)
                normals.extend(round(v,9) for v in point.normal)
                uvs.extend(texcoord)
            indices.append(vertices[key])
    return {'positions':positions,'indices':indices,'normals':normals,'uvs':uvs}



result = {'generator':'Blender background', 'blenderVersion':bpy.app.version_string,
    'sourceSha256':hashlib.sha256(FURNITURE.read_bytes()+TEXTILES.read_bytes()+Path(__file__).read_bytes()).hexdigest(), 'assets':{}}
for asset_id in ['two-seat-sofa','lounge-armchair']:
    collection = bpy.data.collections.new(asset_id)
    bpy.context.scene.collection.children.link(collection)
    parts=[]
    for c in modules[asset_id]['components']:
        shape=c['primitive']
        if shape=='rounded-box': obj=rounded_component(c)
        elif shape=='tapered-round-leg': obj=foot(c)
        elif shape=='upholstered-profile-panel': obj=arm(c)
        else: raise ValueError(shape)
        for col in list(obj.users_collection): col.objects.unlink(obj)
        collection.objects.link(obj)
        material=source['materials'][c['material']]
        assign_material(obj,int(material['baseColorSRGB'][1:],16),material['roughness'])
        mesh=export(obj)
        parts.append({'id':c['partId'],'mesh':mesh,
            'color':int(material['baseColorSRGB'][1:],16),'roughness':material['roughness'],
            'material':'wood' if c['material']=='dark-wood' else 'fabric'})
    result['assets'][asset_id]=parts
    print(asset_id, 'triangles', sum(len(p['mesh']['indices'])//3 for p in parts))

near=pillow_surface(pillow['geometry']['outlineIntervals'],pillow['geometry']['radialIntervals'],'throw-pillow')
tier=pillow['lod']['tiers'][2]
far=pillow_surface(tier['outlineIntervals'],tier['radialIntervals'],'throw-pillow-distant')
assign_material(near,0xd4ac57,.93)
result['assets']['throw-pillow']=[{'id':'pillow','mesh':export(near),'color':0xd4ac57,
    'roughness':.93,'material':'fabric','distant':{'mesh':export(far),'maxError':tier['maxSurfaceError']}}]
bpy.data.objects.remove(far, do_unlink=True)
OUTPUT.write_text(json.dumps(result,separators=(',',':'))+'\n')
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(AUTHORING/'lounge-upholstery.blend'))
print('Exported',OUTPUT.relative_to(ROOT))


# Optional individual review views are derived evidence, never replacement references.
import sys
if '--render-review' in sys.argv:
    scene=bpy.context.scene
    scene.render.engine='CYCLES'
    scene.cycles.samples=24
    scene.render.resolution_x=768
    scene.render.resolution_y=768
    scene.render.resolution_percentage=100
    scene.world.color=(.65,.65,.65)
    scene.view_settings.view_transform='Standard'
    bpy.ops.object.camera_add()
    camera=bpy.context.object
    camera.data.type='ORTHO'
    scene.camera=camera
    for location,power,size in [((2,-3,4),450,4),((-3,-1,2),200,3),((0,3,3),250,3)]:
        bpy.ops.object.light_add(type='AREA',location=location)
        lamp=bpy.context.object
        lamp.data.energy=power
        lamp.data.shape='DISK'
        lamp.data.size=size
        lamp.rotation_euler=(Vector((0,0,.3))-lamp.location).to_track_quat('-Z','Y').to_euler()
    bpy.ops.mesh.primitive_plane_add(size=200,location=(0,0,-.001))
    plane=bpy.context.object
    assign_material(plane,0xe9e5dd,.8)
    for key,scale,height in [('two-seat-sofa',1.85,.35),('lounge-armchair',1.05,.35),('throw-pillow',.45,.16)]:
        for collection in [bpy.data.collections.get('two-seat-sofa'),bpy.data.collections.get('lounge-armchair')]:
            collection.hide_render=collection.name!=key
        near.hide_render=key!='throw-pillow'
        camera.location=(2,-3,1.8)
        camera.rotation_euler=(Vector((0,0,height))-camera.location).to_track_quat('-Z','Y').to_euler()
        camera.data.ortho_scale=scale
        scene.render.filepath=str(AUTHORING/'review'/f'{key}-model-review.png')
        bpy.ops.render.render(write_still=True)
