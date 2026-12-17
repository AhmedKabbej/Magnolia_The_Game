# Espaces liminaux pour Magnolia — à exécuter dans Blender (avec tv_lib / tv_assets chargés dans ns)
import bpy, bmesh, math, random, os, json
from mathutils import Vector, noise

MAGW = os.path.expanduser('~/Documents/GitHub/Magnolia/public/assets/worlds')
os.makedirs(MAGW, exist_ok=True)

def yup(v): return [round(v[0], 4), round(v[2], 4), round(-v[1], 4)]

def new_world_scene(name, sun_elev=30, sun_rot=200, strength=0.6, air=1.0, dust=1.0, ozone=1.0, night=False):
    sc = bpy.data.scenes.get(name) or bpy.data.scenes.new(name)
    bpy.context.window.scene = sc
    sc.render.engine = 'CYCLES'; sc.cycles.device = 'GPU'
    sc.view_settings.view_transform = 'AgX'
    try: sc.view_settings.look = 'AgX - Medium High Contrast'
    except Exception: pass
    sc.cycles.volume_step_rate = 4.0; sc.cycles.volume_max_steps = 96; sc.cycles.volume_bounces = 1
    w = bpy.data.worlds.new(name + '_Ciel'); sc.world = w; w.use_nodes = True
    nt = w.node_tree; nt.nodes.clear()
    out = nt.nodes.new('ShaderNodeOutputWorld'); bg = nt.nodes.new('ShaderNodeBackground')
    if not night:
        sky = nt.nodes.new('ShaderNodeTexSky'); sky.sky_type = 'NISHITA' if 'NISHITA' in [e.identifier for e in sky.bl_rna.properties['sky_type'].enum_items] else sky.sky_type
        try:
            sky.sun_elevation = math.radians(sun_elev); sky.sun_rotation = math.radians(sun_rot)
            sky.air_density = air; sky.dust_density = dust; sky.ozone_density = ozone
        except Exception: pass
        nt.links.new(sky.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = strength
    else:
        # nuit bleue : dégradé vertical
        tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); cr = nt.nodes.new('ShaderNodeValToRGB')
        nt.links.new(tc.outputs['Generated'], sep.inputs[0]); nt.links.new(sep.outputs['Z'], cr.inputs[0])
        cr.color_ramp.elements[0].position = 0.45; cr.color_ramp.elements[0].color = (0.02, 0.035, 0.09, 1)
        cr.color_ramp.elements[1].position = 0.75; cr.color_ramp.elements[1].color = (0.006, 0.014, 0.05, 1)
        nt.links.new(cr.outputs[0], bg.inputs[0]); bg.inputs[1].default_value = strength
    nt.links.new(bg.outputs[0], out.inputs[0])
    coll = bpy.data.collections.get(name) or bpy.data.collections.new(name)
    if coll.name not in sc.collection.children: sc.collection.children.link(coll)
    return sc, coll

def cloud_material(name, color=(1, 1, 1), density=0.09, emission=None, emis_strength=0.0, scale=2.2):
    """Cumulus volumétrique : sphère déformée par un fbm, base plate, densité en m^-1 (faible = vaporeux)."""
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; nt.nodes.clear()
    L = nt.links.new
    out = nt.nodes.new('ShaderNodeOutputMaterial')
    tc = nt.nodes.new('ShaderNodeTexCoord')
    sub = nt.nodes.new('ShaderNodeVectorMath'); sub.operation = 'SUBTRACT'; sub.inputs[1].default_value = (0.5, 0.5, 0.33)
    L(tc.outputs['Generated'], sub.inputs[0])
    scl = nt.nodes.new('ShaderNodeVectorMath'); scl.operation = 'MULTIPLY'; scl.inputs[1].default_value = (2.0, 2.0, 2.4)
    L(sub.outputs[0], scl.inputs[0])
    ln = nt.nodes.new('ShaderNodeVectorMath'); ln.operation = 'LENGTH'; L(scl.outputs[0], ln.inputs[0])
    base = nt.nodes.new('ShaderNodeMath'); base.operation = 'SUBTRACT'; base.inputs[0].default_value = 1.0; L(ln.outputs['Value'], base.inputs[1])
    nz = nt.nodes.new('ShaderNodeTexNoise'); nz.inputs['Scale'].default_value = scale; nz.inputs['Detail'].default_value = 10
    nz.inputs['Roughness'].default_value = 0.58; nz.inputs['Distortion'].default_value = 0.35
    L(tc.outputs['Generated'], nz.inputs['Vector'])
    nz2 = nt.nodes.new('ShaderNodeTexNoise'); nz2.inputs['Scale'].default_value = scale * 4.5; nz2.inputs['Detail'].default_value = 6
    L(tc.outputs['Generated'], nz2.inputs['Vector'])
    e1 = nt.nodes.new('ShaderNodeMath'); e1.operation = 'MULTIPLY_ADD'; e1.inputs[1].default_value = 1.1; e1.inputs[2].default_value = -0.55
    L(nz.outputs['Fac'], e1.inputs[0])
    e2 = nt.nodes.new('ShaderNodeMath'); e2.operation = 'MULTIPLY_ADD'; e2.inputs[1].default_value = 0.35; e2.inputs[2].default_value = -0.175
    L(nz2.outputs['Fac'], e2.inputs[0])
    s1 = nt.nodes.new('ShaderNodeMath'); s1.operation = 'ADD'; L(base.outputs[0], s1.inputs[0]); L(e1.outputs[0], s1.inputs[1])
    s2 = nt.nodes.new('ShaderNodeMath'); s2.operation = 'ADD'; L(s1.outputs[0], s2.inputs[0]); L(e2.outputs[0], s2.inputs[1])
    shape = nt.nodes.new('ShaderNodeMapRange'); shape.inputs['From Min'].default_value = 0.0; shape.inputs['From Max'].default_value = 0.25
    L(s2.outputs[0], shape.inputs['Value'])
    sep = nt.nodes.new('ShaderNodeSeparateXYZ'); L(tc.outputs['Generated'], sep.inputs[0])
    flat = nt.nodes.new('ShaderNodeMapRange'); flat.inputs['From Min'].default_value = 0.2; flat.inputs['From Max'].default_value = 0.3
    L(sep.outputs['Z'], flat.inputs['Value'])
    dm = nt.nodes.new('ShaderNodeMath'); dm.operation = 'MULTIPLY'; L(shape.outputs[0], dm.inputs[0]); L(flat.outputs[0], dm.inputs[1])
    dd = nt.nodes.new('ShaderNodeMath'); dd.operation = 'MULTIPLY'; dd.inputs[1].default_value = density; L(dm.outputs[0], dd.inputs[0])
    v = nt.nodes.new('ShaderNodeVolumePrincipled'); v.inputs['Color'].default_value = (*color, 1); v.inputs['Anisotropy'].default_value = 0.55
    L(dd.outputs[0], v.inputs['Density'])
    if emission:
        v.inputs['Emission Color'].default_value = (*emission, 1)
        n3 = nt.nodes.new('ShaderNodeTexNoise'); n3.inputs['Scale'].default_value = 2.5; n3.inputs['Detail'].default_value = 4
        L(tc.outputs['Generated'], n3.inputs['Vector'])
        r3 = nt.nodes.new('ShaderNodeMapRange'); r3.inputs['From Min'].default_value = 0.42; r3.inputs['From Max'].default_value = 0.68
        L(n3.outputs['Fac'], r3.inputs['Value'])
        em = nt.nodes.new('ShaderNodeMath'); em.operation = 'MULTIPLY'; L(r3.outputs[0], em.inputs[0]); L(dm.outputs[0], em.inputs[1])
        es = nt.nodes.new('ShaderNodeMath'); es.operation = 'MULTIPLY'; es.inputs[1].default_value = emis_strength; L(em.outputs[0], es.inputs[0])
        L(es.outputs[0], v.inputs['Emission Strength'])
    L(v.outputs[0], out.inputs['Volume'])
    return m

