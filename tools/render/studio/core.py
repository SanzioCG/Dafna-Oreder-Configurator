"""Blender basics: simple solids, lights, the camera and the render settings. Metres, Z up."""

import math
import os

import bpy
from mathutils import Vector


def reset():
    bpy.ops.wm.read_factory_settings(use_empty=True)


def add(obj, parent=None):
    bpy.context.scene.collection.objects.link(obj)
    if parent:
        obj.parent = parent
    return obj


def group(name, at=(0, 0, 0), turn=0.0):
    """An empty that carries the parts of one thing; `turn` is in degrees about Z."""
    obj = add(bpy.data.objects.new(name, None))
    obj.location = at
    obj.rotation_euler[2] = math.radians(turn)
    return obj


def smooth(obj):
    for polygon in obj.data.polygons:
        polygon.use_smooth = True


def mesh(name, vertices, faces, material, parent=None):
    data = bpy.data.meshes.new(name)
    data.from_pydata(vertices, [], faces)
    if material:
        data.materials.append(material)
    return add(bpy.data.objects.new(name, data), parent)


def box(size, at, material, parent=None, bevel=0.002, segments=3, turn=(0, 0, 0)):
    """A box with softened edges; `turn` in degrees."""
    x, y, z = (s / 2 for s in size)
    corners = [(a * x, b * y, c * z) for a in (-1, 1) for b in (-1, 1) for c in (-1, 1)]
    faces = [(0, 1, 3, 2), (4, 6, 7, 5), (0, 4, 5, 1), (2, 3, 7, 6), (0, 2, 6, 4), (1, 5, 7, 3)]
    obj = mesh("box", corners, faces, material, parent)
    obj.location = at
    obj.rotation_euler = [math.radians(a) for a in turn]
    if bevel:
        soft = obj.modifiers.new("bevel", "BEVEL")
        soft.width = min(bevel, min(size) * 0.49)
        soft.segments = segments
        smooth(obj)
        obj.modifiers.new("normals", "WEIGHTED_NORMAL").keep_sharp = True
    return obj


def lathe(profile, at, material, parent=None, steps=64, turn=(0, 0, 0)):
    """A turned body from its (radius, height) profile, bottom to top."""
    vertices, faces = [], []
    for radius, height in profile:
        for i in range(steps):
            a = 2 * math.pi * i / steps
            vertices.append((radius * math.cos(a), radius * math.sin(a), height))
    for ring in range(len(profile) - 1):
        for i in range(steps):
            j = (i + 1) % steps
            low, high = ring * steps, (ring + 1) * steps
            faces.append((low + i, low + j, high + j, high + i))
    last = (len(profile) - 1) * steps
    faces.append(tuple(reversed(range(steps))))
    faces.append(tuple(range(last, last + steps)))
    obj = mesh("lathe", vertices, faces, material, parent)
    obj.location = at
    obj.rotation_euler = [math.radians(a) for a in turn]
    smooth(obj)
    obj.modifiers.new("edges", "EDGE_SPLIT").split_angle = math.radians(40)
    return obj


def cylinder(radius, height, at, material, parent=None, turn=(0, 0, 0), bevel=0.001, steps=48):
    b = min(bevel, radius * 0.4, height * 0.4)
    h = height / 2
    profile = [(radius - b, -h), (radius, -h + b), (radius, h - b), (radius - b, h)]
    return lathe(profile, at, material, parent, steps, turn)


def tube(points, radius, material, parent=None, curved=True):
    curve = bpy.data.curves.new("tube", "CURVE")
    curve.dimensions = "3D"
    curve.bevel_depth, curve.bevel_resolution = radius, 6
    curve.use_fill_caps, curve.resolution_u = True, 16
    if curved:
        spline = curve.splines.new("BEZIER")
        spline.bezier_points.add(len(points) - 1)
        for knot, point in zip(spline.bezier_points, points):
            knot.co = point
            knot.handle_left_type = knot.handle_right_type = "AUTO"
    else:
        spline = curve.splines.new("POLY")
        spline.points.add(len(points) - 1)
        for knot, point in zip(spline.points, points):
            knot.co = (*point, 1)
    curve.materials.append(material)
    return add(bpy.data.objects.new("tube", curve), parent)


def aim(obj, at):
    direction = Vector(at) - obj.location
    obj.rotation_euler = direction.to_track_quat("-Z", "Y").to_euler()


def area_light(at, target, size, watts, color=(1, 1, 1), height=None):
    light = bpy.data.lights.new("area", "AREA")
    light.energy, light.size, light.color = watts, size, color
    if height:
        light.shape, light.size_y = "RECTANGLE", height
    obj = add(bpy.data.objects.new("area", light))
    obj.location = at
    aim(obj, target)
    obj.visible_camera = False
    return obj


def sun(direction, strength, color=(1, 0.93, 0.84)):
    light = bpy.data.lights.new("sun", "SUN")
    light.energy, light.color, light.angle = strength, color, math.radians(1.6)
    obj = add(bpy.data.objects.new("sun", light))
    obj.rotation_euler = Vector(direction).to_track_quat("-Z", "Y").to_euler()


