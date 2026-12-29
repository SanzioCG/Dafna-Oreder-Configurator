import {
  allMaterials,
  computeBom,
  contourPoints,
  fittingBox,
  getMaterial,
  hardwareV1,
  modelFittings,
  type Fitting,
  type GenerateResult,
  type Panel,
} from '@dafna/engine';
import {
  PDFDocument,
  PDFName,
  PDFString,
  appendBezierCurve,
  clip,
  endPath,
  moveTo,
  popGraphicsState,
  pushGraphicsState,
  rgb,
} from 'pdf-lib';
import qrcode from 'qrcode-generator';
import { summarizeResult } from '../src/lead/summary';
import { hardwareLabel } from './assemblyPdf';
import { cutList, type OrderPdfInput } from './orderPdf';
import { drawFitting } from './pdfFittings';
import { Writer, boardBox, drawLogo, loadFonts, polygon, type Box, type V3 } from './pdfKit';
import { shelfGaps, type Gap } from './workshopAssemblyPdf';

/**
 * ADR-051: the order's drawing, one document for the customer and the workshop (founder
 * 2026-12-29): A4 landscape, the product in its own decor, everything else black, white and grey. Page 1 the standard drawing (front, side, top,
 * a foot close up), page 2 the inner sizes, the feet's places and last the QR code and link of the
 * turnable 3D model. No price and nothing about the customer; the parts and the fittings are listed
 * on the masters' sheet. Uzbek only; board names stay as they are (never translated).
 */

type Colour = ReturnType<typeof rgb>;
const grey = (hex: string): Colour => {
  const n = parseInt(hex, 16);
  return rgb((n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255);
};
const INK = grey('191D24');
const MUTED = grey('6B7280');
const LINE = grey('D5D9E0');
const WHITE = rgb(1, 1, 1);
const INSIDE = grey('F7F8F9');
const METAL = grey('AAB0B8');

/** the design's page (Figma): 1190 × 842, y down; one unit = 0.7075 pt */
const PAGE = { w: 1190, h: 842, m: 32 };
const K = Writer.H / PAGE.w;

const FRONTS = new Set(['door', 'drawer_front']);
/** millimetres as the workshop writes them: "361,5" */
const mm = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',');

type Align = 'left' | 'right' | 'center';

/** Drawing in the design's units on top of the shared writer. */
export class Sheet {
  constructor(readonly w: Writer) {}

  newPage() {
    this.w.page = this.w.doc.addPage([Writer.H, Writer.W]);
    this.w.pages.push(this.w.page);
  }
  pt = (x: number, y: number): [number, number] => [x * K, Writer.W - y * K];

  text(
    s: string,
    x: number,
    y: number,
    o: { size?: number; bold?: boolean; color?: Colour; align?: Align; maxWidth?: number } = {},
  ) {
    this.w.text(s, ...this.pt(x, y), {
      ...o,
      size: (o.size ?? 12.5) * K,
      color: o.color ?? INK,
      maxWidth: o.maxWidth && o.maxWidth * K,
    });
  }
  width = (s: string, size: number, bold = false) => this.w.width(s, size * K, bold) / K;

  line(x1: number, y1: number, x2: number, y2: number, color = INK, width = 1, dash?: number[]) {
    this.w.line(
      ...this.pt(x1, y1),
      ...this.pt(x2, y2),
      color,
      width * K,
      dash?.map((d) => d * K),
    );
  }
  rect(x: number, y: number, w: number, h: number, fill?: Colour, stroke?: Colour, width = 1.1) {
    this.w.rect(...this.pt(x, y + h), w * K, h * K, { fill, stroke, width: width * K });
  }

