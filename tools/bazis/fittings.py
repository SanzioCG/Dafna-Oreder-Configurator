"""The real look and places of the handles, drawer slides and feet in Dafna's Bazis files (ADR-049).

    python -I tools/bazis/fittings.py modest cyber [--source CYBER=<folder with its .b3d>]

Reads the files the family configs name (tools/bazis/families/<name>.json) and writes
packages/engine/catalog/fittings.v1.json:
- `shapes`: the purchased items' own 3D models, exactly as Bazis stores them (triangles, by material);
- `slide`: the two rails of a ball slide as Bazis extrudes them (their cross-sections);
- `places`: per model and drawn size, where each foot stands, and a drawer slide's height on its side.
Handles are placed by rule (packages/engine/src/fittings.ts); the drawn places are listed under
`drawnHandles` so that a test compares the rule with the files.

Only the main model of a file is read (import_family.select_model). A file whose item has another
shape than the first one stops the run: it is reviewed, never guessed.
"""
import json
import os
import re
import struct
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from b3d import Bad, Ids, iter_nodes, kids, model_stream, parse_field, qrot, r1, read_tops  # noqa: E402
from import_family import ROOT, boards, select_model  # noqa: E402

OUT = os.path.join(ROOT, 'packages', 'engine', 'catalog', 'fittings.v1.json')
ITEMS = (('ручка рим', 'handle_rim_160'), ('бинго 2 см', 'foot_bingo_20'), ('подпятник', 'glide_white_5'))


# ---------- an item's own 3D model ----------

def definitions(b, end):
    """Item definition number -> its 3D model (blob). They are stored ahead of the model."""
    out, p = {}, 0
    while p < end:
        try:
            n, e = parse_field(b, p)
        except (Bad, struct.error, IndexError):
            p += 1
            continue
        ks = kids(n)
        if len(ks) >= 8 and ks[0][1] == 'str' and any(c[1] == 'int' for c in ks[1:4]):
            number = next(c[2] for c in ks if c[1] == 'int')
            out[number] = next((c[2] for c in ks if c[1] == 'blob'), None)
            p = e
        else:
            p += 1
    return out


def meshes(blob):
    """[(material, triangles)]: a triangle = 3 points (mm). Record: 3 points, 3 normals, 3 uvw, a number."""
    out, p = [], 4
    for _ in range(struct.unpack_from('<I', blob, 0)[0]):
        n = struct.unpack_from('<I', blob, p)[0]
        material = blob[p + 4:p + 4 + 2 * n].decode('utf-16le')
        p += 4 + 2 * n + 128  # the name, a 4 x 4 matrix of the texture
        count = struct.unpack_from('<I', blob, p + 1)[0]
        p += 5
        tris = []
        for _ in range(count):
            v = struct.unpack_from('<9f', blob, p)
            tris.append((v[0:3], v[3:6], v[6:9]))
            p += 112
        out.append((material, tris))
    if p != len(blob):
        raise Bad('3D model: %d of %d bytes read' % (p, len(blob)))
    return out


def shape(parts, turn):
    """Welded triangles, centred on the long and the short axis; `turn` maps Bazis x y z to ours."""
    pts = [turn(q) for _, tris in parts for t in tris for q in t]
    mid = [(min(p[i] for p in pts) + max(p[i] for p in pts)) / 2 for i in range(3)]
    out = []
    for material, tris in parts:
        index, vertices, triangles = {}, [], []
        for t in tris:
            ids = []
            for q in t:
                x, y, z = turn(q)
                key = (r2(x - mid[0]), *((r2(y - mid[1]), r2(z)) if turn is face_on else (r2(y), r2(z - mid[2]))))
                if key not in index:
                    index[key] = len(index)
                    vertices.extend(key)
                ids.append(index[key])
            if len(set(ids)) == 3:
                triangles.extend(ids)
        out.append({'material': material, 'vertices': vertices, 'triangles': triangles})
    return out


