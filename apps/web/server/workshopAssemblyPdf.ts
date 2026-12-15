import {
  allMaterials,
  computeBom,
  getMaterial,
  hardwareV1,
  type GenerateResult,
  type Panel,
  type Params,
  type Rail,
  type Template,
} from '@dafna/engine';
import { PDFDocument, rgb } from 'pdf-lib';
import { translate } from '../src/i18n/translate';
import {
  LAYERED,
  ROLE,
  assemblyParts,
  assemblySteps,
  centre,
  doorHinges,
  drawIso,
  drawPictogram,
  drawerOf,
  hardwareLabel,
  isDrawer,
  isFoot,
  layerBase,
  lines,
  pictogramOf,
  pullOut,
  railBox,
  union,
  type AssemblyPart,
  type AssemblyStep,
  type Item,
} from './assemblyPdf';
import { orderPdfInput } from './orderPdf';
import {
  INK,
  LINE,
  MUTED,
  Writer,
  boardBox,
  drawLogo,
  loadFonts,
  logoHeight,
  type Box,
  type V3,
} from './pdfKit';
import type { LeadRecord } from './types';

/**
 * ADR-035: the assembly card for the workshop's assemblers (yig'uvchilar), one per application,
 * Uzbek only (the workshop's language). The founder (2026-12-15): a product is assembled in the
 * workshop or at the customer's home, so the card serves both.
 *
 * Built on the customer's assembly PDF (the same parts, letters, steps and drawings, ADR D-57),
 * with what the workshop needs on top:
 * - page 1: the order (ID, model, size in mm, decor, count, manager's note), where it is
 *   assembled (ticked by hand), the parts table (letter, Bazis name, size, edge banding, decor,
 *   count, a box to tick) and every hardware line of the BOM with its 1C name, fasteners included
 *   (Bazis file counts), per product and for the whole count;
 * - one card per step: the drawing, the parts and hardware of the step, the positions in mm
 *   measured from the engine's own geometry (shelf and hanger heights over the bottom, partition
 *   offsets, the carcass diagonal, drawer boxes and slide lengths, gaps between drawer fronts,
 *   each door's hinge model, count and side) and the checks to tick;
 * - the last page: the quality check (OTK), the packing for assembly at home, the signatures.
 * Never invented: drilling and hinge-cup positions are not in the engine (types.ts
 * `Operation`). The founder (2026-12-15): every hole is drilled on the CNC, so the card tells the
 * assembler to join by the holes, never drill by hand, and stop for the technologist on a misfit.
 * A value production has not confirmed says "tasdiqlanmagan".
 */

export interface WorkshopAssemblyInput {
  id: string;
  template: Template;
  params: Params;
  result: GenerateResult;
  /** how many of this product the application orders */
  quantity: number;
  managerNote?: string;
  /** ADR-026 update: "2026-12-04 12:30:00 · Malika" when the office changed the product */
  edited?: string;
}

export function workshopAssemblyInput(lead: LeadRecord): WorkshopAssemblyInput | null {
  const input = orderPdfInput(lead);
  if (!input) return null;
  return {
    id: lead.id,
    template: input.template,
    params: input.params,
    result: input.result,
    quantity: Math.max(1, Number(lead.quantity) || 1),
    managerNote: lead.managerNote,
    edited: lead.edited,
  };
}

const UNCONFIRMED = 'tasdiqlanmagan';

/** step title (Uzbek), as the customer's PDF names it */
const TITLE: Record<string, string> = {
  base: 'Pastki qism',
  sides: 'Yon devorlar',
  partitions: 'Oraliq devorlar',
  top: 'Yuqori qopqoq',
  back: 'Orqa devor',
  join: 'Korpuslarni birlashtirish',
  shelves: 'Polkalar va kiyim ilgichi',
  castors: "G'ildirakchalar",
  drawerBox: 'Tortma qutisi',
  drawerBottom: 'Tortma tagi',
  drawersIn: "Yo'naltiruvchilar va tortmalar",
  doors: 'Eshiklar',
  legs: 'Oyoqlar',
  modesty: "Old to'siq",
  worktop: 'Stoleshnitsa',
  rest: 'Qolgan detallar',
};

