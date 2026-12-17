# Cuisson Cycles + export glTF des salles de Magnolia — à exécuter dans Blender (TV_Souvenirs.blend)
import bpy, os, json, math
from mathutils import Vector

MAG = os.path.expanduser('~/Documents/GitHub/Magnolia/bake_sources')
OUT = os.path.expanduser('~/Documents/GitHub/Magnolia/public/assets')
os.makedirs(MAG + '/rooms', exist_ok=True); os.makedirs(OUT + '/rooms', exist_ok=True)
ENV_KEYS = ['_Sol', '_Mur', '_Table', '_Banc', '_Selette', '_Tuyau', '_Cable', '_Support', '_Applique']

def yup(v): return [round(v[0], 4), round(v[2], 4), round(-v[1], 4)]

def root_of(o):
    while o.parent: o = o.parent
    return o

def prepare_scene(sn):
    sc = bpy.data.scenes[sn]; bpy.context.window.scene = sc
    vl = bpy.context.view_layer
    meshes = [o for o in sc.objects if o.type == 'MESH']
    info = {o.name: root_of(o).name for o in meshes}
    bpy.ops.object.select_all(action='DESELECT')
    for o in meshes:
        if o.modifiers: o.select_set(True)
    sel = [o for o in meshes if o.select_get()]
    if sel:
        vl.objects.active = sel[0]; bpy.ops.object.convert(target='MESH')
    meshes = [o for o in sc.objects if o.type == 'MESH']
    for o in meshes:
        mw = o.matrix_world.copy(); o.parent = None; o.matrix_world = mw
    return sc, meshes, info

def is_screen(o):
    for s in o.material_slots:
        m = s.material
        if m and m.use_nodes and 'Ecran' in m.node_tree.nodes and m.node_tree.nodes['Ecran'].type == 'GROUP': return True
    return False

def classify(meshes, info):
    groups = {'ENV': [], 'PROPS': [], 'SCREENS': [], 'HIDE': []}; movers = {}
    for o in meshes:
        r = info.get(o.name, o.name)
        if 'Brume' in o.name: groups['HIDE'].append(o); continue
        if is_screen(o): groups['SCREENS'].append(o); continue
        if r.endswith('_Chaise'): movers.setdefault('CHAISE__' + r, []).append(o); continue
        if '_TV_' in r or '_Ecran_' in r: movers.setdefault('TV__' + r, []).append(o); continue
        if any(k in o.name for k in ENV_KEYS) or any(k in r for k in ENV_KEYS): groups['ENV'].append(o); continue
        groups['PROPS'].append(o)
    return groups, movers

def uv_unwrap(objs, margin):
    vl = bpy.context.view_layer
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs:
        me = o.data
        uv = me.uv_layers.get('BakeUV') or me.uv_layers.new(name='BakeUV')
        me.uv_layers.active = uv; uv.active_render = True
        o.select_set(True)
    vl.objects.active = objs[0]
    bpy.ops.object.mode_set(mode='EDIT')
    bpy.ops.mesh.select_all(action='SELECT')
    bpy.ops.uv.smart_project(angle_limit=math.radians(60), island_margin=margin, area_weight=0.0, correct_aspect=True, scale_to_bounds=False)
    bpy.ops.uv.pack_islands(rotate=True, margin=margin)
    bpy.ops.object.mode_set(mode='OBJECT')

def setup_bake_mats(objs, img, tag):
    cache = {}
    fallback = bpy.data.materials.get('Plastique_Noir') or bpy.data.materials.new('Fallback')
    for o in objs:
        if not o.material_slots: o.data.materials.append(fallback)
        for s in o.material_slots:
            m = s.material or fallback
            if not m.use_nodes: m.use_nodes = True
            if m.name not in cache:
                c = m.copy(); c.name = m.name + '__' + tag
                n = c.node_tree.nodes.new('ShaderNodeTexImage'); n.image = img; n.name = 'BAKE_TARGET'
                c.node_tree.nodes.active = n; n.select = True
                cache[m.name] = c
            s.material = cache[m.name]

def do_bake(objs, passes):
    vl = bpy.context.view_layer
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    vl.objects.active = objs[0]
    bpy.ops.object.bake(type='COMBINED', pass_filter=passes, margin=10, margin_type='EXTEND', use_clear=True)

def final_mat(name):
    m = bpy.data.materials.get(name) or bpy.data.materials.new(name); m.use_nodes = True
    return m

def join(objs, name, mat=None, keep_uv='BakeUV'):
    vl = bpy.context.view_layer
    for o in objs:
        me = o.data
        for uv in list(me.uv_layers):
            if uv.name != keep_uv: me.uv_layers.remove(uv)
        if mat: me.materials.clear(); me.materials.append(mat)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    vl.objects.active = objs[0]
    if len(objs) > 1: bpy.ops.object.join()
    j = vl.objects.active; j.name = name; j.data.name = name
    if keep_uv in j.data.uv_layers: j.data.uv_layers[keep_uv].name = 'UVMap'
    return j

