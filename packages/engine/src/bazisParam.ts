import { hardwareV1, hingeCount } from './bom.js';
import { getMaterial } from './catalog.js';
import { makeIssue, resolveParams } from './params.js';
import { registerGenerator } from './registry.js';
import type {
  BazisHardware,
  BazisSize,
  Dimensions,
  GenerateResult,
  Issue,
  MaterialCatalog,
  Panel,
  Params,
  StretchPlane,
  Template,
} from './types.js';

export const BAZIS_PARAM_GENERATOR = 'bazis-param-v2';

/** the board a collection model is drawn in; "Kashemir" keeps each model's own drawn board */
export const KASHEMIR_BOARD = 'ldsp_kashemir_5981_16';

/**
 * Founder 2026-12-01: a collection model (MODEST) in more sizes than Dafna drew, with a choice of
 * shelves / drawers and of decor. The construction stays the drawn one: the nearest drawn size is
 * the prototype and is stretched along each axis at the template's planes (a board crossing a
 * plane grows, a board past it moves, a thickness never changes); a shelf group is spread evenly
 * between the bottom and the top; the drawers share the drawn front zone evenly; hinges are
 * counted per door by its height (the catalogue rule the Bazis files follow), slides one pair per
 * drawer, handles one per front. A drawn size with its drawn counts comes out exactly as its file.
 *
 * FROZEN (ADR-011): once an application uses this generator, its behaviour never changes; a
 * change is a new generator id.
 */

type Field = 'lengthMm' | 'widthMm' | 'thicknessMm';

/** the panel's size field along x / y / z (the importer writes these three rotations only) */
function fieldsOf(p: Panel): [Field, Field, Field] | null {
  const [rx, ry, rz] = p.rotation;
  if (rx === 0 && ry === 0 && rz === 0) return ['lengthMm', 'thicknessMm', 'widthMm'];
  if (rx === 0 && ry === 0 && rz === 90) return ['thicknessMm', 'lengthMm', 'widthMm'];
  if (rx === 90 && ry === 0 && rz === 0) return ['lengthMm', 'widthMm', 'thicknessMm'];
  return null;
}

/**
 * Founder 2026-12-02: "the construction exactly the same whatever the size". bazis-param-v1
 * (templates 2.0.0) rounded every place and size to 0.1 mm, so a joint drawn on a 0.05 mm place
 * could come out 0.1 mm off; bazis-param-v2 (templates 3.0.0) keeps them exact (only float noise
 * is rounded off). v1 stays as it was for the applications made with it (ADR-011).
 */
let scale = 1000;
/** v2: a shelf group keeps each shelf's own construction (keepKinds) */
let exact = true;
const r1 = (v: number) => Math.round(v * scale) / scale;

function extent(p: Panel, axis: number): [number, number] {
  const f = fieldsOf(p);
  const size = f ? p[f[axis]!] : 0;
  const c = p.position[axis]!;
  return [c - size / 2, c + size / 2];
}

function setExtent(p: Panel, axis: number, lo: number, hi: number): void {
  const f = fieldsOf(p);
  if (f) p[f[axis]!] = r1(hi - lo);
  p.position[axis] = r1((lo + hi) / 2);
}

interface Cut {
  at: number;
  d: number;
}

/** moves / grows every board along one axis (see the header) */
function stretch(panels: Panel[], axis: number, cuts: Cut[]): void {
  const shift = (x: number) => cuts.reduce((s, c) => s + (c.at < x ? c.d : 0), 0);
  for (const p of panels) {
    const f = fieldsOf(p);
    const [lo, hi] = extent(p, axis);
    if (!f || f[axis] === 'thicknessMm') {
      p.position[axis] = r1(p.position[axis]! + shift((lo + hi) / 2));
      continue;
    }
    setExtent(p, axis, lo + shift(lo), hi + shift(hi));
  }
}

const copy = (p: Panel): Panel => JSON.parse(JSON.stringify(p)) as Panel;

/** "550x1800x400" (a v1 application's size) -> width / height / depth; "kashemir" -> its board */
function migrateV1(input: unknown): Record<string, unknown> {
  const raw: Record<string, unknown> =
    input !== null && typeof input === 'object' ? { ...(input as Record<string, unknown>) } : {};
  const m = typeof raw.size === 'string' ? /^(\d+)x(\d+)x(\d+)$/.exec(raw.size) : null;
  if (m && raw.width === undefined) {
    raw.width = Number(m[1]);
    raw.height = Number(m[2]);
    raw.depth = Number(m[3]);
    delete raw.size;
  }
  if (raw.decor === 'kashemir') raw.decor = KASHEMIR_BOARD;
  return raw;
}

