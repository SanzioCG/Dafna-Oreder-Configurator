"""Things that make a room lived in: chairs, plants, books, lamps. All drawn here (no licences)."""

import math
import random

import bpy
from mathutils import Vector

from .core import box, cylinder, group, lathe, mesh, smooth, tube
from .materials import linear

BOOKS = ["#e6dfd2", "#46555a", "#a8978a", "#7f8c86", "#2e3338", "#d4c4ab", "#7a6a60", "#c9ccc9"]
CLAY = ["#efece6", "#8a6f5c", "#55655f", "#2e3338", "#8c9a8c"]


class Props:
    def __init__(self, library, seed=4):
        self.library = library
        self.random = random.Random(seed)
        plain = library.plain
        self.black = plain("#1c1d1f", 0.45)
        self.plastic = plain("#1a1b1d", 0.5)
        self.chrome = plain("#c9ccd0", 0.18, 1.0)
        self.paper = plain("#f4f1ea", 0.85)
        self.ceramic = plain("#efece6", 0.25)

    # ---- on shelves and tables

    def vase(self, at, scale=1.0, color=None):
        color = color or self.random.choice(CLAY)
        profile = [(0.04, 0), (0.06, 0.02), (0.072, 0.1), (0.05, 0.19), (0.022, 0.24), (0.026, 0.27)]
        lathe([(r * scale, z * scale) for r, z in profile], at, self.library.plain(color, 0.35))

    def book_row(self, x, y_front, z, width, room, depth):
        """Standing books from `x` for `width`, no taller than `room`."""
        end, tallest = x + width, min(0.27, room - 0.02)
        while True:
            thick = self.random.uniform(0.016, 0.038)
            if x + thick > end:
                return
            tall = self.random.uniform(0.75, 1) * tallest
            deep = min(depth, self.random.uniform(0.14, 0.19))
            color = self.random.choice(BOOKS)
            at = (x + thick / 2, y_front + deep / 2, z + tall / 2)
            box((thick, deep, tall), at, self.library.plain(color, 0.62))
            if self.random.random() < 0.6:
                band = (at[0], y_front - 0.0002, z + tall * 0.78)
                box((thick, 0.001, 0.012), band, self.library.plain("#c9b58a", 0.4, 0.6), bevel=0)
            x += thick + 0.0008

    def book_pile(self, at, count=3, colors=("#d8cfbf", "#6d7b78", "#a98672")):
        x, y, z = at
        sizes = [(0.24, 0.17, 0.028), (0.23, 0.16, 0.022), (0.21, 0.15, 0.018)]
        for color, size, turn in zip(colors[:count], sizes, (3, -4, 7)):
            box(size, (x, y, z + size[2] / 2), self.library.plain(color, 0.6), bevel=0.0015, turn=(0, 0, turn))
            z += size[2]

    def binders(self, x, y_front, z, count, color):
        for _ in range(count):
            box((0.07, 0.27, 0.315), (x + 0.035, y_front + 0.135, z + 0.1575), self.library.plain(color, 0.55), bevel=0.003)
            box((0.045, 0.001, 0.11), (x + 0.035, y_front - 0.0005, z + 0.2), self.paper, bevel=0)
            x += 0.073

    def storage_box(self, at, room):
        height = min(0.16, room * 0.62)
        for part, (tall, z, color) in enumerate(
            [(height * 0.8, at[2] + height * 0.4, "#8c9a8c"), (height * 0.2, at[2] + height * 0.9, "#7f8c7f")]
        ):
            box((0.27 + part * 0.006, 0.21, tall), (at[0], at[1], z), self.library.plain(color, 0.7), bevel=0.003)

    def fill_shelves(self, cells, at):
        """Books, binders and vases in a cabinet's open compartments, whatever their size."""
        turn = 0
        for x0, x1, floor, room, back, front in cells:
            width, depth = x1 - x0, front - back
            x, z = at[0] + x0, at[2] + floor
            y_front = at[1] - front + 0.05
            y_middle = at[1] - (front + back) / 2
            what, turn = turn % 4, turn + 1
            if room < 0.15:
                self.book_pile((x + width / 2, y_middle, z), 2 if room > 0.07 else 1)
            elif what == 0 and room > 0.33 and depth > 0.33:
                count = max(1, min(4, int(width * 0.55 / 0.073)))
                self.binders(x + 0.015, y_front, z, count, "#39464c")
                if width > 0.5:
                    self.vase((x1 + at[0] - 0.14, y_middle, z), min(1, room / 0.32) * 0.85)
            elif what in (0, 1):
                self.book_row(x + 0.012, y_front, z, width * 0.55, room, depth - 0.07)
                if width > 0.5:
                    self.book_pile((x1 + at[0] - 0.17, y_middle, z), 2)
            elif what == 2:
                self.vase((x + width * 0.27, y_middle, z), min(1, (room - 0.03) / 0.27))
                if width > 0.45:
                    self.book_pile((x + width * 0.70, y_middle, z), 3)
            elif width > 0.45:
                self.storage_box((x + 0.17, y_middle, z), room)
                self.book_row(x + width * 0.5, y_front, z, width * 0.42, room, depth - 0.07)
            else:
                self.storage_box((x + width / 2, y_middle, z), room)

    def cup(self, at):
        x, y, z = at
        profile = [(0.036, 0), (0.040, 0.004), (0.041, 0.09), (0.0385, 0.09), (0.037, 0.008)]
        lathe(profile, at, self.ceramic)
        grip = [(0.04, 0.07), (0.072, 0.064), (0.072, 0.03), (0.04, 0.022)]
        tube([(x + dx, y, z + dz) for dx, dz in grip], 0.0045, self.ceramic)
        cylinder(0.0365, 0.002, (x, y, z + 0.076), self.library.plain("#2a160c", 0.1))

    def notebook(self, at, turn, color="#4a5a55"):
        root = group("notebook", at, turn)
        box((0.15, 0.21, 0.014), (0, 0, 0.007), self.library.plain(color, 0.6), root)
        box((0.008, 0.212, 0.0146), (0.062, 0, 0.0074), self.black, root, 0.0005)
        cylinder(0.0042, 0.142, (0.02, 0, 0.0185), self.black, root, (90, 0, 24))

    def laptop(self, at, turn):
        """Its screen looks to -Y at turn 0."""
        silver = self.library.plain("#a9abad", 0.32, 0.9)
        root = group("laptop", at, turn)
        box((0.325, 0.225, 0.012), (0, 0, 0.008), silver, root, 0.005)
        box((0.28, 0.105, 0.0012), (0, 0.035, 0.0143), self.black, root, 0.0005)
        box((0.11, 0.07, 0.0006), (0, -0.066, 0.0143), self.library.plain("#97999b", 0.3, 0.8), root, 0.0002)
        lid = group("lid", (0, 0.112, 0.013))
        lid.parent = root
        lid.rotation_euler[0] = math.radians(-17)
        box((0.325, 0.006, 0.215), (0, 0.003, 0.1075), silver, lid, 0.003)
        box((0.312, 0.001, 0.198), (0, -0.0006, 0.108), self.black, lid, 0)
        box((0.300, 0.0006, 0.184), (0, -0.0014, 0.110), self.library.glow("#9fb0bf", 0.6), lid, 0)

    def desk_lamp(self, at, reach=-1):
        x, y, z = at
        cylinder(0.075, 0.016, (x, y, z + 0.008), self.black)
        tube([(x, y, z + 0.01), (x, y, z + 0.40)], 0.006, self.black, curved=False)
        head = (x + reach * 0.26, y - 0.06, z + 0.46)
        tube([(x, y, z + 0.39), head], 0.006, self.black, curved=False)
        cylinder(0.013, 0.03, (x, y, z + 0.39), self.black)
        profile = [(0, 0.08), (0.028, 0.073), (0.060, 0), (0.062, 0), (0.03, 0.075), (0.022, 0.09)]
        lathe(profile, (head[0] + reach * 0.01, head[1], z + 0.385), self.black)

    # ---- in the room

    def pendant(self, at, ceiling, radius=0.2, height=0.16):
        x, y, z = at
        tube([(x, y, ceiling), (x, y, z + height - 0.01)], 0.0025, self.black, curved=False)
        cylinder(0.05, 0.02, (x, y, ceiling - 0.01), self.black)
        profile = [
            (0, height - 0.015),
            (0.042, height - 0.026),
            (radius - 0.003, 0),
            (radius, 0),
            (0.045, height - 0.02),
            (0.03, height - 0.002),
            (0, height),
        ]
        lathe(profile, at, self.library.plain("#23282a", 0.5))
        cylinder(0.03, 0.05, (x, y, z + 0.05), self.library.glow("#ffe3bd", 14), bevel=0.02)

    def picture(self, at, size=(0.5, 0.7), kind=1):
        """A framed print on the back wall (y = 0)."""
        (x, z), (w, h) = at, size
        frame = self.library.plain("#2a2a29", 0.45)
        for side in (-1, 1):
            box((0.016, 0.024, h), (x + side * (w / 2 - 0.008), -0.012, z), frame, bevel=0.001)
            box((w, 0.024, 0.016), (x, -0.012, z + side * (h / 2 - 0.008)), frame, bevel=0.001)
        box((w - 0.02, 0.004, h - 0.02), (x, -0.006, z), self.paper, bevel=0)
        inner_w, inner_h = w - 0.17, h - 0.19
        box((inner_w, 0.001, inner_h), (x, -0.0085, z), self.library.plain("#e9e2d5", 0.9), bevel=0)
        colors = ["#c5a98a", "#55655f", "#d9cdbb", "#a27a63", "#2f3b3f"]
        spots = random.Random(kind)
        for i in range(3):
            r = inner_w * (0.32 - 0.07 * i)
            spot = (
                x + (spots.random() - 0.5) * (inner_w - 2 * r),
                -0.0092 - 0.0005 * i,
                z + (spots.random() - 0.5) * (inner_h - 2 * r),
            )
            color = self.library.plain(colors[(kind + i) % 5], 0.9)
            cylinder(r, 0.0006, spot, color, turn=(90, 0, 0), bevel=0.0001, steps=96)

    def rug(self, center, size):
        wool = self.library.rough("#b9b1a4", 1.0, 420, 0.8, 0.004, Sheen_Weight=0.4)
        box((*size, 0.010), (*center, 0.005), wool, bevel=0.004)

    def cushion(self, size, at, tilt, parent, material, sides=0.0, bow=0.0):
        """A rounded pad; `sides` lifts its left and right, `bow` its middle."""
        width, depth, thick = size
        n = 28
        vertices, faces = [], []
        for up in (1, -1):
            for i in range(n + 1):
                for j in range(n + 1):
                    a, b = 2 * i / n - 1, 2 * j / n - 1
                    ring = max(abs(a), abs(b))
                    round_ = (abs(a) ** 5 + abs(b) ** 5) ** 0.2
                    pull = ring / round_ if round_ else 1
                    px, py = a * pull, b * pull
                    edge = max(0, 1 - ring**6) ** 0.5
                    z = up * thick / 2 * edge * (1 if up > 0 else 0.75)
                    vertices.append(
                        (px * width / 2, py * depth / 2, z + sides * px * px + bow * (1 - py * py))
                    )
        row = n + 1
        for side in (0, 1):
            for i in range(n):
                for j in range(n):
                    k = side * row * row + i * row + j
                    quad = (k, k + row, k + row + 1, k + 1)
                    faces.append(quad if side == 0 else quad[::-1])
        obj = mesh("cushion", vertices, faces, material, parent)
        obj.location = at
        obj.rotation_euler[0] = math.radians(tilt)
        smooth(obj)
        obj.modifiers.new("weld", "WELD").merge_threshold = 0.0005
        fine = obj.modifiers.new("fine", "SUBSURF")
        fine.levels = fine.render_levels = 1

    def _star_base(self, root):
        cylinder(0.028, 0.2, (0, 0, 0.31), self.chrome, root)
        cylinder(0.036, 0.14, (0, 0, 0.17), self.plastic, root)
        for k in range(5):
            leg = group("leg", turn=72 * k + 17)
            leg.parent = root
            tube([(0.02, 0, 0.115), (0.16, 0, 0.105), (0.315, 0, 0.075)], 0.017, self.chrome, leg)
            for side in (-1, 1):
                cylinder(0.029, 0.018, (0.32, side * 0.015, 0.029), self.plastic, leg, (90, 0, 0), 0.004)
            cylinder(0.009, 0.04, (0.315, 0, 0.066), self.plastic, leg)

    def office_chair(self, at, turn):
        """All chairs: the sitter looks to -Y at turn 0."""
        root = group("office chair", at, turn)
        cloth = self.library.rough("#33383b", 0.95, 700, 0.5, 0.001, Sheen_Weight=0.35)
        self.cushion((0.50, 0.49, 0.085), (0, -0.01, 0.475), 0, root, cloth, 0.018)
        self.cushion((0.46, 0.56, 0.055), (0, 0.265, 0.80), 80, root, cloth, 0.05, 0.022)
        spine = [(0, 0.05, 0.415), (0, 0.24, 0.43), (0, 0.31, 0.56), (0, 0.315, 0.80)]
        tube(spine, 0.02, self.plastic, root)
        box((0.26, 0.24, 0.035), (0, 0, 0.415), self.plastic, root, 0.01)
        for s in (-1, 1):
            arm = [(s * 0.2, 0.03, 0.425), (s * 0.285, 0.03, 0.44), (s * 0.30, 0.03, 0.55), (s * 0.30, 0.03, 0.66)]
            tube(arm, 0.013, self.plastic, root)
            box((0.07, 0.26, 0.028), (s * 0.30, 0, 0.675), self.plastic, root, 0.012, 4)
        self._star_base(root)

    def manager_chair(self, at, turn):
        root = group("manager chair", at, turn)
        leather = self.library.rough("#1f1e1e", 0.42, 420, 0.12, 0.001, Coat_Weight=0.12)
        self.cushion((0.54, 0.52, 0.12), (0, -0.01, 0.48), 0, root, leather, 0.02)
        for k in range(4):
            spot = (0, 0.255 + 0.013 * k + (0.01 if k == 3 else 0), 0.60 + 0.185 * k)
            self.cushion((0.52, 0.205, 0.085), spot, 82, root, leather, 0.045, 0.012)
        box((0.42, 0.03, 0.70), (0, 0.315, 0.86), self.plastic, root, 0.014, 4, (-4, 0, 0))
        tube([(0, 0.05, 0.42), (0, 0.26, 0.43), (0, 0.335, 0.6)], 0.022, self.plastic, root)
        for s in (-1, 1):
            arm = [
                (s * 0.22, -0.16, 0.44),
                (s * 0.315, -0.17, 0.50),
                (s * 0.32, -0.15, 0.66),
                (s * 0.32, 0.10, 0.67),
                (s * 0.26, 0.27, 0.66),
            ]
            tube(arm, 0.014, self.chrome, root)
            box((0.06, 0.27, 0.026), (s * 0.32, -0.03, 0.69), leather, root, 0.012, 4)
        self._star_base(root)

    def visitor_chair(self, at, turn, color="#6b625a"):
        root = group("visitor chair", at, turn)
        cloth = self.library.rough(color, 0.9, 700, 0.4, 0.001, Sheen_Weight=0.3)
        self.cushion((0.47, 0.46, 0.07), (0, -0.01, 0.455), 0, root, cloth, 0.02)
        self.cushion((0.45, 0.40, 0.05), (0, 0.235, 0.69), 80, root, cloth, 0.06, 0.015)
        box((0.36, 0.36, 0.015), (0, 0, 0.428), self.black, root, 0.004)
        for s in (-1, 1):
            tube([(s * 0.17, -0.17, 0.43), (s * 0.225, -0.235, 0.006)], 0.011, self.black, root, False)
            tube([(s * 0.17, 0.16, 0.43), (s * 0.225, 0.255, 0.006)], 0.011, self.black, root, False)
            back = [(s * 0.13, 0.17, 0.43), (s * 0.15, 0.24, 0.50), (s * 0.15, 0.27, 0.72)]
            tube(back, 0.010, self.black, root)

    def lounge_chair(self, at, turn, color="#5d6b64"):
        root = group("lounge chair", at, turn)
        velvet = self.library.rough(color, 0.88, 500, 0.3, 0.001, Sheen_Weight=0.5)
        wood = self.library.plain("#5a3d29", 0.45)
        self.cushion((0.66, 0.62, 0.15), (0, -0.02, 0.385), -4, root, velvet, 0.01, 0.01)
        self.cushion((0.66, 0.44, 0.13), (0, 0.285, 0.60), 76, root, velvet, 0.03, 0.02)
        for s in (-1, 1):
            self.cushion((0.50, 0.24, 0.09), (s * 0.34, 0.02, 0.46), 0, root, velvet)
            for y in (-0.24, 0.24):
                top = Vector((s * 0.25, y * 0.85, 0.32))
                tube([top, (s * 0.29, y * 1.12, 0.004)], 0.014, wood, root, False)

    def coffee_table(self, at):
        x, y, _ = at
        lathe([(0.17, 0), (0.17, 0.012), (0.018, 0.02), (0.018, 0.40)], at, self.black)
        cylinder(0.27, 0.022, (x, y, 0.411), self.library.plain("#d9d5cc", 0.25), bevel=0.004, steps=96)
        self.book_pile((x - 0.06, y - 0.03, 0.422), 2, ("#a98672", "#d8cfbf"))
        self.cup((x + 0.12, y + 0.09, 0.422))

    def plant(self, at, height=1.1, blades=18, pot="#d9d4ca", radius=0.18, seed=3):
        """A snake plant: tall twisted blades with a pale edge."""
        rnd = random.Random(seed)
        root = group("plant", at)
        r = radius
        profile = [(r * 0.72, 0), (r * 0.8, 0.01), (r, 0.30), (r * 0.98, 0.315), (r * 0.9, 0.315), (r * 0.86, 0.27), (0.001, 0.27)]
        lathe(profile, (0, 0, 0), self.library.plain(pot, 0.6), root)
        cylinder(r * 0.86, 0.02, (0, 0, 0.272), self.library.plain("#2a211a", 1.0), root)
        for i in range(blades):
            around, out = rnd.uniform(0, 6.28), r * 0.62 * math.sqrt(i / blades)
            length = height * rnd.uniform(0.55, 1) * (1.05 - 0.35 * i / blades)
            width, twist = rnd.uniform(0.026, 0.036), rnd.uniform(-0.9, 0.9)
            lean, facing = 0.10 + 0.55 * out / r * rnd.uniform(0.5, 1), rnd.uniform(0, 6.28)
            self._blade(root, around, out, length, width, twist, lean, facing)

    def _blade(self, root, around, out, length, width, twist, lean, facing):
        steps, across = 26, (-1, -0.5, 0, 0.5, 1)
        vertices, faces, uvs = [], [], []
        for k in range(steps + 1):
            t = k / steps
            taper = 1 if t < 0.72 else max(0.01, 1 - ((t - 0.72) / 0.28) ** 2.2)
            half = width * (0.62 + 0.9 * t - 0.55 * t * t) * taper
            angle, reach = facing + twist * t, out + lean * length * t * t * 0.55
            cx, cy = math.cos(around) * reach, math.sin(around) * reach
            for q in across:
                cup = 0.35 * half * q * q
                x = cx + math.cos(angle) * half * q - math.sin(angle) * cup
                y = cy + math.sin(angle) * half * q + math.cos(angle) * cup
                vertices.append((x, y, 0.27 + length * t))
                uvs.append(((q + 1) / 2, t))
        for k in range(steps):
            for q in range(4):
                c = k * 5 + q
                faces.append((c, c + 1, c + 6, c + 5))
        obj = mesh("blade", vertices, faces, self._leaf(), root)
        layer = obj.data.uv_layers.new(name="UVMap")
        for loop in obj.data.loops:
            layer.data[loop.index].uv = uvs[loop.vertex_index]
        smooth(obj)
        obj.modifiers.new("thick", "SOLIDIFY").thickness = 0.0025

    def _leaf(self):
        made = self.library.made
        if "leaf" in made:
            return made["leaf"]
        material = self.library.plain("#ffffff", 0.38, 0.0, IOR=1.45)
        nodes, links = material.node_tree.nodes, material.node_tree.links
        uv, split = nodes.new("ShaderNodeUVMap"), nodes.new("ShaderNodeSeparateXYZ")
        links.new(uv.outputs[0], split.inputs[0])
        center, side = nodes.new("ShaderNodeMath"), nodes.new("ShaderNodeMath")
        center.operation, side.operation = "SUBTRACT", "ABSOLUTE"
        center.inputs[1].default_value = 0.5
        links.new(split.outputs[0], center.inputs[0])
        links.new(center.outputs[0], side.inputs[0])
        rim = nodes.new("ShaderNodeValToRGB")
        rim.color_ramp.elements[0].position, rim.color_ramp.elements[1].position = 0.36, 0.41
        links.new(side.outputs[0], rim.inputs[0])
        stretch, noise = nodes.new("ShaderNodeMapping"), nodes.new("ShaderNodeTexNoise")
        stretch.inputs["Scale"].default_value = (3, 38, 1)
        noise.inputs["Scale"].default_value = 1
        links.new(uv.outputs[0], stretch.inputs[0])
        links.new(stretch.outputs[0], noise.inputs[0])
        green = nodes.new("ShaderNodeValToRGB")
        for element, place, color in zip(green.color_ramp.elements, (0.4, 0.62), ("#24402f", "#5c7d5d")):
            element.position, element.color = place, linear(color)
        links.new(noise.outputs[0], green.inputs[0])
        mix = nodes.new("ShaderNodeMix")
        mix.data_type = "RGBA"
        mix.inputs[7].default_value = linear("#c3c487")
        links.new(rim.outputs[0], mix.inputs[0])
        links.new(green.outputs[0], mix.inputs[6])
        links.new(mix.outputs[2], nodes["Principled BSDF"].inputs["Base Color"])
        made["leaf"] = material
        return material

    def sign(self, svg, at, width, color="#f4f2ec"):
        """The logo as letters 8 mm thick on the back wall."""
        before = set(bpy.data.objects)
        bpy.ops.import_curve.svg(filepath=str(svg))
        curves = [o for o in bpy.data.objects if o not in before and o.type == "CURVE"]
        bpy.context.view_layer.update()
        corners = [o.matrix_world @ Vector(c) for o in curves for c in o.bound_box]
        x0, x1 = min(p.x for p in corners), max(p.x for p in corners)
        y0, y1 = min(p.y for p in corners), max(p.y for p in corners)
        scale = width / (x1 - x0)
        root = group("sign", at)
        root.rotation_euler[0], root.scale = math.pi / 2, (scale,) * 3
        letters, blue = self.library.plain(color, 0.4), self.library.plain("#009FE2", 0.4)
        for curve in curves:
            r, g, b = curve.data.materials[0].diffuse_color[:3]
            bar = b > r + 0.2  # the logo's blue bars lie over its letters
            curve.parent = root
            curve.location = (-(x0 + x1) / 2, -(y0 + y1) / 2, 0.002 / scale if bar else 0)
            curve.data.extrude = 0.008 / scale
            curve.data.materials.clear()
            curve.data.materials.append(blue if bar else letters)


