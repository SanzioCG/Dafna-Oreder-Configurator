import {
  B2B_MODELS,
  MAX_B2B_DRAWERS,
  MAX_B2B_SECTIONS,
  MAX_B2B_SHELVES,
  allMaterials,
  boardThickness,
  buildB2b,
  checkB2bPiece,
  getMaterial,
  grainAcross,
  newB2bPiece,
  type B2bModel,
  type B2bPiece,
  type Panel,
} from '@dafna/engine';
import { DOOR_OPEN_DEG, openAngles } from '../viewer/doorSwing';
import { panelBox } from '../viewer/mechanisms';

/**
 * ADR-047: a B2B piece as the picture studio (tools/render) draws it. Its boards are those the cost
 * is counted from (buildB2b); only the looks of small parts are added here.
 */

/** which of the piece's three boards a part is cut from; `hdf`: the thin white back */
export type PicturePart = 'body' | 'front' | 'top' | 'hdf';
type Spot = [number, number, number];

export interface PictureBox {
  id: string;
  role: string;
  part: PicturePart;
  min: Spot;
  max: Spot;
  /** the axis the decor runs along: 0 x, 1 y, 2 z */
  grain: 0 | 1 | 2;
  hingeSide?: 'left' | 'right';
  /** degrees: how far a door opens, and whether it stands open now */
  swing?: number;
  open?: boolean;
}
export interface PictureRound {
  look: 'black' | 'steel';
  at: Spot;
  radius: number;
  length: number;
  axis: 'x' | 'y' | 'z';
}

/** what a job of the studio may say about a piece besides its size and colours */
export type PictureBuild = Partial<
  Pick<B2bPiece, 'panels' | 'drawers' | 'castors' | 'doors' | 'sections'>
>;
export interface PictureItem {
  model: string;
  params?: Record<string, unknown>;
  build?: PictureBuild;
  /** decors: a board of the catalogue, or the name of a photo the staff uploaded */
  material?: string;
  front?: string;
  top?: string;
  /** 'open' or 'hidden' shows the inside */
  doors?: string;
}

const isBoard = (id: string | undefined): id is string =>
  id !== undefined && getMaterial(allMaterials, id) !== undefined;
// tables no room of the studio has a place for
const STUDIO_ONLY = ['b2b-reze', 'b2b-coffee-table'];
const kindOf = (m: B2bModel) => (STUDIO_ONLY.includes(m.id) ? 'other' : m.productType);

/** the decor every part is shown in; one colour until the fronts or the top have their own */
export function decorsOf(item: PictureItem): Record<PicturePart, string> {
  const start = newB2bPiece(item.model);
  const alike = start.front === start.body;
  return {
    body: item.material ?? start.body,
    front: item.front ?? (alike ? item.material : undefined) ?? start.front,
    top: item.top ?? item.material ?? start.top,
    hdf: 'hdf_white_3',
  };
}

/** the piece the item asks for, or null when a size or a compartment does not fit */
export function pieceOfItem(item: PictureItem): B2bPiece | null {
  const start = newB2bPiece(item.model);
  const board = (id: string | undefined, usual: string) => (isBoard(id) ? id : usual);
  return checkB2bPiece(
    {
      ...start,
      ...item.params,
      ...item.build,
      model: item.model,
      body: board(item.material, start.body),
      front: board(item.front, start.front),
      top: board(item.top, start.top),
    },
    isBoard,
  );
}

const AXES = { x: 0, y: 1, z: 2 } as const;
/** as the board is cut (ADR-041); a panel's length runs along x, or up the height of a side */
function grainOf(p: Panel): 0 | 1 | 2 {
  const side = p.rotation[2] === 90;
  const front = p.rotation[0] === 90;
  const [length, width] = side ? (['y', 'z'] as const) : (['x', front ? 'y' : 'z'] as const);
  return AXES[grainAcross(p) ? width : length];
}

