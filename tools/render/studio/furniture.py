"""Puts a piece of geometry.json (the site's model, mm, Y up, front at +Z) into the scene."""

import math
import random

import bmesh
import bpy
from mathutils import Matrix, Vector

from .core import add, box, cylinder, group, lathe, smooth

# engine axes to Blender's: X the same, the engine's height up, its front towards -Y
AXES = Matrix(((1, 0, 0, 0), (0, 0, -1, 0), (0, 1, 0, 0), (0, 0, 0, 1)))
# mm of the band seen on a board's face and of the glue line beside it, as in the site's 3D
BAND, JOINT = 2, 0.5
FRONTS = ("door", "drawer_front")
CARCASS = ("top", "bottom", "side", "shelf", "partition", "worktop", "leg", "modesty", "back")


def place(piece, library, at, turn=0.0, material=None, front=None):
    """
    `at`: the piece's left back floor corner, seen from its front. `material` replaces the decor
    the model is offered in, `front` only that of doors and drawer fronts.
    """
    root = group(piece["model"], at, turn)
    if piece.get("file"):
        return own_model(piece, root)
    if "decors" in piece:
        return custom(piece, library, root, material, front)
    names = decor_names(piece, material, front)
    for number, part in enumerate(piece["meshes"]):
        build(part, library, names, root, number)
    if piece["handles"]:
        handles(piece, library, root)
    for b in piece["boxes"]:
        if b.get("open"):
            hinges(b, looks_of(library)["steel"], opened(b, root))
    feet(piece, library, root)
    return root


def own_model(piece, root):
    """A model the staff uploaded (GLB) with its own materials, put where `root` expects a piece."""
    before = set(bpy.data.objects)
    bpy.ops.import_scene.gltf(filepath=str(piece["file"]))
    new = [o for o in bpy.data.objects if o not in before]
    for obj in [o for o in new if o.type in ("CAMERA", "LIGHT")]:
        new.remove(obj)
        bpy.data.objects.remove(obj)
    shape = group("own model", turn=piece["turn"])
    shape.scale = (piece["scale"],) * 3
    for obj in new:
        obj.animation_data_clear()
        if obj.parent is None:
            obj.parent = shape
    bpy.context.view_layer.update()
    points = [o.matrix_world @ Vector(c) for o in new if o.type == "MESH" for c in o.bound_box]
    # the left back floor corner goes to the root
    shape.location = [-min(p.x for p in points), -max(p.y for p in points), -min(p.z for p in points)]
    shape.parent = root
    return root


def custom(piece, library, root, material, front):
    """A piece of custom.py: boards, steel tube and small round parts."""
    body = material or piece["decors"][0]
    own, second = piece["decors"]
    if front or (material and own == second):
        second = front or material
    for number, b in enumerate(piece["boxes"]):
        decor = second if b["front"] else body
        if b.get("open"):
            leaf = opened(b, root)
            panel(b, library, decor, leaf, number)
            hinges(b, looks_of(library)["steel"], leaf)
        else:
            panel(b, library, decor, root, number)
    steel = library.rough("#1a1b1d", 0.42, 1500, 0.06, 0.0002)
    looks = looks_of(library)
    for tube in piece["metal"]:
        size, at = span(tube)
        box(size, at, steel, root, 0.002)
    for r in piece["rounds"]:
        x, y, z = (v / 1000 for v in r["at"])
        turn = {"x": (0, 90, 0), "y": (0, 0, 0), "z": (90, 0, 0)}[r["axis"]]
        cylinder(r["radius"] / 1000, r["length"] / 1000, (x, -z, y), looks[r["look"]], root, turn)
    handles(piece, library, root)
    return root


def looks_of(library):
    return {"black": library.plain("#17181a", 0.4), "steel": library.plain("#c9cbcd", 0.22, 1.0)}


def opened(b, root):
    """
    What an open door hangs on: turned about its hinge edge, its parts placed as if it were shut. The
    edge is that of its front, as in the site's 3D, so that two doors on one board do not cross.
    """
    x, face, degrees = hinge_of(b)
    edge = Vector((x / 1000, -face / 1000, 0))
    pivot = group("hinge", edge, degrees)
    pivot.parent = root
    leaf = group("leaf", -edge)
    leaf.parent = pivot
    return leaf


def hinge_of(b):
    """Where a door turns (x, z in mm) and by how much, in degrees about the vertical."""
    right = b.get("hingeSide") == "right"
    return b["max" if right else "min"][0], b["max"][2], b["swing"] if right else -b["swing"]


def reach_of(piece):
    """How far a piece's open doors stand out: their far edges, (x, z) in mm."""
    for b in piece["boxes"]:
        if b.get("open"):
            x, face, degrees = hinge_of(b)
            wide = b["max"][0] - b["min"][0]
            turn = math.radians(abs(degrees))
            inward = 1 if degrees < 0 else -1  # from the hinge along the shut door
            yield x + inward * wide * math.cos(turn), face + wide * math.sin(turn)


