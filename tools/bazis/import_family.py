"""Turn a family's Bazis files into engine templates (ADR-025).

    python -I tools/bazis/import_family.py tools/bazis/families/modest.json

Reads every .b3d named in the family config (its `source` folder), takes each file's main model
(the first block, plus the parts Bazis stored right after it that use the model's boards and sit
inside it), and writes one template per model to `out` (packages/engine/templates/bazis/<id>.v<N>.json):
every board as an engine panel (size, centre, rotation, edge band per edge, the Bazis name) and
the model's hardware mapped to catalogue items. A size's parts are exactly the file's; nothing is
computed. Anything the config does not know (a board, an edge band, a hardware name) stops the
import, so a new family is reviewed rather than guessed.

Run it again after a config change; templates are versioned data (ADR-011): never overwrite a
released version, raise `templateVersion` instead.
"""
import json
import os
import re
import sys

sys.path.insert(0, os.path.dirname(os.path.abspath(__file__)))
from b3d import iter_nodes, r1, read_tops  # noqa: E402

ROOT = os.path.abspath(os.path.join(os.path.dirname(os.path.abspath(__file__)), '..', '..'))
GENERATOR = 'bazis-model-v1'


class ImportError_(Exception):
    pass


def article(material):
    m = re.search(r'#\s*([0-9A-Za-z]+)', material)
    return m.group(1) if m else ''


def boards(node):
    return [x for x in iter_nodes(node) if x['kind'] == 'panel' and x['thicknessMm'] > 0 and 'min' in x]


def hardware_leaves(node):
    return [x for x in iter_nodes(node) if x['kind'] == 'hardware']


def union(panels):
    return ([min(p['min'][i] for p in panels) for i in range(3)], [max(p['max'][i] for p in panels) for i in range(3)])


def inside(pt, box, tol=1.0):
    return all(box[0][i] - tol <= pt[i] <= box[1][i] + tol for i in range(3))


def select_model(tops):
    """The file's main model: its block and the top-level entries that continue it."""
    first = next(k for k, (_, n) in enumerate(tops) if n['kind'] == 'block')
    main = tops[first][1]
    own = {article(p['material']) for p in boards(main)}
    box = union(boards(main))
    members = [main]
    for _, n in tops[first + 1:]:
        if n['kind'] == 'frame':
            break
        ps = boards(n)
        hw = hardware_leaves(n)
        if not ps and not hw:
            continue
        if any(article(p['material']) not in own for p in ps):
            break
        if any(not (inside(p['min'], box) and inside(p['max'], box)) for p in ps):
            break
        # MODEST_10: a Lester pedestal's bolts follow the model at Y 534 / X 409 - outside it
        if any(not inside(h['position'], box, 2) for h in hw):
            break
        members.append(n)
    return main, members


# ---------- panels ----------

FACES = {  # thickness axis -> (rotation, length axis, width axis, local edge -> world face)
    1: ([0, 0, 0], 0, 2, {'front': 'F', 'back': 'B', 'left': 'L', 'right': 'R'}),
    0: ([0, 0, 90], 1, 2, {'front': 'F', 'back': 'B', 'left': 'Bo', 'right': 'T'}),
    2: ([90, 0, 0], 0, 1, {'front': 'Bo', 'back': 'T', 'left': 'L', 'right': 'R'}),
}


def face_of(pt, mn, mx, axis):
    best = None
    for i, (lo, hi) in ((0, ('L', 'R')), (1, ('Bo', 'T')), (2, ('B', 'F'))):
        if i == axis:
            continue
        for face, ref in ((lo, mn[i]), (hi, mx[i])):
            d = abs(pt[i] - ref)
            if best is None or d < best[0]:
                best = (d, face)
    if best[0] > 1.0:
        raise ImportError_('edge midpoint %s is on no face' % (pt,))
    return best[1]


def low(s):
    return s.lower().replace('ё', 'е')


