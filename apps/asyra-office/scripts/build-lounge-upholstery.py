"""Author lounge upholstery in background Blender; export named, closed mesh parts.

Run from any directory with Blender --background --factory-startup --python.
The app consumes the exported artifact only, never this construction recipe.
"""
import bpy
import bmesh
import base64
import hashlib
import json
import math
import numpy as np
from pathlib import Path
from mathutils import Vector, Matrix
from mathutils.bvhtree import BVHTree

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
    if 'rearTopRise' in c:
        subdivision = obj.modifiers.new('Longitudinal arm rise samples', 'SUBSURF')
        subdivision.subdivision_type = 'SIMPLE'
        subdivision.levels = 1
        apply(obj, subdivision)
        for point in obj.data.vertices:
            along = point.co.y / c['size'][1] + .5
            height = point.co.z / c['size'][2] + .5
            point.co.z += c['rearTopRise'] * along * height * height
    if 'wrapDepth' in c:
        subdivision = obj.modifiers.new('Backrest curvature samples', 'SUBSURF')
        subdivision.subdivision_type = 'SIMPLE'
        subdivision.levels = 1
        apply(obj, subdivision)
        for point in obj.data.vertices:
            u = point.co.x / (c['size'][0] / 2)
            v = (point.co.z / c['size'][2]) + .5
            inner_weight = .5 - point.co.y / c['size'][1]
            point.co.y -= c['wrapDepth'] * u * u * inner_weight
            point.co.y -= c['rearTopReturn'] * v ** 4 * (1 - inner_weight)
            point.co.x *= 1 - c['upperWidthReduction'] * v * v
    if 'crownHeight' in c:
        grid=obj.modifiers.new('Cushion crown samples','SUBSURF')
        grid.subdivision_type='SIMPLE'
        grid.levels=3
        apply(obj,grid)
        for point in obj.data.vertices:
            x,y,z=point.co
            u=x/(c['size'][0]/2)
            v=y/(c['size'][1]/2)
            upper=max(0,z/(c['size'][2]/2))
            point.co.z+=c['crownHeight']*max(0,1-u*u)*max(0,1-v*v)*upper
        obj.data.calc_loop_triangles()
        reduce=obj.modifiers.new('Cushion topology','DECIMATE')
        reduce.ratio=min(1,2200/len(obj.data.loop_triangles))
        apply(obj,reduce)
    if 'rearWidthReduction' in c:
        for point in obj.data.vertices:
            depth = point.co.y / c['size'][1] + .5
            point.co.x *= 1 - c['rearWidthReduction'] * max(0, min(1, depth))
    obj.rotation_euler.x = math.radians(c.get('rotationXDegrees', 0))
    obj.location = c['centre']
    bpy.ops.object.transform_apply(location=True, rotation=True, scale=True)
    if 'topHeight' in c:
        offset = c['topHeight'] - max(point.co.z for point in obj.data.vertices)
        for point in obj.data.vertices:
            point.co.z += offset
    return obj


def foot(c, depth_scale=1):
    # Horizontal end sections give splayed feet real planar floor contacts.
    a, b = Vector(c['bottomCentre']), Vector(c['topCentre'])
    a.y *= depth_scale
    b.y *= depth_scale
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


def closed_loft(name, rings):
    size=len(rings[0])
    vertices=[p for ring in rings for p in ring]
    faces=[]
    for i in range(len(rings)-1):
        for j in range(size):
            a=i*size+j
            b=i*size+(j+1)%size
            faces.append((a,b,b+size,a+size))
    faces += [tuple(reversed(range(size))),tuple(range(len(vertices)-size,len(vertices)))]
    return make_mesh(name,vertices,faces)


def seat_outline(width, depth, front_corner, rear_corner):
    # Give each tangent arc its own samples. Uniform arc-length sampling of a
    # superellipse skips the small front cheeks, especially on the lower boxing.
    w, d = width/2, depth/2
    corners = [(w-front_corner,-d+front_corner,front_corner,-90),
               (w-rear_corner,d-rear_corner,rear_corner,0),
               (-w+rear_corner,d-rear_corner,rear_corner,90),
               (-w+front_corner,-d+front_corner,front_corner,180)]
    arcs = []
    for x,y,radius,angle in corners:
        t = np.radians(np.linspace(angle,angle+90,7))
        arcs.append(np.column_stack((x+radius*np.cos(t),y+radius*np.sin(t))))
    path = []
    for i,arc in enumerate(arcs):
        path.extend(arc)
        path.extend(np.linspace(arc[-1],arcs[(i+1)%4][0],11)[1:-1])
    return np.asarray(path)/[w,d]


def chair_seat(c):
    width, depth, thickness = c['size']
    outline = seat_outline(width,depth,c['topCornerRadius'],c['rearCornerRadius'])
    box_outline = seat_outline(width,depth,c['boxingCornerRadius'],c['rearCornerRadius'])
    cx, cy, cz = c['centre']
    # Lower tucked hem, convex boxing, upper seam and a softly crowned panel.
    # The front cover turns continuously from the boxing into the domed top.
    # The sewn edge is shallow enough to preserve the round cross-section.
    sections = [(.34,0),(.77,.005),(.90,.025),(.968,.082),(.988,.15),
                (.997,.245),(1,.37),(.998,.48),(.993,.59),(.983,.69),
                (.982,.70),(.979,.72),(.952,.81),(.916,.865),(.855,.925),
                (.755,.965),(.61,.988),(.425,1),(.21,1)]
    rings = []
    for radius, height in sections:
        ring = []
        boxing = min(1,max(0,height/.095))*min(1,max(0,(.87-height)/.24))
        plan = outline*(1-boxing)+box_outline*boxing
        for u,v in plan * radius:
            x = u * width/2 * (1-c['rearWidthReduction']*(v+1)/2)
            y = v * depth/2 - c['frontFullness'] * max(0,-v)**2 * (1-.29*u*u*(1-boxing))
            if height == .70:
                x -= c['boxingSeamDepth'] * u
                y -= c['boxingSeamDepth'] * v
            z = thickness*(height-.5) + c['crownHeight']*(1-u*u)*(1-v*v)*height
            ring.append((cx+x, cy+y, cz+z))
        rings.append(ring)
    obj = closed_loft(c['partId'], rings)
    # The sewn boxing line follows its fabric ring through every subsequent fit.
    # Its shallow indentation and compressed pile stay attached at the corners.
    weave = obj.data.attributes.new('Boxing stitch reflectance','FLOAT','POINT')
    values = np.repeat([.77 if height == .70 else 1 for _,height in sections],len(outline))
    weave.data.foreach_set('value',values.astype(np.float32))
    return obj


