import {
  allMaterials,
  computeBom,
  fittingBox,
  getMaterial,
  hardwareV1,
  hingesForDoor,
  modelFittings,
  type Fitting,
  type GenerateResult,
  type Panel,
  type Params,
  type Rail,
  type Template,
} from '@dafna/engine';
import { LineCapStyle, PDFDocument, rgb } from 'pdf-lib';
import { translate, type Lang } from '../src/i18n/translate';
import {
  INK,
  LINE,
  MUTED,
  Writer,
  boardBox,
  drawLogo,
  loadFonts,
  logoHeight,
  polygon,
  type Box,
  type V3,
} from './pdfKit';
import { drawFitting, itemColour, slideBoxes } from './pdfFittings';
import { PICTOGRAMS, PICTOGRAM_LINE, PICTOGRAM_SIZE, type Pictogram } from './pdfPictograms';

/**
 * D-12: the customer's assembly instructions, generated from the engine output in the customer's
 * language (uz / ru).
 *
 * D-57 (founder: "like IKEA's - clear and clean - and never wrong"), laid out as the designer drew
 * it (Figma "PDF / Yig'ish ko'rsatmasi — muqova / qadam"):
 * - page 1: the tools and tips, the parts (one letter per identical part) and the hardware;
 * - then one card per step: a clean line drawing (what is built in grey, what goes in now in black
 *   with its letters, pulled out along the way it goes in), the parts and hardware of the step;
 * - correctness first: every board is in exactly one step; the hardware of the steps is exactly
 *   the BOM's (names from the catalogue, never an id; the counts of the BOM); each door says which
 *   hinge it takes, how many, on which side (the hinge model follows the door's mounting, as the
 *   BOM counts it); a drawer is built once (shown with "× N"), its bottom slides into its grooves
 *   from the back when it has them; the desk's layered boards (worktop, legs, modesty) are glued
 *   at the factory and are one part each; the wardrobe's feet (Bingo, bought) are listed.
 * Fasteners (screws, dowels, shelf pins) are not modelled, so they are not counted.
 *
 * Safety: a wardrobe gets the wall fixing (tip-over: EN 14749 / ISO 7170).
 */

type Dict = Record<string, string>;

const TXT: Record<Lang, Dict> = {
  uz: {
    title: "Yig'ish ko'rsatmasi",
    order: 'Ariza',
    parts: 'Detallar',
    hardware: 'Furnitura',
    fasteners: 'Shuruplar, dyubellar va polka ushlagichlari to‘plamda keladi.',
    tools: 'Kerakli asboblar: krestli otvertka, shurupovert, ruletka.',
    twoPeople: 'Ikki kishi bilan yig‘ing.',
    floor: 'Yig‘ishni yumshoq, toza polda bajaring — detallar tirnalmasin.',
    wallTitle: 'Devorga mahkamlang',
    wallText:
      'Shkaf ag‘darilib ketmasligi uchun uni yuqori qismidan devorga albatta mahkamlang. Devor turiga mos dyubel ishlating.',
    help: 'Savol bo‘lsa, Dafna menejeriga ariza raqamini ayting: {id}',
    doneTitle: 'Tayyor!',
    times: '× {n}',
    eachDrawer: 'Har bir tortma uchun — {n} marta',
    // steps
    base: 'Pastki qism',
    sides: 'Yon devorlar',
    partitions: 'Oraliq devor',
    partitionsMany: 'Oraliq devorlar',
    top: 'Yuqori qopqoq',
    back: 'Orqa devor',
    backTip: 'Korpusni yotqizing, diagonallarini teng qiling, so‘ng orqa devorni mahkamlang.',
    join: 'Korpuslarni birlashtiring',
    joinTip:
      'Ikki korpusni yonma-yon qo‘ying, old va yuqori qirralarini tekislang, so‘ng bir-biriga vintlar bilan mahkamlang.',
    shelves: 'Polkalar va kiyim trubasi',
    fixedShelfTip:
      "{fixed} — qo'zg'almas polka: yon devorlarga vintlar bilan mahkamlanadi. {loose} — polka ushlagichlariga qo'yiladi.",
    castors: "G'ildirakchalar",
    drawerBox: 'Tortma qutisi',
    drawerBottom: 'Tortma tagi',
    drawerBottomTip:
      'Tagni orqa tomondan yon devorlar va old qismdagi tarnovlarga kiriting va oxirigacha suring.',
    drawerBottomBelowTip: 'Tagni tortma qutisining ostiga qo‘yib mahkamlang.',
    drawersIn: "Yo'naltiruvchilar va tortmalar",
    drawersTip:
      'Yo‘naltiruvchilarni korpusga va tortmalarga mahkamlang, so‘ng tortmalarni joyiga kiriting.',
    doors: 'Eshiklar',
    doorsOne: 'Eshik',
    doorsTip:
      'Petlyalarni avval eshikka, montaj plankalarini korpusga mahkamlang, so‘ng eshikni ilib qo‘ying. Tirqishlarni petlya vintlari bilan teng sozlang.',
    doorRow: '{n}-eshik ({letter})',
    hingeLeft: 'petlyalar chap tomonda',
    hingeRight: "petlyalar o'ng tomonda",
    platePerHinge: 'Har bir petlyaga bitta montaj planka ({plate}).',
    legs: 'Oyoqlar',
    modesty: "Old to'siq",
    worktop: 'Stoleshnitsa',
    rest: 'Qolgan detallar',
    layers: '{n} qatlam, yelimlangan',
    pcs: 'dona',
    pair: 'juft',
    m: 'm',
    sm: 'sm',
    mm: 'mm',
  },
  ru: {
    title: 'Инструкция по сборке',
    order: 'Заявка',
    parts: 'Детали',
    hardware: 'Фурнитура',
    fasteners: 'Шурупы, дюбели и полкодержатели — в комплекте.',
    tools: 'Инструменты: крестовая отвёртка, шуруповёрт, рулетка.',
    twoPeople: 'Собирайте вдвоём.',
    floor: 'Собирайте на мягком чистом полу, чтобы не поцарапать детали.',
    wallTitle: 'Закрепите на стене',
    wallText:
      'Чтобы шкаф не опрокинулся, обязательно закрепите его верхнюю часть на стене. Используйте дюбели, подходящие для вашей стены.',
    help: 'Если есть вопросы, назовите менеджеру Dafna номер заявки: {id}',
    doneTitle: 'Готово!',
    times: '× {n}',
    eachDrawer: 'Для каждого ящика — {n} раз(а)',
    base: 'Нижняя часть',
    sides: 'Боковины',
    partitions: 'Перегородка',
    partitionsMany: 'Перегородки',
    top: 'Крыша',
    back: 'Задняя стенка',
    backTip: 'Положите корпус, выровняйте диагонали, затем закрепите заднюю стенку.',
    join: 'Соедините корпуса',
    joinTip:
      'Поставьте два корпуса рядом, выровняйте передние и верхние кромки и скрепите их винтами.',
    shelves: 'Полки и штанга',
    fixedShelfTip:
      '{fixed} — неподвижная полка: крепится к боковинам винтами. {loose} — ставится на полкодержатели.',
    castors: 'Колёсики',
    drawerBox: 'Короб ящика',
    drawerBottom: 'Дно ящика',
    drawerBottomTip: 'Вставьте дно сзади в пазы боковин и фасада и задвиньте до упора.',
    drawerBottomBelowTip: 'Положите дно под короб ящика и закрепите.',
    drawersIn: 'Направляющие и ящики',
    drawersTip: 'Закрепите направляющие на корпусе и на ящиках, затем вставьте ящики.',
    doors: 'Двери',
    doorsOne: 'Дверь',
    doorsTip:
      'Закрепите петли на двери, монтажные планки — на корпусе, затем навесьте дверь. Выровняйте зазоры винтами петель.',
    doorRow: 'Дверь {n} ({letter})',
    hingeLeft: 'петли слева',
    hingeRight: 'петли справа',
    platePerHinge: 'На каждую петлю — одна монтажная планка ({plate}).',
    legs: 'Опоры',
    modesty: 'Царга',
    worktop: 'Столешница',
    rest: 'Остальные детали',
    layers: '{n} слоя, склеено',
    pcs: 'шт.',
    pair: 'компл.',
    m: 'м',
    sm: 'см',
    mm: 'мм',
  },
};

