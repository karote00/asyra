"""Isolated Office rebuild study. Run in background Blender with factory startup."""
from pathlib import Path
from math import cos, radians, sin
import sys
import bpy
import bmesh
from mathutils import Vector

out = Path(__file__).resolve().parent
round_arm = '--round-arm' in sys.argv
output_dir = out / 'round-arm' if round_arm else out
output_dir.mkdir(exist_ok=True)
original = out.parents[1] / 'lounge-upholstery.blend'
bpy.ops.wm.read_factory_settings(use_empty=True)
with bpy.data.libraries.load(str(original), link=False) as (available, requested):
    assert 'lounge-armchair' in available.collections
    requested.collections = ['lounge-armchair']
chair = requested.collections[0]
scene = bpy.context.scene
scene.collection.children.link(chair)
old_shell, = [obj for obj in chair.objects if obj.name == 'shell']
assert len(chair.objects) == 6

# Right-hand control stations, from the arm nose around the back to its centre.
# Each has outer/inner rim XY, outer/inner lower XY, crown Z and base Z (metres).
stations = [
    ((.320,-.305),(.306,-.305),(.322,-.305),(.306,-.305),.342,.168),
    ((.342,-.302),(.284,-.302),(.344,-.302),(.284,-.302),.384,.142),
    ((.353,-.287),(.270,-.287),(.355,-.287),(.266,-.287),.405,.131),
    ((.353,-.245),(.265,-.245),(.357,-.245),(.266,-.245),.426,.130),
    ((.345,-.155),(.260,-.155),(.355,-.155),(.266,-.155),.430,.130),
    ((.333,-.060),(.252,-.060),(.351,-.060),(.264,-.060),.443,.130),
    ((.320, .025),(.245, .018),(.344, .026),(.262, .020),.480,.130),
    ((.302, .105),(.235, .088),(.337, .104),(.260, .087),.561,.130),
    ((.284, .182),(.219, .145),(.327, .172),(.250, .122),.638,.130),
    ((.264, .242),(.204, .185),(.314, .210),(.235, .125),.675,.130),
    ((.225, .286),(.179, .214),(.282, .240),(.202, .128),.685,.130),
    ((.165, .299),(.135, .234),(.196, .254),(.148, .133),.689,.130),
    ((.075, .304),(.064, .244),(.087, .258),(.066, .136),.690,.130),
    ((0, .305),(0, .246),(0, .260),(0, .137),.690,.130),
]
# Cross-section: crowned rim, soft interior, rolled underside, full outer wall.
# Keeping the same loops around both corners gives the inner back one surface.
profile = [
    (.06,.965),(.20,.995),(.50,1.014),(.81,.995),(.96,.964),
    (1.02,.91),(1.045,.79),(1.04,.57),(1.02,.33),(1.0,.14),
    (.97,.045),(.88,.01),(.65,0),(.30,0),(.10,.01),(.025,.045),
    (0,.12),(-.018,.37),(-.025,.69),(-.01,.88),
]
if round_arm:
    # A half ellipse in plan: the end narrows over the whole radius of the arm.
    # Vary its vertical extent as well so the tip rolls into the foot and crown.
    nose = []
    for degrees in (2, 13, 28, 45, 63, 79, 90):
        angle = radians(degrees)
        width = .0455 * sin(angle)
        y = -.253 - .055 * cos(angle)
        outer = (.310 + width, y)
        inner = (.310 - width, y)
        crown = .347 + .080 * sin(angle)
        foot = .130 + .047 * (1 - sin(angle))
        nose.append((outer, inner, outer, inner, crown, foot))
    stations = nose + stations[4:]

left = [(*[(-p[0],p[1]) for p in row[:4]], *row[4:]) for row in stations[-2::-1]]
verts = []
rows = stations + left
def shell_section(rim_y, depth, width):
    if not round_arm:
        return profile
    # Physical rim depth follows the side profile; the outside rolls in just
    # below the rim, then swells into the broader side panel. Fade at the back.
    side = min(1., max(0., (.248 - rim_y) / .065))
    side = side * side * (3 - 2 * side)
    nose_turn = max(0., min(1., (-.242 - rim_y) / .066))
    depth_below_top = .028 + .084 * nose_turn ** 3
    crease = 1 - depth_below_top / depth
    round_edge = []
    for neutral_x, neutral_z, offset, dz in [
        (-.022,.63, -.0002,-.028),
        (-.025,.69, -.0005,-.013),
        (-.024,.75, -.0002,-.005),
        (-.022,.80,  .0007, .000),
        (-.020,.84, -.0001, .004),
        (-.010,.88, -.0013, .010),
    ]:
        scaled_offset = offset / max(width, .040)
        across = neutral_x + side * scaled_offset
        height = neutral_z + side * (crease + dz / depth - neutral_z)
        round_edge.append((across, height))
    # Reserve space below and above the crease even at the short nose and
    # tall back. This keeps the control loops from crossing on the outer face.
    bottom_anchor = min(.37, round_edge[0][1] * .72)
    top_anchor = max(.965, (1 + round_edge[-1][1]) / 2)
    return [(profile[0][0], top_anchor)] + profile[1:-3] + [(-.018, bottom_anchor)] + round_edge