# Smooth sectional allowances in metres, shared by the pattern solver and Blender.
def chair_cut_basis(coords, part):
    x,y,z=coords.T
    side=np.tanh(x/.075)
    ax=np.abs(x)
    def station(lo,hi,value):
        s=np.clip((value-lo)/(hi-lo),0,1)
        return s*s*(3-2*s)
    at_arm=station(.15,.261,ax)
    upper=station(.35,.64,z)
    rear=station(.04,.23,y)
    front=1-station(-.30,-.075,y)
    bottom=1-station(.17,.35,z)
    roll=station(.24,.43,z)
    taper=station(-.25,.24,y)
    def bell(value,centre,spread):return np.exp(-((value-centre)/spread)**2)
    if part=='shell':
        return {
            'backShoulderWidth':(0,side*rear*upper),
            'shoulderPadding':(0,side*bell(y,.18,.10)*bell(z,.485,.12)),
            'rearCornerDepth':(1,at_arm*rear*bell(z,.35,.22)),
            'armCrownBreadth':(0,-side*bell(ax,.26,.043)*bell(y,-.02,.17)*bell(z,.435,.085)),
            'armToeRound':(0,side*front*at_arm*bell(z,.217,.105)),
            'armBoxingReach':(1,at_arm*front*bell(z,.306,.059)),
            'armBackBreadth':(0,side*bell(y,.245,.063)*bell(z,.56,.105)),
            'terminalBaseSweep':(1,at_arm*bell(y,-.29,.065)*(1-roll)),
            'backCrownRecline':(1,rear*upper),
            'backSkirtRecline':(1,rear*(1-upper)),
            'rearPanelTurn':(1,station(.08,.25,ax)*rear*station(.30,.50,z)),
            'rearCentreCrown':(1,(1-station(.09,.23,ax))*rear*upper),
            'frontFacingRoll':(1,at_arm*bell(y,-.30,.055)*bell(z,.23,.070)),
            'backCornerRoll':(1,at_arm*upper*rear),
            'innerBackPadding':(1,(1-station(.15,.285,ax))*station(.06,.15,y)*(1-station(.21,.27,y))*station(.27,.39,z)),
            'armEndReach':(1,at_arm*front),
            'armCrestSweep':(1,at_arm*front*roll),
            'armRailWidth':(0,side*station(.16,.28,ax)*bell(y,.05,.19)),
            'armInnerReturn':(0,side*bell(ax,.244,.044)*bell(y,-.025,.19)*roll),
            'armEndPadding':(0,side*bell(ax,.268,.035)*front*roll),
            'armNoseHeight':(2,front*at_arm*roll),
            'armMidHeight':(2,bell(y,-.088,.115)*at_arm*roll),
            'armRiseHeight':(2,bell(y,.105,.097)*at_arm*roll),
            'plinthFrontReach':(1,front*bottom*(1-at_arm)),
            'rearHemWidth':(0,side*taper*bottom),
        }
    return {
        'seatFrontReach':(1,(1-station(-.32,-.10,y))),
        'seatCornerReach':(1,station(.10,.26,ax)*front),
        'seatCornerHeight':(2,station(.11,.26,ax)*bell(y,-.16,.18)*station(.24,.34,z)),
        'seatCrestSlope':(2,station(-.29,.12,y)*station(.24,.35,z)),
        'seatLowerTurn':(1,station(.15,.255,ax)*front*bell(z,.249,.035)),
        'seatShoulderEase':(1,(1-station(.09,.225,ax))*front),
        'seatBoxingRound':(1,(1-station(-.32,-.18,y))*bell(z,.295,.053)),
        'seatRearReach':(1,station(-.10,.15,y)),
        'seatFrontWidth':(0,side*(1-taper)),
        'seatRearWidth':(0,side*taper),
        'seatCrown':(2,station(.23,.347,z)),
        'seatLowerBoxing':(2,(1-station(.23,.34,z))),
        'seatNoseSlope':(2,(1-station(-.29,-.085,y))),
    }


def fit_sewn_panel(coords, component):
    """Apply the symmetric metric allowances to the unpressed fabric volume."""
    basis = chair_cut_basis(coords,component['partId'])
    fitted = coords.copy()
    for name, allowance in component['panelAllowances'].items():
        axis, influence = basis[name]
        fitted[:,axis] += allowance*influence
    cut = modules['lounge-armchair']['constructionReview']['finishedPanelCut']
    fitted[:,1] = (fitted[:,1]-cut['depthCentre'])*cut['depthScale']+cut['depthCentre']
    return fitted


def finish_boxing(coords, part):
    """Fit the rolled seat corners and their mating arm cover before pressing."""
    fit = modules['lounge-armchair']['constructionReview']['boxingFit']
    x, y, z = coords.T
    width = np.abs(x)
    fitted = coords.copy()

    def transition(start, end, value):
        t = np.clip((value-start)/(end-start), 0, 1)
        return t*t*(3-2*t)

    mid = np.exp(-((z-.30)/.067)**4)
    if part == 'shell':
        front = transition(.22,.295,width)*(1-transition(-.282,-.17,y))
        shoulder = transition(.215,.30,y)*transition(.08,.235,width)*transition(.36,.55,z)
        rail = (transition(.19,.24,width)*(1-transition(.255,.32,width))
                *np.exp(-((y+.07)/.17)**2)*transition(.34,.43,z))
        fitted[:,0] += fit['innerRailWidth']*np.sign(x)*rail
        fitted[:,2] += fit['innerRailRise']*rail
        fitted[:,1] -= fit['armFrontBoxing']*front*mid
        fitted[:,1] += fit['backBoxingDepth']*transition(.09,.22,y)*transition(.08,.22,width)*np.exp(-((z-.44)/.18)**2)
        fitted[:,1] += shoulder*np.minimum(fit['rearShoulderReturn'],np.maximum(0,.322-y))
    else:
        cheek = (1-transition(-.30,-.21,y))*transition(.21,.279,width)
        fitted[:,0] += fit['cheekWidth']*np.sign(x)*cheek*mid
        fitted[:,1] -= cheek*mid*np.minimum(fit['cheekFrontEase'],np.maximum(0,y+.352))
        fitted[:,2] += fit['cheekBoxingHeight']*cheek*(1-transition(-.319,-.25,y))*(z-.28)/.065
        fitted[:,1] += fit['seatRearEase']*transition(-.12,.10,y)*transition(.14,.25,width)
        fitted[:,1] -= fit['frontCentreEase']*(1-transition(.18,.264,width))*(1-transition(-.30,-.14,y))
    # Ease the front cover and the apron around the bowed face of the cushion.
    x, y, z = fitted.T.copy()
    flank = transition(.13,.248,np.abs(x))
    front = 1-transition(-.29,-.125,y)
    if part == 'shell':
        reach = (fit['frontRollReach']*flank*(1-transition(.339,.379,z))
                 +fit['apronReach']*(1-transition(.19,.242,z))*(1-.24*flank))
    else:
        reach = fit['frontRollReach']+fit['frontCornerSweep']*flank
    fitted[:,1] -= front*reach
    return fitted


