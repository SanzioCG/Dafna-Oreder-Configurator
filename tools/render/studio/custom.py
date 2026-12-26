"""
Furniture that is no collection of the site: the usual kinds of B2B offers, each with free sizes and
decors. Only their looks, for a picture: no cutting list, no price. Knows nothing of Blender, so the
staff page takes its list of models from here too. Sizes in mm; a part lies between its corners
`min` and `max` as in the site's model: x to the right, y up, z from the back to the front.
"""

BOARD, TOP, TUBE = 16, 25, 30
OPENED, OPENED_PAIR = 105, 85  # degrees; the second where two doors hang on one board
SIZE_NAMES = ("width", "depth", "height")


class Parts:
    def __init__(self):
        self.boards, self.metal, self.rounds = [], [], []

    def board(self, role, x, y, z, grain, front=False, **more):
        """`x`, `y`, `z`: from-to. `grain`: the axis the decor runs along. `front`: in the second decor."""
        low, high = zip(x, y, z)
        self.boards.append(
            {"role": role, "min": list(low), "max": list(high), "grain": "xyz".index(grain), "front": front, **more}
        )

    def tube(self, x, y, z):
        low, high = zip(x, y, z)
        self.metal.append({"min": list(low), "max": list(high)})

    def disc(self, look, at, radius, length, axis):
        self.rounds.append({"look": look, "at": list(at), "radius": radius, "length": length, "axis": axis})

    def loop(self, x, height, depth, z=0):
        """A closed frame of square tube standing on the floor, its feet included."""
        foot, t = 10, TUBE
        for front in (z, z + depth - t):
            self.tube((x, x + t), (foot, height), (front, front + t))
            self.disc("black", (x + t / 2, foot / 2, front + t / 2), 13, foot, "y")
        for low in (foot, height - t):
            self.tube((x, x + t), (low, low + t), (z + t, z + depth - t))


def loft_desk(w, d, h):
    p, t, under = Parts(), TUBE, h - TOP
    p.board("worktop", (0, w), (under, h), (0, d), "x")
    apron = min(300, under - 350)  # how far the panels hang down
    for x in (10, w - 10 - t):
        p.loop(x, under, d - 20, 10)
        p.tube((x, x + t), (under - apron - t, under - apron), (10 + t, d - 10 - t))
        middle = x + t / 2
        p.board("side", (middle - 8, middle + 8), (under - apron, under - t), (10 + t, d - 10 - t), "z")
    inside = (10 + t, w - 10 - t)
    for z in (10, d - 10 - t):
        p.tube(inside, (under - t, under), (z, z + t))
    p.tube(inside, (under - apron - t, under - apron), (10, 10 + t))
    p.board("modesty", inside, (under - apron, under - t), (17, 33), "x")
    for x in (110, w - 110):
        p.disc("black", (x, h + 1, 90), 32, 3, "y")
    p.disc("black", (w - 10 - t / 2 + 9, under - 100, 110), 32, 3, "x")
    return p


def coffee_table(w, d, h):
    p, t, under = Parts(), TUBE, h - TOP
    p.board("worktop", (0, w), (under, h), (0, d), "x")
    for x in (5, w - 5 - t):
        p.loop(x, under, d - 10, 5)
    for z in (5, d - 5 - t):
        p.tube((5 + t, w - 5 - t), (under - t, under), (z, z + t))
    return p


def pedestal(w, d, h):
    p, b, low = Parts(), BOARD, 62
    face = d - 6  # the slabs above and below stand a little out
    p.board("top", (0, w), (h - b, h), (0, d), "z")
    p.board("bottom", (0, w), (low, low + b), (0, d), "z")
    for x in (2, w - 2 - b):
        p.board("side", (x, x + b), (low + b, h - b), (4, face - b - 2), "y")
    p.board("back", (2 + b, w - 2 - b), (low + b, h - b), (4, 4 + b), "y")
    count = 3 if h < 640 else 4
    room, gap = h - 2 * b - low, 3
    each = (room - gap * (count + 1)) / count
    for i in range(count):
        y = low + b + gap + i * (each + gap)
        p.board("drawer_front", (2, w - 2), (y, y + each), (face - b, face), "y", True)
    p.disc("steel", (45, h - b - 40, face + 1), 9, 5, "z")
    for x in (50, w - 50):
        for z in (55, d - 55):
            p.disc("black", (x, 57, z), 16, 10, "y")
            for side in (-11, 11):
                p.disc("black", (x + side, 25, z), 25, 14, "x")
    return p