def add_cloud(coll, mat, loc, size, rot=0.0):
    bm = bmesh.new(); bmesh.ops.create_cube(bm, size=1.0)
    me = bpy.data.meshes.new('Nuage'); bm.to_mesh(me); bm.free()
    o = bpy.data.objects.new('NUAGE', me); coll.objects.link(o)
    o.location = loc; o.scale = size; o.rotation_euler.z = rot
    me.materials.append(mat)
    return o

def principled(name, color, rough=0.5, metal=0.0, emit=None, emit_strength=0.0, transmission=0.0, coat=0.0):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name); m.use_nodes = True
    b = m.node_tree.nodes.get('Principled BSDF')
    b.inputs['Base Color'].default_value = (*color, 1); b.inputs['Roughness'].default_value = rough; b.inputs['Metallic'].default_value = metal
    if emit: b.inputs['Emission Color'].default_value = (*emit, 1); b.inputs['Emission Strength'].default_value = emit_strength
    if transmission: b.inputs['Transmission Weight'].default_value = transmission
    if coat: b.inputs['Coat Weight'].default_value = coat
    return m

def noisy_material(name, c1, c2, scale=0.05, rough=(0.6, 0.9), bump=0.2):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name); m.use_nodes = True
    nt = m.node_tree; b = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexCoord')
    n1 = nt.nodes.new('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value = scale; n1.inputs['Detail'].default_value = 10
    nt.links.new(tc.outputs['Object'], n1.inputs['Vector'])
    n2 = nt.nodes.new('ShaderNodeTexNoise'); n2.inputs['Scale'].default_value = scale * 40; n2.inputs['Detail'].default_value = 6
    nt.links.new(tc.outputs['Object'], n2.inputs['Vector'])
    cr = nt.nodes.new('ShaderNodeValToRGB'); cr.color_ramp.elements[0].color = (*c1, 1); cr.color_ramp.elements[1].color = (*c2, 1)
    cr.color_ramp.elements[0].position = 0.35; cr.color_ramp.elements[1].position = 0.7
    nt.links.new(n1.outputs['Fac'], cr.inputs[0]); nt.links.new(cr.outputs[0], b.inputs['Base Color'])
    rr = nt.nodes.new('ShaderNodeMapRange'); rr.inputs['To Min'].default_value = rough[0]; rr.inputs['To Max'].default_value = rough[1]
    nt.links.new(n2.outputs['Fac'], rr.inputs['Value']); nt.links.new(rr.outputs[0], b.inputs['Roughness'])
    bp = nt.nodes.new('ShaderNodeBump'); bp.inputs['Strength'].default_value = bump; nt.links.new(n2.outputs['Fac'], bp.inputs['Height']); nt.links.new(bp.outputs[0], b.inputs['Normal'])
    return m

def grid_mesh(name, coll, sx, sy, nx, ny, zfun, mat, uv_planar=True):
    bm = bmesh.new()
    bmesh.ops.create_grid(bm, x_segments=nx, y_segments=ny, size=0.5)
    uv = bm.loops.layers.uv.new('BakeUV')
    for v in bm.verts:
        x, y = v.co.x * sx, v.co.y * sy
        v.co = Vector((x, y, zfun(x, y)))
    for f in bm.faces:
        for lp in f.loops:
            lp[uv].uv = (lp.vert.co.x / sx + 0.5, lp.vert.co.y / sy + 0.5)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for p in me.polygons: p.use_smooth = True
    o = bpy.data.objects.new(name, me); coll.objects.link(o); me.materials.append(mat)
    return o

# ---------------------------------------------------------------- chaise monobloc
def monobloc_chair(name, coll, mat, A):
    box, rod, cyl = A['box'], A['rod'], A['cyl']
    root = bpy.data.objects.new(name, None); coll.objects.link(root); P = []
    sh = 0.44
    # assise creusée
    bm = bmesh.new(); bmesh.ops.create_grid(bm, x_segments=14, y_segments=14, size=0.5)
    for v in bm.verts:
        x, y = v.co.x * 2, v.co.y * 2
        v.co = Vector((x * 0.23 * (1 - 0.08 * max(0, y)), y * 0.22, -0.018 * (1 - x * x) * (1 - y * y)))
    ext = bmesh.ops.extrude_face_region(bm, geom=bm.faces[:])
    for v in [e for e in ext['geom'] if isinstance(e, bmesh.types.BMVert)]: v.co.z -= 0.035
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name + '_Assise'); bm.to_mesh(me); bm.free()
    seat = bpy.data.objects.new(name + '_Assise', me); coll.objects.link(seat); me.materials.append(mat); seat.location = (0, 0, sh)
    bv = seat.modifiers.new('B', 'BEVEL'); bv.width = 0.012; bv.segments = 4; bv.limit_method = 'ANGLE'
    seat.modifiers.new('S', 'SUBSURF').levels = 1
    P.append(seat)
    # pieds évasés (section en L arrondie, approximée par des cylindres coniques)
    for sx in (-1, 1):
        for sy in (-1, 1):
            top = Vector((sx * 0.19, sy * 0.18, sh - 0.03)); bot = Vector((sx * 0.25, sy * 0.25, 0.0))
            P.append(rod(name + '_Pied', coll, bot, top, 0.024, mat, 24))
            P.append(cyl(name + '_Patin', coll, 0.027, 0.03, 0.01, tuple(bot + Vector((0, 0, 0.005))), mat=mat))
    # accoudoirs incurvés
    for sx in (-1, 1):
        a = Vector((sx * 0.25, -0.19, sh + 0.2)); b = Vector((sx * 0.25, 0.17, sh + 0.24))
        P.append(rod(name + '_Accoudoir', coll, a, b, 0.022, mat, 20))
        P.append(rod(name + '_AccPied', coll, Vector((sx * 0.235, -0.17, sh - 0.01)), a, 0.02, mat, 20))
    # dossier : montants + lattes + traverse haute cintrée
    by = 0.2
    for sx in (-1, 1):
        P.append(rod(name + '_Montant', coll, Vector((sx * 0.22, by, sh - 0.02)), Vector((sx * 0.24, by + 0.09, sh + 0.47)), 0.022, mat, 20))
    for i in range(5):
        x = -0.14 + i * 0.07
        P.append(rod(name + '_Latte', coll, Vector((x, by + 0.02, sh + 0.12)), Vector((x * 1.05, by + 0.085, sh + 0.43)), 0.012, mat, 16))
    rail = box(name + '_Traverse', coll, (0.52, 0.03, 0.09), (0, by + 0.095, sh + 0.47), mat, 0.012, 4)
    bd = rail.modifiers.new('C', 'SIMPLE_DEFORM'); bd.deform_method = 'BEND'; bd.deform_axis = 'Z'; bd.angle = math.radians(-40); rail.modifiers.move(1, 0)
    P.append(rail)
    lr = box(name + '_Traverse2', coll, (0.46, 0.025, 0.05), (0, by + 0.035, sh + 0.13), mat, 0.01, 4)
    P.append(lr)
    for p in P: p.parent = root
    return root