def turn_front_cover(coords, shell, fitting):
    """Ease the sewn cover over the curved foam face and into the inside roll."""
    def smooth(lo, hi, value):
        t = np.clip((value-lo)/(hi-lo),0,1)
        return t*t*(3-2*t)

    x,y,z = coords.T
    width = np.abs(x)
    result = coords.copy()
    front = 1-smooth(-.32,-.115,y)
    if shell:
        roll = front*smooth(.225,.292,width)
        inner = (smooth(.19,.249,width)*(1-smooth(.27,.32,width))
                 *np.exp(-((y+.12)/.125)**2)*smooth(.23,.35,z))
        result[:,0] += np.sign(x)*inner*fitting['innerArmEase']
        result[:,1] += roll*(fitting['forearmBoxing']*np.exp(-((z-.285)/.078)**4)
                             +fitting['lowerCap']*(1-smooth(.19,.265,z))
                             +fitting['crestReach']*(1-smooth(.29,.347,width))*smooth(.275,.39,z))
        result[:,2] += fitting['crestRise']*roll*smooth(.265,.394,z)
        result[:,1] -= fitting['rearTakeUp']*smooth(.075,.29,y)
    else:
        face = 1-smooth(-.32,-.12,y)
        result[:,1] += face*(fitting['cushionReach']+fitting['cushionCornerReach']*np.minimum(1,width/.25)**2
                             +fitting['cushionCamber']*((z-.296)/.078)**2)
        result[:,2] += face*(fitting['cushionLift']+fitting['underturnLift']*(1-smooth(.215,.345,z)))
    # Turn the occupant-facing half of the terminal around the sewn cheek.
    # The outer casing keeps its own front line while the cushion rounds past it.
    x,y,z = result.T.copy()
    width = np.abs(x)
    if shell:
        nose = 1-smooth(-.292,-.185,y)
        inner_face = nose*(1-smooth(.27,.335,width))*smooth(.17,.24,width)
        result[:,1] += fitting['armTipTurn']*inner_face*smooth(.185,.245,z)*(1-smooth(.33,.386,z))
        result[:,0] += fitting['armTipBreadth']*np.sign(x)*inner_face*smooth(.215,.29,z)
        result[:,1] += fitting['outerRollReach']*nose*smooth(.26,.31,width)*np.exp(-((z-.29)/.060)**2)
        result[:,1] -= fitting['rearPadTakeUp']*smooth(.18,.314,y)
        result[:,1] += fitting['shoulderReturn']*smooth(.125,.22,y)*np.exp(-((width-.222)/.065)**2)*smooth(.40,.58,z)
    else:
        boxing = 1-smooth(-.30,-.14,y)
        result[:,1] += boxing*(fitting['boxingDepth']+fitting['boxingTurn']*((z-.271)/.085)**2)
        result[:,2] += boxing*(fitting['hemEase']*(1-smooth(.24,.355,z))*(1-smooth(.18,.27,width))
                               +fitting['seatFrontRise']*smooth(.26,.36,z)
                               +fitting['cornerHemDrop']*smooth(.15,.265,width)*(1-smooth(.235,.315,z)))
        result[:,2] += fitting['seatRearRise']*smooth(-.28,-.08,y)*smooth(.268,.355,z)
    return result


def fair_rear_turn(coords, mesh, pattern):
    """Fit the back outline around the corner in radial pattern sections."""
    # Fitting longitudinal depths at a fixed X compresses nearly tangent
    # triangles at the side of the back. Each radial section has one outer
    # support and a continuous path from the straight back to the side.
    centre_y = pattern['blendFrom']
    px,py = np.array(pattern['stations']).T
    angles = np.arctan2(px,py-centre_y)
    radii = np.hypot(px,py-centre_y)
    last = angles[-1]
    fade = math.atan2(pattern['outboardBlend'],radii[-1])
    stations = np.linspace(.0001,last+fade,85)
    indices = np.empty(len(mesh.edges)*2,dtype=np.int32)
    mesh.edges.foreach_get('vertices',indices)
    a,b = coords[indices.reshape(-1,2),:2].transpose(1,0,2)
    use = (np.maximum(a[:,1],b[:,1])>centre_y)&(np.maximum(a[:,0],b[:,0])>=0)
    a,b = a[use]-[0,centre_y],b[use]-[0,centre_y]
    measured = []
    for angle in stations:
        dx,dy = math.sin(angle),math.cos(angle)
        sa,sb = a[:,0]*dy-a[:,1]*dx,b[:,0]*dy-b[:,1]*dx
        cross = sa*sb<0
        fraction = (sa[cross]/(sa[cross]-sb[cross]))[:,None]
        points = a[cross]+fraction*(b[cross]-a[cross])
        measured.append(np.max(points[:,0]*dx+points[:,1]*dy))
    x = coords[:,0]
    y = coords[:,1]-centre_y
    angle = np.arctan2(np.abs(x),y)
    radius = np.hypot(x,y)
    edge = np.interp(angle,stations,measured)
    desired = np.interp(angle,angles,radii)
    # Continue the side tangent through the blend. Holding the last radius
    # constant would cut a hollow across the outside panel.
    slope = (radii[-1]-radii[-2])/(angles[-1]-angles[-2])
    desired += slope*np.clip(angle-last,0,fade)
    along = np.clip((last+fade-angle)/fade,0,1)
    across = np.clip((radius/edge-.52)/.48,0,1)
    shift = (desired-edge)*along**2*(3-2*along)*across**2*(3-2*across)
    factor = shift/np.maximum(radius,.001)
    coords[:,0] += x*factor
    coords[:,1] += y*factor
    return coords


def fair_panel_edge(coords, mesh, pattern):
    """Fair the longitudinal edge through the measured half-width stations."""
    span, target = np.array(pattern['stations']).T
    sign = 1 if pattern['edge']=='rear' else -1
    # Intersect actual mesh edges, including the long edges of a flat boxing.
    # Measuring only vertices would make flat panels scallop at UV/loft seams.
    indices = np.empty(len(mesh.edges)*2,dtype=np.int32)
    mesh.edges.foreach_get('vertices',indices)
    a,b = coords[indices.reshape(-1,2)].transpose(1,0,2)
    if sign>0:
        keep = np.maximum(a[:,1],b[:,1])>0
    else:
        keep = np.minimum(a[:,1],b[:,1])<-.15
    a,b = a[keep],b[keep]
    stations = np.linspace(.0001,span[-1],81)
    extents = []
    for x in stations:
        cross = (a[:,0]-x)*(b[:,0]-x)<0
        if cross.any():
            lo,hi = a[cross],b[cross]
            fraction = (x-lo[:,0])/(hi[:,0]-lo[:,0])
            extents.append(np.max(sign*(lo[:,1]+fraction*(hi[:,1]-lo[:,1]))))
        else:
            extents.append(extents[-1] if extents else sign*target[0])
    extents=np.array(extents)
    x=np.abs(coords[:,0])
    current=np.interp(x,stations,extents)
    desired=sign*np.interp(x,span,target)
    root=pattern['blendFrom']
    t=np.clip((sign*coords[:,1]-root)/np.maximum(.025,current-root),0,1)
    # The outboard edge tapers into the existing round side panel.
    ease=np.clip((span[-1]+pattern['outboardBlend']-x)/pattern['outboardBlend'],0,1)
    coords[:,1]+=sign*(desired-current)*t*t*(3-2*t)*ease
    return coords


def arm_setback(y, z, amount):
    forward = np.clip((-.10-y)/.14,0,1)
    height = np.clip((z-.145)/.29,0,1)
    return amount*(height**1.8-.12)*forward**2*(3-2*forward)


def upholstery_crown(y, z):
    # Highest upholstered point at each depth, smoothed over a 21 mm span.
    bins = np.rint((y-y.min())/.003).astype(int)
    crown = np.full(bins.max()+1, -np.inf)
    np.maximum.at(crown,bins,z)
    sampled = np.flatnonzero(np.isfinite(crown))
    crown = np.interp(np.arange(len(crown)),sampled,crown[sampled])
    crown = np.convolve(np.pad(crown,3,mode='edge'),np.ones(7)/7,mode='valid')
    return crown[bins]


