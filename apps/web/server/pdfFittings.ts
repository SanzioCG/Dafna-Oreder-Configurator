import {
  SLIDE_SECTION,
  fittingBox,
  fittingTriangles,
  type Fitting,
  type FittingBox,
} from '@dafna/engine';
import { rgb } from 'pdf-lib';
import { INK, polygon, type V3, type Writer } from './pdfKit';

/**
 * ADR-049: handles, slides and feet on the drawings, with their own shape from Dafna's Bazis files
 * (`modelFittings`): what faces the reader is filled, its outline and sharp edges are lines.
 */

type Project = (p: V3) => [number, number];
type Colour = ReturnType<typeof rgb>;

export interface FittingStyle {
  /** fill by the material's Bazis name; absent = lines only */
  fill?: (material: string) => Colour;
  stroke?: Colour;
  width?: number;
}

/** the item's own colour, a little lighter than on the product so that its edges still show */
export const itemColour = (material: string): Colour =>
  /бел/i.test(material)
    ? rgb(0.97, 0.97, 0.97)
    : /хром/i.test(material)
      ? rgb(0.78, 0.8, 0.82)
      : rgb(0.24, 0.25, 0.27);

/** edges sharper than this are drawn */
const CREASE = Math.cos((35 * Math.PI) / 180);

const sub = (a: V3, b: V3): V3 => [a[0] - b[0], a[1] - b[1], a[2] - b[2]];
const dot = (a: V3, b: V3) => a[0] * b[0] + a[1] * b[1] + a[2] * b[2];
const normal = ([a, b, c]: V3[]): V3 => {
  const [u, v] = [sub(b!, a!), sub(c!, a!)];
  const n: V3 = [u[1] * v[2] - u[2] * v[1], u[2] * v[0] - u[0] * v[2], u[0] * v[1] - u[1] * v[0]];
  const len = Math.hypot(...n) || 1;
  return [n[0] / len, n[1] / len, n[2] / len];
};

/** A handle or a foot seen from `towards` (a vector from the product to the reader). */
export function drawFitting(
  w: Writer,
  f: Fitting,
  project: Project,
  towards: V3,
  { fill, stroke = INK, width = 0.4 }: FittingStyle = {},
) {
  // far parts first (a foot's plate lies on its block)
  const depth = (points: V3[][]) => Math.max(...points.flat().map((p) => dot(p, towards)));
  const parts = fittingTriangles(f)
    .map((m) => ({
      material: m.material,
      facing: m.points
        .map((t) => ({ t, n: normal(t) }))
        .filter(({ n }) => dot(n, towards) > 0.01)
        .sort((a, b) => depth([a.t]) - depth([b.t])),
    }))
    .sort((a, b) => depth(a.facing.map((x) => x.t)) - depth(b.facing.map((x) => x.t)));
  for (const { material, facing } of parts) {
    if (fill)
      for (const { t } of facing) {
        const colour = fill(material);
        // the thin stroke closes the hairlines between neighbours
        polygon(w, t.map(project), { fill: colour, stroke: colour, width: 0.15 });
      }
    const edges = new Map<string, { a: V3; b: V3; normals: V3[] }>();
    for (const { t, n } of facing)
      t.forEach((a, i) => {
        const b = t[(i + 1) % 3]!;
        const key = [a, b]
          .map((p) => p.map((v) => v.toFixed(2)).join())
          .sort()
          .join('|');
        const e = edges.get(key);
        if (e) e.normals.push(n);
        else edges.set(key, { a, b, normals: [n] });
      });
    for (const { a, b, normals } of edges.values())
      if (normals.length < 2 || dot(normals[0]!, normals[1]!) < CREASE) {
        const [p, q] = [project(a), project(b)];
        w.line(p[0], p[1], q[0], q[1], stroke, width);
      }
  }
}

/** A slide from the front: the cross-sections of its two rails. */
export function drawSlideSection(w: Writer, f: Fitting, project: Project, colour = INK) {
  for (const section of [SLIDE_SECTION.carcass, SLIDE_SECTION.drawer])
    polygon(
      w,
      section.map(([x, y]) =>
        project([f.position[0] + (f.outward ?? 1) * x, f.position[1] + y, f.position[2]]),
      ),
      { stroke: colour, width: 0.25 },
    );
}

/** A slide's rails as boxes: from the side and in 3D nothing more of them shows. */
export function slideBoxes(f: Fitting): { carcass: FittingBox; drawer: FittingBox } {
  const { min, max } = fittingBox(f);
  const reach = (section: [number, number][]): FittingBox => {
    const xs = section.map(([x]) => f.position[0] + (f.outward ?? 1) * x);
    const ys = section.map(([, y]) => f.position[1] + y);
    return {
      min: [Math.min(...xs), Math.min(...ys), min[2]],
      max: [Math.max(...xs), Math.max(...ys), max[2]],
    };
  };
  return { carcass: reach(SLIDE_SECTION.carcass), drawer: reach(SLIDE_SECTION.drawer) };
}