# ---------------------------------------------------------------- MONDE 1 : collines
def hills_z(x, y):
    z = 7.0 * noise.noise(Vector((x / 90.0, y / 90.0, 0.3)))
    z += 3.0 * noise.noise(Vector((x / 35.0 + 5, y / 35.0, 1.7)))
    z += 0.35 * noise.noise(Vector((x / 6.0, y / 6.0, 4.2)))
    # vallon doux le long du chemin de caméra (x ~ 0)
    z -= 2.5 * math.exp(-(x / 18.0) ** 2)
    return z

def build_collines(A):
    sc, coll = new_world_scene('W_Collines', sun_elev=38, sun_rot=210, strength=0.55, air=1.2, dust=0.6)
    grass = noisy_material('Herbe', (0.025, 0.09, 0.012), (0.07, 0.2, 0.025), scale=0.04, rough=(0.75, 0.95), bump=0.4)
    ground = grid_mesh('GROUND_Collines', coll, 420, 420, 260, 260, hills_z, grass)
    white = principled('Plastique_Blanc', (0.82, 0.83, 0.8), 0.32, coat=0.2)
    chair = monobloc_chair('PROP_Chaise', coll, white, A)
    cx, cy = 3.0, 40.0
    chair.location = (cx, cy, hills_z(cx, cy) - 0.02); chair.rotation_euler.z = math.radians(160)
    cm = cloud_material('Nuage_Blanc', (1, 1, 1), density=0.09)
    random.seed(4)
    for i in range(14):
        ang = random.uniform(-1.3, 1.3) + (math.pi if i % 5 == 0 else 0)
        d = random.uniform(220, 380)
        add_cloud(coll, cm, (math.sin(ang) * d, math.cos(ang) * d + 40, random.uniform(110, 190)),
                  (random.uniform(160, 260), random.uniform(130, 220), random.uniform(90, 140)), random.uniform(0, 3))
    path = [(0.4, -10, 0), (0.3, 5, 0), (0.6, 18, 0), (1.4, 30, 0), (1.8, 33.1, 0)]
    path = [(x, y, hills_z(x, y) + 1.6) for x, y, _ in path]
    look = [(0, 30, 0), (1, 45, 0), (2.5, 45, 0), (3, 42, 0), (3, 40, 0)]
    look = [(x, y, hills_z(x, y) + (1.4 if i == 0 else 2.0)) for i, (x, y, _) in enumerate(look)]
    meta = dict(camera=dict(path=[yup(p) for p in path], look=[yup(p) for p in look], fov=42, speed=0.32, drift=0.006, parallax=0.4),
                fog=dict(color=[0.55, 0.68, 0.9], density=0.004), exposure=1.0, skyExposure=1.0,
                grass=dict(area=dict(cx=0.0, hw=14.0, z0=yup((0, 45, 0))[2], z1=yup((0, -12, 0))[2]), count=70000, color=[0.03, 0.1, 0.015]),
                dustColor=[1, 1, 0.9], dustAmount=0.25, textures=dict(ground=4096, props=1024))
    groups = {'ground': ([ground], (4096, 4096), 'planar'), 'props': ([o for o in chair.children_recursive if o.type == 'MESH'], (1024, 1024), 'smart')}
    return sc, coll, meta, groups, (0.5, 20, 3)

