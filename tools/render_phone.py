"""Run with Python 3.11 and the Blender 4.3 wheel. Units match the editor."""
import sys
from pathlib import Path
from math import pi, cos, sin, radians
import json
import tempfile

root = Path(__file__).resolve().parents[1]
sys.path.insert(0, str(root / '.tmp-tools/blender'))
import bpy
import numpy as np
from PIL import Image
from mathutils import Vector

model = sys.argv[1]
stickers_only = '--stickers' in sys.argv
slider = model == 'slider'
width = {'slider':184, 'antenna':176, 'metal':202, 'gloss':178}[model]
out = root / 'frontend/public/phones' / model
out.mkdir(parents=True, exist_ok=True)
bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.max_bounces = 3
scene.render.film_transparent = True
scene.render.resolution_x = 440
scene.render.resolution_y = 1060
scene.render.resolution_percentage = 100
scene.view_settings.view_transform = 'Standard'
scene.world = bpy.data.worlds.new('Studio')
scene.world.color = (.15, .16, .18)


def material(name, color, metal=0, rough=.32):
    m = bpy.data.materials.new(name)
    m.use_nodes = True
    inputs = m.node_tree.nodes['Principled BSDF'].inputs
    inputs['Base Color'].default_value = (*color, 1)
    inputs['Metallic'].default_value = metal
    inputs['Roughness'].default_value = rough
    return m


shell = material('Enamel', (.56,)*3)
trim = material('Brushed alloy', (.39,.46,.53), .76, .23)
dark = material('Graphite', (.035,.05,.075), .32)
glass = material('Glass', (.015,.027,.056), .33, .09)
key = material('Pearl', (.74,.81,.88) if slider else (.98,.89,.65), .16)
pearl = key.node_tree.nodes['Principled BSDF'].inputs
pearl['Emission Color'].default_value = (.64,.77,.94,1) if slider else (1,.89,.59,1)
pearl['Emission Strength'].default_value = .48
blue = material('Sapphire', (.12,.35,.62), .36)
green = material('Call', (.04,.46,.23))
red = material('End', (.78,.12,.16))
parts = []


def attach(obj, mat, group):
    obj.data.materials.append(mat)
    parts.append((obj, group))
    return obj


def box(name, x, y, z, w, h, d, r, mat, group=0):
    # Rounded outline extruded along Z. A second bevel rounds the depth edges.
    ring = []
    for i in range(4):
        for j in range(9):
            a = (i+j/8)*pi/2
            ring.append(((w/2-r)*(1 if i in (0,3) else -1)+r*cos(a),
                         (h/2-r)*(1 if i < 2 else -1)+r*sin(a)))
    n = len(ring)
    verts = [(u,v,t) for t in (-d/2,d/2) for u,v in ring]
    faces = [tuple(reversed(range(n))), tuple(range(n,2*n))]
    faces += [(i,(i+1)%n,n+(i+1)%n,n+i) for i in range(n)]
    mesh = bpy.data.meshes.new(name)
    mesh.from_pydata(verts, [], faces)
    obj = bpy.data.objects.new(name, mesh)
    scene.collection.objects.link(obj)
    obj.location = (x,230-y,z)
    mod = obj.modifiers.new('Rolled edge','BEVEL')
    mod.width = min(d*.43, r*.85, 5)
    mod.segments = 6
    mod.use_clamp_overlap = False
    mod.harden_normals = True
    obj.modifiers.new('Normals','WEIGHTED_NORMAL')
    return attach(obj,mat,group)


def label(x,y,z,body,size,mat=dark):
    font = bpy.data.curves.new('Legend','FONT')
    font.body = body
    font.align_x = font.align_y = 'CENTER'
    font.size = size
    obj = bpy.data.objects.new(body,font)
    scene.collection.objects.link(obj)
    obj.location = (x,230-y,z)
    attach(obj,mat,0)


fold = model in ('metal', 'gloss')
if fold:
    sys.dont_write_bytecode = True
    from fold_models import build
    panels, screen, clock_y = build(model, width, box, label, attach, material,
                                    trim, dark, glass, key, green, red)
