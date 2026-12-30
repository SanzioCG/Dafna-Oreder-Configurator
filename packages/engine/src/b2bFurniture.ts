import { hardwareV1, hingesForDoor, type HardwareCatalog, type HardwareItem } from './bom.js';
import { allMaterials, getMaterial } from './catalog.js';
import { ROT_FLAT, ROT_FRONT, ROT_SIDE, metalBox, part } from './parts.js';
import type { BazisHardware, GenerateResult, Panel, PanelRole, Rail } from './types.js';

/**
 * ADR-048 (founder 2026-12-25: B2B must be wider than the configurator): furniture the B2B staff
 * build themselves, in free sizes, for a customer's request. Not templates of the site: nobody
 * orders these on the kiosk, so the freeze rule (ADR-011) does not cover them. The picture
 * studio (tools/render) draws the same parts (apps/web/src/b2b/picture.ts). The construction is Claude's, from the pictures of a real offer; the
 * workshop has not confirmed it, so this gives a cost, never a cutting list.
 */
export type B2bShape = 'metal' | 'pedestal' | 'cabinet' | 'manager';
export type B2bDoors = 'none' | 'full' | 'lower';

/** one compartment of a cabinet, left to right */
export interface B2bSection {
  shelves: number;
  drawers: number;
  rail: boolean;
}

export interface B2bPiece {
  model: string;
  width: number;
  depth: number;
  height: number;
  /** board ids of the catalogue: the body, the fronts, the work top */
  body: string;
  front: string;
  top: string;
  /** metal frame: boards hung between the legs */
  panels: boolean;
  /** pedestal: drawers one over the other */
  drawers: number;
  /** pedestal: on castors, else on feet */
  castors: boolean;
  /** cabinet */
  doors: B2bDoors;
  sections: B2bSection[];
}

type Range = readonly [min: number, max: number];
export interface B2bModel {
  id: string;
  name: string;
  shape: B2bShape;
  /** the product type of the price list's services */
  productType: 'desk' | 'pedestal' | 'wardrobe';
  width: Range;
  depth: Range;
  height: Range;
  start: Omit<B2bPiece, 'model'>;
}

const SONOMA = 'ldsp_oak_sonoma_16';
const SONOMA_TOP = 'ldsp_oak_sonoma_light_22';
const base = {
  body: SONOMA,
  front: SONOMA,
  top: SONOMA_TOP,
  panels: false,
  drawers: 0,
  castors: false,
  doors: 'none' as B2bDoors,
  sections: [] as B2bSection[],
};
const shelves = (n: number): B2bSection => ({ shelves: n, drawers: 0, rail: false });

