import { hardwareV1, hingeCount } from './bom.js';
import { getMaterial } from './catalog.js';
import { makeIssue, resolveParams } from './params.js';
import { registerGenerator } from './registry.js';
import type {
  BazisHardware,
  BazisInteriorSpec,
  BazisShelfZone,
  BazisParamSpec,
  BazisSize,
  Dimensions,
  GenerateResult,
  Issue,
  MaterialCatalog,
  Panel,
  Params,
  InteriorPreset,
  Rail,
  Section,
  ShelfSummary,
  StretchPlane,
  Template,
} from './types.js';

/** the newest parametric generator (ADR-042: v7, the steel frame's colour) */
export const BAZIS_PARAM_GENERATOR = 'bazis-param-v7';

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
/** v3: the post, the split door and the open shelves (founder 2026-12-04) */
let v3 = false;
/**
 * v4 (founder 2026-12-05): the post stands inside, behind the doors - its front flush with the
 * shelves' front (their drawn setback), not with the sides'; a split door's two leaves open to the
 * left and to the right (v3 copied the drawn left leaf twice)
 */
let v4 = false;
/**
 * v5 (CYBER, 2026-12-21): a two-colour model - the decor replaces the body's board only (the 16 mm
 * LDSP most of the drawn parts are made of); the fronts drawn in another board (CYBER's smoky
 * green doors) keep it. The drawn body board keeps every part and band as drawn.
 */
let v5 = false;
/** v6 (CYBER, founder 2026-12-21): the shelf count of a height zone (`BazisParamSpec.zones`) */
let v6 = false;
/**
 * v7 (ADR-042): the purchased steel frame's finish is a choice (`frameColor`); the decor replaces
 * a drawn board of any thickness, not only 16 mm
 */
let v7 = false;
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