def bake_room(sn, prefix, room_res=2048, props_res=4096, samples=72, frame=5, glossy=True):
    sc, meshes, info = prepare_scene(sn)
    sc.frame_set(frame)
    groups, movers = classify(meshes, info)
    for o in groups['HIDE']: o.hide_render = True
    P = groups['PROPS'] + [o for v in movers.values() for o in v]
    uv_unwrap(groups['ENV'], 0.004); uv_unwrap(P, 0.003)
    img_r = bpy.data.images.new(prefix + '_room', room_res, room_res, float_buffer=True)
    img_p = bpy.data.images.new(prefix + '_props', props_res, props_res, float_buffer=True)
    setup_bake_mats(groups['ENV'], img_r, 'R'); setup_bake_mats(P, img_p, 'P')
    sc.render.engine = 'CYCLES'; sc.cycles.samples = samples; sc.cycles.use_denoising = False
    sc.render.bake.use_selected_to_active = False
    passes = {'EMIT', 'DIRECT', 'INDIRECT', 'DIFFUSE', 'TRANSMISSION'} | ({'GLOSSY'} if glossy else set())
    do_bake(groups['ENV'], passes)
    do_bake(P, passes)
    for img in (img_r, img_p):
        img.filepath_raw = f'{MAG}/rooms/{img.name}.exr'; img.file_format = 'OPEN_EXR'; img.save()
    return sc, groups, movers

def gather_meta(sc, groups):
    cam = sc.camera; mw = cam.matrix_world
    fwd = mw.to_quaternion() @ Vector((0, 0, -1)); up = mw.to_quaternion() @ Vector((0, 1, 0))
    fov_v = 2 * math.degrees(math.atan(18 / cam.data.lens))
    meta = {'camera': {'pos': yup(mw.translation), 'target': yup(mw.translation + fwd * 3), 'up': yup(up), 'fov': round(fov_v, 3), 'focus': cam.data.dof.focus_distance},
            'exposure': sc.view_settings.exposure, 'spots': [], 'points': [], 'areas': [], 'glows': [], 'screens': []}
    for o in sc.objects:
        if o.type != 'LIGHT' or o.hide_render: continue
        L = o.data; q = o.matrix_world.to_quaternion(); d = q @ Vector((0, 0, -1)); p = o.matrix_world.translation
        e = {'name': o.name, 'pos': yup(p), 'dir': yup(d), 'color': list(L.color), 'energy': L.energy}
        if L.type == 'SPOT': e.update(angle=L.spot_size, blend=L.spot_blend); meta['spots'].append(e)
        elif L.type == 'POINT': meta['points'].append(e)
        elif L.type == 'AREA': meta['areas'].append(e)
    for o in sc.objects:
        if o.type == 'MESH' and any(k in o.name for k in ('Ampoule', 'Applique_Verre')):
            em = None
            for s in o.material_slots:
                m = s.material
                if m and m.use_nodes and 'Emission' in m.node_tree.nodes: em = m.node_tree.nodes['Emission'].inputs['Color'].default_value[:3]
            bb = [o.matrix_world @ Vector(c) for c in o.bound_box]; ctr = sum(bb, Vector()) / 8
            meta['glows'].append({'name': o.name, 'pos': yup(ctr), 'color': list(em or (1, 0.8, 0.6)), 'size': max(o.dimensions)})
    for o in groups['SCREENS']:
        m = o.material_slots[0].material; g = m.node_tree.nodes['Ecran']
        meta['screens'].append({'name': 'SCREEN__' + o.name.replace('_Ecran', ''), 'tint': list(g.inputs['Teinte'].default_value[:3]),
            'intensity': g.inputs['Intensite'].default_value, 'style': g.inputs['Style_Neige'].default_value,
            'center': yup(o.matrix_world.translation), 'normal': yup(o.matrix_world.to_quaternion() @ Vector((0, -1, 0)))})
    if groups['HIDE']:
        h = groups['HIDE'][0]; meta['haze'] = {'center': yup(h.matrix_world.translation), 'size': [h.dimensions.x, h.dimensions.z, h.dimensions.y]}
    return meta

def export_room(sn, prefix, groups, movers):
    sc = bpy.data.scenes[sn]; bpy.context.window.scene = sc
    meta = gather_meta(sc, groups)
    mr = final_mat('BAKED_' + prefix + '_room'); mp = final_mat('BAKED_' + prefix + '_props')
    objs = [join(groups['ENV'], 'ENV', mr)]
    if groups['PROPS']: objs.append(join(groups['PROPS'], 'PROPS', mp))
    for k, v in movers.items(): objs.append(join(v, k, mp))
    sm = bpy.data.materials.get('SCREEN') or bpy.data.materials.new('SCREEN')
    for o in groups['SCREENS']:
        nm = 'SCREEN__' + o.name.replace('_Ecran', '')
        for uv in list(o.data.uv_layers):
            if uv.name != 'UVMap': o.data.uv_layers.remove(uv)
        o.data.materials.clear(); o.data.materials.append(sm); o.name = nm; objs.append(o)
    bpy.ops.object.select_all(action='DESELECT')
    for o in objs: o.select_set(True)
    bpy.ops.export_scene.gltf(filepath=f'{OUT}/rooms/{prefix}.glb', export_format='GLB', use_selection=True, export_extras=True, export_yup=True,
        export_apply=False, export_materials='EXPORT', export_cameras=False, export_lights=False, export_animations=False, export_texcoords=True, export_normals=True)
    with open(f'{OUT}/rooms/{prefix}.json', 'w') as f: json.dump(meta, f, indent=1)
    return meta
