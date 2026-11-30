"""Build the editable metric arm study. Run with Blender in background mode."""
from pathlib import Path
import json
import math
import bpy
from mathutils import Vector
from bpy_extras.object_utils import world_to_camera_view

OUT = Path(__file__).resolve().parent
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.unit_settings.system = 'METRIC'
bpy.context.preferences.filepaths.save_version = 0


def material(name, rgb, metal=0.0):
    m = bpy.data.materials.new(name)
    m.diffuse_color = (*rgb, 1)
    m.use_nodes = True
    bs = m.node_tree.nodes.get('Principled BSDF')
    bs.inputs['Base Color'].default_value = (*rgb, 1)
    bs.inputs['Metallic'].default_value = metal
    bs.inputs['Roughness'].default_value = .35
    return m


ivory = material('Ceramic ivory', (.85, .80, .69), .17)
black = material('Graphite', (.026, .029, .033), .48)
inset = material('Anodized charcoal', (.075, .080, .082), .65)
steel = material('Satin steel', (.51, .50, .46), .82)
edge = material('Ground edge', (.82, .80, .76), .90)
lime = material('Chartreuse', (.39, .63, .012), .42)


def frame(name, parent=None, loc=(0, 0, 0)):
    obj = bpy.data.objects.new(name, None)
    scene.collection.objects.link(obj)
    obj.empty_display_size = .022
    obj.parent = parent
    obj.location = loc
    return obj


def finish(obj, name, parent, mat, radius):
    obj.name = name
    obj.parent = parent
    obj.data.materials.append(mat)
    if radius:
        mod = obj.modifiers.new('Machined edges', 'BEVEL')
        mod.width = radius
        mod.segments = 3
        obj.modifiers.new('Face normals', 'WEIGHTED_NORMAL')
    return obj


def profile(name, parent, points, width, mat, bevel=.002, y=0):
    n = len(points)
    verts = [(x, dy+y, z) for dy in [-width/2, width/2] for x,z in points]
    faces = [tuple(range(n)), tuple(reversed(range(n, 2*n)))]
    faces.extend(((i+1)%n, i, i+n, (i+1)%n+n) for i in range(n))
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    mesh.update()
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    # Profiles may be drawn clockwise or counterclockwise.
    import bmesh
    bm = bmesh.new()
    bm.from_mesh(mesh)
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    bm.to_mesh(mesh)
    bm.free()
    return finish(obj, name, parent, mat, bevel)


def pin(name, parent, xyz, radius, length, axis, mat):
    bpy.ops.mesh.primitive_cylinder_add(vertices=48, radius=radius, depth=length)
    obj = bpy.context.object
    obj.location = xyz
    obj.rotation_euler = {'x':(0,math.pi/2,0), 'y':(math.pi/2,0,0), 'z':(0,0,0)}[axis]
    for p in obj.data.polygons:
        p.use_smooth = len(p.vertices)==4
    return finish(obj, name, parent, mat, min(.0015, length/5))


def hub(parent, r):
    pin('Bearing housing', parent, (0,0,0), r, 1.6*r, 'y', black)
    for sign in [-1,1]:
        for offset,scale,mat in [(0,.74,inset),(.004,.55,lime),(.006,.50,black),(.008,.30,inset)]:
            pin('Bearing cover', parent, (0,sign*(.8*r+offset),0), r*scale,.003,'y',mat)
    for s in (-1,1):
        cap=[(-.86*r,.57*r),(-.57*r,.91*r),(.20*r,.99*r),(.59*r,.75*r),(.42*r,.59*r)]
        profile('Bearing cowl',parent,[(x,s*z) for x,z in cap],r*1.65,ivory)