/** the drawn size closest to the wanted one (its construction is stretched) */
function prototypeFor(sizes: BazisSize[], w: number, h: number, d: number): BazisSize {
  const away = (s: BazisSize) =>
    Math.abs(s.widthMm - w) + Math.abs(s.heightMm - h) + Math.abs(s.depthMm - d);
  return [...sizes].sort((a, b) => away(a) - away(b))[0]!;
}

const DRAWER_ID = /^(.+-drawer-)(\d+)(-.+)$/;
const drawerNo = (p: Panel) => Number(DRAWER_ID.exec(p.id)?.[2] ?? 0);

interface Wanted {
  proto: BazisSize;
  w: number;
  h: number;
  d: number;
  shelves: number;
  drawers: number;
  decor: string;
}

function wanted(template: Template, params: Params): Wanted {
  const sizes = template.bazis!.sizes;
  const num = (k: string, fallback: number) =>
    params[k] === undefined ? fallback : Number(params[k]);
  const first = sizes[0]!;
  const w = num('width', first.widthMm);
  const h = num('height', first.heightMm);
  const d = num('depth', first.depthMm);
  const proto = prototypeFor(sizes, w, h, d);
  const group = new Set(template.bazis!.param?.shelfGroup ?? []);
  const protoShelves = proto.panels.filter((p) => group.has(p.id)).length;
  const protoDrawers = proto.panels.filter((p) => p.role === 'drawer_front').length;
  return {
    proto,
    w,
    h,
    d,
    shelves: num('shelves', protoShelves),
    drawers: num('drawers', protoDrawers),
    decor: String(params.decor ?? KASHEMIR_BOARD),
  };
}

function validateParam(params: unknown, template: Template, catalog: MaterialCatalog): Issue[] {
  if (!template.bazis?.param) {
    return [
      makeIssue('UNSUPPORTED_TEMPLATE', 'error', undefined, { generator: template.generator }),
    ];
  }
  const resolved = resolveParams(template, migrateV1(params));
  if (resolved.issues.some((i) => i.severity === 'error')) return resolved.issues;
  const issues = [...resolved.issues];
  const x = wanted(template, resolved.params);
  const spec = template.bazis.param;
  const axes: [string, number, number, StretchPlane[]][] = [
    ['width', x.w, x.proto.widthMm, spec.x],
    ['height', x.h, x.proto.heightMm, spec.y],
    ['depth', x.d, x.proto.depthMm, spec.z],
  ];
  for (const [key, want, drawn, planes] of axes)
    if (want !== drawn && planes.length === 0)
      issues.push(makeIssue('INVALID_OPTION', 'error', key, { value: String(want) }));
  // the decor replaces the drawn 16 mm board: an LDSP of the same thickness
  const decor = getMaterial(catalog, x.decor);
  if (!decor || decor.kind !== 'ldsp' || decor.thicknessMm !== 16)
    issues.push(makeIssue('MATERIAL_UNKNOWN', 'error', 'decor', { material: x.decor }));
  for (const id of new Set(x.proto.panels.map((p) => p.material)))
    if (!getMaterial(catalog, id))
      issues.push(makeIssue('MATERIAL_UNKNOWN', 'error', 'width', { material: id }));
  return issues;
}

/**
 * Founder 2026-12-02 (bazis-param-v2): a shelf group keeps each shelf's own construction. Dafna's
 * office has one fixed shelf (screwed, banded at the front only: the 2nd from the bottom) and
 * removable ones (on pins, banded all round): the fixed one keeps its place in the order and its
 * id; the count changes the removable ones only (copies of a drawn removable shelf).
 */
function keepKinds(group: Panel[], count: number, freeId: () => string): Panel[] {
  const sorted = [...group].sort((a, b) => a.position[1]! - b.position[1]!);
  const kind = (p: Panel) => JSON.stringify([p.edges, p.label, p.lengthMm, p.widthMm]);
  const tally = new Map<string, number>();
  for (const p of sorted) tally.set(kind(p), (tally.get(kind(p)) ?? 0) + 1);
  // the kind most of them are: the removable shelf; any other is fixed
  const removable = [...tally].sort((a, b) => b[1] - a[1])[0]![0];
  const fixed = sorted.map((p, i) => ({ p, i })).filter(({ p }) => kind(p) !== removable);
  const spare = sorted.filter((p) => kind(p) === removable);
  const out: (Panel | undefined)[] = Array.from({ length: Math.max(count, fixed.length) });
  for (const { p, i } of fixed) out[Math.min(i, out.length - 1)] = copy(p);
  let k = 0;
  return out.map((p) => {
    if (p) return p;
    const s = copy(spare[Math.min(k, spare.length - 1)]!);
    s.id = spare[k]?.id ?? freeId();
    k++;
    return s;
  });
}