export const ROLE: Record<Lang, Dict> = {
  uz: {
    side: 'Yon devor',
    top: 'Yuqori qopqoq',
    bottom: 'Pastki taglik',
    partition: 'Oraliq devor',
    back: 'Orqa devor',
    plinth: 'Tsokol',
    door: 'Eshik',
    shelf: 'Polka',
    drawer_front: 'Tortma oldi',
    drawer_side: 'Tortma yoni',
    drawer_back: 'Tortma orqasi',
    drawer_bottom: 'Tortma tagi',
    worktop: 'Stoleshnitsa',
    leg: 'Oyoq',
    modesty: "Old to'siq",
  },
  ru: {
    side: 'Боковина',
    top: 'Крыша',
    bottom: 'Дно',
    partition: 'Перегородка',
    back: 'Задняя стенка',
    plinth: 'Цоколь',
    door: 'Дверь',
    shelf: 'Полка',
    drawer_front: 'Фасад ящика',
    drawer_side: 'Бок ящика',
    drawer_back: 'Задник ящика',
    drawer_bottom: 'Дно ящика',
    worktop: 'Столешница',
    leg: 'Опора',
    modesty: 'Царга',
  },
};

// ---------- hardware names (D-57: from the catalogue, never an id) ----------

/** the catalogue's first items (their nameKey is not an i18n key) */
const LEGACY_HW: Record<Lang, Dict> = {
  uz: {
    hinge_strax: 'Petlya Strax',
    hinge_hettich_sensys: 'Petlya Hettich Sensys',
    slide_strax_ball: "Yo'naltiruvchi Strax",
    slide_hettich_quadro: "Yo'naltiruvchi Hettich Quadro",
    rail_oval_25: 'Kiyim trubasi',
    rail_holder: 'Truba ushlagichi',
    castor_standard: "G'ildirakcha",
    lift_frame_2leg: "Ko'tariluvchi rama",
  },
  ru: {
    hinge_strax: 'Петля Strax',
    hinge_hettich_sensys: 'Петля Hettich Sensys',
    slide_strax_ball: 'Направляющие Strax',
    slide_hettich_quadro: 'Направляющие Hettich Quadro',
    rail_oval_25: 'Штанга',
    rail_holder: 'Держатель штанги',
    castor_standard: 'Колёсико',
    lift_frame_2leg: 'Подъёмная рама',
  },
};

/** parts that are drawn but are not catalogue items */
const PSEUDO_HW: Record<Lang, Dict> = {
  uz: { foot: 'Tayanch oyoqcha Bingo 20 mm', desk_frame: 'Metall rama' },
  ru: { foot: 'Опора Bingo 20 мм', desk_frame: 'Металлическая рама' },
};

/** what a catalogue item is, by its kind */
const KIND: Record<Lang, Dict> = {
  uz: {
    hinge: 'Petlya',
    hinge_plate: 'Montaj planka',
    slide: "Yo'naltiruvchi",
    slide_lock: 'Fiksator',
    rail: 'Kiyim trubasi',
    rail_holder: 'Truba ushlagichi',
    castor: "G'ildirakcha",
    lift_frame: "Ko'tariluvchi rama",
    sliding: 'Kupe mexanizmi',
  },
  ru: {
    hinge: 'Петля',
    hinge_plate: 'Монтажная планка',
    slide: 'Направляющие',
    slide_lock: 'Фиксатор',
    rail: 'Штанга',
    rail_holder: 'Держатель штанги',
    castor: 'Колёсико',
    lift_frame: 'Подъёмная рама',
    sliding: 'Механизм купе',
  },
};

/** items whose catalogue model does not read as "<kind> <brand> <model>" */
const SPECIAL_HW: Record<Lang, Dict> = {
  uz: {
    sliding_samet_rail_3m: 'Alyumin profil Samet 3 m (75 kg)',
    sliding_samet_smt75_roller: 'Kupe mexanizmi Samet SMT 75 T (1 eshik uchun)',
    // ADR-025: the MODEST items
    foot_bingo_20: 'Tayanch oyoqcha Bingo 20 mm',
    glide_white_5: 'Podpyatnik (oyoq tagligi)',
    handle_rim_160: 'Dastak «Rim» 160 mm',
    hanger_pullout_350: 'Tortma kiyim ilgichi 350 mm',
  },
  ru: {
    sliding_samet_rail_3m: 'Алюминиевый профиль Samet 3 м (75 кг)',
    sliding_samet_smt75_roller: 'Механизм купе Samet SMT 75 T (на 1 дверь)',
    foot_bingo_20: 'Опора Bingo 20 мм',
    glide_white_5: 'Подпятник',
    handle_rim_160: 'Ручка «Рим» 160 мм',
    hanger_pullout_350: 'Выдвижная вешалка 350 мм',
  },
};

