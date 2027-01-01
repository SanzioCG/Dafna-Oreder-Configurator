import { PerspectiveCamera, Vector2, Vector3 } from 'three';
import type { BufferGeometry, Material, Mesh, Object3D, Scene, WebGLRenderer } from 'three';

/**
 * The picture of an ordered product for the office's Telegram channel: always the same angle and
 * the same 4:3 frame, closed and open next to each other, the overall sizes written on it. It does
 * not depend on how the customer turned the model or on the size of their screen.
 */
export const ORDER_PICTURE = { width: 1280, height: 960 };
const BACKGROUND = { top: '#e4e1db', bottom: '#d3cfc7' };
const INK = '#2b2a28';
const DIR = new Vector3(0.5, 0.3, 1).normalize();
/** open doors: nearly from the front, so that no leaf hides the shelves */
const OPEN_DIR = new Vector3(0.14, 0.2, 1).normalize();
/** the floor shadow is made for a light page; here it would be a dark stain */
const SHADOW = 0.5;
const FOV = 24;
/** room round the product: sizes at the left and below, the number in an order on top */
const PAD = { left: 130, right: 56, top: 96, bottom: 112 };
const GAP = 64;
const DIM_OFFSET_PX = 34;
/** drawn larger than needed, then scaled down: clean edges (more would strain a phone) */
const SHARP = 1.5;

/** what a part does in the picture, in `userData.picture` of its object */
export type PicturePart =
  | { kind: 'door'; openRad: number }
  | { kind: 'drawer'; pullMm: number }
  /** the shade round a closed leaf */
  | { kind: 'closedOnly' }
  /** belongs to the screen, not to the product (platform, section outline) */
  | { kind: 'screenOnly' }
  /** lighter than on the screen */
  | { kind: 'shadow' }
  /** turned by the presentation: back to the front */
  | { kind: 'turntable' };

export interface PictureSize {
  widthMm: number;
  depthMm: number;
  /** null: no height of its own (an electric desk) */
  heightMm: number | null;
}

const partsOf = (scene: Scene) => {
  const out: { object: Object3D; part: PicturePart }[] = [];
  scene.traverse((object) => {
    const part = object.userData.picture as PicturePart | undefined;
    if (part) out.push({ object, part });
  });
  return out;
};

/** puts the product in the closed or open pose; returns what it opened */
function pose(parts: ReturnType<typeof partsOf>, open: boolean): boolean {
  const hasDoors = parts.some((p) => p.part.kind === 'door');
  let moves = false;
  let drawer = 0;
  for (const { object, part } of parts) {
    if (part.kind === 'door') {
      object.rotation.y = open ? part.openRad : 0;
      moves = true;
    } else if (part.kind === 'drawer') {
      // behind doors the drawers stay in: the shelves and their fronts are what is looked at
      object.position.z = open && !hasDoors ? part.pullMm * Math.max(0.35, 1 - 0.3 * drawer) : 0;
      drawer += 1;
      moves = true;
    } else if (part.kind === 'closedOnly') object.visible = !open;
    else if (part.kind === 'screenOnly') object.visible = false;
    else if (part.kind === 'turntable') object.rotation.y = 0;
  }
  return moves;
}

interface Bounds {
  x0: number;
  x1: number;
  y0: number;
  y1: number;
}

/** the product's outline in the camera's -1..1 plane (y up); the floor shadow does not count */
function outline(scene: Scene, camera: PerspectiveCamera): Bounds {
  const b: Bounds = { x0: Infinity, x1: -Infinity, y0: Infinity, y1: -Infinity };
  const v = new Vector3();
  scene.updateMatrixWorld(true);
  scene.traverseVisible((o) => {
    const geometry = (o as Mesh).isMesh ? ((o as Mesh).geometry as BufferGeometry) : null;
    if (!geometry || o.renderOrder < 0) return;
    if (!geometry.boundingBox) geometry.computeBoundingBox();
    const { min, max } = geometry.boundingBox!;
    for (const x of [min.x, max.x])
      for (const y of [min.y, max.y])
        for (const z of [min.z, max.z]) {
          v.set(x, y, z).applyMatrix4(o.matrixWorld).project(camera);
          b.x0 = Math.min(b.x0, v.x);
          b.x1 = Math.max(b.x1, v.x);
          b.y0 = Math.min(b.y0, v.y);
          b.y1 = Math.max(b.y1, v.y);
        }
  });
  return b;
}

const sm = (mm: number) => `${String(Math.round(mm) / 10).replace('.', ',')} sm`;