def press_panel_edges(shell, panel):
    # Distance to the rounded corner where the rolled arm meets the outer panel.
    mesh = shell.data
    coords = np.array([v.co[:] for v in mesh.vertices])
    normals = np.array([v.normal[:] for v in mesh.vertices])
    x, y, z = coords.T
    crown = upholstery_crown(y,z)
    radius = panel['turnRadius']
    a = radius - (y-panel['frontY'])
    b = radius - (crown-panel['rimDepth']-z)
    distance = np.hypot(np.maximum(a,0),np.maximum(b,0))+np.minimum(np.maximum(a,b),0)-radius
    def crease(distance):
        return np.exp(-(distance/.0036)**2)
    outside = np.clip((np.sign(x)*normals[:,0]-.22)/.53,0,1)
    front = crease(distance)*np.clip((.249-y)/.045,0,1)
    dart_z, dart_y = np.array(panel['rearDart']).T
    rear = crease(y-np.interp(z,dart_z,dart_y))*np.clip((crown-.026-z)/.016,0,1)
    back = np.clip((normals[:,1]-.4)/.5,0,1)*np.clip((y-.22)/.04,0,1)
    crown_seam = back*crease(z-(.668-.02*(x/.29)**2))
    # Trace each inner cover join on the finished tub. A plan-space path alone
    # would cut the outside back wherever both faces overlap in the TOP view.
    outline = np.array(panel['innerJoinPlan'])
    tree = BVHTree.FromPolygons(coords, [tuple(poly.vertices) for poly in mesh.polygons])
    trace = []
    for plan_y in np.linspace(outline[0,1],outline[-1,1],56):
        plan_x = np.interp(plan_y,outline[:,1],outline[:,0])
        hit, _, _, _ = tree.ray_cast((plan_x,plan_y,.8),(0,0,-1))
        if hit is None:
            break
        trace.append(np.array(hit))
    if len(trace)<2:
        raise RuntimeError('The inner cover join must land on the tub')
    # The occupant-side seam climbs forward from the cushion into the mid-arm
    # roll. The eased fold over the shoulder lies on the upward-facing cloth.
    # Joining both with a vertical segment produces a false full-height seam.
    heights, depths = np.array(panel['armBackTuck']).T
    flank = []
    for height in np.linspace(heights[0],heights[-1],52):
        depth = np.interp(height,heights,depths)
        hit, normal, _, _ = tree.ray_cast((0,depth,height),(1,0,0))
        if hit is not None and normal.x < -.12:
            flank.append(np.array(hit))
    interior = (np.sign(x)*normals[:,0] < .55) & (normals[:,1] < .7)
    region = (np.abs(x)>.16) & (z>.28) & (interior | ((normals[:,2]>.18)&(y>.095)))
    mirrored = coords[region].copy()
    mirrored[:,0] = np.abs(mirrored[:,0])

    def crease_field(line):
        distance_sq = np.full(len(mirrored),np.inf)
        for a,b in zip(line,line[1:]):
            delta = b-a
            t = np.clip(((mirrored-a)@delta)/max(1e-12,delta@delta),0,1)
            residual = mirrored-a-t[:,None]*delta
            distance_sq = np.minimum(distance_sq,np.sum(residual**2,axis=1))
        return distance_sq

    shoulder_distance = crease_field(trace)
    flank_distance = crease_field(flank)
    eased = (.36+.64*np.clip(normals[region,2]/.65,0,1))*np.exp(-((crown[region]-z[region])/.13)**2)
    tapered = np.clip((heights[-1]+.004-z[region])/.028,0,1)
    tapered *= np.clip((.84-normals[region,2])/.52,0,1)
    tuck = np.zeros(len(coords))
    stitch_corner = np.zeros(len(coords))
    tuck[region] = np.maximum(eased*np.exp(-shoulder_distance/.014**2),
                              tapered*np.exp(-flank_distance/.009**2))
    stitch_corner[region] = np.maximum(eased*np.exp(-shoulder_distance/.0048**2),
                                       tapered*np.exp(-flank_distance/.0028**2))
    # Ease the seam before the crown turns away onto the uninterrupted outside cover.
    end = np.clip((trace[-1][1]+.01-y)/.056,0,1)
    end *= end*(3-2*end)
    tuck *= end
    stitch_corner *= end
    shoulder_valley = np.zeros(len(coords))
    shoulder_valley[region] = eased*np.exp(-shoulder_distance/.008**2)
    shoulder_valley *= end
    indent = outside*(.0035*front+.0024*rear)+.003*crown_seam+.0029*tuck+.0013*stitch_corner
    # Compressed pile follows the same stitched valley as the mesh.
    outer_stitch = np.maximum.reduce((outside*front,outside*rear,crown_seam))
    seam = mesh.attributes.new('Pressed weave','FLOAT','POINT')
    seam.data.foreach_set('value',np.minimum(1-.26*outer_stitch,
                                            1-.20*tuck-.22*stitch_corner-.20*shoulder_valley).astype(np.float32))
    coords -= normals*indent[:,None]
    mesh.vertices.foreach_set('co',coords.ravel())
    mesh.update()


def chair_apron(pattern):
    # A single curved upholstered apron spans the full opening between the two
    # terminals. Ease its ends back inside the side panels before the union.
    width, depth, height = pattern['size']
    cx, cy, cz = pattern['centre']
    outline = []
    for angle in np.linspace(0,2*math.pi,128,endpoint=False):
        u, v = np.cos(angle), np.sin(angle)
        outline.append((np.sign(u)*abs(u)**.21,np.sign(v)*abs(v)**.21))
    rings = []
    for level, fullness in [(0,.88),(.035,.94),(.12,.98),(.29,.997),
                             (.52,1),(.72,.997),(.86,.982),(.955,.95),(1,.89)]:
        row = []
        for u,v in outline:
            x = u*width/2*(1-pattern['rearWidthReduction']*(v+1)/2)
            front = max(0,-v)
            y = v*depth/2-front**3*pattern['paddingDepth']*(1-.24*u*u)
            row.append((cx+x*fullness,cy+y*fullness,cz+height*(level-.5)))
        rings.append(row)
    return closed_loft(pattern['partId'],rings)