def hinges(b, steel, leaf):
    """The cups of the hinges on a door's inner side."""
    (x0, y0, back), (x1, y1, _) = b["min"], b["max"]
    x = x0 + 22 if b.get("hingeSide") == "left" else x1 - 22
    for y in (y0 + 100, (y0 + y1) / 2, y1 - 100):
        cylinder(0.0175, 0.003, (x / 1000, -back / 1000 + 0.001, y / 1000), steel, leaf, (90, 0, 0))
        box((0.060, 0.030, 0.014), (x / 1000, -back / 1000 + 0.008, y / 1000), steel, leaf, 0.003)


def span(part):
    """The size and the middle of a part, in metres and Blender's axes."""
    low, high = part["min"], part["max"]
    x, y, z = ((a + b) / 2000 for a, b in zip(low, high))
    wide, tall, deep = ((b - a) / 1000 for a, b in zip(low, high))
    return (wide, deep, tall), (x, -z, y)


def panel(b, library, decor, root, number):
    """A board with its bands: the decor in mm along its grain, from its own place of the sheet."""
    size, at = span(b)
    obj = box(size, at, library.board(decor, "face"), root, 0.0012, 3)
    for part in ("band", "joint"):
        obj.data.materials.append(library.board(decor, part))
    grain = {0: 0, 1: 2, 2: 1}[b["grain"]]
    thin = size.index(min(size))
    sides = [i for i in range(3) if i != thin]
    banded = min(size[i] for i in sides) > 0.03
    if banded:
        cut_bands(obj.data, size, sides)
    shift = [random.Random(f"{number}{axis}").uniform(0, 5000) for axis in "uv"]
    layer = obj.data.uv_layers.new(name="UVMap")
    for polygon in obj.data.polygons:
        normal = max(range(3), key=lambda i: abs(polygon.normal[i]))
        along = grain if grain != thin else sides[1]
        if normal != thin:  # a band's grain runs along the edge it is glued to
            along = next(i for i in sides if i != normal)
            polygon.material_index = 1
        elif banded:
            # mm from the nearest edge, which is the one across `nearest`
            gap, nearest = min((1000 * (size[i] / 2 - abs(polygon.center[i])), i) for i in sides)
            if gap < BAND + JOINT:
                polygon.material_index = 1 if gap < BAND else 2
                along = next(i for i in sides if i != nearest)
        across = next(i for i in range(3) if i not in (normal, along))
        for loop in polygon.loop_indices:
            at = obj.data.vertices[obj.data.loops[loop].vertex_index].co
            layer.data[loop].uv = (at[across] * 1000 + shift[0], at[along] * 1000 + shift[1])


def cut_bands(data, size, sides):
    """Splits a board's faces where its bands and their glue lines end."""
    shape = bmesh.new()
    shape.from_mesh(data)
    for axis in sides:
        for inset in (BAND, BAND + JOINT):
            for side in (-1, 1):
                spot, normal = Vector(), Vector()
                spot[axis], normal[axis] = side * (size[axis] / 2 - inset / 1000), 1
                every = [*shape.verts, *shape.edges, *shape.faces]
                bmesh.ops.bisect_plane(shape, geom=every, plane_co=spot, plane_no=normal)
    shape.to_mesh(data)
    shape.free()


def decor_names(piece, material, front):
    """{decor of the model: the decor to show}; the fronts' decor is separate where it differs"""
    names = {}
    front_decors = {b["material"] for b in piece["boxes"] if b["role"] in FRONTS}
    body_decors = {b["material"] for b in piece["boxes"] if b["role"] in CARCASS}
    if material:
        names[piece["decor"]] = material
    if front:
        for decor in front_decors - body_decors:
            names[decor] = front
    return names