/** the shelf group spread evenly between the bottom's top face and the top's lower face */
function layoutShelves(panels: Panel[], ids: string[], count: number): Panel[] {
  const group = panels.filter((p) => ids.includes(p.id));
  const bottom = panels.find((p) => p.role === 'bottom');
  const top = panels.find((p) => p.role === 'top');
  if (group.length === 0 || !bottom || !top) return panels;
  const tmpl = group[0]!;
  const y0 = extent(bottom, 1)[1];
  const y1 = extent(top, 1)[0];
  const t = tmpl.thicknessMm;
  const gap = (y1 - y0 - count * t) / (count + 1);
  const taken = new Set(panels.map((p) => p.id));
  let next = 1;
  const freeId = () => {
    while (taken.has(`shelf-${next}`)) next++;
    taken.add(`shelf-${next}`);
    return `shelf-${next}`;
  };
  const made = exact
    ? keepKinds(group, count, freeId)
    : Array.from({ length: count }, (_, i) => {
        const s = copy(tmpl);
        s.id = ids[i] ?? freeId();
        return s;
      });
  made.forEach((s, i) => (s.position[1] = r1(y0 + (i + 1) * gap + i * t + t / 2)));
  const at = panels.indexOf(tmpl);
  const rest = panels.filter((p) => !ids.includes(p.id));
  rest.splice(Math.min(at, rest.length), 0, ...made);
  return rest;
}

/** the drawers share the drawn front zone evenly; each box keeps its margins to its front */
function layoutDrawers(panels: Panel[], count: number): Panel[] {
  const parts = panels.filter((p) => DRAWER_ID.test(p.id));
  const fronts = parts
    .filter((p) => p.role === 'drawer_front')
    .sort((a, b) => a.position[1]! - b.position[1]!);
  if (fronts.length === 0 || count < 1) return panels;
  const [lo] = extent(fronts[0]!, 1);
  const hi = extent(fronts.at(-1)!, 1)[1];
  const gap = fronts.length > 1 ? extent(fronts[1]!, 1)[0] - extent(fronts[0]!, 1)[1] : 3;
  const first = drawerNo(fronts[0]!);
  const proto = parts.filter((p) => drawerNo(p) === first);
  const front = proto.find((p) => p.role === 'drawer_front')!;
  const [f0, f1] = extent(front, 1);
  const hf = (hi - lo - (count - 1) * gap) / count;
  const made: Panel[] = [];
  for (let i = 0; i < count; i++) {
    const base = lo + i * (hf + gap);
    for (const part of proto) {
      const p = copy(part);
      p.id = part.id.replace(DRAWER_ID, `$1${i + 1}$3`);
      const [a, b] = extent(part, 1);
      const bottom = base + (a - f0);
      const f = fieldsOf(part);
      if (f && f[1] !== 'thicknessMm') {
        // the front fills its share; a box part keeps its margin to the front's height
        const height = part.role === 'drawer_front' ? hf : hf - (f1 - f0 - (b - a));
        setExtent(p, 1, bottom, bottom + height);
      } else {
        p.position[1] = r1(bottom + (b - a) / 2);
      }
      made.push(p);
    }
  }
  const at = panels.indexOf(parts[0]!);
  const rest = panels.filter((p) => !DRAWER_ID.test(p.id));
  rest.splice(Math.min(at, rest.length), 0, ...made);
  return rest;
}

/** "pvc_kashemir_huali_0_4_19" -> "pvc_<decor>_0_4_19" (the band takes the board's decor) */
const bandFor = (bandId: string, decor: string) => {
  const m = /_(\d+(?:_\d+)?)_(\d+)$/.exec(bandId);
  return m ? `pvc_${decor}_${m[1]}_${m[2]}` : bandId;
};

