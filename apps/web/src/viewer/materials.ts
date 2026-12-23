import { getMaterial, textureFor } from '@dafna/engine';
import {
  Color,
  MeshStandardMaterial,
  RepeatWrapping,
  SRGBColorSpace,
  TextureLoader,
  type Texture,
} from 'three';
import { CATALOG } from '../state/useConfigurator';
import { cssToken } from '../theme/cssToken';

/**
 * Catalog material id -> Three.js material. Plain decors share one material per id (colour).
 * D-21: a decor with a photo (uploaded on the manager page) gets the photo on every board,
 * tiled at true scale: the photo shows widthMm × heightMm of board. ADR-040: the true size and
 * the grain direction are in each board's UVs (boardUv.ts), so one material per decor.
 */
const cache = new Map<string, MeshStandardMaterial>();
const loader = new TextureLoader();

interface Photo {
  base: Texture;
  loaded: boolean;
  /** every texture made from this photo: refreshed when the image arrives */
  users: Texture[];
}
const photos = new Map<string, Photo>();

function photo(url: string): Photo {
  const hit = photos.get(url);
  if (hit) return hit;
  const entry: Photo = { base: undefined as unknown as Texture, loaded: false, users: [] };
  entry.base = loader.load(url, () => {
    entry.loaded = true;
    for (const t of entry.users) t.needsUpdate = true;
  });
  photos.set(url, entry);
  return entry;
}

/** ADR-040: sharp photo at a glancing angle (doors seen from the side, shelves from above) */
export const TEXTURE_ANISOTROPY = 8;

/** the real area a decor's photo shows (mm); plain decors: 1000 × 1000 (UVs unused) */
export function textureSizeFor(id: string): { widthMm: number; heightMm: number } {
  const tex = textureFor(id);
  return tex ? { widthMm: tex.widthMm, heightMm: tex.heightMm } : { widthMm: 1000, heightMm: 1000 };
}

export function materialFor(id: string): MeshStandardMaterial {
  const tex = textureFor(id);
  const key = tex ? `${id}|${tex.url}` : id;
  const hit = cache.get(key);
  if (hit) return hit;
  const m = getMaterial(CATALOG, id);
  const mat = new MeshStandardMaterial({
    color: new Color(tex ? '#ffffff' : (m?.colorHex ?? '#ffffff')),
    roughness: 0.8,
    metalness: 0,
  });
  if (tex) {
    const src = photo(tex.url);
    const map = src.base.clone();
    map.colorSpace = SRGBColorSpace;
    map.wrapS = RepeatWrapping;
    map.wrapT = RepeatWrapping;
    map.anisotropy = TEXTURE_ANISOTROPY;
    if (src.loaded) map.needsUpdate = true;
    src.users.push(map);
    mat.map = map;
  } else if (m?.textureUrl) {
    loader.load(m.textureUrl, (t) => {
      for (const v of variantsOf(key)) {
        v.map = t;
        v.color.copy(new Color('#ffffff').multiplyScalar(v.userData.shade as number));
        v.needsUpdate = true;
      }
      t.colorSpace = SRGBColorSpace;
      t.wrapS = RepeatWrapping;
      t.wrapT = RepeatWrapping;
      t.anisotropy = TEXTURE_ANISOTROPY;
      mat.map = t;
      mat.color.set('#ffffff');
      mat.needsUpdate = true;
    });
  }
  cache.set(key, mat);
  return mat;
}

/**
 * ADR-043: a board's six faces (BoxGeometry order +X, -X, +Y, -Y, +Z, -Z = right, left, face,
 * face, front, back). A banded edge is the PVC/ABS band of the same decor: a touch darker and
 * smoother (it catches the light), as on the TINARIO top (ADR-042). An edge without a band is
 * the raw chipboard: darker and fully matt. The faces keep the decor material.
 */
export const BAND = { shade: 0.8, roughness: 0.45 } as const;
/** ADR-043 update: the glue line where a band meets the face (the TINARIO top's) */
export const JOINT = { shade: 0.3, roughness: 1 } as const;
export const RAW_EDGE = { shade: 0.72, roughness: 0.95 } as const;
/** ADR-043: the dark edge outline (D-14) kept only as a faint line (founder: "qo'pol") */
export const OUTLINE_OPACITY = 0.22;

const variants = new Map<string, MeshStandardMaterial[]>();
const variantCache = new Map<string, MeshStandardMaterial>();
function variantsOf(key: string): MeshStandardMaterial[] {
  return variants.get(key) ?? [];
}

function variant(id: string, kind: 'band' | 'raw' | 'joint'): MeshStandardMaterial {
  const base = materialFor(id);
  const tex = textureFor(id);
  const baseKey = tex ? `${id}|${tex.url}` : id;
  const key = `${baseKey}|${kind}`;
  const hit = variantCache.get(key);
  if (hit) return hit;
  const look = kind === 'band' ? BAND : kind === 'joint' ? JOINT : RAW_EDGE;
  const v = base.clone();
  v.color.multiplyScalar(look.shade);
  v.roughness = look.roughness;
  v.userData.shade = look.shade;
  variantCache.set(key, v);
  variants.set(baseKey, [...variantsOf(baseKey), v]);
  return v;
}

/** is this edge banded (a band id or a thickness) */
export const banded = (e: { bandId: string | null; thicknessMm: number | null } | undefined) =>
  !!e && (e.bandId !== null || (e.thicknessMm ?? 0) > 0);

/** the dark of a joint or a gap beside a board of this decor */
export const jointMaterial = (id: string): MeshStandardMaterial => variant(id, 'joint');

export function boardMaterials(
  id: string,
  edges: Partial<
    Record<
      'front' | 'back' | 'left' | 'right',
      { bandId: string | null; thicknessMm: number | null }
    >
  >,
): MeshStandardMaterial[] {
  const face = materialFor(id);
  const edge = (e: keyof typeof edges) => variant(id, banded(edges[e]) ? 'band' : 'raw');
  // group 6: the joints of a banded board (bandedBoardGeometry), unused on a plain box
  return [
    edge('right'),
    edge('left'),
    face,
    face,
    edge('front'),
    edge('back'),
    variant(id, 'joint'),
  ];
}

/**
 * Edge outline colour: always dark (founder's call, D-14): black on light decors (white, grey,
 * beige, oak), near-black on dark decors (a line darker than the board itself), in both
 * themes. Theme tokens --edge-on-light-decor / --edge-on-dark-decor.
 * Read at render time, so a theme switch re-colours them on the next render.
 */
export function edgeColorFor(id: string): string {
  const hex = getMaterial(CATALOG, id)?.colorHex ?? '#ffffff';
  const c = new Color(hex);
  const luminance = 0.2126 * c.r + 0.7152 * c.g + 0.0722 * c.b;
  return luminance < 0.35
    ? cssToken('--edge-on-dark-decor', '#16181c')
    : cssToken('--edge-on-light-decor', '#000000');
}