/** what to check before the next step (ticked by the assembler) */
const CHECKS: Record<string, string[]> = {
  base: ['Taglik tekis yotadi, oyoqlar bir xil balandlikda, qimirlamaydi'],
  sides: [
    "Yon devorlar taglikka 90° (go'niya bilan tekshiring)",
    'Kromkali qirralar oldinga qaragan, old qirralar bir tekislikda',
  ],
  partitions: ["Oraliq devor tik (daraja bilan), o'lchami bo'yicha joyida"],
  top: ["Yuqori qopqoq qirralari yon devorlar bilan tekis, tirqish yo'q"],
  back: [
    'Ikkala diagonal teng (yuqoridagi qiymat)',
    "Orqa devor butun perimetri bo'yicha mahkamlangan, to'lqinlanmaydi",
  ],
  join: ["Korpuslarning old va yuqori qirralari bir tekislikda, oraliq yo'q"],
  shelves: ['Polkalar gorizontal (daraja bilan), qimirlamaydi', 'Ilgich mahkam, erkin tortiladi'],
  castors: ["G'ildirakchalar erkin aylanadi, tormozi ishlaydi"],
  drawerBox: ['Quti burchaklari 90°, diagonallari teng', "Yo'naltiruvchi tomonlari bir xil"],
  drawerBottom: ["Tag oxirigacha kirgan, qiyshaymagan, quti to'g'ri burchakli qoldi"],
  drawersIn: [
    "Har bir tortma oxirigacha ravon yuradi, qisilmaydi, o'zi chiqib ketmaydi",
    'Fasadlar orasidagi tirqishlar teng, fasadlar bir tekislikda',
  ],
  doors: [
    'Eshik yopilganda atrofidagi tirqishlar teng (petlya vintlari bilan sozlang)',
    'Eshik ochilganda boshqa detalga tegmaydi, yumshoq yopilish ishlaydi',
  ],
  legs: ['Oyoqlar tik, bir xil balandlikda'],
  modesty: ["Old to'siq oyoqlar orasida tekis, mahkam"],
  worktop: ['Stoleshnitsa oyoqlar bilan tekis, stol qimirlamaydi', 'Ustki sirt tirnalmagan'],
  rest: ["Detal o'z joyida, mahkam"],
};

/** the quality check of the finished product */
const OTK = [
  'Jadvaldagi har bir detal ishlatildi, ortiqcha detal qolmadi',
  "Har bir furnitura o'rnatildi; biriktiruvchilar soni jadvalga mos",
  "Kromka butun, ko'chmagan; sirtlarda tirnalish, skol, yelim izi yo'q",
  'Mahsulot qimirlamaydi, diagonallar teng, polga tekis turadi',
  'Eshiklar va tortmalar sozlangan: tirqishlar teng, ravon ochiladi, yumshoq yopiladi',
  'Dastaklar mahkam, bir chiziqda',
  'Himoya plyonkasi olindi, mahsulot changdan tozalandi',
  'Mahsulotga ariza raqami yozilgan yorliq yopishtirildi',
];

/** packing when the product is assembled at the customer's home */
const PACKING = [
  'Har bir detalga stiker: ariza raqami + detal harfi (jadvaldagidek)',
  "Fasadlar (eshik, tortma oldi) alohida o'raladi, burchaklari himoyalanadi",
  "Furnitura va biriktiruvchilar bitta paketda, soni jadval bo'yicha sanalgan",
  'Har bir qutiga: ariza raqami, "Quti N / M", ehtiyot bo\'ling belgisi',
  "Mijozning yig'ish ko'rsatmasi (QR) va shu karta yig'uvchi bilan birga",
];

/** "old, orqa" - the banded edges of a board (local: front/back along its length) */
const EDGE_WORDS: Record<string, string> = {
  front: 'old',
  back: 'orqa',
  left: 'chap',
  right: "o'ng",
};

const MOUNT: Record<string, string> = {
  inset: 'ichki (korpus ichida)',
  half_overlay: 'yarim ustma',
  full_overlay: "to'liq ustma",
};

const BLUE = rgb(0, 0.624, 0.89);
const WHITE = rgb(1, 1, 1);
const HEAD = rgb(0.93, 0.94, 0.95);
const NOTE = rgb(1, 0.96, 0.88);
const CHECK = rgb(0.9, 0.97, 0.93);

const r = (mm: number) => Math.round(mm);

