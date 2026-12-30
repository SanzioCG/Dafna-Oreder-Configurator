import {
  allMaterials,
  collectionHardware,
  computeBom,
  getMaterial,
  hardwareV1,
  modelFittings,
  type GenerateResult,
  type Panel,
  type Params,
  type Template,
} from '@dafna/engine';
import { PDFDocument, rgb } from 'pdf-lib';
import { translate } from '../src/i18n/translate';
import {
  assemblyParts,
  drawIso,
  fittingItems,
  hardwareLabel,
  railBox,
  type AssemblyPart,
} from './assemblyPdf';
import { orderPdfInput } from './orderPdf';
import {
  DIM,
  FILL,
  INK,
  MUTED,
  Writer,
  boardBox,
  drawLogo,
  loadFonts,
  type Box,
  type V3,
} from './pdfKit';
import { drawFitting, drawSlideSection, slideBoxes } from './pdfFittings';
import type { LeadRecord } from './types';

/**
 * ADR-035 (update 2026-12-17): the masters' drawing ("чертеж"), one per application, laid out as
 * the founder's example from Dafna's Bazis (order 5263, "шкаф комбинированный"): A4 sheets,
 * landscape, in Russian as the masters read Bazis (sheet 1 the views, sheet 2 3D + specs):
 * - the front, side and top views of the product, thin lines (what is behind shows through),
 *   the overall size dimensioned, every part pointed at by its position number;
 * - "Спецификация на панели": position, material, part name, the finished size, count, the edge
 *   banding [LLWW] (L1 = a banded long edge, W1 = a banded short edge);
 * - "Спецификация на фурнитуру и покупные изделия": every hardware line, fasteners included (the
 *   Bazis file's counts), per product and per order;
 * - the title block: product, order (application ID), count, parts per product / per order,
 *   creator, scale, date.
 * Nothing invented: grooves, milling and drilling are not in the engine (types.ts `Operation`),
 * so the sheet has no such columns; the holes are drilled on the CNC (founder, 2026-12-15).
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
  /** the sheet's date, "16.12.26" (default: today) */
  date?: string;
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

/** a part's name on the sheet: its Bazis name, else the role in Russian */
const ROLE_RU: Record<string, string> = {
  side: 'Бок',
  top: 'Крышка',
  bottom: 'Дно',
  partition: 'Стойка',
  back: 'ХДФ',
  plinth: 'Цоколь',
  door: 'Фасад',
  shelf: 'Полка',
  drawer_front: 'Фасад ящика',
  drawer_side: 'Бок ящика',
  drawer_back: 'Задник ящика',
  drawer_bottom: 'Дно ящика',
  worktop: 'Столешница',
  leg: 'Опора',
  modesty: 'Царга',
};

const KIND_RU: Record<string, string> = { ldsp: 'ЛДСП', hdf: 'ХДФ', mdf: 'МДФ', metal: 'Металл' };

/** "L1L1W1W1": which edges are banded (long = front / back of the board, short = left / right) */
export function edgeCode(p: Panel): string {
  const L = [p.edges.front, p.edges.back].filter((e) => e.bandId).length;
  const W = [p.edges.left, p.edges.right].filter((e) => e.bandId).length;
  return 'L1'.repeat(L) + 'W1'.repeat(W);
}

/** the hardware's name as the masters know it: the 1C (Russian) name, else the catalogue's */
function hardwareName(ref: string): string {
  const erp = hardwareV1.items.find((i) => i.id === ref)?.erpName ?? '';
  const ru = erp.split('/')[0]!.trim();
  return ru || hardwareLabel(ref, 'ru');
}

/** "ЛДСП Кроношпан 4,57 Кашемир 16мм #5981 BS" */
function materialName(id: string): string {
  const m = getMaterial(allMaterials, id);
  if (!m) return id;
  const kind = KIND_RU[m.kind] ?? '';
  // the supplier's name ("Кроношпан 4,57 Кашемир 16мм #5981 BS") says it all, as in Bazis
  if (m.code) return `${kind} ${m.code}`.trim();
  return [kind, translate('ru', m.decorName), `${m.thicknessMm}мм`].filter(Boolean).join(' ');
}

