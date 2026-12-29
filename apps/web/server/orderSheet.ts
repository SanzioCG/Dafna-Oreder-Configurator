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
 * 2026-12-29): A4 portrait, the product in its own decor, everything else black, white and grey. Page 1 the standard drawing (front, side, top,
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

/** the page in the design's units: 842 × 1190, y down; one unit = 0.707 pt */
const PAGE = { w: 842, h: 1190, m: 32 };
const K = Writer.W / PAGE.w;

const FRONTS = new Set(['door', 'drawer_front']);
/** millimetres as the workshop writes them: "361,5" */
const mm = (v: number) => String(Math.round(v * 10) / 10).replace('.', ',');

type Align = 'left' | 'right' | 'center';

/** Drawing in the design's units on top of the shared writer. */
export class Sheet {
  constructor(readonly w: Writer) {}

  newPage() {
    this.w.page = this.w.doc.addPage([Writer.W, Writer.H]);
    this.w.pages.push(this.w.page);
  }
  pt = (x: number, y: number): [number, number] => [x * K, Writer.H - y * K];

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

  dot(x: number, y: number, r: number, fill: Colour, stroke = INK) {
    const [px, py] = this.pt(x, y);
    this.w.page.drawCircle({
      x: px,
      y: py,
      size: r * K,
      color: fill,
      borderColor: stroke,
      borderWidth: 1.2 * K,
    });
  }

  /** a button that opens the address when tapped in the PDF */
  button(label: string, url: string, x: number, y: number, w: number, h: number) {
    const { doc, page } = this.w;
    const [px, py] = this.pt(x, y);
    const [W, H, r] = [w * K, h * K, (h * K) / 2];
    page.drawSvgPath(
      `M${r} 0H${W - r}A${r} ${r} 0 0 1 ${W - r} ${H}H${r}A${r} ${r} 0 0 1 ${r} 0Z`,
      { x: px, y: py, color: INK },
    );
    this.text(label, x + w / 2, y + h / 2 + 6, {
      size: 17,
      bold: true,
      color: WHITE,
      align: 'center',
    });
    page.node.addAnnot(
      doc.context.register(
        doc.context.obj({
          Type: 'Annot',
          Subtype: 'Link',
          Rect: [...this.pt(x, y + h), ...this.pt(x + w, y)],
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
function decorOf(p: Panel, soft = false): { fill: Colour; line: Colour } {
  const n = parseInt((getMaterial(allMaterials, p.material)?.colorHex ?? '#e2e4e7').slice(1), 16);
  const k = FRONTS.has(p.role) || p.role === 'back' ? 1 : 0.94;
  const [r, g, b] = [n >> 16, (n >> 8) & 255, n & 255].map((v) => (v / 255) * k) as V3;
  // a board behind a section's cut: the same colour, pale
  if (soft) {
    const pale = (v: number) => 1 - (1 - v) * 0.4;
    return { fill: rgb(pale(r), pale(g), pale(b)), line: METAL };
  }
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
function view(
  s: Sheet,
  pr: Product,
  from: keyof typeof TOWARDS,
  at: Project,
  items = pr.items,
  soft = false,
) {
  const axis = { front: 2, side: 0, top: 1 }[from];
  for (const { p, b } of [...items].sort((x, y) => x.b.max[axis]! - y.b.max[axis]!)) {
    const { fill, line } = decorOf(p, soft);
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
    if (soft || f.kind === 'slide' || (from === 'top' && f.kind === 'foot')) continue;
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
    s.text(title, 190, 44, { size: 22, bold: true, maxWidth: 450 });
    // two long board names take a line each, clear of the date on the right
    const room = 440;
    const lines = s.width(sub, 12) > room ? sub.split(' · ') : [sub];
    const widest = Math.max(...lines.map((l) => s.width(l, 12)));
    const size = Math.max(8, Math.min(lines.length > 1 ? 10.5 : 12, (12 * room) / widest));
    lines.forEach((l, i) =>
      s.text(l, 190, (lines.length > 1 ? 60 : 64) + i * 13, {
        size,
        color: MUTED,
        maxWidth: room + 1,
      }),
    );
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
      ? 'Hamma o‘lchamlar mm · old ko‘rinish eshik va panellarsiz'
      : 'Hamma o‘lchamlar mm',
  );
  if (gaps.length > 0) innerDrawing(s, pr, gaps);
  else topDrawing(s, pr);
  feetPlan(s, pr);
  if (modelUrl) {
    // founder 2026-12-29: the very last thing of the document, bottom right
    const [x, w] = [500, PAGE.w - PAGE.m - 500];
    s.text('Modelni 3D’da ko‘ring', x + w / 2, LOWER, { size: 17, bold: true, align: 'center' });
    s.text('QR’ni skanerlang yoki tugmani bosing', x + w / 2, LOWER + 21, {
      color: MUTED,
      align: 'center',
    });
    s.qr(modelUrl, x + (w - 178) / 2, LOWER + 34, 178);
    s.button('3D modelni ochish', modelUrl, x, LOWER + 224, w, 46);
  }

  s.w.pages.forEach((p, i) => {
    s.w.page = p;
    s.line(PAGE.m, 1152, right, 1152, LINE, 1);
    s.text(`Dafna · ${lead.id} · ${summary.productName} · ${summary.sizeMm} mm`, PAGE.m, 1171, {
      size: 11,
      color: MUTED,
    });
    s.text(`${i + 1} / ${s.w.pages.length}`, right, 1171, { size: 11, bold: true, align: 'right' });
  });
  return doc.save();
}

/** where the views start (their upper edge) and where the lower part of page 2 does */
const TOP = 150;
const LOWER = 872;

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

  const k = Math.min(550 / (W + D), 600 / H);
  const x0 = 110 + (550 - (W + D) * k) / 2;
  const top = TOP;
  const yf = top + H * k;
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

  // ----- below: from above, a foot close up -----
  const y1 = yf + 88;
  s.line(PAGE.m, y1 - 30, PAGE.w - PAGE.m, y1 - 30, LINE, 1);
  s.text('Tepadan ko‘rinish', PAGE.m, y1, { size: 15, bold: true });
  s.text('old tomon pastda', 400, y1, { size: 11.5, color: MUTED, align: 'right' });
  const kt = Math.min(290 / W, 122 / D);
  const tx = 44;
  const ty = y1 + 48;
  view(s, pr, 'top', (p) => [tx + (p[0] - lo[0]) * kt, ty + (p[2] - lo[2]) * kt]);
  s.dimH(tx, tx + W * kt, ty - 18, mm(W), 13, ty);
  s.dimV(tx + W * kt + 26, ty, ty + D * kt, mm(D), 13, tx + W * kt);

  const feet = fittings.filter((f) => f.kind === 'foot');
  if (footMm > 0) {
    // the corner nearest to the reader, on the left
    const foot = [...feet].sort(
      (a, b) => a.position[0] - a.position[2] - (b.position[0] - b.position[2]),
    )[0]!;
    s.text('Nojka yaqindan', 460, y1, { size: 15, bold: true });
    const [cx, cy, r] = [540, y1 + 98, 78];
    const kf = Math.min(2.4, 27 / footMm);
    const floor = cy + r * 0.42;
    const at: Project = (p) => [cx - 14 + (p[0] - foot.position[0]) * kf, floor - p[1] * kf];
    s.circle(cx, cy, r, () => {
      view(s, pr, 'front', at);
      s.floor(cx - r, cx + r, floor);
      s.dimV(cx + 42, floor - footMm * kf, floor, '', 12);
      s.text(`${mm(footMm)} mm`, cx + 26, floor + 22, { bold: true, align: 'center' });
    });
    const half = (fittingBox(foot).max[0] - fittingBox(foot).min[0]) / 2;
    s.text(`Nojka ${mm(footMm)} mm · ${feet.length} ta`, 644, floor - 32, { bold: true });
    s.line(638, floor - 36, cx - 14 + half * kf, floor - (footMm * kf) / 2, INK, 0.8);
    s.text('Pol', 644, floor + 12, { bold: true });
    s.line(638, floor + 8, cx + r * 0.86, floor, INK, 0.8);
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
  // in two columns under the views
  const y2 = Math.max(ty + D * kt + 44, footMm > 0 ? y1 + 214 : 0);
  const half = Math.ceil(shown.length / 2);
  const step = Math.min(29, (1144 - y2) / half);
  const width = (PAGE.w - 2 * PAGE.m - 28) / 2;
  shown.forEach(([name, value], i) => {
    const x = PAGE.m + (i < half ? 0 : width + 28);
    const y = y2 + (i % half) * step;
    s.text(name, x, y, { color: MUTED });
    const room = width - 88;
    const size = Math.max(9.5, Math.min(13, (13 * room) / s.width(value, 13, true)));
    s.text(value, x + 88, y, { size, bold: true, maxWidth: room + 1 });
    s.line(x, y + step * 0.38, x + width, y + step * 0.38, LINE, 0.8);
  });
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
  /** where a compartment is cut: off the middle, so that one of two doors is cut too */
  const cutAt = (c: Gap[]) => c[0]!.x0 + (c[0]!.x1 - c[0]!.x0) * 0.72;
  const through = (items: Item[], x: number) =>
    items.filter(({ b }) => b.min[0] <= x && b.max[0] >= x);
  const within = (items: Item[], c: Gap[]) =>
    items.filter(({ b }) => b.min[0] >= c[0]!.x0 - 1 && b.max[0] <= c[0]!.x1 + 1);
  const railsIn = (c: Gap[]) =>
    pr.result.rails.filter((r) => r.position[0] > c[0]!.x0 && r.position[0] < c[0]!.x1);
  /** what a section shows the depth of: the shelves, a drawer */
  const deep = (c: Gap[]) => [
    ...through(inside, cutAt(c)).filter((i) => i.p.role === 'shelf'),
    ...within(inside, c).filter((i) => i.p.role === 'drawer_side'),
  ];
  // one section through each different compartment that has something in it, two at most
  const cuts: Gap[][] = [];
  const seen = new Set<string>();
  for (const column of columns) {
    const key = [
      ...deep(column).map(({ b }) => `${b.min[1]}:${b.min[2]}:${b.max[2]}`),
      ...railsIn(column).map((r) => `rail${r.position[1]}`),
    ].join();
    if (!key || seen.has(key) || cuts.length === 2) continue;
    seen.add(key);
    cuts.push(column);
  }

  const n = cuts.length;
  const k = Math.min((690 - 50 * n) / (W + D * n), 606 / H, 0.72);
  const used = (W + D * n) * k + 50 * n;
  const x0 = 104 + Math.max(0, (690 - used) / 2);
  const top = TOP;
  const yf = top + H * k;
  const at: Project = (p) => [x0 + (p[0] - lo[0]) * k, yf - (p[1] - lo[1]) * k];
  view(s, pr, 'front', at, inside);
  for (const r of pr.result.rails) {
    const [x, y] = at(r.position);
    // a pull-out hanger runs front to back: from the front only its end shows
    if (r.axis === 'z') s.dot(x, y, 3.5, METAL);
    else s.line(x - (r.lengthMm / 2) * k, y, x + (r.lengthMm / 2) * k, y, INK, 2.4);
  }
  s.floor(x0 - 30, x0 + W * k + 26, yf);
  cuts.forEach((column, i) => {
    // where the section is taken
    const x = at([cutAt(column), 0, 0])[0];
    s.line(x, top - 6, x, yf + 14, INK, 1.1, [9, 3, 2, 3]);
    s.dot(x, yf + 24, 9, WHITE);
    s.text(String(i + 1), x, yf + 28, { size: 11.5, bold: true, align: 'center' });
  });
  columns.forEach((column) => {
    const { x0: a, x1: b } = column[0]!;
    s.dimH(at([a, 0, 0])[0], at([b, 0, 0])[0], top - 20, mm(b - a), 14, top);
    const x = at([a + (b - a) * 0.32, 0, 0])[0];
    for (const g of column) {
      const y = [at([0, g.y1, 0])[1], at([0, g.y0, 0])[1]] as const;
      s.dimV(x, ...y, mm(g.y1 - g.y0), Math.max(8.5, Math.min(13, (y[1] - y[0]) / 1.8)));
    }
  });
  const y0 = Math.min(...gaps.map((g) => g.y0));
  const y1 = Math.max(...gaps.map((g) => g.y1));
  if (columns.some((c) => c.length > 1))
    s.dimV(x0 - 56, at([0, y1, 0])[1], at([0, y0, 0])[1], mm(y1 - y0), 16, x0);
  const caption = { bold: true, color: MUTED, align: 'center' } as const;
  s.text('Old tomondan, ichi', x0 + (W * k) / 2, yf + 52, caption);

  cuts.forEach((column, i) => {
    const x = x0 + W * k + 50 + i * (D * k + 50);
    const cutX = cutAt(column);
    const side: Project = (p) => [x + (p[2] - lo[2]) * k, yf - (p[1] - lo[1]) * k];
    // behind the cut: the compartment's left wall and what stands between it and the cut
    const behind = pr.items.filter(
      ({ p, b }) =>
        b.max[0] < cutX &&
        b.max[0] >= column[0]!.x0 - 1 &&
        (UPRIGHT.has(p.role) || p.role === 'drawer_side'),
    );
    view(s, pr, 'side', side, behind, true);
    // the cut boards, doors and drawer fronts included, in full colour with a heavy outline
    const cut = through(pr.items, cutX);
    view(s, pr, 'side', side, cut);
    for (const { b } of cut) {
      const [xa, ya] = side([0, b.max[1], b.min[2]]);
      const [xb, yb] = side([0, b.min[1], b.max[2]]);
      s.rect(xa, ya, xb - xa, yb - ya, undefined, INK, 1.8);
    }
    for (const r of railsIn(column)) {
      const [cx, cy] = side(r.position);
      if (r.axis === 'z') {
        s.line(cx - (r.lengthMm / 2) * k, cy, cx + (r.lengthMm / 2) * k, cy, INK, 3);
      } else s.dot(cx, cy, Math.max(3.5, (r.diameterMm / 2) * k), METAL);
    }
    s.floor(x - 12, x + D * k + 14, yf);
    s.dimH(x, x + D * k, top - 20, mm(D), 14, top);
    const depths = new Set<string>();
    for (const { b } of deep(column).sort((a, c) => c.b.max[1] - a.b.max[1])) {
      const depth = mm(b.max[2] - b.min[2]);
      if (depths.has(depth)) continue;
      depths.add(depth);
      const y = side([0, b.min[1], 0])[1];
      s.dimH(side(b.min)[0], side(b.max)[0], y + 24, depth, 12.5, y);
    }
    s.text(`${i + 1}–${i + 1} kesim`, x + (D * k) / 2, yf + 52, caption);
  });
}

/** a product with no compartments (the electric desk): its top, large, with its own outline */
function topDrawing(s: Sheet, pr: Product) {
  const { lo, hi } = pr;
  const [W, D] = [hi[0] - lo[0], hi[2] - lo[2]];
  const k = Math.min(660 / W, 600 / D);
  const x = 104 + (660 - W * k) / 2;
  const y = TOP;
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
  s.line(PAGE.m, LOWER - 34, PAGE.w - PAGE.m, LOWER - 34, LINE, 1);
  const feet = pr.fittings.filter((f) => f.kind === 'foot');
  if (feet.length === 0) return;
  const { lo, hi } = pr;
  const [W, D] = [hi[0] - lo[0], hi[2] - lo[2]];
  s.text('Nojkalar joyi', PAGE.m, LOWER, { size: 15, bold: true });
  s.text('old tomon pastda', 430, LOWER, { size: 11.5, color: MUTED, align: 'right' });
  const k = Math.min(330 / W, 200 / D);
  const [x, y] = [44, LOWER + 24];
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