/** v7: the thickness of the drawn board (a milled TINARIO top is 19 mm) */
function drawnThickness(panels: Panel[], catalog: MaterialCatalog): number {
  const drawn = panels.map((p) => getMaterial(catalog, p.material)).find((m) => m?.kind === 'ldsp');
  return drawn?.thicknessMm ?? 16;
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
  const drawnMm = v7 ? drawnThickness(x.proto.panels, catalog) : 16;
  const decor = getMaterial(catalog, x.decor);
  if (!decor || decor.kind !== 'ldsp' || decor.thicknessMm !== drawnMm)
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

/**
 * v5: the body's board - the 16 mm LDSP most of the drawn parts are made of (by count; the
 * first one drawn on a tie)
 */
function bodyBoard(panels: Panel[], catalog: MaterialCatalog, thicknessMm: number) {
  const counts = new Map<string, number>();
  for (const p of panels) {
    const m = getMaterial(catalog, p.material);
    if (m?.kind === 'ldsp' && m.thicknessMm === thicknessMm)
      counts.set(p.material, (counts.get(p.material) ?? 0) + 1);
  }
  let best: string | undefined;
  for (const [id, n] of counts) if (best === undefined || n > counts.get(best)!) best = id;
  return best;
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

/** a shelf banded all round sits on 4 pins; one banded at the front only is screwed (4 confirmats) */
const onPins = (p: Panel) => Object.values(p.edges).every((e) => e.bandId);

/**
 * founder 2026-12-04 (bazis-param-v3): the hardware follows the boards the v3 rules add, from the
 * drawn counts: a handle a door leaf, 4 pins a shelf on pins, 4 confirmats a screwed shelf, the
 * post joined to the top and the bottom like a side (half the drawn connectors: the drawing joins
 * two sides at two ends), a pull-out hanger in each compartment.
 */
function hardwareV3(
  x: Wanted,
  panels: Panel[],
  perDrawer: Record<string, number>,
  posted: boolean,
  /**
   * v4: the hangers of the compartments' fills, when not the drawn ones: they replace the
   * drawing's hangers / rails (founder 2026-12-05: by the depth)
   */
  hangers?: BazisHardware[],
): BazisHardware[] {
  const kind = (ref: string) => hardwareV1.items.find((i) => i.id === ref)?.kind;
  const count = (list: Panel[], f: (p: Panel) => boolean) => list.filter(f).length;
  const shelves = (list: Panel[]) => list.filter((p) => p.role === 'shelf');
  const extraDrawers =
    count(panels, (p) => p.role === 'drawer_front') -
    count(x.proto.panels, (p) => p.role === 'drawer_front');
  const extraDoors =
    count(panels, (p) => p.role === 'door') - count(x.proto.panels, (p) => p.role === 'door');
  const extraPinned = count(shelves(panels), onPins) - count(shelves(x.proto.panels), onPins);
  const extraScrewed =
    count(shelves(panels), (p) => !onPins(p)) - count(shelves(x.proto.panels), (p) => !onPins(p));
  const hinges = panels
    .filter((p) => p.role === 'door')
    .reduce((n, door) => n + hingeCount(door.widthMm), 0);
  return x.proto.hardware
    .map(({ ref, qty }): BazisHardware => {
      switch (kind(ref)) {
        case 'hinge':
        case 'hinge_plate':
          return { ref, qty: hinges };
        case 'slide':
          return { ref, qty: count(panels, (p) => p.role === 'drawer_front') };
        case 'handle':
          return { ref, qty: qty + extraDrawers + extraDoors };
        case 'shelf_pin':
          return { ref, qty: Math.max(0, qty + 4 * extraPinned) };
        case 'screw':
          return {
            ref,
            qty: Math.max(0, qty + (perDrawer[ref] ?? 0) * extraDrawers + 4 * extraScrewed),
          };
        case 'connector':
          return { ref, qty: qty + (posted ? Math.round(qty / 2) : 0) };
        case 'hanger':
          return { ref, qty: hangers ? 0 : posted ? qty * 2 : qty };
        case 'rail':
        case 'rail_holder':
          return { ref, qty: hangers ? 0 : qty };
        default:
          return { ref, qty: qty + (perDrawer[ref] ?? 0) * extraDrawers };
      }
    })
    .concat(
      // v4: the fills' hangers instead of the drawing's, put in the refs' order
      hangers ?? [],
    )
    .filter((h) => h.qty > 0)
    .sort((a, b) => (!hangers ? 0 : a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0));
}

/** v3: the open shelves above a board spread evenly up to the top, one per pitch of height */
function layoutOpenShelves(panels: Panel[], spec: NonNullable<BazisParamSpec['openShelves']>) {
  const above = panels.find((p) => p.id === spec.above);
  const top = panels.find((p) => p.role === 'top');
  const group = panels.filter((p) => spec.ids.includes(p.id));
  if (!above || !top || group.length === 0) return panels;
  const tmpl = group[0]!;
  const y0 = extent(above, 1)[1];
  const y1 = extent(top, 1)[0];
  const t = tmpl.thicknessMm;
  const count = Math.max(1, Math.round((y1 - y0) / spec.pitchMm) - 1);
  const gap = (y1 - y0 - count * t) / (count + 1);
  const taken = new Set(panels.map((p) => p.id));
  let next = 1;
  const made = Array.from({ length: count }, (_, i) => {
    const s = copy(tmpl);
    if (spec.ids[i]) s.id = spec.ids[i];
    else {
      while (taken.has(`shelf-${next}`)) next++;
      s.id = `shelf-${next}`;
    }
    taken.add(s.id);
    s.position[1] = r1(y0 + (i + 1) * gap + i * t + t / 2);
    return s;
  });
  const at = panels.indexOf(tmpl);
  const rest = panels.filter((p) => !spec.ids.includes(p.id));
  rest.splice(Math.min(at, rest.length), 0, ...made);
  return rest;
}

/**
 * v3: one dividing post in the middle, from the bottom to the top (a copy of a side, set back to
 * the back panel's face like the combined cabinet's drawn post); every shelf it crosses is split
 * in two, each half keeping the drawn shelf's gap to the side. None when the model has a post.
 */
function addPost(panels: Panel[], width: number): boolean {
  // v4: the shelves' front (before they are split), the post's front behind the doors
  const shelfFront = Math.max(
    ...panels.filter((p) => p.role === 'shelf').map((p) => extent(p, 2)[1]),
  );
  if (panels.some((p) => p.role === 'partition')) return false;
  const side = panels.find((p) => p.role === 'side');
  if (!side) return false;
  const back = panels.find((p) => p.role === 'back');
  const post = copy(side);
  post.id = 'partition';
  post.role = 'partition';
  post.label = 'Stoyka';
  const t = extent(side, 0)[1] - extent(side, 0)[0];
  const lo = width / 2 - t / 2;
  const hi = width / 2 + t / 2;
  setExtent(post, 0, lo, hi);
  const front = v4 && Number.isFinite(shelfFront) ? shelfFront : extent(side, 2)[1];
  if (back) setExtent(post, 2, extent(back, 2)[1], front);
  const sides = panels.filter((p) => p.role === 'side').map((p) => extent(p, 0));
  const inner = (x: number, dir: 1 | -1) =>
    dir < 0
      ? Math.max(...sides.map(([, b]) => b).filter((b) => b <= x + 0.5))
      : Math.min(...sides.map(([a]) => a).filter((a) => a >= x - 0.5));
  const out: Panel[] = [];
  for (const p of panels) {
    const [a, b] = extent(p, 0);
    if (p.role !== 'shelf' || !(a < lo && b > hi)) {
      out.push(p);
      continue;
    }
    const left = copy(p);
    const right = copy(p);
    left.id = `${p.id}-left`;
    right.id = `${p.id}-right`;
    setExtent(left, 0, a, lo - (a - inner(a, -1)));
    setExtent(right, 0, hi + (inner(b, 1) - b), b);
    out.push(left, right);
  }
  // after the last side, where the combined cabinet's drawn post is
  const at = out.map((p) => p.role).lastIndexOf('side');
  out.splice(at + 1, 0, post);
  panels.length = 0;
  panels.push(...out);
  return true;
}

/** v3: a single door wider than the limit becomes two leaves with the drawn two doors' gap */
function splitDoor(panels: Panel[], max: number): Panel[] {
  const doors = panels.filter((p) => p.role === 'door');
  if (doors.length !== 1) return panels;
  const door = doors[0]!;
  const [a, b] = extent(door, 0);
  if (b - a <= max) return panels;
  const mid = (a + b) / 2;
  const one = copy(door);
  const two = copy(door);
  one.id = 'door-1';
  two.id = 'door-2';
  setExtent(one, 0, a, mid - DOOR_GAP / 2);
  setExtent(two, 0, mid + DOOR_GAP / 2, b);
  if (v4) {
    // like the office's two drawn doors: the left leaf hinged left, the right one right
    one.hingeSide = 'left';
    two.hingeSide = 'right';
    one.sectionIndex = 0;
    two.sectionIndex = 1;
    if (door.label) {
      one.label = door.label.replace('правая', 'левая');
      two.label = door.label.replace('левая', 'правая');
    }
  }
  const at = panels.indexOf(door);
  return [...panels.slice(0, at), one, two, ...panels.slice(at + 1)];
}

/** the fills a compartment may have (founder 2026-12-05) */
export const BAZIS_FILLS = ['long_hang', 'short_hang', 'shelves'] as const;
const HANGING = new Set<InteriorPreset>(['long_hang', 'short_hang']);
/** the pull-out hanger as the 3D shows it: 350 mm long, front to back, under the hat shelf */
const HANGER_DIAMETER = 20;
/** the rail across a deep compartment: oval 25, its axis this far under the shelf */
const RAIL_DIAMETER = 25;
const RAIL_DROP = 50;
const HANGER_DROP = 40;
/** founder 2026-12-05 ("vishalka noto'g'ri"): its front end this far behind the shelf's front */
const HANGER_FRONT = 20;

/** the model's own shelves the fills are made of (copies; places and lengths set per fill) */
interface ShelfKinds {
  fixed: Panel;
  removable: Panel;
  hat: Panel;
}

function shelfKinds(panels: Panel[], spec: BazisInteriorSpec): ShelfKinds | null {
  const shelves = panels.filter((p) => p.role === 'shelf');
  const fixed = shelves.find((p) => !onPins(p)) ?? shelves[0];
  if (!fixed) return null;
  const removable = shelves.find(onPins) ?? fixed;
  const hat = shelves.find((p) => p.id === spec.hatShelf) ?? fixed;
  return { fixed: copy(fixed), removable: copy(removable), hat: copy(hat) };
}

/** the compartments left to right: between the inner faces of the sides and the posts */
function compartmentsOf(panels: Panel[]): [number, number][] {
  const walls = panels
    .filter((p) => p.role === 'side' || p.role === 'partition')
    .map((p) => extent(p, 0))
    .sort((a, b) => a[0] - b[0]);
  const out: [number, number][] = [];
  for (let i = 0; i + 1 < walls.length; i++) out.push([walls[i]![1], walls[i + 1]![0]]);
  return out;
}

interface Interior {
  panels: Panel[];
  rails: Rail[];
  sections: Section[];
  /** the hangers / rails / holders the fills need (a pull-out hanger or a rail each) */
  hangers: BazisHardware[];
  /** a fill was laid out (not the drawn one) */
  changed: boolean;
}

/**
 * v4 (founder 2026-12-05): each compartment gets the fill the customer chose. The drawn fill keeps
 * the drawn (stretched, split) boards; another one is laid out from the model's own shelves:
 * long clothes - a hat shelf under the top and a bottom shelf (the garderob's places), a pull-out
 * hanger; short clothes - the hat shelf, a fixed shelf in the middle, shelves on pins under it;
 * shelves - `shelves` shelves spread evenly (the office's rule).
 */
function layoutInterior(
  panels: Panel[],
  spec: BazisInteriorSpec,
  kinds: ShelfKinds,
  params: Params,
  shelfCount: number,
  /** the drawing has a hanger (or is the drawn height): else a hanging fill is laid out */
  drawnHanger: boolean,
  /** the cabinet's depth: the hanger follows it */
  depthMm: number,
): Interior {
  const bottom = panels.find((p) => p.role === 'bottom');
  const top = panels.find((p) => p.role === 'top');
  const comps = compartmentsOf(panels);
  if (!bottom || !top || comps.length === 0)
    return { panels, rails: [], sections: [], hangers: [], changed: false };
  const y0 = extent(bottom, 1)[1];
  const y1 = extent(top, 1)[0];
  const inside = (p: Panel, [a, b]: [number, number]) => {
    const c = p.position[0]!;
    return p.role === 'shelf' && c > a && c < b;
  };
  let out = panels;
  const rails: Rail[] = [];
  const sections: Section[] = [];
  const items = new Map<string, number>();
  const add = (ref: string, qty: number) => items.set(ref, r1((items.get(ref) ?? 0) + qty));
  let changed = false;
  comps.forEach((comp, i) => {
    const [a, b] = comp;
    const drawn = spec.drawn[comps.length === spec.drawn.length ? i : 0] ?? spec.drawn[0]!;
    const chosen = params[`interior${i + 1}`];
    const fill = (
      BAZIS_FILLS.includes(chosen as (typeof BAZIS_FILLS)[number]) ? chosen : drawn
    ) as InteriorPreset;
    const place = (kind: Panel, id: string, yTop: number) => {
      const s = copy(kind);
      s.id = id;
      setExtent(s, 0, a, b);
      s.position[1] = r1(yTop - s.thicknessMm / 2);
      return s;
    };
    const spread = (kind: Panel, from: number, to: number, n: number, prefix: string) => {
      const t = kind.thicknessMm;
      const gap = (to - from - n * t) / (n + 1);
      return Array.from({ length: n }, (_, k) =>
        place(kind, `${prefix}-${k + 1}`, from + (k + 1) * gap + (k + 1) * t),
      );
    };
    // a drawing with no hanger (the 140 cm garderob, the 150-170 ones are made from) gets a
    // hanging fill laid out: the hat shelf and the hanger, not a rail under the bottom shelf
    const asDrawn = fill === drawn && (drawnHanger || !HANGING.has(fill));
    if (!asDrawn) {
      changed = true;
      const at = out.findIndex((p) => inside(p, comp));
      const made: Panel[] = [];
      const c = `c${i + 1}-shelf`;
      const hatTop = y1 - spec.hatGapMm;
      if (fill === 'shelves') made.push(...spread(kinds.removable, y0, y1, shelfCount, c));
      else {
        if (fill === 'long_hang') made.push(place(kinds.fixed, `${c}-1`, y0 + spec.bottomShelfMm));
        else {
          const midTop = r1(y0 + (y1 - y0) / 2);
          const mid = place(kinds.fixed, `${c}-mid`, midTop);
          const below = extent(mid, 1)[0];
          const n = Math.max(1, Math.round((below - y0) / spec.pitchMm) - 1);
          made.push(...spread(kinds.removable, y0, below, n, c), mid);
        }
        made.push(place(kinds.hat, `${c}-hat`, hatTop));
      }
      const rest = out.filter((p) => !inside(p, comp));
      const where = at < 0 ? rest.findIndex((p) => p.role === 'door') : at;
      rest.splice(where < 0 ? rest.length : Math.min(where, rest.length), 0, ...made);
      out = rest;
    }
    const shelves = out
      .filter((p) => inside(p, comp))
      .sort((p, q) => p.position[1]! - q.position[1]!);
    const summary: ShelfSummary[] = shelves.map((p) => ({
      id: p.id,
      yMm: r1(extent(p, 1)[0]),
      kind: onPins(p) ? 'removable' : 'fixed',
      lengthMm: p.lengthMm,
      depthMm: p.widthMm,
    }));
    const hanging = HANGING.has(fill);
    const top = shelves.at(-1);
    // the hanger hangs under a shelf in the upper half only
    // v6 (CYBER's low garderob): a hanging compartment drawn with no shelf hangs under the top
    const hat =
      top && extent(top, 1)[0] > (y0 + y1) / 2
        ? top
        : v6 && hanging
          ? out.find((p) => p.role === 'top')
          : undefined;
    const railList: Rail[] = [];
    if (hanging && hat) {
      const [z0, z1] = extent(hat, 2);
      const under = extent(hat, 1)[0];
      let rail: Rail;
      if (depthMm >= spec.rail.fromDepthMm) {
        // 55 / 60 cm: a rail across the compartment, side to side, on two holders
        const length = r1(b - a);
        add(spec.rail.ref, length / 1000);
        add(spec.rail.holder, 2);
        rail = {
          id: `rail-${i + 1}`,
          sectionIndex: i,
          lengthMm: length,
          diameterMm: RAIL_DIAMETER,
          position: [r1((a + b) / 2), r1(under - RAIL_DROP), r1((z0 + z1) / 2)],
          axis: 'x',
        };
      } else {
        // 40 / 45 / 50 cm: the longest pull-out hanger the shelf takes, pulled out to the front
        const fits = spec.pullOuts.filter((h) => h.lengthMm <= z1 - z0 - HANGER_FRONT / 2);
        const hanger = fits.at(-1) ?? spec.pullOuts[0]!;
        const length = hanger.lengthMm;
        add(hanger.ref, 1);
        rail = {
          id: `hanger-${i + 1}`,
          sectionIndex: i,
          lengthMm: length,
          diameterMm: HANGER_DIAMETER,
          // its front end near the shelf's front, not in the middle
          position: [
            r1((a + b) / 2),
            r1(under - HANGER_DROP),
            r1(Math.max(z0 + length / 2, z1 - HANGER_FRONT - length / 2)),
          ],
          axis: 'z',
        };
      }
      railList.push(rail);
      rails.push(rail);
    }
    const doors = out.filter((p) => {
      if (p.role !== 'door') return false;
      const [da, db] = extent(p, 0);
      return Math.min(db, b) - Math.max(da, a) > (b - a) / 2 || (da >= a - 1 && db <= b + 1);
    });
    const below = shelves.filter((p) => hat && p !== hat).at(-1);
    sections.push({
      index: i,
      innerWidthMm: r1(b - a),
      innerHeightMm: r1(y1 - y0),
      innerDepthMm: shelves[0]?.widthMm ?? kinds.fixed.widthMm,
      xStartMm: r1(a),
      doorType:
        doors.length === 0
          ? 'none'
          : doors.length > 1
            ? 'double'
            : doors[0]!.hingeSide === 'right'
              ? 'single_right'
              : 'single_left',
      preset: fill,
      presetSource: fill === drawn ? 'auto' : 'chosen',
      shelves: summary,
      rails: railList.map((r) => ({
        id: r.id,
        axisYMm: r.position[1],
        lengthMm: r.lengthMm,
        diameterMm: r.diameterMm,
        zMm: r.position[2],
      })),
      drawers: [],
      clearHangingHeightMm:
        railList[0] !== undefined
          ? r1(railList[0].position[1] - (below ? extent(below, 1)[1] : y0))
          : null,
    });
  });
  const hangers = [...items].map(([ref, qty]) => ({ ref, qty }));
  return { panels: out, rails, sections, hangers, changed };
}

/**
 * v4: the fills' hangers replace the drawing's once a fill was laid out or they differ from what
 * the drawing has (another depth: a longer pull-out or a rail); else the drawn hardware stays
 */
function hangersChanged(x: Wanted, interior: Interior, posted: boolean): boolean {
  if (interior.changed) return true;
  const kind = (ref: string) => hardwareV1.items.find((i) => i.id === ref)?.kind;
  const key = (list: BazisHardware[]) =>
    JSON.stringify([...list].sort((a, b) => (a.ref < b.ref ? -1 : a.ref > b.ref ? 1 : 0)));
  const drawn = x.proto.hardware
    .filter((h) => ['hanger', 'rail', 'rail_holder'].includes(kind(h.ref) ?? ''))
    .map((h) => ({ ref: h.ref, qty: kind(h.ref) === 'hanger' && posted ? h.qty * 2 : h.qty }));
  return key(drawn) !== key(interior.hangers);
}

/**
 * v6 (CYBER, founder 2026-12-21): each zone's columns take the chosen shelf count. A column is the
 * drawn shelves of the zone with one x extent; another count replaces them with copies of its
 * lowest one, spread evenly between the zone's faces (ids: the drawn ones first, then new).
 */
function layoutZones(panels: Panel[], zones: BazisShelfZone[], params: Params): Panel[] {
  let out = panels;
  for (const zone of zones) {
    const want = params[zone.key];
    if (want === undefined) continue;
    const count = Number(want);
    const board = (id: string) =>
      out.find((p) => (id === 'bottom' || id === 'top' ? p.role === id : p.id === id));
    const from = board(zone.from);
    const to = board(zone.to);
    if (!from || !to) continue;
    const y0 = extent(from, 1)[1];
    const y1 = extent(to, 1)[0];
    const columns = new Map<string, Panel[]>();
    for (const p of out.filter((q) => zone.ids.includes(q.id))) {
      const [a, b] = extent(p, 0);
      const k = `${Math.round(a)}:${Math.round(b)}`;
      columns.set(k, [...(columns.get(k) ?? []), p]);
    }
    const taken = new Set(out.map((p) => p.id));
    let n = 1;
    const freeId = () => {
      while (taken.has(`${zone.key}-${n}`)) n++;
      taken.add(`${zone.key}-${n}`);
      return `${zone.key}-${n}`;
    };
    for (const column of columns.values()) {
      if (column.length === count) continue;
      const sorted = [...column].sort((p, q) => p.position[1]! - q.position[1]!);
      const kind = sorted[0]!;
      const t = kind.thicknessMm;
      const gap = (y1 - y0 - count * t) / (count + 1);
      const made = Array.from({ length: count }, (_, i) => {
        const s = copy(kind);
        s.id = sorted[i]?.id ?? freeId();
        s.position[1] = r1(y0 + (i + 1) * gap + i * t + t / 2);
        return s;
      });
      const at = out.indexOf(kind);
      const rest = out.filter((p) => !column.includes(p));
      rest.splice(Math.min(at, rest.length), 0, ...made);
      out = rest;
    }
  }
  return out;
}

/** the gap between two door leaves as Dafna draws it (the office cabinets) */
const DOOR_GAP = 4;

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
  const resolvedParams = resolveParams(template, migrateV1(params)).params;
  const x = wanted(template, resolvedParams);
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
  if (v6 && spec.zones) panels = layoutZones(panels, spec.zones, resolvedParams);
  const protoDrawers = x.proto.panels.filter((p) => p.role === 'drawer_front').length;
  if (spec.drawers && x.drawers !== protoDrawers) panels = layoutDrawers(panels, x.drawers);
  // founder 2026-12-04 (v3): the open shelves, the post (from 80 cm; 5.0.0: 90), a door <= 60 cm
  let posted = false;
  let interior: Interior | null = null;
  if (v3) {
    // v4: the shelves the compartments' fills are made of, before the post splits them
    const kinds = v4 && spec.interior ? shelfKinds(panels, spec.interior) : null;
    if (spec.openShelves) panels = layoutOpenShelves(panels, spec.openShelves);
    if (spec.post && x.w >= spec.post.fromWidthMm) posted = addPost(panels, x.w);
    if (spec.doorMaxMm) panels = splitDoor(panels, spec.doorMaxMm);
    if (kinds && spec.interior) {
      // the drawn height itself stays exactly the drawing (the 140 garderob: a box, no hanger)
      const drawnHanger =
        x.h === x.proto.heightMm ||
        x.proto.hardware.some(
          (h) => hardwareV1.items.find((i) => i.id === h.ref)?.kind === 'hanger',
        );
      interior = layoutInterior(
        panels,
        spec.interior,
        kinds,
        resolvedParams,
        x.shelves,
        drawnHanger,
        x.d,
      );
      panels = interior.panels;
    }
  }

  // the decor: every 16 mm LDSP part takes it (Kashemir keeps each model's own drawn board)
  const decor = getMaterial(catalog, x.decor)!;
  const kashemir = getMaterial(catalog, KASHEMIR_BOARD)?.decorName;
  if (v5) {
    const body = bodyBoard(x.proto.panels, catalog, decor.thicknessMm);
    if (body && decor.id !== body)
      for (const p of panels) {
        if (p.material !== body) continue;
        p.material = decor.id;
        for (const e of Object.values(p.edges))
          if (e.bandId) e.bandId = bandFor(e.bandId, decor.id);
      }
  } else if (decor.decorName !== kashemir) {
    for (const p of panels) {
      const m = getMaterial(catalog, p.material);
      if (m?.kind !== 'ldsp' || m.thicknessMm !== decor.thicknessMm) continue;
      p.material = decor.id;
      for (const e of Object.values(p.edges)) if (e.bandId) e.bandId = bandFor(e.bandId, decor.id);
    }
  }

  if (v7 && resolvedParams.frameColor !== undefined)
    for (const p of panels) if (p.role === 'frame') p.material = String(resolvedParams.frameColor);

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
    rails: interior?.rails ?? [],
    sections: interior?.sections ?? [],
    issues,
    dimensions,
    hardware: v3
      ? hardwareV3(
          x,
          panels,
          spec.drawers?.perDrawer ?? {},
          posted,
          interior && hangersChanged(x, interior, posted) ? interior.hangers : undefined,
        )
      : hardwareFor(x, panels, spec.drawers?.perDrawer ?? {}, group),
  };
}