export const B2B_MODELS: readonly B2bModel[] = [
  {
    id: 'b2b-loft-desk',
    name: 'Ish stoli, metall karkas',
    shape: 'metal',
    productType: 'desk',
    width: [900, 2000],
    depth: [500, 900],
    height: [700, 800],
    start: { ...base, width: 1400, depth: 700, height: 760, panels: true },
  },
  {
    id: 'b2b-pedestal',
    name: 'Tumba, tortmali',
    shape: 'pedestal',
    productType: 'pedestal',
    width: [350, 600],
    depth: [400, 650],
    height: [450, 750],
    start: { ...base, width: 430, depth: 550, height: 500, drawers: 3, castors: true },
  },
  {
    id: 'b2b-wardrobe',
    name: 'Garderob shkafi',
    shape: 'cabinet',
    productType: 'wardrobe',
    width: [400, 2400],
    depth: [400, 650],
    height: [1600, 2400],
    start: {
      ...base,
      width: 900,
      depth: 550,
      height: 1860,
      doors: 'full',
      sections: [{ shelves: 1, drawers: 0, rail: true }],
    },
  },
  {
    id: 'b2b-office-cabinet',
    name: 'Ofis shkafi, usti ochiq',
    shape: 'cabinet',
    productType: 'wardrobe',
    width: [400, 2400],
    depth: [400, 600],
    height: [1500, 2400],
    start: {
      ...base,
      width: 900,
      depth: 520,
      height: 2000,
      doors: 'lower',
      sections: [shelves(2), shelves(2)],
    },
  },
  {
    id: 'b2b-shelving',
    name: 'Ochiq stellaj',
    shape: 'cabinet',
    productType: 'wardrobe',
    width: [400, 2400],
    depth: [250, 600],
    height: [600, 2400],
    start: { ...base, width: 800, depth: 350, height: 1800, sections: [shelves(4)] },
  },
  {
    id: 'b2b-reze',
    name: 'Rahbar stoli REZE',
    shape: 'manager',
    productType: 'desk',
    width: [1600, 2400],
    depth: [700, 1000],
    height: [720, 800],
    start: { ...base, width: 1900, depth: 900, height: 750, front: 'ldsp_kashemir_5981_16' },
  },
  {
    id: 'b2b-coffee-table',
    name: 'Jurnal stoli, metall karkas',
    shape: 'metal',
    productType: 'desk',
    width: [600, 1400],
    depth: [400, 800],
    height: [350, 600],
    start: { ...base, width: 1000, depth: 500, height: 550 },
  },
];
export const b2bModel = (id: string): B2bModel | undefined => B2B_MODELS.find((m) => m.id === id);
export const newB2bPiece = (id: string): B2bPiece => {
  const m = b2bModel(id)!;
  return { model: id, ...m.start, sections: m.start.sections.map((s) => ({ ...s })) };
};

export const MAX_B2B_SECTIONS = 5;
export const MAX_B2B_SHELVES = 8;
export const MAX_B2B_DRAWERS = 6;

/** What the metal frame and the small parts are, for the price: no price of their own yet. */
const own = (id: string, kind: string, unit: HardwareItem['unit']): HardwareItem => ({
  id,
  kind,
  unit,
  brand: '',
  nameKey: id,
  softClose: false,
  unconfirmed: true,
});
export const B2B_HARDWARE: readonly HardwareItem[] = [
  own('b2b_tube_30', 'tube', 'm'),
  own('b2b_lock', 'lock', 'pcs'),
  own('b2b_grommet', 'grommet', 'pcs'),
];
export const b2bHardware: HardwareCatalog = {
  ...hardwareV1,
  items: [...hardwareV1.items, ...B2B_HARDWARE],
};

const TUBE = 30;
const HDF = 'hdf_white_3';
const HDF_T = 3;
/** a shelf of a 16 mm board bends when it is longer */
export const LONGEST_SHELF = 900;
const THIN = { bandId: 'b2b_edge_0_4_19', thicknessMm: 0.4 };
const THICK = { bandId: 'b2b_edge_1_19', thicknessMm: 1 };
type Span = [from: number, to: number];

/** Collects the parts; every board is given by the space it fills. */
class Build {
  panels: Panel[] = [];
  rails: Rail[] = [];
  private readonly count = new Map<string, number>();
  constructor(private readonly thickness: (material: string) => number) {}