  /** a dimension: its line with ticks and the value on it (beside it when it has no room) */
  dimH(x1: number, x2: number, y: number, label: string, size = 13, from?: number) {
    this.dim(true, x1, x2, y, label, size, from);
  }
  dimV(x: number, y1: number, y2: number, label: string, size = 13, from?: number) {
    this.dim(false, y1, y2, x, label, size, from);
  }
  private dim(
    across: boolean,
    a: number,
    b: number,
    at: number,
    label: string,
    size: number,
    from?: number,
  ) {
    const p = (along: number, off = 0): [number, number] =>
      across ? [along, at + off] : [at + off, along];
    if (from !== undefined)
      for (const v of [a, b])
        this.line(...(across ? ([v, from] as const) : ([from, v] as const)), ...p(v), LINE, 0.8);
    this.line(...p(a), ...p(b), INK, 1);
    for (const v of [a, b]) {
      const [x, y] = p(v);
      this.line(x - 4, y + 4, x + 4, y - 4, INK, 1.4);
    }
    const w = this.width(label, size, true);
    const room = Math.abs(b - a);
    const [cx, cy] = p((a + b) / 2);
    if (room >= (across ? w + 14 : size + 8)) {
      this.rect(cx - w / 2 - 4, cy - size * 0.62, w + 8, size * 1.24, WHITE);
      this.text(label, cx, cy + size * 0.36, { size, bold: true, align: 'center' });
    } else if (across) this.text(label, cx, cy + size + 8, { size, bold: true, align: 'center' });
    else this.text(label, cx + 9, cy + size * 0.36, { size, bold: true });
  }

  /** the floor under a view */
  floor(x1: number, x2: number, y: number) {
    this.line(x1, y, x2, y, INK, 1.6);
    for (let x = x1 + 6; x < x2; x += 9) this.line(x, y, x - 6, y + 7, MUTED, 0.7);
  }

  /** draws inside a circle only, then its outline */
  circle(cx: number, cy: number, r: number, inside: () => void) {
    const [x, y] = this.pt(cx, cy);
    const R = r * K;
    const c = R * 0.5523;
    const { page } = this.w;
    page.pushOperators(
      pushGraphicsState(),
      moveTo(x + R, y),
      appendBezierCurve(x + R, y + c, x + c, y + R, x, y + R),
      appendBezierCurve(x - c, y + R, x - R, y + c, x - R, y),
      appendBezierCurve(x - R, y - c, x - c, y - R, x, y - R),
      appendBezierCurve(x + c, y - R, x + R, y - c, x + R, y),
      clip(),
      endPath(),
    );
    inside();
    page.pushOperators(popGraphicsState());
    page.drawCircle({ x, y, size: R, borderColor: INK, borderWidth: 1.6 * K });
  }

  /** the QR code with a white quiet zone; returns nothing, `size` includes the zone */
  qr(value: string, x: number, y: number, size: number) {
    const qr = qrcode(0, 'M');
    qr.addData(value);
    qr.make();
    const n = qr.getModuleCount();
    const m = size / (n + 8);
    this.rect(x, y, size, size, WHITE, INK, 1.3);
    let d = '';
    for (let r = 0; r < n; r++)
      for (let c = 0; c < n; c++) {
        if (!qr.isDark(r, c)) continue;
        let e = c;
        while (e + 1 < n && qr.isDark(r, e + 1)) e += 1;
        d += `M${((c + 4) * m * K).toFixed(3)} ${((r + 4) * m * K).toFixed(3)}h${((e - c + 1) * m * K).toFixed(3)}v${(m * K).toFixed(3)}h${((c - e - 1) * m * K).toFixed(3)}z`;
        c = e;
      }
    const [px, py] = this.pt(x, y);
    this.w.page.drawSvgPath(d, { x: px, y: py, color: INK });
  }

  /** underlined text that opens the address when tapped in the PDF */
  link(label: string, url: string, x: number, y: number, size: number) {
    this.text(label, x, y, { size, bold: true });
    const w = this.width(label, size, true);
    this.line(x, y + 6, x + w, y + 6, INK, 1.3);
    const { doc, page } = this.w;
    page.node.addAnnot(
      doc.context.register(
        doc.context.obj({
          Type: 'Annot',
          Subtype: 'Link',
          Rect: [...this.pt(x - 4, y + 12), ...this.pt(x + w + 4, y - size - 4)],
          Border: [0, 0, 0],
          A: { Type: 'Action', S: PDFName.of('URI'), URI: PDFString.of(url) },
        }),
      ),
    );
  }
}

interface Item {
  p: Panel;
  b: Box;
}

interface Product {
  items: Item[];
  fittings: Fitting[];
  result: GenerateResult;
  lo: V3;
  hi: V3;
  /** the height the boards start at (the feet's height); 0 = straight on the floor */
  footMm: number;
}