robot = frame('Arm study')
parent = robot
offset = 0
lengths = (.411,.408,.381)
for i,(length, h) in enumerate(zip(lengths,(.052,.046,.042))):
    joint=frame(('Shoulder','Elbow','Forearm')[i],parent,(offset,0,0))
    hub(joint,h*1.22)
    # Side elevation, normalized by joint spacing and half-height.
    for name, outline, depth, mat in [
        ('Arm spine',[(.02,.48),(.12,.77),(.77,.54),(.98,.30),(.98,-.39),(.87,-.73),(.57,-.62),(.17,-.87),(.04,-.49)],1.41,black),
        ('Faceted shell',[(.12,.7),(.23,1),(.49,.94),(.74,.72),(.86,.53),(.91,.36),(.91,-.78),(.84,-.70),(.74,-.39),(.32,-.35),(.23,-.56),(.15,-.62),(.12,-.42)],1.68,ivory)]:
        profile(name,joint,[(u*length,v*h) for u,v in outline],depth*h,mat,.009)
    if i == 0:
        profile('Shoulder cheek',joint,[(-.061,.023),(-.035,.042),(-.017,.027),(-.023,.006),(-.021,-.011),(-.049,-.023),(-.063,-.008)],.010,ivory,.004,-.052)
        profile('Inspection inset',joint,[(.080,-.006),(.132,-.006),(.145,-.019),(.074,-.019)],.002,inset,.001,-.85*h)
    # Two narrow shell breaks and mirrored fasteners remain visible from either arm side.
    for side in [-1,1]:
        for u in [.19,.79]:
            pin('Countersunk link seat', joint,(u*length,side*.87*h,.015),.0045,.003,'y',inset)
            pin('Fastener core',joint,(u*length,side*(.87*h+.002),.015),.002,.002,'y',black)
    if i == 1:
        profile('Service hatch',joint,[(.20,.003),(.28,.003),(.28,-.014),(.20,-.014)],.0015,steel,.001,-.85*h)
    for u in [.16,.88]:
        pin('Shell screw',joint,(u*length,-.85*h,0),.0033,.003,'y',black)
    offset=length
    parent=joint

wrist=frame('Wrist roll',parent,(offset,0,0))
hub(wrist,.046)
pin('Wrist socket',wrist,(.027,0,0),.046,.062,'x',black)
pin('Socket flange',wrist,(.061,0,0),.046,.010,'x',steel)
pin('Socket bore',wrist,(.067,0,0),.023,.003,'x',black)
for i in range(8):
    a=i*math.tau/8
    pin('Recessed flange seat',wrist,(.067,.034*math.cos(a),.034*math.sin(a)),.004,.002,'x',inset)
mount=frame('Tool socket',wrist,(.066,0,0))
tool=frame('Detachable shears',mount)
for x,r,l,m in [(.008,.044,.016,steel),(.024,.042,.019,black),(.038,.042,.009,lime),(.061,.042,.038,black)]:
    pin('Coupler collar',tool,(x,0,0),r,l,'x',m)
for a in range(8):
    theta=a*math.tau/8
    pin('Flange bolt',tool,(.012,.044*math.cos(theta),.044*math.sin(theta)),.003,.004,'x',black)
profile('Shear gearbox',tool,[(.064,.029),(.092,.044),(.144,.038),(.174,.019),(.164,-.022),(.113,-.042),(.066,-.028)],.073,black,.006)
profile('Drive cover',tool,[(.09,.035),(.098,.048),(.144,.047),(.169,.035),(.166,.026),(.112,.026)],.067,ivory,.004)
for x,z,r in [(.091,0,.032),(.152,.001,.021)]:
    for dy,scale,m in [(-.036,1,black),(-.044,.72,lime if x<.1 else steel),(-.047,.56,inset),(-.050,.17,black)]:
        pin('Drive bearing',tool,(x,dy,z),r*scale,.006,'y',m)
pin('Drive cap',tool,(.082,0,.042),.027,.012,'z',lime)
pin('Drive lid',tool,(.082,0,.051),.024,.010,'z',black)
profile('Lower jaw',tool,[(.143,-.012),(.164,-.006),(.208,-.013),(.275,-.026),(.317,-.039),(.343,-.051),(.342,-.055),(.306,-.055),(.244,-.049),(.186,-.041),(.150,-.034)],.027,black,.003)
profile('Lower jaw insert',tool,[(.166,-.018),(.178,-.015),(.222,-.023),(.287,-.036),(.328,-.048),(.321,-.051),(.266,-.047),(.197,-.037),(.166,-.030)],.004,lime,.002,-.014)
blade=frame('Blade pivot',tool,(.152,0,.001))
profile('Moving upper blade',blade,[(-.013,.003),(-.002,.021),(.025,.035),(.055,.037),(.108,.031),(.152,.021),(.200,.004),(.203,.001),(.177,.001),(.108,.002),(.048,.002),(.009,-.006)],.009,steel,.001,y=-.01)
profile('Blade bevel',blade,[(.026,.005),(.088,.009),(.151,.009),(.203,.001),(.109,.002),(.049,.002)],.0008,edge,.0002,y=-.015)
profile('Blade linkage',blade,[(-.02,.018),(.006,.03),(.055,.03),(.069,.024),(.062,.012),(.011,.013)],.021,black,.003)
profile('Link inset',blade,[(.005,.022),(.015,.026),(.046,.025),(.048,.017),(.012,.017)],.002,lime,.001,-.012)