def role_of(p, product, model_panels):
    """The engine role from the Bazis name and where the part is."""
    n = low(p['name'])
    axis = p['axis']
    if 'фасад.ящ' in n:
        return 'drawer_front'
    if 'бок.ящ' in n:
        return 'drawer_side'
    if 'зад.перег.ящ' in n:
        return 'drawer_back'
    if 'дно.ящ' in n:
        return 'drawer_bottom'
    if n.startswith('столешниц'):
        return 'worktop'
    if axis == 2:  # front plane
        if re.match(r'(створка|fasad|фасад)', n):
            return 'door'
        height = p['max'][1] - p['min'][1]
        if product == 'desk' and re.match(r'(царга|carga|shit)', n) and height <= 450:
            return 'modesty'
        return 'back'
    if axis == 0:  # side plane
        if product == 'desk':
            tall = [q for q in model_panels if q['axis'] == 0 and q['max'][1] - q['min'][1] >= 700]
            if p in tall and (p['min'][0] == min(q['min'][0] for q in tall) or p['max'][0] == max(q['max'][0] for q in tall)):
                return 'leg'
            return 'side'
        sides = [q for q in model_panels if q['axis'] == 0 and 'ящ' not in low(q['name'])]
        outer = min(q['min'][0] for q in sides), max(q['max'][0] for q in sides)
        return 'side' if p['min'][0] == outer[0] or p['max'][0] == outer[1] else 'partition'
    # horizontal
    if re.match(r'(крышка|krishka|tom)', n):
        return 'top'
    if re.match(r'(дно|dno)', n):
        lower = [q for q in model_panels if q is not p and q['axis'] == 1 and re.match(r'(дно|dno)', low(q['name']))
                 and q['min'][1] < p['min'][1] and q['min'][0] < p['max'][0] and q['max'][0] > p['min'][0]]
        return 'shelf' if lower else 'bottom'
    if re.match(r'(полка|polka|подшляпник|peregorodka)', n):
        return 'shelf'
    raise ImportError_('no role for part %r' % p['name'])


def panel_of(p, role, materials, bands):
    t = p['thicknessMm']
    # round the faces (0.1 mm), then take the centre from them: a rounded centre would move a face
    mn, mx = [r1(v) for v in p['min']], [r1(v) for v in p['max']]
    rot, la, wa, faces = FACES[p['axis']]
    ext = [mx[i] - mn[i] for i in range(3)]
    material = materials.get(article(p['material']))
    if not material:
        raise ImportError_('unknown board %r' % p['material'])
    by_face = {}
    for e in p['edges']:
        band = bands.get(e['band'])
        if not band:
            raise ImportError_('unknown edge band %r' % e['band'])
        by_face[face_of(e['world'], mn, mx, p['axis'])] = {'bandId': band, 'thicknessMm': r1(e['thicknessMm'])}
    none = {'bandId': None, 'thicknessMm': None}
    out = {
        'id': '',
        'role': role,
        'lengthMm': r1(ext[la]),
        'widthMm': r1(ext[wa]),
        'thicknessMm': r1(t),
        'material': material,
        'position': [num((mn[i] + mx[i]) / 2) for i in range(3)],
        'rotation': rot,
        'edges': {k: by_face.get(f, none) for k, f in faces.items()},
        'grainDirection': None if material.startswith('hdf') else 'length',
        'operations': [],
        'label': p['name'],
    }
    return out


def name_ids(panels):
    """Stable readable ids: by role, left to right / bottom to top."""
    def centre(q, i):
        return q['position'][i]

    def number(group, base):
        for k, q in enumerate(group, 1):
            q['id'] = base if len(group) == 1 else '%s-%d' % (base, k)

    by = {}
    for q in panels:
        by.setdefault(q['role'], []).append(q)
    for role, group in by.items():
        group.sort(key=lambda q: (centre(q, 0), centre(q, 1), centre(q, 2)))
        if role in ('side', 'leg') and len(group) == 2:
            group[0]['id'], group[1]['id'] = role + '-left', role + '-right'
        elif role == 'shelf':
            number(group, 'shelf')
        elif role == 'door':
            number(group, 'door')
            for k, q in enumerate(group):
                q['id'] = 'door-%d' % (k + 1)
                q['sectionIndex'] = k
        elif role.startswith('drawer_'):
            continue
        else:
            number(group, role)
    fronts = sorted(by.get('drawer_front', []), key=lambda q: (centre(q, 0), centre(q, 1)))
    for k, f in enumerate(fronts, 1):
        f['id'] = 's1-drawer-%d-front' % k
    for role, suffix in (('drawer_side', 'side'), ('drawer_back', 'back'), ('drawer_bottom', 'bottom')):
        mine = {}
        for q in by.get(role, []):
            ylo, yhi = q['position'][1] - q['_h'] / 2, q['position'][1] + q['_h'] / 2
            best = max(fronts, key=lambda f: min(yhi, f['position'][1] + f['widthMm'] / 2) - max(ylo, f['position'][1] - f['widthMm'] / 2))
            mine.setdefault(best['id'], []).append(q)
        for fid, group in mine.items():
            base = fid[:-len('-front')]
            group.sort(key=lambda q: centre(q, 0))
            if suffix == 'side' and len(group) == 2:
                group[0]['id'], group[1]['id'] = base + '-side-left', base + '-side-right'
            elif len(group) == 1:
                group[0]['id'] = '%s-%s' % (base, suffix)
            else:
                raise ImportError_('drawer %s has %d %s parts' % (fid, len(group), suffix))
    ids = [q['id'] for q in panels]
    if len(ids) != len(set(ids)) or '' in ids:
        raise ImportError_('ids not unique: %s' % ids)


