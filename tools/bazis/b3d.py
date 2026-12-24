"""Read a Bazis-Mebelshchik project (.b3d): its model tree as plain Python data (ADR-025).

A .b3d holds a header, a 256 x 256 thumbnail and the model, each zlib-compressed. The model is a
tag-length-value tree: uint32 field id, uint32 child count, uint8 type, then the value
(0 object, 1/2 bool, 3 byte, 4 int32, 5 double, 6 UTF-16 string, 7 blob, 8 keyed value = int64 key
+ type byte + that type's value). Field ids are shuffled per file, so the meaning of a field is found
by its shape (see find_ids, transform, panel). Coordinates: X = width, Y = height (floor = 0),
Z = depth, Z max = the front.
"""
import math
import re
import struct
import zlib

# object type codes (stable across files)
FRAME = 1001  # bounding frame ("Габаритная рамка")
BLOCK = 1005  # block: a model, a drawer, a connector group, ...
HARDWARE = 3001  # a purchased item (hinge, foot, handle, screw, ...)
PANELS = (4001, 4002, 4003, 4004)  # 4002 = a board; 4001 / 4004 with t=0 = a slide's composite


class Bad(Exception):
    pass


def model_stream(data):
    """The decompressed model of a .b3d file."""
    best = None
    for m in re.finditer(rb'\x78[\x01\x5e\x9c\xda]', data):
        try:
            out = zlib.decompressobj().decompress(data[m.start():])
        except zlib.error:
            continue
        if len(out) >= 5000 and b'\x04\xa2\x0f\x00\x00' in out and (best is None or len(out) > len(best)):
            best = out
    if best is None:
        raise Bad('no model stream')
    return best


def thumbnail(data):
    """The 256 x 256 thumbnail as RGB rows (bytes), or None."""
    for m in re.finditer(rb'\x78[\x01\x5e\x9c\xda]', data):
        try:
            out = zlib.decompressobj().decompress(data[m.start():])
        except zlib.error:
            continue
        if len(out) == 256 + 256 * 256 * 3:
            px = out[256:]
            return [bytes(c for i in range(0, 768, 3) for c in (r[i + 2], r[i + 1], r[i]))
                    for r in (px[y * 768:(y + 1) * 768] for y in range(256))]
    return None


def _scalar(b, p, t):
    if t == 0:
        return None, p  # an empty keyed value
    if t in (1, 2):
        return t == 1, p
    if t == 3:
        return b[p], p + 1
    if t == 4:
        return struct.unpack_from('<i', b, p)[0], p + 4
    if t == 5:
        return struct.unpack_from('<d', b, p)[0], p + 8
    if t == 6:
        n = struct.unpack_from('<I', b, p)[0]
        if n > 100000:
            raise Bad('strlen')
        return b[p + 4:p + 4 + 2 * n].decode('utf-16le', 'replace'), p + 4 + 2 * n
    if t == 7:
        n = struct.unpack_from('<I', b, p)[0]
        if n > len(b):
            raise Bad('bloblen')
        return b[p + 4:p + 4 + n], p + 4 + n
    if t == 8:
        return struct.unpack_from('<q', b, p)[0], p + 8
    raise Bad('scalar type %d at %x' % (t, p - 1))


def parse_field(b, p, lists=False):
    """One field at offset p -> ((fid, kind, value), next offset).

    `lists`: also accept the id 0xffffffff, which marks an item of a plain list (a product's extra
    materials, a fastener's composition). The family importer (ADR-025) reads without it.
    """
    if p + 9 > len(b):
        raise Bad('eof')
    fid, cnt = struct.unpack_from('<II', b, p)
    t = b[p + 8]
    p += 9
    if fid > 0x10000 and not (lists and fid == 0xffffffff):
        raise Bad('fid %x at %x' % (fid, p - 9))
    if t == 0:
        kids = []
        for _ in range(cnt):
            k, p = parse_field(b, p, lists)
            kids.append(k)
        return (fid, 'obj', kids), p
    if cnt != 0:
        raise Bad('cnt %d type %d at %x' % (cnt, t, p - 9))
    if t == 8:
        key = struct.unpack_from('<q', b, p)[0]
        val, p = _scalar(b, p + 9, b[p + 8])
        return (fid, 'keyed', (key, val)), p
    names = {1: 'bool', 2: 'bool', 3: 'byte', 4: 'int', 5: 'dbl', 6: 'str', 7: 'blob'}
    if t not in names:
        raise Bad('type %d at %x' % (t, p - 9))
    val, p = _scalar(b, p, t)
    return (fid, names[t], val), p