export function pictureOf(piece: B2bPiece, doors?: string) {
  const real = boardThickness(allMaterials.materials);
  // each board says which of the three it is cut from, whatever two of them have in common
  const of: Record<string, string> = { body: piece.body, front: piece.front, top: piece.top };
  const built = buildB2b({ ...piece, body: 'body', front: 'front', top: 'top' }, (m) =>
    real(of[m] ?? m),
  );
  const swing = openAngles(built.panels);
  const boxes: PictureBox[] = [];
  const metal: { id: string; min: Spot; max: Spot }[] = [];
  const rounds: PictureRound[] = [];
  const disc = (
    look: PictureRound['look'],
    at: Spot,
    radius: number,
    length: number,
    axis: PictureRound['axis'],
  ) => rounds.push({ look, at, radius, length, axis });

  for (const p of built.panels) {
    const { min, max } = panelBox(p) as { min: Spot; max: Spot };
    const [x, , z] = p.position;
    if (p.id.startsWith('castor-')) {
      // two wheels under a plate
      const r = (max[1] - 12) / 2;
      disc('black', [x, max[1] - 5, z], 16, 10, 'y');
      for (const side of [-11, 11]) disc('black', [x + side, r, z], r, 14, 'x');
    } else if (p.id.startsWith('foot-')) {
      disc('black', [x, max[1] / 2, z], (max[0] - min[0]) / 2, max[1], 'y');
    } else if (p.role === 'frame') {
      metal.push({ id: p.id, min, max });
      // a glide under each post
      if (p.id.startsWith('tube-post-')) disc('black', [x, min[1] / 2, z], 13, min[1], 'y');
    } else if (p.role !== 'door' || doors !== 'hidden') {
      boxes.push({
        id: p.id,
        role: p.role,
        part: p.material in of ? (p.material as PicturePart) : 'hdf',
        min,
        max,
        grain: grainOf(p),
        ...(p.role === 'door' && {
          hingeSide: p.hingeSide === 'right' ? 'right' : 'left',
          swing: swing.get(p.id) ?? DOOR_OPEN_DEG,
          open: doors === 'open',
        }),
      });
    }
  }
  const { width: w, depth: d, height: h } = piece;
  const shape = B2B_MODELS.find((m) => m.id === piece.model)!.shape;
  // the cable covers and the lock the cost counts
  if (shape === 'metal' && piece.panels)
    for (const x of [110, w - 110]) disc('black', [x, h + 1, 90], 32, 3, 'y');
  if (shape === 'pedestal') disc('steel', [45, h - 56, d + 1], 9, 5, 'z');

  const { widthMm, heightMm, depthMm } = built.dimensions!;
  return {
    size: [widthMm, heightMm, depthMm] as Spot,
    boxes,
    metal,
    rounds,
    rails: built.rails.map((r) => ({
      at: r.position,
      radius: r.diameterMm / 2,
      length: r.lengthMm,
      axis: r.axis ?? 'x',
    })),
    // its low cabinet is on the left: it is turned the other way, so that it is seen
    mirrored: shape === 'manager',
  };
}

export function b2bPicture(item: PictureItem) {
  const piece = pieceOfItem(item);
  if (!piece) return null;
  const model = B2B_MODELS.find((m) => m.id === item.model)!;
  return {
    model: item.model,
    kind: kindOf(model),
    decors: decorsOf(item),
    ...pictureOf(piece, item.doors),
  };
}

/** what the studio's page offers */
export function b2bCatalog() {
  return B2B_MODELS.map((m) => ({
    id: m.id,
    name: m.name,
    kind: kindOf(m),
    collection: 'B2B mebel',
    decor: m.start.body,
    sizes: (['width', 'depth', 'height'] as const).map((key) => ({
      key,
      min: m[key][0],
      max: m[key][1],
      step: 1,
      default: m.start[key],
    })),
    b2b: {
      shape: m.shape,
      panels: m.start.panels,
      drawers: m.start.drawers,
      castors: m.start.castors,
      doors: m.start.doors,
      sections: m.start.sections,
      most: { sections: MAX_B2B_SECTIONS, shelves: MAX_B2B_SHELVES, drawers: MAX_B2B_DRAWERS },
    },
  }));
}
