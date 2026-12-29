import { FITTING_SHAPES, SLIDE_SECTION, type Fitting } from '@dafna/engine';
import {
  BufferGeometry,
  ExtrudeGeometry,
  Float32BufferAttribute,
  MeshStandardMaterial,
  Shape,
  type Material,
} from 'three';
import { toCreasedNormals } from 'three/addons/utils/BufferGeometryUtils.js';
import { MECH_COLOR } from './mechanisms';

/**
 * ADR-049: the handles, slides and feet with their own shape from Dafna's Bazis files
 * (`modelFittings` says where they are). Shapes are built once and shared by every product.
 */

const DEG = Math.PI / 180;

const blackPlastic = new MeshStandardMaterial({ color: '#1d1f22', roughness: 0.55 });
const whitePlastic = new MeshStandardMaterial({ color: '#eceeef', roughness: 0.5 });
const blackSteel = new MeshStandardMaterial({ color: '#18191b', metalness: 0.35, roughness: 0.45 });
const chrome = new MeshStandardMaterial({ color: '#c3c7cc', metalness: 0.8, roughness: 0.3 });
/** the slides on "Mexanizmlar": the same metal, lit in the colour of the legend's dot */
const chromeLit = new MeshStandardMaterial({
  color: '#d8c49a',
  emissive: MECH_COLOR,
  emissiveIntensity: 0.35,
  metalness: 0.6,
  roughness: 0.35,
});

/** the material's Bazis name -> how it looks */
function materialOf(name: string): Material {
  if (/хром/i.test(name)) return chrome;
  if (/бел/i.test(name)) return whitePlastic;
  return /сталь/i.test(name) ? blackSteel : blackPlastic;
}

interface Piece {
  geometry: BufferGeometry;
  material: Material;
}
const pieces = new Map<string, Piece[]>();

/** a shape's meshes; round parts read round, sharp edges stay sharp */
export function shapePieces(shape: string): Piece[] {
  let list = pieces.get(shape);
  if (!list) {
    list = (FITTING_SHAPES[shape] ?? []).map((m) => {
      const flat = new BufferGeometry();
      flat.setAttribute('position', new Float32BufferAttribute(m.vertices, 3));
      flat.setIndex(m.triangles);
      return { geometry: toCreasedNormals(flat, 35 * DEG), material: materialOf(m.material) };
    });
    pieces.set(shape, list);
  }
  return list;
}

/** A handle or a foot; `origin` = the parent group's place in product mm (a door's pivot). */
export function FittingMesh({
  fitting: f,
  origin = [0, 0, 0],
}: {
  fitting: Fitting;
  origin?: [number, number, number];
}) {
  const [x, y, z] = f.position;
  const [rx, ry, rz] = f.rotation;
  return (
    <group
      position={[x - origin[0], y - origin[1], z - origin[2]]}
      rotation={[rx * DEG, ry * DEG, rz * DEG]}
    >
      {shapePieces(f.shape).map((p, i) => (
        <mesh key={i} geometry={p.geometry} material={p.material} castShadow receiveShadow />
      ))}
    </group>
  );
}

const rails = new Map<string, BufferGeometry>();

/** a rail of the slide, its front end at z = 0, running back (`outward` = the carcass's side) */
function railGeometry(part: 'carcass' | 'drawer', lengthMm: number, outward: 1 | -1) {
  const key = `${part}:${lengthMm}:${outward}`;
  let g = rails.get(key);
  if (!g) {
    const shape = new Shape();
    SLIDE_SECTION[part].forEach(([x, y], i) =>
      i ? shape.lineTo(outward * x, y) : shape.moveTo(outward * x, y),
    );
    shape.closePath();
    g = new ExtrudeGeometry(shape, { depth: lengthMm, bevelEnabled: false });
    g.translate(0, 0, -lengthMm);
    rails.set(key, g);
  }
  return g;
}

/** One rail of a drawer slide: the drawer's moves with it, the carcass's stays. */
export function SlideRail({
  fitting: f,
  part,
  lit,
}: {
  fitting: Fitting;
  part: 'carcass' | 'drawer';
  lit: boolean;
}) {
  return (
    <mesh
      position={f.position}
      geometry={railGeometry(part, f.lengthMm ?? 0, f.outward ?? 1)}
      material={lit ? chromeLit : chrome}
      castShadow
    />
  );
}
