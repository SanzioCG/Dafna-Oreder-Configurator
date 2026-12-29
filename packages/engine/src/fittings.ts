import fittingsJson from '../catalog/fittings.v1.json' with { type: 'json' };
import type { GenerateResult, Panel, Template, Vec3 } from './types.js';

/**
 * ADR-049: the handles, drawer slides and feet of a collection model as they really look in
 * Dafna's Bazis files, and where they are. Only the look: no board, count, price or workshop file
 * depends on it, so the generators stay as they are (freeze rule). The 3D view and the drawings
 * (order PDF, the masters' sheet, the assembly card) draw the same list.
 *
 * Feet: the drawn places, each kept to the board it stands under or to the nearest edge when the
 * size changes. Handles and slides: the rule the files follow (a test compares it with them).
 */

/** a purchased item's own 3D model: triangles by material, mm */
export interface FittingMesh {
  /** the material's name in Bazis ("Пластмасса черный") */
  material: string;
  /** x, y, z of each point */
  vertices: number[];
  /** three point numbers a triangle */
  triangles: number[];
}

/** a slide's rails: cross-sections, X = from the drawer's side (0) to the carcass, Y about its middle */
export interface SlideSection {
  carcass: [number, number][];
  drawer: [number, number][];
}

interface Foot {
  ref: string;
  x: number;
  z: number;
  along: string;
}

interface FittingsFile {
  shapes: Record<string, FittingMesh[]>;
  slide: SlideSection;
  places: Record<string, { size: string; feet: Foot[]; drawnHandles: { at: number[] }[] }[]>;
}

const file = fittingsJson as unknown as FittingsFile;
export const FITTING_SHAPES: Readonly<Record<string, FittingMesh[]>> = file.shapes;
export const SLIDE_SECTION: Readonly<SlideSection> = file.slide;

export interface Fitting {
  id: string;
  kind: 'handle' | 'foot' | 'slide';
  /** the shape (a key of FITTING_SHAPES); a slide is its section, `lengthMm` long */
  shape: string;
  /**
   * a handle: its middle on the front's face; a foot: its middle under the board; a slide: its
   * middle on the drawer side's outer face, at the front end
   */
  position: Vec3;
  /** degrees, XYZ order, as a board's */
  rotation: Vec3;
  /** a handle: the front it is on (it moves with it); a slide: the drawer's side */
  panelId?: string;
  /** a slide: which way the carcass is (-1 = to the left) */
  outward?: 1 | -1;
  lengthMm?: number;
}

/** the handle's middle: from a door's free edge / from the top of a low front, as in every file */
const HANDLE_EDGE_MM = 40;
/** a cabinet door's handle: 910 mm above the floor, on a low door 120 mm under its top */
const HANDLE_HEIGHT_MM = 910;
const HANDLE_TOP_MM = 120;
/** a slide's middle above the bottom of the drawer's side (every file) */
const SLIDE_ABOVE_MM = 41.9;
const SLIDE_STEP_MM = 50;
/** a foot this close to an edge keeps its distance to it */
const EDGE_MM = 100;

type Range = [number, number];

/** a board's reach along X, Y, Z (its rotations are multiples of 90°, as every generator makes) */
function reach(p: Panel): [Range, Range, Range] {
  const [rx, , rz] = p.rotation;
  const size: Vec3 =
    rz === 90
      ? [p.thicknessMm, p.lengthMm, p.widthMm]
      : rx === 90
        ? [p.lengthMm, p.widthMm, p.thicknessMm]
        : [p.lengthMm, p.thicknessMm, p.widthMm];
  return [0, 1, 2].map((i) => [p.position[i]! - size[i]! / 2, p.position[i]! + size[i]! / 2]) as [
    Range,
    Range,
    Range,
  ];
}

const r1 = (v: number) => Math.round(v * 10) / 10;