  t(material: string) {
    return this.thickness(material);
  }
  hw(ref: string, qty: number) {
    if (qty > 0) this.count.set(ref, (this.count.get(ref) ?? 0) + qty);
  }
  get hardware(): BazisHardware[] {
    return [...this.count].map(([ref, qty]) => ({ ref, qty: Math.round(qty * 1000) / 1000 }));
  }
  board(
    id: string,
    role: PanelRole,
    material: string,
    x: Span,
    y: Span,
    z: Span,
    banding: 'all' | 'front' | 'none' = 'front',
    extra?: Partial<Panel>,
  ) {
    const [w, h, d] = [x, y, z].map(([a, b]) => b - a) as [number, number, number];
    const thin = Math.min(w, h, d);
    const flat = thin === h;
    const side = !flat && thin === w;
    this.panels.push(
      part({
        id,
        role,
        lengthMm: side ? h : w,
        widthMm: flat || side ? d : h,
        thicknessMm: thin,
        material,
        position: [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2],
        rotation: flat ? ROT_FLAT : side ? ROT_SIDE : ROT_FRONT,
        banding,
        band: banding === 'all' ? THICK : THIN,
        grain: material !== HDF,
        extra,
      }),
    );
  }
  metal(id: string, x: Span, y: Span, z: Span) {
    const size = [x, y, z].map(([a, b]) => b - a) as [number, number, number];
    this.panels.push(
      metalBox(id, 'metal_black', size, [(x[0] + x[1]) / 2, (y[0] + y[1]) / 2, (z[0] + z[1]) / 2]),
    );
  }
  /** a square tube, counted by the metre */
  tube(id: string, x: Span, y: Span, z: Span) {
    this.metal(id, x, y, z);
    this.hw('b2b_tube_30', Math.max(x[1] - x[0], y[1] - y[0], z[1] - z[0]) / 1000);
  }
  /** four feet or castors under a body */
  stand(kind: 'foot' | 'castor', w: number, d: number, low: number) {
    const r = kind === 'castor' ? 24 : 18;
    [r + 24, w - r - 24].forEach((x, i) =>
      [r + 24, d - r - 40].forEach((z, j) =>
        this.metal(`${kind}-${i * 2 + j + 1}`, [x - r, x + r], [0, low], [z - r, z + r]),
      ),
    );
    this.hw(kind === 'castor' ? 'castor_standard' : 'foot_bingo_20', 4);
  }
  door(id: string, material: string, x: Span, y: Span, z: Span, left: boolean, inner: boolean) {
    this.board(id, 'door', material, x, y, z, 'all', {
      hingeSide: left ? 'left' : 'right',
      hingeMount: inner ? 'half_overlay' : 'full_overlay',
    });
    const n = hingesForDoor(this.panels.at(-1)!);
    this.hw(inner ? 'hinge_samet_master_8' : 'hinge_samet_master_0', n);
    this.hw('plate_samet_5', n);
    this.hw('handle_rim_160', 1);
  }
  /** a drawer: its front, and the box behind it between `x` and up to `back` */
  drawer(
    id: string,
    body: string,
    front: string,
    face: { x: Span; y: Span; z: Span },
    x: Span,
    back: number,
  ) {
    const t = this.t(body);
    this.board(`${id}-front`, 'drawer_front', front, face.x, face.y, face.z, 'all');
    const slide = Math.max(250, Math.min(500, Math.floor((face.z[0] - back - 10) / 50) * 50));
    const z: Span = [face.z[0] - slide, face.z[0]];
    const high = Math.max(60, Math.min(face.y[1] - face.y[0] - 45, 200));
    const y: Span = [face.y[0] + 22, face.y[0] + 22 + high];
    // 13 mm on each side for the slides
    const [x0, x1] = [x[0] + 13, x[1] - 13];
    this.board(`${id}-left`, 'drawer_side', body, [x0, x0 + t], y, z);
    this.board(`${id}-right`, 'drawer_side', body, [x1 - t, x1], y, z);
    this.board(`${id}-rear`, 'drawer_back', body, [x0 + t, x1 - t], y, [z[0], z[0] + t]);
    this.board(`${id}-inner`, 'drawer_back', body, [x0 + t, x1 - t], y, [z[1] - t, z[1]]);
    this.board(`${id}-bottom`, 'drawer_bottom', HDF, [x0, x1], [y[0] - HDF_T, y[0]], z, 'none');
    this.hw('slide_samet_so_ball', 1);
    this.hw('handle_rim_160', 1);
  }
}

