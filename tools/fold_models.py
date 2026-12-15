"""Thin folding handsets. Coordinates follow render_phone's 460-unit editor."""
from math import pi

import bpy
from mathutils import Matrix, Vector


def reflection_cards():
    """Studio strips are seen by glossy rays only. No camera-space overlays."""
    for yaw in (0, pi, .3*pi, -.3*pi):
        turn = Matrix.Rotation(-yaw, 3, 'Y')
        for x, width, energy in [(-118, 105, .95), (-53, 8, .65), (128, 62, .54)]:
            bpy.ops.mesh.primitive_plane_add(size=1, location=turn @ Vector((x,0,300)))
            card = bpy.context.object
            card.rotation_euler = (turn @ Matrix.Rotation(-.46, 3, 'Z')).to_euler()
            card.scale = (width, 700, 1)
            card.visible_camera = card.visible_shadow = card.visible_diffuse = False
            card.name = 'Reflection strip'
            m = bpy.data.materials.new('Silk diffuser')
            m.use_nodes = True
            m.cycles.emission_sampling = 'NONE'
            emission = m.node_tree.nodes.new('ShaderNodeEmission')
            emission.inputs['Strength'].default_value = energy
            m.node_tree.links.new(emission.outputs[0], m.node_tree.nodes['Material Output'].inputs[0])
            card.data.materials.append(m)


def finish(mat, brushed=False):
    tree = mat.node_tree
    shader = tree.nodes['Principled BSDF']
    if not brushed:
        shader.inputs['Coat Weight'].default_value = .7
        shader.inputs['Coat Roughness'].default_value = .09
        return
    for socket in shader.inputs:
        if socket.name in ('Anisotropic', 'Anisotropic IOR Level', 'Anisotropic Weight'):
            socket.default_value = .65
    # Object-space machining marks run across the width of the metal.
    coords = tree.nodes.new('ShaderNodeTexCoord')
    stretch = tree.nodes.new('ShaderNodeVectorMath')
    stretch.operation = 'MULTIPLY'
    stretch.inputs[1].default_value = (.014, 1.6, .2)
    noise = tree.nodes.new('ShaderNodeTexNoise')
    noise.inputs['Scale'].default_value = 1
    noise.inputs['Detail'].default_value = 2
    bump = tree.nodes.new('ShaderNodeBump')
    bump.inputs['Strength'].default_value = .24
    bump.inputs['Distance'].default_value = .12
    tree.links.new(coords.outputs['Object'], stretch.inputs[0])
    tree.links.new(stretch.outputs[0], noise.inputs['Vector'])
    tree.links.new(noise.outputs['Fac'], bump.inputs['Height'])
    tree.links.new(bump.outputs['Normal'], shader.inputs['Normal'])
    ramp = tree.nodes.new('ShaderNodeValToRGB')
    ramp.color_ramp.elements[0].position = .24
    ramp.color_ramp.elements[0].color = (.21,.24,.27,1)
    ramp.color_ramp.elements[1].position = .76
    tree.links.new(noise.outputs['Fac'], ramp.inputs['Fac'])
    tree.links.new(ramp.outputs['Color'], shader.inputs['Base Color'])
    tree.links.new(ramp.outputs['Color'], shader.inputs['Emission Color'])
    shader.inputs['Emission Strength'].default_value = .44


