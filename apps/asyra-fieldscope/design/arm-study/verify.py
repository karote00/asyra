"""Check the saved Blender and glTF assemblies in a clean Blender process."""
from pathlib import Path
import bpy
from mathutils import Vector

folder = Path(__file__).resolve().parent
for ext in ('blend','glb'):
    if ext == 'blend':
        bpy.ops.wm.open_mainfile(filepath=str(folder/'arm.blend'))
    else:
        bpy.ops.wm.read_factory_settings(use_empty=True)
        bpy.ops.import_scene.gltf(filepath=str(folder/'arm.glb'))
    obj=bpy.data.objects
    chain=[obj[name] for name in ('Shoulder','Elbow','Forearm','Wrist roll')]
    socket, tool, pivot = [obj[name] for name in ('Tool socket','Detachable shears','Blade pivot')]
    assert all(b.parent == a for a,b in zip(chain,chain[1:]))
    assert socket.parent == chain[-1] and tool.parent == socket and pivot.parent == tool
    def origin(o):
        return o.matrix_world.translation.copy()
    def vertex(o):
        return o.matrix_world @ o.data.vertices[0].co
    def update():
        bpy.context.view_layer.update()
    update()
    assert abs(sum((origin(a)-origin(b)).length for a,b in zip(chain,chain[1:]))-1.2)<1e-5
    start=origin(tool)
    chain[1].rotation_mode='XYZ'
    chain[1].rotation_euler.y += .3
    update()
    assert (origin(tool)-start).length>.10
    jaw=obj['Lower jaw']
    blade=obj['Moving upper blade']
    a,b=vertex(jaw),vertex(blade)
    pivot.rotation_mode='XYZ'
    pivot.rotation_euler.y += .25
    update()
    assert (a-vertex(jaw)).length<1e-6 and (b-vertex(blade)).length>1e-4
    pose=tool.matrix_world.copy()
    tool.parent=None
    tool.matrix_world=pose
    update()
    start=origin(tool)
    chain[0].rotation_mode='XYZ'
    chain[0].rotation_euler.y += .4
    update()
    assert (origin(tool)-start).length<1e-5 and (origin(socket)-start).length>.1
    print(f'{ext}: passed chain length, elbow motion, blade motion and detachment')