# ---------------------------------------------------------------- MONDE 2 : arrêt de bus
def build_arret(A):
    box, rod, cyl = A['box'], A['rod'], A['cyl']
    sc, coll = new_world_scene('W_Arret', strength=0.35, night=True)
    asph = noisy_material('Asphalte', (0.02, 0.022, 0.03), (0.05, 0.05, 0.06), scale=0.3, rough=(0.45, 0.85), bump=0.3)
    side = noisy_material('Trottoir', (0.08, 0.08, 0.09), (0.15, 0.15, 0.16), scale=0.5, rough=(0.7, 0.9), bump=0.2)
    dirt = noisy_material('Terre', (0.02, 0.025, 0.035), (0.05, 0.05, 0.06), scale=0.1, rough=(0.8, 1.0), bump=0.5)
    # route + trottoir : une seule grille (UV planaire), le trottoir est une marche à x > 3.5
    def road_z(x, y):
        wx = x + 1.0
        return 0.0 if wx < 3.45 else (0.15 if wx > 3.62 else 0.15 * (wx - 3.45) / 0.17)
    road_mat = bpy.data.materials.get('Route_Trottoir') or bpy.data.materials.new('Route_Trottoir'); road_mat.use_nodes = True
    nt = road_mat.node_tree; b = nt.nodes['Principled BSDF']
    tc = nt.nodes.new('ShaderNodeTexCoord'); sep = nt.nodes.new('ShaderNodeSeparateXYZ'); nt.links.new(tc.outputs['Object'], sep.inputs[0])
    st = nt.nodes.new('ShaderNodeMath'); st.operation = 'GREATER_THAN'; st.inputs[1].default_value = 2.5; nt.links.new(sep.outputs['X'], st.inputs[0])
    n1 = nt.nodes.new('ShaderNodeTexNoise'); n1.inputs['Scale'].default_value = 4; n1.inputs['Detail'].default_value = 10; nt.links.new(tc.outputs['Object'], n1.inputs['Vector'])
    ca = nt.nodes.new('ShaderNodeMix'); ca.data_type = 'RGBA'; nt.links.new(n1.outputs['Fac'], ca.inputs[0]); ca.inputs[6].default_value = (0.018, 0.02, 0.028, 1); ca.inputs[7].default_value = (0.05, 0.05, 0.06, 1)
    cs = nt.nodes.new('ShaderNodeMix'); cs.data_type = 'RGBA'; nt.links.new(n1.outputs['Fac'], cs.inputs[0]); cs.inputs[6].default_value = (0.09, 0.09, 0.1, 1); cs.inputs[7].default_value = (0.16, 0.16, 0.17, 1)
    cm_ = nt.nodes.new('ShaderNodeMix'); cm_.data_type = 'RGBA'; nt.links.new(st.outputs[0], cm_.inputs[0]); nt.links.new(ca.outputs[2], cm_.inputs[6]); nt.links.new(cs.outputs[2], cm_.inputs[7])
    nt.links.new(cm_.outputs[2], b.inputs['Base Color'])
    rr = nt.nodes.new('ShaderNodeMapRange'); rr.inputs['To Min'].default_value = 0.35; rr.inputs['To Max'].default_value = 0.85; nt.links.new(n1.outputs['Fac'], rr.inputs['Value']); nt.links.new(rr.outputs[0], b.inputs['Roughness'])
    route = grid_mesh('GROUND_Route', coll, 11, 240, 80, 480, road_z, road_mat); route.location.x = 1.0
    champ = grid_mesh('GROUND_Champ', coll, 600, 600, 60, 60, lambda x, y: (-0.03 if abs(x - 1) < 6 else 0.15 * noise.noise(Vector((x / 20, y / 20, 0))) - 0.03), dirt)
    lines = principled('Peinture', (0.6, 0.6, 0.55), 0.6)
    props = []
    for i in range(-17, 17):
        props.append(box('LIGNE', coll, (0.12, 3.0, 0.004), (0, i * 7.0, 0.002), lines))
    metal = principled('Metal_Abri', (0.05, 0.05, 0.06), 0.4, metal=1.0)
    roofm = principled('Toit_Abri', (0.03, 0.035, 0.05), 0.5)
    glass = principled('Verre_Depoli', (0.55, 0.5, 0.75), 0.35, transmission=0.6)
    tube = principled('Neon', (1, 1, 1), 0.3, emit=(0.95, 0.85, 1.0), emit_strength=25)
    pc = (5.2, 30.0)
    sx, sy, sh = 2.8, 1.4, 2.4
    P = []
    for dx in (-1, 1):
        for dy in (-1, 1):
            P.append(box('ABRI_Poteau', coll, (0.06, 0.06, sh), (pc[0] + dx * sx / 2, pc[1] + dy * sy / 2, sh / 2 + 0.15), metal, 0.005))
    P.append(box('ABRI_Toit', coll, (sx + 0.5, sy + 0.4, 0.12), (pc[0], pc[1], sh + 0.21), roofm, 0.01))
    P.append(box('ABRI_Rebord', coll, (sx + 0.52, sy + 0.42, 0.03), (pc[0], pc[1], sh + 0.135), metal, 0.004))
    # vitres : fond + côtés
    P.append(box('ABRI_Vitre', coll, (sx, 0.02, sh - 0.2), (pc[0], pc[1] + sy / 2, sh / 2 + 0.2), glass))
    for dx in (-1, 1):
        P.append(box('ABRI_Vitre', coll, (0.02, sy, sh - 0.2), (pc[0] + dx * sx / 2, pc[1], sh / 2 + 0.2), glass))
    P.append(box('ABRI_Neon', coll, (1.4, 0.06, 0.04), (pc[0], pc[1], sh + 0.12), tube))
    bench = principled('Banc', (0.12, 0.06, 0.05), 0.5)
    P.append(box('ABRI_Banc', coll, (1.8, 0.38, 0.05), (pc[0], pc[1] + 0.35, 0.62), bench, 0.01))
    for dx in (-0.75, 0.75):
        P.append(box('ABRI_BancPied', coll, (0.05, 0.3, 0.47), (pc[0] + dx, pc[1] + 0.35, 0.385), metal))
    sign = principled('Panneau', (0.3, 0.3, 0.3), 0.4, emit=(0.6, 0.7, 1.0), emit_strength=3)
    P.append(box('ABRI_Horaires', coll, (0.35, 0.03, 0.5), (pc[0] - 1.0, pc[1] + sy / 2 - 0.03, 1.4), sign))
    l = bpy.data.lights.new('Lum_Abri', 'AREA'); l.size = 1.4; l.size_y = 0.3; l.shape = 'RECTANGLE'; l.energy = 160; l.color = (0.92, 0.8, 1.0)
    lo = bpy.data.objects.new('Lum_Abri', l); coll.objects.link(lo); lo.location = (pc[0], pc[1], sh + 0.08)
    # poteau électrique + câbles
    wood = noisy_material('Bois_Poteau', (0.05, 0.035, 0.025), (0.1, 0.07, 0.05), scale=2, rough=(0.7, 0.9))
    poles = []
    for k, py in enumerate((-40, 0, 40, 80, 120)):
        poles.append(Vector((-5.5, py + 12, 0)))
        P.append(cyl('POTEAU', coll, 0.14, 0.11, 9.5, (-5.5, py + 12, 4.75), mat=wood, verts=16))
        P.append(box('POTEAU_Bras', coll, (1.6, 0.1, 0.1), (-5.5, py + 12, 8.9), wood))
    cable = principled('Cable', (0.01, 0.01, 0.01), 0.5)
    for a, b in zip(poles[:-1], poles[1:]):
        for off in (-0.7, 0.0, 0.7):
            pts = []
            for i in range(13):
                t = i / 12; p = a.lerp(b, t); p = Vector((p.x + off, p.y, 8.95 - 1.1 * 4 * t * (1 - t)))
                pts.append(p)
            for p1, p2 in zip(pts[:-1], pts[1:]):
                P.append(rod('CABLE', coll, p1, p2, 0.012, cable, 6))
    # lampadaire lointain éteint, borne
    props += P
    # nuages roses illuminés de l'intérieur
    cm = cloud_material('Nuage_Rose', (0.85, 0.55, 0.85), density=0.07, emission=(1.0, 0.45, 0.8), emis_strength=0.012, scale=1.8)
    random.seed(11)
    for i in range(9):
        add_cloud(coll, cm, (random.uniform(-220, 220), random.uniform(230, 340), random.uniform(90, 170)),
                  (random.uniform(200, 320), random.uniform(150, 240), random.uniform(150, 220)), random.uniform(0, 3))
    pink = bpy.data.lights.new('Lueur_Nuages', 'AREA'); pink.size = 200; pink.energy = 2.0e5; pink.color = (1.0, 0.5, 0.85)
    po = bpy.data.objects.new('Lueur_Nuages', pink); coll.objects.link(po); po.location = (0, 260, 120); po.rotation_euler = (math.radians(-120), 0, 0)
    path = [(2.2, -30, 1.65), (2.4, -10, 1.65), (2.6, 8, 1.65), (2.8, 20, 1.62), (3.0, 25.5, 1.6)]
    look = [(3, 40, 4), (4, 40, 3), (5, 35, 2), (5.2, 31, 1.4), (5.2, 30.5, 1.2)]
    meta = dict(camera=dict(path=[yup(p) for p in path], look=[yup(p) for p in look], fov=44, speed=0.3, drift=0.005, parallax=0.35),
                fog=dict(color=[0.05, 0.05, 0.12], density=0.012), exposure=1.0, skyExposure=1.0,
                dustColor=[0.9, 0.8, 1.0], dustAmount=0.4, textures=dict(ground=4096, props=2048))
    groups = {'route': ([route], (256, 4096), 'planar'), 'champ': ([champ], (1024, 1024), 'planar'), 'props': ([o for o in props if o.type == 'MESH'], (2048, 2048), 'smart')}
    return sc, coll, meta, groups, (2.6, 8, 1.65)