function metalTable(b: Build, p: B2bPiece) {
  const { width: w, depth: d, height: h } = p;
  const tt = b.t(p.top);
  const under = h - tt;
  const foot = 5;
  b.board('worktop', 'worktop', p.top, [0, w], [under, h], [0, d], 'all');
  const z: Span = [10, d - 10];
  const apron = Math.min(300, under - 350);
  for (const [side, x0] of [
    ['left', 10],
    ['right', w - 10 - TUBE],
  ] as const) {
    const x: Span = [x0, x0 + TUBE];
    const bar = (id: string, y: number) =>
      b.tube(`tube-${id}-${side}`, x, [y, y + TUBE], [z[0] + TUBE, z[1] - TUBE]);
    b.tube(`tube-post-back-${side}`, x, [foot, under], [z[0], z[0] + TUBE]);
    b.tube(`tube-post-front-${side}`, x, [foot, under], [z[1] - TUBE, z[1]]);
    bar('low', foot);
    bar('high', under - TUBE);
    if (p.panels) {
      const t = b.t(p.body);
      const middle = x0 + TUBE / 2;
      bar('apron', under - apron - TUBE);
      b.board(
        `panel-${side}`,
        'side',
        p.body,
        [middle - t / 2, middle + t / 2],
        [under - apron, under - TUBE],
        [z[0] + TUBE, z[1] - TUBE],
        'none',
        { grainDirection: 'width' },
      );
    }
  }
  const x: Span = [10 + TUBE, w - 10 - TUBE];
  b.tube('tube-long-back', x, [under - TUBE, under], [z[0], z[0] + TUBE]);
  b.tube('tube-long-front', x, [under - TUBE, under], [z[1] - TUBE, z[1]]);
  if (p.panels) {
    const t = b.t(p.body);
    b.tube('tube-long-apron', x, [under - apron - TUBE, under - apron], [z[0], z[0] + TUBE]);
    b.board('modesty', 'modesty', p.body, x, [under - apron, under - TUBE], [17, 17 + t], 'none');
    b.hw('b2b_grommet', 2);
  }
  b.hw('glide_white_5', 4);
}

function pedestal(b: Build, p: B2bPiece) {
  const { width: w, depth: d, height: h } = p;
  const t = b.t(p.body);
  const tf = b.t(p.front);
  const low = p.castors ? 62 : 20;
  const face = d - tf;
  b.board('top', 'top', p.body, [0, w], [h - t, h], [0, d], 'all');
  b.board('bottom', 'bottom', p.body, [t, w - t], [low, low + t], [0, face - 2]);
  b.board('side-left', 'side', p.body, [0, t], [low, h - t], [0, face - 2]);
  b.board('side-right', 'side', p.body, [w - t, w], [low, h - t], [0, face - 2]);
  b.board('back', 'back', p.body, [t, w - t], [low + t, h - t], [0, t], 'none');
  const gap = 3;
  const each = (h - t - low - gap * p.drawers) / p.drawers;
  for (let i = 0; i < p.drawers; i++) {
    const y = low + i * (each + gap);
    b.drawer(
      `s1-drawer-${i + 1}`,
      p.body,
      p.front,
      { x: [1, w - 1], y: [y, y + each], z: [face, d] },
      [t, w - t],
      t,
    );
  }
  b.hw('b2b_lock', 1);
  b.stand(p.castors ? 'castor' : 'foot', w, d, low);
}

/** the height of an office cabinet's closed lower part, and how much it is deeper */
const LOWER = 650;
const STEP = 120;
const DRAWER_H = 180;