else:
    if slider:
        top, bottom = 22, -3
        panels = [[0,300,22,18],[106,460,-3,21]]
        for s in (-1,1):
            box('Guide channel',s*85,204,.5,12,191,7,5,dark)
            box('Runner',s*90,198,1,5,171,4,2,trim)
            box('Shoe',s*90,152,1,6,51,6,2,key)
            box('Stop',s*82,286,1,8,11,5.5,3,key)
            box('Rocker',s*92,186,-13,5,51 if s<0 else 24,8,2,trim)
            box('Track',s*62,77,4,7,111,2,3,trim)
    else:
        top = bottom = 15
        panels = [[0,226,15,30],[239,460,15,30]]
        for x,length,mat in [(-65,40,trim),(0,88,trim),(65,40,trim)]:
            bpy.ops.mesh.primitive_cylinder_add(vertices=64,radius=12,depth=length,
                location=(x,-2,0),rotation=(0,pi/2,0))
            attach(bpy.context.object,mat,3)
        for y,r,h,mat in [(10,12,24,shell),(-3,10,6,trim),(-14,9,19,shell),(-23,8,4,shell)]:
            bpy.ops.mesh.primitive_cylinder_add(vertices=48,radius=r,depth=h,
                location=(60,230-y,-9),rotation=(pi/2,0,0))
            obj = attach(bpy.context.object,mat,3)
            bevel = obj.modifiers.new('Cap','BEVEL')
            bevel.width,bevel.segments = min(h*.35,3),5

    for i,(start,end,z,d) in enumerate(panels):
        box(['Display','Base'][i],0,(start+end)/2,z-d/2,width,end-start,d,
            25 if slider else 32,shell,i+1)
        box('Waist trim',0,(start+end)/2,z-d*.68,width+.4,end-start+.4,1.6,
            25 if slider else 32,trim)

    sw,sh = (148,162) if slider else (108,99)
    sy = (39 if slider else 67)+sh/2
    box('Bezel',0,sy,top+1,sw+15,sh+15,4,11,trim)
    box('Lens',0,sy,top+3,sw+10,sh+10,3,9,glass)
    if slider:
        box('Receiver',0,18,top,41,7,3,3,dark)
        for x in range(-16,17,4):
            box('Mesh',x,18,top+1.5,1,5,.5,.45,trim)
    else:
        box('Receiver',0,35,top,92,92,5,45,key).scale.y = .33
        for x in (-5,5):
            box('Mesh',x,35,top+2.5,3,3,1,1.4,dark)
        label(0,189,top+.2,'F O L D E R',8,trim)

    nav = 253 if slider else 278
    z = top if slider else bottom
    for x in (-55,55):
        for dy in (-14,14):
            if slider:
                box('Function',x,nav+dy,z+1,44,25,6,10,key)
            if dy>0:
                box('Handset',x,nav+dy,z+4,16,4,1,1.9,green if x<0 else red)
            else:
                label(x,nav+dy,z+4.2,'MENU' if x<0 else 'C',9)
    for size,offset,mat in [(61,1,trim),(53,3,key),(34,5,trim),(29,6,blue if slider else key)]:
        pad = box('D-pad',0,nav,z+offset,size,size,5,size*.495,mat)
        if not slider:
            pad.scale.y = .76 if size>40 else .94
    label(0,nav,z+8.6,'OK',11,key if slider else dark)
    for i,digit in enumerate('123456789*0#'):
        x,y = (i%3-1)*49,327+i//3*32
        if slider:
            box('Key well',x,y,bottom,47,30,2,10,trim)
            box('Key',x,y,bottom+2,45,28,6,10,key)
        else:
            box('Key well',x,y,bottom,47,47,2,23,trim).scale.y = .58
            box('Key',x,y,bottom+2,45,45,6,22,key).scale.y = .55
        label(x-9,y,bottom+5.2,digit,15)
        label(x+8,y,bottom+5.2,['','ABC','DEF','GHI','JKL','MNO','PQRS','TUV','WXYZ','','+',''][i],6)
    box('Mic',0,447,bottom,16,3,2,1.4,dark)
    rear = bottom-panels[1][3]
    box('Battery seam',0,349,rear,width-16,200,1.5,23,trim)
    box('Battery',0,349,rear-1,width-19,197,2,22,shell,2)
    cy = 162 if slider else 83
    rz = rear if slider else -15
    if slider:
        box('Camera island',0,cy,rz,108,52,5,21,trim)
        box('Inset',0,cy,rz-2,102,46,4,19,dark)
        for size,depth,mat in [(39,4,trim),(33,5,glass),(17,6,blue),(12,7,glass)]:
            box('Optics',-23,cy,rz-depth,size,size,3,size*.49,mat)
        box('Flash',18,cy-6,rz-4,22,9,2,4,key)
        for i in range(3):
            box('Speaker',20,cy+5+i*4,rz-4,28,2,1,.9,trim)
    else:
        box('Clock rim',0,92,-16,88,88,6,43,trim)
        box('Clock glass',0,92,-19,76,76,4,37,blue)
    screen = [sw,sh,sy,top+4.5]