def build(model, width, box, label, attach, material, trim, dark, glass, key, green, red):
    metal = model == 'metal'
    reflection_cards()
    thickness = 13 if metal else 16
    z = thickness / 2
    panels = [[0,226,z,thickness],[239,460,z,thickness]]
    alloy = material('Hairline aluminium', (.59,.63,.69), .78, .29)
    finish(alloy, True)
    piano = material('Obsidian lacquer', (.012,.011,.019), .24, .16)
    finish(piano)
    key.node_tree.nodes['Principled BSDF'].inputs['Emission Color'].default_value = (.77,.88,1,1)
    chrome = material('Polished chamfer', (.67,.73,.84), .9, .17)
    body = alloy if metal else piano
    legends = dark if metal else key
    ruby = material('Touch LED', (.88,.028,.055))
    led = ruby.node_tree.nodes['Principled BSDF'].inputs
    led['Emission Color'].default_value = (1,.035,.09,1)
    led['Emission Strength'].default_value = 1.5
    radius = 17 if metal else 11
    for group,(start,end,face,d) in enumerate(panels,1):
        y,h = (start+end)/2,end-start
        box('Milled shell' if metal else 'Lacquer shell',0,y,0,width,h,d,radius,body,group)
        box('Joint gasket',0,y,-1,width+.4,h+.4,1.7,radius,dark)
        box('Diamond cut lip',0,y,1,width+.5,h+.5,1.2,radius,chrome)
        for side in (-1,1):
            box('Face rim',0,y,side*(face-.7),width-6,h-6,1.5,radius-2,chrome)
            box('Face insert',0,y,side*face,width-9,h-9,1.6,radius-3,body,group)

    def barrel(x, length, r, mat):
        bpy.ops.mesh.primitive_cylinder_add(vertices=64, radius=r, depth=length,
            location=(x,-2.5,0),rotation=(0,pi/2,0))
        obj = attach(bpy.context.object,mat,0)
        obj.name = 'Knuckle'
        bevel = obj.modifiers.new('Chamfer','BEVEL')
        bevel.width,bevel.segments = min(.8,length*.2),3

    half = width/2
    barrel(0,width-1,8,dark)
    for i in range(5):
        length = width/5
        barrel((i-2)*length,length-1,9 if metal else 8.6,chrome if metal else piano)
    for sign in (-1,1):
        barrel(sign*half,2,7,trim)
        barrel(sign*(half+1),1,4,dark)
        box('Side switch',sign*half,150 if sign<0 else 300,0,4,41 if sign<0 else 22,7,1.9,chrome)
        box('Volume slot',sign*(half+1),150 if sign<0 else 300,0,2.4,2,6,.9,dark)

    sw,sh,cy = (126,158,117) if metal else (132,140,111)
    if metal:
        box('Display surround',0,111,z+1,width-19,201,1.5,11,piano,4)
    box('Screen surround',0,cy,z+2,sw+10,sh+10,2,5,trim if metal else dark)
    box('Glass',0,cy,z+3.5,sw+6,sh+6,2,4,glass)
    box('Earpiece',0,23,z+2,43,6,2,2.8,dark)
    for x in range(-18,19,3):
        box('Speaker mesh',x,23,z+3,.9,4,.6,.4,chrome)
    if not metal:
        label(0,203,z+1,'F O L D E R',8,key)

    # Lower keypad: shallow continuous silver key sheet versus separated lacquer keys.
    if metal:
        box('Key tray',0,337,z+1,185,182,2,8,dark)
        box('Function deck',0,277,z+2,182,58,2,7,alloy,5)
        box('Chin',0,442,z+1,192,28,9,12,alloy,2)
        box('Microphone',75,442,z+5.5,5,5,1,2.4,dark)
    else:
        box('Microphone',0,444,z+1,19,3,1.5,1.4,chrome)
    for sign in (-1,1):
        x = sign*(59 if metal else 55)
        if not metal:
            box('Soft key',x,273,z+1,38,27,3,6,piano)
            box('Call key',x,302,z+1,38,22,3,5,piano)
        box('Soft legend',x,264 if metal else 273,z+3.2,12,1.7,.7,.8,legends)
        y = 291 if metal else 302
        color = green if sign<0 else red
        box('Call bar',x,y,z+3.3,11,2,1,.8,color)
        for dx in (-5,5):
            box('Call tip',x+dx,y+1,z+3.3,3,4,1,1,color)

    nav = 277 if metal else 273
    for size,level,mat in [(53,3,dark),(50,4,chrome),(46,5,alloy if metal else key),
                           (25,6,trim),(22,7,alloy if metal else chrome)]:
        ring = box('Jog ring',0,nav,z+level,size,size,2,size*.495,mat)
        if not metal:
            ring.scale.y = .78
    label(0,nav,z+8.2,'OK',8,dark)
    for i,digit in enumerate('123456789*0#'):
        x = (i%3-1)*(61 if metal else 48)
        y = (322 if metal else 330) + (i//3)*29.6
        if metal:
            box('Etched key',x,y,z+2,60.3,28.9,2.3,2,alloy,5)
        else:
            box('Key rim',x,y,z+1,45,26,2,4,trim)
            box('Raised key',x,y,z+2.5,43,24,4,3.5,piano)
        level = z+(3.3 if metal else 4.6)
        label(x-7,y,level,digit,15 if metal else 13,legends)
        label(x+8,y,level,['','ABC','DEF','GHI','JKL','MNO','PQRS','TUV','WXYZ','','+',''][i],6,legends)

    clock_y = 105 if metal else 84
    if metal:
        box('Outer glass',0,100,-z-1,width-24,174,2,12,piano,4)
    box('Clock frame',0,clock_y,-z-2,96,76 if metal else 58,2.5,5,trim if metal else dark)
    box('External LCD',0,clock_y,-z-3.5,91,71 if metal else 53,1.5,4,
        material('LCD',(.13,.22,.39) if metal else (.009,.009,.03),.12,.32))
    cx,cy_lens = (0,37) if metal else (-62,30)
    for size,level,mat in [(24,2,chrome),(20,3,dark),(14,4,glass),(8,5,trim),(6,6,glass)]:
        box('Rear optics',cx,cy_lens,-z-level,size,size,2,size*.495,mat)
    if not metal:
        for x,sign in [(-22,1),(0,1),(22,-1)]:
            for j in range(-4,5):
                offset = abs(j)
                box('Touch LED',x+sign*offset,136+j,-z-1.2,2 if x else 9-2*offset,1,.6,.38,ruby)
    box('Battery cutout',0,336,-z-1,width-17,172,1.5,14,dark)
    box('Battery door',0,336,-z-1.6,width-20,169,1.8,13,body,2)
    if metal:
        for x in range(-18,19,3):
            box('Rear grille',x,439,-z-1,2,5,1,.94,dark)
    else:
        box('Latch',0,410,-z-2.6,22,3,1,1.4,chrome)
    return panels, [sw,sh,cy,z+4.5], clock_y
