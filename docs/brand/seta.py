"""Render Seta in Blender 5.2. Run from the repo root, see docs/brand/README.md."""
import os
import sys
from math import copysign, cos, floor, pi, radians, sin
from pathlib import Path

import bpy
from mathutils import Vector

OUT = Path(sys.argv[sys.argv.index('--') + 1] if '--' in sys.argv else 'output/Seta').resolve()
OUT.mkdir(parents=True, exist_ok=True)
ROLL = radians(17)
STOCK = .071
SEGMENTS = 288
# The closer spacing at each edge keeps the raised lip smooth.
SECTIONS = [-.5, -.47, -.445, -.412, -.375, -.32, -.30, -.27, -.24, -.16,
            0, .16, .24, .27, .30, .32, .375, .412, .445, .47, .5]
ARC = [.44, .614, .715, .63, .34, .128, 0, -.128, -.34, -.63, -.715, -.614, -.44]


def spline(knots, t):
    i = min(len(knots) - 2, max(0, floor(t)))
    v = t - i
    a, b = knots[i:i + 2]
    da = (b - knots[max(0, i - 1)]) * .5
    db = (knots[min(len(knots) - 1, i + 2)] - a) * .5
    return a + da*v + v*v*(3*(b-a) - 2*da - db + v*(2*(a-b) + da + db))


def ribbon(t, v):
    """A continuous strip, t along the spine and v across the film."""
    u = t*pi/4
    k = .565*v
    y = spline(ARC, t) + k*(1 - .10*cos(u)**2)
    x = .805*cos(u) + .22*y + k*(-.56*sin(u) + .07)
    z = -.67*sin(u) + k*(-.17 + .28*cos(u)**2) - .017*(1 - 4*v*v)*sin(u)
    # Sweep the two opposing cut ends and roll up both long edges.
    end = max(0, 1 - min(t - .6, 11.4 - t)/2)**2
    x += (-.21*v + copysign(.014*cos(v*pi), 6-t))*end
    z += .024*spline([0, .08, .18, .38, .84, 1], max(0, 25*(abs(v) - .30)))*sin(u)
    return x, y, z


def stock(name, base, metal, roughness, transmission, coat, tint=False):
    mat = bpy.data.materials.new(name)
    mat.use_nodes = True
    mat.diffuse_color = (*base, 1)
    layer = mat.node_tree.nodes.get('Principled BSDF')
    for key, value in {'Base Color': (*base, 1), 'Metallic': metal, 'Roughness': roughness,
                       'Transmission Weight': transmission, 'IOR': 1.46, 'Coat Weight': coat,
                       'Coat Roughness': .26}.items():
        layer.inputs[key].default_value = value
    if tint:
        node = mat.node_tree.nodes.new('ShaderNodeVertexColor')
        node.layer_name = 'Tone'
        node.location = (-290, 300)
        mat.node_tree.links.new(node.outputs[0], layer.inputs['Base Color'])
    return mat


def make_seta(scene):
    w = len(SECTIONS)
    vertices = [ribbon(10.8*i/SEGMENTS + .6, v)
                for i in range(SEGMENTS + 1) for v in SECTIONS]
    faces = [(i, i-1, i-1-w, i-w) for i in range(w, len(vertices)) if i % w]
    mesh = bpy.data.meshes.new('S | continuous ribbon')
    mesh.from_pydata(vertices, [], faces)
    mesh.update()
    tones = mesh.color_attributes.new(name='Tone', type='FLOAT_COLOR', domain='POINT')
    for i, (x, y, z) in enumerate(vertices):
        tx = x*cos(ROLL) - y*sin(ROLL)
        ty = y*cos(ROLL) + x*sin(ROLL)
        level = max(0, min(1, .6 + .49*ty - .10*tx + .33*z))
        tones.data[i].color = (.008 + .136*level**2, .31 + .60*level**1.8, .32 + .38*level, 1)
    obj = bpy.data.objects.new('Seta', mesh)
    scene.collection.objects.link(obj)
    obj.rotation_euler[2] = ROLL
    mesh.materials.append(stock('Laguna | acetate', (.055, .7, .60), .52, .27, .085, .18, True))
    mesh.materials.append(stock('Petrol | backing', (.014, .48, .47), .40, .31, .165, .14, True))
    mesh.materials.append(stock('Polished cuts', (.29, .87, .735), .59, .23, .12, .45))
    for face in mesh.polygons:
        face.use_smooth = True
    sub = obj.modifiers.new('Continuity', 'SUBSURF')
    sub.render_levels = sub.levels = 1
    solid = obj.modifiers.new('Optical stock', 'SOLIDIFY')
    solid.offset = 0
    solid.thickness = STOCK
    solid.material_offset = 1
    solid.material_offset_rim = 2
    radius = obj.modifiers.new('Light-catching radius', 'BEVEL')
    radius.width = STOCK*.21
    radius.segments = 5
    radius.angle_limit = .75


def light(scene, name, point, width, height, power, color):
    source = bpy.data.lights.new(name, 'AREA')
    source.shape = 'RECTANGLE'
    source.energy = power
    source.color = color
    source.size, source.size_y = width, height
    obj = bpy.data.objects.new(name, source)
    scene.collection.objects.link(obj)
    obj.location = point
    obj.rotation_euler = (-Vector(point)).to_track_quat('-Z', 'Y').to_euler()


bpy.ops.wm.read_factory_settings(use_empty=True)
scene = bpy.context.scene
scene.render.engine = 'CYCLES'
scene.cycles.samples = int(os.getenv('SAMPLES', '128'))
scene.cycles.use_denoising = True
scene.cycles.max_bounces = 10
scene.cycles.transmission_bounces = 6
scene.cycles.caustics_reflective = scene.cycles.caustics_refractive = False
scene.render.film_transparent = True
scene.render.resolution_x = scene.render.resolution_y = int(os.getenv('SIZE', '2048'))
scene.render.resolution_percentage = 100
scene.render.image_settings.file_format = 'PNG'
scene.render.image_settings.color_mode = 'RGBA'
scene.render.image_settings.color_depth = '8'
scene.render.filter_size = 1.1
scene.view_settings.view_transform = 'AgX'
scene.view_settings.look = 'AgX - Medium High Contrast'
scene.world = bpy.data.worlds.new('Graphite')
scene.world.use_nodes = True
scene.world.node_tree.nodes.get('Background').inputs[0].default_value = (.055, .085, .1, 1)
light(scene, 'North', (-2, 2.4, 2), 2.85, 1.8, 255, (1, 1, .98))
light(scene, 'Cove', (2.1, 1.5, -1.4), 1.55, 4, 145, (.9, 1, 1))
light(scene, 'Bounce', (-1.2, -2.7, -2), 3.4, .52, 245, (.62, .91, 1))
light(scene, 'Blade', (2, -2.7, 1), .5, 3.4, 45, (1, .99, .78))
cam = bpy.data.cameras.new('Orthographic')
scene.camera = bpy.data.objects.new('Svelo', cam)
scene.collection.objects.link(scene.camera)
cam.type = 'ORTHO'
cam.ortho_scale = 2.16
scene.camera.location = (0, 0, 6)
make_seta(scene)
scene.render.filepath = '//Seta.png'
bpy.ops.wm.save_as_mainfile(filepath=str(OUT / 'Seta.blend'), relative_remap=False)
bpy.ops.render.render(write_still=True)