# ---------------------------------------------------------------- MONDE 3 : train sur le miroir
def build_train(A):
    box, rod, cyl = A['box'], A['rod'], A['cyl']
    sc, coll = new_world_scene('W_Train', sun_elev=6, sun_rot=250, strength=0.5, air=2.0, dust=2.5, ozone=1.5)
    ballast = noisy_material('Ballast', (0.06, 0.05, 0.05), (0.14, 0.12, 0.11), scale=3, rough=(0.8, 1.0), bump=0.6)
    railm = principled('Rail', (0.3, 0.28, 0.27), 0.35, metal=1.0)
    sleeper = principled('Traverse', (0.09, 0.07, 0.06), 0.8)
    P = []
    track = [box('PISTE_Ballast', coll, (2.6, 400, 0.12), (0, 40, 0.03), ballast, 0.02)]
    for dx in (-0.72, 0.72):
        track.append(box('RAIL', coll, (0.07, 400, 0.14), (dx, 40, 0.16), railm, 0.005))
    # traverses : un objet + modificateur tableau
    tr = box('TRAVERSES', coll, (2.2, 0.24, 0.1), (0, -160, 0.1), sleeper, 0.01)
    ar = tr.modifiers.new('A', 'ARRAY'); ar.count = 660; ar.relative_offset_displace = (0, 2.5, 0)
    track.append(tr)
    body = principled('Caisse_Creme', (0.58, 0.45, 0.33), 0.45, coat=0.3)
    stripe = principled('Bande_Brune', (0.22, 0.1, 0.05), 0.4, coat=0.3)
    win = principled('Vitres_Train', (0.01, 0.012, 0.015), 0.08, coat=1.0)
    under = principled('Chassis', (0.03, 0.03, 0.03), 0.7)
    head = principled('Phare', (1, 1, 1), 0.2, emit=(1.0, 0.95, 0.8), emit_strength=30)
    tail = principled('Feu_Rouge', (1, 0.1, 0.05), 0.3, emit=(1.0, 0.08, 0.03), emit_strength=15)
    L, W, H = 20.0, 2.9, 3.2
    for car in range(3):
        y0 = 40.0 + car * (L + 0.6)
        P.append(box('TRAIN_Caisse', coll, (W, L, H - 0.6), (0, y0, 0.95 + (H - 0.6) / 2), body, 0.12, 4))
        P.append(box('TRAIN_Toit', coll, (W - 0.2, L - 0.3, 0.25), (0, y0, 0.95 + H - 0.55), body, 0.1, 4))
        P.append(box('TRAIN_Bande', coll, (W + 0.02, L - 0.1, 0.18), (0, y0, 1.55), stripe))
        P.append(box('TRAIN_Chassis', coll, (W - 0.4, L - 1.0, 0.6), (0, y0, 0.62), under, 0.03))
        for sx in (-1, 1):
            for i in range(8):
                yy = y0 - L / 2 + 1.6 + i * 2.3
                if i in (2, 5):
                    P.append(box('TRAIN_Porte', coll, (0.03, 1.2, 2.0), (sx * (W / 2 + 0.005), yy, 2.0), win if False else stripe))
                    P.append(box('TRAIN_PorteVitre', coll, (0.035, 0.45, 0.8), (sx * (W / 2 + 0.008), yy, 2.4), win))
                else:
                    P.append(box('TRAIN_Fenetre', coll, (0.03, 1.5, 0.85), (sx * (W / 2 + 0.005), yy, 2.35), win, 0.02))
            for by in (y0 - L / 2 + 3, y0 + L / 2 - 3):
                for wy in (-0.9, 0.9):
                    P.append(cyl('TRAIN_Roue', coll, 0.43, 0.43, 0.12, (sx * 0.72, by + wy, 0.62), rot=(0, math.pi / 2, 0), mat=under, verts=24))
        if car == 0:
            yf = y0 - L / 2 - 0.02
            for wx in (-0.75, 0.75):
                P.append(box('TRAIN_Pare_Brise', coll, (1.15, 0.04, 0.95), (wx * 0.85, yf, 2.45), win, 0.03))
            P.append(box('TRAIN_Porte_Avant', coll, (0.6, 0.05, 1.9), (0, yf, 1.95), stripe, 0.02))
            for hx in (-1.05, 1.05):
                P.append(cyl('TRAIN_Phare', coll, 0.1, 0.1, 0.06, (hx, yf - 0.02, 1.25), rot=(math.pi / 2, 0, 0), mat=head, verts=20))
                P.append(cyl('TRAIN_Feu', coll, 0.06, 0.06, 0.06, (hx, yf - 0.02, 3.15), rot=(math.pi / 2, 0, 0), mat=tail, verts=16))
            P.append(box('TRAIN_Girouette', coll, (1.2, 0.04, 0.25), (0, yf, 3.3), principled('Girouette', (0.1, 0.1, 0.1), 0.3, emit=(1, 0.75, 0.3), emit_strength=3)))
    cm = cloud_material('Nuage_Pastel', (1.0, 0.9, 0.9), density=0.08, scale=2.0)
    random.seed(21)
    for i in range(22):
        ang = random.uniform(-math.pi, math.pi); d = random.uniform(140, 330)
        add_cloud(coll, cm, (math.sin(ang) * d, math.cos(ang) * d + 80, random.uniform(70, 200)),
                  (random.uniform(140, 240), random.uniform(110, 200), random.uniform(70, 120)), random.uniform(0, 3))
    path = [(-14, -25, 1.3), (-12, 0, 1.25), (-10.5, 20, 1.2), (-9.0, 32, 1.15), (-7.0, 36, 1.1)]
    look = [(0, 40, 2), (0, 45, 2), (0, 45, 2), (0, 42, 1.8), (0, 38, 1.8)]
    meta = dict(camera=dict(path=[yup(p) for p in path], look=[yup(p) for p in look], fov=40, speed=0.3, drift=0.005, parallax=0.5),
                fog=dict(color=[0.78, 0.72, 0.86], density=0.0025), exposure=1.0, skyExposure=1.0,
                water=dict(size=[700, 700], y=0.0, strength=0.92, tint=[1.0, 0.97, 0.97], base=[0.45, 0.4, 0.46]),
                dustColor=[1, 0.95, 0.95], dustAmount=0.15, textures=dict(ground=1024, props=4096))
    groups = {'piste': (track, (2048, 2048), 'smart'), 'props': ([o for o in P if o.type == 'MESH'], (4096, 4096), 'smart')}
    return sc, coll, meta, groups, (-9, 20, 2)