/**
 * The board's decor as the customer chose it (founder 2026-12-29: the drawing in colour), and a
 * line that shows on it: ink, or light grey on a dark decor. Fronts are a touch lighter than the
 * carcass so that they stand out.
 */
function decorOf(p: Panel): { fill: Colour; line: Colour } {
  const n = parseInt((getMaterial(allMaterials, p.material)?.colorHex ?? '#e2e4e7').slice(1), 16);
  const k = FRONTS.has(p.role) || p.role === 'back' ? 1 : 0.94;
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => (v / 255) * k) as V3;
  const dark = 0.3 * r + 0.59 * g + 0.11 * b < 0.3;
  return { fill: rgb(r, g, b), line: dark ? METAL : INK };
}

type Project = (p: V3) => [number, number];

/** where the reader stands: in front, to the right of it, above it */
const TOWARDS: Record<'front' | 'side' | 'top', V3> = {
  front: [0, 0, 1],
  side: [1, 0, 0],
  top: [0, 1, 0],
};

/** One straight view: the boards from the far one to the near one, then handles and feet. */
function view(s: Sheet, pr: Product, from: keyof typeof TOWARDS, at: Project, items = pr.items) {
  const axis = { front: 2, side: 0, top: 1 }[from];
  for (const { p, b } of [...items].sort((x, y) => x.b.max[axis]! - y.b.max[axis]!)) {
    const { fill, line } = decorOf(p);
    if (from === 'top' && p.contour) {
      // ADR-042: a milled top has its own outline
      const outline = contourPoints(p).map((c) =>
        s.pt(...at([b.min[0] + c.x, b.max[1], b.max[2] - c.y])),
      );
      polygon(s.w, outline, { fill, stroke: line, width: 1.1 * K });
      continue;
    }
    const [x1, y1] = at(b.min);
    const [x2, y2] = at(b.max);
    s.rect(Math.min(x1, x2), Math.min(y1, y2), Math.abs(x2 - x1), Math.abs(y2 - y1), fill, line);
  }
  const shown = new Set(items.map((i) => i.p.id));
  for (const f of pr.fittings) {
    if (f.kind === 'slide' || (from === 'top' && f.kind === 'foot')) continue;
    if (f.panelId && !shown.has(f.panelId)) continue;
    drawFitting(s.w, f, (p) => s.pt(...at(p)), TOWARDS[from], {
      fill: (m) => (/хром/i.test(m) ? METAL : /бел/i.test(m) ? WHITE : grey('26282D')),
      stroke: INK,
      width: 0.3,
    });
  }
}

function productOf({ template, result }: OrderPdfInput): Product {
  const items = result.panels.map((p) => ({ p, b: boardBox(p) }));
  const fittings = modelFittings(template, result);
  const lo: V3 = [Infinity, Infinity, Infinity];
  const hi: V3 = [-Infinity, -Infinity, -Infinity];
  for (const { b } of items)
    for (let i = 0; i < 3; i++) {
      lo[i] = Math.min(lo[i]!, b.min[i]!);
      hi[i] = Math.max(hi[i]!, b.max[i]!);
    }
  // a product on feet stands on the floor: every height is measured from there
  const footMm = fittings.some((f) => f.kind === 'foot') ? Math.max(0, lo[1]) : 0;
  if (footMm > 0) lo[1] = 0;
  return { items, fittings, result, lo, hi, footMm };
}