def sky(color=(1, 1, 1), strength=1.0, picture=None, turn=0.0, saturation=1.0):
    world = bpy.context.scene.world
    world.use_nodes = True
    nodes, links = world.node_tree.nodes, world.node_tree.links
    background = nodes["Background"]
    background.inputs["Color"].default_value = (*color, 1)
    background.inputs["Strength"].default_value = strength
    if picture:
        texture = nodes.new("ShaderNodeTexEnvironment")
        texture.image = bpy.data.images.load(str(picture))
        mapping = nodes.new("ShaderNodeMapping")
        mapping.inputs["Rotation"].default_value[2] = math.radians(turn)
        links.new(nodes.new("ShaderNodeTexCoord").outputs["Generated"], mapping.inputs[0])
        links.new(mapping.outputs[0], texture.inputs[0])
        tone = nodes.new("ShaderNodeHueSaturation")
        tone.inputs["Saturation"].default_value = saturation
        links.new(texture.outputs[0], tone.inputs["Color"])
        links.new(tone.outputs[0], background.inputs["Color"])


def camera(points, direction, lens, margin, level=False):
    """
    A camera looking along `direction` that has every one of `points` in the picture, `margin` (a
    share of the picture) left free. `level`: held level as in interior photos, so verticals stay
    upright; the picture is moved up or down by the lens shift instead.
    """
    scene = bpy.context.scene
    width, height = scene.render.resolution_x, scene.render.resolution_y
    data = bpy.data.cameras.new("camera")
    data.sensor_fit, data.lens = "HORIZONTAL", lens
    look = Vector(direction).normalized()
    half_x = data.sensor_width / 2 / lens * (1 - margin)
    half_y = half_x * height / width
    axes = look.to_track_quat("-Z", "Y").to_matrix()
    right, up = axes @ Vector((1, 0, 0)), axes @ Vector((0, 1, 0))
    seen = [Vector(p) for p in points]

    def needed(axis, half):
        # camera at s*axis - d*look: |axis.p - s| <= half * (look.p + d) for every point
        low = max(-axis.dot(p) - half * look.dot(p) for p in seen)
        high = max(axis.dot(p) - half * look.dot(p) for p in seen)
        return (low + high) / (2 * half), (high - low) / 2

    distance, side = needed(right, half_x)
    obj = add(bpy.data.objects.new("camera", data))
    if level:
        eye = 1.5

        def heights(distance):
            # how high each point is in the picture, seen from `eye`
            seen_at = [(p.z - eye) / (look.dot(p) + distance) for p in seen]
            return min(seen_at), max(seen_at)

        distance = max(distance, 0.5 - min(look.dot(p) for p in seen))
        low, high = heights(distance)
        while high - low > 2 * half_y:
            distance += 0.02
            low, high = heights(distance)
        obj.location = right * side - look * distance
        obj.location.z = eye
        data.shift_y = (low + high) / 2 * lens / data.sensor_width
    else:
        distance_y, rise = needed(up, half_y)
        distance = max(distance, distance_y)
        obj.location = right * side + up * rise - look * distance
    obj.rotation_euler = look.to_track_quat("-Z", "Y").to_euler()
    scene.camera = obj
    return obj


def settings(size, samples, exposure=0.0):
    scene = bpy.context.scene
    scene.world = bpy.data.worlds.new("world")
    scene.render.engine = "CYCLES"
    cycles = scene.cycles
    cycles.device = compute_device()
    cycles.samples, cycles.use_adaptive_sampling, cycles.adaptive_threshold = samples, True, 0.02
    cycles.use_denoising, cycles.denoiser = True, "OPENIMAGEDENOISE"
    cycles.max_bounces, cycles.diffuse_bounces, cycles.sample_clamp_indirect = 10, 6, 6
    cycles.caustics_reflective = cycles.caustics_refractive = False
    scene.render.compositor_device = "CPU"
    if os.environ.get("DAFNA_THREADS"):  # a rented share of a big machine: only what is paid for
        scene.render.threads_mode = "FIXED"
        scene.render.threads = int(os.environ["DAFNA_THREADS"])
    scene.render.resolution_x, scene.render.resolution_y = size
    # keeps a decor's colour as it is in its photo (AgX and Filmic grey it)
    scene.view_settings.view_transform = "Khronos PBR Neutral"
    scene.view_settings.exposure = exposure


def compute_device():
    """The graphics card when Blender finds one, the processor otherwise."""
    preferences = bpy.context.preferences.addons["cycles"].preferences
    for kind in ("OPTIX", "CUDA", "HIP", "METAL", "ONEAPI"):
        try:
            preferences.compute_device_type = kind
        except TypeError:
            continue
        preferences.get_devices()
        if any(device.type == kind for device in preferences.devices):
            for device in preferences.devices:
                device.use = device.type == kind
            return "GPU"
    return "CPU"