def chair_shell(c):
    # One continuous cage from the nose, around the inner back, to the other arm.
    nose = c['nose']
    stations = []
    for degrees in (.4,8,18,31,45,63,79,90):
        angle = math.radians(degrees)
        # Cotton batting fills the leading corners. The transition becomes
        # elliptical again at the side tangent without changing the arm width.
        power = 1-(1-2/nose['planExponent'])*math.cos(angle)**2
        width = nose['radiusX']*math.sin(angle)**power
        y = nose['tangentY']-nose['radiusY']*math.cos(angle)**power
        centre = nose['centerX']-nose['tipInset']*math.cos(angle)**2
        outer, inner = (centre+width,y), (centre-width,y)
        top = .427 - nose['verticalRadius'] * (1-math.sin(angle))
        bottom = c['bottomHeight']+.047*(1-math.sin(angle))
        stations.append((outer,inner,outer,inner,top,bottom))
    stations.extend(c['sideToCentre'])
    mirror = [(*[(-x,y) for x,y in row[:4]],*row[4:]) for row in stations[-2::-1]]
    profile = [
        (.06,.965),(.20,.995),(.50,1.014),(.81,.995),(.96,.964),
        (1.02,.91),(1.045,.79),(1.04,.57),(1.02,.33),(1.0,.14),
        (.97,.045),(.88,.01),(.65,0),(.30,0),(.20,.012),(.09,.045),
        (0,.12),(-.018,.37),(-.025,.69),(-.01,.88),
    ]
    pad_depths, pad_widths = np.array(nose['innerPadSections']).T
    rings = []
    for outer, inner, foot_outer, foot_inner, top, bottom in stations+mirror:
        ring = []
        # The terminal rolls across its width as well as around its leading end.
        # Padding swells on the occupant side and tapers into the rising arm.
        leading = min(1,max(0,(.055-outer[1])/.21))
        leading = leading*leading*(3-2*leading)
        half_section = min(1,abs(outer[0]-inner[0])/(2*nose['radiusX']))
        fullness = np.interp(outer[1],pad_depths,pad_widths) * half_section
        # The arm terminal has its own padded crown before the arm begins to rise.
        top += nose['crownLift']*math.exp(-((outer[1]-nose['tangentY'])/.067)**2)
        for across, height in profile:
            low = Vector(foot_outer).lerp(Vector(foot_inner),across)
            rim = Vector(outer).lerp(Vector(inner),across)
            interior = min(1,max(0,across))
            blend = height*(1-interior)+max(0,(height-.37)/.63)*interior
            point = low.lerp(rim,blend)
            # The lumbar filling rolls forward inside the continuous back cover.
            lumbar = max(0,1-(point.x/.275)**2) * min(1,max(0,outer[1]/.18))
            point.y -= c['lumbarFullness'] * lumbar * interior**2 * math.sin(math.pi*height)**2
            front_cap = max(0,min(1,(-.17-outer[1])/.10))
            pad_height = math.exp(-((height-(.81-.12*front_cap))/.22)**2)
            point.x -= math.copysign(fullness,outer[0]) * interior**2 * pad_height
            upper = min(1,max(0,(height-.70)/.27))
            roll = leading * half_section * min(1,abs(2*across-1))**2 * upper
            z = bottom+(top-bottom)*height - nose['edgeRoundover']*roll
            # Set the rear recline from the lower and upper side-image landmarks.
            rear = min(1,max(0,(point.y-.215)/.04))
            rear = rear*rear*(3-2*rear)
            point.y -= c['lowerRearInset']*rear*max(0,(.64-z)/.51)**1.65
            # Draw in the lower rear skirt below the shoulder of the tub.
            skirt = min(1,max(0,(point.y-.02)/.17)) * max(0,1-height)**1.5
            point.x *= 1-.035*skirt
            ring.append((*point,z))
        rings.append(ring)
    shell = closed_loft(c['partId'],rings)
    smooth = shell.modifiers.new('Continuous upholstered corners','SUBSURF')
    smooth.levels = 3
    apply(shell,smooth)
    pieces = [chair_apron(c['base'])]
    for piece in pieces:
        union=shell.modifiers.new('Upholstery panel union','BOOLEAN')
        union.operation='UNION'
        union.solver='EXACT'
        union.object=piece
        apply(shell,union)
        bpy.data.objects.remove(piece,do_unlink=True)
    remesh=shell.modifiers.new('Integrated upholstered surface','REMESH')
    remesh.mode='VOXEL'
    remesh.voxel_size=.002
    remesh.use_smooth_shade=True
    apply(shell,remesh)
    soften=shell.modifiers.new('Upholstery panel transitions','SMOOTH')
    soften.factor=.65
    soften.iterations=3
    apply(shell,soften)
    # Cut the whole cover first. Locate the stitched returns on the shaped
    # shell so they follow the rolled edge all the way down to the apron.
    recipe = modules['lounge-armchair']
    depth_scale = recipe['size'][1]/recipe['constructionReview']['footDimensionAuthority']['bodyDepthMetres']
    coords = np.array([v.co[:] for v in shell.data.vertices])
    coords[:,1] += arm_setback(coords[:,1],coords[:,2],nose['crestSetback'])
    coords[:,1] *= depth_scale
    coords = fit_sewn_panel(coords,c)
    # The inner cap extends over the seat whereas the outside boxing rakes
    # backward. At floor level the rolled toe continues into the front apron.
    x,y,z = coords.T
    terminal = np.clip((-.10-y)/.15,0,1)*np.clip((np.abs(x)-.20)/.06,0,1)
    inside = np.clip((.347-np.abs(x))/.076,0,1)
    crest = np.clip((z-.315)/.090,0,1)
    coords[:,1] -= terminal*(nose['insideRollReach']*(.22+.78*inside)*crest**2*(3-2*crest)
                             +nose['lowerToeReach']*np.exp(-((z-.16)/.055)**2))
    coords = fair_rear_turn(coords,shell.data,c['edgePattern'])
    coords = finish_boxing(coords,'shell')
    coords = turn_front_cover(coords,True,recipe['constructionReview']['frontCover'])
    finished = coords[:,1]/depth_scale
    pattern_y = finished.copy()
    for _ in range(4):
        pattern_y = finished-arm_setback(pattern_y,coords[:,2],nose['crestSetback'])
    coords[:,1] = pattern_y
    shell.data.vertices.foreach_set('co',coords.ravel())
    shell.data.update()
    press_panel_edges(shell,c['panel'])
    coords = np.array([v.co[:] for v in shell.data.vertices])
    coords[:,1] += arm_setback(coords[:,1],coords[:,2],nose['crestSetback'])
    shell.data.vertices.foreach_set('co',coords.ravel())
    shell.data.update()
    shell.data.calc_loop_triangles()
    reduction=shell.modifiers.new('Chair surface budget','DECIMATE')
    reduction.ratio=min(1,15500/len(shell.data.loop_triangles))
    apply(shell,reduction)
    topology=bmesh.new()
    topology.from_mesh(shell.data)
    bmesh.ops.remove_doubles(topology,verts=list(topology.verts),dist=1e-7)
    bmesh.ops.dissolve_degenerate(topology,edges=list(topology.edges),dist=1e-8)
    bmesh.ops.triangulate(topology,faces=list(topology.faces))
    bmesh.ops.recalc_face_normals(topology,faces=list(topology.faces))
    topology.to_mesh(shell.data)
    topology.free()
    half_width=max(abs(v.co.x) for v in shell.data.vertices)
    top=max(v.co.z for v in shell.data.vertices)
    bottom=min(v.co.z for v in shell.data.vertices)
    for v in shell.data.vertices:
        v.co.x*=c['width']/(2*half_width)
        v.co.z=bottom+(v.co.z-bottom)*(c['topHeight']-bottom)/(top-bottom)
    shell.data.materials.clear()
    return shell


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
    for polygon in obj.data.polygons:
        polygon.material_index=0


def swatch_image(name, values):
    # The source figure is a neutral reflectance modulation. Lighting still
    # comes from the actual Blender or Office scene.
    size = values.shape[0]
    image = bpy.data.images.new(name, size, size, alpha=False)
    image.colorspace_settings.name = 'Non-Color'
    rgba = np.ones((size,size,4),dtype=np.float32)
    rgba[:,:,:3] = values[:,:,None]
    image.pixels.foreach_set(rgba.ravel())
    image.pack()
    return image