class Ids:
    """The file's ids of the object-type field (TT) and of a typed object's own field (W)."""

    def __init__(self, b):
        c = {}
        for m in re.finditer(rb'(.)\x00\x00\x00\x00\x00\x00\x00\x04\xa2\x0f\x00\x00', b, re.S):
            c[m.group(1)[0]] = c.get(m.group(1)[0], 0) + 1
        self.tt = max(c, key=c.get)
        w = {}
        for m in re.finditer(re.escape(bytes([self.tt])) + rb'\x00\x00\x00\x00\x00\x00\x00\x04\xa2\x0f\x00\x00', b):
            w[b[m.start() - 9]] = w.get(b[m.start() - 9], 0) + 1
        self.w = max(w, key=w.get)


def kids(n):
    return n[2] if n[1] == 'obj' else []


def typ(ids, n):
    for k in kids(n):
        if k[0] == ids.tt and k[1] == 'int':
            return k[2]
    return None


def name(ids, n):
    ks = kids(n)
    for i, k in enumerate(ks):
        if k[0] == ids.tt and i + 1 < len(ks) and ks[i + 1][1] == 'str':
            return ks[i + 1][2]
    return ''


def transform(n):
    """(position, quaternion x y z w) of a node relative to its parent."""
    for k in kids(n):
        if k[1] == 'obj' and len(k[2]) == 7 and all(c[1] == 'dbl' for c in k[2]):
            v = [c[2] for c in k[2]]
            return (v[0], v[1], v[2]), (v[3], v[4], v[5], v[6])
    return (0.0, 0.0, 0.0), (0.0, 0.0, 0.0, 1.0)


def qmul(a, b):
    ax, ay, az, aw = a
    bx, by, bz, bw = b
    return (aw * bx + ax * bw + ay * bz - az * by,
            aw * by - ax * bz + ay * bw + az * bx,
            aw * bz + ax * by - ay * bx + az * bw,
            aw * bw - ax * bx - ay * by - az * bz)


def qrot(q, v):
    x, y, z, w = q
    vx, vy, vz = v
    tx, ty, tz = 2 * (y * vz - z * vy), 2 * (z * vx - x * vz), 2 * (x * vy - y * vx)
    return (vx + w * tx + (y * tz - z * ty), vy + w * ty + (z * tx - x * tz), vz + w * tz + (x * ty - y * tx))


def contour(blob):
    """The 2D outline: [(x1, y1, x2, y2)] of straight segments; None if any segment is not straight."""
    if not blob or len(blob) < 4:
        return None
    n = struct.unpack_from('<I', blob, 0)[0]
    p, segs = 4, []
    for _ in range(n):
        if blob[p] != 0x10:
            return None
        segs.append(struct.unpack_from('<4d', blob, p + 1))
        p += 33
    return segs


def _records(n):
    """Children of the node's object lists that are plain records (edge bands, operations)."""
    out = []
    for k in kids(n):
        if k[1] == 'obj' and k[2] and all(c[1] == 'obj' for c in k[2]):
            out += k[2]
    return out


def _child_nodes(ids, n):
    """(typed children in lists, typed parts stored directly in this node)."""
    listed, owned = [], []
    for k in kids(n):
        if k[1] == 'obj' and k[2] and all(c[1] == 'obj' for c in k[2]):
            if any(typ(ids, c) is not None for c in k[2]):
                listed += [c for c in k[2] if typ(ids, c) is not None]
        elif k[1] == 'obj' and typ(ids, k) is not None:
            owned.append(k)
    return listed, owned