/** a place inside a drawn range, moved to the new range: near an end it keeps its distance */
function carry(v: number, [a, b]: Range, [c, d]: Range): number {
  if (v - a <= EDGE_MM && v - a <= b - v) return c + (v - a);
  if (b - v <= EDGE_MM) return d - (b - v);
  return c + ((v - a) / (b - a)) * (d - c);
}

const UPRIGHT = new Set(['side', 'partition', 'leg']);

function feet(template: Template, result: GenerateResult): Fitting[] {
  const places = file.places[template.templateId];
  const dims = result.dimensions;
  if (!places || !dims) return [];
  const count = (ref: string) => result.hardware?.find((h) => h.ref === ref)?.qty ?? 0;
  const off = (size: string) => {
    const [w = 0, h = 0, d = 0] = size.split('x').map(Number);
    return Math.abs(w - dims.widthMm) + Math.abs(h - dims.heightMm) + Math.abs(d - dims.depthMm);
  };
  // the drawn size nearest to this one, with as many feet as the hardware list counts
  const place = places
    .filter((s) => s.feet.length > 0 && count(s.feet[0]!.ref) === s.feet.length)
    .sort((a, b) => off(a.size) - off(b.size))[0];
  const drawn = place && template.bazis?.sizes.find((s) => s.id === place.size);
  if (!place || !drawn) return [];
  const under = Math.min(...result.panels.map((p) => reach(p)[1][0]));
  return place.feet.map((f, i): Fitting => {
    // the upright board it stands under: the foot follows it
    const board = drawn.panels.find((p) => {
      const [x, , z] = reach(p);
      return (
        UPRIGHT.has(p.role) &&
        f.x >= x[0] &&
        f.x <= x[1] &&
        f.z >= z[0] - EDGE_MM &&
        f.z <= z[1] + EDGE_MM
      );
    });
    const now = board && result.panels.find((p) => p.id === board.id);
    const [bx, , bz] = board && now ? reach(board) : [null, null, null];
    const x =
      bx && now
        ? reach(now)[0][0] + (f.x - bx[0])
        : carry(f.x, [0, drawn.widthMm], [0, dims.widthMm]);
    const z =
      bz && now ? carry(f.z, bz, reach(now)[2]) : carry(f.z, [0, drawn.depthMm], [0, dims.depthMm]);
    return {
      id: `foot-${i + 1}`,
      kind: 'foot',
      shape: f.ref,
      position: [r1(x), r1(under), r1(z)],
      rotation: [0, f.along === 'z' ? 90 : 0, 0],
    };
  });
}

function handles(template: Template, result: GenerateResult): Fitting[] {
  const ref = result.hardware?.find((h) => h.qty > 0 && h.ref.startsWith('handle_'))?.ref;
  if (!ref || !FITTING_SHAPES[ref]) return [];
  // low furniture has its handles lying, a cabinet's doors have them standing
  const lying = template.productType !== 'wardrobe';
  return result.panels
    .filter((p) => p.role === 'door' || p.role === 'drawer_front')
    .map((p): Fitting => {
      const [x, y, z] = reach(p);
      const middle = (r: Range) => (r[0] + r[1]) / 2;
      const base = { id: `handle-${p.id}`, kind: 'handle' as const, shape: ref, panelId: p.id };
      if (p.role === 'drawer_front' || lying)
        return {
          ...base,
          position: [
            r1(middle(x)),
            r1(p.role === 'drawer_front' ? middle(y) : y[1] - HANDLE_EDGE_MM),
            z[1],
          ],
          rotation: [0, 0, 0],
        };
      return {
        ...base,
        position: [
          r1(p.hingeSide === 'right' ? x[0] + HANDLE_EDGE_MM : x[1] - HANDLE_EDGE_MM),
          r1(Math.min(HANDLE_HEIGHT_MM, y[1] - HANDLE_TOP_MM)),
          z[1],
        ],
        rotation: [0, 0, 90],
      };
    });
}