function cabinet(b: Build, p: B2bPiece) {
  const { width: w, depth: d, height: h, sections } = p;
  const t = b.t(p.body);
  const tf = b.t(p.front);
  const n = sections.length;
  const lower = p.doors === 'lower';
  const low = 20;
  /** the carcass stops behind the doors */
  const inner = p.doors === 'none' ? d : d - tf - 2;
  const wide = (w - (n + 1) * t) / n;
  const at = (i: number): Span => [t + i * (wide + t), t + i * (wide + t) + wide];

  /** a box open at the front: sides, partitions, bottom / top are the caller's */
  const walls = (id: string, y: Span, z: number) => {
    b.board(`side-left${id}`, 'side', p.body, [0, t], y, [HDF_T, z]);
    b.board(`side-right${id}`, 'side', p.body, [w - t, w], y, [HDF_T, z]);
    b.board(`back${id}`, 'back', HDF, [1, w - 1], y, [0, HDF_T], 'none');
  };
  const partitions = (id: string, y: Span, z: number) => {
    for (let i = 1; i < n; i++)
      b.board(`partition${id}-${i}`, 'partition', p.body, [at(i)[0] - t, at(i)[0]], y, [HDF_T, z]);
  };
  const spread = (id: string, i: number, count: number, y: Span, z: number) => {
    const each = (y[1] - y[0] - count * t) / (count + 1);
    for (let k = 0; k < count; k++) {
      const y0 = y[0] + (k + 1) * each + k * t;
      b.board(
        `shelf${id}-${i + 1}-${k + 1}`,
        'shelf',
        p.body,
        at(i),
        [y0, y0 + t],
        [HDF_T, z - 10],
      );
    }
  };
  const doors = (y: Span) =>
    sections.forEach((_, i) => {
      // a leaf ends in the middle of the partition it shares with its neighbour
      const x0 = i === 0 ? 1 : at(i)[0] - t / 2 + 1.5;
      const x1 = i === n - 1 ? w - 1 : at(i)[1] + t / 2 - 1.5;
      const two = x1 - x0 > 600;
      const mid = (x0 + x1) / 2;
      const left = two || i < n / 2;
      const z: Span = [d - tf, d];
      const id = `door-${i + 1}`;
      const onPost = (isLeft: boolean) => (isLeft ? i > 0 : i < n - 1);
      if (two) {
        b.door(`${id}-l`, p.front, [x0, mid - 1.5], y, z, true, onPost(true));
        b.door(`${id}-r`, p.front, [mid + 1.5, x1], y, z, false, onPost(false));
      } else b.door(id, p.front, [x0, x1], y, z, left, onPost(left));
    });

  b.board('bottom', 'bottom', p.body, [t, w - t], [low, low + t], [HDF_T, inner]);
  b.stand('foot', w, inner, low);
  if (lower) {
    const upper = d - STEP;
    const inside: Span = [low + t, LOWER - t];
    walls('', [low, LOWER - t], inner);
    partitions('', inside, inner);
    b.board('middle', 'top', p.body, [0, w], [LOWER - t, LOWER], [0, d], 'all');
    walls('-up', [LOWER, h - t], upper);
    partitions('-up', [LOWER, h - t], upper);
    b.board('top', 'top', p.body, [0, w], [h - t, h], [0, upper], 'all');
    sections.forEach((s, i) => {
      spread('-low', i, 1, inside, inner);
      spread('-up', i, s.shelves, [LOWER, h - t], upper);
    });
    doors([low + 2, LOWER - t - 2]);
    return;
  }
  walls('', [low, h - t], inner);
  partitions('', [low + t, h - t], inner);
  b.board('top', 'top', p.body, [0, w], [h - t, h], [0, d], 'all');
  sections.forEach((s, i) => {
    const x = at(i);
    let from = low + t;
    const to = h - t;
    for (let k = 0; k < s.drawers; k++) {
      const y: Span = [from + 3, from + DRAWER_H];
      // behind a door the drawers stand back from it
      const z1 = p.doors === 'full' ? inner - 30 : inner;
      b.drawer(
        `s${i + 1}-drawer-${k + 1}`,
        p.body,
        p.front,
        { x: [x[0] + 3, x[1] - 3], y, z: [z1 - tf, z1] },
        x,
        HDF_T,
      );
      from += DRAWER_H;
    }
    if (s.drawers > 0) {
      b.board(`shelf-over-${i + 1}`, 'shelf', p.body, x, [from + 3, from + 3 + t], [HDF_T, inner]);
      from += 3 + t;
    }
    if (!s.rail) return spread('', i, s.shelves, [from, to], inner);
    // clothes: the first shelf goes over the rail (hats), the others under the clothes
    let hang = to;
    if (s.shelves > 0) {
      hang = to - 250 - t;
      b.board(`shelf-hat-${i + 1}`, 'shelf', p.body, x, [hang, hang + t], [HDF_T, inner - 10]);
    }
    for (let k = 1; k < s.shelves; k++) {
      const y0 = from + k * 300;
      b.board(`shelf-${i + 1}-${k}`, 'shelf', p.body, x, [y0, y0 + t], [HDF_T, inner - 10]);
    }
    b.rails.push({
      id: `rail-${i + 1}`,
      sectionIndex: i,
      lengthMm: wide,
      diameterMm: 25,
      position: [(x[0] + x[1]) / 2, hang - 45, inner / 2],
    });
    b.hw('rail_oval_25', wide / 1000);
    b.hw('rail_holder', 2);
  });
  if (p.doors === 'full') doors([low + 2, h - t - 2]);
}

