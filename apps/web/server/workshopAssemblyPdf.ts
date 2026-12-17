import {
  allMaterials,
  computeBom,
  getMaterial,
  hardwareV1,
  type GenerateResult,
  type Panel,
  type Params,
  type Template,
} from '@dafna/engine';
import { PDFDocument, rgb } from 'pdf-lib';
import { translate } from '../src/i18n/translate';
import { assemblyParts, drawIso, hardwareLabel, railBox, type AssemblyPart } from './assemblyPdf';
import { orderPdfInput } from './orderPdf';
import { INK, MUTED, Writer, boardBox, drawLogo, loadFonts, type Box, type V3 } from './pdfKit';
import type { LeadRecord } from './types';

/**
 * ADR-035 (update 2026-12-17): the masters' drawing ("чертеж"), one per application, laid out as
 * the founder's example from Dafna's Bazis (order 5263, "шкаф комбинированный"): one A4 sheet,
 * landscape, in Russian as the masters read Bazis:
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

/** the panel specification: one position per identical part, numbered down the drawing */
export function drawingRows(result: GenerateResult): DrawingRow[] {
  const byId = new Map(result.panels.map((p) => [p.id, p]));
  // founder 2026-12-17: the numbers run in order down the drawing (1, 2, 3…): the parts pointed
  // at on the front view from the top down, then those on the side view
  const place = (part: AssemblyPart) => {
    const p = byId.get(part.panelIds[0]!)!;
    const b = boardBox(p);
    return {
      side: fromSide(p) ? 1 : 0,
      y: (b.min[1] + b.max[1]) / 2,
      x: (b.min[0] + b.max[0]) / 2,
    };
  };
  const parts = assemblyParts(result)
    .map((part) => ({ part, at: place(part) }))
    .sort(
      (a, b) =>
        a.at.side - b.at.side ||
        b.at.y - a.at.y ||
        a.at.x - b.at.x ||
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
  w.page = doc.addPage([PW, PH]);
  w.pages.push(w.page);
  const M = 20;

  const productName = template.bazis
    ? (template.bazis.names.ru ?? template.bazis.names.uz ?? template.templateId)
    : template.templateId;
  const rows = drawingRows(result);
  const boards = result.panels.filter((p) => p.role !== 'frame');
  const all = [...result.panels.map(boardBox), ...result.rails.map(railBox)];
  const lo = [0, 1, 2].map((k) => Math.min(...all.map((b) => b.min[k]!)));
  const hi = [0, 1, 2].map((k) => Math.max(...all.map((b) => b.max[k]!)));
  const [W, H, D] = [hi[0]! - lo[0]!, hi[1]! - lo[1]!, hi[2]! - lo[2]!];
  const dims = result.dimensions;
  const label = (n: number | undefined, fallback: number) => String(Math.round(n ?? fallback));

  // ---------- the frame and the title block ----------
  w.rect(M, M, PW - 2 * M, PH - 2 * M, { stroke: INK, width: 1.2 });
  const TB = 44;
  const tbY = M;
  w.line(M, tbY + TB, PW - M, tbY + TB, INK, 1.2);
  const cols = [M, M + 230, M + 280, M + 390, M + 446, M + 476, M + 536, M + 630, PW - M - 112];
  for (const x of cols.slice(1)) w.line(x, tbY, x, tbY + TB, INK, 0.8);
  w.line(cols[1]!, tbY + TB / 2, cols[8]!, tbY + TB / 2, INK, 0.6);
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
  const perProduct = rows.reduce((s, r) => s + r.count, 0);
  cell(4, 0, String(perProduct), true);
  cell(4, 1, String(perProduct * quantity), true);
  cell(5, 0, 'Создатель', true);
  cell(5, 1, 'Масштаб', true);
  cell(6, 0, 'Dafna конфигуратор', false, 7);
  const date =
    input.date ??
    new Date().toLocaleDateString('ru-RU', { day: '2-digit', month: '2-digit', year: '2-digit' });
  cell(7, 0, 'Дата', true);
  cell(7, 1, date, false, 7.5);

  // ---------- the views ----------
  const area = { x: M + 30, y: tbY + TB + 28, w: PW * 0.5 - M - 50, h: PH - 2 * M - TB - 70 };
  const gap = 44;
  // the front (W × H) and the side (D × H) side by side; the top (W × D) under the front
  const k = Math.min((area.w - gap - 30) / (W + D), (area.h - gap) / (H + D));
  cell(6, 1, `1:${fmt(1 / (k / (72 / 25.4)))}`, false, 7);
  const frontX = area.x;
  const topY = area.y + Math.max(0, (area.h - (H + D) * k - gap) / 2);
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
      w.rect(x, y, bw, bh, { stroke: strong ? INK : THIN, width: strong ? 0.9 : 0.35 });
    }
    for (const r of result.rails) {
      const [x, y, bw, bh] = view(railBox(r));
      w.rect(x, y, bw, bh, { stroke: LIGHT, width: 0.35 });
    }
  };
  draw(front);
  draw(side);
  draw(top);
  // founder 2026-12-17: the clear distances between the shelves, inside each opening
  for (const g of shelfGaps(result)) {
    const gx = frontX + (g.x0 - lo[0]!) * k + 9;
    const y0 = frontY + (g.y0 - lo[1]!) * k;
    const y1 = frontY + (g.y1 - lo[1]!) * k;
    if (y1 - y0 < 16) continue;
    w.dim(gx, y0, gx, y1, String(Math.round(g.y1 - g.y0)), -1);
  }
  // founder 2026-12-17: the product in 3D, as a CAD program shows it, beside the top view
  const isoFrame = {
    x: sideX - 10,
    y: area.y,
    w: area.x + area.w - sideX + 20,
    // from the bottom of the drawing area up to the side view's dimension line
    h: frontY - 24 - area.y,
  };
  drawIso(
    w,
    result.panels.map((p) => ({ box: boardBox(p), fresh: false, off: [0, 0, 0] as V3 })),
    isoFrame,
    false,
  );
  w.dim(frontX, frontY + H * k + 12, frontX + W * k, frontY + H * k + 12, label(dims?.widthMm, W));
  w.dim(frontX - 14, frontY, frontX - 14, frontY + H * k, label(dims?.heightMm, H));
  w.dim(sideX, frontY + H * k + 12, sideX + D * k, frontY + H * k + 12, label(dims?.depthMm, D));
  w.dim(frontX - 14, topY, frontX - 14, topY + D * k, label(dims?.depthMm, D));

  // the position balloons: each position once, on the view where it shows best (the back and the
  // drawer boards from the side), the number out at the edge of the drawing on a leader
  const balloons: { x: number; y: number; n: number; fromSide: boolean }[] = [];
  for (const r of rows) {
    const p = boards.find((b) => b.id === r.panelIds[0])!;
    const [x, y, bw, bh] = (fromSide(p) ? side : front)(boardBox(p));
    balloons.push({ x: x + bw / 2, y: y + bh / 2, n: r.position, fromSide: fromSide(p) });
  }
  const place = (list: typeof balloons, edgeX: number) => {
    list.sort((a, b) => a.n - b.n);
    let last = Infinity;
    for (const b of list) {
      const ly = Math.min(b.y, last - 14);
      last = ly;
      w.page.drawCircle({ x: b.x, y: b.y, size: 2.4, borderColor: INK, borderWidth: 0.7 });
      w.line(b.x, b.y, edgeX, ly, INK, 0.45);
      w.line(edgeX, ly, edgeX + 14, ly, INK, 0.45);
      w.text(String(b.n), edgeX + 7, ly + 2.5, { size: 8.5, bold: true, align: 'center' });
    }
  };
  place(
    balloons.filter((b) => !b.fromSide),
    frontX + W * k + 10,
  );
  place(
    balloons.filter((b) => b.fromSide),
    sideX + D * k + 10,
  );
  w.text(id, M + 8, PH - M - 16, { size: 11, bold: true });

  // ---------- the panel specification ----------
  const tx = PW * 0.5 + 6;
  const tw = PW - M - 8 - tx;
  let y = PH - M - 26;
  w.text('Спецификация на панели', tx + tw / 2, y, { size: 10, bold: true, align: 'center' });
  y -= 8;
  const C = [0, 22, 170, 236, 266, 298, 320, tw];
  const RH = 12;
  const row = (cells: string[], bold: boolean, cuts: number[]) => {
    w.rect(tx, y - RH, tw, RH, { stroke: INK, width: 0.5 });
    for (let i = 1; i < cuts.length - 1; i++)
      w.line(tx + cuts[i]!, y, tx + cuts[i]!, y - RH, INK, 0.5);
    cells.forEach((c, i) =>
      w.text(c, tx + cuts[i]! + 3, y - RH + 3.5, {
        size: 6.5,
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
  y -= 9;
  w.text(`1 — кромка ${bands.join(', ')}`, tx, y, { size: 6.5, maxWidth: tw });
  y -= 9;
  w.text('Размеры готовой детали, мм. Отверстия — на ЧПУ.', tx, y, { size: 6.5, color: MUTED });

  // ---------- the hardware, fasteners included ----------
  const hw = new Map<string, number>();
  for (const b of computeBom(template, params, result))
    if (b.kind === 'hardware') hw.set(b.ref, b.qty);
  for (const h of result.hardware ?? []) if (!hw.has(h.ref)) hw.set(h.ref, h.qty);
  if (!hw.has('rail_oval_25') && ![...hw.keys()].some((r) => r.startsWith('hanger')))
    for (const r of result.rails) hw.set(`rail:${r.id}`, 1);
  y -= 20;
  w.text('Спецификация на фурнитуру и покупные изделия', tx, y, { size: 9, bold: true });
  y -= 8;
  const HC = [0, tw - 90, tw - 45, tw];
  row(['Наименование', 'На изд.', 'На заказ'], true, HC);
  const unit = (ref: string) => {
    const u = hardwareV1.items.find((i) => i.id === ref)?.unit;
    return u === 'pair' ? ' компл.' : u === 'm' ? ' м' : '';
  };
  const qty = (n: number) => fmt(n);
  for (const [ref, n] of hw) {
    if (y - RH < tbY + TB + 30) break;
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
    y -= 10;
    w.text(n, tx, y, { size: 7, bold: true, maxWidth: tw });
  }
  drawLogo(w, PW - M - 104, tbY + TB - 8, 92);
  return doc.save();
}