/** the hardware of one kind, a line per item: "Samet Master 18 mm · 4 ta" (the row names the kind) */
function hardwareRows(input: OrderPdfInput, title: string, kind: string): [string, string][] {
  return computeBom(input.template, input.params, input.result)
    .filter(
      (b) => b.kind === 'hardware' && hardwareV1.items.find((i) => i.id === b.ref)?.kind === kind,
    )
    .map((l, i) => {
      const name = hardwareLabel(l.ref, 'uz')
        .replace(/^(Dastak|Petlya|Yo'naltiruvchi|Tayanch oyoqcha) /, '')
        .replace(/^(\S+) (.*\1)/, '$2');
      return [i === 0 ? title : '', `${name} · ${l.qty} ${l.unit === 'pair' ? 'juft' : 'ta'}`];
    });
}

export async function buildOrderPdf(
  input: OrderPdfInput & {
    /** ADR-051: the page with the turnable model; absent = no QR code (no address is known) */
    modelUrl?: string;
  },
): Promise<Uint8Array> {
  const { lead, template, params, result, modelUrl } = input;
  const doc = await PDFDocument.create();
  doc.setTitle(`Dafna — ariza ${lead.id}`);
  doc.setProducer('Dafna configurator');
  const s = new Sheet(new Writer(doc, await loadFonts(doc)));
  const summary = summarizeResult(params, result, 'uz', template);
  const pr = productOf(input);

  const right = PAGE.w - PAGE.m;
  const header = (title: string, sub: string) => {
    s.newPage();
    drawLogo(s.w, ...s.pt(PAGE.m, 24), 124 * K, false, INK);
    s.text(title, 190, 44, { size: 22, bold: true, maxWidth: 720 });
    // two long board names still fit on the line
    const size = Math.max(8, Math.min(12, (12 * 718) / s.width(sub, 12)));
    s.text(sub, 190, 64, { size, color: MUTED, maxWidth: 720 });
    s.text(lead.id, right, 44, { size: 15, bold: true, align: 'right' });
    const date = lead.createdAt.slice(0, 10).split('-').reverse().join('.');
    s.text(`${date} · ${Math.max(1, Number(lead.quantity) || 1)} dona`, right, 64, {
      size: 12,
      color: MUTED,
      align: 'right',
    });
    s.line(PAGE.m, 82, right, 82, INK, 1.5);
  };

  const decor = (name: string | null, code: string | null) =>
    name ? name + (code ? ` (${code})` : '') : null;
  const colours = [
    decor(summary.corpus, summary.corpusCode),
    decor(summary.door, summary.doorCode),
    // a CYBER cabinet's fronts have a decor of their own
    ...cutList(result)
      .filter((r) => FRONTS.has(r.role))
      .map((r) => r.material),
  ].filter((c, i, all) => c && all.indexOf(c) === i);
  header(summary.productName, colours.join(' · '));
  standardDrawing(s, pr, input, summary.sizeMm);

  const gaps = clearOpenings(pr);
  header(
    gaps.length > 0 ? 'Ichki o‘lchamlar' : 'Tepadan ko‘rinish',
    gaps.length > 0 && result.panels.some((p) => FRONTS.has(p.role))
      ? 'Hamma o‘lchamlar mm · old panellar ko‘rsatilmagan'
      : 'Hamma o‘lchamlar mm',
  );
  if (gaps.length > 0) innerDrawing(s, pr, gaps);
  else topDrawing(s, pr);
  feetPlan(s, pr);
  if (modelUrl) {
    // founder 2026-12-29: the very last thing of the document, bottom right
    const y = 436;
    s.line(844, y, PAGE.w - PAGE.m, y, LINE, 1);
    s.text('Modelni 3D’da ko‘ring', 844, y + 36, { size: 19, bold: true });
    s.text('QR’ni skanerlang yoki havolani bosing', 844, y + 60, { color: MUTED });
    s.qr(modelUrl, 844, y + 78, 230);
    s.link('3D modelni ochish', modelUrl, 844, y + 346, 19);
  }

  s.w.pages.forEach((p, i) => {
    s.w.page = p;
    s.line(PAGE.m, 808, right, 808, LINE, 1);
    s.text(`Dafna · ${lead.id} · ${summary.productName} · ${summary.sizeMm} mm`, PAGE.m, 827, {
      size: 11,
      color: MUTED,
    });
    s.text(`${i + 1} / ${s.w.pages.length}`, right, 827, { size: 11, bold: true, align: 'right' });
  });
  return doc.save();
}

// ---------- page 1 ----------

function standardDrawing(s: Sheet, pr: Product, input: OrderPdfInput, sizeMm: string) {
  const { lo, hi, items, fittings, footMm } = pr;
  const [W, H, D] = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
  // ADR-042: the electric desk - the frame's range, not the height it was shown at
  const lift = input.template.bazis?.param?.lift;
  const doorHandles = fittings.filter(
    (f) => f.kind === 'handle' && items.some((i) => i.p.id === f.panelId && i.p.role === 'door'),
  );
  const handle = doorHandles.sort((a, b) => b.position[0] - a.position[0])[0];

  const k = Math.min(460 / (W + D), 613 / H);
  const x0 = 130 + (460 - (W + D) * k) / 2;
  const yf = Math.min(742, 440 + (H * k) / 2);
  const top = yf - H * k;
  const front: Project = (p) => [x0 + (p[0] - lo[0]) * k, yf - (p[1] - lo[1]) * k];
  view(s, pr, 'front', front);
  for (const { p, b } of items) {
    if (p.role !== 'door' || !p.hingeSide) continue;
    // opening symbol: from the hinge-side corners to the middle of the handle side
    const [xa, ya] = front(b.min);
    const [xb, yb] = front(b.max);
    const [hinge, free] = p.hingeSide === 'right' ? [xb, xa] : [xa, xb];
    const { line } = decorOf(p);
    s.line(hinge, ya, free, (ya + yb) / 2, line, 0.8, [7, 5]);
    s.line(hinge, yb, free, (ya + yb) / 2, line, 0.8, [7, 5]);
  }
  s.floor(x0 - 30, x0 + W * k + 44, yf);
  s.dimH(x0, x0 + W * k, top - 20, mm(W), 17, top);
  s.dimV(x0 - 62, top, yf, lift ? `${lift.minMm}–${lift.maxMm}` : mm(H), lift ? 13 : 18, x0);
  if (handle) {
    const [hx, hy] = front(handle.position);
    const x = x0 + W * k + 30;
    s.line(hx, hy, x, hy, MUTED, 0.8, [4, 3]);
    s.dimV(x, hy, yf, mm(handle.position[1] - lo[1]), 12.5);
  }
  s.text('Old ko‘rinish', x0 + (W * k) / 2, yf + 34, { bold: true, color: MUTED, align: 'center' });

  // the front of the product on the right
  const x1 = x0 + W * k + 100;
  view(s, pr, 'side', (p) => [x1 + (p[2] - lo[2]) * k, yf - (p[1] - lo[1]) * k]);
  s.floor(x1 - 14, x1 + D * k + 34, yf);
  s.dimH(x1, x1 + D * k, top - 20, mm(D), 17, top);
  if (footMm > 0) {
    const x = x1 + D * k + 24;
    s.dimV(x, yf - footMm * k, yf, '', 12, x1 + D * k);
    s.text(mm(footMm), x, yf - footMm * k - 12, { bold: true, align: 'center' });
  }
  s.text('Yon ko‘rinish', x1 + (D * k) / 2, yf + 34, {
    bold: true,
    color: MUTED,
    align: 'center',
  });

  // ----- the right column -----
  const X = 784;
  const R = PAGE.w - PAGE.m;
  s.line(752, 104, 752, 790, LINE, 1);
  s.text('Tepadan ko‘rinish', X, 122, { size: 15, bold: true });
  const kt = Math.min(296 / W, 148 / D);
  const tx = 796;
  const ty = 170;
  view(s, pr, 'top', (p) => [tx + (p[0] - lo[0]) * kt, ty + (p[2] - lo[2]) * kt]);
  s.dimH(tx, tx + W * kt, ty - 18, mm(W), 13, ty);
  s.dimV(tx + W * kt + 26, ty, ty + D * kt, mm(D), 13, tx + W * kt);
  s.text('Old tomon pastda', tx + (W * kt) / 2, ty + D * kt + 28, {
    size: 11.5,
    color: MUTED,
    align: 'center',
  });

  let y = ty + D * kt + 84;
  const feet = fittings.filter((f) => f.kind === 'foot');
  if (footMm > 0) {
    // the corner nearest to the reader, on the left
    const foot = [...feet].sort(
      (a, b) => a.position[0] - a.position[2] - (b.position[0] - b.position[2]),
    )[0]!;
    s.text('Nojka yaqindan', X, y, { size: 15, bold: true });
    const [cx, cy, r] = [872, y + 100, 80];
    const kf = Math.min(2.4, 27 / footMm);
    const floor = cy + r * 0.42;
    const at: Project = (p) => [cx - 14 + (p[0] - foot.position[0]) * kf, floor - p[1] * kf];
    s.circle(cx, cy, r, () => {
      view(s, pr, 'front', at);
      s.floor(cx - r, cx + r, floor);
      s.dimV(cx + 42, floor - footMm * kf, floor, '', 12);
      s.text(`${mm(footMm)} mm`, cx + 36, floor + 22, { bold: true, align: 'center' });
    });
    const half = (fittingBox(foot).max[0] - fittingBox(foot).min[0]) / 2;
    const name = `Nojka ${mm(footMm)} mm · ${feet.length} ta`;
    s.text(name, 976, floor - 32, { bold: true });
    s.line(970, floor - 36, cx - 14 + half * kf, floor - (footMm * kf) / 2, INK, 0.8);
    s.text('Pol', 976, floor + 12, { bold: true });
    s.line(970, floor + 8, cx + r * 0.86, floor, INK, 0.8);
    y = cy + r + 40;
  }

  const doors = items.filter((i) => i.p.role === 'door');
  const drawers = items.filter((i) => i.p.role === 'drawer_front').length;
  const only = doors.length === 1 ? doors[0]!.p.hingeSide : undefined;
  // a push latch instead of a handle
  const pushed = !fittings.some((f) => f.kind === 'handle');
  const rows: [string, string | null][] = [
    [lift ? 'Stoleshnitsa' : 'O‘lchami', `${sizeMm} mm`],
    [
      'Balandligi',
      lift
        ? `${lift.minMm}–${lift.maxMm} mm, ko‘tariladi`
        : footMm > 0
          ? `${mm(footMm)} nojka + ${mm(H - footMm)} korpus = ${mm(H)}`
          : null,
    ],
    [
      'Eshik',
      doors.length > 0
        ? `${doors.length} ta${only ? `, ${only === 'right' ? 'o‘ngga' : 'chapga'} ochiladi` : ''}`
        : null,
    ],
    ['Tortma', drawers > 0 ? `${drawers} ta` : null],
    ...hardwareRows(input, pushed ? 'Ochilishi' : 'Dastak', 'handle'),
    ...hardwareRows(input, 'Petlya', 'hinge'),
    ...hardwareRows(input, 'Slayd', 'slide'),
    ...hardwareRows(input, 'Nojka', 'foot'),
    ...hardwareRows(input, 'Karkas', 'lift_frame'),
    ...milled(pr),
  ];
  const shown = rows.filter((r): r is [string, string] => r[1] !== null);
  const step = Math.min(29, (792 - y) / shown.length);
  for (const [name, value] of shown) {
    s.text(name, X, y, { color: MUTED });
    const size = Math.max(9.5, Math.min(13, (13 * (R - 880)) / s.width(value, 13, true)));
    s.text(value, 880, y, { size, bold: true, maxWidth: R - 880 });
    s.line(X, y + step * 0.38, R, y + step * 0.38, LINE, 0.8);
    y += step;
  }
}

/** ADR-042: the board is cut as a rectangle, then milled to its shape on the CNC */
function milled({ items }: Product): [string, string][] {
  return items.flatMap(({ p }): [string, string][] => {
    const c = p.contour;
    if (!c) return [];
    const opening = (o: NonNullable<typeof c.front>) =>
      `${mm(o.openMm)}/${mm(o.innerMm)} × ${mm(o.depthMm)}${o.radiusMm ? `, R${mm(o.radiusMm)}` : ''}`;
    return [
      [
        'CNC burchak',
        c.cornerCutMm ? `${mm(c.cornerCutMm)} × 45° kesik` : `R${mm(c.cornerRadiusMm ?? 0)}`,
      ],
      ...(c.front ? ([['Old o‘yiq', opening(c.front)]] as [string, string][]) : []),
      ...(c.back ? ([['Orqa o‘yiq', opening(c.back)]] as [string, string][]) : []),
    ];
  });
}

// ---------- page 2 ----------

const UPRIGHT = new Set(['side', 'partition', 'leg']);

/** the clear openings between the boards; under a desk's top: from the floor up to it */
function clearOpenings(pr: Product): Gap[] {
  const gaps = shelfGaps(pr.result);
  const uprights = pr.items
    .filter((i) => UPRIGHT.has(i.p.role))
    .map((i) => i.b)
    .sort((a, b) => a.min[0] - b.min[0]);
  for (let i = 0; i + 1 < uprights.length; i++) {
    const x0 = uprights[i]!.max[0];
    const x1 = uprights[i + 1]!.min[0];
    const mid = (x0 + x1) / 2;
    if (x1 - x0 < 60 || gaps.some((g) => g.x0 < mid && g.x1 > mid)) continue;
    const over = pr.items.filter(
      ({ p, b }) =>
        ['worktop', 'top', 'shelf', 'bottom'].includes(p.role) &&
        b.min[0] <= mid &&
        b.max[0] >= mid,
    );
    if (over.length > 0)
      gaps.push({ x0, x1, y0: pr.lo[1], y1: Math.min(...over.map((o) => o.b.min[1])) });
  }
  return gaps.sort((a, b) => a.x0 - b.x0 || a.y0 - b.y0);
}

function innerDrawing(s: Sheet, pr: Product, gaps: Gap[]) {
  const { lo, hi } = pr;
  const [W, H, D] = [hi[0] - lo[0], hi[1] - lo[1], hi[2] - lo[2]];
  const inside = pr.items.filter((i) => !FRONTS.has(i.p.role));
  const columns = [...new Set(gaps.map((g) => `${g.x0}|${g.x1}`))].map((key) =>
    gaps.filter((g) => `${g.x0}|${g.x1}` === key),
  );
  /** the shelves of a compartment */
  const shelves = (c: Gap[]) => {
    const mid = (c[0]!.x0 + c[0]!.x1) / 2;
    return inside.filter(
      ({ p, b }) => p.role === 'shelf' && b.min[0] <= mid && b.max[0] >= mid && b.max[2] > b.min[2],
    );
  };
  // one section through each different compartment that has shelves, two at most
  const cuts: { column: Gap[]; index: number }[] = [];
  const seen = new Set<string>();
  columns.forEach((column, index) => {
    const own = shelves(column);
    const key = own.map(({ b }) => `${b.min[1]}:${b.min[2]}:${b.max[2]}`).join();
    if (own.length === 0 || seen.has(key) || cuts.length === 2) return;
    seen.add(key);
    cuts.push({ column, index });
  });

  const free = 700 - 50 - 50 * cuts.length;
  const k = Math.min(free / (W + D * cuts.length), 613 / H, 0.62);
  const used = (W + D * cuts.length) * k + 50 * cuts.length;
  const x0 = 104 + Math.max(0, (650 - used) / 2);
  const yf = Math.min(742, 440 + (H * k) / 2);
  const top = yf - H * k;
  const at: Project = (p) => [x0 + (p[0] - lo[0]) * k, yf - (p[1] - lo[1]) * k];
  view(s, pr, 'front', at, inside);
  for (const r of pr.result.rails) {
    const [x, y] = at(r.position);
    s.line(x - (r.lengthMm / 2) * k, y, x + (r.lengthMm / 2) * k, y, INK, 2.4);
  }
  s.floor(x0 - 30, x0 + W * k + 26, yf);
  columns.forEach((column) => {
    const { x0: a, x1: b } = column[0]!;
    s.dimH(at([a, 0, 0])[0], at([b, 0, 0])[0], top - 20, mm(b - a), 14, top);
    // beside the middle, so that it does not lie on the hanging rail's holder
    const x = at([a + (b - a) * 0.35, 0, 0])[0];
    for (const g of column) {
      const y = [at([0, g.y1, 0])[1], at([0, g.y0, 0])[1]] as const;
      s.dimV(x, ...y, mm(g.y1 - g.y0), Math.max(8.5, Math.min(13, (y[1] - y[0]) / 1.8)));
    }
  });
  const y0 = Math.min(...gaps.map((g) => g.y0));
  const y1 = Math.max(...gaps.map((g) => g.y1));
  if (columns.some((c) => c.length > 1))
    s.dimV(x0 - 56, at([0, y1, 0])[1], at([0, y0, 0])[1], mm(y1 - y0), 16, x0);
  s.text('Old tomondan, ichi', x0 + (W * k) / 2, yf + 34, {
    bold: true,
    color: MUTED,
    align: 'center',
  });

  cuts.forEach(({ column, index }, i) => {
    const x = x0 + W * k + 50 + i * (D * k + 50);
    const mid = (column[0]!.x0 + column[0]!.x1) / 2;
    const side: Project = (p) => [x + (p[2] - lo[2]) * k, yf - (p[1] - lo[1]) * k];
    // what the cut goes through, and the feet behind it
    const cut = inside.filter(({ b }) => b.min[0] <= mid && b.max[0] >= mid);
    view(s, pr, 'side', side, cut);
    s.floor(x - 12, x + D * k + 14, yf);
    s.dimH(x, x + D * k, top - 20, mm(D), 14, top);
    const own = shelves(column).sort((a, b) => b.b.max[1] - a.b.max[1]);
    const depths = new Set<string>();
    for (const { b } of own) {
      const depth = mm(b.max[2] - b.min[2]);
      if (depths.has(depth)) continue;
      depths.add(depth);
      const y = side([0, b.min[1], 0])[1];
      s.dimH(side(b.min)[0], side(b.max)[0], y + 20, depth, 12.5, y);
    }
    s.text(columns.length > 1 ? `${index + 1}-bo‘lim kesimi` : 'Kesim', x + (D * k) / 2, yf + 34, {
      bold: true,
      color: MUTED,
      align: 'center',
    });
  });
}

/** a product with no compartments (the electric desk): its top, large, with its own outline */
function topDrawing(s: Sheet, pr: Product) {
  const { lo, hi } = pr;
  const [W, D] = [hi[0] - lo[0], hi[2] - lo[2]];
  const k = Math.min(620 / W, 480 / D);
  const x = 104 + (620 - W * k) / 2;
  const y = 440 - (D * k) / 2;
  view(s, pr, 'top', (p) => [x + (p[0] - lo[0]) * k, y + (p[2] - lo[2]) * k]);
  s.dimH(x, x + W * k, y - 24, mm(W), 17, y);
  s.dimV(x - 40, y, y + D * k, mm(D), 17, x);
  s.text('Old tomon pastda', x + (W * k) / 2, y + D * k + 34, {
    bold: true,
    color: MUTED,
    align: 'center',
  });
}

/** the feet from above with their distances */
function feetPlan(s: Sheet, pr: Product) {
  s.line(816, 104, 816, 790, LINE, 1);
  const feet = pr.fittings.filter((f) => f.kind === 'foot');
  if (feet.length === 0) return;
  const { lo, hi } = pr;
  const [W, D] = [hi[0] - lo[0], hi[2] - lo[2]];
  s.text('Nojkalar joyi', 844, 122, { size: 15, bold: true });
  s.text('old tomon pastda', PAGE.w - PAGE.m, 122, { size: 11.5, color: MUTED, align: 'right' });
  const k = Math.min(260 / W, 170 / D);
  const [x, y] = [850, 150];
  s.rect(x, y, W * k, D * k, INSIDE, INK);
  for (const f of feet) {
    const b = fittingBox(f);
    // at least 7 units wide, or a small one would be a dot
    const r = Math.max(3.5, ((b.max[0] - b.min[0]) / 2) * k);
    s.rect(
      x + (f.position[0] - lo[0]) * k - r,
      y + (f.position[2] - lo[2]) * k - r,
      2 * r,
      2 * r,
      INK,
    );
  }
  /** the different places along one axis (feet a few millimetres apart count as one line) */
  const places = (axis: 0 | 2) => {
    const out: number[] = [];
    for (const v of feet.map((f) => f.position[axis] - lo[axis]).sort((a, b) => a - b))
      if (out.length === 0 || v - out.at(-1)! > 8) out.push(v);
    return out;
  };
  // whole millimetres that add up to the size
  const chain = (exact: number[], draw: (a: number, b: number) => void) => {
    const stops = exact.map(Math.round);
    stops.slice(1).forEach((b, i) => {
      if (b > stops[i]!) draw(stops[i]!, b);
    });
  };
  const bottom = y + D * k;
  chain([0, ...places(0), W], (a, b) =>
    s.dimH(x + a * k, x + b * k, bottom + 20, mm(b - a), 11.5, bottom),
  );
  const side = x + W * k;
  chain([0, ...places(2), D], (a, b) =>
    s.dimV(side + 22, y + a * k, y + b * k, mm(b - a), 11.5, side),
  );
}