export interface DrawingRow {
  position: number;
  material: string;
  name: string;
  lengthMm: number;
  widthMm: number;
  count: number;
  edges: string;
  panelIds: string[];
}

/** the panel specification: one position per identical part, numbered round the drawing */
export function drawingRows(result: GenerateResult): DrawingRow[] {
  const byId = new Map(result.panels.map((p) => [p.id, p]));
  // founder 2026-12-17: the numbers run in order round the drawing (1, 2, 3…), as Bazis puts
  // them: the parts in the upper half of the front view (their numbers above it) left to right,
  // then the lower half (numbers below it), then the parts shown on the side view, top down
  const all = result.panels.map(boardBox);
  const midY = (Math.min(...all.map((b) => b.min[1])) + Math.max(...all.map((b) => b.max[1]))) / 2;
  const place = (part: AssemblyPart) => {
    const p = byId.get(part.panelIds[0]!)!;
    const b = boardBox(p);
    const y = (b.min[1] + b.max[1]) / 2;
    return { group: fromSide(p) ? 2 : y >= midY ? 0 : 1, y, x: (b.min[0] + b.max[0]) / 2 };
  };
  const parts = assemblyParts(result)
    .map((part) => ({ part, at: place(part) }))
    .sort(
      (a, b) =>
        a.at.group - b.at.group ||
        (a.at.group === 2 ? b.at.y - a.at.y : a.at.x - b.at.x) ||
        b.at.y - a.at.y ||
        a.part.role.localeCompare(b.part.role),
    )
    .map((e) => e.part);
  return parts.map((part: AssemblyPart, i) => {
    const first = byId.get(part.panelIds[0]!)!;
    return {
      position: i + 1,
      material: materialName(part.material),
      name: first.label ?? ROLE_RU[part.role] ?? part.role,
      lengthMm: part.lengthMm,
      widthMm: part.widthMm,
      count: part.count,
      edges: edgeCode(first) + (part.layers > 1 ? ` (${part.layers} сл.)` : ''),
      panelIds: part.panelIds,
    };
  });
}

/** a clear opening between two horizontal boards of one section (mm, product coordinates) */
export interface Gap {
  /** the section's inner faces */
  x0: number;
  x1: number;
  /** the top face of the board below, the bottom face of the board above */
  y0: number;
  y1: number;
}

const VERTICAL = new Set(['side', 'partition', 'leg']);
const HORIZONTAL = new Set(['bottom', 'top', 'shelf', 'worktop']);

/**
 * founder 2026-12-17: the distances between the shelves - in each section (between two vertical
 * boards) the clear height of every opening from the bottom up, as on the engine's geometry
 */
export function shelfGaps(result: GenerateResult): Gap[] {
  const boxes = (set: Set<string>) => result.panels.filter((p) => set.has(p.role)).map(boardBox);
  const verticals = boxes(VERTICAL).sort((a, b) => a.min[0] - b.min[0]);
  const horizontals = boxes(HORIZONTAL);
  const out: Gap[] = [];
  for (let i = 0; i + 1 < verticals.length; i++) {
    const x0 = verticals[i]!.max[0];
    const x1 = verticals[i + 1]!.min[0];
    if (x1 - x0 < 60) continue;
    const mid = (x0 + x1) / 2;
    // the boards across this section, bottom up (a board must reach over its middle)
    const across = horizontals
      .filter((b) => b.min[0] <= mid && b.max[0] >= mid)
      .sort((a, b) => a.min[1] - b.min[1]);
    for (let j = 0; j + 1 < across.length; j++) {
      const y0 = across[j]!.max[1];
      const y1 = across[j + 1]!.min[1];
      if (y1 - y0 >= 30) out.push({ x0, x1, y0, y1 });
    }
  }
  return out;
}

