"""The part list of any Bazis file (.b3d), custom furniture included: no family config needed.

    python -I tools/bazis/parts.py "<file>.b3d" [out.json]

Prints the parts (Bazis position number, size, material, edge band per edge, quantity, cut-outs, grooves,
holes), the hardware and the extra materials the constructor added by hand, and compares the board
area with Bazis's own calculation stored in the file. With a second argument, writes it all as JSON.

Only the live model is read. A .b3d also keeps the undo history (deleted and older versions of parts,
stored after the model); `read_tops` returns those too, so they are not used here.
Sizes are the board's outline in Bazis. What cannot be read is listed under `problems`, never guessed.
"""
import json
import math
import os
import re
import struct
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from b3d import (  # noqa: E402
    BLOCK, FRAME, HARDWARE, PANELS, Bad, Ids, _child_nodes, _records, kids, model_stream, name,
    parse_field, qmul, qrot, r1, read_tops, transform, typ)

ORIGIN = ((0.0, 0.0, 0.0), (0.0, 0.0, 0.0, 1.0))


def split(label):
    """'name\\rarticle' -> (name, article)."""
    head, _, tail = label.partition('\r')
    return head.strip(), tail.strip()


# ---------- outline ----------

def elements(blob):
    """The contour's elements: ('line', x1, y1, x2, y2) or ('arc', x1, y1, x2, y2, cx, cy, ccw)."""
    out, p = [], 4
    for _ in range(struct.unpack_from('<I', blob, 0)[0]):
        if blob[p] == 0x10:
            out.append(('line',) + struct.unpack_from('<4d', blob, p + 1))
            p += 33
        elif blob[p] == 0x12:
            out.append(('arc',) + struct.unpack_from('<6d', blob, p + 1) + (blob[p + 49],))
            p += 50
        else:
            raise Bad('contour element %#x' % blob[p])
    return out


def points(e):
    """An element as points, an arc in steps of at most 7.5 degrees (the shorter way round)."""
    if e[0] == 'line':
        return [e[1:3], e[3:5]]
    x1, y1, x2, y2, cx, cy, _ = e[1:]
    r, a = math.hypot(x1 - cx, y1 - cy), math.atan2(y1 - cy, x1 - cx)
    turn = (math.atan2(y2 - cy, x2 - cx) - a + math.pi) % (2 * math.pi) - math.pi
    n = max(1, math.ceil(abs(turn) / math.radians(7.5)))
    return [(cx + r * math.cos(a + turn * i / n), cy + r * math.sin(a + turn * i / n)) for i in range(n + 1)]


def loops(els):
    """Closed loops of element numbers with their points, the outer one first."""
    left, out = list(range(len(els))), []
    while left:
        i = left.pop(0)
        run, pts = [i], points(els[i])
        while math.dist(pts[0], pts[-1]) > 0.05:
            for j in left:
                q = points(els[j])
                if math.dist(q[0], pts[-1]) < 0.05 or math.dist(q[-1], pts[-1]) < 0.05:
                    pts = pts + (q if math.dist(q[0], pts[-1]) < 0.05 else q[::-1])[1:]
                    run.append(j)
                    left.remove(j)
                    break
            else:
                raise Bad('the outline is not closed')
        out.append((run, pts[:-1]))
    return sorted(out, key=lambda x: -area(x[1]))


def area(pts):
    return abs(sum(a[0] * b[1] - b[0] * a[1] for a, b in zip(pts, pts[1:] + pts[:1]))) / 2


# ---------- hardware definitions (holes) ----------

def is_hole(n):
    """A drilled hole of a definition: start, direction, radius, depth, kind."""
    k = [c[1] for c in kids(n)]
    return k[:9] == ['dbl'] * 8 + ['byte']


def definitions(b, end):
    """Hardware definition number -> its holes. They are stored ahead of the model."""
    out, p = {}, 0
    while p < end:
        try:
            n, e = parse_field(b, p, True)
        except (Bad, struct.error, IndexError):
            p += 1
            continue
        ks = kids(n)
        if len(ks) >= 8 and ks[0][1] == 'str' and any(c[1] == 'int' for c in ks[1:4]):
            number = next(c[2] for c in ks if c[1] == 'int')
            out[number] = [[x[2] for x in h[2]] for c in ks for h in kids(c) if is_hole(h)]
            p = e
        else:
            p += 1
    return out


# ---------- the model ----------