for loc,power,size in [((-310,380,510),420000,380),((440,80,270),210000,320),
                       ((-240,300,-400),360000,400),((380,-160,-200),170000,260)]:
    bpy.ops.object.light_add(type='AREA',location=loc)
    light = bpy.context.object
    light.data.energy,light.data.size = power*1.6,size
    light.data.shape = 'RECTANGLE'
    light.data.size_y = size*.48
    light.rotation_euler = (-light.location).to_track_quat('-Z','Y').to_euler()
bpy.ops.object.camera_add()
cam = scene.camera = bpy.context.object
cam.data.type = 'ORTHO'
cam.data.ortho_scale = 530
cam.data.clip_end = 2000
views = {}
for name,angle in [('front',0),('back',180),('left',54),('right',-54)]:
    yaw = radians(angle)
    pitch = radians(8 if abs(angle)==54 else 0)
    cam.rotation_euler = (-pitch,yaw,0)
    cam.location = cam.rotation_euler.to_matrix() @ Vector((0,0,800))
    views[name] = dict(yaw=yaw,pitch=pitch)
    scene.cycles.samples = 24 if fold else 10
    scene.cycles.use_denoising = True
    with tempfile.TemporaryDirectory() as tmp:
        scene.render.filepath = str(Path(tmp)/'pass.png')
        def render():
            bpy.ops.render.render(write_still=True)
            return np.array(Image.open(scene.render.filepath).convert('RGBA'))
        if not stickers_only:
            beauty = render()
        original = [obj.data.materials[0] for obj,g in parts]
        ids = []
        # Red/green select the lid/base. Blue marks untinted sticker surfaces on folds.
        for rgb in [(0,0,0),(1,0,0),(0,1,0),(0,0,1),(1,0,1),(0,1,1)]:
            m = material('ID',rgb)
            nodes = m.node_tree
            em = nodes.nodes.new('ShaderNodeEmission')
            em.inputs[0].default_value = (*rgb,1)
            nodes.links.new(em.outputs[0],nodes.nodes['Material Output'].inputs[0])
            ids.append(m)
        for obj,g in parts:
            if stickers_only:
                # Keep occluding hardware in the depth pass, but exclude hinges,
                # antenna and slider rails from the two adhesive surfaces.
                if slider:
                    g = 1 if obj.location.z >= 4 else 2
                    if obj.name.split('.')[0] in ('Guide channel','Runner','Shoe','Stop','Track'):
                        g = 0
                elif obj.name.startswith(('Cylinder', 'Knuckle')):
                    g = 0
                else:
                    g = 1 if 230-obj.location.y < panels[1][0] else 2
            obj.data.materials[0] = ids[g]
        scene.cycles.samples = 3
        scene.cycles.use_denoising = False
        mask = render()
        for (obj,g),mat in zip(parts,original):
            obj.data.materials[0] = mat
    for i in range(2):
        alpha = Image.fromarray(mask[:,:,i])
        layer = Image.new('RGBA',alpha.size,'white')
        layer.putalpha(alpha)
        prefix = 'sticker-' if stickers_only else ''
        layer.save(out/f'{prefix}{name}-{i}.webp',lossless=True)
    if stickers_only:
        continue
    weight = (mask[:,:,:3].max(axis=2)/255)[:,:,None]
    if fold:
        weight *= 1 - mask[:,:,2:3]/255
    neutral = beauty[:,:,:3].mean(axis=2,keepdims=True)
    ref = np.median(neutral[weight>.98])
    print('BASE',name,ref,flush=True)
    for color,value in dict(silver='d9e2eb',blue='a9cfe8',pink='edc2d0',
                            cream='f7ebd3' if slider else 'eee0bc',mint='b8d8cb',purple='c9c0df').items():
        target = np.array(list(bytes.fromhex(value)))
        shade = neutral-ref
        enamel = target + np.minimum(shade,0)*1.08 + np.maximum(shade,0)*1.15
        if model == 'gloss':
            # Keep a black lacquer core under a coloured clear coat.
            base = np.array([39,39,49]) if color == 'silver' else target*.53
            enamel = base + np.minimum(shade,0)*.60 + np.maximum(shade,0)*.88
        elif model == 'metal':
            enamel = target + shade*.88
        result = beauty.copy()
        result[:,:,:3] = np.clip(beauty[:,:,:3]*(1-weight)+enamel*weight,0,255)
        Image.fromarray(result).save(out/f'{name}-{color}.webp',quality=94)

if stickers_only:
    sys.exit(0)
dest = root/f'frontend/src/components/{model}.json'
metadata = dict(views=views,panels=panels,screen=screen)
if fold:
    metadata['clockY'] = clock_y
dest.write_text(json.dumps(metadata,indent=2)+'\n')