/** the back and the drawer boxes are pointed at on the side view (on the front they are hidden) */
const fromSide = (p: Panel) =>
  p.role === 'back' || (p.role.startsWith('drawer_') && p.role !== 'drawer_front');

const THIN = rgb(0.25, 0.27, 0.3);
const LIGHT = rgb(0.6, 0.62, 0.66);
// founder 2026-12-17: the look of a Bazis sheet - thin black lines, black sizes
const BIG_DIM = { color: INK, size: 10, bold: true, width: 0.35 };
const SMALL_DIM = { color: INK, size: 7.5, width: 0.25 };
const PART_DIM = { color: INK, size: 8.5, bold: true, width: 0.3 };
const fmt = (n: number) => String(Math.round(n * 10) / 10).replace('.', ',');

export async function buildWorkshopAssemblyPdf(input: WorkshopAssemblyInput): Promise<Uint8Array> {
  const { id, template, params, result } = input;
  const quantity = Math.max(1, input.quantity);
  const doc = await PDFDocument.create();
  doc.setTitle(`Dafna — чертеж ${id}`);
  doc.setProducer('Dafna configurator');
  const w = new Writer(doc, await loadFonts(doc));
  const PW = Writer.H; // landscape
  const PH = Writer.W;
  const M = 20;
  const TB = 44;
  const tbY = M;
  const sheets: ReturnType<typeof doc.addPage>[] = [];

  const productName = template.bazis
    ? (template.bazis.names.ru ?? template.bazis.names.uz ?? template.templateId)
    : template.templateId;
  const rows = drawingRows(result);
  const boards = result.panels.filter((p) => p.role !== 'frame');
  const all = [...result.panels.map(boardBox), ...result.rails.map(railBox)];
  const fittings = modelFittings(template, result);
  const bought = fittings.filter((f) => f.kind !== 'slide');
  const lo = [0, 1, 2].map((k) => Math.min(...all.map((b) => b.min[k]!)));
  // ADR-049: a product on feet stands on the floor, as its height is given
  if (fittings.some((f) => f.kind === 'foot')) lo[1] = Math.min(lo[1]!, 0);
  const hi = [0, 1, 2].map((k) => Math.max(...all.map((b) => b.max[k]!)));
  const [W, H, D] = [hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!];
  const dims = result.dimensions;
  const label = (n: number | undefined, fallback: number) => String(Math.round(n ?? fallback));
  const date =
    input.date ??
    new Date().toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit' });
  const perProduct = rows.reduce((s, r) => s + r.count, 0);

  // founder 2026-12-17: more than one sheet is fine - sheet 1 the views as large as they go,
  // sheet 2 the product in 3D and the specifications
  const area = { x: M + 40, y: tbY + TB + 30, w: PW - 2 * M - 110, h: PH - 2 * M - TB - 104 };
  const gap = 56;
  // the front (W × H) and the side (D × H) side by side; the top (W × D) under the front
  const k = Math.min((area.w - gap - 40) / (W + D), (area.h - gap) / (H + D));
  const scale = `1:${fmt(72 / 25.4 / k)}`;

  /** a new sheet: the frame, the title block, the order ID and "Лист n / N" */
  const sheet = () => {
    const n = sheets.length + 1;
    w.page = doc.addPage([PW, PH]);
    w.pages.push(w.page);
    sheets.push(w.page);
    w.rect(M, M, PW - 2 * M, PH - 2 * M, { stroke: INK, width: 0.7 });
    w.line(M, tbY + TB, PW - M, tbY + TB, INK, 0.7);
    const cols = [M, M + 230, M + 280, M + 390, M + 446, M + 476, M + 536, M + 630, PW - M - 112];
    for (const x of cols.slice(1)) w.line(x, tbY, x, tbY + TB, INK, 0.45);
    w.line(cols[1]!, tbY + TB / 2, cols[8]!, tbY + TB / 2, INK, 0.35);
    w.text(productName, cols[0]! + 8, tbY + 16, { size: 11.5, bold: true, maxWidth: 216 });
    const cell = (c: number, row: 0 | 1, text: string, bold = false, size = 8) =>
      w.text(text, cols[c]! + 4, tbY + (row === 0 ? TB / 2 + 7 : 7), {
        size,
        bold,
        maxWidth: cols[c + 1]! - cols[c]! - 6,
      });
    cell(1, 0, 'Заказ', true);
    cell(1, 1, 'Кол-во', true);
    cell(2, 0, id, true);
    cell(2, 1, `${quantity} шт.`, true);
    cell(3, 0, 'Дет. в изд.');
    cell(3, 1, 'Дет. в зак.');
    cell(4, 0, String(perProduct), true);
    cell(4, 1, String(perProduct * quantity), true);
    cell(5, 0, 'Создатель', true);
    cell(5, 1, 'Масштаб', true);
    cell(6, 0, 'Dafna конфигуратор', false, 7);
    cell(6, 1, n === 1 ? scale : '—', false, 7);
    cell(7, 0, 'Дата', true);
    cell(7, 1, date, false, 7.5);
    drawLogo(w, PW - M - 104, tbY + TB - 8, 92);
    w.text(id, M + 8, PH - M - 16, { size: 11, bold: true });
  };

  // ===================== sheet 1: the views =====================
  sheet();
  const views = (H + D) * k + gap;
  const frontX = area.x + Math.max(0, (area.w - 40 - (W + D) * k - gap) / 2);
  const topY = area.y + Math.max(0, (area.h - views) / 2);
  const frontY = topY + D * k + gap;
  const sideX = frontX + W * k + gap;
  type View = (b: Box) => [number, number, number, number];
  const front: View = (b) => [
    frontX + (b.min[0] - lo[0]!) * k,
    frontY + (b.min[1] - lo[1]!) * k,
    (b.max[0] - b.min[0]) * k,
    (b.max[1] - b.min[1]) * k,
  ];
  // the side seen from the right: the back on the left, the front on the right
  const side: View = (b) => [
    sideX + (b.min[2] - lo[2]!) * k,
    frontY + (b.min[1] - lo[1]!) * k,
    (b.max[2] - b.min[2]) * k,
    (b.max[1] - b.min[1]) * k,
  ];
  // the top seen from above: the front at the bottom
  const top: View = (b) => [
    frontX + (b.min[0] - lo[0]!) * k,
    topY + (hi[2]! - b.max[2]) * k,
    (b.max[0] - b.min[0]) * k,
    (b.max[2] - b.min[2]) * k,
  ];
  const draw = (view: View) => {
    for (const p of result.panels) {
      const [x, y, bw, bh] = view(boardBox(p));
      const strong = p.role === 'door' || p.role === 'drawer_front';
      w.rect(x, y, bw, bh, { stroke: strong ? INK : THIN, width: strong ? 0.6 : 0.25 });
    }
    for (const r of result.rails) {
      const [x, y, bw, bh] = view(railBox(r));
      w.rect(x, y, bw, bh, { stroke: LIGHT, width: 0.25 });
    }
  };
  draw(front);
  draw(side);
  draw(top);
  // ADR-049: the handles, slides and feet in the shape the Bazis file has them
  const onFrontView = (p: V3): [number, number] => [
    frontX + (p[0] - lo[0]!) * k,
    frontY + (p[1] - lo[1]!) * k,
  ];
  const lines = { width: 0.3 };
  for (const f of bought) {
    drawFitting(w, f, onFrontView, [0, 0, 1], lines);
    drawFitting(
      w,
      f,
      (p) => [sideX + (p[2] - lo[2]!) * k, frontY + (p[1] - lo[1]!) * k],
      [1, 0, 0],
      lines,
    );
    if (f.kind === 'handle')
      drawFitting(
        w,
        f,
        (p) => [frontX + (p[0] - lo[0]!) * k, topY + (hi[2]! - p[2]) * k],
        [0, 1, 0],
        lines,
      );
  }
  for (const f of fittings) {
    if (f.kind !== 'slide') continue;
    drawSlideSection(w, f, onFrontView);
    if (f.outward === 1)
      for (const b of Object.values(slideBoxes(f))) {
        const [x, y, bw, bh] = side(b);
        w.rect(x, y, bw, bh, { stroke: INK, width: 0.25 });
      }
  }
  // founder 2026-12-17: the clear distances between the shelves, inside each opening
  for (const g of shelfGaps(result)) {
    const gx = frontX + (g.x0 - lo[0]!) * k + 10;
    const y0 = frontY + (g.y0 - lo[1]!) * k;
    const y1 = frontY + (g.y1 - lo[1]!) * k;
    if (y1 - y0 < 16) continue;
    w.dim(gx, y0, gx, y1, String(Math.round(g.y1 - g.y0)), -1, SMALL_DIM);
  }
  // the overall sizes in black, with extension lines out from the product, as Bazis draws them
  const ext = (x1: number, y1: number, x2: number, y2: number) => w.line(x1, y1, x2, y2, INK, 0.25);
  ext(frontX, frontY + H * k + 2, frontX, frontY + H * k + 18);
  ext(frontX + W * k, frontY + H * k + 2, frontX + W * k, frontY + H * k + 18);
  ext(sideX, frontY + H * k + 2, sideX, frontY + H * k + 18);
  ext(sideX + D * k, frontY + H * k + 2, sideX + D * k, frontY + H * k + 18);
  ext(frontX - 2, frontY, frontX - 20, frontY);
  ext(frontX - 2, frontY + H * k, frontX - 20, frontY + H * k);
  ext(frontX - 2, topY, frontX - 20, topY);
  ext(frontX - 2, topY + D * k, frontX - 20, topY + D * k);
  const yW = frontY + H * k + 14;
  w.dim(frontX, yW, frontX + W * k, yW, label(dims?.widthMm, W), 1, BIG_DIM);
  w.dim(frontX - 16, frontY, frontX - 16, frontY + H * k, label(dims?.heightMm, H), 1, BIG_DIM);
  w.dim(sideX, yW, sideX + D * k, yW, label(dims?.depthMm, D), 1, BIG_DIM);
  w.dim(frontX - 16, topY, frontX - 16, topY + D * k, label(dims?.depthMm, D), 1, BIG_DIM);
  w.text('Вид спереди', frontX - 40, frontY + H * k + 46, { size: 8, color: MUTED });
  w.text('Вид сбоку', sideX, frontY + H * k + 46, { size: 8, color: MUTED });
  w.text('Вид сверху', frontX + W * k + 8, topY + 2, { size: 8, color: MUTED });

  // the position balloons: each position once, on the view where it shows best (the back and the
  // drawer boards from the side), the number out at the edge of the drawing on a leader
  const balloons: { x: number; y: number; n: number; fromSide: boolean }[] = [];
  for (const r of rows) {
    const p = boards.find((b) => b.id === r.panelIds[0])!;
    const [x, y, bw, bh] = (fromSide(p) ? side : front)(boardBox(p));
    balloons.push({ x: x + bw / 2, y: y + bh / 2, n: r.position, fromSide: fromSide(p) });
  }
  const mark = (b: (typeof balloons)[number], nx: number, ny: number) => {
    w.page.drawCircle({ x: b.x, y: b.y, size: 2.2, borderColor: INK, borderWidth: 0.5 });
    w.line(b.x, b.y, nx, ny, INK, 0.35);
    w.line(nx, ny, nx + 12, ny, INK, 0.35);
    w.text(String(b.n), nx + 6, ny + 2.5, { size: 8.5, bold: true, align: 'center' });
  };
  // the front view's numbers above it and below it, as Bazis puts them, on slanted leaders
  const numberRow = (list: typeof balloons, ny: number) => {
    list.sort((a, b) => a.n - b.n);
    const xs: number[] = [];
    for (const b of list) xs.push(Math.max(b.x + 6, (xs.at(-1) ?? -Infinity) + 16));
    const over = (xs.at(-1) ?? 0) - (frontX + W * k + 4);
    if (over > 0) for (let i = 0; i < xs.length; i++) xs[i] = xs[i]! - over;
    list.forEach((b, i) => mark(b, xs[i]!, ny));
  };
  const onFront = balloons.filter((b) => !b.fromSide);
  const upper = onFront.filter((b) => b.y >= frontY + (H * k) / 2);
  numberRow(upper, frontY + H * k + 28);
  numberRow(
    onFront.filter((b) => !upper.includes(b)),
    frontY - 20,
  );
  // the side view's numbers out to its right
  let last = Infinity;
  for (const b of balloons.filter((q) => q.fromSide).sort((a, q) => a.n - q.n)) {
    const ly = Math.min(b.y, last - 14);
    last = ly;
    mark(b, sideX + D * k + 14, ly);
  }

  // ===================== sheet 2: 3D and the specifications =====================
  sheet();
  // founder 2026-12-17: the product in 3D, as a CAD program shows it
  const isoFrame = { x: M + 30, y: tbY + TB + 40, w: PW * 0.42 - M - 30, h: PH - 2 * M - TB - 90 };
  drawIso(
    w,
    [
      ...result.panels.map((p) => ({ box: boardBox(p), fresh: false, off: [0, 0, 0] as V3 })),
      ...fittingItems(bought),
    ],
    isoFrame,
    false,
  );
  w.text('Общий вид', isoFrame.x, PH - M - 40, { size: 8, color: MUTED });

  const tx = PW * 0.45;
  const tw = PW - M - 10 - tx;
  let y = PH - M - 40;
  w.text('Спецификация на панели', tx + tw / 2, y, { size: 10, bold: true, align: 'center' });
  y -= 8;
  const C = [0, 24, 190, 262, 296, 332, 356, tw];
  const RH = 13;
  const row = (cells: string[], bold: boolean, cuts: number[]) => {
    w.rect(tx, y - RH, tw, RH, { stroke: INK, width: 0.5 });
    for (let i = 1; i < cuts.length - 1; i++)
      w.line(tx + cuts[i]!, y, tx + cuts[i]!, y - RH, INK, 0.5);
    cells.forEach((c, i) =>
      w.text(c, tx + cuts[i]! + 3, y - RH + 4, {
        size: 7,
        bold,
        maxWidth: cuts[i + 1]! - cuts[i]! - 5,
      }),
    );
    y -= RH;
  };
  row(['Поз.', 'Материал', 'Деталь', 'Длина', 'Ширина', 'Кол.', 'Кромка [LLWW]'], true, C);
  for (const r of rows)
    row(
      [
        String(r.position),
        r.material,
        r.name,
        fmt(r.lengthMm),
        fmt(r.widthMm),
        String(r.count),
        r.edges,
      ],
      false,
      C,
    );
  const bands = [
    ...new Set(
      boards.flatMap((p) =>
        Object.values(p.edges)
          .filter((e) => e.bandId)
          .map((e) => `ПВХ ${e.thicknessMm ?? ''}мм`.replace(' мм', '')),
      ),
    ),
  ];
  y -= 10;
  w.text(`1 — кромка ${bands.join(', ')}`, tx, y, { size: 7, maxWidth: tw });
  y -= 10;
  w.text('Размеры готовой детали, мм. Отверстия — на ЧПУ.', tx, y, { size: 7, color: MUTED });

  // the hardware, fasteners included
  const hw = new Map<string, number>();
  for (const b of computeBom(template, params, result))
    if (b.kind === 'hardware') hw.set(b.ref, b.qty);
  // with the collection's own fittings, as the bill of materials: never the replaced one beside them
  for (const h of collectionHardware(template, result.hardware ?? []))
    if (!hw.has(h.ref)) hw.set(h.ref, h.qty);
  const hangs = (ref: string) =>
    ['rail', 'hanger'].includes(hardwareV1.items.find((i) => i.id === ref)?.kind ?? '');
  if (![...hw.keys()].some(hangs)) for (const r of result.rails) hw.set(`rail:${r.id}`, 1);
  y -= 22;
  w.text('Спецификация на фурнитуру и покупные изделия', tx, y, { size: 9.5, bold: true });
  y -= 8;
  const HC = [0, tw - 100, tw - 50, tw];
  row(['Наименование', 'На изд.', 'На заказ'], true, HC);
  const unit = (ref: string) => {
    const u = hardwareV1.items.find((i) => i.id === ref)?.unit;
    return u === 'pair' ? ' компл.' : u === 'm' ? ' м' : '';
  };
  const qty = (n: number) => fmt(n);
  for (const [ref, n] of hw) {
    if (y - RH < tbY + TB + 30) {
      sheet(); // never cut: a long list goes on
      y = PH - M - 40;
    }
    const rail = result.rails.find((r) => `rail:${r.id}` === ref);
    const name = rail ? `Штанга ${Math.round(rail.lengthMm)} мм` : hardwareName(ref);
    row([name, `${qty(n)}${unit(ref)}`, `${qty(n * quantity)}${unit(ref)}`], false, HC);
  }
  const notes = [
    ...(input.managerNote?.trim() ? [`Примечание менеджера: ${input.managerNote.trim()}`] : []),
    ...(input.edited ? [`Изменено по телефону: ${input.edited}`] : []),
  ];
  y -= 4;
  for (const n of notes) {
    y -= 11;
    w.text(n, tx, y, { size: 7.5, bold: true, maxWidth: tw });
  }

  // ===================== sheets 3+: every part on its own =====================
  // founder 2026-12-17 ("batafsil bo'lsin"): each position drawn alone with its sizes, its banded
  // edges and where it sits in the product
  const COLS = 4;
  const ROWS = 2;
  const gx0 = M + 10;
  const gy0 = tbY + TB + 10;
  const cw = (PW - 2 * M - 20) / COLS;
  const ch = (PH - 2 * M - TB - 46) / ROWS;
  rows.forEach((r, i) => {
    if (i % (COLS * ROWS) === 0) {
      sheet();
      w.text('Детали', PW / 2, PH - M - 16, { size: 10, bold: true, align: 'center' });
    }
    const slot = i % (COLS * ROWS);
    const cx = gx0 + (slot % COLS) * cw;
    const cy = gy0 + (ROWS - 1 - Math.floor(slot / COLS)) * ch;
    partCard(r, cx + 4, cy + 4, cw - 8, ch - 8);
  });

  function partCard(r: DrawingRow, x: number, y: number, cw: number, ch: number) {
    const p = boards.find((b) => b.id === r.panelIds[0])!;
    w.rect(x, y, cw, ch, { stroke: INK, width: 0.4 });
    // the header: the number, the name, the material, how many
    const top = y + ch;
    w.page.drawCircle({ x: x + 14, y: top - 14, size: 9, borderColor: INK, borderWidth: 0.9 });
    w.text(String(r.position), x + 14, top - 17.5, { size: 10, bold: true, align: 'center' });
    w.text(r.name, x + 28, top - 13, { size: 9, bold: true, maxWidth: cw - 34 });
    w.text(r.material, x + 28, top - 23, { size: 6.5, color: MUTED, maxWidth: cw - 34 });
    w.text(
      `${r.count} шт. на изд. · ${r.count * quantity} на заказ · толщ. ${fmt(p.thicknessMm)} мм`,
      x + 6,
      top - 36,
      { size: 7, maxWidth: cw - 12 },
    );
    // the part itself: the length across, the width up, the banded edges drawn thick
    const thumb = 58;
    const box = { x: x + 26, y: y + thumb + 44, w: cw - 40, h: ch - thumb - 44 - 56 };
    const kk = Math.min(box.w / r.lengthMm, box.h / r.widthMm);
    const pw = r.lengthMm * kk;
    const ph = r.widthMm * kk;
    const px = box.x + (box.w - pw) / 2;
    const py = box.y + (box.h - ph) / 2 + 8;
    w.rect(px, py, pw, ph, { stroke: INK, width: 0.7, fill: FILL });
    const band = (e: { bandId?: string | null }) => Boolean(e.bandId);
    if (band(p.edges.front)) w.line(px, py, px + pw, py, DIM, 2.4);
    if (band(p.edges.back)) w.line(px, py + ph, px + pw, py + ph, DIM, 2.4);
    if (band(p.edges.left)) w.line(px, py, px, py + ph, DIM, 2.4);
    if (band(p.edges.right)) w.line(px + pw, py, px + pw, py + ph, DIM, 2.4);
    w.dim(px, py - 12, px + pw, py - 12, fmt(r.lengthMm), -1, PART_DIM);
    w.dim(px - 12, py, px - 12, py + ph, fmt(r.widthMm), 1, PART_DIM);
    if (p.grainDirection && pw > 90 && ph > 14) {
      const t = p.grainDirection === 'length' ? 'текстура по длине' : 'текстура по ширине';
      w.text(t, px + pw / 2, py + ph / 2 - 3, {
        size: 6.5,
        color: MUTED,
        align: 'center',
      });
    }
    // the edges in words, and where the part is in the product
    w.text(`Кромка: ${r.edges || 'нет'}`, x + 6, y + thumb + 10, { size: 7, bold: true });
    w.line(x + 6, y + thumb + 1, x + 16, y + thumb + 1, DIM, 2.4);
    w.text('— кромка', x + 19, y + thumb - 1.5, { size: 6.5, color: MUTED });
    const view = fromSide(p) ? 'side' : 'front';
    const tw0 = view === 'side' ? D : W;
    const tk = Math.min((cw * 0.45) / tw0, (thumb - 8) / H);
    const tx0 = x + cw - 6 - tw0 * tk;
    const ty0 = y + 6;
    const at = (b: Box): [number, number, number, number] =>
      view === 'side'
        ? [
            tx0 + (b.min[2] - lo[2]!) * tk,
            ty0 + (b.min[1] - lo[1]!) * tk,
            (b.max[2] - b.min[2]) * tk,
            (b.max[1] - b.min[1]) * tk,
          ]
        : [
            tx0 + (b.min[0] - lo[0]!) * tk,
            ty0 + (b.min[1] - lo[1]!) * tk,
            (b.max[0] - b.min[0]) * tk,
            (b.max[1] - b.min[1]) * tk,
          ];
    for (const q of boards) {
      const [bx, by, bw, bh] = at(boardBox(q));
      const mine = r.panelIds.includes(q.id);
      if (!mine) w.rect(bx, by, bw, bh, { stroke: LIGHT, width: 0.3 });
    }
    for (const q of boards.filter((b) => r.panelIds.includes(b.id))) {
      const [bx, by, bw, bh] = at(boardBox(q));
      w.rect(bx, by, Math.max(bw, 1.2), Math.max(bh, 1.2), { stroke: DIM, width: 0.8, fill: DIM });
    }
    w.text(view === 'side' ? 'где: вид сбоку' : 'где: вид спереди', x + 6, y + 8, {
      size: 6.5,
      color: MUTED,
    });
  }

  sheets.forEach((pg, i) => {
    w.page = pg;
    w.text(`Лист ${i + 1} / ${sheets.length}`, PW - M - 8, PH - M - 16, {
      size: 9,
      bold: true,
      align: 'right',
    });
  });
  return doc.save();
}