def chair_swatches(path):
    source_image = bpy.data.images.load(str(path),check_existing=False)
    w,h = source_image.size
    pixels = np.empty(w*h*4,dtype=np.float32)
    source_image.pixels.foreach_get(pixels)
    rgb = pixels.reshape(h,w,4)[::-1,:,:3]
    luminance = rgb @ np.array([.2126,.7152,.0722])
    # BACK, centre of the unbroken panel. Remove the photographic light field
    # before mapping the remaining nap over the three-dimensional upholstery.
    cloth = np.log(np.maximum(luminance[131:259,1070:1198],.001))
    tile = np.tile(np.concatenate((cloth,cloth[:,::-1]),axis=1),(2,1))
    tile[128:] = tile[:128][::-1]
    f = np.fft.fftfreq(256)
    low = np.exp(-2*np.pi**2*14**2*(f[:,None]**2+f[None,:]**2))
    texture = tile-np.fft.ifft2(np.fft.fft2(tile)*low).real
    pile = np.clip(.87*np.exp(1.9*texture),.54,1.06)
    # FRONT, inside the sloping left foot. Follow the taper and subtract
    # column lighting so the studio highlight does not rotate with the chair.
    rows = np.arange(384,448)
    centres = np.interp(rows,[384,447],[59,42])
    across = np.linspace(-8,8,16)
    wood = np.array([np.interp(cx+across,np.arange(w),luminance[y]) for y,cx in zip(rows,centres)])
    wood = np.log(np.maximum(wood,.001))
    figure = wood-wood.mean(axis=0,keepdims=True)
    strip = np.clip(.49*np.exp(2.7*figure),.12,1)[::-1]
    grain = np.tile(np.concatenate((strip,strip[:,::-1]),axis=1),(1,2))
    bpy.data.images.remove(source_image)
    return swatch_image('Photographed orange nap',pile), swatch_image('Stained turned wood',grain),grain


def foot_uv(obj,c,depth_scale):
    vertices = np.array([v.co[:] for v in obj.data.vertices])
    a,b = np.array(c['bottomCentre']),np.array(c['topCentre'])
    t = np.clip((vertices[:,2]-a[2])/(b[2]-a[2]),0,1)
    dx = vertices[:,0]-(a[0]+t*(b[0]-a[0]))
    dy = vertices[:,1]-depth_scale*(a[1]+t*(b[1]-a[1]))
    u = (np.arctan2(dy,dx)/(2*np.pi)) % 1
    u[np.isclose(u,1,atol=1e-5)] = 0
    uv = obj.data.uv_layers.active.data
    for face in obj.data.polygons:
        ids = list(face.vertices)
        around = u[ids].copy()
        if np.ptp(around) > .5:
            around[around<.5] += 1
        for loop,angle,v in zip(face.loop_indices,around,t[ids]):
            uv[loop].uv = (angle,v)