/** how far the manager's desk goes beside and behind its top: the low cabinet it stands on */
const MANAGER_SIDE = 200;
const MANAGER_DEEP = 1600;

function managerDesk(b: Build, p: B2bPiece) {
  const { width: w, depth: d, height: h } = p;
  const t = b.t(p.front);
  const tt = b.t(p.top);
  const low = 600;
  const right = w + MANAGER_SIDE;
  const face = MANAGER_DEEP - 30;
  const x: Span = [MANAGER_SIDE, right];
  const z: Span = [MANAGER_DEEP - d, MANAGER_DEEP];
  const under = h - 2 * tt;
  // a double top
  b.board('worktop', 'worktop', p.top, x, [h - tt, h], z, 'all');
  b.board('worktop-under', 'worktop', p.top, x, [under, h - tt], z, 'all');
  const [c0, c1]: Span = [0, 450];
  const y: Span = [60, low];
  b.board('plinth', 'plinth', p.front, [40, 420], [0, 60], [40, 40 + t], 'none');
  b.board(
    'plinth-front',
    'plinth',
    p.front,
    [40, 420],
    [0, 60],
    [face - 40 - t, face - 40],
    'none',
  );
  b.board('side-left', 'side', p.front, [c0, c0 + t], y, [0, face]);
  b.board('side-right', 'side', p.front, [c1 - t, c1], y, [0, face]);
  b.board('end-back', 'side', p.front, [c0 + t, c1 - t], y, [0, t]);
  b.board('end-front', 'side', p.front, [c0 + t, c1 - t], y, [face - t, face]);
  b.board('bottom', 'bottom', p.front, [c0 + t, c1 - t], [60, 60 + t], [t, face - t]);
  const tb = b.t(p.body);
  b.board('top', 'top', p.body, [c0 + t, c1 - t], [low - tb, low], [t, face - t]);
  b.board('support', 'side', p.body, [c0 + 245, 420], [low, under], [z[0] + 60, z[0] + 60 + tb]);
  b.board(
    'support-front',
    'side',
    p.body,
    [c0 + 245, 420],
    [low, under],
    [z[1] - 90 - tb, z[1] - 90],
  );
  // a double leg
  for (const k of [0, 1])
    b.board(
      `leg-${k + 1}`,
      'leg',
      p.front,
      [right - 45 - (k + 1) * t, right - 45 - k * t],
      [0, under],
      [z[0] + 30, face],
    );
  b.board('modesty', 'modesty', p.front, [c1, right - 45 - 2 * t], [130, low], [face - t, face]);
  b.hw('glide_white_5', 8);
  b.hw('b2b_grommet', 1);
}

/** why a piece cannot be built, or must be looked at by a constructor */
export type B2bNote = 'long_shelf' | 'low_hanging' | 'drawers_too_high' | 'manager_inside';

export interface B2bBuilt extends GenerateResult {
  hardware: BazisHardware[];
  notes: B2bNote[];
}

export const boardThickness = (
  materials: readonly { id: string; thicknessMm: number }[],
): ((id: string) => number) => {
  const by = new Map(materials.map((m) => [m.id, m.thicknessMm]));
  // one added on the manager page is in no catalog file
  return (id) => by.get(id) ?? getMaterial(allMaterials, id)?.thicknessMm ?? 16;
};

