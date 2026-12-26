"""
The scenes. Each takes the job's pieces, sets them out by their real sizes and builds the room
round them, so another cabinet width or one cabinet more needs no change here.
"""

import math
import random

import bpy
from mathutils import Matrix, Vector

from .core import area_light, box, camera, mesh, sky, smooth, sun, tube
from .furniture import open_cells, place, reach_of
from .materials import MaterialError

HEIGHT = 2.95
BACKDROP = "#dcd9d3"
STUDIO_TURN = 180  # degrees: the umbrella of the HDR picture to the front left
# degrees: how far a piece is turned from the studio's camera, and how far that looks down
STAGE_TURN, STAGE_HEIGHT = -30, 13.5
WALK = 0.03  # the gap between a cabinet and the wall behind it


class Item:
    """One piece of the job: its model and the decors asked for."""

    def __init__(self, piece, material, front):
        self.piece, self.material, self.front = piece, material, front
        self.width, self.height, self.depth = (v / 1000 for v in piece["size"])
        self.kind = piece["kind"]


class Studio:
    def __init__(self, library, props, items, job, assets):
        self.library, self.props, self.items, self.job, self.assets = library, props, items, job, assets
        self.desks = [i for i in items if i.kind == "desk"]
        self.pedestals = [i for i in items if i.kind == "pedestal"]
        self.cabinets = [i for i in items if i.kind == "wardrobe"]

    def put(self, item, at, turn=0.0):
        place(item.piece, self.library, at, turn, item.material, item.front)

    def cabinet_row(self, x, limit):
        """The cabinets side by side along the back wall from `x`, their open shelves filled."""
        width = sum(c.width for c in self.cabinets)
        if width > limit:
            raise MaterialError(f"Shkaflar jami {width:.1f} m, bu sahnaga {limit:.1f} m gacha sig'adi")
        for cabinet in self.cabinets:
            at = (x, -WALK, 0)
            self.put(cabinet, at)
            self.props.fill_shelves(open_cells(cabinet.piece), at)
            x += cabinet.width + 0.003
        return x

    # ---- the pictures

    def stage(self, margin=0.16, headroom=0.0, watts=(60, 9), softbox=(-1.5, -1.0, 2.6), wide=2.6):
        """
        The one setup of every studio picture: the pieces in a row, turned by the same angle, seen by
        the same lens from the same direction in the same light. Only the distance follows the size,
        and everything round the pieces grows with it, so the pictures of an offer match. `headroom`:
        a share of their height left free above, `watts`: of the softbox and of the fill light,
        `softbox`: where it stands, `wide`: its side, both in shares of the pieces' size.
        """
        if not 1 <= len(self.items) <= 8:
            raise MaterialError("Studiya sahnasida 1 tadan 8 tagacha mebel bo'ladi")
        gap = 0.22
        width = sum(i.width for i in self.items) + gap * (len(self.items) - 1)
        depth, height = max(i.depth for i in self.items), max(i.height for i in self.items)
        reach = max(width, height, 0.8)
        usual = -STAGE_TURN if all(i.piece.get("mirrored") for i in self.items) else STAGE_TURN
        degrees = self.job.get("turn", usual)
        down = math.tan(math.radians(self.job.get("height", STAGE_HEIGHT)))
        turn = Matrix.Rotation(math.radians(degrees), 3, "Z")
        half_w, half_d = width / 2, depth / 2
        corners = [turn @ Vector((a * half_w, b * half_d, 0)) for a in (-1, 1) for b in (-1, 1)]
        x = -width / 2
        for item in self.items:
            # their fronts on one line
            at = Vector((x, -depth / 2 + item.depth, 0))
            self.put(item, turn @ at, degrees)
            for across in (0, item.width):
                for back in (0, -item.depth):
                    for up in (0, item.height * (1 + headroom)):
                        corners.append(turn @ (at + Vector((across, back, up))))
            for x_out, z_out in reach_of(item.piece):
                for up in (0, item.height):
                    corners.append(turn @ (at + Vector((x_out / 1000, -z_out / 1000, up))))
            x += item.width + gap
        aim = (0, 0, height / 2)
        area_light([v * reach for v in softbox], aim, wide * reach, watts[0] * reach**2)
        area_light((2.2 * reach, -2.0 * reach, reach), aim, 1.2 * reach, watts[1] * reach**2)
        return camera(corners, (0, 1, -down), 80, margin), reach, width, depth

    def white(self):
        """On white, for any page: only the shadow under the furniture."""
        floor = box((60, 60, 0.01), (0, 0, -0.005), self.library.plain("#ffffff", 0.9), bevel=0)
        floor.is_shadow_catcher = True
        bpy.context.scene.render.film_transparent = True
        sky(strength=0.55)
        self.stage()

    def dafna(self):
        """
        Dafna's own studio: nothing but a pale seamless backdrop. The light is that of a real photo
        studio, taken as an HDR picture, plus softboxes; it is set so that a decor keeps its colour.
        """
        reach, depth = self.photo_light()
        self.cove(reach, 1.3 * reach + depth)

    def cut_out(self):
        """As in Dafna's studio, but nothing behind: a PNG with the furniture and its soft shadow."""
        self.photo_light()
        floor = box((60, 60, 0.01), (0, 0, -0.005), self.library.plain(BACKDROP, 0.9), bevel=0)
        floor.is_shadow_catcher = True
        bpy.context.scene.render.film_transparent = True
        bpy.context.scene.render.image_settings.color_mode = "RGBA"

    def photo_light(self):
        # one softbox from the front left, hardly any fill: the side and the inside of a piece fall
        # into shade, and that shows its volume
        _, reach, _, depth = self.stage(0.12, headroom=0.05, softbox=(-2.0, -2.0, 1.9), wide=0.8, watts=(52, 1.0))
        sky(strength=0.06, picture=self.assets["studio"], turn=STUDIO_TURN, saturation=0.15)
        # from behind, along the edges: parts the furniture from the backdrop
        rim = area_light((-1.6 * reach, 0.5 * reach, 2.1 * reach), (0, 0, 0.4 * reach), 0.9 * reach, 6 * reach**2)
        rim.visible_glossy = False
        return reach, depth

    def cove(self, reach, wall):
        """A photographer's backdrop: the floor runs up into the wall without an edge."""
        r, wide, steps = 1.1 * reach, 14 * reach, 24
        line = [(-14 * reach, 0.0)]
        for i in range(steps + 1):
            a = math.pi / 2 * i / steps
            line.append((wall - r + r * math.sin(a), r - r * math.cos(a)))
        line.append((wall, 12 * reach))
        vertices = [(side * wide, y, z) for y, z in line for side in (-1, 1)]
        faces = [(2 * i, 2 * i + 1, 2 * i + 3, 2 * i + 2) for i in range(len(line) - 1)]
        smooth(mesh("cove", vertices, faces, self.library.plain(BACKDROP, 0.75)))

    def office(self):
        """A workplace: the cabinets, then the desk along the same wall."""
        if len(self.desks) != 1:
            raise MaterialError("Ofis sahnasiga bitta stol kerak")
        desk = self.desks[0]
        self.cabinet_row(0, 4.2)
        row = sum(c.width for c in self.cabinets)
        left = row + (0.95 if row else 0.4) + (0.55 if self.pedestals else 0)
        top, back = desk.height, -0.50
        self.put(desk, (left, back, 0))
        for pedestal in self.pedestals[:1]:
            self.put(pedestal, (left - pedestal.width - 0.06, back - 0.05, 0))
        right = left + desk.width
        depth = -(back - desk.depth)  # how far the desk's front is from the wall
        x_wall = right + 1.45
        self.shell(-0.32, x_wall, depth + 6.5, "#e4e0d8", window=("right", 0.8, 4.1))
        self.planks(-0.32, x_wall, depth + 6.5)
        middle = back - desk.depth * 0.45
        p = self.props
        p.laptop((left + desk.width * 0.61, middle, top), -4)
        p.notebook((left + desk.width * 0.39, middle - 0.08, top), 9)
        p.cup((right - 0.28, middle - 0.08, top))
        p.book_pile((left + 0.24, back - 0.20, top))
        p.desk_lamp((right - 0.14, back - 0.13, top))
        p.office_chair((right - 0.38, -depth - 0.50, 0), 218)
        p.plant((right + 0.68, -0.42, 0), 1.1, pot="#8f7f73")
        above = left + desk.width / 2
        p.picture((above - 0.29, 1.62), kind=1)
        p.picture((above + 0.29, 1.62), kind=3)
        p.pendant((above, back - desk.depth / 2, 2.02), HEIGHT)
        self.daylight("right", x_wall, depth)
        points = [(-0.12, 0, 0), (x_wall - 0.75, 0, 2.3), (left, -depth - 0.7, 0), (right + 0.2, -depth - 0.7, 0)]
        camera(points, (0.23, 1, 0), 28.5, 0.03, level=True)

    def manager(self):
        """The manager's office: cabinets behind, the desk facing visitors, a second one across."""
        if not 1 <= len(self.desks) <= 2:
            raise MaterialError("Rahbar kabineti sahnasiga 1 ta yoki 2 ta stol kerak (ikkinchisi majlis uchun)")
        desk, *meeting = self.desks
        row = sum(c.width for c in self.cabinets)
        self.cabinet_row(-row / 2, 5.0)
        half = max(row / 2 + 1.35, desk.width / 2 + 1.5)
        front = -max((c.depth for c in self.cabinets), default=0) - 1.35  # behind it: the manager
        x0, x1 = -desk.width / 2 - 0.1, desk.width / 2 - 0.1
        # turned round: its back is towards the room
        self.put(desk, (x1, front - desk.depth, 0), 180)
        near, middle, top = front - desk.depth, (x0 + x1) / 2, desk.height
        p = self.props
        for pedestal in self.pedestals[:1]:
            self.put(pedestal, (x1 + pedestal.width + 0.08, front - pedestal.depth - 0.05, 0), 180)
        if meeting:
            table = meeting[0]
            self.put(table, (middle - table.depth / 2, near - table.width - 0.002, 0), 90)
            seats = max(1, int(table.width / 0.62))
            aside = table.depth / 2 + 0.26
            for i in range(seats):
                y = near - table.width * (i + 0.62) / (seats + 0.12)
                p.visitor_chair((middle - aside, y, 0), 90 - 4 + 9 * (i % 2))
                p.visitor_chair((middle + aside, y, 0), -90 + 6 - 9 * (i % 2))
            p.vase((middle + 0.02, near - table.width / 2, table.height), 0.62)
            p.notebook((middle - table.depth * 0.2, near - table.width * 0.3, table.height), 84, "#2e3338")
            p.notebook((middle + table.depth * 0.2, near - table.width * 0.72, table.height), -95, "#a98672")
            near -= table.width
        else:
            for side in (-1, 1):
                p.visitor_chair((middle + side * 0.42, near - 0.55, 0), 180 + side * 12)
            near -= 0.85
        p.manager_chair((middle + 0.05, front + 0.42, 0), -9)
        p.laptop((x0 + desk.width * 0.39, front - 0.30, top), 176)
        p.notebook((x0 + desk.width * 0.62, front - 0.26, top), 170)
        p.cup((x0 + desk.width * 0.74, front - 0.34, top))
        p.book_pile((x0 + 0.17, front - 0.40, top))
        p.desk_lamp((x1 - 0.16, front - 0.18, top))
        length = -near + 3.4
        self.shell(-half - 0.6, half + 0.35, length, "#5d6661", window=("left", 1.0, min(4.6, length - 0.6)))
        self.planks(-half - 0.6, half + 0.35, length, 0.42, 0.58)
        p.rug((middle, (front + near) / 2 - 0.1), (desk.width + 1.4, front - near + 0.9))
        p.plant((-row / 2 - 0.5, -0.45, 0), 1.15, 19, "#2f3335", 0.19, 3)
        p.plant((row / 2 + 0.62, -0.5, 0), 0.95, 16, seed=8)
        p.picture((row / 2 + 0.62, 1.78), (0.62, 0.82), 1)
        for i in (-1, 1):
            p.pendant((middle, (front - desk.depth + near) / 2 + i * 0.45, 1.98), HEIGHT, 0.15, 0.14)
        self.daylight("left", -half - 0.6, length - 3.4)
        # dark walls give little light back: a wide soft one from above for the far side
        above = (half * 0.4, front - desk.depth - 1.2, HEIGHT - 0.05)
        area_light(above, (above[0], above[1] + 0.6, 0), 3.2, 75, (1, 0.96, 0.9), 2.4)
        points = [(-row / 2 - 0.7, 0, 0), (row / 2 + 0.95, 0, 2.4), (x0 - 0.3, near, 0), (x1 + 0.3, near, 0)]
        camera(points, (-0.52, 1, 0), 25, 0.03, level=True)

    def reception(self):
        """
        A reception: cabinets on the left, the counter before a slatted wall, a place to wait. The
        counter is a sample drawn here ("reception" of the job), no catalogue model.
        """
        if self.desks or self.pedestals:
            raise MaterialError("Resepshn sahnasiga faqat shkaflar qo'yiladi, resepshn stoli o'zi chiziladi")
        wish = self.job.get("reception", {})
        width = wish.get("width", 2400) / 1000
        if not 1.6 <= width <= 3.6:
            raise MaterialError("Resepshn stolining eni 1600–3600 mm oralig'ida bo'lishi kerak")
        fallback = self.job.get("material")
        wood, body = wish.get("front", fallback), wish.get("body", "ldsp_white_16")
        if not wood:
            raise MaterialError('Resepshn stoli uchun material yozing: "reception": {"front": "..."}')
        end = self.cabinet_row(0, 3.4)
        x0 = end + (0.55 if self.cabinets else 0.9)
        x1, y = x0 + width, -2.15
        x_wall = x1 + 2.35
        self.shell(-0.15, x_wall, 7.2, "#e6e2da", window=("right", 1.3, 4.9), sill=0.12)
        self.tiles(-0.15, x_wall, 7.2)
        slats0, slats1 = x0 - 0.4, x1 + 0.4
        box((slats1 - slats0, 0.012, HEIGHT), ((slats0 + slats1) / 2, -0.006, HEIGHT / 2), self.library.plain("#1e1f20", 1.0), bevel=0)
        x = slats0
        while x < slats1 - 0.02:
            self.panel(wood, (0.030, 0.022, HEIGHT - 0.002), (x + 0.015, -0.023, HEIGHT / 2))
            x += 0.045
        middle = (x0 + x1) / 2
        if wish.get("logo", True):
            self.props.sign(self.assets["logo"], (middle, -0.052, 1.98), 1.15)
        self.counter(x0, width, y, wood, body)
        p = self.props
        p.office_chair((x0 + width * 0.38, y + 1.15, 0), -8)
        p.lounge_chair((x1 + 1.45, -1.05, 0), -28)
        p.lounge_chair((x1 + 1.60, -2.45, 0), -80)
        p.coffee_table((x1 + 0.80, -1.95, 0))
        p.plant((x_wall - 0.32, -0.38, 0), 1.2, 20, "#2f3335", 0.19, 5)
        p.plant((x0 - 0.42, y + 0.1, 0), 0.85, 15, seed=9)
        for i in range(3):
            p.pendant((middle + (i - 1) * width / 3, y + 0.2, 2.42), HEIGHT, 0.13, 0.17)
        self.daylight("right", x_wall, 2.4)
        area_light((middle, -1.3, HEIGHT - 0.1), (middle, 0, 1.4), width + 0.2, 26, (1, 0.88, 0.72), 0.3)
        points = [(-0.05, 0, 0), (x_wall - 0.55, 0, 2.5), (x0 - 0.7, y - 0.4, 0), (x_wall - 0.45, -2.6, 0)]
        camera(points, (0.24, 1, 0), 25, 0.0, level=True)

    def counter(self, x0, width, y, wood, body):
        """The sample counter: 1100 mm high in front of the visitor, a lower part to sign at."""
        t, high = 0.016, width * 0.604
        x1, low = x0 + width, width - high
        self.panel(wood, (high - 0.004, t, 0.98), (x0 + high / 2, y, 0.59), "x")
        self.panel(body, (low, t, 0.72), (x0 + high + low / 2, y, 0.46), "x")
        box((width - 0.06, t, 0.10), ((x0 + x1) / 2, y + 0.05, 0.05), self.library.plain("#1d1e20", 0.5), bevel=0.001)
        self.panel(wood, (high + 0.02, 0.34, 0.032), (x0 + high / 2, y + 0.13, 1.096), "x")
        self.panel(body, (low, 0.70, 0.032), (x0 + high + low / 2, y + 0.33, 0.836), "x")
        self.panel(body, (t, 0.68, 1.08), (x0 + t / 2, y + 0.348, 0.54))
        self.panel(body, (t, 0.68, 0.82), (x1 - t / 2, y + 0.348, 0.41))
        self.panel(body, (high, 0.62, 0.022), (x0 + high / 2, y + 0.36, 0.74), "x")
        self.panel(body, (t, 0.30, 0.34), (x0 + high - t / 2, y + 0.15, 0.91))
        light = self.library.glow("#ffe6c4", 9)
        box((high - 0.02, 0.010, 0.006), (x0 + high / 2, y - 0.022, 1.076), light, bevel=0)
        box((width - 0.10, 0.012, 0.006), ((x0 + x1) / 2, y + 0.02, 0.096), light, bevel=0)
        p, screen = self.props, x0 + width * 0.417
        box((0.54, 0.012, 0.32), (screen, y + 0.48, 1.12), p.black, bevel=0.004)
        box((0.04, 0.03, 0.24), (screen, y + 0.50, 0.87), p.black)
        p.vase((x0 + 0.22, y + 0.15, 1.112), 0.85, "#efece6")
        p.book_pile((x0 + high * 0.78, y + 0.14, 1.112), 2, ("#6d7b78", "#d8cfbf"))
        p.laptop((x1 - low * 0.45, y + 0.36, 0.852), 180)
        p.notebook((x1 - low * 0.82, y + 0.25, 0.852), 9)

    # ---- the room

    def shell(self, x0, x1, depth, back, window, sill=0.3):
        """Walls, ceiling and a tall window from `near` to `far` (from the back wall)."""
        lib, h, middle = self.library, HEIGHT, (x0 + x1) / 2
        side_wall, trim = lib.wall("#edebe6"), lib.plain("#f3f2ee", 0.4)
        width = x1 - x0 + 0.5
        box((width, 0.2, h), (middle, 0.1, h / 2), lib.wall(back), bevel=0)
        box((width, 0.2, h), (middle, -depth - 0.1, h / 2), side_wall, bevel=0)
        box((width, depth + 0.4, 0.2), (middle, -depth / 2, h + 0.1), lib.wall("#f5f4f1"), bevel=0)
        box((x1 - x0, 0.014, 0.08), (middle, -0.007, 0.04), trim)
        side, near, far = window
        for name, x, out in (("left", x0, -1), ("right", x1, 1)):
            box((0.014, depth, 0.08), (x - out * 0.007, -depth / 2, 0.04), trim)
            c = x + out * 0.125
            if name != side:
                box((0.25, depth, h), (c, -depth / 2, h / 2), side_wall, bevel=0)
                continue
            top = h - 0.3
            box((0.25, near, h), (c, -near / 2, h / 2), side_wall, bevel=0)
            box((0.25, depth - far, h), (c, -(depth + far) / 2, h / 2), side_wall, bevel=0)
            box((0.25, far - near, sill), (c, -(near + far) / 2, sill / 2), side_wall, bevel=0)
            box((0.25, far - near, h - top), (c, -(near + far) / 2, (h + top) / 2), side_wall, bevel=0)
            self.window(x, out, near, far, sill, top)

    def window(self, x, out, near, far, sill, top):
        frame, middle = self.library.plain("#2a2c2e", 0.4, 0.5), -(near + far) / 2
        for k in range(4):
            y = -near - 0.03 - (far - near - 0.06) * k / 3
            box((0.07, 0.055, top - sill), (x + out * 0.125, y, (sill + top) / 2), frame)
        for z in (sill + 0.03, top - 0.03):
            box((0.07, far - near, 0.055), (x + out * 0.125, middle, z), frame)
        for y0, y1 in ((-near - 0.55, -near + 0.2), (-far - 0.3, -far + 0.5)):
            self.curtain(x - out * 0.13, y0, y1)
        rod = [(x - out * 0.13, -far - 0.4, HEIGHT - 0.08), (x - out * 0.13, -near + 0.3, HEIGHT - 0.08)]
        tube(rod, 0.012, self.props.black, curved=False)
        # what the camera sees outside: a bright sky; it lights nothing itself
        outside = box((0.01, 16, 9), (x + out * 3, middle, 2), self.library.glow("#e3edf4", 1.15), bevel=0)
        for ray in ("diffuse", "glossy", "shadow", "transmission", "volume_scatter"):
            setattr(outside, f"visible_{ray}", False)
        portal = (x + out * 0.35, middle, (sill + top) / 2)
        area_light(portal, (x - out * 3, middle, 1.2), far - near, 150, (0.93, 0.96, 1), top - sill)

    def curtain(self, x, y0, y1):
        vertices, faces, folds = [], [], 220
        for i in range(folds + 1):
            y, a = y0 + (y1 - y0) * i / folds, i / folds * 18 * math.pi
            for z, deep in ((0.015, 0.05), (1.3, 0.043), (HEIGHT - 0.1, 0.03)):
                wave = deep * math.sin(a + 0.25 * math.sin(a * 0.37) + z * 0.15)
                vertices.append((x + wave, y + 0.012 * math.sin(a * 2), z))
        for i in range(folds):
            for k in (0, 1):
                faces.append((3 * i + k, 3 * i + 3 + k, 3 * i + 4 + k, 3 * i + 1 + k))
        smooth(mesh("curtain", vertices, faces, self._sheer()))

    def _sheer(self):
        made = self.library.made
        if "sheer" in made:
            return made["sheer"]
        material = bpy.data.materials.new("sheer")
        material.use_nodes = True
        nodes, links = material.node_tree.nodes, material.node_tree.links
        nodes.clear()
        cloth, through = nodes.new("ShaderNodeBsdfDiffuse"), nodes.new("ShaderNodeBsdfTranslucent")
        for shader in (cloth, through):
            shader.inputs[0].default_value = (0.86, 0.84, 0.8, 1)
        weave, holes = nodes.new("ShaderNodeMixShader"), nodes.new("ShaderNodeMixShader")
        weave.inputs[0].default_value, holes.inputs[0].default_value = 0.55, 0.22
        links.new(cloth.outputs[0], weave.inputs[1])
        links.new(through.outputs[0], weave.inputs[2])
        links.new(weave.outputs[0], holes.inputs[1])
        links.new(nodes.new("ShaderNodeBsdfTransparent").outputs[0], holes.inputs[2])
        links.new(holes.outputs[0], nodes.new("ShaderNodeOutputMaterial").inputs[0])
        made["sheer"] = material
        return material

    def planks(self, x0, x1, depth, dark=0.56, light=0.74):
        """An oak floor: the floor photo cut into planks, each from another place of it."""
        rnd = random.Random(4)
        width, length, gap = 0.192, 1.38, 0.0011
        vertices, faces, uvs, tones = [], [], [], []
        x = x0
        while x < x1:
            y = -depth - rnd.random() * length
            while y < 0:
                k = len(vertices)
                a, b, c, d = x + gap, x + width - gap, y + gap, y + length - gap
                vertices += [(a, c, 0), (b, c, 0), (b, d, 0), (a, d, 0)]
                faces.append((k, k + 1, k + 2, k + 3))
                u, v, tone = rnd.random(), rnd.random(), rnd.random()
                wide, long = width / 0.4, length / 0.565
                uvs += [(u, v), (u + wide, v), (u + wide, v + long), (u, v + long)]
                tones += [tone] * 4
                y += length
            x += width
        floor = mesh("floor", vertices, faces, self._oak(dark, light))
        layer = floor.data.uv_layers.new(name="UVMap")
        shade = floor.data.color_attributes.new("tone", "FLOAT_COLOR", "CORNER")
        for loop in floor.data.loops:
            layer.data[loop.index].uv = uvs[loop.vertex_index]
            shade.data[loop.index].color = (*(tones[loop.vertex_index],) * 3, 1)
        joints = self.library.plain("#2b241d", 0.9)
        box((x1 - x0, depth, 0.01), ((x0 + x1) / 2, -depth / 2, -0.0075), joints, bevel=0)

    def _oak(self, dark, light):
        material = self.library.plain("#ffffff", 0.42, 0.0, IOR=1.46)
        nodes, links = material.node_tree.nodes, material.node_tree.links
        photo = nodes.new("ShaderNodeTexImage")
        photo.image = bpy.data.images.load(str(self.assets["floor"]))
        links.new(nodes.new("ShaderNodeUVMap").outputs[0], photo.inputs[0])
        tone, spread = nodes.new("ShaderNodeVertexColor"), nodes.new("ShaderNodeMapRange")
        tone.layer_name = "tone"
        spread.inputs["To Min"].default_value, spread.inputs["To Max"].default_value = dark, light
        grey = nodes.new("ShaderNodeHueSaturation")
        grey.inputs["Saturation"].default_value = 0.36
        links.new(tone.outputs[0], spread.inputs[0])
        links.new(spread.outputs[0], grey.inputs["Value"])
        links.new(photo.outputs[0], grey.inputs["Color"])
        links.new(grey.outputs[0], nodes["Principled BSDF"].inputs["Base Color"])
        return material

    def tiles(self, x0, x1, depth):
        rnd = random.Random(6)
        colors = [self.library.rough(c, 0.22, 180, 0.015, 0.001) for c in ("#bdb8af", "#b8b3aa", "#c1bdb4")]
        y, row = -depth, 0
        while y < 0:
            x = x0 - (0.6 if row % 2 else 0)
            while x < x1:
                box((1.197, 0.597, 0.01), (x + 0.6, y + 0.3, -0.005), rnd.choice(colors), bevel=0.0006, segments=1)
                x += 1.2
            y, row = y + 0.6, row + 1
        grout = self.library.plain("#8e8a83", 0.9)
        box((x1 - x0, depth, 0.01), ((x0 + x1) / 2, -depth / 2, -0.0085), grout, bevel=0)

    def panel(self, decor, size, at, grain="z"):
        """A board that is no catalogue part, in a real decor at true size, grain along `grain`."""
        obj = box(size, at, self.library.board(decor), bevel=0.001, segments=2)
        layer = obj.data.uv_layers.new(name="UVMap")
        shift = (self.props.random.random() * 1000, self.props.random.random() * 1000)
        along = "xyz".index(grain)
        for face in obj.data.polygons:
            normal = max(range(3), key=lambda i: abs(face.normal[i]))
            axes = [i for i in range(3) if i != normal]
            across, up = axes if along not in axes else (axes[1 - axes.index(along)], along)
            for corner in face.loop_indices:
                p = obj.data.vertices[obj.data.loops[corner].vertex_index].co
                layer.data[corner].uv = (p[across] * 1000 + shift[0], p[up] * 1000 + shift[1])

    def daylight(self, side, x, depth):
        """Sky, sun through the window and a photographer's soft light from behind the camera."""
        sky(picture=self.assets["sky"], turn=100)
        into = -1 if side == "right" else 1
        sun((into, 0.42, -0.64), 6.3)
        middle = x + into * 3.2
        area_light((middle, -depth - 5.2, 2.5), (middle, -0.5, 1), 3.4, 55, (1, 0.97, 0.93), 1.4)


SCENES = {
    "dafna": Studio.dafna,
    "shaffof": Studio.cut_out,
    "oq-fon": Studio.white,
    "ofis": Studio.office,
    "kabinet": Studio.manager,
    "resepshn": Studio.reception,
}

__all__ = ["Item", "Studio", "SCENES"]