def _panel(ids, n, wp, wq):
    ks = kids(n)
    material, thickness, blob = '', 0.0, None
    for i, k in enumerate(ks):
        if k[1] == 'str' and '\r' in k[2] and not material:
            material = k[2]
            if i + 1 < len(ks) and ks[i + 1][1] == 'dbl':
                thickness = ks[i + 1][2]
        elif k[1] == 'blob' and blob is None:
            blob = k[2]
    segs = contour(blob)
    edges, operations = [], []
    for rec in _records(n):
        strs = [x[2] for x in rec[2] if x[1] == 'str']
        dbls = [x[2] for x in rec[2] if x[1] == 'dbl']
        bts = [x[2] for x in rec[2] if x[1] == 'byte']
        if not strs:
            continue
        label = strs[0].split('\r')[0]
        if re.search(r'кромк|ПВХ|ABS', ' '.join(strs), re.I) and dbls and bts:
            edges.append({'segment': bts[0], 'band': label, 'thicknessMm': dbls[0]})
        else:
            operations.append(label)
    out = {'kind': 'panel', 'name': name(ids, n), 'material': material.replace('\r', ' #'),
           'thicknessMm': thickness, 'segments': segs, 'edges': edges, 'operations': operations,
           'position': wp, 'rotation': wq}
    if segs:
        pts = [(s[0], s[1]) for s in segs] + [(s[2], s[3]) for s in segs]
        corners = [tuple(a + b for a, b in zip(wp, qrot(wq, (x, y, z)))) for x, y in pts for z in (0.0, thickness)]
        out['min'] = [min(c[i] for c in corners) for i in range(3)]
        out['max'] = [max(c[i] for c in corners) for i in range(3)]
        out['outline'] = (max(x for x, _ in pts) - min(x for x, _ in pts), max(y for _, y in pts) - min(y for _, y in pts))
        for e in edges:
            if e['segment'] < len(segs):
                s = segs[e['segment']]
                mid = ((s[0] + s[2]) / 2, (s[1] + s[3]) / 2, thickness / 2)
                e['world'] = tuple(a + b for a, b in zip(wp, qrot(wq, mid)))
    return out


def walk(ids, n, parent=((0.0, 0.0, 0.0), (0.0, 0.0, 0.0, 1.0))):
    """A typed node as a dict tree with world positions."""
    pp, pq = parent
    p, q = transform(n)
    wp = tuple(a + b for a, b in zip(pp, qrot(pq, p)))
    wq = qmul(pq, q)
    t = typ(ids, n)
    if t in PANELS:
        node = _panel(ids, n, wp, wq)
        node['type'] = t
    else:
        node = {'kind': {FRAME: 'frame', BLOCK: 'block', HARDWARE: 'hardware'}.get(t, 'other'),
                'type': t, 'name': name(ids, n), 'position': wp, 'rotation': wq}
        if t == FRAME:
            node['dims'] = [c[2] for c in kids(n) if c[1] == 'dbl']
    listed, owned = _child_nodes(ids, n)
    node['children'] = [walk(ids, c, (wp, wq)) for c in listed]
    # a part stored directly in its owner (e.g. a bottom inside the feet block) is placed in the
    # owner's parent frame (MODEST_13: the bottom lands at Y 20 with it, at Y 40 without)
    node['children'] += [walk(ids, c, parent) for c in owned]
    return node


def read_tops(data):
    """Every top-level object of the model, in file order: [(offset, node dict)]."""
    b = model_stream(data)
    ids = Ids(b)
    pat = re.compile(re.escape(bytes([ids.w])) + rb'\x00\x00\x00[\x01-\xff]\x00\x00\x00\x00'
                     + re.escape(bytes([ids.tt])) + rb'\x00\x00\x00\x00\x00\x00\x00\x04', re.S)
    tops, covered = [], 0
    for m in pat.finditer(b):
        if m.start() < covered:
            continue
        try:
            raw, end = parse_field(b, m.start())
        except Bad:
            continue
        covered = end
        tops.append((m.start(), walk(ids, raw)))
    return tops


def iter_nodes(node):
    yield node
    for c in node.get('children', []):
        yield from iter_nodes(c)


def r1(v):
    """Round to 0.1 mm (Bazis stores doubles like 1517.9999999)."""
    v = round(v * 10) / 10
    return 0.0 if v == 0 else (int(v) if v == int(v) else v)


def dist(a, b):
    return math.sqrt(sum((x - y) ** 2 for x, y in zip(a, b)))