# ---------------------------------------------------------------- pipeline : ciel, cuisson, export
def render_sky(sc, coll, cam_loc, out_path, res=(4096, 2048), samples=64):
    cd = bpy.data.cameras.new('PanoCam'); cd.type = 'PANO'
    try: cd.panorama_type = 'EQUIRECTANGULAR'
    except Exception: cd.cycles.panorama_type = 'EQUIRECTANGULAR'
    cam = bpy.data.objects.new('PanoCam', cd); coll.objects.link(cam)
    cam.location = cam_loc; cam.rotation_euler = (math.radians(90), 0, 0)
    sc.camera = cam
    hidden = []
    for o in coll.objects:
        if o.type in ('MESH', 'LIGHT') and not o.name.startswith('NUAGE') and not o.name.startswith('Lueur'):
            if not o.hide_render: o.hide_render = True; hidden.append(o)
    for o in coll.objects:
        if o.name.startswith('NUAGE'): o.hide_render = False
    r = sc.render; r.resolution_x, r.resolution_y = res; r.resolution_percentage = 100
    sc.cycles.samples = samples; sc.cycles.use_denoising = True
    r.image_settings.file_format = 'OPEN_EXR'; r.image_settings.color_depth = '16'
    r.filepath = out_path
    bpy.ops.render.render(write_still=True, scene=sc.name)
    for o in hidden: o.hide_render = False
    r.image_settings.file_format = 'PNG'

def bake_world(sc, wid, groups, samples=48):
    """groups : {clé: (objets, (largeur, hauteur), 'planar'|'smart')}"""
    bpy.context.window.scene = sc
    vl = bpy.context.view_layer
    # appliquer modificateurs + détacher
    allo = [o for g in groups.values() for o in g[0]]
    bpy.ops.object.select_all(action='DESELECT')
    for o in allo:
        if o.modifiers: o.select_set(True)
    sel = [o for o in allo if o.select_get()]
    if sel:
        vl.objects.active = sel[0]; bpy.ops.object.convert(target='MESH')
    for o in allo:
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
    sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.use_denoising = False
    imgs = {}
    for key, g in groups.items():
        objs, size, mode = g[0], g[1], g[2]
        glossy = g[3] if len(g) > 3 else True
        if mode == 'smart': uv_unwrap(objs, 0.004)
        else:
            for o in objs:
                uv = o.data.uv_layers.get('BakeUV'); o.data.uv_layers.active = uv; uv.active_render = True
        img = bpy.data.images.new(f'{wid}_{key}', size[0], size[1], float_buffer=True)
        setup_bake_mats(objs, img, key)
        do_bake(objs, {'EMIT', 'DIRECT', 'INDIRECT', 'DIFFUSE', 'TRANSMISSION'} | ({'GLOSSY'} if glossy else set()))
        img.filepath_raw = f'{MAGW}/{wid}_{key}.exr'; img.file_format = 'OPEN_EXR'; img.save()
        imgs[key] = img
    return imgs