for outer, inner, foot_outer, foot_inner, top, bottom in rows:
    section = shell_section(outer[1], top - bottom, (Vector(inner)-Vector(outer)).length)
    for across, height in section:
        low = Vector(foot_outer).lerp(Vector(foot_inner), across)
        rim = Vector(outer).lerp(Vector(inner), across)
        # Lean the side/back surfaces from their planted lower edges to the rim.
        # The lower interior remains adjacent to the independent cushion.
        # Avoid a discontinuity beneath the rolled edge.
        interior = min(1,max(0, across))
        blend = height*(1-interior) + max(0,(height-.37)/.63)*interior
        point = low.lerp(rim,blend)
        verts.append((*point,bottom+(top-bottom)*height))
count = len(verts) // len(rows)
faces = [(i*count+j,i*count+(j+1)%count,(i+1)*count+(j+1)%count,(i+1)*count+j)
         for i in range(len(rows)-1) for j in range(count)]
faces += [tuple(reversed(range(count))),tuple(range(len(verts)-count,len(verts)))]
mesh = bpy.data.meshes.new('Continuous upholstery cage')
mesh.from_pydata(verts,[],faces)
bm = bmesh.new()
bm.from_mesh(mesh)
bmesh.ops.recalc_face_normals(bm,faces=list(bm.faces))
assert all(e.is_manifold for e in bm.edges)
bm.to_mesh(mesh)
bm.free()
model = bpy.data.objects.new('Continuous shell study',mesh)
scene.collection.objects.link(model)
subdivision = model.modifiers.new('Upholstery smoothing','SUBSURF')
subdivision.levels = subdivision.render_levels = 3
for face in mesh.polygons:
    face.use_smooth = True

# Seat support is a separate block for this shape study.
bpy.ops.mesh.primitive_cube_add(size=1,location=(0,-.0525,.1825))
support = bpy.context.object
support.name = 'Seat support'
support.dimensions = (.60,.48,.105)
bpy.ops.object.transform_apply(location=False,rotation=False,scale=True)
bevel = support.modifiers.new('Rounded edge','BEVEL')
bevel.width, bevel.segments = .028, 8
support.modifiers.new('Face normals','WEIGHTED_NORMAL')

clay = bpy.data.materials.new('Neutral clay')
clay.diffuse_color=(.44,.44,.44,1)
clay.use_nodes=True
clay.node_tree.nodes.get('Principled BSDF').inputs['Base Color'].default_value=(.30,.30,.30,1)
for obj in [model,support,*chair.objects]:
    obj.data.materials.clear()
    obj.data.materials.append(clay)
scene.world=bpy.data.worlds.new('Studio')
scene.world.color=(.45,.45,.45)
target=Vector((0,0,.34))
for location,power,size in [((1,-2,3),145,2.1),((-2,-1,1),55,1.9),((0,2,2),80,1.8)]:
    bpy.ops.object.light_add(type='AREA',location=location)
    light=bpy.context.object
    light.data.energy,light.data.size=power,size
    light.rotation_euler=(target-light.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add()
camera=bpy.context.object
scene.camera=camera
camera.data.type='ORTHO'
camera.data.ortho_scale=.94
scene.render.engine='CYCLES'
scene.cycles.samples=20
scene.render.resolution_x=scene.render.resolution_y=740
scene.render.resolution_percentage=100
for angle,pos in [('top',(0,0,3)),('oblique',(2.6,-3,1.22))]:
    camera.location=pos
    camera.rotation_euler=(target-camera.location).to_track_quat('-Z','Y').to_euler()
    for variant in (['study'] if round_arm else ['existing','study']):
        old_shell.hide_render=variant=='study'
        model.hide_render=support.hide_render=variant=='existing'
        scene.render.filepath=str(output_dir/f'{angle}-{variant}.png')
        bpy.ops.render.render(write_still=True)
bpy.data.objects.remove(old_shell,do_unlink=True)
bpy.context.preferences.filepaths.save_version=0
bpy.ops.wm.save_as_mainfile(filepath=str(output_dir/'continuous-shell.blend'))