# Exposed service side of the shear gearbox and pivoted link.
for side in [-1,1]:
    for x,z,r in [(.091,0,.032),(.152,.001,.022)]:
        for offset,scale,m in [(.038,1,black),(.043,.81,lime if x<.1 else inset),(.046,.67,black),(.049,.25,steel)]:
            pin('Actuator journal',tool,(x,side*offset,z),r*scale,.004,'y',m)
    profile('Fixed jaw grip panel',tool,[(.164,-.018),(.175,-.010),(.213,-.016),(.284,-.027),(.330,-.046),(.331,-.050),(.322,-.053),(.260,-.046),(.190,-.037),(.164,-.029)],.0035,lime,.0025,side*.0155)
    for x in [.007,.049]:
        pin('Link pin',blade,(x,side*.014,.021),.005,.004,'y',inset)
for i in range(6):
    ang=i*math.tau/6
    pin('Drive lid recess',tool,(.082+.017*math.cos(ang),.017*math.sin(ang),.057),.003,.001,'z',inset)
bpy.context.view_layer.update()
assert abs((wrist.matrix_world.translation-robot.matrix_world.translation).length-1.2)<1e-5
assert tool.parent == mount and blade.parent == tool
bpy.ops.export_scene.gltf(filepath=str(OUT/'arm.glb'),export_format='GLB',export_yup=True,export_apply=True)
scene.render.engine='CYCLES'
scene.cycles.samples=10
scene.cycles.use_denoising=True
scene.render.film_transparent=True
scene.world=bpy.data.worlds.new('Studio')
scene.world.use_nodes=True
scene.world.node_tree.nodes['Background'].inputs[0].default_value=(.85,.85,.85,1)
scene.world.node_tree.nodes['Background'].inputs[1].default_value=.65
for loc,power,size in [((.25,-1,2),90,1.5),((1.8,1,1),65,1.1)]:
    bpy.ops.object.light_add(type='AREA',location=loc)
    lamp=bpy.context.object
    lamp.data.energy=power
    lamp.data.shape='DISK'
    lamp.data.size=size
    lamp.rotation_euler=(Vector((.9,0,0))-lamp.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add()
cam=bpy.context.object
cam.data.type='ORTHO'
cam.data.clip_start=.001
scene.camera=cam
scene.render.resolution_percentage=100
scene.render.image_settings.color_mode='RGBA'
def camera(target, direction, span, w,h):
    cam.location=Vector(target)+Vector(direction)
    cam.rotation_euler=(-Vector(direction)).to_track_quat('-Z','Y').to_euler()
    cam.data.ortho_scale=span
    scene.render.resolution_x,scene.render.resolution_y=w,h
    bpy.context.view_layer.update()

def render(name):
    scene.render.filepath=str(OUT/(name+'.png'))
    bpy.ops.render.render(write_still=True)

camera((.76,0,0),(0,-2,0),1.85,1400,340)
bpy.ops.wm.save_as_mainfile(filepath=str(OUT/'arm.blend'))
render('side')
camera((1.39,0,0),(.67,-1.65,.61),.54,1000,530)
render('wrist')
# Isolated arm, viewed from the selected reference direction.
for obj in tool.children_recursive:
    obj.hide_render=True
camera((.60,0,0),(.94,-1.40,.68),1.26,1000,560)
render('arm-oblique')
def pixels(obj, cap_depth):
    p=world_to_camera_view(scene,cam,obj.matrix_world @ Vector((0,-cap_depth,0)))
    return [p.x*1000,(1-p.y)*560]
(OUT/'registration.json').write_text(json.dumps([pixels(bpy.data.objects['Shoulder'],.059),pixels(wrist,.045)])+'\n')