def bake_chair_cover(obj, neighbour, finish, component):
    """Bake object-space pile and local fabric contact through the exported UVs."""
    scene = bpy.context.scene
    scene.render.engine = 'CYCLES'
    scene.cycles.samples = 16
    size = finish['atlasSize']
    active(obj)
    # Exported chair parts are unwrapped separately; each needs its own atlas.
    material = obj.data.materials[0].copy()
    obj.data.materials[0] = material
    nodes = material.node_tree.nodes
    link = material.node_tree.links.new
    shader = nodes.get('Principled BSDF')
    output = nodes.get('Material Output')
    position = nodes.new('ShaderNodeNewGeometry').outputs['Position']
    # A tucked fabric edge can cross its neighbour. A ray starting inside would
    # miss the contact. Use the actual opposing surface on both sides of the join.
    tree = BVHTree.FromObject(neighbour, bpy.context.evaluated_depsgraph_get())
    contact = obj.data.attributes.new('Upholstery proximity','FLOAT','POINT')
    for vertex, sample in zip(obj.data.vertices, contact.data):
        distance = tree.find_nearest(vertex.co)[3]
        t = min(1,distance/finish['contactFalloff'])
        core = min(1,distance/finish['contactCoreMetres'])
        core = core*core*(3-2*core)
        sample.value = (.018+.202*core)+.78*t*t*(3-2*t)
    proximity = nodes.new('ShaderNodeAttribute')
    proximity.attribute_name = contact.name

    def noise(scale, detail):
        tex = nodes.new('ShaderNodeTexNoise')
        tex.inputs['Scale'].default_value = scale
        tex.inputs['Detail'].default_value = detail
        link(position, tex.inputs['Vector'])
        return tex.outputs['Fac']

    def math_node(operation, first, second):
        node = nodes.new('ShaderNodeMath')
        node.operation = operation
        for index, value in enumerate((first, second)):
            if isinstance(value, (int, float)):
                node.inputs[index].default_value = value
            else:
                link(value, node.inputs[index])
        return node.outputs[0]

    nap = noise(finish['napScalePerMetre'], 2.5)
    fibre = noise(finish['fibreScalePerMetre'], 1.5)
    pile = math_node('ADD', math_node('MULTIPLY', nap, .86),
                     math_node('MULTIPLY', fibre, .14))
    tone = nodes.new('ShaderNodeMapRange')
    tone.interpolation_type = 'LINEAR'
    for key,value in [('From Min',.24),('From Max',.76),('To Min',.75),('To Max',1)]:
        tone.inputs[key].default_value = value
    link(pile,tone.inputs['Value'])
    ao = nodes.new('ShaderNodeAmbientOcclusion')
    ao.samples = 32
    ao.inputs['Distance'].default_value = finish['contactDistance']
    floor = finish['unoccludedFractionAtContact']
    visibility = math_node('ADD', floor, math_node('MULTIPLY', 1-floor, ao.outputs['AO']))
    scan = nodes.new('ShaderNodeTexImage')
    scan.image = pile_swatch
    scan.projection = 'BOX'
    scan.projection_blend = .28
    repeat = nodes.new('ShaderNodeVectorMath')
    repeat.operation = 'SCALE'
    repeat.inputs['Scale'].default_value = 4.0
    link(position,repeat.inputs[0])
    link(repeat.outputs[0],scan.inputs['Vector'])
    pile_tone = math_node('ADD',math_node('MULTIPLY',scan.outputs['Color'],.78),
                          math_node('MULTIPLY',tone.outputs['Result'],.22))
    if component['partId'] == 'shell':
        # The tightly rolled fabric has a more exposed pile than the flat boxing.
        # Use physical distance from the roll; keep contact and fibre normals independent.
        x,y,z = np.array([v.co[:] for v in obj.data.vertices]).T
        depth = np.maximum(0,upholstery_crown(y,z)-z)
        panel = component['panel']
        # A receding nose has vertical-face vertices that happen to be the
        # highest at their depth. Only the actual upper roll exposes the pile.
        nose = component['nose']
        nose_front = np.clip((nose['tangentY']+.06-y)/.06,0,1)
        depth = np.maximum(depth,nose_front*np.maximum(0,.427-z))
        crown_weight = np.exp(-.5*(depth/panel['rimDepth'])**2)
        side = np.clip((.275-y)/.085,0,1)*np.clip((np.abs(x)-.17)/.06,0,1)
        flat = finish['flatPanelReflectance']
        # The forward boxing is brushed down along the arms. Blend into the
        # rolled edge with the measured distance from the continuous crown.
        boxing = side*np.clip((-y+.06)/.18,0,1)
        flat = flat+(finish['armBoxingReflectance']-flat)*boxing
        # The rolled cover continues around the front face below the seam.
        # Distance from a Y slice alone misses this area on the reclining nose.
        terminal = boxing*nose_front
        nose_roll = terminal*np.exp(-.5*((z-.413)/.031)**2)
        gain = flat+(finish['rolledPileGain']-flat)*np.maximum(crown_weight*side,nose_roll)
        # The inner back is brushed down into the seat. The outside uses the
        # common shell finish, including where the back curves into each arm.
        ny = np.array([v.normal.y for v in obj.data.vertices])
        inner_back = np.clip(-ny,0,1)*np.clip((y-.08)/.10,0,1)
        gain *= 1-.24*inner_back
        # Napped front boxing is brushed down over the terminals and the apron.
        front_face = np.clip(-ny,0,1)**1.5*np.clip((-.10-y)/.13,0,1)
        gain *= 1-.24*front_face
        # Pile rolls continuously over the nose even where its normal turns up.
        gain *= 1-.21*terminal*np.exp(-((z-.417)/.043)**2)
        # The rolled inside shoulder turns into the shaded well beside the back.
        inside = np.clip((np.abs(x)-.10)/.12,0,1)*np.clip((y-.025)/.08,0,1)
        inner_normal = np.clip(-ny,0,1)+np.clip(-np.sign(x)*np.array([v.normal.x for v in obj.data.vertices]),0,1)
        rising_return = np.clip(np.array([v.normal.z for v in obj.data.vertices]),0,1)
        gain *= 1-.24*rising_return*np.clip((y-.075)/.085,0,1)*np.clip(inner_normal,0,1)
        gain *= 1-.28*inside*np.clip(inner_normal,0,1)*np.clip((.694-z)/.095,0,1)
        back_panel = np.clip(ny,0,1)*np.clip((y-.17)/.09,0,1)
        gain *= 1+.22*back_panel
        attribute = obj.data.attributes.new('Rolled pile reflectance','FLOAT','POINT')
        attribute.data.foreach_set('value',gain.astype(np.float32))
        roll = nodes.new('ShaderNodeAttribute')
        roll.attribute_name = attribute.name
        compressed = nodes.new('ShaderNodeAttribute')
        compressed.attribute_name = obj.data.attributes['Pressed weave'].name
        pile_tone = math_node('MULTIPLY',pile_tone,math_node('MULTIPLY',roll.outputs['Fac'],compressed.outputs['Fac']))
    else:
        normals = np.array([v.normal[:] for v in obj.data.vertices])
        y = np.array([v.co.y for v in obj.data.vertices])
        facing = np.clip(-normals[:,1],0,1)*np.clip((-.12-y)/.10,0,1)
        rising = np.clip(normals[:,2],0,1)
        # The cover turns over the front welt. The pile catches light along
        # the round turn, while the upright boxing carries a quieter finish.
        gain = 1-.14*facing*(1-rising)+.20*facing*np.exp(-((rising-.71)/.23)**2)
        allowance = obj.data.attributes.new('Cushion pile direction','FLOAT','POINT')
        allowance.data.foreach_set('value',gain.astype(np.float32))
        fabric = nodes.new('ShaderNodeAttribute')
        fabric.attribute_name = allowance.name
        # The broad seat catches the directional nap across the exposed crown.
        pile_tone = math_node('ADD', math_node('MULTIPLY', pile_tone, 1.55), -.42)
        stitch = nodes.new('ShaderNodeAttribute')
        stitch.attribute_name = 'Boxing stitch reflectance'
        pile_tone = math_node('MULTIPLY',pile_tone,
                              math_node('MULTIPLY',fabric.outputs['Fac'],stitch.outputs['Fac']))
    shade = math_node('MULTIPLY', pile_tone,
                      math_node('MINIMUM',visibility,proximity.outputs['Fac']))
    emission = nodes.new('ShaderNodeEmission')
    link(math_node('MAXIMUM', shade, .059), emission.inputs['Color'])
    link(emission.outputs[0], output.inputs['Surface'])

    def bake(kind):
        image = bpy.data.images.new(f'{obj.name} {kind}', size, size, alpha=False)
        image.colorspace_settings.name = 'Non-Color'
        tex = nodes.new('ShaderNodeTexImage')
        tex.image = image
        nodes.active = tex
        bpy.ops.object.bake(type=kind, margin=4, margin_type='EXTEND')
        pixels = np.empty(size*size*4,dtype=np.float32)
        image.pixels.foreach_get(pixels)
        pixels = pixels.reshape(size,size,4)
        # Tiny UV islands can miss every texel centre. Supply neutral unused
        # texels so minification never samples a black background or inverted normal.
        if kind == 'EMIT':
            missing = pixels[:,:,0] < .001
            pixels[missing,:3] = .84
        else:
            missing = pixels[:,:,2] < .5
            pixels[missing,:3] = (.5,.5,1)
        pixels[:,:,3] = 1
        image.pixels.foreach_set(pixels.ravel())
        image.pack()
        return tex, pixels.reshape(-1,4)

    shading, pixels = bake('EMIT')
    linear = pixels[:,0]
    srgb = np.where(linear<=.0031308,linear*12.92,1.055*linear**(1/2.4)-.055)
    tint = nodes.new('ShaderNodeMixRGB')
    tint.blend_type = 'MULTIPLY'
    tint.inputs[0].default_value = 1
    tint.inputs[1].default_value = shader.inputs['Base Color'].default_value
    link(shading.outputs['Color'],tint.inputs[2])
    link(tint.outputs[0],shader.inputs['Base Color'])
    link(shader.outputs[0],output.inputs['Surface'])
    bump = nodes.new('ShaderNodeBump')
    bump.inputs['Distance'].default_value = .00065
    bump.inputs['Strength'].default_value = .55
    link(fibre,bump.inputs['Height'])
    link(bump.outputs['Normal'],shader.inputs['Normal'])
    normals, normal_pixels = bake('NORMAL')
    normal_map = nodes.new('ShaderNodeNormalMap')
    normal_map.inputs['Strength'].default_value = .8
    link(normals.outputs['Color'],normal_map.inputs['Color'])
    link(normal_map.outputs['Normal'],shader.inputs['Normal'])
    # Discard only disconnected source nodes. The blend and app use the same bakes.
    for node in list(nodes):
        if node not in (shader,output,shading,tint,normals,normal_map):
            nodes.remove(node)
    packed = np.column_stack((srgb,normal_pixels[:,:2]))
    return {'size':size,'pixels':base64.b64encode(np.rint(np.clip(packed,0,1)*255)
            .astype(np.uint8).tobytes()).decode('ascii')}


def export(obj, foot_pattern=None):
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
    if foot_pattern is not None:
        foot_uv(obj,*foot_pattern)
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