/**
 * the generator with its rounding (see `scale`), from v3 the founder's 2026-12-04 rules, from v4
 * the post inside (2026-12-05)
 */
const withScale =
  (
    s: number,
    rules = false,
    postInside = false,
    twoColour = false,
    shelfZones = false,
    frameColour = false,
  ) =>
  (template: Template, params: unknown, catalog: MaterialCatalog): GenerateResult => {
    const was = [scale, exact, v3, v4, v5, v6, v7] as const;
    scale = s;
    exact = s !== 10;
    v3 = rules;
    v4 = postInside;
    v5 = twoColour;
    v6 = shelfZones;
    v7 = frameColour;
    try {
      return generateParam(template, params, catalog);
    } finally {
      [scale, exact, v3, v4, v5, v6, v7] = was;
    }
  };

registerGenerator('bazis-param-v1', { validate: validateParam, generate: withScale(10) });
registerGenerator('bazis-param-v2', { validate: validateParam, generate: withScale(1000) });
registerGenerator('bazis-param-v3', { validate: validateParam, generate: withScale(1000, true) });
registerGenerator('bazis-param-v4', {
  validate: validateParam,
  generate: withScale(1000, true, true),
});
registerGenerator('bazis-param-v5', {
  validate: validateParam,
  generate: withScale(1000, true, true, true),
});
registerGenerator('bazis-param-v6', {
  validate: validateParam,
  generate: withScale(1000, true, true, true, true),
});
/** v7 also checks that the frame's finish is a metal of the catalogue */
registerGenerator(BAZIS_PARAM_GENERATOR, {
  validate: (params, template, catalog) => {
    v7 = true;
    let issues: Issue[];
    try {
      issues = validateParam(params, template, catalog);
    } finally {
      v7 = false;
    }
    if (issues.some((i) => i.severity === 'error')) return issues;
    const frame = resolveParams(template, migrateV1(params)).params.frameColor;
    if (frame !== undefined && getMaterial(catalog, frame)?.kind !== 'metal')
      issues.push(
        makeIssue('MATERIAL_UNKNOWN', 'error', 'frameColor', { material: String(frame) }),
      );
    return issues;
  },
  generate: withScale(1000, true, true, true, true, true),
});
