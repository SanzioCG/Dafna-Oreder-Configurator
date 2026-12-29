import {
  allMaterials,
  computeBom,
  contourPoints,
  getMaterial,
  hardwareV1,
  modelFittings,
  type Fitting,
  type Panel,
} from '@dafna/engine';
import { PDFDocument, rgb } from 'pdf-lib';
import { translate } from '../src/i18n/translate';
import { summarizeResult } from '../src/lead/summary';
import { DAFNA_CONTACT } from '../src/site';
import {
  centre,
  drawIso,
  drawPictogram,
  drawerOf,
  fittingItems,
  pictogramOf,
  railBox,
  union,
  type Item,
} from './assemblyPdf';
import { Sheet } from './orderSheet';
import type { OrderPdfInput } from './orderPdf';
import {
  INK,
  LINE,
  MUTED,
  Writer,
  boardBox,
  drawLogo,
  loadFonts,
  type Box,
  type V3,
} from './pdfKit';

/**
 * ADR-053: the customer's own document (founder 2026-12-29: "like the assembly guide, nice looking"): two
 * pages in the guide's style, large pictures and few words. Page 1 the product in its decor with
 * its size, page 2 what is inside it, and last the QR code and button of the turnable 3D model.
 * No price, nothing about the customer; the workshop's drawing is orderSheet.ts.
 */

type Lang = 'uz' | 'ru';

const TXT = {
  uz: {
    title: 'Sizning mebelingiz',
    order: 'Ariza',
    cm: 'sm',
    colour: 'Rangi',
    inside: 'Ichida nimalar bor',
    door: 'Eshik',
    drawer: 'Tortma',
    shelf: 'Polka',
    rail: 'Kiyim ilgichi',
    handle: 'Dastak',
    push: 'Bosib ochiladi',
    foot: 'Nojka',
    see: '3D’da aylantirib ko‘ring',
    how: 'Telefon kamerasini QR’ga tuting yoki tugmani bosing.',
    open: '3D modelni ochish',
    help: 'Savolingiz bormi? Qo‘ng‘iroq qiling va ariza raqamini ayting',
  },
  ru: {
    title: 'Ваша мебель',
    order: 'Заявка',
    cm: 'см',
    colour: 'Цвет',
    inside: 'Что внутри',
    door: 'Дверь',
    drawer: 'Ящик',
    shelf: 'Полка',
    rail: 'Вешалка для одежды',
    handle: 'Ручка',
    push: 'Открытие нажатием',
    foot: 'Ножка',
    see: 'Покрутите модель в 3D',
    how: 'Наведите камеру телефона на QR-код или нажмите кнопку.',
    open: 'Открыть 3D-модель',
    help: 'Есть вопрос? Позвоните и назовите номер заявки',
  },
} satisfies Record<Lang, Record<string, string>>;

const WHITE = rgb(1, 1, 1);
const PANEL = rgb(0.965, 0.968, 0.973);

type Rgb = [number, number, number];
const rgbOf = (material: string): Rgb => {
  const n = parseInt((getMaterial(allMaterials, material)?.colorHex ?? '#e2e4e7').slice(1), 16);
  return [(n >> 16) / 255, ((n >> 8) & 255) / 255, (n & 255) / 255];
};

/** a board's three seen faces in its own decor, lit from above; light edges on a dark one */
function paintOf(p: Panel): NonNullable<Item['paint']> {
  const c = rgbOf(p.material);
  const lit = (k: number) => rgb(...(c.map((v) => (k > 1 ? 1 - (1 - v) * (2 - k) : v * k)) as Rgb));
  const dark = 0.3 * c[0] + 0.59 * c[1] + 0.11 * c[2] < 0.3;
  return {
    top: lit(1.35),
    front: lit(1.06),
    right: lit(0.84),
    stroke: dark ? rgb(0.62, 0.64, 0.68) : rgb(0.24, 0.24, 0.27),
    width: 0.55,
  };
}

/** ADR-042: a milled top in its own shape */
const outlineOf = (p: Panel, b: Box): Pick<Item, 'outline'> =>
  p.contour
    ? { outline: contourPoints(p).map((c) => [b.min[0] + c.x, b.max[2] - c.y] as [number, number]) }
    : {};