def doors(p, x0, x1, y0, y1, face, count):
    gap = 3
    each = (x1 - x0 - gap * (count - 1)) / count
    for i in range(count):
        x = x0 + i * (each + gap)
        # in pairs: the two of a pair open from the middle
        left = i % 2 == 0 and i + 1 < count
        beside = i > 0 if left else i + 1 < count  # the next pair hangs on the same board
        p.board(
            "door", (x, x + each), (y0, y1), (face - BOARD, face), "y", True,
            hingeSide="left" if left else "right", swing=OPENED_PAIR if beside else OPENED,
        )


def walls(p, w, y, inner):
    """What the doors in the middle hang on: a wall between every two pairs."""
    count = sum(board["role"] == "door" for board in p.boards)
    for i in range(2, count, 2):
        x = i * w / count
        p.board("partition", (x - BOARD / 2, x + BOARD / 2), y, (4, inner), "y")


def wardrobe(w, d, h):
    p, b, low = Parts(), BOARD, 50
    inner = d - b - 2
    p.board("top", (0, w), (h - b, h), (0, d), "x")
    p.board("bottom", (b, w - b), (low, low + b), (0, inner), "x")
    for x in (0, w - b):
        p.board("side", (x, x + b), (low, h - b), (0, inner), "y")
    p.board("back", (b, w - b), (low + b, h - b), (0, 4), "y")
    doors(p, 1, w - 1, low + 2, h - b - 3, d, max(2, round(w / 550)) if w > 1250 else 2)
    # its inside is our guess: a shelf for hats, a rail, a shelf for shoes
    walls(p, w, (low + b, h - b), inner)
    for y in (low + 280, h - 380):
        p.board("shelf", (b, w - b), (y, y + b), (4, inner - 20), "x")
    p.disc("steel", (w / 2, h - 440, d / 2), 12.5, w - 2 * b, "x")
    for x in (60, w - 60):
        for z in (60, d - 70):
            p.disc("black", (x, low / 2, z), 24, low, "y")
    return p


def office_cabinet(w, d, h):
    p, b, plinth, middle = Parts(), BOARD, 60, 650
    upper = d - 120  # the shelves above are less deep than the cabinet they stand on
    inner = d - b - 2
    p.board("side", (b, w - b), (0, plinth), (inner - 40, inner - 40 + b), "x")
    p.board("bottom", (b, w - b), (plinth, plinth + b), (0, inner), "x")
    for x in (0, w - b):
        p.board("side", (x, x + b), (0, middle - b), (0, inner), "y")
        p.board("side", (x, x + b), (middle, h - b), (0, upper), "y")
    p.board("shelf", (0, w), (middle - b, middle), (0, d), "x")
    p.board("top", (0, w), (h - b, h), (0, upper), "x")
    p.board("back", (b, w - b), (middle, h - b), (0, 4), "y")
    doors(p, 1, w - 1, plinth, middle - b - 3, d, max(2, 2 * round(w / 1000)))
    walls(p, w, (plinth + b, middle - b), inner)  # one shelf behind the doors is our guess
    p.board("shelf", (b, w - b), ((plinth + middle) / 2, (plinth + middle) / 2 + b), (4, inner - 20), "x")
    p.board("back", (b, w - b), (plinth + b, middle - b), (0, 4), "y")
    columns, rows = max(2, round(w / 330)), max(2, round((h - middle) / 430))
    wide = (w - 2 * b - (columns - 1) * b) / columns
    high = (h - middle - b - (rows - 1) * b) / rows
    for i in range(1, columns):
        x = b + i * wide + (i - 1) * b
        p.board("partition", (x, x + b), (middle, h - b), (4, upper - 2), "y")
    for i in range(1, rows):
        y = middle + i * high + (i - 1) * b
        for j in range(columns):
            x = b + j * (wide + b)
            p.board("shelf", (x, x + wide), (y, y + b), (4, upper - 4), "x")
    return p


REZE_SIDE, REZE_DEEP = 200, 1600  # how far its low cabinet stands out beside and behind the top