/** The piece's parts and hardware. The sizes are the caller's to check (checkB2bPiece). */
export function buildB2b(p: B2bPiece, thickness: (material: string) => number): B2bBuilt {
  const model = b2bModel(p.model)!;
  const b = new Build(thickness);
  const make = { metal: metalTable, pedestal, cabinet, manager: managerDesk }[model.shape];
  make(b, p);
  const notes = new Set<B2bNote>();
  if (model.shape === 'manager') notes.add('manager_inside');
  if (model.shape === 'cabinet') {
    if (b.panels.some((x) => x.role === 'shelf' && x.lengthMm > LONGEST_SHELF))
      notes.add('long_shelf');
    if (p.doors !== 'lower')
      for (const s of p.sections) {
        const used = s.drawers * DRAWER_H + (s.rail ? Math.max(0, s.shelves - 1) * 300 : 0);
        const free = p.height - 60 - used - (s.rail && s.shelves > 0 ? 270 : 0);
        if (s.rail && free < 900) notes.add('low_hanging');
        if (free < 100) notes.add('drawers_too_high');
      }
  }
  const manager = model.shape === 'manager';
  const widthMm = manager ? p.width + MANAGER_SIDE : p.width;
  const depthMm = manager ? MANAGER_DEEP : p.depth;
  return {
    panels: b.panels,
    rails: b.rails,
    sections: [],
    issues: [],
    hardware: b.hardware,
    notes: [...notes],
    dimensions: {
      widthMm,
      heightMm: p.height,
      depthMm,
      carcassHeightMm: p.height,
      carcassDepthMm: depthMm,
      backThicknessMm: 0,
      doorThicknessMm: 0,
      doorGapFrontMm: 0,
      plinthHeightMm: 0,
    },
  };
}

const whole = (v: unknown, min: number, max: number): v is number =>
  typeof v === 'number' && Number.isInteger(v) && v >= min && v <= max;

/** A piece as it came from a page or a saved request; null when anything in it is wrong. */
export function checkB2bPiece(raw: unknown, isBoard: (id: string) => boolean): B2bPiece | null {
  if (typeof raw !== 'object' || raw === null) return null;
  const p = raw as Partial<B2bPiece>;
  const m = typeof p.model === 'string' ? b2bModel(p.model) : undefined;
  if (!m) return null;
  if (!whole(p.width, ...m.width) || !whole(p.depth, ...m.depth) || !whole(p.height, ...m.height))
    return null;
  for (const id of [p.body, p.front, p.top])
    if (typeof id !== 'string' || !isBoard(id)) return null;
  if (typeof p.panels !== 'boolean' || typeof p.castors !== 'boolean') return null;
  if (!whole(p.drawers, m.shape === 'pedestal' ? 1 : 0, MAX_B2B_DRAWERS)) return null;
  if (p.doors !== 'none' && p.doors !== 'full' && p.doors !== 'lower') return null;
  // the closed lower part needs a tall and deep enough cabinet
  if (p.doors === 'lower' && (p.height < 1200 || p.depth < 350)) return null;
  const { sections } = p;
  if (!Array.isArray(sections) || sections.length > MAX_B2B_SECTIONS) return null;
  if (m.shape === 'cabinet' && (sections.length < 1 || p.width / sections.length < 250))
    return null;
  for (const s of sections as (Partial<B2bSection> | null)[])
    if (
      !s ||
      !whole(s.shelves, 0, MAX_B2B_SHELVES) ||
      !whole(s.drawers, 0, MAX_B2B_DRAWERS) ||
      typeof s.rail !== 'boolean'
    )
      return null;
  return {
    model: m.id,
    width: p.width,
    depth: p.depth,
    height: p.height,
    body: p.body!,
    front: p.front!,
    top: p.top!,
    panels: p.panels,
    drawers: p.drawers,
    castors: p.castors,
    doors: p.doors,
    sections: sections.map(({ shelves, drawers, rail }) => ({ shelves, drawers, rail })),
  };
}