const shifted = (b: Box, z: number): Box => ({
  min: [b.min[0], b.min[1], b.min[2] + z],
  max: [b.max[0], b.max[1], b.max[2] + z],
});

/** a door standing open at a right angle on its left edge */
function opened(b: Box): Box {
  const [w, t] = [b.max[0] - b.min[0], b.max[2] - b.min[2]];
  return {
    min: [b.min[0], b.min[1], b.max[2]],
    max: [b.min[0] + t, b.max[1], b.max[2] + w],
  };
}

export async function buildCustomerPdf(
  input: Omit<OrderPdfInput, 'lead'> & { id: string; lang: Lang; modelUrl?: string },
): Promise<Uint8Array> {
  const { id, template, params, result, lang, modelUrl } = input;
  const T = TXT[lang];
  const doc = await PDFDocument.create();
  doc.setTitle(`Dafna — ${T.title} ${id}`);
  doc.setProducer('Dafna configurator');
  const w = new Writer(doc, await loadFonts(doc));
  const s = new Sheet(w);
  const { M } = Writer;
  const right = Writer.W - M;
  const summary = summarizeResult(params, result, lang, template);
  const cm = (v: number) => `${String(Math.round(v) / 10).replace('.', ',')} ${T.cm}`;

  const boards = result.panels.map((p) => ({ p, box: boardBox(p) }));
  const fittings = modelFittings(template, result);
  const product = union(boards.map((b) => b.box));
  if (fittings.some((f) => f.kind === 'foot')) product.min[1] = 0;
  const [x0, y0, z0] = product.min;
  const [x1, y1, z1] = product.max;

  const header = (title: string, sub: string) => {
    w.newPage();
    drawLogo(w, M, Writer.H - M, 88);
    w.text(`${T.order} ${id}`, right, Writer.H - M - 17, {
      size: 9.5,
      bold: true,
      align: 'right',
    });
    w.text(title, M, Writer.H - 106, {
      size: Math.min(25, (25 * (right - M)) / w.width(title, 25, true)),
      bold: true,
    });
    w.text(sub, M, Writer.H - 127, { size: 13, color: MUTED });
  };

  const inside = boards.some(({ p }) => /^(door|shelf|drawer_front)$/.test(p.role));
  /** a desk with nothing in it: one page, the 3D model under the picture */
  const low = inside ? 0 : 150;

  // ===== page 1: the product, its size, its colours =====
  header(summary.productName, summary.sizeCm);
  const seen = fittings.filter((f) => f.kind !== 'slide');
  const P = drawIso(
    w,
    [
      ...boards.map(({ p, box }) => ({
        box,
        fresh: false,
        off: [0, 0, 0] as V3,
        paint: paintOf(p),
        ...outlineOf(p, box),
      })),
      ...fittingItems(seen),
    ],
    { x: M + 46, y: 178 + low, w: right - M - 86, h: 500 - low },
    false,
    [product],
  );
  /** a size along an edge of the product, `out` points away from it */
  const size = (a: V3, b: V3, out: [number, number], label: string) => {
    const [p, q] = [P(a), P(b)];
    const at = (v: [number, number], k: number): [number, number] => [
      v[0] + out[0] * k,
      v[1] + out[1] * k,
    ];
    for (const v of [p, q]) w.line(...at(v, 5), ...at(v, 25), LINE, 0.6);
    const [c, d] = [at(p, 20), at(q, 20)];
    w.line(...c, ...d, INK, 0.9);
    for (const v of [c, d]) w.page.drawCircle({ x: v[0], y: v[1], size: 1.9, color: INK });
    const [mx, my] = [(c[0] + d[0]) / 2, (c[1] + d[1]) / 2];
    const tw = w.width(label, 14, true) + 12;
    // beside an upright line, on a slanted one
    const beside = out[1] === 0;
    if (!beside) w.rect(mx - tw / 2, my - 10, tw, 20, { fill: WHITE });
    w.text(label, beside ? mx - tw / 2 - 2 : mx, my - 5, { size: 14, bold: true, align: 'center' });
  };
  const lift = template.bazis?.param?.lift;
  size([x0, y0, z1], [x1, y0, z1], [-0.5, -0.87], cm(x1 - x0));
  size([x1, y0, z1], [x1, y0, z0], [0.5, -0.87], cm(z1 - z0));
  size(
    [x0, y0, z1],
    [x0, y1, z1],
    [-1, 0],
    lift ? `${lift.minMm / 10}–${lift.maxMm / 10} ${T.cm}` : cm(y1 - y0),
  );

  const colours = [
    ...new Set(
      boards
        .filter(
          ({ p }) => p.role !== 'back' && p.role !== 'frame' && !/^drawer_(?!front)/.test(p.role),
        )
        .map(({ p }) => p.material),
    ),
  ];
  w.text(T.colour, M, 118 + low, { size: 13, bold: true });
  colours.slice(0, 3).forEach((material, i) => {
    const m = getMaterial(allMaterials, material);
    const x = M + (i * (right - M)) / Math.max(2, Math.min(3, colours.length));
    w.page.drawCircle({
      x: x + 15,
      y: 85 + low,
      size: 15,
      color: rgb(...rgbOf(material)),
      borderColor: LINE,
      borderWidth: 0.8,
    });
    w.text(m ? translate(lang, m.decorName) : material, x + 40, 81 + low, {
      size: 12,
      bold: true,
      maxWidth: (right - M) / Math.max(2, colours.length) - 48,
    });
  });

  if (inside) insidePage();

  if (modelUrl) {
    w.rect(M, 66, right - M, 148, { fill: PANEL });
    const u = 842 / Writer.W;
    s.qr(modelUrl, (M + 14) * u, (Writer.H - 200) * u, 120 * u);
    w.text(T.see, M + 158, 168, { size: 18, bold: true });
    w.text(T.how, M + 158, 147, { size: 10.5, color: MUTED, maxWidth: right - M - 172 });
    s.button(T.open, modelUrl, (M + 158) * u, (Writer.H - 124) * u, 230 * u, 40 * u);
  }
  w.pages.forEach((page, i) => {
    w.page = page;
    w.text(`${T.help}: ${DAFNA_CONTACT.phone}`, M, 36, { size: 9, color: MUTED });
    w.text(`${i + 1} / ${w.pages.length}`, right, 36, { size: 9, bold: true, align: 'right' });
  });
  return doc.save();

  function insidePage() {
    // ===== page 2: open, what is in it, the 3D model =====
    header(T.inside, summary.productName);
    const doors = boards.filter(({ p }) => p.role === 'door');
    // the drawers stand open like stairs, the lowest furthest, so that each shows its inside
    const drawerFronts = boards
      .filter(({ p }) => p.role === 'drawer_front')
      .sort((a, b) => b.box.min[1] - a.box.min[1]);
    const drawerZ = new Map(
      drawerFronts.map(({ p }, i) => [
        drawerOf(p),
        (z1 - z0) * (drawerFronts.length > 1 ? 0.18 + (0.5 * i) / (drawerFronts.length - 1) : 0.5),
      ]),
    );
    const items: Item[] = [];
    const spots = new Map<string, V3[]>();
    const spot = (kind: string, v: V3) => spots.set(kind, [...(spots.get(kind) ?? []), v]);
    const ghosts: Box[] = [];
    for (const { p, box } of boards) {
      let at = box;
      if (p.role === 'door') {
        if (p.hingeSide === 'right') {
          // it would hide the inside: only its outline
          ghosts.push(box);
          continue;
        }
        at = opened(box);
        spot('door', [at.max[0], (at.min[1] + at.max[1]) / 2, (at.min[2] + at.max[2]) / 2]);
      } else if (p.role.startsWith('drawer_')) at = shifted(box, drawerZ.get(drawerOf(p)) ?? 0);
      const c = centre(at);
      if (p.role === 'shelf') spot('shelf', [c[0], at.max[1], at.max[2]]);
      if (p.role === 'drawer_front') spot('drawer', [c[0], c[1], at.max[2]]);
      items.push({ box: at, fresh: false, off: [0, 0, 0], paint: paintOf(p) });
    }
    // only such doors: the number low on one, clear of what is inside
    if (!spots.has('door') && ghosts[0]) {
      const { min, max } = ghosts[0];
      spot('door', [(min[0] + max[0]) / 2, min[1] + (max[1] - min[1]) * 0.1, max[2]]);
    }
    const dark = { ...paintOf(boards[0]!.p), top: MUTED, front: INK, right: INK, stroke: INK };
    for (const r of result.rails) {
      const box = railBox(r);
      items.push({ box, fresh: false, off: [0, 0, 0], paint: dark });
      spot('rail', centre(box));
    }
    const onDoor = new Set(doors.map(({ p }) => p.id));
    const shown: Fitting[] = [];
    for (const f of seen) {
      if (f.panelId && onDoor.has(f.panelId)) continue;
      const on = boards.find(({ p }) => p.id === f.panelId)?.p;
      const z = on?.role === 'drawer_front' ? (drawerZ.get(drawerOf(on)) ?? 0) : 0;
      shown.push(z ? { ...f, position: [f.position[0], f.position[1], f.position[2] + z] } : f);
    }
    items.push(...fittingItems(shown));
    const Q = drawIso(w, items, { x: M, y: 352, w: right - M, h: 330 }, false, ghosts);
    for (const { min, max } of ghosts) {
      const corners: V3[] = [
        [min[0], min[1], max[2]],
        [max[0], min[1], max[2]],
        max,
        [min[0], max[1], max[2]],
      ];
      corners.forEach((c, i) => w.line(...Q(c), ...Q(corners[(i + 1) % 4]!), INK, 1.1, [4, 3]));
    }

    // the cards of the guide: a number (as on the picture) or a pictogram, a name, how many
    const bom = computeBom(template, params, result).filter((b) => b.kind === 'hardware');
    const ofKind = (kind: string) =>
      bom.filter((b) => hardwareV1.items.find((i) => i.id === b.ref)?.kind === kind);
    const cards: { name: string; count: number; at?: V3; icon?: ReturnType<typeof pictogramOf> }[] =
      [];
    const counted = (kind: 'door' | 'drawer' | 'shelf' | 'rail', count: number) => {
      const places = spots.get(kind);
      if (count > 0) cards.push({ name: T[kind], count, at: places?.[places.length >> 1] });
    };
    counted('door', doors.length);
    counted('drawer', boards.filter(({ p }) => p.role === 'drawer_front').length);
    counted('shelf', boards.filter(({ p }) => p.role === 'shelf').length);
    counted('rail', result.rails.length);
    const pushed = !fittings.some((f) => f.kind === 'handle');
    for (const kind of ['handle', 'foot'] as const) {
      const of = ofKind(kind);
      if (of.length > 0)
        cards.push({
          // a push latch instead of a handle
          name: kind === 'handle' && pushed ? T.push : T[kind],
          count: of.reduce((n, b) => n + b.qty, 0),
          icon: kind === 'handle' && pushed ? null : pictogramOf(of[0]!.ref),
        });
    }

    let no = 0;
    const [cw, ch, gap] = [(right - M - 16) / 3, 42, 8];
    cards.slice(0, 6).forEach((c, i) => {
      const x = M + (i % 3) * (cw + gap);
      const y = 290 - Math.floor(i / 3) * (ch + gap);
      w.rect(x, y, cw, ch, { stroke: LINE, width: 0.8 });
      const [bx, by] = [x + 21, y + ch / 2];
      if (c.icon) drawPictogram(w, c.icon, bx - 10, by + 10, 20);
      else if (c.at) {
        no += 1;
        for (const [px, py, r] of [
          [bx, by, 11],
          [...Q(c.at), 10],
        ] as [number, number, number][]) {
          w.page.drawCircle({
            x: px,
            y: py,
            size: r,
            color: INK,
            borderColor: WHITE,
            borderWidth: 1,
          });
          w.text(String(no), px, py - 3.6, { size: 10, bold: true, color: WHITE, align: 'center' });
        }
      }
      const count = `× ${c.count}`;
      // nothing to point at: the name starts at the edge
      const tx = c.icon || c.at ? 40 : 14;
      const room = cw - tx - 12 - w.width(count, 12, true) - 6;
      const words = Math.max(7.5, Math.min(10.5, (10.5 * room) / w.width(c.name, 10.5, true)));
      w.text(c.name, x + tx, by - 3.6, { size: words, bold: true, maxWidth: room + 1 });
      w.text(count, x + cw - 10, by - 4.2, { size: 12, bold: true, align: 'right' });
    });
  }
}