def read_board(ids, n, wp, wq):
    ks = kids(n)
    at = next(i for i, k in enumerate(ks) if k[1] == 'str' and '\r' in k[2])
    material, article = split(ks[at][2])
    els = elements(next(k[2] for k in ks if k[1] == 'blob'))
    rings = loops(els)
    xs, ys = zip(*rings[0][1])
    x0, y0 = min(xs), min(ys)
    at_name = next(i for i, k in enumerate(ks) if k[0] == ids.tt)
    number = ks[at_name + 2][2] if ks[at_name + 2][1] == 'str' and ks[at_name + 2][2].isdigit() else ''
    bands, grooves = [], []
    for rec in _records(n):
        strs = [x[2] for x in rec[2] if x[1] == 'str']
        dbls = [x[2] for x in rec[2] if x[1] == 'dbl']
        seg = [x[2] for x in rec[2] if x[1] == 'byte']
        if not strs:
            continue
        label, code = split(strs[0])
        if re.search(r'кромк|ПВХ|ABS', ' '.join(strs), re.I) and dbls and seg and seg[0] < len(els):
            line = points(els[seg[0]])
            bands.append({'band': label, 'article': code, 'thicknessMm': r1(dbls[0]),
                          'lengthMm': r1(sum(math.dist(p, q) for p, q in zip(line, line[1:]))),
                          'line': [[r1(x - x0), r1(y - y0)] for x, y in line]})
        else:
            grooves.append(label)
    return {
        'number': number, 'name': name(ids, n), 'material': material, 'article': article,
        'lengthMm': r1(max(xs) - x0), 'widthMm': r1(max(ys) - y0), 'thicknessMm': r1(ks[at + 1][2]),
        'areaM2': (area(rings[0][1]) - sum(area(q) for _, q in rings[1:])) / 1e6,
        'boxM2': (max(xs) - x0) * (max(ys) - y0) / 1e6,
        'outline': [[r1(x - x0), r1(y - y0)] for x, y in rings[0][1]],
        'cutouts': [[[r1(x - x0), r1(y - y0)] for x, y in q] for _, q in rings[1:]],
        'bands': bands, 'grooves': grooves, 'holes': [],
        'position': [a + c for a, c in zip(wp, qrot(wq, (x0, y0, 0.0)))], 'rotation': list(wq),
    }


def collect(ids, n, parent, out):
    p, q = transform(n)
    wp = tuple(a + c for a, c in zip(parent[0], qrot(parent[1], p)))
    wq = qmul(parent[1], q)
    t = typ(ids, n)
    if t in PANELS:
        # a slide's composite has no thickness: not a board
        if any(k[1] == 'dbl' and k[2] > 0 for i, k in enumerate(kids(n))
               if i and kids(n)[i - 1][1] == 'str' and '\r' in kids(n)[i - 1][2]):
            try:
                out['boards'].append(read_board(ids, n, wp, wq))
            except (Bad, StopIteration, struct.error) as e:
                out['problems'].append('board %r: %s' % (name(ids, n), e or 'not readable'))
    elif t == HARDWARE:
        out['hardware'].append((name(ids, n), [k[2] for k in kids(n) if k[1] == 'int' and k[0] != ids.tt], wp, wq))
    elif t in (1004, 2004):
        out['problems'].append('solid or profile %r: its shape is not read' % name(ids, n))
    listed, owned = _child_nodes(ids, n)
    for c in listed:
        collect(ids, c, (wp, wq), out)
    for c in owned:  # placed in the owner's parent frame, as in b3d.walk
        collect(ids, c, parent, out)


def drill(boards, hole, wp, wq):
    """Put one hole of a hardware item into the boards it enters; False if it enters none."""
    start = tuple(a + c for a, c in zip(wp, qrot(wq, hole[0:3])))
    along, radius, depth = qrot(wq, hole[3:6]), hole[6], hole[7]
    found = False
    for d in boards:
        x, y, z, w = d['rotation']
        inv = (-x, -y, -z, w)
        a, u = qrot(inv, tuple(p - q for p, q in zip(start, d['position']))), qrot(inv, along)
        t0, t1 = 0.0, depth
        for i, size in enumerate((d['lengthMm'], d['widthMm'], d['thicknessMm'])):
            if abs(u[i]) < 1e-6:
                if not -0.01 <= a[i] <= size + 0.01:
                    t1 = -1.0
            else:
                lo, hi = sorted((-a[i] / u[i], (size - a[i]) / u[i]))
                t0, t1 = max(t0, lo), min(t1, hi)
        if t1 - t0 > 0.5:
            found = True
            d['holes'].append({'at': [r1(a[i] + u[i] * t0) for i in range(3)], 'diameterMm': r1(2 * radius),
                               'depthMm': r1(t1 - t0), 'into': 'face' if abs(u[2]) > 0.9 else 'edge'})
    return found