export async function buildWorkshopAssemblyPdf(input: WorkshopAssemblyInput): Promise<Uint8Array> {
  const { id, template, params, result } = input;
  const quantity = Math.max(1, input.quantity);
  const doc = await PDFDocument.create();
  doc.setTitle(`Dafna — sex uchun yig'ish kartasi ${id}`);
  doc.setProducer('Dafna configurator');
  const w = new Writer(doc, await loadFonts(doc));
  const M = Writer.M;
  const right = Writer.W - M;
  const CW = right - M;
  const bottomY = M + 14;
  let y = 0;
  const ensure = (h: number) => {
    if (y - h < bottomY) {
      w.newPage();
      y = Writer.H - M;
    }
  };

  const productName = template.bazis
    ? (template.bazis.names.uz ?? template.templateId)
    : translate('uz', `product.${template.templateId}`);
  const dims = result.dimensions;
  const size = dims
    ? `${r(dims.widthMm)} × ${r(dims.depthMm)} × ${r(dims.heightMm)} mm`
    : `${params.width} × ${params.depth} × ${params.height} mm`;

  const steps = assemblySteps(template, params, result);
  const stepOf = new Map<string, number>();
  steps.forEach((s, i) => s.panels.forEach((p, k) => stepOf.set(p.id, i * 1000 + k)));
  const parts = assemblyParts(result, (pid) => stepOf.get(pid) ?? 1e9);
  const letterOf = new Map<string, string>();
  for (const part of parts) for (const pid of part.panelIds) letterOf.set(pid, part.letter);
  const panelById = new Map(result.panels.map((p) => [p.id, p]));
  const all = result.panels.map(boardBox);
  const product = union(all);
  const reach = Math.max(...[0, 1, 2].map((k) => product.max[k]! - product.min[k]!));
  const bom = computeBom(template, params, result);
  const doors = doorHinges(params, result);
  const feet = result.panels.filter(isFoot).length;

  const decorOf = (material: string) => {
    const m = getMaterial(allMaterials, material);
    if (!m) return material;
    return m.code ? `${translate('uz', m.decorName)} (${m.code})` : translate('uz', m.decorName);
  };
  const partName = (p: AssemblyPart) => {
    const label = panelById.get(p.panelIds[0]!)?.label;
    const name = ROLE.uz[p.role] ?? p.role;
    return label ? `${name} — ${label}` : name;
  };
  const edgesOf = (p: AssemblyPart) => {
    const board = panelById.get(p.panelIds[0]!);
    if (!board) return '';
    const banded = (['front', 'back', 'left', 'right'] as const).filter(
      (s) => board.edges[s].bandId,
    );
    if (banded.length === 0) return "yo'q";
    if (banded.length === 4) return '4 tomon';
    return banded.map((s) => EDGE_WORDS[s]).join(', ');
  };
  const qty = (n: number, unit: string) =>
    `${unit === 'm' ? n.toFixed(2) : n} ${unit === 'pair' ? 'juft' : unit === 'm' ? 'm' : 'dona'}`;

  // ===================== page 1 =====================
  w.newPage();
  drawLogo(w, M, Writer.H - M, 80);
  w.text(`Ariza ${id}`, right, Writer.H - M - 15, { size: 11, bold: true, align: 'right' });
  y = Writer.H - M - logoHeight(80) - 28;
  w.text("Sex uchun yig'ish kartasi", M, y, { size: 21, bold: true });
  y -= 22;
  w.text(`${productName} · ${size}`, M, y, { size: 11.5, color: MUTED });
  y -= 18;

  // the order
  const decors = [...new Set(parts.map((p) => decorOf(p.material)))];
  const info: [string, string][] = [
    ['Mahsulot', productName],
    ["Gabarit (en × chuqurlik × bo'y)", size],
    ['Dekor', decors.join('; ')],
    ['Soni', `${quantity} dona`],
  ];
  for (const [k, v] of info) {
    w.text(k, M, y, { size: 9, color: MUTED });
    w.text(v, M + 160, y, { size: 9.5, bold: true, maxWidth: CW - 160 });
    y -= 14;
  }
  const notes = [
    ...(input.managerNote?.trim() ? [`Menejer izohi: ${input.managerNote.trim()}`] : []),
    ...(input.edited
      ? [`Telefonda o'zgartirilgan (${input.edited}): karta yangi holat bo'yicha`]
      : []),
  ].flatMap((n) => lines(w, n, CW - 20, 9));
  if (notes.length) {
    y -= 4;
    const h = notes.length * 12 + 10;
    w.rect(M, y - h + 10, CW, h, { fill: NOTE });
    notes.forEach((l, k) => w.text(l, M + 10, y - k * 12, { size: 9, bold: k === 0 }));
    y -= h + 2;
  }

  // where it is assembled, who did it
  y -= 8;
  const box = (x: number, yy: number) => w.rect(x, yy - 1.5, 9, 9, { stroke: INK, width: 0.8 });
  w.text("Qayerda yig'iladi:", M, y, { size: 9.5, bold: true });
  box(M + 108, y);
  w.text("Sexda to'liq yig'iladi", M + 122, y, { size: 9.5 });
  box(M + 260, y);
  w.text('Mijoz uyida (qadoqlanadi, oxirgi sahifa)', M + 274, y, { size: 9.5 });
  y -= 20;
  const sig = (label: string, x: number, width: number) => {
    w.text(label, x, y, { size: 9, color: MUTED });
    w.line(x + w.width(label, 9) + 4, y - 2, x + width - 10, y - 2, LINE, 0.6);
  };
  sig("Yig'uvchi:", M, CW * 0.4);
  sig('Boshlandi:', M + CW * 0.4, CW * 0.3);
  sig('Tugadi:', M + CW * 0.7, CW * 0.3);
  y -= 26;

  // tools
  const tools =
    "Teshiklar CNC'da ochilgan (asoschi, 2026-12-15): detallarni teshiklari bo'yicha biriktiring. Asboblar: shurupovert, bitalar PH2 va olti qirrali 4 mm (konfirmat), ruletka, go'niya, daraja (uroven), rezina bolg'a. Yumshoq, toza stolda / polda ishlang.";
  const toolLines = lines(w, tools, CW - 20, 9);
  const th = toolLines.length * 12 + 10;
  w.rect(M, y - th + 10, CW, th, { fill: CHECK });
  toolLines.forEach((l, k) => w.text(l, M + 10, y - k * 12, { size: 9 }));
  y -= th + 14;

  // the parts table
  w.text('Detallar', M, y, { size: 15, bold: true });
  w.text(`1 ta mahsulot uchun${quantity > 1 ? `; jami × ${quantity}` : ''}`, right, y, {
    size: 9,
    color: MUTED,
    align: 'right',
  });
  y -= 8;
  const cols = [
    { t: '', x: M + 2 },
    { t: 'Harf', x: M + 18 },
    { t: 'Nomi', x: M + 46 },
    { t: "O'lcham, mm", x: M + 218 },
    { t: 'Kromka', x: M + 316 },
    { t: 'Dekor', x: M + 392 },
    { t: 'Soni', x: right - 4, align: 'right' as const },
  ];
  const tableHead = () => {
    w.rect(M, y - 16, CW, 16, { fill: HEAD });
    for (const c of cols)
      if (c.t) w.text(c.t, c.x, y - 11, { size: 8, bold: true, align: c.align ?? 'left' });
    y -= 16;
  };
  tableHead();
  for (const p of parts) {
    if (y - 17 < bottomY) {
      w.newPage();
      y = Writer.H - M;
      tableHead();
    }
    const yy = y - 12;
    box(M + 3, yy + 1);
    w.page.drawCircle({ x: M + 26, y: yy + 3, size: 6.5, color: INK });
    w.text(p.letter, M + 26, yy, { size: 7.5, bold: true, color: WHITE, align: 'center' });
    w.text(partName(p), M + 46, yy, { size: 8, bold: true, maxWidth: 168 });
    w.text(
      `${p.lengthMm} × ${p.widthMm} × ${p.thicknessMm}${p.layers > 1 ? ` (${p.layers} qatlam)` : ''}`,
      M + 218,
      yy,
      { size: 8, maxWidth: 94 },
    );
    w.text(edgesOf(p), M + 316, yy, { size: 8, maxWidth: 72 });
    w.text(decorOf(p.material), M + 392, yy, {
      size: 7.5,
      color: MUTED,
      maxWidth: right - M - 392 - 40,
    });
    w.text(quantity > 1 ? `${p.count} / ${p.count * quantity}` : String(p.count), right - 4, yy, {
      size: 9,
      bold: true,
      align: 'right',
    });
    w.line(M, y - 17, right, y - 17, LINE, 0.4);
    y -= 17;
  }
  y -= 6;
  w.text(
    "Kromka: detalning qaysi qirrasi kromkalangan (old/orqa — uzun tomonlar, chap/o'ng — qisqa tomonlar).",
    M,
    y - 4,
    { size: 7.5, color: MUTED },
  );
  y -= 26;

  // the hardware, fasteners included
  const hw = bom.filter((b) => b.kind === 'hardware');
  const hwRows: { ref: string; name: string; erp: string; n: number; unit: string }[] = hw.map(
    (b) => ({
      ref: b.ref,
      name: hardwareLabel(b.ref, 'uz'),
      erp: hardwareV1.items.find((i) => i.id === b.ref)?.erpName ?? '',
      n: b.qty,
      unit: b.unit,
    }),
  );
  // D-28: the fasteners (connectors, screws, dowels, shelf pins) are not in the BOM; the Bazis
  // file lists them, and the assembler needs them counted
  for (const h of result.hardware ?? [])
    if (!hwRows.some((x) => x.ref === h.ref)) {
      const item = hardwareV1.items.find((i) => i.id === h.ref);
      hwRows.push({
        ref: h.ref,
        name: hardwareLabel(h.ref, 'uz'),
        erp: item?.erpName ?? '',
        n: h.qty,
        unit: item?.unit ?? 'pcs',
      });
    }
  if (feet > 0 && !hw.some((b) => hardwareV1.items.find((i) => i.id === b.ref)?.kind === 'foot'))
    hwRows.push({ ref: 'foot', name: hardwareLabel('foot', 'uz'), erp: '', n: feet, unit: 'pcs' });
  if (result.rails.length > 0 && !hwRows.some((h) => h.ref.startsWith('hanger')))
    for (const rail of result.rails)
      hwRows.push({
        ref: 'rail_oval_25',
        name: `Kiyim trubasi, ${r(rail.lengthMm)} mm ga kesilgan`,
        erp: '',
        n: 1,
        unit: 'pcs',
      });
  if (hwRows.length > 0) {
    ensure(40 + Math.min(hwRows.length, 6) * 24);
    w.text('Furnitura va biriktiruvchilar', M, y, { size: 15, bold: true });
    w.text(quantity > 1 ? `1 ta uchun / jami × ${quantity}` : '1 ta mahsulot uchun', right, y, {
      size: 9,
      color: MUTED,
      align: 'right',
    });
    y -= 22;
    for (const h of hwRows) {
      const rowH = h.erp ? 24 : 16;
      ensure(rowH + 2);
      box(M + 3, y + 1);
      const icon = pictogramOf(h.ref);
      if (icon) drawPictogram(w, icon, M + 18, y + 10, 12);
      w.text(h.name, M + 36, y, { size: 9, bold: true, maxWidth: CW - 150 });
      if (h.erp) w.text(h.erp, M + 36, y - 10, { size: 7, color: MUTED, maxWidth: CW - 150 });
      w.text(
        quantity > 1 ? `${qty(h.n, h.unit)} / ${qty(h.n * quantity, h.unit)}` : qty(h.n, h.unit),
        right,
        y,
        { size: 9.5, bold: true, align: 'right' },
      );
      y -= rowH;
    }
    y -= 4;
    w.text(
      'Biriktiruvchilar (konfirmat, ekssentrik, shkant) soni — Dafnaning Bazis faylidan.',
      M,
      y,
      { size: 7.5, color: MUTED },
    );
    y -= 12;
  }
  w.text(
    "Barcha teshiklar CNC'da ochilgan: qo'lda teshik ochmang. Teshik mos kelmasa, yig'ishni to'xtatib texnologga ayting.",
    M,
    y,
    { size: 7.5, color: MUTED },
  );

  // ===================== the steps =====================
  w.newPage();
  y = Writer.H - M;
  const built: Panel[] = [];
  const builtRails: Rail[] = [];
  const PAD = 12;
  const DRAW_H = 170;
  const drawers = [...new Set(result.panels.filter(isDrawer).map(drawerOf))];
  const boxes = (pred: (p: Panel) => boolean) => result.panels.filter(pred).map(boardBox);
  /** the top face of the bottom board right below a point (the shelves' zero) */
  const bottoms = boxes((p) => p.role === 'bottom');
  const floorUnder = (b: Box) => {
    const below = bottoms.filter(
      (x) => x.max[1] <= b.min[1] + 1 && x.min[0] < b.max[0] && x.max[0] > b.min[0],
    );
    return below.length ? Math.max(...below.map((x) => x.max[1])) : 0;
  };
  const carcass = (() => {
    const c = boxes((p) => ['side', 'top', 'bottom'].includes(p.role));
    return c.length ? union(c) : null;
  })();

  /** the step's measured positions (mm), from the engine's geometry */
  const measures = (st: AssemblyStep): string[] => {
    const out: string[] = [];
    const L = (p: Panel) => letterOf.get(p.id) ?? '';
    switch (st.key) {
      case 'base': {
        for (const p of st.panels.filter((q) => q.role === 'bottom'))
          out.push(`${L(p)} — taglik ${p.lengthMm} × ${p.widthMm} mm`);
        const footRef = (result.hardware ?? []).find(
          (h) => hardwareV1.items.find((i) => i.id === h.ref)?.kind === 'foot',
        );
        const nFeet = feet || footRef?.qty || 0;
        if (nFeet) out.push(`Oyoqchalar: ${nFeet} dona, taglik ostiga`);
        break;
      }
      case 'sides': {
        const sides = st.panels.filter((q) => q.role === 'side');
        const bottom = bottoms[0];
        for (const p of sides) {
          const b = boardBox(p);
          const on = bottom && b.min[1] >= bottom.max[1] - 1;
          out.push(
            `${L(p)} — ${p.label ?? 'yon devor'} ${p.lengthMm} × ${p.widthMm} mm: ${
              on ? 'taglik ustiga qo‘yiladi' : 'taglik uning ichki tomoniga kiradi'
            }`,
          );
        }
        break;
      }
      case 'partitions': {
        for (const p of st.panels) {
          const b = boardBox(p);
          out.push(
            `${L(p)} — chap tashqi qirradan oraliq devorning chap yuzigacha ${r(b.min[0] - product.min[0])} mm`,
          );
        }
        break;
      }
      case 'top': {
        for (const p of st.panels) out.push(`${L(p)} — ${p.lengthMm} × ${p.widthMm} mm`);
        break;
      }
      case 'back': {
        if (carcass) {
          const W = carcass.max[0] - carcass.min[0];
          const H = carcass.max[1] - carcass.min[1];
          out.push(
            `Korpus old tomoni ${r(W)} × ${r(H)} mm — diagonal ${r(Math.hypot(W, H))} mm; farqi 2 mm dan oshmasin (${UNCONFIRMED})`,
          );
        }
        for (const p of st.panels)
          out.push(`${L(p)} — orqa devor ${p.lengthMm} × ${p.widthMm} × ${p.thicknessMm} mm`);
        break;
      }
      case 'shelves': {
        const shelves = st.panels
          .filter((q) => q.role === 'shelf')
          .sort((a, b) => boardBox(a).min[1] - boardBox(b).min[1]);
        for (const p of shelves) {
          const b = boardBox(p);
          out.push(
            `${L(p)} — ${p.label ?? 'polka'}: tagi taglik ustidan ${r(b.min[1] - floorUnder(b))} mm${
              p.id.endsWith('-fixed') ? ', qo‘zg‘almas (vint bilan)' : ''
            }`,
          );
        }
        for (const rail of st.rails) {
          const b = railBox(rail);
          out.push(
            `${rail.axis === 'z' ? 'Tortma ilgich' : 'Kiyim trubasi'} ${r(rail.lengthMm)} mm: o'qi taglik ustidan ${r(
              rail.position[1] - floorUnder(b),
            )} mm${rail.axis === 'z' ? ', oldinga tortiladi (yuqori polka tagiga)' : ''}`,
          );
        }
        break;
      }
      case 'drawerBox': {
        const first = drawers[0];
        const own = result.panels.filter(
          (p) => isDrawer(p) && drawerOf(p) === first && p.role !== 'drawer_front',
        );
        if (own.length) {
          const b = union(own.map(boardBox));
          out.push(
            `Quti tashqi o'lchami: ${r(b.max[0] - b.min[0])} × ${r(b.max[2] - b.min[2])} × ${r(
              b.max[1] - b.min[1],
            )} mm (en × chuqurlik × bo'y)${drawers.length > 1 ? ` — ${drawers.length} ta bir xil` : ''}`,
          );
        }
        break;
      }
      case 'drawersIn': {
        const side = result.panels.find((p) => p.role === 'drawer_side');
        const slide = st.hardware.find(
          (ref) => hardwareV1.items.find((i) => i.id === ref)?.kind === 'slide',
        );
        if (side && slide)
          out.push(
            `${hardwareLabel(slide, 'uz')}: uzunligi ${r(boardBox(side).max[2] - boardBox(side).min[2])} mm (tortma yonining chuqurligi), har tortmaga 1 juft`,
          );
        const fronts = result.panels
          .filter((p) => p.role === 'drawer_front')
          .map((p) => ({ p, b: boardBox(p) }))
          .sort((a, b) => a.b.min[1] - b.b.min[1]);
        for (const { p, b } of fronts)
          out.push(
            `${L(p)} — fasad ${p.lengthMm} × ${p.widthMm} mm: pastki qirrasi poldan ${r(b.min[1])} mm`,
          );
        const gaps = fronts
          .slice(1)
          .map((f, k) => f.b.min[1] - fronts[k]!.b.max[1])
          .filter((g) => g > 0.1 && g < 20)
          .map((g) => Math.round(g * 10) / 10);
        if (gaps.length)
          out.push(`Fasadlar orasidagi tirqish: ${[...new Set(gaps)].join(' / ')} mm`);
        break;
      }
      case 'doors': {
        doors.forEach((d, k) => {
          const side =
            d.side === 'left' ? 'chap tomonda' : d.side === 'right' ? "o'ng tomonda" : '';
          out.push(
            `${k + 1}-eshik (${L(d.panel)}) ${d.panel.lengthMm} × ${d.panel.widthMm} mm, ${
              MOUNT[d.panel.hingeMount ?? ''] ?? ''
            }: ${hardwareLabel(d.hinge, 'uz')} × ${d.count}${side ? `, petlyalar ${side}` : ''}`.replace(
              ', :',
              ':',
            ),
          );
        });
        const plate = doors.find((d) => d.plate)?.plate;
        if (plate) out.push(`Har bir petlyaga bitta ${hardwareLabel(plate, 'uz')}`);
        break;
      }
      case 'legs':
      case 'modesty':
      case 'worktop': {
        const seen = new Set<string>();
        for (const p of st.panels) {
          if (LAYERED.has(p.role) && seen.has(layerBase(p.id))) continue;
          seen.add(layerBase(p.id));
          out.push(
            `${L(p)} — ${p.label ?? ROLE.uz[p.role] ?? p.role} ${p.lengthMm} × ${p.widthMm} mm`,
          );
        }
        break;
      }
      default:
        break;
    }
    return out;
  };

  steps.forEach((st, i) => {
    const counts = new Map<string, number>();
    for (const p of st.panels) {
      const l = letterOf.get(p.id);
      if (l) counts.set(l, (counts.get(l) ?? 0) + 1);
    }
    for (const part of parts)
      if (part.layers > 1 && counts.has(part.letter))
        counts.set(part.letter, Math.round(counts.get(part.letter)! / part.layers));
    const chips = [
      ...[...counts].sort().map(([l, n]) => `${l} × ${n}`),
      ...st.hardware.map((ref) => hardwareLabel(ref, 'uz')),
    ];
    const title = TITLE[st.key] ?? st.key;
    const chipLine = lines(w, chips.join('   ·   '), CW - 2 * PAD, 8.5, true);
    const meas = measures(st).flatMap((m) => lines(w, `•  ${m}`, CW - 2 * PAD - 10, 8.5));
    const checks = (CHECKS[st.key] ?? []).flatMap((c) => lines(w, c, CW - 2 * PAD - 24, 8.5));
    const headH = 26 + chipLine.length * 11;
    const measH = meas.length ? 16 + meas.length * 11.5 : 0;
    const checkH = checks.length ? 16 + checks.length * 12 : 0;
    const cardH = PAD + headH + DRAW_H + measH + checkH + PAD;
    if (y - cardH < bottomY) {
      w.newPage();
      y = Writer.H - M;
    }
    const top = y;
    w.rect(M, top - cardH, CW, cardH, { stroke: LINE, width: 0.7 });
    w.page.drawCircle({ x: M + PAD + 11, y: top - PAD - 11, size: 11, color: BLUE });
    w.text(String(i + 1), M + PAD + 11, top - PAD - 15, {
      size: 11,
      bold: true,
      color: WHITE,
      align: 'center',
    });
    w.text(title, M + PAD + 30, top - PAD - 15, { size: 13, bold: true });
    chipLine.forEach((l, k) =>
      w.text(l, M + PAD, top - PAD - 34 - k * 11, { size: 8.5, bold: true, color: MUTED }),
    );
    let yy = top - PAD - headH;
    drawStep(st, { x: M + PAD + 40, y: yy - DRAW_H + 8, w: CW - 2 * PAD - 80, h: DRAW_H - 16 });
    yy -= DRAW_H;
    if (meas.length) {
      w.text("O'lchamlar va joylashuv", M + PAD, yy - 10, { size: 9.5, bold: true });
      meas.forEach((l, k) => w.text(l, M + PAD + 4, yy - 24 - k * 11.5, { size: 8.5 }));
      yy -= measH;
    }
    if (checks.length) {
      w.rect(M + PAD, yy - checkH + 4, CW - 2 * PAD, checkH - 4, { fill: CHECK });
      w.text('Tekshiring', M + PAD + 8, yy - 10, { size: 9.5, bold: true });
      checks.forEach((l, k) => {
        box(M + PAD + 8, yy - 24 - k * 12);
        w.text(l, M + PAD + 24, yy - 24 - k * 12, { size: 8.5 });
      });
    }
    y = top - cardH - 12;
    if (st.view !== 'join') {
      built.push(...st.panels);
      builtRails.push(...st.rails);
    }
  });

  /** the drawing of one step: the customer PDF's drawing, the same letters */
  function drawStep(st: AssemblyStep, frame: { x: number; y: number; w: number; h: number }) {
    const old = (ps: Panel[]): Item[] =>
      ps.map((p) => ({ box: boardBox(p), fresh: false, off: [0, 0, 0] as V3 }));
    const oldRails: Item[] = builtRails.map((rl) => ({
      box: railBox(rl),
      fresh: false,
      off: [0, 0, 0] as V3,
    }));
    if (st.view === 'drawer-box' || st.view === 'drawer-bottom') {
      const own = result.panels.filter((p) => isDrawer(p) && drawerOf(p) === drawers[0]);
      const b = union(own.map(boardBox));
      const rr = Math.max(...[0, 1, 2].map((k) => b.max[k]! - b.min[k]!));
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
                    ? ([(centre(boardBox(p))[0] < centre(b)[0] ? -1 : 1) * rr * 0.3, 0, 0] as V3)
                    : p.role === 'drawer_back'
                      ? ([0, 0, -rr * 0.35] as V3)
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
                    ? [0, 0, -rr * 1.05]
                    : [0, -rr * 0.4, 0]) as V3,
                })),
            ];
      drawIso(w, items, frame, true);
      return;
    }
    if (st.view === 'drawers-in') {
      drawIso(
        w,
        [
          ...old(built.filter((p) => !isDrawer(p))),
          ...oldRails,
          ...result.panels.filter(isDrawer).map((p) => ({
            box: boardBox(p),
            fresh: true,
            off: [0, 0, reach * 0.55] as V3,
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
      const bx = built.filter((p) => p.role === 'bottom').map(boardBox);
      const split = Math.max(...bx.map((b) => b.min[0]));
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
        ...st.panels.map((p) => ({
          box: boardBox(p),
          fresh: true,
          off: st.base
            ? ((isFoot(p) ? [0, -reach * 0.12, 0] : [0, 0, 0]) as V3)
            : pullOut(p, product, reach),
          label: p.role === 'door' ? doorNo.get(p.id) : letterOf.get(p.id),
          number: p.role === 'door',
          arrow: !LAYERED.has(p.role) || layerBase(p.id) === p.id,
        })),
        ...st.rails.map((rl) => ({
          box: railBox(rl),
          fresh: true,
          off: [0, 0, reach * 0.7] as V3,
        })),
      ],
      frame,
      true,
      st.base ? [] : all,
    );
  }

  // ===================== OTK, packing, signatures =====================
  const otk = OTK.flatMap((c) => lines(w, c, CW - 40, 9));
  const wardrobe = template.productType === 'wardrobe';
  const pack = [
    ...PACKING,
    ...(wardrobe ? ["Shkaf mijoz uyida devorga albatta mahkamlanadi (ag'darilmasin)"] : []),
  ].flatMap((c) => lines(w, c, CW - 40, 9));
  const finalH = 30 + otk.length * 14 + 40 + pack.length * 14 + 90;
  ensure(finalH);
  w.text('Sifat nazorati (OTK)', M, y - 6, { size: 15, bold: true });
  y -= 26;
  for (const l of otk) {
    box(M + 4, y);
    w.text(l, M + 20, y, { size: 9 });
    y -= 14;
  }
  y -= 18;
  w.text("Qadoqlash (mijoz uyida yig'ilsa)", M, y, { size: 15, bold: true });
  y -= 20;
  for (const l of pack) {
    box(M + 4, y);
    w.text(l, M + 20, y, { size: 9 });
    y -= 14;
  }
  y -= 30;
  sig("Yig'uvchi:", M, CW * 0.36);
  sig('OTK:', M + CW * 0.36, CW * 0.34);
  sig('Sana:', M + CW * 0.7, CW * 0.3);

  // footer
  w.pages.forEach((p, i) => {
    w.page = p;
    w.text(`Sex uchun · ${productName} · ${size} · ${id}`, M, M - 20, { size: 7.5, color: MUTED });
    w.text(`${i + 1} / ${w.pages.length}`, right, M - 20, {
      size: 7.5,
      color: MUTED,
      align: 'right',
    });
  });
  return doc.save();
}