def pillow_regions(mesh):
    """Partition the completed surface, preserving position, UV and shading."""
    result = {key: {field: [] for field in ['positions','indices','normals','uvs']}
              for key in ['body','seam']}
    def clip(poly, bound, direction):
        out=[]
        for a,b in zip(poly, poly[1:]+poly[:1]):
            da=(a[1]-bound)*direction
            db=(b[1]-bound)*direction
            if da >= 0: out.append(a)
            if (da < 0 < db) or (db < 0 < da):
                # Canonical endpoint order keeps adjacent cuts bit-identical.
                lo,hi=sorted([a,b], key=lambda v: tuple(v[:3]))
                t=(bound-lo[1])/(hi[1]-lo[1])
                v=[lo[k]+t*(hi[k]-lo[k]) for k in range(8)]
                v[1]=bound
                out.append(v)
        return out
    for i in range(0,len(mesh['indices']),3):
        tri=[]
        for v in mesh['indices'][i:i+3]:
            point=mesh['positions'][v*3:v*3+3]
            # Shared near/far chart, one monotone projection per inflated side.
            side=0 if sum(mesh['positions'][j*3+1] for j in mesh['indices'][i:i+3]) < 0 else .5
            uv=[.02+side+(point[0]+.16)/.32*.46, .02+point[2]/.32*.96]
            tri.append(point+mesh['normals'][v*3:v*3+3]+uv)
        polygons=[('body',clip(tri,.00075,1)),('body',clip(tri,-.00075,-1)),
                  ('seam',clip(clip(tri,-.00075,1),.00075,-1))]
        for region,poly in polygons:
            if region=='body' and poly and all(abs(v[1])==.00075 for v in poly):
                continue
            target=result[region]
            for j in range(1,len(poly)-1):
                for v in [poly[0],poly[j],poly[j+1]]:
                    target['indices'].append(len(target['positions'])//3)
                    target['positions'].extend(round(x,9) for x in v[:3])
                    length=math.sqrt(sum(x*x for x in v[3:6]))
                    target['normals'].extend(round(x/length,9) for x in v[3:6])
                    target['uvs'].extend(v[6:])
    return result


def show_pillow_regions(obj, regions):
    """Retain the exact exported two-material surface in the editable blend."""
    points,faces,uvs,normals,materials=[],[],[],[],[]
    for material_index,region in enumerate(regions.values()):
        offset=len(points)
        points.extend(tuple(region['positions'][i:i+3]) for i in range(0,len(region['positions']),3))
        normals.extend(tuple(region['normals'][i:i+3]) for i in range(0,len(region['normals']),3))
        uvs.extend(tuple(region['uvs'][i:i+2]) for i in range(0,len(region['uvs']),2))
        faces.extend(tuple(offset+v for v in region['indices'][i:i+3]) for i in range(0,len(region['indices']),3))
        materials.extend([material_index]*(len(region['indices'])//3))
    data=bpy.data.meshes.new('Pillow material regions')
    data.from_pydata(points,[],faces)
    data.update()
    obj.data=data
    assign_material(obj,0xd4ac57,.95)
    assign_material(obj,0xc49d4e,.95)
    layer=data.uv_layers.new()
    for polygon,index in zip(data.polygons,materials):
        polygon.material_index=index
        polygon.use_smooth=True
    for loop in data.loops: layer.data[loop.index].uv=uvs[loop.vertex_index]
    data.normals_split_custom_set_from_vertices(normals)



result = {'generator':'Blender background', 'blenderVersion':bpy.app.version_string,
    'sourceSha256':hashlib.sha256(FURNITURE.read_bytes()+TEXTILES.read_bytes()+Path(__file__).read_bytes()+(FURNITURE.parent/modules['lounge-armchair']['reviewDrawing']).read_bytes()).hexdigest(), 'assets':{}}
photo = FURNITURE.parent/modules['lounge-armchair']['reviewDrawing']
pile_swatch, wood_swatch, wood_figure = chair_swatches(photo)
shade = np.where(wood_figure<=.0031308,12.92*wood_figure,1.055*wood_figure**(1/2.4)-.055)
wood_packed = np.full((64,64,3),128,dtype=np.uint8)
wood_packed[:,:,0] = np.rint(shade*255).astype(np.uint8)
result['chairCovers'] = {'turned-wood':{'size':64,'pixels':base64.b64encode(wood_packed).decode('ascii')}}

for asset_id in ['two-seat-sofa','lounge-armchair']:
    collection = bpy.data.collections.new(asset_id)
    bpy.context.scene.collection.children.link(collection)
    module = modules[asset_id]
    depth_scale = 1
    if asset_id == 'lounge-armchair':
        pattern = module['constructionReview']['footDimensionAuthority']['bodyDepthMetres']
        depth_scale = module['size'][1] / pattern
    parts=[]
    authored=[]
    for c in modules[asset_id]['components']:
        shape=c['primitive']
        if shape=='rounded-box': obj=rounded_component(c)
        elif shape=='lofted-seat-cushion': obj=chair_seat(c)
        elif shape=='tapered-round-leg': obj=foot(c,depth_scale)
        elif shape=='lofted-upholstered-shell': obj=chair_shell(c)
        else: raise ValueError(shape)
        if depth_scale != 1 and shape != 'tapered-round-leg':
            obj.data.transform(Matrix.Diagonal((1,depth_scale,1,1)))
        if shape == 'lofted-seat-cushion':
            coords = np.array([v.co[:] for v in obj.data.vertices])
            coords = fit_sewn_panel(coords,c)
            coords = finish_boxing(coords,'seat')
            # Fit the finished edge after pressing the boxing, including the
            # front-corner allowances. The full-height profile keeps its crown.
            coords = fair_panel_edge(coords,obj.data,c['edgePattern'])
            coords = turn_front_cover(coords,False,module['constructionReview']['frontCover'])
            obj.data.vertices.foreach_set('co',coords.ravel())
            obj.data.update()
        for col in list(obj.users_collection): col.objects.unlink(obj)
        collection.objects.link(obj)
        authored.append((c,obj))

    for c,obj in authored:
        material=source['materials'][c['material']]
        finish = material.get('finish')
        roughness = finish['shellRoughness'] if finish and c['partId']=='shell' else material['roughness']
        swatch = c.get('baseColorSRGB', material['baseColorSRGB'])
        colour = int(swatch[1:],16)
        roughness = c.get('finishRoughness',roughness)
        assign_material(obj,colour,roughness)
        wooden_foot = asset_id=='lounge-armchair' and c['primitive']=='tapered-round-leg'
        if wooden_foot:
            mat = obj.data.materials[0]
            if not mat.node_tree.nodes.get('Turned wood figure'):
                nodes = mat.node_tree.nodes
                tex = nodes.new('ShaderNodeTexImage')
                tex.name = 'Turned wood figure'
                tex.image = wood_swatch
                tint = nodes.new('ShaderNodeMixRGB')
                tint.blend_type = 'MULTIPLY'
                tint.inputs[0].default_value = 1
                bsdf = nodes.get('Principled BSDF')
                tint.inputs[1].default_value = bsdf.inputs['Base Color'].default_value
                mat.node_tree.links.new(tex.outputs['Color'],tint.inputs[2])
                mat.node_tree.links.new(tint.outputs[0],bsdf.inputs['Base Color'])
        mesh=export(obj,(c,depth_scale) if wooden_foot else None)
        parts.append({'id':c['partId'],'mesh':mesh,
            'color':colour,'roughness':roughness,
            'material':'wood' if c['material']=='dark-wood' else 'fabric'})
        if wooden_foot:
            parts[-1]['material'] = 'plain'
        if material.get('surface') == 'microfiber':
            hidden = [o for o in bpy.context.scene.objects if collection not in o.users_collection and not o.hide_render]
            for o in hidden:
                o.hide_render = True
            try:
                neighbour = next(other for component,other in authored
                                 if other != obj and component['material'] == c['material'])
                result.setdefault('chairCovers',{})[c['partId']] = bake_chair_cover(obj,neighbour,finish,c)
            finally:
                for o in hidden:
                    o.hide_render = False
            parts[-1]['material'] = 'plain'
    result['assets'][asset_id]=parts
    print(asset_id, 'triangles', sum(len(p['mesh']['indices'])//3 for p in parts))

near=pillow_surface(pillow['geometry']['outlineIntervals'],pillow['geometry']['radialIntervals'],'throw-pillow')
tier=pillow['lod']['tiers'][2]
far=pillow_surface(tier['outlineIntervals'],tier['radialIntervals'],'throw-pillow-distant')
regions=pillow_regions(export(near))
distant_regions=pillow_regions(export(far))
result['assets']['throw-pillow']=[{'id':key,'mesh':mesh,
    'color':0xd4ac57 if key=='body' else 0xc49d4e,
    'roughness':.95,'material':'plain',
    'distant':{'mesh':distant_regions[key],'maxError':tier['maxSurfaceError']}}
    for key,mesh in regions.items()]
show_pillow_regions(near,regions)
print('Pillow regions',[(k,len(v['indices'])//3,len(distant_regions[k]['indices'])//3) for k,v in regions.items()])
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