def reze(w, d, h):
    """The manager's desk as its visitor sees it: `z` grows towards the visitor."""
    p, b, thick, low = Parts(), BOARD, 36, 600
    right, deep, face = w + REZE_SIDE, REZE_DEEP, REZE_DEEP - 30
    p.board("worktop", (REZE_SIDE, right), (h - thick, h), (deep - d, deep), "x")
    p.board("bottom", (40, 420), (0, 60), (40, face - 40), "x", True)
    p.board("side", (0, b), (60, low), (0, face - b), "z", True)
    p.board("side", (450 - b, 450), (60, low), (0, face - b), "z", True)
    for z in (0, face - b):
        p.board("side", (0 if z else b, 450 if z else 450 - b), (60, low), (z, z + b), "x", True)
    p.board("top", (b, 450 - b), (low - 45, low - 29), (b, face - b), "z")
    p.board("side", (REZE_SIDE + 45, 420), (low - 29, h - thick), (deep - d + 60, deep - 90), "x")
    p.board("leg", (right - 45 - thick, right - 45), (0, h - thick), (deep - d + 30, face), "y", True)
    p.board("modesty", (452, right - 45 - thick), (130, low), (face - b, face), "x", True)
    return p


def size(key, low, high, default, step=10):
    return {"key": key, "min": low, "max": high, "step": step, "default": default}


def sizes(width, depth, height):
    return [size(key, *of) for key, of in zip(SIZE_NAMES, (width, depth, height))]


SONOMA = "ldsp_oak_sonoma_16"
# id: (name, kind, its sizes, how it is built, its own decors, what its second colour is of)
MODELS = {
    "b2b-loft-desk": (
        "Ish stoli, metall karkas", "desk",
        sizes((900, 2000, 1400), (500, 900, 700), (700, 800, 760)), loft_desk, (SONOMA, SONOMA), None,
    ),
    "b2b-pedestal": (
        "Tumba, g'ildirakli", "pedestal",
        sizes((350, 600, 430), (400, 650, 550), (450, 750, 500)), pedestal, (SONOMA, SONOMA), "Tortma rangi",
    ),
    "b2b-wardrobe": (
        "Garderob shkafi", "wardrobe",
        sizes((700, 2400, 900), (400, 650, 550), (1600, 2400, 1860)), wardrobe, (SONOMA, SONOMA), "Eshik rangi",
    ),
    "b2b-office-cabinet": (
        "Ofis shkafi, ustki qismi ochiq", "wardrobe",
        sizes((700, 2000, 900), (400, 600, 520), (1500, 2400, 2000)), office_cabinet, (SONOMA, SONOMA), "Eshik rangi",
    ),
    "b2b-reze": (
        "Rahbar stoli REZE", "other",
        sizes((1600, 2400, 1900), (700, 1000, 900), (720, 800, 750)), reze, ("egger_h3710_st12_16", "ldsp_kashemir_5981_16"), "Korpus rangi",
    ),
    "b2b-coffee-table": (
        "Jurnal stoli, metall karkas", "other",
        sizes((600, 1400, 1000), (400, 800, 500), (350, 600, 550)), coffee_table, (SONOMA, SONOMA), None,
    ),
}


def catalogue():
    """As the site's models in geometry.tsx's catalogue."""
    return [
        {
            "id": id, "name": name, "kind": kind, "collection": "B2B mebel", "decor": decors[0], "sizes": have,
            "front": front, "twoColours": decors[0] != decors[1], "doors": build in (wardrobe, office_cabinet),
        }
        for id, (name, kind, have, build, decors, front) in MODELS.items()
    ]


def custom_piece(item):
    """A piece of the job as geometry.json has them; `front` is its second decor."""
    name, kind, have, build, decors, _ = MODELS[item["model"]]
    asked = item.get("params", {})
    unknown = set(asked) - set(SIZE_NAMES)
    if unknown:
        raise ValueError(f"{name}: tanish bo'lmagan o'lcham: {', '.join(sorted(unknown))}")
    w, d, h = (asked.get(s["key"], s["default"]) for s in have)
    for value, s in zip((w, d, h), have):
        if not s["min"] <= value <= s["max"]:
            raise ValueError(f"{name}: {s['key']} {s['min']}–{s['max']} mm oralig'ida bo'lsin")
    parts = build(w, d, h)
    doors = [b for b in parts.boards if b["role"] == "door"]
    if item.get("doors") == "hidden":
        parts.boards = [b for b in parts.boards if b["role"] != "door"]
    for door in doors:
        door["open"] = item.get("doors") == "open"
    whole = (w + REZE_SIDE, h, REZE_DEEP) if build is reze else (w, h, d)
    return {
        "model": item["model"], "kind": kind, "size": list(whole), "decors": decors,
        "boxes": parts.boards, "metal": parts.metal, "rounds": parts.rounds,
        # its long side is on the left: it is turned the other way, so that it is seen
        "mirrored": build is reze,
    }