function hardwareFor(
  x: Wanted,
  panels: Panel[],
  perDrawer: Record<string, number>,
  group: string[],
) {
  const kind = (ref: string) => hardwareV1.items.find((i) => i.id === ref)?.kind;
  const protoDrawers = x.proto.panels.filter((p) => p.role === 'drawer_front').length;
  const protoShelves = x.proto.panels.filter((p) => group.includes(p.id)).length;
  const hinges = panels
    .filter((p) => p.role === 'door')
    .reduce((n, door) => n + hingeCount(door.widthMm), 0);
  const drawers = panels.filter((p) => p.role === 'drawer_front').length;
  const extra = drawers - protoDrawers;
  return x.proto.hardware
    .map(({ ref, qty }): BazisHardware => {
      switch (kind(ref)) {
        case 'hinge':
        case 'hinge_plate':
          return { ref, qty: hinges };
        case 'slide':
          return { ref, qty: drawers };
        case 'handle':
          return { ref, qty: qty + extra };
        case 'shelf_pin':
          return { ref, qty: Math.max(0, qty + 4 * (x.shelves - protoShelves)) };
        default:
          return { ref, qty: qty + (perDrawer[ref] ?? 0) * extra };
      }
    })
    .filter((h) => h.qty > 0);
}

function generateParam(
  template: Template,
  params: unknown,
  catalog: MaterialCatalog,
): GenerateResult {
  const issues = validateParam(params, template, catalog);
  if (issues.some((i) => i.severity === 'error')) {
    return { panels: [], rails: [], sections: [], issues, dimensions: null };
  }
  const spec = template.bazis!.param!;
  const x = wanted(template, resolveParams(template, migrateV1(params)).params);
  let panels = x.proto.panels.map(copy);
  const drawn = [x.proto.widthMm, x.proto.heightMm, x.proto.depthMm];
  const target = [x.w, x.h, x.d];
  const planes = [spec.x, spec.y, spec.z];
  for (let axis = 0; axis < 3; axis++) {
    const delta = target[axis]! - drawn[axis]!;
    if (delta === 0) continue;
    stretch(
      panels,
      axis,
      planes[axis]!.map((pl) => ({ at: pl.at * drawn[axis]!, d: delta * pl.share })),
    );
  }
  const group = spec.shelfGroup ?? [];
  const protoShelves = x.proto.panels.filter((p) => group.includes(p.id)).length;
  if (group.length > 0 && (x.shelves !== protoShelves || x.h !== x.proto.heightMm))
    panels = layoutShelves(panels, group, x.shelves);
  const protoDrawers = x.proto.panels.filter((p) => p.role === 'drawer_front').length;
  if (spec.drawers && x.drawers !== protoDrawers) panels = layoutDrawers(panels, x.drawers);

  // the decor: every 16 mm LDSP part takes it (Kashemir keeps each model's own drawn board)
  const decor = getMaterial(catalog, x.decor)!;
  const kashemir = getMaterial(catalog, KASHEMIR_BOARD)?.decorName;
  if (decor.decorName !== kashemir) {
    for (const p of panels) {
      const m = getMaterial(catalog, p.material);
      if (m?.kind !== 'ldsp' || m.thicknessMm !== decor.thicknessMm) continue;
      p.material = decor.id;
      for (const e of Object.values(p.edges)) if (e.bandId) e.bandId = bandFor(e.bandId, decor.id);
    }
  }

  const bottomOf = (p: Panel) => extent(p, 1)[0];
  const floor = Math.min(...panels.map(bottomOf));
  const back = panels.find((p) => p.role === 'back');
  const door = panels.find((p) => p.role === 'door' || p.role === 'drawer_front');
  const dimensions: Dimensions = {
    widthMm: x.w,
    heightMm: x.h,
    depthMm: x.d,
    carcassHeightMm: r1(x.h - floor),
    carcassDepthMm: x.d,
    backThicknessMm: back?.thicknessMm ?? 0,
    doorThicknessMm: door?.thicknessMm ?? 0,
    doorGapFrontMm: 0,
    plinthHeightMm: 0,
  };
  return {
    panels,
    rails: [],
    sections: [],
    issues,
    dimensions,
    hardware: hardwareFor(x, panels, spec.drawers?.perDrawer ?? {}, group),
  };
}

/** the generator with its rounding (see `scale`) */
const withScale =
  (s: number) =>
  (template: Template, params: unknown, catalog: MaterialCatalog): GenerateResult => {
    const was = [scale, exact] as const;
    scale = s;
    exact = s !== 10;
    try {
      return generateParam(template, params, catalog);
    } finally {
      [scale, exact] = was;
    }
  };

registerGenerator('bazis-param-v1', { validate: validateParam, generate: withScale(10) });
registerGenerator(BAZIS_PARAM_GENERATOR, { validate: validateParam, generate: withScale(1000) });