def read_parts(data):
    b = model_stream(data)
    ids = Ids(b)
    first = next(o for o, n in read_tops(data) if n['type'] in (FRAME, BLOCK))
    # the live model is the list that holds the first object; its own header is 9 bytes
    model, end = parse_field(b, first - 9, True)
    out = {'boards': [], 'hardware': [], 'problems': []}
    for n in kids(model):
        collect(ids, n, ORIGIN, out)
    holes = definitions(b, first - 9)
    items, lost = {}, 0
    for label, numbers, wp, wq in out['hardware']:
        items[label] = items.get(label, 0) + 1
        found = next((holes[i] for i in numbers if i in holes), None)
        if found is None:
            out['problems'].append('hardware %r: no definition' % label.replace('\r', ' #'))
        for h in found or []:
            lost += not drill(out['boards'], h, wp, wq)
    if lost:
        out['problems'].append('%d holes enter no board' % lost)
    out['hardware'] = [dict(zip(('name', 'article'), split(k)), quantity=n) for k, n in sorted(items.items())]
    out['extras'] = extras(b, end)
    out['bazisAreaM2'] = estimate(b)
    return out


def extras(b, p):
    """What the constructor added to the product by hand: name, article, quantity, unit."""
    found = []

    def look(n):
        ks = kids(n)
        if [k[1] for k in ks] == ['str', 'str', 'dbl', 'str']:
            found.append({'name': ks[0][2], 'article': ks[1][2], 'quantity': r1(ks[2][2]), 'unit': ks[3][2]})
        for k in ks:
            look(k)
    try:
        look(parse_field(b, p, True)[0])
    except (Bad, struct.error, IndexError):
        pass
    return found


def estimate(b):
    """Board areas (m2 by article) of Bazis's own calculation; it is as old as its last run."""
    xml = b[b.find(b'<Materials>'):b.find(b'</Materials>')].decode('utf-8', 'replace')
    out = {}
    for m in re.findall(r'<Material>.*?</Material>', xml, re.S):
        v = {t: (re.search('<%s>(.*?)</%s>' % (t, t), m) or ('', ''))[1] for t in ('Article', 'CountByCalcul', 'Measure')}
        if v['Measure'] == 'кв.м':
            out[v['Article']] = float(v['CountByCalcul'])
    return out


def group(boards):
    """Equal boards as one line: by the Bazis position number, else by everything that is cut."""
    lines = {}
    for d in boards:
        same = (d['number'] or d['name'], d['article'], d['thicknessMm'], tuple(sorted((d['lengthMm'], d['widthMm']))),
                tuple(sorted((e['band'], e['lengthMm']) for e in d['bands'])), round(d['areaM2'], 4), len(d['holes']))
        lines.setdefault(same, []).append(d)
    return sorted(lines.values(), key=lambda g: (int(g[0]['number'] or 0), g[0]['name']))


def main(path, target=None):
    with open(path, 'rb') as f:
        out = read_parts(f.read())
    for g in group(out['boards']):
        d = g[0]
        print('%-3s %-24s %g x %g x %g  x%d  %s #%s' % (d['number'], d['name'], d['lengthMm'], d['widthMm'],
              d['thicknessMm'], len(g), d['material'], d['article']))
        for e in d['bands']:
            print('      band %g mm: %s' % (e['lengthMm'], e['band']))
        for c in d['cutouts']:
            xs, ys = zip(*c)
            print('      cut-out %g x %g at %g, %g' % (max(xs) - min(xs), max(ys) - min(ys), min(xs), min(ys)))
        for o in d['grooves']:
            print('      groove', o)
        if d['holes']:
            print('      %d holes' % len(d['holes']))
    for h in out['hardware']:
        print('hardware %s #%s x%d' % (h['name'], h['article'], h['quantity']))
    for h in out['extras']:
        print('extra    %s #%s x%g %s' % (h['name'], h['article'], h['quantity'], h['unit']))
    ours = {}
    for d in out['boards']:
        ours[d['article']] = ours.get(d['article'], 0) + d['boxM2']
    for a in sorted(set(ours) | set(out['bazisAreaM2'])):
        print('area #%s: here %.3f m2, Bazis calculation %s' % (a, ours.get(a, 0), out['bazisAreaM2'].get(a, 'none')))
    for p in out['problems']:
        print('NOT READ:', p)
    if target:
        with open(target, 'w', encoding='utf-8') as f:
            json.dump(out, f, ensure_ascii=False, indent=1)


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    main(*sys.argv[1:3])