def export_world(sc, wid, groups, meta):
    bpy.context.window.scene = sc
    objs = []
    for key, g in groups.items():
        lst = g[0]
        m = bpy.data.materials.get(f'BAKED_{wid}_{key}') or bpy.data.materials.new(f'BAKED_{wid}_{key}')
        prefix = 'GROUND' if key in ('ground', 'route', 'champ') else 'PROP'
        j = join(lst, f'{prefix}_{key}', m)
        objs.append(j)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=f'{MAGW}/{wid}.glb', export_format='GLB', use_selection=True, export_yup=True,
        export_apply=False, export_materials='EXPORT', export_cameras=False, export_lights=False, export_animations=False, export_texcoords=True, export_normals=True)
    meta['textures'] = {k: f'{wid}_{k}.jpg' for k in groups}
    meta['sky'] = f'{wid}_sky.jpg'
    with open(f'{MAGW}/{wid}.json', 'w') as f: json.dump(meta, f, indent=1)

# ---------------------------------------------------------------- MONDE 3 bis : maglev réaliste sur voie surélevée
def superellipse_ring(a, b, n, seg):
    pts = []
    for i in range(seg):
        t = 2 * math.pi * i / seg
        c, s = math.cos(t), math.sin(t)
        x = a * math.copysign(abs(c) ** (2 / n), c)
        z = b * math.copysign(abs(s) ** (2 / n), s)
        pts.append((x, z))
    return pts

def maglev_car(name, coll, mats, y0, L, nose_front=False, nose_back=False, W=3.35, H=3.5, bottom=0.0, nose_len=11.0, seg=56, rpm=4):
    """Caisse lissée par sections. Avant = -Y. mats : dict peinture/vitre/joint/bande."""
    bm = bmesh.new()
    n_r = int(L * rpm) + 1
    rings = []
    meta = []
    for i in range(n_r):
        yl = L * i / (n_r - 1)
        # profil du nez (canard) : largeur et hauteur réduites, base presque plate
        wf, hf, t = 1.0, 1.0, 1.0
        if nose_front and yl < nose_len:
            t = yl / nose_len
        if nose_back and (L - yl) < nose_len:
            t = (L - yl) / nose_len
        if t < 1.0:
            wf = max(0.16, (1 - (1 - t) ** 2.2) ** 0.5)
            hf = max(0.2, (1 - (1 - t) ** 1.5) ** 0.75)
        a = W / 2 * wf; b = H / 2 * hf
        zc = bottom + b
        ring = []
        for (x, z) in superellipse_ring(a, b, 3.3 if t > 0.5 else 2.6, seg):
            ring.append(bm.verts.new((x, y0 + yl, zc + z)))
        rings.append(ring); meta.append((yl, t, a, b, zc))
    for r in range(n_r - 1):
        for i in range(seg):
            j = (i + 1) % seg
            f = bm.faces.new((rings[r][i], rings[r][j], rings[r + 1][j], rings[r + 1][i]))
            f.smooth = True
            yl, t, a, b, zc = meta[r]
            ym = y0 + (yl + meta[r + 1][0]) / 2
            cx = sum(v.co.x for v in f.verts) / 4; cz = sum(v.co.z for v in f.verts) / 4
            xr = cx / max(a, 0.01); zr = (cz - zc) / max(b, 0.01)
            mi = 0   # peinture
            nose_t = t if (nose_front and yl < nose_len) or (nose_back and L - yl < nose_len) else 1.0
            # pare-brise noir enveloppant (comme la référence)
            if nose_t < 0.9 and nose_t > 0.32 and zr > 0.12 - (0.9 - nose_t) * 0.6 and abs(xr) < 0.98:
                mi = 1
            # hublots passagers
            elif nose_t >= 0.999 and 0.18 < zr < 0.55 and abs(xr) > 0.9:
                p = (yl % 1.55)
                if 0.25 < p < 1.2 and 1.6 < yl < L - 1.6: mi = 1
            # bande décorative fine
            elif nose_t > 0.5 and -0.42 < zr < -0.36 and abs(xr) > 0.85:
                mi = 3
            # joints de caisse
            if (yl < 0.35 and not nose_front) or (L - yl < 0.35 and not nose_back):
                mi = 2
            f.material_index = mi
    # capuchons
    if not nose_front: bm.faces.new(list(reversed(rings[0])))
    else:
        c = bm.verts.new((0, y0 - 0.05, meta[0][4]))
        for i in range(seg): bm.faces.new((c, rings[0][(i + 1) % seg], rings[0][i]))
    if not nose_back: bm.faces.new(rings[-1])
    else:
        c = bm.verts.new((0, y0 + L + 0.05, meta[-1][4]))
        for i in range(seg): bm.faces.new((c, rings[-1][i], rings[-1][(i + 1) % seg]))
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free()
    for m in (mats['peinture'], mats['vitre'], mats['joint'], mats['bande']): me.materials.append(m)
    o = bpy.data.objects.new(name, me); coll.objects.link(o)
    o.modifiers.new('S', 'SUBSURF').levels = 1
    return o