function slides(template: Template, result: GenerateResult): Fitting[] {
  if (!result.hardware?.some((h) => h.qty > 0 && h.ref.startsWith('slide_'))) return [];
  const drawn = template.bazis?.sizes.find((s) => s.slideLengthsMm?.length);
  const longest = drawn?.slideLengthsMm?.at(-1);
  if (!longest) return [];
  const sides = result.panels.filter((p) => p.role === 'drawer_side');
  return sides.map((p): Fitting => {
    const [x, y, z] = reach(p);
    const other = sides.find(
      (q) => q !== p && q.id.replace(/-(left|right)$/, '') === p.id.replace(/-(left|right)$/, ''),
    );
    const outward = other && other.position[0] < p.position[0] ? 1 : -1;
    // the drawn slide; a drawer too short for it takes the next length down (they go by 50 mm)
    const fits = Math.floor((z[1] - z[0]) / SLIDE_STEP_MM) * SLIDE_STEP_MM;
    return {
      id: `slide-${p.id}`,
      kind: 'slide',
      shape: 'slide',
      position: [outward > 0 ? x[1] : x[0], r1(y[0] + SLIDE_ABOVE_MM), z[1]],
      rotation: [0, 0, 0],
      panelId: p.id,
      outward,
      lengthMm: Math.min(longest, fits),
    };
  });
}

/** Everything bought that shows on a collection model; [] = nothing known (the archived products). */
export function modelFittings(template: Template, result: GenerateResult): Fitting[] {
  if (!template.bazis || result.panels.length === 0) return [];
  return [...feet(template, result), ...handles(template, result), ...slides(template, result)];
}

/** A shape's point moved to its fitting's place (the drawings project these). */
export function placePoint(f: Fitting, [x, y, z]: Vec3): Vec3 {
  const [px, py, pz] = f.position;
  if (f.rotation[2] === 90) return [px - y, py + x, pz + z];
  if (f.rotation[1] === 90) return [px + z, py + y, pz - x];
  return [px + x, py + y, pz + z];
}

/** A fitting's triangles in product mm, by material (a slide: both rails, closed in). */
export function fittingTriangles(f: Fitting): { material: string; points: Vec3[][] }[] {
  if (f.kind === 'slide') {
    const rail = (section: [number, number][]) => {
      const at = ([x, y]: [number, number], z: number): Vec3 => [
        f.position[0] + (f.outward ?? 1) * x,
        f.position[1] + y,
        f.position[2] + z,
      ];
      const len = -(f.lengthMm ?? 0);
      return section.flatMap((a, i): Vec3[][] => {
        const b = section[(i + 1) % section.length]!;
        return [
          [at(a, 0), at(b, 0), at(b, len)],
          [at(a, 0), at(b, len), at(a, len)],
        ];
      });
    };
    return [
      { material: 'carcass', points: rail(SLIDE_SECTION.carcass) },
      { material: 'drawer', points: rail(SLIDE_SECTION.drawer) },
    ];
  }
  return (FITTING_SHAPES[f.shape] ?? []).map((m) => ({
    material: m.material,
    points: Array.from({ length: m.triangles.length / 3 }, (_, t) =>
      [0, 1, 2].map((k) => {
        const v = m.triangles[3 * t + k]! * 3;
        return placePoint(f, [m.vertices[v]!, m.vertices[v + 1]!, m.vertices[v + 2]!]);
      }),
    ),
  }));
}

export interface FittingBox {
  min: Vec3;
  max: Vec3;
}

/** A fitting's reach in product mm (the box the drawings' views show it in). */
export function fittingBox(f: Fitting): FittingBox {
  const pts = fittingTriangles(f).flatMap((m) => m.points.flat());
  return {
    min: [0, 1, 2].map((i) => Math.min(...pts.map((p) => p[i]!))) as Vec3,
    max: [0, 1, 2].map((i) => Math.max(...pts.map((p) => p[i]!))) as Vec3,
  };
}