# ---------- hardware ----------

def count_hardware(leaves, rules, ignore):
    """Bazis items (each place counted once) -> catalogue refs; ignored and unknown names."""
    seen, refs, listed, ignored, unknown = set(), {}, {}, {}, set()
    for h in leaves:
        key = (h['name'], tuple(round(v) for v in h['position']))
        if key in seen:
            continue
        seen.add(key)
        label = h['name'].replace('\r', ' #').strip()
        if any(s in h['name'] for s in ignore):
            ignored[label] = ignored.get(label, 0) + 1
            continue
        rule = next((r for r in rules if r['match'].lower() in h['name'].lower()), None)
        if not rule:
            unknown.add(label)
            continue
        listed[label] = listed.get(label, 0) + 1
        for ref, n in rule['refs'].items():
            refs[ref] = refs.get(ref, 0) + n
    return refs, listed, ignored, unknown, seen


def hinges_for_doors(doors, leaves, rules):
    hinge_rules = [r for r in rules if r.get('hinge')]
    for d in doors:
        x0, x1 = d['position'][0] - d['lengthMm'] / 2, d['position'][0] + d['lengthMm'] / 2
        y0, y1 = d['position'][1] - d['widthMm'] / 2, d['position'][1] + d['widthMm'] / 2
        mine = []
        for h in leaves:
            rule = next((r for r in hinge_rules if r['match'].lower() in h['name'].lower()), None)
            if rule and x0 - 30 <= h['position'][0] <= x1 + 30 and y0 - 5 <= h['position'][1] <= y1 + 5:
                mine.append((h, rule))
        if not mine:
            raise ImportError_('no hinges for %s' % d['id'])
        xs = {round(h['position'][0]) for h, _ in mine}
        if len(xs) != 1:
            raise ImportError_('hinges of %s on both sides: %s' % (d['id'], xs))
        d['hingeSide'] = 'left' if xs.pop() < d['position'][0] else 'right'
        d['hingeMount'] = mine[0][1]['hinge']


# ---------- a size ----------

def import_size(path, product, cfg, main_only=False):
    tops = read_tops(open(path, 'rb').read())
    main, members = select_model(tops)
    if main_only:
        # CYBER (2026-12-21): the small cabinets' files keep other cabinets (an 800 high one, a
        # mirrored copy) right after the model, inside its box and of its boards: only the block
        members = [main]
    raw = [p for m in members for p in boards(m)]
    for p in raw:
        ext = [p['max'][i] - p['min'][i] for i in range(3)]
        p['axis'] = min(range(3), key=lambda i: abs(ext[i] - p['thicknessMm']))
        if abs(ext[p['axis']] - p['thicknessMm']) > 0.2:
            raise ImportError_('part %r is not axis-aligned' % p['name'])
    panels = []
    for p in raw:
        q = panel_of(p, role_of(p, product, raw), cfg['materials'], cfg['bands'])
        q['_h'] = p['max'][1] - p['min'][1]
        panels.append(q)
    name_ids(panels)
    leaves = [h for m in members for h in hardware_leaves(m)]
    refs, listed, ignored, unknown, _ = count_hardware(leaves, cfg['hardware'], cfg['ignore'])
    if unknown:
        raise ImportError_('unknown hardware in %s: %s' % (os.path.basename(path), sorted(unknown)))
    hinges_for_doors([q for q in panels if q['role'] == 'door'], leaves, cfg['hardware'])
    drawers = sum(1 for q in panels if q['role'] == 'drawer_front')
    if drawers:
        refs[cfg['slide']] = drawers
    slides = sorted({int(m.group(1)) for x in members for n in iter_nodes(x)
                     for m in [re.search(r'направляющие (\d+)', n.get('name', ''))] if m})
    notes = []
    for add in cfg.get('additions', []):
        if add['file'] == os.path.basename(path):
            for ref, n in add['hardware'].items():
                refs[ref] = refs.get(ref, 0) + n
            notes.append(add['note'])
    for q in panels:
        del q['_h']
    mn = [min(q['position'][i] - ext / 2 for q in panels for ext in [extent(q, i)]) for i in range(3)]
    mx = [max(q['position'][i] + ext / 2 for q in panels for ext in [extent(q, i)]) for i in range(3)]
    # X and Z start at 0; the lowest board may stand on feet / glides (Y > 0)
    if abs(mn[0]) > 0.5 or abs(mn[2]) > 0.5 or mn[1] < -0.5:
        raise ImportError_('%s does not start at 0: %s' % (os.path.basename(path), mn))
    w, h, d = (r1(v) for v in mx)
    order = ['worktop', 'top', 'bottom', 'side', 'leg', 'partition', 'back', 'modesty', 'shelf', 'door',
             'drawer_front', 'drawer_side', 'drawer_back', 'drawer_bottom']
    panels.sort(key=lambda q: (order.index(q['role']), q['id']))
    return {
        'id': '%sx%sx%s' % (fmt(w), fmt(h), fmt(d)),
        'file': os.path.basename(path),
        'widthMm': w,
        'heightMm': h,
        'depthMm': d,
        'panels': panels,
        'hardware': [{'ref': k, 'qty': refs[k]} for k in sorted(refs)],
        'bazisHardware': [{'name': k, 'count': listed[k]} for k in sorted(listed)],
        'ignored': [{'name': k, 'count': ignored[k]} for k in sorted(ignored)],
        **({'slideLengthsMm': slides} if slides else {}),
        **({'notes': notes} if notes else {}),
    }


