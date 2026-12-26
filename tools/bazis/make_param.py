"""
Founder 2026-12-01: writes a family's parametric templates (generator bazis-param-v1) from its
imported Bazis templates (v1, import_family.py) and a spec (families/<family>.param.json):
the same drawn sizes (the prototypes), stretch planes, each size / shelf / drawer parameter as an
integer with the range the construction allows (min..max, staff) and the values customers are
offered (customerValues; the manager page may change that list within the range), and the decors.
A released file is never edited: change the spec and raise `templateVersion` instead.
Founder 2026-12-04 (bazis-param-v3): `post`, `doorMaxMm` and `openShelves` go to the template's
`bazis.param` as they are.

    python -I tools/bazis/make_param.py tools/bazis/families/modest.param.json
"""

import io
import json
import os
import sys

NOTE = 'Founder 2026-12-01: sizes Dafna did not draw are computed from the nearest drawn one'
# founder 2026-12-05: what a compartment holds (bazis-param-v4)
FILLS = ['long_hang', 'short_hang', 'shelves']
FILL_NOTE = (
    "Founder 2026-12-05: a fill Dafna did not draw is laid out from the model's own shelves "
    '(hat shelf, bottom shelf, pull-out hanger); technologist to check'
)


ZONE_NOTE = (
    'Founder 2026-12-21 (CYBER): a shelf count Dafna did not draw is spread evenly in its zone '
    '(copies of the drawn shelf); technologist to check'
)


def int_param(key, label, values, drawn, lo, hi, step):
    # founder 2026-12-04: the default is a size the site sells (the one nearest the drawn size)
    default = drawn if drawn in values else min(values, key=lambda v: (abs(v - drawn), v))
    if not (lo <= min(values) and max(values) <= hi and lo <= default <= hi):
        sys.exit(f'{key}: {values} / {default} outside {lo}..{hi}')
    # CYBER (2026-12-21): only the drawn size is offered - nothing computed, nothing to confirm
    only_drawn = values == [drawn] and lo == hi == drawn
    return {
        'key': key,
        'type': 'int',
        'default': default,
        'min': lo,
        'max': hi,
        'step': step,
        'customerValues': values,
        'unit': 'mm' if step > 1 else None,
        'labelKey': label,
        'uiStep': 'size',
        'customerVisible': True,
        'unconfirmed': not only_drawn,
        **({} if only_drawn else {'note': NOTE}),
    }


def main(spec_path):
    root = os.path.dirname(os.path.dirname(os.path.dirname(os.path.abspath(__file__))))
    spec = json.load(io.open(spec_path, encoding='utf-8'))
    out_dir = os.path.join(root, spec['dir'])
    for model_id, m in spec['models'].items():
        # a model may be ahead of its family (CYBER 5.0.0: the offices and the combined cabinet)
        version = m.get('templateVersion', spec['templateVersion'])
        major = version.split('.')[0]
        src = os.path.join(out_dir, f"{model_id}.{spec['fromVersion']}.json")
        t = json.load(io.open(src, encoding='utf-8'))
        size_def = next(p for p in t['parameters'] if p['key'] == 'size')
        dw, dh, dd = (int(v) for v in size_def['default'].split('x'))
        sizes = t['bazis']['sizes']
        proto = next(s for s in sizes if [s['widthMm'], s['heightMm'], s['depthMm']] == [dw, dh, dd])
        params = []
        for key, label, drawn in (
            ('width', 'param.width', dw),
            ('depth', 'param.depth', dd),
            ('height', 'param.height', dh),
        ):
            r = m.get(key, {'values': [drawn], 'range': [drawn, drawn]})
            p = int_param(key, label, r['values'], drawn, r['range'][0], r['range'][1], 10)
            params.append(p)
        param = {'x': m['x'], 'y': m['y'], 'z': m['z']}
        for key in ('shelfGroup', 'post', 'doorMaxMm', 'openShelves'):
            if key in m:
                param[key] = m[key]
        # founder 2026-12-05: the counts and the compartments' fills are chosen on "Ichki"
        step = 'interior' if 'interior' in m or 'drawers' in m else 'size'
        if 'shelves' in m:
            n = len([p for p in proto['panels'] if p['id'] in m.get('shelfGroup', [])])
            r = m['shelves']
            p = int_param('shelves', 'param.shelfCount', r['values'], n or r['default'], *r['range'], 1)
            p['uiStep'] = step
            params.append(p)
        if 'drawers' in m:
            n = len([p for p in proto['panels'] if p['role'] == 'drawer_front'])
            r = m['drawers']
            p = int_param('drawers', 'param.drawerCount', r['values'], n, *r['range'], 1)
            p['uiStep'] = step
            params.append(p)
            param['drawers'] = {'perDrawer': r['perDrawer']}
        # CYBER (founder 2026-12-21, bazis-param-v6): a zone's shelf count, on "Ichki"
        if 'zones' in m:
            param['zones'] = []
            for z in m['zones']:
                r = z['count']
                p = int_param(z['key'], z['label'], r['values'], r['drawn'], *r['range'], 1)
                p['uiStep'] = 'interior'
                p['unconfirmed'] = True
                p['note'] = ZONE_NOTE
                params.append(p)
                param['zones'].append({k: z[k] for k in ('key', 'from', 'to', 'ids')})
        if 'interior' in m:
            spec_i = dict(m['interior'])
            count = spec_i.pop('compartments')
            # CYBER (2026-12-21): the fills a model offers (a low garderob: no short clothes)
            fills = spec_i.pop('fills', FILLS)
            param['interior'] = spec_i
            for i in range(count):
                drawn = spec_i['drawn'][i] if len(spec_i['drawn']) == count else spec_i['drawn'][0]
                params.append(
                    {
                        'key': f'interior{i + 1}',
                        'type': 'enum',
                        'default': drawn,
                        'options': fills,
                        'labelKey': 'param.interior',
                        'appliesToSection': i + 1,
                        'uiStep': 'interior',
                        'customerVisible': True,
                        'unconfirmed': True,
                        'note': FILL_NOTE,
                    }
                )
        for p in params:
            if 'unit' in p and p['unit'] is None:
                del p['unit']
        params.append(
            {
                'key': 'decor',
                'type': 'enum',
                'default': spec['decors'][0],
                'options': spec['decors'],
                'labelKey': 'param.decor',
                'uiStep': 'color',
                'customerVisible': True,
                'unconfirmed': False,
                'control': 'swatch',
                'materialKinds': ['ldsp'],
            }
        )
        t['templateVersion'] = version
        t['generator'] = spec['generator']
        t['parameters'] = params
        note = ' '.join(n for n in (spec['note'], m.get('note')) if n)
        t['constructionRules'] = [{'id': 'bazis-param', 'unconfirmed': True, 'note': note}]
        t['bazis']['param'] = param
        dst = os.path.join(out_dir, f'{model_id}.v{major}.json')
        with io.open(dst, 'w', encoding='utf-8', newline='\n') as f:
            json.dump(t, f, ensure_ascii=False, indent=2)
            f.write('\n')
        print('wrote', os.path.relpath(dst, root))


if __name__ == '__main__':
    main(sys.argv[1])