def r2(v):
    v = round(v, 2)
    return 0 if v == 0 else (int(v) if v == int(v) else v)


def face_on(q):
    """A handle: X its length, Y its width, Z out of the front."""
    return q


def hanging(q):
    """A foot: X its length, Y down from the board it is fixed to (0), Z its width."""
    x, y, z = q
    return (x, -z, y)


# ---------- the slides ----------

def contour_points(blob):
    """A profile's outline as points in order (straight segments only)."""
    segs = []
    for i in range(struct.unpack_from('<I', blob, 0)[0]):
        if blob[4 + 33 * i] != 0x10:
            raise Bad('a slide profile is not straight')
        segs.append(struct.unpack_from('<4d', blob, 5 + 33 * i))
    near = lambda a, c: abs(a[0] - c[0]) < 0.01 and abs(a[1] - c[1]) < 0.01  # noqa: E731
    pts, left = [segs[0][0:2], segs[0][2:4]], segs[1:]
    while left:
        for s in left:
            a, c = s[0:2], s[2:4]
            if near(a, pts[-1]) or near(c, pts[-1]):
                pts.append(c if near(a, pts[-1]) else a)
                left.remove(s)
                break
        else:
            raise Bad('a slide profile is not closed')
    return pts[:-1]


def raw_profiles(ids, n, found):
    """name -> the outline of the slide's extruded rails under a raw node (the first of each)."""
    if n[1] != 'obj':
        return
    ks = kids(n)
    names = [k[2] for k in ks if k[1] == 'str']
    if any(k[0] == ids.tt and k[2] == 2004 for k in ks) and names and names[0] in ('Профиль1', 'Профиль2'):
        found.setdefault(names[0], contour_points(next(k[2] for k in ks if k[1] == 'blob')))
    for k in ks:
        raw_profiles(ids, k, found)


def slide_section(found):
    """Both rails: X = out of the drawer's side (0) to the carcass, Y about the slide's middle."""
    out = {}
    # rail 1 has its web on the carcass, rail 2 on the drawer's side; each hangs over the other
    for key, name, web_at in (('carcass', 'Профиль1', 13), ('drawer', 'Профиль2', 0)):
        pts = found[name]
        ys = [y for _, y in pts]
        mid = (min(ys) + max(ys)) / 2
        web = max((x for x, _ in pts), key=lambda x: max(y for a, y in pts if abs(a - x) < 0.01)
                  - min(y for a, y in pts if abs(a - x) < 0.01))
        lip = max((x for x, _ in pts), key=lambda x: abs(x - web))
        way = -1 if key == 'carcass' else 1
        out[key] = [[r2(web_at + way * abs(x - web) * (1 if (x - web) * (lip - web) >= 0 else -1)), r2(y - mid)]
                    for x, y in pts]
    return out


# ---------- the files ----------

def main(argv):
    sources, names, i = {}, [], 0
    while i < len(argv):
        if argv[i] == '--source':
            family, _, folder = argv[i + 1].partition('=')
            sources[family] = folder
            i += 2
        else:
            names.append(argv[i])
            i += 1
    shapes, profiles, places = {}, {}, {}
    for config in names:
        cfg = json.load(open(os.path.join(ROOT, 'tools', 'bazis', 'families', config + '.json'), encoding='utf-8'))
        folder = sources.get(cfg['family'], os.path.join(ROOT, cfg['source']))
        for model in cfg['models']:
            sizes = []
            for file in model['sizes']:
                sizes.append(read_size(os.path.join(folder, file), model, shapes, profiles))
            places[model['templateId']] = sizes
            print('%-22s %s' % (model['templateId'], ', '.join(
                '%s: %d feet, %d handles' % (s['size'], len(s['feet']), len(s['drawnHandles'])) for s in sizes)))
    data = {
        'note': "ADR-049: read from Dafna's Bazis files by tools/bazis/fittings.py; not edited by hand. mm.",
        'shapes': shapes,
        'slide': slide_section(profiles),
        'places': places,
    }
    with open(OUT, 'w', encoding='utf-8', newline='\n') as f:
        text = json.dumps(data, ensure_ascii=False, indent=2)
        # number lists on one line
        text = re.sub(r'\[\s+([-\d.,\s]+?)\s+\]', lambda m: '[' + re.sub(r'\s+', ' ', m.group(1)) + ']', text)
        f.write(text + '\n')
    print('->', os.path.relpath(OUT, ROOT))