def extent(q, axis):
    rot = q['rotation']
    if rot == [0, 0, 0]:
        sizes = (q['lengthMm'], q['thicknessMm'], q['widthMm'])
    elif rot == [0, 0, 90]:
        sizes = (q['thicknessMm'], q['lengthMm'], q['widthMm'])
    else:
        sizes = (q['lengthMm'], q['widthMm'], q['thicknessMm'])
    return sizes[axis]


def fmt(v):
    return ('%g' % v)


def num(v):
    """A centre of two 0.1 mm faces (0.05 mm steps) as a plain number."""
    v = round(v * 100) / 100
    return 0.0 if v == 0 else (int(v) if v == int(v) else v)


def main(config_path):
    cfg = json.load(open(config_path, encoding='utf-8'))
    src = os.path.join(ROOT, cfg['source'])
    out = os.path.join(ROOT, cfg['out'])
    os.makedirs(out, exist_ok=True)
    major = cfg['templateVersion'].split('.')[0]
    for model in cfg['models']:
        sizes = [import_size(os.path.join(src, f), model['productType'], cfg, model.get('mainOnly', False))
                 for f in model['sizes']]
        decor = cfg.get('decor', 'kashemir')
        default = next(s['id'] for s in sizes if s['file'] == model.get('default', model['sizes'][0]))
        template = {
            'templateId': model['templateId'],
            'templateVersion': cfg['templateVersion'],
            'productType': model['productType'],
            'generator': GENERATOR,
            'units': 'mm',
            'parameters': [
                {'key': 'size', 'type': 'enum', 'default': default, 'options': [s['id'] for s in sizes],
                 'labelKey': 'param.size', 'uiStep': 'size', 'customerVisible': True, 'unconfirmed': False},
                {'key': 'decor', 'type': 'enum', 'default': decor, 'options': [decor],
                 'labelKey': 'param.decor', 'uiStep': 'color', 'customerVisible': True, 'unconfirmed': False},
            ],
            'constants': {},
            'constructionRules': [{
                'id': 'bazis-model', 'unconfirmed': False,
                'note': "ADR-025: every size's parts exactly as in Dafna's Bazis file (imported by tools/bazis)",
            }],
            'bazis': {'family': cfg['family'], 'names': model['names'], 'source': cfg['source'], 'sizes': sizes},
        }
        path = os.path.join(out, '%s.v%s.json' % (model['templateId'], major))
        with open(path, 'w', encoding='utf-8') as f:
            json.dump(template, f, ensure_ascii=False, indent=2)
            f.write('\n')
        print('%-24s %s' % (model['templateId'], ', '.join('%s (%d parts)' % (s['id'], len(s['panels'])) for s in sizes)))


if __name__ == '__main__':
    sys.stdout.reconfigure(encoding='utf-8')
    try:
        main(sys.argv[1])
    except ImportError_ as e:
        print('IMPORT STOPPED:', e)
        sys.exit(1)