/** the catalogue's (Uzbek) model words: the kind word already says them, or they translate */
const MODEL_WORDS: [RegExp, Dict][] = [
  [/^Montaj planka\s*/i, { uz: '', ru: '' }],
  [/\bchap$/i, { uz: 'chap', ru: 'левый' }],
  [/\bo'ng$/i, { uz: "o'ng", ru: 'правый' }],
];

/** D-57: a hardware item as the customer reads it ("Petlya Samet Master 18 mm"), never an id */
export function hardwareLabel(ref: string, lang: Lang): string {
  const fixed = LEGACY_HW[lang][ref] ?? PSEUDO_HW[lang][ref] ?? SPECIAL_HW[lang][ref];
  if (fixed) return fixed;
  const item = hardwareV1.items.find((i) => i.id === ref);
  if (!item) return ref;
  let model = item.model ?? '';
  for (const [re, words] of MODEL_WORDS) model = model.replace(re, words[lang] ?? '');
  return [KIND[lang][item.kind] ?? '', item.brand, model.trim()].filter(Boolean).join(' ');
}

/**
 * D-64: the pictogram before a hardware name (Figma "Piktogrammalar — yig'ish PDF"); null when
 * none of the designer's icons is that item (the lift frame, sliding-door profiles).
 */
export function pictogramOf(ref: string): Pictogram | null {
  if (ref === 'foot') return 'foot';
  const item = hardwareV1.items.find((i) => i.id === ref);
  switch (item?.kind) {
    case 'hinge':
    case 'hinge_plate':
      return 'hinge';
    case 'slide':
    case 'slide_lock':
      return 'slide';
    case 'castor':
      return 'castor';
    // ADR-025: the wardrobe's pull-out hanger (FSH001) is drawn as the rail
    case 'rail':
    case 'hanger':
      return 'rail';
    case 'rail_holder':
      return 'rail_holder';
    case 'screw':
      return ref.includes('confirmat') ? 'confirmat' : 'screw';
    case 'connector':
      // a plastic wall plug; the rest are the eccentric connector systems (SamFix, JetFix)
      return ref.includes('dowel') ? 'wall_plug' : 'minifix';
    // ADR-025: the MODEST items (feet, glides, handles, shelf pins, wooden dowels)
    case 'foot':
      return 'foot';
    case 'handle':
      return 'handle';
    case 'shelf_pin':
      return 'shelf_pin';
    case 'dowel':
      return 'dowel';
    default:
      return null;
  }
}

/** D-64: a pictogram `size` points tall with its top-left corner at (x, yTop), black 2 px lines */
export function drawPictogram(w: Writer, name: Pictogram, x: number, yTop: number, size: number) {
  const k = size / PICTOGRAM_SIZE;
  for (const d of PICTOGRAMS[name])
    w.page.drawSvgPath(d, {
      x,
      y: yTop,
      scale: k,
      borderColor: INK,
      borderWidth: PICTOGRAM_LINE,
      borderLineCap: LineCapStyle.Round,
    });
}

// ---------- parts (D-57: the desk's glued layers are one part) ----------

/** the desk's boards made of glued layers (the wide band runs over all of them: factory work) */
export const LAYERED = new Set(['worktop', 'leg', 'modesty']);
/** "worktop-under" / "leg-left-2" / "modesty-3" -> the part they belong to */
export const layerBase = (id: string) => id.replace(/-under$/, '').replace(/-\d+$/, '');

export interface AssemblyPart {
  /** one letter per identical part, A, B, C… */
  letter: string;
  role: string;
  lengthMm: number;
  widthMm: number;
  thicknessMm: number;
  material: string;
  /** glued layers (1 = a single board) */
  layers: number;
  count: number;
  /** every board of every part on this line */
  panelIds: string[];
}

/**
 * D-57: the parts the customer unpacks (cut boards; glued layers once), lettered A, B, C… in the
 * order the steps use them (`rank`: a board -> its step), else by decor and size.
 */
export function assemblyParts(
  result: GenerateResult,
  rank: (panelId: string) => number = () => 0,
): AssemblyPart[] {
  const pieces = new Map<string, Panel[]>();
  for (const p of result.panels) {
    if (p.role === 'frame') continue; // bought metal parts (feet, castors, frames)
    const key = LAYERED.has(p.role) ? `${p.role}:${layerBase(p.id)}` : p.id;
    pieces.set(key, [...(pieces.get(key) ?? []), p]);
  }
  const rows = new Map<string, Omit<AssemblyPart, 'letter'>>();
  for (const boards of pieces.values()) {
    const p = boards[0]!;
    const edge = (q: Panel) =>
      ['front', 'back', 'left', 'right'].map((s) => q.edges[s as 'front'].bandId ?? '-').join(',');
    const part = {
      role: p.role,
      lengthMm: Math.max(...boards.map((b) => b.lengthMm)),
      widthMm: Math.max(...boards.map((b) => b.widthMm)),
      thicknessMm: boards.reduce((s, b) => s + b.thicknessMm, 0),
      material: p.material,
      layers: boards.length,
    };
    const key = [...Object.values(part), boards.map(edge).sort().join('|')].join('#');
    const row = rows.get(key);
    if (row) {
      row.count += 1;
      row.panelIds.push(...boards.map((b) => b.id));
    } else rows.set(key, { ...part, count: 1, panelIds: boards.map((b) => b.id) });
  }
  return [...rows.values()]
    .sort(
      (a, b) =>
        rank(a.panelIds[0]!) - rank(b.panelIds[0]!) ||
        a.material.localeCompare(b.material) ||
        b.lengthMm * b.widthMm - a.lengthMm * a.widthMm ||
        a.role.localeCompare(b.role),
    )
    .map((r, i) => ({ ...r, letter: String.fromCharCode(65 + (i % 26)) }));
}

// ---------- steps ----------

export interface AssemblyStep {
  /** TXT key of the title */
  key: string;
  tipKey?: string;
  /** the boards that go in at this step */
  panels: Panel[];
  rails: Rail[];
  /** hardware of this step: catalogue ids, or 'foot' / 'desk_frame' (drawn, not catalogue) */
  hardware: string[];
  /** the first step lies where it is (nothing to pull it out of) */
  base: boolean;
  /** D-57: how the step is drawn (default: the product, the new boards pulled out) */
  view?: 'drawer-box' | 'drawer-bottom' | 'drawers-in' | 'join';
}

export const isDrawer = (p: Panel) => p.role.startsWith('drawer_');
const isCastor = (p: Panel) => p.role === 'frame' && p.id.startsWith('castor-');
export const isFoot = (p: Panel) => p.role === 'frame' && /^foot/.test(p.id);
/** "s1-drawer-2-side-left" -> "s1-drawer-2" (the boards of one drawer) */
export const drawerOf = (p: Panel) =>
  p.id.replace(/-(front|side-left|side-right|back|bottom)$/, '');

/** Product -> ordered steps: [title key, which boards, tip]. Boards no step takes go last. */
const PLANS: Record<string, [string, (p: Panel) => boolean, string?][]> = {
  wardrobe: [
    // D-26: the feet go under the bottom first
    ['base', (p) => p.role === 'bottom' || p.role === 'plinth' || isFoot(p)],
    ['sides', (p) => p.role === 'side'],
    ['partitions', (p) => p.role === 'partition'],
    ['top', (p) => p.role === 'top'],
    ['back', (p) => p.role === 'back', 'backTip'],
    ['shelves', (p) => p.role === 'shelf'],
    ['drawers', isDrawer],
    ['doors', (p) => p.role === 'door', 'doorsTip'],
  ],
  pedestal: [
    ['base', (p) => p.role === 'bottom' || p.role === 'plinth'],
    ['sides', (p) => p.role === 'side' || p.role === 'partition'],
    ['top', (p) => p.role === 'top'],
    ['back', (p) => p.role === 'back', 'backTip'],
    ['castors', isCastor],
    ['drawers', isDrawer],
    ['doors', (p) => p.role === 'door', 'doorsTip'],
  ],
  desk: [
    ['legs', (p) => p.role === 'leg' || p.role === 'frame'],
    ['modesty', (p) => p.role === 'modesty'],
    ['worktop', (p) => p.role === 'worktop'],
  ],
  // ADR-025: a collection's desk may carry a pedestal or a hanging drawer unit (MODEST work desks)
  bazisDesk: [
    ['legs', (p) => p.role === 'leg' || p.role === 'frame'],
    ['base', (p) => p.role === 'bottom'],
    ['sides', (p) => p.role === 'side' || p.role === 'partition'],
    ['back', (p) => p.role === 'back', 'backTip'],
    ['shelves', (p) => p.role === 'shelf'],
    ['drawers', isDrawer],
    ['doors', (p) => p.role === 'door', 'doorsTip'],
    ['modesty', (p) => p.role === 'modesty'],
    ['worktop', (p) => p.role === 'worktop'],
  ],
};

/**
 * the plan of a product. ADR-025: a collection's desk has its own; its cabinets and pedestals
 * are built like the wardrobe (base, sides, top, back, shelves, drawers, doors - a MODEST
 * pedestal has a shelf behind its door and no castors)
 */
const planOf = (template: Template) =>
  (template.bazis
    ? PLANS[template.productType === 'desk' ? 'bazisDesk' : 'wardrobe']
    : PLANS[template.templateId]) ?? PLANS.wardrobe!;

/**
 * the hardware kinds each step brings (every BOM item lands in exactly one step); ADR-025: the
 * feet under the base or the legs, the hanger with the shelves, the handles with the fronts
 */
const STEP_KINDS: Record<string, string[]> = {
  base: ['foot'],
  shelves: ['rail', 'rail_holder', 'hanger'],
  castors: ['castor'],
  drawersIn: ['slide', 'slide_lock', 'handle'],
  doors: ['hinge', 'hinge_plate', 'sliding', 'handle'],
  legs: ['lift_frame', 'foot'],
};

export function assemblySteps(
  template: Template,
  params: Params,
  result: GenerateResult,
): AssemblyStep[] {
  const plan = planOf(template);
  const left = new Set(result.panels.map((p) => p.id));
  const steps: AssemblyStep[] = [];
  const bomHw = computeBom(template, params, result)
    .filter((b) => b.kind === 'hardware')
    .map((b) => b.ref);
  const kindOf = (ref: string) => hardwareV1.items.find((i) => i.id === ref)?.kind ?? '';
  // in the order of the kinds (all hinges, then their plates…); an item a step before took
  // stays there (the handles go with the drawers, or with the doors when there are none)
  const given = new Set<string>();
  const hwFor = (key: string) => {
    const kinds = STEP_KINDS[key] ?? [];
    const out = bomHw
      .filter((ref) => kinds.includes(kindOf(ref)) && !given.has(ref))
      .sort((a, b) => kinds.indexOf(kindOf(a)) - kinds.indexOf(kindOf(b)));
    for (const ref of out) given.add(ref);
    return out;
  };
  const take = (pred: (p: Panel) => boolean) => {
    const out = result.panels.filter((p) => left.has(p.id) && pred(p));
    for (const p of out) left.delete(p.id);
    return out;
  };
  const push = (s: Omit<AssemblyStep, 'base'>) => steps.push({ ...s, base: steps.length === 0 });

  for (const [key, pred, tipKey] of plan) {
    if (key === 'drawers') {
      const all = take(pred);
      if (all.length === 0) continue;
      const box = all.filter((p) => p.role !== 'drawer_bottom');
      const bottoms = all.filter((p) => p.role === 'drawer_bottom');
      push({ key: 'drawerBox', panels: box, rails: [], hardware: [], view: 'drawer-box' });
      if (bottoms.length > 0) {
        const grooved = bottoms.every((b) => {
          const sides = all.filter((p) => p.role === 'drawer_side' && drawerOf(p) === drawerOf(b));
          return sides.some((s) => boardBox(b).min[1] > boardBox(s).min[1] + 1);
        });
        push({
          key: 'drawerBottom',
          tipKey: grooved ? 'drawerBottomTip' : 'drawerBottomBelowTip',
          panels: bottoms,
          rails: [],
          hardware: [],
          view: 'drawer-bottom',
        });
      }
      push({
        key: 'drawersIn',
        tipKey: 'drawersTip',
        panels: [],
        rails: [],
        hardware: hwFor('drawersIn'),
        view: 'drawers-in',
      });
      continue;
    }
    const panels = take(pred);
    const rails = key === 'shelves' ? result.rails : [];
    if (panels.length === 0 && rails.length === 0) continue;
    const hardware = hwFor(key);
    if (panels.some(isFoot)) hardware.push('foot');
    if (
      key === 'legs' &&
      panels.some((p) => p.role === 'frame') &&
      !hardware.some((r) => kindOf(r) === 'lift_frame')
    )
      hardware.push('desk_frame');
    push({ key, tipKey, panels, rails, hardware });
    // D-57: a wide wardrobe is two carcasses, joined once both are closed at the back
    if (key === 'back' && result.panels.filter((p) => p.role === 'bottom').length > 1)
      push({ key: 'join', tipKey: 'joinTip', panels: [], rails: [], hardware: [], view: 'join' });
  }
  const rest = result.panels.filter((p) => left.has(p.id));
  if (rest.length > 0)
    steps.push({ key: 'rest', panels: rest, rails: [], hardware: [], base: steps.length === 0 });
  return steps;
}

/** D-57: what each door takes - the hinge as the BOM counts it, how many, on which side */
export interface DoorHinges {
  panel: Panel;
  hinge: string;
  plate?: string;
  count: number;
  side?: 'left' | 'right';
}

export function doorHinges(params: Params, result: GenerateResult): DoorHinges[] {
  // ADR-025: a collection model's hinges are its Bazis file's (Samet, by the leaf's mounting)
  const listed = result.hardware;
  const key = listed ? 'samet' : String(params.hingeBrand ?? 'strax');
  const byMount = hardwareV1.hingeByMount?.[key];
  const plain = hardwareV1.brands.hinge?.[key] ?? hardwareV1.brands.hinge?.strax ?? '';
  const doors = result.panels
    .filter((p) => p.role === 'door')
    .sort((a, b) => a.position[0] - b.position[0] || b.position[1] - a.position[1]);
  const hingeOf = (d: Panel) =>
    byMount ? (byMount[d.hingeMount ?? 'full_overlay'] ?? byMount.full_overlay!) : plain;
  // the file's count of a hinge model, shared by the leaves that take it
  const fromFile = (d: Panel) => {
    const total = listed?.find((h) => h.ref === hingeOf(d))?.qty;
    const leaves = doors.filter((x) => hingeOf(x) === hingeOf(d)).length;
    return total !== undefined && leaves > 0 ? Math.round(total / leaves) : undefined;
  };
  return doors.map((d) => ({
    panel: d,
    // as computeBom: the model follows the leaf's mounting
    hinge: hingeOf(d),
    plate: hardwareV1.hingePlate?.[key],
    count: fromFile(d) ?? hingesForDoor(d),
    side: d.hingeSide,
  }));
}

// ---------- line drawing ----------

const C = Math.SQRT1_2;
const S = 1 / Math.sqrt(6);
/** isometric projection, camera at front-right-top (+X, +Y, +Z) */
const iso = (p: V3): [number, number] => [(p[0] - p[2]) * C, (2 * p[1] - p[0] - p[2]) * S];

export interface Item {
  box: Box;
  fresh: boolean;
  /** pulled-out offset (mm) of a fresh board */
  off: V3;
  /** a part letter (black) or a door number (blue) */
  label?: string;
  number?: boolean;
  /** D-57: one arrow per part (a glued part, a drawer, a carcass), not per board */
  arrow?: boolean;
  /** ADR-049: a handle or a foot, drawn in its own shape instead of its box */
  fitting?: Fitting;
  /** the board's own colours instead of the steps' grey and amber */
  paint?: typeof OLD;
  /** ADR-042: a milled top's outline as [x, z] in mm (with `paint`), instead of its box */
  outline?: [number, number][];
}

/** ADR-049: a handle, a foot, a slide's rail as items of the 3D drawing */
export function fittingItems(
  fittings: Fitting[],
  o: { off?: V3; fresh?: boolean; rail?: 'carcass' | 'drawer' } = {},
): Item[] {
  return fittings.map((f) => ({
    box: f.kind === 'slide' ? slideBoxes(f)[o.rail ?? 'drawer'] : fittingBox(f),
    fresh: o.fresh ?? false,
    off: o.off ?? [0, 0, 0],
    arrow: false,
    ...(f.kind === 'slide' ? {} : { fitting: f }),
  }));
}

const add = (a: V3, b: V3): V3 => [a[0] + b[0], a[1] + b[1], a[2] + b[2]];
const moved = (b: Box, o: V3): Box => ({ min: add(b.min, o), max: add(b.max, o) });
export const centre = (b: Box): V3 => [
  (b.min[0] + b.max[0]) / 2,
  (b.min[1] + b.max[1]) / 2,
  (b.min[2] + b.max[2]) / 2,
];
export const union = (boxes: Box[]): Box => ({
  min: [0, 1, 2].map((k) => Math.min(...boxes.map((b) => b.min[k]!))) as V3,
  max: [0, 1, 2].map((k) => Math.max(...boxes.map((b) => b.max[k]!))) as V3,
});

export function railBox(r: Rail): Box {
  const h = r.diameterMm / 2;
  const [x, y, z] = r.position;
  return { min: [x - r.lengthMm / 2, y - h, z - h], max: [x + r.lengthMm / 2, y + h, z + h] };
}

/** Back-to-front order: A is drawn before B when A lies behind B along some axis. */
function paintOrder(items: Item[]): Item[] {
  const boxes = items.map((i) => moved(i.box, i.off));
  const eps = 0.01;
  const behind = (a: number, b: number) =>
    [0, 1, 2].some((k) => boxes[a]!.max[k]! <= boxes[b]!.min[k]! + eps);
  const n = items.length;
  const indeg = new Array<number>(n).fill(0);
  const after: number[][] = items.map(() => []);
  for (let a = 0; a < n; a++)
    for (let b = 0; b < n; b++)
      if (a !== b && behind(a, b) && !behind(b, a)) {
        after[a]!.push(b);
        indeg[b]! += 1;
      }
  const sum = (i: number) => {
    const c = centre(boxes[i]!);
    return c[0] + c[1] + c[2];
  };
  const out: Item[] = [];
  const ready = items.map((_, i) => i).filter((i) => indeg[i] === 0);
  const done = new Set<number>();
  while (out.length < n) {
    if (ready.length === 0) {
      // a cycle (boards touching on two axes): fall back to the nearest-centre order
      const i = items
        .map((_, j) => j)
        .filter((j) => !done.has(j))
        .sort((x, y) => sum(x) - sum(y))[0]!;
      ready.push(i);
    }
    ready.sort((x, y) => sum(x) - sum(y));
    const i = ready.shift()!;
    if (done.has(i)) continue;
    done.add(i);
    out.push(items[i]!);
    for (const j of after[i]!) {
      indeg[j]! -= 1;
      if (indeg[j] === 0 && !done.has(j)) ready.push(j);
    }
  }
  return out;
}

/** what is built in light grey, what goes in at this step in amber with a dark outline */
export const OLD = {
  top: rgb(0.98, 0.98, 0.99),
  front: rgb(0.93, 0.94, 0.95),
  right: rgb(0.86, 0.87, 0.89),
  stroke: rgb(0.6, 0.62, 0.66),
  width: 0.4,
};
const NEW = {
  top: rgb(1, 0.9, 0.7),
  front: rgb(1, 0.82, 0.52),
  right: rgb(0.95, 0.7, 0.33),
  stroke: INK,
  width: 0.8,
};
const BLUE = rgb(0, 0.624, 0.89); // --primary #009fe3
const MINT = rgb(0.725, 0.941, 0.827); // --step-size #b9f0d3
/** a part chip (grey), a hardware chip (amber), a tip, the wall fixing */
const CHIP = rgb(0.93, 0.94, 0.95);
const AMBER = rgb(1, 0.93, 0.8);
const TIP = rgb(1, 0.96, 0.88);
const WHITE = rgb(1, 1, 1);

/** Draws the items fitted into the frame; answers where a point (mm) is on the page. */
export function drawIso(
  w: Writer,
  items: Item[],
  frame: { x: number; y: number; w: number; h: number },
  arrows = true,
  /** boxes that only take part in the fit (the whole product: one scale for every step) */
  fit: Box[] = [],
): (p: V3) => [number, number] {
  let x0 = Infinity;
  let x1 = -Infinity;
  let y0 = Infinity;
  let y1 = -Infinity;
  for (const b of [...fit, ...items.flatMap((it) => [it.box, moved(it.box, it.off)])])
    for (const cx of [b.min[0], b.max[0]])
      for (const cy of [b.min[1], b.max[1]])
        for (const cz of [b.min[2], b.max[2]]) {
          const [u, v] = iso([cx, cy, cz]);
          x0 = Math.min(x0, u);
          x1 = Math.max(x1, u);
          y0 = Math.min(y0, v);
          y1 = Math.max(y1, v);
        }
  const k = Math.min(frame.w / (x1 - x0), frame.h / (y1 - y0));
  const ox = frame.x + (frame.w - (x1 - x0) * k) / 2 - x0 * k;
  const oy = frame.y + (frame.h - (y1 - y0) * k) / 2 - y0 * k;
  const P = (p: V3): [number, number] => {
    const [u, v] = iso(p);
    return [ox + u * k, oy + v * k];
  };
  const face = (b: Box, fresh: boolean, it?: Item) => {
    if (it?.fitting) {
      const o = fresh ? it.off : ([0, 0, 0] as V3);
      drawFitting(w, it.fitting, (p) => P(add(p, o)), [1, 1, 1], {
        fill: itemColour,
        width: 0.25,
      });
      return;
    }
    const [a, c] = [b.min, b.max];
    const s = it?.paint ?? (fresh ? NEW : OLD);
    const o = { stroke: s.stroke, width: s.width };
    if (it?.outline) {
      const pts = it.outline;
      const area = pts.reduce((sum, [px, pz], i) => {
        const [qx, qz] = pts[(i + 1) % pts.length]!;
        return sum + px * qz - qx * pz;
      }, 0);
      pts.forEach(([px, pz], i) => {
        const [qx, qz] = pts[(i + 1) % pts.length]!;
        // the edge's outward side; drawn when it looks at the reader
        const [nx, nz] = area > 0 ? [qz - pz, px - qx] : [pz - qz, qx - px];
        if (nx + nz <= 0) return;
        const fill = nz > nx ? s.front : s.right;
        polygon(w, [P([px, a[1], pz]), P([qx, a[1], qz]), P([qx, c[1], qz]), P([px, c[1], pz])], {
          fill,
          stroke: fill,
          width: 0.2,
        });
      });
      polygon(
        w,
        pts.map(([px, pz]) => P([px, c[1], pz])),
        { fill: s.top, ...o },
      );
      return;
    }
    polygon(
      w,
      [P([a[0], c[1], a[2]]), P([c[0], c[1], a[2]]), P([c[0], c[1], c[2]]), P([a[0], c[1], c[2]])],
      { fill: s.top, ...o },
    );
    polygon(
      w,
      [P([a[0], a[1], c[2]]), P([c[0], a[1], c[2]]), P([c[0], c[1], c[2]]), P([a[0], c[1], c[2]])],
      { fill: s.front, ...o },
    );
    polygon(
      w,
      [P([c[0], a[1], a[2]]), P([c[0], a[1], c[2]]), P([c[0], c[1], c[2]]), P([c[0], c[1], a[2]])],
      { fill: s.right, ...o },
    );
  };
  // what is built first, then the new boards on top so they always show - except a board that
  // comes from behind it (a back panel, a drawer bottom): drawn behind (D-57)
  const old = items.filter((i) => !i.fresh);
  const builtMinZ = old.length ? Math.min(...old.map((i) => i.box.min[2])) : -Infinity;
  const isBehind = (it: Item) =>
    old.length > 0 && centre(moved(it.box, it.off))[2] <= builtMinZ + 1;
  const fresh = paintOrder(items.filter((i) => i.fresh));
  const arrow = (it: Item) => {
    if (!arrows || !it.off.some((v) => v !== 0) || it.arrow === false) return;
    const [ax, ay] = P(centre(moved(it.box, it.off)));
    const [bx, by] = P(centre(it.box));
    w.line(ax, ay, bx, by, INK, 0.8, [3, 2]);
    const ang = Math.atan2(by - ay, bx - ax);
    polygon(
      w,
      [
        [bx, by],
        [bx - 7 * Math.cos(ang - 0.4), by - 7 * Math.sin(ang - 0.4)],
        [bx - 7 * Math.cos(ang + 0.4), by - 7 * Math.sin(ang + 0.4)],
      ],
      { fill: INK },
    );
  };
  for (const it of fresh.filter(isBehind)) face(moved(it.box, it.off), true, it);
  for (const it of paintOrder(old)) face(it.box, false, it);
  for (const it of fresh) arrow(it);
  for (const it of fresh.filter((f) => !isBehind(f))) face(moved(it.box, it.off), true, it);
  // letters on the new boards (one per letter is enough); every door number
  const seen = new Set<string>();
  const placed: [number, number][] = [];
  for (const it of fresh) {
    if (!it.label || (!it.number && seen.has(it.label))) continue;
    seen.add(it.label);
    const b = moved(it.box, it.off);
    const at = P([(b.min[0] + b.max[0]) / 2, (b.min[1] + b.max[1]) / 2, b.max[2]]);
    const cy = at[1];
    let cx = at[0];
    // boards sharing a centre: step the label aside until it is free
    while (placed.some(([px, py]) => Math.hypot(px - cx, py - cy) < 18)) cx += 20;
    placed.push([cx, cy]);
    w.page.drawCircle({ x: cx, y: cy, size: 8.5, color: it.number ? BLUE : INK });
    w.text(it.label, cx, cy - 3.3, { size: 9, bold: true, color: WHITE, align: 'center' });
  }
  return P;
}

/** Where a board comes from when it is put in place (mm offset). */
export function pullOut(p: Panel, product: Box, reach: number): V3 {
  const b = boardBox(p);
  const c = centre(b);
  const pc = centre(product);
  const sign = (v: number) => (v < 0 ? -1 : 1);
  switch (p.role) {
    case 'side':
    case 'leg':
      return [sign(c[0] - pc[0]) * reach * 0.6, 0, 0];
    case 'top':
    case 'worktop':
    case 'partition':
      return [0, reach * 0.6, 0];
    case 'back':
      return [0, 0, -reach * 0.5];
    case 'door':
      return [0, 0, reach * 0.35];
    case 'frame':
      return [0, -reach * 0.3, 0];
    case 'modesty':
      return [0, 0, sign(c[2] - pc[2]) * reach * 0.5];
    default:
      return [0, 0, reach * 0.7];
  }
}

/** Word-wrapped lines of a paragraph. */
export function lines(
  w: Writer,
  text: string,
  width: number,
  size: number,
  bold = false,
): string[] {
  const out: string[] = [];
  for (const word of text.split(' ')) {
    const last = out.at(-1);
    if (last !== undefined && w.width(`${last} ${word}`, size, bold) <= width)
      out[out.length - 1] = `${last} ${word}`;
    else out.push(word);
  }
  return out;
}

// ---------- the PDF ----------

export interface AssemblyPdfInput {
  id: string;
  lang: Lang;
  template: Template;
  params: Params;
  result: GenerateResult;
}

export async function buildAssemblyPdf(input: AssemblyPdfInput): Promise<Uint8Array> {
  const { id, template, params, result } = input;
  const lang: Lang = input.lang === 'ru' ? 'ru' : 'uz';
  const T = (k: string, v: Record<string, string | number> = {}) =>
    (TXT[lang][k] ?? k).replace(/\{(\w+)\}/g, (_, n: string) => String(v[n] ?? ''));
  const doc = await PDFDocument.create();
  doc.setTitle(`Dafna — ${T('title')} ${id}`);
  doc.setProducer('Dafna configurator');
  const w = new Writer(doc, await loadFonts(doc));
  const M = Writer.M;
  const right = Writer.W - M;
  const CW = right - M;
  const bottomY = M + 14;
  // ADR-025: a collection model by its name ("Garderob MODEST") and its drawn size
  const productName = template.bazis
    ? (template.bazis.names[lang] ?? template.bazis.names.uz ?? template.templateId)
    : translate(lang, `product.${template.templateId}`);
  const cm = (mm: unknown) => String(Math.round(Number(mm) / 10));
  const dims = template.bazis ? result.dimensions : null;
  const size = dims
    ? `${cm(dims.widthMm)} × ${cm(dims.depthMm)}${template.bazis?.param?.lift ? '' : ` × ${cm(dims.heightMm)}`} ${T('sm')}`
    : `${cm(params.width)} × ${cm(params.depth)} × ${cm(params.height)} ${T('sm')}`;

  const steps = assemblySteps(template, params, result);
  // letters in the order the steps use the parts (A goes in first)
  const stepOf = new Map<string, number>();
  steps.forEach((s, i) => s.panels.forEach((p, k) => stepOf.set(p.id, i * 1000 + k)));
  const parts = assemblyParts(result, (pid) => stepOf.get(pid) ?? 1e9);
  const letterOf = new Map<string, string>();
  for (const part of parts) for (const pid of part.panelIds) letterOf.set(pid, part.letter);
  const all = result.panels.map(boardBox);
  // ADR-049: the handles, slides and feet in their own shape
  const fittings = modelFittings(template, result);
  const feetShown = fittings.filter((f) => f.kind === 'foot');
  const onBoards = (ps: Panel[], kind: Fitting['kind']) =>
    fittings.filter((f) => f.kind === kind && ps.some((p) => p.id === f.panelId));
  const product = union(all);
  const reach = Math.max(...[0, 1, 2].map((k) => product.max[k]! - product.min[k]!));
  const bom = computeBom(template, params, result);
  const doors = doorHinges(params, result);
  const feet = result.panels.filter(isFoot).length;
  const unit = (u: string) => T(u === 'pcs' ? 'pcs' : u);
  const hwQty = (ref: string): string => {
    if (ref === 'foot') return `${feet} ${T('pcs')}`;
    if (ref === 'desk_frame') return `1 ${T('pcs')}`;
    if (ref === 'rail_oval_25') {
      // the rails as the customer gets them: cut to the section, so pieces of a length
      const byLen = new Map<number, number>();
      for (const r of result.rails)
        byLen.set(Math.round(r.lengthMm), (byLen.get(Math.round(r.lengthMm)) ?? 0) + 1);
      return [...byLen].map(([len, n]) => `${len} ${T('mm')} × ${n}`).join(', ');
    }
    const l = bom.find((b) => b.kind === 'hardware' && b.ref === ref);
    if (!l) return '';
    return `${l.unit === 'm' ? l.qty.toFixed(2) : l.qty} ${unit(l.unit)}`;
  };
  const decorOf = (material: string) => {
    const m = getMaterial(allMaterials, material);
    return m ? translate(lang, m.decorName) : '';
  };
  const partName = (p: AssemblyPart) => ROLE[lang][p.role] ?? p.role;
  /** "1500 × 700 × 32 mm · 2 qatlam, yelimlangan · Белый шагрень" */
  const partLine = (p: AssemblyPart) =>
    [
      `${p.lengthMm} × ${p.widthMm} × ${p.thicknessMm} ${T('mm')}`,
      p.layers > 1 ? T('layers', { n: p.layers }) : '',
      decorOf(p.material),
    ]
      .filter(Boolean)
      .join(' · ');

  // ===== page 1: title, tips, parts, hardware (Figma "muqova") =====
  w.newPage();
  const logoW = 88;
  drawLogo(w, M, Writer.H - M, logoW);
  w.text(`${T('order')} ${id}`, right, Writer.H - M - 17, {
    size: 9.5,
    bold: true,
    align: 'right',
  });
  let y = Writer.H - M - logoHeight(logoW) - 34;
  w.text(T('title'), M, y, { size: 24, bold: true });
  y -= 26;
  w.text(`${productName} · ${size}`, M, y, { size: 12, color: MUTED });
  y -= 20;
  const tips = [T('tools'), T('twoPeople'), T('floor')];
  const tipsH = 18 + tips.length * 18;
  w.rect(M, y - tipsH, CW, tipsH, { fill: MINT });
  tips.forEach((t, i) => w.text(`•  ${t}`, M + 14, y - 24 - i * 18, { size: 9.5 }));
  y -= tipsH + 34;

  const ensure = (h: number) => {
    if (y - h < bottomY) {
      w.newPage();
      y = Writer.H - M;
    }
  };
  w.text(T('parts'), M, y, { size: 17, bold: true });
  y -= 16;
  const cols = 2;
  const gap = 8;
  const cardW = (CW - gap) / cols;
  const cardH = 52;
  parts.forEach((p, i) => {
    const col = i % cols;
    if (col === 0) {
      ensure(cardH + gap);
      y -= cardH + (i === 0 ? 0 : gap);
    }
    const x = M + col * (cardW + gap);
    w.rect(x, y, cardW, cardH, { stroke: LINE, width: 0.8 });
    w.page.drawCircle({ x: x + 26, y: y + cardH / 2, size: 15, color: INK });
    w.text(p.letter, x + 26, y + cardH / 2 - 4.5, {
      size: 12,
      bold: true,
      color: WHITE,
      align: 'center',
    });
    const tx = x + 51;
    const tw = cardW - 51 - 56;
    w.text(partName(p), tx, y + cardH / 2 + 3, { size: 10, bold: true, maxWidth: tw });
    w.text(partLine(p), tx, y + cardH / 2 - 10, { size: 7.5, color: MUTED, maxWidth: tw });
    w.text(T('times', { n: p.count }), x + cardW - 12, y + cardH / 2 - 5, {
      size: 14,
      bold: true,
      align: 'right',
    });
  });
  y -= 40;

  // the hardware as the steps bring it (the same names and counts as on the steps)
  const hwRefs = [...new Set(steps.flatMap((s) => s.hardware))];
  if (hwRefs.length > 0) {
    // the list stays together (on the next page when it does not fit here)
    ensure(Math.min(26 + hwRefs.length * 20 + 16, Writer.H - M - bottomY));
    w.text(T('hardware'), M, y, { size: 17, bold: true });
    y -= 26;
    for (const ref of hwRefs) {
      ensure(20);
      // D-64: the item's pictogram before its name (a dot when none fits)
      const icon = pictogramOf(ref);
      if (icon) drawPictogram(w, icon, M, y + 10.5, 14);
      else w.page.drawCircle({ x: M + 7, y: y + 3.5, size: 2, color: INK });
      w.text(hardwareLabel(ref, lang), M + 20, y, { size: 10, maxWidth: CW - 158 });
      w.text(hwQty(ref), right, y, { size: 10, bold: true, align: 'right' });
      y -= 20;
    }
  } else y += 14;
  w.text(T('fasteners'), M, y, { size: 8.5, color: MUTED });

  // ===== steps (Figma "qadam"): one card per step, two per page when they fit =====
  w.newPage();
  y = Writer.H - M;
  const built: Panel[] = [];
  const builtRails: Rail[] = [];
  let feetOn = false;
  let drawersOn = false;
  const bringsFeet = (st: AssemblyStep) =>
    st.hardware.some((ref) => hardwareV1.items.find((i) => i.id === ref)?.kind === 'foot');
  const PAD = 15;
  const DRAW_H = 205;
  const drawers = [...new Set(result.panels.filter(isDrawer).map(drawerOf))];
  /**
   * a step's tip; D-57: the shelves say which are fixed (screwed, "…-fixed" in the model) and
   * which lie on shelf pins
   */
  const tipOf = (st: AssemblyStep): string => {
    if (st.key === 'shelves') {
      const letters = (fixed: boolean) =>
        [
          ...new Set(
            st.panels
              .filter((p) => p.id.endsWith('-fixed') === fixed)
              .map((p) => letterOf.get(p.id)),
          ),
        ]
          .filter(Boolean)
          .sort()
          .join(', ');
      const fixed = letters(true);
      const loose = letters(false);
      if (fixed && loose) return T('fixedShelfTip', { fixed, loose });
    }
    return st.tipKey ? T(st.tipKey) : '';
  };
  /** a step's title: one partition / door, or several */
  const titleOf = (st: AssemblyStep) =>
    st.key === 'partitions' && st.panels.length > 1
      ? T('partitionsMany')
      : st.key === 'doors' && st.panels.length === 1
        ? T('doorsOne')
        : T(st.key);
  steps.forEach((st, i) => {
    // what goes in: letters × count, then the hardware with its count
    const counts = new Map<string, number>();
    for (const p of st.panels) {
      const l = letterOf.get(p.id);
      if (l) counts.set(l, (counts.get(l) ?? 0) + 1);
    }
    // a glued part counts once (its layers share the letter)
    for (const part of parts)
      if (part.layers > 1 && counts.has(part.letter))
        counts.set(part.letter, Math.round(counts.get(part.letter)! / part.layers));
    const letterChips = counts.size;
    const chips = [
      ...[...counts].sort().map(([l, n]) => `${l} × ${n}`),
      ...st.hardware.map((ref) => `${hardwareLabel(ref, lang)} · ${hwQty(ref)}`),
    ];
    const chipH = 18;
    const chipX0 = M + PAD + 40 + w.width(titleOf(st), 14, true) + 12;
    const chipRows: { text: string; x: number; row: number; hw: boolean }[] = [];
    let cx = chipX0;
    let row = 0;
    for (const c of chips) {
      const cw = w.width(c, 8, true) + 18;
      if (cx + cw > right - PAD) {
        row += 1;
        cx = M + PAD + 40;
      }
      chipRows.push({ text: c, x: cx, row, hw: chips.indexOf(c) >= letterChips });
      cx += cw + 6;
    }
    const headH = 30 + row * (chipH + 6);
    const tip = tipOf(st) ? lines(w, tipOf(st), CW - 2 * PAD - 20, 8.5) : [];
    const tipH = tip.length ? tip.length * 12 + 14 : 0;
    const doorRows = st.key === 'doors' ? doors : [];
    const plate = doors.find((d) => d.plate)?.plate;
    const tableH = doorRows.length ? doorRows.length * 16 + (plate ? 16 : 0) + 8 : 0;
    const cardHt =
      PAD + headH + 10 + DRAW_H + (tipH ? 10 + tipH : 0) + (tableH ? 10 + tableH : 0) + PAD;
    if (y - cardHt < bottomY) {
      w.newPage();
      y = Writer.H - M;
    }
    const top = y;
    // header: the step number in blue, the title, the chips
    w.page.drawCircle({ x: M + PAD + 15, y: top - PAD - 15, size: 15, color: BLUE });
    w.text(String(i + 1), M + PAD + 15, top - PAD - 20, {
      size: 14,
      bold: true,
      color: WHITE,
      align: 'center',
    });
    w.text(titleOf(st), M + PAD + 40, top - PAD - 20, { size: 14, bold: true });
    for (const c of chipRows) {
      const cw = w.width(c.text, 8, true) + 18;
      const cy = top - PAD - 24 - c.row * (chipH + 6);
      w.rect(c.x, cy, cw, chipH, { fill: c.hw ? AMBER : CHIP });
      w.text(c.text, c.x + 9, cy + 6, { size: 8, bold: true });
    }
    // the drawing
    const dy = top - PAD - headH - 10 - DRAW_H;
    const frame = { x: M + PAD + 30, y: dy + 14, w: CW - 2 * PAD - 60, h: DRAW_H - 28 };
    drawStep(st, frame);
    let ty = dy - 10;
    if (tableH) {
      doorRows.forEach((d, k) => {
        const yy = ty - 12 - k * 16;
        w.page.drawCircle({ x: M + PAD + 8, y: yy + 3, size: 7, color: BLUE });
        w.text(String(k + 1), M + PAD + 8, yy, {
          size: 8,
          bold: true,
          color: WHITE,
          align: 'center',
        });
        const letter = letterOf.get(d.panel.id) ?? '';
        w.text(T('doorRow', { n: k + 1, letter }), M + PAD + 22, yy, { size: 9, bold: true });
        const side = d.side === 'left' ? T('hingeLeft') : d.side === 'right' ? T('hingeRight') : '';
        w.text(
          `${hardwareLabel(d.hinge, lang)} × ${d.count}${side ? ` · ${side}` : ''}`,
          M + PAD + 110,
          yy,
          { size: 9, maxWidth: CW - 2 * PAD - 110 },
        );
      });
      if (plate)
        w.text(
          T('platePerHinge', {
            plate: hardwareLabel(plate, lang).replace(`${KIND[lang].hinge_plate} `, ''),
          }),
          M + PAD,
          ty - 12 - doorRows.length * 16,
          { size: 8.5, color: MUTED },
        );
      ty -= tableH + 10;
    }
    if (tipH) {
      w.rect(M + PAD, ty - tipH, CW - 2 * PAD, tipH, { fill: TIP });
      tip.forEach((l, k) => w.text(l, M + PAD + 10, ty - 17 - k * 12, { size: 8.5 }));
    }
    y = top - cardHt - 14;
    if (bringsFeet(st)) feetOn = true;
    if (st.view === 'drawers-in') drawersOn = true;
    if (st.view !== 'join') {
      built.push(...st.panels);
      builtRails.push(...st.rails);
    }
  });

  /** the drawing of one step */
  function drawStep(st: AssemblyStep, frame: { x: number; y: number; w: number; h: number }) {
    const old = (ps: Panel[]): Item[] =>
      ps.map((p) => ({ box: boardBox(p), fresh: false, off: [0, 0, 0] as V3 }));
    const oldRails = builtRails.map((r) => ({
      box: railBox(r),
      fresh: false,
      off: [0, 0, 0] as V3,
    }));
    const oldFittings = [
      ...(feetOn ? fittingItems(feetShown) : []),
      ...fittingItems(
        onBoards(
          built.filter((p) => !isDrawer(p) || drawersOn),
          'handle',
        ),
      ),
    ];
    if (st.view === 'drawer-box' || st.view === 'drawer-bottom') {
      // one drawer, exploded (the same for all of them: "× N")
      const first = drawers[0];
      const own = result.panels.filter((p) => isDrawer(p) && drawerOf(p) === first);
      const box = union(own.map(boardBox));
      const r = Math.max(...[0, 1, 2].map((k) => box.max[k]! - box.min[k]!));
      const items: Item[] =
        st.view === 'drawer-box'
          ? own
              .filter((p) => p.role !== 'drawer_bottom')
              .map((p) => ({
                box: boardBox(p),
                fresh: true,
                label: letterOf.get(p.id),
                off:
                  p.role === 'drawer_side'
                    ? ([(centre(boardBox(p))[0] < centre(box)[0] ? -1 : 1) * r * 0.3, 0, 0] as V3)
                    : p.role === 'drawer_back'
                      ? ([0, 0, -r * 0.35] as V3)
                      : ([0, 0, 0] as V3),
              }))
          : [
              ...old(own.filter((p) => p.role !== 'drawer_bottom')),
              ...own
                .filter((p) => p.role === 'drawer_bottom')
                .map((p) => ({
                  box: boardBox(p),
                  fresh: true,
                  label: letterOf.get(p.id),
                  off: (st.tipKey === 'drawerBottomTip'
                    ? [0, 0, -r * 1.05]
                    : [0, -r * 0.4, 0]) as V3,
                })),
            ];
      drawIso(w, items, frame, true);
      if (drawers.length > 1) {
        const label = T('times', { n: drawers.length });
        w.rect(frame.x - 22, frame.y + frame.h - 26, w.width(label, 13, true) + 20, 26, {
          fill: WHITE,
          stroke: INK,
          width: 1,
        });
        w.text(label, frame.x - 12, frame.y + frame.h - 18, { size: 13, bold: true });
      }
      return;
    }
    if (st.view === 'drawers-in') {
      const drawerBoards = result.panels.filter(isDrawer);
      const out: V3 = [0, 0, reach * 0.55];
      drawIso(
        w,
        [
          ...old(built.filter((p) => !isDrawer(p))),
          ...oldRails,
          ...oldFittings,
          ...fittingItems(onBoards(drawerBoards, 'slide'), { rail: 'carcass' }),
          ...fittingItems(onBoards(drawerBoards, 'slide'), { off: out, fresh: true }),
          ...fittingItems(onBoards(drawerBoards, 'handle'), { off: out, fresh: true }),
          ...drawerBoards.map((p) => ({
            box: boardBox(p),
            fresh: true,
            off: out,
            label: p.role === 'drawer_front' ? letterOf.get(p.id) : undefined,
            arrow: p.role === 'drawer_front',
          })),
        ],
        frame,
        true,
        all,
      );
      return;
    }
    if (st.view === 'join') {
      // the second carcass slides against the first
      const bottoms = built.filter((p) => p.role === 'bottom').map(boardBox);
      const split = Math.max(...bottoms.map((b) => b.min[0]));
      const second = (p: Panel) => centre(boardBox(p))[0] >= split;
      drawIso(
        w,
        [
          ...old(built.filter((p) => !second(p))),
          ...built.filter(second).map((p) => ({
            box: boardBox(p),
            fresh: true,
            off: [reach * 0.18, 0, 0] as V3,
            arrow: p.role === 'bottom',
          })),
        ],
        frame,
        true,
        all,
      );
      return;
    }
    const doorNo = new Map(doors.map((d, k) => [d.panel.id, String(k + 1)]));
    drawIso(
      w,
      [
        ...old(built),
        ...oldRails,
        ...oldFittings,
        ...(bringsFeet(st)
          ? fittingItems(feetShown, { off: [0, -reach * 0.12, 0], fresh: true })
          : []),
        ...st.panels.flatMap((p) =>
          fittingItems(onBoards([p], 'handle'), { off: pullOut(p, product, reach), fresh: true }),
        ),
        ...st.panels.map((p) => ({
          box: boardBox(p),
          fresh: true,
          off: st.base
            ? ((isFoot(p) ? [0, -reach * 0.12, 0] : [0, 0, 0]) as V3)
            : pullOut(p, product, reach),
          // D-57: a door shows its number (the table says its hinges); a board its letter
          label: p.role === 'door' ? doorNo.get(p.id) : letterOf.get(p.id),
          number: p.role === 'door',
          arrow: !LAYERED.has(p.role) || layerBase(p.id) === p.id,
        })),
        ...st.rails.map((r) => ({
          box: railBox(r),
          fresh: true,
          off: [0, 0, reach * 0.7] as V3,
        })),
      ],
      frame,
      true,
      st.base ? [] : all,
    );
  }

  // ===== the wall fixing (wardrobes) and the finished product =====
  const wallLines = lines(w, T('wallText'), CW - 28, 9.5);
  const wallH = template.templateId === 'wardrobe' ? 40 + wallLines.length * 13 + 8 : 0;
  const doneH = 260;
  if (y - wallH - doneH < bottomY) {
    w.newPage();
    y = Writer.H - M;
  }
  if (wallH) {
    w.rect(M, y - wallH, CW, wallH, { fill: AMBER });
    w.text(`! ${T('wallTitle')}`, M + 14, y - 24, { size: 14, bold: true });
    wallLines.forEach((l, k) => w.text(l, M + 14, y - 42 - k * 13, { size: 9.5 }));
    y -= wallH + 24;
  }
  w.text(T('doneTitle'), M, y - 16, { size: 20, bold: true });
  const doneBox = { x: M, y: Math.max(bottomY + 24, y - doneH + 10), w: CW, h: 0 };
  doneBox.h = y - 32 - doneBox.y;
  drawIso(
    w,
    [
      ...result.panels.map((p) => ({ box: boardBox(p), fresh: false, off: [0, 0, 0] as V3 })),
      ...fittingItems(fittings.filter((f) => f.kind !== 'slide')),
    ],
    { x: doneBox.x + 60, y: doneBox.y + 10, w: doneBox.w - 120, h: doneBox.h - 20 },
    false,
  );
  w.text(T('help', { id }), M, bottomY, { size: 9, color: MUTED });

  // footer (Figma: the product and the order on the left, the page on the right)
  w.pages.forEach((p, i) => {
    w.page = p;
    w.text(`${productName} · ${size} · ${id}`, M, M - 20, { size: 7.5, color: MUTED });
    w.text(`${i + 1} / ${w.pages.length}`, right, M - 20, {
      size: 7.5,
      color: MUTED,
      align: 'right',
    });
  });
  return doc.save();
}