/** JPEG data URL of the order picture, or null when nothing can be drawn */
export function orderPicture(gl: WebGLRenderer, scene: Scene, size: PictureSize): string | null {
  const { width: W, height: H } = ORDER_PICTURE;
  const out = document.createElement('canvas');
  out.width = W;
  out.height = H;
  const ctx = out.getContext('2d');
  if (!ctx) return null;
  const fill = ctx.createLinearGradient(0, 0, 0, H);
  fill.addColorStop(0, BACKGROUND.top);
  fill.addColorStop(1, BACKGROUND.bottom);
  ctx.fillStyle = fill;
  ctx.fillRect(0, 0, W, H);

  const w = size.widthMm / 1000;
  const d = size.depthMm / 1000;
  const parts = partsOf(scene);
  const before = parts.map(({ object, part }) => ({
    object,
    turn: object.rotation.y,
    z: object.position.z,
    visible: object.visible,
    opacity: part.kind === 'shadow' ? ((object as Mesh).material as Material).opacity : null,
  }));
  const screen = gl.getSize(new Vector2());
  const ratio = gl.getPixelRatio();
  try {
    const moves = pose(parts, false);
    // the same perspective for every product: the distance follows its size
    const h = (size.heightMm ?? 750) / 1000;
    const centre = new Vector3(0, h / 2, 0);
    const hasDoors = parts.some((p) => p.part.kind === 'door');
    const poses = (moves ? [false, true] : [false]).map((open) => {
      const camera = new PerspectiveCamera(FOV, 1, 0.05, 200);
      camera.position
        .copy(centre)
        .addScaledVector(open && hasDoors ? OPEN_DIR : DIR, Math.hypot(w, h, d) * 3.2);
      camera.lookAt(centre);
      camera.updateMatrixWorld();
      pose(parts, open);
      return { open, camera, box: outline(scene, camera) };
    });
    for (const { object, part } of parts)
      if (part.kind === 'shadow') ((object as Mesh).material as Material).opacity *= SHADOW;
    const wide = poses.map((p) => p.box.x1 - p.box.x0);
    const roomW = W - PAD.left - PAD.right;
    const roomH = H - PAD.top - PAD.bottom;
    const sum = (list: number[]) => list.reduce((a, b) => a + b, 0);
    const gaps = GAP * (poses.length - 1);
    // next to each other on one floor line; a wide, low product: one above the other
    const top = Math.max(...poses.map((p) => p.box.y1));
    const floor = Math.min(...poses.map((p) => p.box.y0));
    const rowScale = Math.min((roomW - gaps) / sum(wide), roomH / (top - floor));
    const tall = poses.map((p) => p.box.y1 - p.box.y0);
    const columnGap = gaps && GAP + PAD.bottom / 2;
    const columnScale = Math.min(roomW / Math.max(...wide), (roomH - columnGap) / sum(tall));
    const row = rowScale * 1.15 >= columnScale;
    /** pixels for one unit of the camera's plane */
    const scale = row ? rowScale : columnScale;

    let at = row
      ? PAD.left + (roomW - gaps - sum(wide) * scale) / 2
      : PAD.top + (roomH - columnGap - sum(tall) * scale) / 2;
    gl.setPixelRatio(SHARP);
    gl.setSize(W, H, false);
    poses.forEach(({ open, camera, box }, i) => {
      // where the camera's axis falls on the picture
      const cx = row ? at - box.x0 * scale : PAD.left + roomW / 2 - ((box.x0 + box.x1) / 2) * scale;
      const cy = row ? PAD.top + roomH / 2 + ((top + floor) / 2) * scale : at + box.y1 * scale;
      at += row ? wide[i]! * scale + GAP : tall[i]! * scale + columnGap;
      pose(parts, open);
      camera.setViewOffset(2 * scale, 2 * scale, scale - cx, scale - cy, W, H);
      gl.render(scene, camera);
      ctx.drawImage(gl.domElement, 0, 0, W, H);
      if (open) return;
      camera.clearViewOffset();
      const to = (x: number, y: number, z: number) => {
        const v = new Vector3(x, y, z).project(camera);
        return [cx + v.x * scale, cy - v.y * scale] as const;
      };
      // a length of about DIM_OFFSET_PX on the floor
      const [ax] = to(-w / 2, 0, d / 2);
      const [bx] = to(w / 2, 0, d / 2);
      const off = (DIM_OFFSET_PX * w) / Math.max(1, bx - ax);
      dimension(
        ctx,
        to(-w / 2, 0, d / 2 + off * 2),
        to(w / 2, 0, d / 2 + off * 2),
        sm(size.widthMm),
      );
      dimension(ctx, to(w / 2 + off, 0, d / 2), to(w / 2 + off, 0, -d / 2), sm(size.depthMm));
      if (size.heightMm !== null)
        dimension(
          ctx,
          to(-w / 2 - off, 0, d / 2),
          to(-w / 2 - off, size.heightMm / 1000, d / 2),
          sm(size.heightMm),
        );
    });
  } finally {
    for (const { object, turn, z, visible, opacity } of before) {
      object.rotation.y = turn;
      object.position.z = z;
      object.visible = visible;
      if (opacity !== null) ((object as Mesh).material as Material).opacity = opacity;
    }
    gl.setPixelRatio(ratio);
    gl.setSize(screen.x, screen.y, false);
  }
  return out.toDataURL('image/jpeg', 0.9);
}

type Point = readonly [number, number];

/** a thin line with end ticks, its length on a label in the middle */
function dimension(ctx: CanvasRenderingContext2D, a: Point, b: Point, text: string) {
  const length = Math.hypot(b[0] - a[0], b[1] - a[1]) || 1;
  const nx = (-(b[1] - a[1]) / length) * 9;
  const ny = ((b[0] - a[0]) / length) * 9;
  ctx.strokeStyle = INK;
  ctx.lineWidth = 2;
  ctx.beginPath();
  ctx.moveTo(...a);
  ctx.lineTo(...b);
  for (const p of [a, b]) {
    ctx.moveTo(p[0] - nx, p[1] - ny);
    ctx.lineTo(p[0] + nx, p[1] + ny);
  }
  ctx.stroke();
  ctx.font = '600 32px Inter, system-ui, sans-serif';
  const w = ctx.measureText(text).width + 24;
  const x = (a[0] + b[0]) / 2;
  const y = (a[1] + b[1]) / 2;
  ctx.fillStyle = '#ffffff';
  ctx.beginPath();
  ctx.roundRect(x - w / 2, y - 23, w, 46, 10);
  ctx.fill();
  ctx.fillStyle = INK;
  ctx.textAlign = 'center';
  ctx.textBaseline = 'middle';
  ctx.fillText(text, x, y + 2);
}