def read_size(path, model, shapes, profiles):
    data = open(path, 'rb').read()
    b = model_stream(data)
    ids = Ids(b)
    tops = read_tops(data)
    main_block, members = select_model(tops)
    if model.get('mainOnly'):
        members = [main_block]
    known = definitions(b, tops[0][0])
    seen, feet, handles = set(), [], []
    for h in (x for m in members for x in iter_nodes(m) if x['kind'] == 'hardware'):
        ref = next((r for match, r in ITEMS if h['name'].lower().startswith(match)), None)
        at = tuple(r1(v) for v in h['position'])
        if not ref or (ref, at) in seen:
            continue
        seen.add((ref, at))
        blob = next((known[n] for n in h['definitions'] if known.get(n)), None)
        if blob is None:
            raise Bad('%s: no 3D model in %s' % (h['name'], os.path.basename(path)))
        parts = meshes(blob)
        got = shape(parts, face_on if ref.startswith('handle') else hanging)
        if shapes.setdefault(ref, got) != got:
            raise Bad('%s: another shape in %s' % (h['name'], os.path.basename(path)))
        pts = [q for _, tris in parts for t in tris for q in t]
        mid = tuple((min(p[i] for p in pts) + max(p[i] for p in pts)) / 2 for i in range(2)) + (0.0,)
        centre = [r1(a + c) for a, c in zip(h['position'], qrot(h['rotation'], mid))]
        long_side = qrot(h['rotation'], (1.0, 0.0, 0.0))
        axis = max(range(3), key=lambda i: abs(long_side[i]))
        if ref.startswith('handle'):
            handles.append({'at': centre, 'along': 'xyz'[axis]})
        else:
            feet.append({'ref': ref, 'x': centre[0], 'z': centre[2], 'along': 'xyz'[axis]})
    raw = [parse_field(b, o)[0] for o, n in tops if any(n is m for m in members)]
    for n in raw:
        raw_profiles(ids, n, profiles)
    out = {'size': '%sx%sx%s' % tuple(('%g' % r1(max(p['max'][i] for m in members for p in boards(m)))) for i in range(3)),
           'feet': sorted(feet, key=lambda f: (f['x'], f['z']))}
    slide = slide_place(members)
    if slide:
        out['slide'] = slide
    out['drawnHandles'] = sorted(handles, key=lambda q: q['at'])
    return out


def slide_place(members):
    """A slide's length and its middle above the bottom of the drawer's side."""
    nodes = [x for m in members for x in iter_nodes(m)]
    rail = [x for x in nodes if x['name'].startswith('Шариковые направляющие') and x['kind'] == 'block']
    sides = [x for x in nodes if x['name'].startswith('Бок.ящ') and 'min' in x]
    if not rail:
        return None
    ups = set()
    for r in rail:  # its block's origin is the slide's middle
        y = r['position'][1]
        side = next(s for s in sides if s['min'][1] <= y <= s['max'][1])
        ups.add(r1(y - side['min'][1]))
    if max(ups) - min(ups) > 0.2:
        raise Bad('slides at different heights: %s' % sorted(ups))
    return {'lengthMm': int(re.search(r'(\d+)\s*мм', rail[0]['name']).group(1)), 'aboveSideBottomMm': min(ups),
            'sideMm': r1(sides[0]['max'][2] - sides[0]['min'][2])}


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    try:
        main(sys.argv[1:])
    except Bad as e:
        print('STOPPED:', e)
        sys.exit(1)