def build(part, library, names, root, number):
    # each board is cut from its own place of the sheet; the site's own shift is almost the same
    # for two doors, which shows on a decor with a small photo
    shift = [random.Random(f"{number}{axis}").uniform(0, 5000) for axis in "uv"]
    move = Matrix.Scale(0.001, 4) @ AXES @ matrix(part["matrix"])
    normal = move.to_3x3().inverted().transposed()
    xyz, normals, index = part["position"], part["normal"], part["index"]
    data = bpy.data.meshes.new("part")
    data.from_pydata(
        [move @ Vector(xyz[i : i + 3]) for i in range(0, len(xyz), 3)],
        [],
        [index[i : i + 3] for i in range(0, len(index), 3)],
    )
    for look in part["materials"]:
        data.materials.append(material_of(look, library, names))
    for span in part["groups"]:
        for triangle in range(span["start"] // 3, (span["start"] + span["count"]) // 3):
            data.polygons[triangle].material_index = span["materialIndex"]
    if part["uv"]:
        layer = data.uv_layers.new(name="UVMap")
        for loop in data.loops:
            u, v = part["uv"][2 * loop.vertex_index : 2 * loop.vertex_index + 2]
            layer.data[loop.index].uv = (u + shift[0], v + shift[1])
    obj = add(bpy.data.objects.new("part", data), root)
    smooth(obj)
    data.normals_split_custom_set_from_vertices(
        [(normal @ Vector(normals[i : i + 3])).normalized() for i in range(0, len(normals), 3)]
    )


def matrix(rows):
    return Matrix([rows[i : i + 4] for i in range(0, 16, 4)])


def material_of(look, library, names):
    if not look["decor"]:
        return library.plain(look["color"], look["roughness"], look["metalness"])
    # the viewer's shades (viewer/materials.ts): face 1, band 0.8, raw edge 0.72, joint 0.3
    shade = look["shade"]
    part = "face" if shade > 0.9 else "band" if shade > 0.76 else "raw" if shade > 0.5 else "joint"
    return library.board(names.get(look["decor"], look["decor"]), part)


def handles(piece, library, root):
    """
    «Ручка рим 160 мм» FR014 where the Bazis files have it: 40 mm from a door's opening edge, in
    the middle of a drawer front. Its look is a plain black bar until we have its photo.
    """
    black = library.plain("#17181a", 0.34, 0.6)
    for b in piece["boxes"]:
        if b["role"] not in FRONTS:
            continue
        (x0, y0, _), (x1, y1, face) = b["min"], b["max"]
        if b["role"] == "drawer_front":
            handle((x0 + x1) / 2, (y0 + y1) / 2, face, True, black, root)
            continue
        x = x1 - 40 if b.get("hingeSide") == "left" else x0 + 40
        on = opened(b, root) if b.get("open") else root
        # a tall door: at hand height; a low one: 40 mm under its top
        handle(x, 925 if y1 - y0 > 1000 else y1 - 120, face, False, black, on)


def handle(x, height, face, across, material, root, length=0.160):
    x, y, z = x / 1000, -face / 1000, height / 1000

    def size(along, thick, other):
        return (along, thick, other) if across else (other, thick, along)

    box(size(length + 0.012, 0.008, 0.010), (x, y - 0.026, z), material, root, 0.0025)
    for end in (-length / 2, length / 2):
        spot = (x + end, y - 0.012, z) if across else (x, y - 0.012, z + end)
        box(size(0.010, 0.024, 0.010), spot, material, root, 0.0015)


def feet(piece, library, root):
    """What the piece stands on, in the gap the model leaves under its lowest boards."""
    low = min(b["min"][1] for b in piece["boxes"])
    if low < 2:
        return  # it has its own feet (the lifting desk)
    for b in piece["boxes"]:
        if b["min"][1] > low + 0.5 or b["role"] not in CARCASS:
            continue
        (x0, _, z0), (x1, _, z1) = b["min"], b["max"]
        inset = 50 if x1 - x0 > 100 else (x1 - x0) / 2
        for x in {x0 + inset, x1 - inset}:
            for z in (z0 + 50, z1 - 50):
                at = (x / 1000, -z / 1000, 0)
                if low < 10:
                    cylinder(0.010, low / 1000, (at[0], at[1], low / 2000), library.plain("#eeeeee", 0.4), root)
                else:
                    h = low / 1000
                    profile = [(0.021, 0), (0.024, 0.002), (0.022, h)]
                    lathe(profile, at, library.plain("#1b1c1e", 0.45), root)


def open_cells(piece):
    """
    The compartments one can look into: (x0, x1, floor, height, back, front) in the piece's own
    metres, `back` / `front` as depth from its back. Behind a door or a drawer is not open.
    """
    boxes = piece["boxes"]
    flats = [b for b in boxes if b["role"] in ("top", "bottom", "shelf", "worktop")]
    walls = [b for b in boxes if b["role"] in ("side", "partition", "leg")]
    fronts = [b for b in boxes if b["role"] in FRONTS]
    cells = []
    for floor in flats:
        (fx0, _, z0), (fx1, y, z1) = floor["min"], floor["max"]
        cuts = {fx0, fx1}
        for wall in walls:
            if wall["min"][1] <= y + 5 and wall["max"][1] > y + 50:
                cuts |= {min(max(v, fx0), fx1) for v in (wall["min"][0], wall["max"][0])}
        cuts = sorted(cuts)
        for x0, x1 in zip(cuts, cuts[1:]):
            middle = (x0 + x1) / 2
            solid = [w for w in walls if w["min"][0] < middle < w["max"][0] and w["min"][1] <= y + 5 and w["max"][1] > y + 50]
            above = [f["min"][1] for f in flats if f["min"][1] > y and f["min"][0] < middle < f["max"][0]]
            if x1 - x0 < 150 or solid or not above:
                continue
            height = min(above) - y
            closed = any(
                f["min"][0] < middle < f["max"][0] and f["min"][1] < y + height / 2 < f["max"][1]
                for f in fronts
            )
            if height >= 90 and not closed:
                cells.append(tuple(v / 1000 for v in (x0, x1, y, height, z0, z1)))
    return sorted(cells, key=lambda c: (c[2], c[0]))