def sweep_beam(name, coll, pts, w, t, mat):
    """Poutre continue de section rectangulaire balayée le long d'une polyligne (plan XZ)."""
    bm = bmesh.new(); rings = []
    for i, p in enumerate(pts):
        tg = (pts[min(i + 1, len(pts) - 1)] - pts[max(i - 1, 0)]).normalized()
        side = tg.cross(Vector((0, 1, 0))).normalized()   # dans le plan de l'arche
        depth = Vector((0, 1, 0))
        ring = [bm.verts.new(p + side * sx * w / 2 + depth * sy * t / 2) for sx, sy in ((-1, -1), (1, -1), (1, 1), (-1, 1))]
        rings.append(ring)
    for a, b in zip(rings[:-1], rings[1:]):
        for k in range(4):
            bm.faces.new((a[k], a[(k + 1) % 4], b[(k + 1) % 4], b[k]))
    bm.faces.new(rings[0][::-1]); bm.faces.new(rings[-1])
    bmesh.ops.recalc_face_normals(bm, faces=bm.faces)
    me = bpy.data.meshes.new(name); bm.to_mesh(me); bm.free(); me.materials.append(mat)
    o = bpy.data.objects.new(name, me); coll.objects.link(o)
    bv = o.modifiers.new('B', 'BEVEL'); bv.width = 0.05; bv.segments = 3; bv.limit_method = 'ANGLE'; bv.angle_limit = math.radians(50)
    return o

def build_train(A):
    box, rod, cyl = A['box'], A['rod'], A['cyl']
    sc, coll = new_world_scene('W_Train', sun_elev=11, sun_rot=250, strength=0.5, air=2.0, dust=2.5, ozone=1.5)
    paint = principled('Maglev_Peinture', (0.8, 0.81, 0.82), 0.2, coat=1.0)
    glass = principled('Maglev_Vitre', (0.004, 0.005, 0.007), 0.05, coat=1.0)
    joint = principled('Maglev_Joint', (0.01, 0.01, 0.012), 0.5)
    stripe = principled('Maglev_Bande', (0.05, 0.06, 0.08), 0.3, coat=0.5)
    mats = dict(peinture=paint, vitre=glass, joint=joint, bande=stripe)
    concrete = noisy_material('Beton_Voie', (0.42, 0.42, 0.43), (0.62, 0.62, 0.63), scale=0.6, rough=(0.55, 0.8), bump=0.25)
    dark = principled('Fente_Voie', (0.02, 0.022, 0.025), 0.6)
    lamp = principled('Phare_Maglev', (1, 1, 1), 0.2, emit=(1.0, 0.97, 0.9), emit_strength=40)
    G = 7.0       # dessus de la voie
    track, P = [], []
    # voie : blocs de 6 m avec joints, fente latérale, rails supérieurs
    blk = box('VOIE_Bloc', coll, (2.6, 5.94, 1.8), (0, -180, G - 0.9), concrete, 0.03)
    a = blk.modifiers.new('A', 'ARRAY'); a.count = 84; a.relative_offset_displace = (0, 1.0101, 0); blk.modifiers.move(1, 0)
    track.append(blk)
    for sx in (-1, 1):
        sl = box('VOIE_Fente', coll, (0.04, 5.6, 0.12), (sx * 1.305, -180, G - 0.75), dark)
        a = sl.modifiers.new('A', 'ARRAY'); a.count = 84; a.relative_offset_displace = (0, 1.0727, 0); track.append(sl)
        rl = box('VOIE_Rail', coll, (0.28, 504, 0.12), (sx * 0.85, 72, G + 0.06), concrete, 0.02); track.append(rl)
        lip = box('VOIE_Levre', coll, (0.25, 504, 0.35), (sx * 1.42, 72, G - 0.2), concrete, 0.03); track.append(lip)
    # piliers en arche (deux jambes cintrées par pile)
    for k in range(17):
        py = -170 + k * 30
        track.append(box('PILE_Chapeau', coll, (3.4, 1.6, 0.7), (0, py, G - 2.15), concrete, 0.06))
        for sx in (-1, 1):
            pts = []
            for i in range(13):
                u = i / 12
                x = sx * (1.2 + 2.9 * math.sin(u * math.pi / 2))
                z = (G - 2.3) - (G + 1.0) * u
                pts.append(Vector((x, py, z)))
            track.append(sweep_beam('PILE_Jambe', coll, pts, 0.75, 0.9, concrete))
    # train : motrice (nez), 2 voitures, motrice arrière
    L1, L2 = 27.0, 25.0
    cars = []
    y = 40.0
    specs = [(L1, True, False), (L2, False, False), (L2, False, False), (L1, False, True)]
    for i, (L, nf, nb) in enumerate(specs):
        cars.append(maglev_car(f'MAGLEV_Caisse{i}', coll, mats, y, L, nose_front=nf, nose_back=nb, bottom=G + 0.22))
        # jupes qui enserrent la voie
        for sx in (-1, 1):
            P.append(box(f'MAGLEV_Jupe{i}', coll, (0.12, L - (11 if (nf or nb) else 0.8), 1.25), (sx * 1.6, y + L / 2 + (5.2 if nf else -5.2 if nb else 0), G - 0.25), paint, 0.04))
        # soufflet entre voitures
        if i < 3:
            P.append(box(f'MAGLEV_Soufflet{i}', coll, (2.9, 0.7, 3.0), (0, y + L + 0.25, G + 1.8), joint, 0.15))
        y += L + 0.5
    # phares + feux
    for sx in (-1, 1):
        hl = cyl('MAGLEV_Phare', coll, 0.16, 0.16, 0.05, (sx * 0.62, 40.0 + 3.0, G + 0.95), rot=(math.pi / 2, 0, sx * 0.5), mat=lamp, verts=24)
        P.append(hl)
    P += cars
    path = [(-22, -30, 1.6), (-19, -5, 1.6), (-15, 15, 1.6), (-11, 28, 1.6), (-8.5, 34, 1.6)]
    look = [(0, 45, 8.5), (0, 45, 8.5), (0, 44, 8.6), (0, 43, 8.8), (0, 42, 8.6)]
    meta = dict(camera=dict(path=[yup(p) for p in path], look=[yup(p) for p in look], fov=40, speed=0.3, drift=0.005, parallax=0.5),
                fog=dict(color=[0.78, 0.72, 0.86], density=0.0025), exposure=1.0, skyExposure=1.0,
                water=dict(size=[900, 900], y=0.0, strength=0.92, tint=[1.0, 0.97, 0.97], base=[0.45, 0.4, 0.46]),
                reflect=dict(props=0.55),
                dustColor=[1, 0.95, 0.95], dustAmount=0.15)
    groups = {'piste': (track, (2048, 2048), 'smart', False), 'props': ([o for o in P if o.type == 'MESH'], (4096, 4096), 'smart', False)}
    return sc, coll, meta, groups, (-9, 20, 2)
