import { getMaterial, contourPoints, type Panel } from '@dafna/engine';
import { RoundedBox } from '@react-three/drei';
import { useFrame } from '@react-three/fiber';
import { useEffect, useMemo, useRef } from 'react';
import {
  BufferGeometry,
  CanvasTexture,
  CatmullRomCurve3,
  Color,
  ExtrudeGeometry,
  Float32BufferAttribute,
  MeshStandardMaterial,
  SRGBColorSpace,
  Shape,
  ShapeUtils,
  TubeGeometry,
  Vector2,
  Vector3,
  type Group,
} from 'three';
import { CATALOG } from '../state/useConfigurator';
import { SHOW_SPEED_MM_S, liftStep, showStops, type LiftShow } from './liftMotion';
import { materialFor, textureSizeFor } from './materials';
import { MECH_COLOR, panelBox, type Box3mm } from './mechanisms';

/**
 * ADR-042 (founder 2026-12-23: the desk's mechanism in 3D, as detailed as possible): the electric
 * frame drawn inside the boxes the engine gives it - only the look, the engine keeps the plain
 * boxes. Standing on the floor: the feet with their levelling glides, the inner tubes and the
 * spindle nut on each. Riding with the top: the outer tubes, brackets, rails, motors, spindles,
 * control box, cables and the handset. A new height is driven to like the real desk; the spindles
 * turn with the travel. On "Mexanizmlar" the outer tubes, the inner tubes and the top turn
 * see-through and the drive is amber.
 */
const plastic = new MeshStandardMaterial({ color: '#17181a', metalness: 0, roughness: 0.65 });
const zinc = new MeshStandardMaterial({ color: '#c3c7cc', metalness: 0.75, roughness: 0.3 });
const amber = new MeshStandardMaterial({ color: MECH_COLOR, metalness: 0.15, roughness: 0.45 });
const glass = new MeshStandardMaterial({
  color: '#6d747c',
  metalness: 0.1,
  roughness: 0.4,
  transparent: true,
  opacity: 0.26,
  depthWrite: false,
});

/** the thread's pitch in the 3D (mm of travel per turn) and the spindle's radius */
const PITCH = 24;
const SPINDLE_R = 8;
/**
 * the inner tube is one fixed length: under the drive at the lowest height (70 cm), still 4 cm
 * inside the outer tube at the highest (120 cm)
 */
const INNER_TOP = 592;

/** the powder-coated steel in the frame's finish; the inner tubes a touch lighter and smoother */
const finishes = new Map<
  string,
  { steel: MeshStandardMaterial; steelInner: MeshStandardMaterial }
>();
function finishOf(id: string) {
  const hit = finishes.get(id);
  if (hit) return hit;
  const hex = getMaterial(CATALOG, id)?.colorHex ?? '#26272a';
  const made = {
    steel: new MeshStandardMaterial({ color: hex, metalness: 0.2, roughness: 0.5 }),
    steelInner: new MeshStandardMaterial({
      color: new Color(hex).lerp(new Color('#ffffff'), 0.07),
      metalness: 0.3,
      roughness: 0.38,
    }),
  };
  finishes.set(id, made);
  return made;
}

const size = (b: Box3mm): [number, number, number] => [
  b.max[0] - b.min[0],
  b.max[1] - b.min[1],
  b.max[2] - b.min[2],
];
const centre = (b: Box3mm): [number, number, number] => [
  (b.min[0] + b.max[0]) / 2,
  (b.min[1] + b.max[1]) / 2,
  (b.min[2] + b.max[2]) / 2,
];

function Rounded({
  box,
  radius,
  material,
}: {
  box: Box3mm;
  radius: number;
  material: MeshStandardMaterial;
}) {
  const solid = !material.transparent;
  return (
    <RoundedBox
      args={size(box)}
      radius={radius}
      smoothness={3}
      position={centre(box)}
      material={material}
      castShadow={solid}
      receiveShadow={solid}
    />
  );
}

/** the foot bar: a flat bar with round ends (plan view), softly bevelled */
function footGeometry([w, h, l]: [number, number, number]) {
  const bevel = 4;
  const r = w / 2 - bevel;
  const straight = l / 2 - w / 2;
  const s = new Shape();
  s.moveTo(-r, -straight);
  s.absarc(0, -straight, r, Math.PI, 2 * Math.PI, false);
  s.lineTo(r, straight);
  s.absarc(0, straight, r, 0, Math.PI, false);
  s.closePath();
  const g = new ExtrudeGeometry(s, {
    depth: h - 2 * bevel,
    bevelEnabled: true,
    bevelSize: bevel,
    bevelThickness: bevel,
    bevelSegments: 3,
    curveSegments: 18,
  });
  g.translate(0, 0, -(h - 2 * bevel) / 2);
  g.rotateX(Math.PI / 2);
  return g;
}

/** the bracket under the top: full height over the column, tapering to its ends */
function armGeometry([w, h, l]: [number, number, number]) {
  const s = new Shape();
  s.moveTo(-l / 2, h / 2);
  s.lineTo(l / 2, h / 2);
  s.lineTo(l / 2, h / 2 - 9);
  s.lineTo(60, -h / 2);
  s.lineTo(-60, -h / 2);
  s.lineTo(-l / 2, h / 2 - 9);
  s.closePath();
  const g = new ExtrudeGeometry(s, { depth: w, bevelEnabled: false });
  g.translate(0, 0, -w / 2);
  g.rotateY(-Math.PI / 2);
  return g;
}

class Helix extends CatmullRomCurve3 {
  constructor(
    private readonly r: number,
    private readonly length: number,
  ) {
    super();
  }
  override getPoint(t: number, target = new Vector3()) {
    const a = (t * this.length * 2 * Math.PI) / PITCH;
    return target.set(Math.cos(a) * this.r, (t - 0.5) * this.length, Math.sin(a) * this.r);
  }
  // evenly paced already: no arc-length table over the many turns
  override getPointAt(t: number, target?: Vector3) {
    return this.getPoint(t, target);
  }
}

/** the handset's face: S, 1-4, up and down, as on the product's photo */
function handsetFace(): CanvasTexture | null {
  const c = document.createElement('canvas');
  c.width = 768;
  c.height = 160;
  const g = c.getContext('2d');
  if (!g) return null;
  g.fillStyle = '#141517';
  g.fillRect(0, 0, c.width, c.height);
  g.lineWidth = 4;
  g.lineJoin = 'round';
  g.font = 'bold 44px sans-serif';
  g.textAlign = 'center';
  g.textBaseline = 'middle';
  ['S', '1', '2', '3', '4', 'up', 'down'].forEach((k, i) => {
    const x = 78 + i * 102;
    g.beginPath();
    g.roundRect(x - 42, 22, 84, 116, 10);
    g.fillStyle = '#24262a';
    g.strokeStyle = '#4a4e54';
    g.fill();
    g.stroke();
    g.fillStyle = '#e4e7ea';
    g.strokeStyle = '#e4e7ea';
    if (k === 'up' || k === 'down') {
      const d = k === 'up' ? -1 : 1;
      g.beginPath();
      g.moveTo(x - 18, 80 - d * 14);
      g.lineTo(x, 80 + d * 16);
      g.lineTo(x + 18, 80 - d * 14);
      g.closePath();
      g.stroke();
    } else g.fillText(k, x, 82);
  });
  const t = new CanvasTexture(c);
  t.colorSpace = SRGBColorSpace;
  t.anisotropy = 8;
  return t;
}

function Cable({ points }: { points: [number, number, number][] }) {
  const key = JSON.stringify(points);
  const geometry = useMemo(() => {
    const list = (JSON.parse(key) as [number, number, number][]).map((p) => new Vector3(...p));
    return new TubeGeometry(new CatmullRomCurve3(list, false, 'catmullrom', 0.3), 40, 3, 8);
  }, [key]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return <mesh geometry={geometry} material={plastic} castShadow />;
}

/** a panhead screw seen from below, holding a bracket to the top */
function Screw({ at }: { at: [number, number, number] }) {
  return (
    <mesh position={at} material={zinc}>
      <cylinderGeometry args={[5, 6.5, 4, 14]} />
    </mesh>
  );
}

function Glide({ box }: { box: Box3mm }) {
  const [w, h] = size(box);
  const [x, , z] = centre(box);
  return (
    <group position={[x, 0, z]}>
      <mesh position={[0, 2.5, 0]} material={plastic} castShadow>
        <cylinderGeometry args={[w / 2, w / 2, 5, 32]} />
      </mesh>
      {/* the hand wheel it is levelled with */}
      <mesh position={[0, 9, 0]} material={plastic}>
        <cylinderGeometry args={[w * 0.38, w * 0.44, 7, 12]} />
      </mesh>
      <mesh position={[0, h, 0]} material={zinc}>
        <cylinderGeometry args={[5, 5, 12, 14]} />
      </mesh>
    </group>
  );
}

/** gearbox and motor on a column's inner side, its shaft over the spindle */
function Motor({
  box,
  dir,
  xray,
  finish,
}: {
  box: Box3mm;
  dir: 1 | -1;
  xray: boolean;
  finish: string;
}) {
  const { steel, steelInner } = finishOf(finish);
  const [l, h, d] = size(box);
  const [x, y, z] = centre(box);
  const body = xray ? amber : steelInner;
  const from = x - (dir * l) / 2;
  const at = (mm: number) => from + dir * mm;
  const along: [number, number, number] = [0, 0, Math.PI / 2];
  const r = Math.min(h, d) / 2;
  return (
    <group>
      <RoundedBox
        args={[34, h, d]}
        radius={5}
        smoothness={2}
        position={[at(17), y, z]}
        material={xray ? steel : plastic}
        castShadow
      />
      <mesh position={[at(74), y, z]} rotation={along} material={body} castShadow>
        <cylinderGeometry args={[r * 0.92, r * 0.92, 80, 36]} />
      </mesh>
      {[42, 58, 74, 90, 106].map((mm) => (
        <mesh key={mm} position={[at(mm), y, z]} rotation={along} material={steel}>
          <cylinderGeometry args={[r * 0.96, r * 0.96, 3, 36]} />
        </mesh>
      ))}
      <mesh position={[at(l - 4), y, z]} rotation={along} material={plastic}>
        <cylinderGeometry args={[r * 0.8, r * 0.92, 8, 36]} />
      </mesh>
    </group>
  );
}

type V3 = [number, number, number];

/** the soft edge of the milled top: a large rounding above, a small one below (product photos) */
const SOFT = { top: 9, bottom: 4 };
/** the straight edge: only the arris is broken */
const STRAIGHT = { top: 1, bottom: 1 };
const ROUND_STEPS = 6;
const CORNER_STEPS = 12;

/** the glue line between a banded edge and the board's face, mm */
const JOINT = 0.5;
/** the top's materials: 0 the faces, 1 the edge, 2 the joint of a banded edge */
const FACE = 0;
const EDGE = 1;
const LINE = 2;

/** the thickness of the board's edge band, null when its edge is not banded (or milled) */
const bandOf = (panel: Panel): number | null =>
  panel.contour ? null : (panel.edges.front.thicknessMm ?? null);

/**
 * the top (engine contour, or the plain rectangle), centred like a box: the outline stacked in
 * rings from the bottom face to the top one, each drawn in by the edge's rounding.
 *
 * A milled edge is the board itself: the decor photo runs on over it. A banded one is its own
 * strip (founder 2026-12-23: the band's thickness is to be seen): as wide on the face as the band
 * is thick, its grain along the edge, a thin joint against the board.
 */
function topGeometry(panel: Panel) {
  const { lengthMm: L, widthMm: W, thicknessMm: T } = panel;
  // ADR-040: UVs in mm over the photo's real area (1:1), one material per decor
  const tex = textureSizeFor(panel.material);
  const band = bandOf(panel);
  const round = band !== null ? { top: band, bottom: band } : panel.contour?.soft ? SOFT : STRAIGHT;
  // height, how far in from the outline, the normal's lean upwards, the way along the surface
  const rings: { y: number; inset: number; lean: number; run: number }[] = [];
  const arc = (r: number, up: boolean) => {
    for (let i = 0; i <= ROUND_STEPS; i++) {
      const a = ((up ? i : ROUND_STEPS - i) / ROUND_STEPS) * (Math.PI / 2);
      rings.push({
        y: up ? T / 2 - r * (1 - Math.sin(a)) : -T / 2 + r * (1 - Math.sin(a)),
        inset: r * (1 - Math.cos(a)),
        lean: up ? a : -a,
        run: up ? r * (Math.PI / 2 - a) : r * (Math.PI / 2) + T - r + r * a,
      });
    }
  };
  arc(round.bottom, false);
  arc(round.top, true);
  // the first point again at the end: the band's grain runs on to the full way round
  const outline = (inset: number) => {
    const points = contourPoints(panel, inset, CORNER_STEPS);
    return [...points, points[0]!];
  };
  const n = outline(0).length;
  const along = [0];
  outline(0).forEach((p, i, all) => {
    if (i > 0) along.push(along[i - 1]! + Math.hypot(p.x - all[i - 1]!.x, p.y - all[i - 1]!.y));
  });
  const position: number[] = [];
  const normal: number[] = [];
  const uv: number[] = [];
  const index: Record<number, number[]> = { [FACE]: [], [EDGE]: [], [LINE]: [] };
  // the engine's y = 0 is the front edge, +Z in the scene. The grain runs up a decor photo and
  // along the top
  const push = (x: number, y: number, z: number, normalAt: V3, across = z, down = x) => {
    position.push(x - L / 2, y, W / 2 - z);
    normal.push(normalAt[0], normalAt[1], -normalAt[2]);
    uv.push(across / tex.widthMm, down / tex.heightMm);
  };
  const strip = (group: number, from: number, to: number) => {
    for (let i = 0; i < n - 1; i++)
      index[group]!.push(from + i, from + i + 1, to + i + 1, from + i, to + i + 1, to + i);
  };
  rings.forEach((r, k) => {
    outline(r.inset).forEach((p, i) => {
      const at: V3 = [p.nx * Math.cos(r.lean), Math.sin(r.lean), p.ny * Math.cos(r.lean)];
      if (band !== null) push(p.x, r.y, p.y, at, r.run, along[i]!);
      else push(p.x, r.y, p.y, at, p.y + p.ny * r.run, p.x + p.nx * r.run);
    });
    if (k > 0) strip(EDGE, (k - 1) * n, k * n);
  });
  for (const [ring, up] of [
    [rings[0]!, false],
    [rings.at(-1)!, true],
  ] as const) {
    const at: V3 = [0, up ? 1 : -1, 0];
    const flat = (inset: number) => {
      const first = position.length / 3;
      const points = outline(inset);
      for (const p of points) push(p.x, ring.y, p.y, at);
      return { first, points };
    };
    let face = flat(ring.inset);
    if (band !== null) {
      const inner = flat(ring.inset + JOINT);
      if (up) strip(LINE, face.first, inner.first);
      else strip(LINE, inner.first, face.first);
      face = inner;
    }
    const triangles = ShapeUtils.triangulateShape(
      face.points.slice(0, -1).map((p) => new Vector2(p.x, p.y)),
      [],
    ) as [number, number, number][];
    for (const [a, b, c] of triangles)
      index[FACE]!.push(...(up ? [a, b, c] : [a, c, b]).map((i) => face.first + i));
  }
  const g = new BufferGeometry();
  g.setAttribute('position', new Float32BufferAttribute(position, 3));
  g.setAttribute('normal', new Float32BufferAttribute(normal, 3));
  g.setAttribute('uv', new Float32BufferAttribute(uv, 2));
  const order = [FACE, EDGE, LINE];
  g.setIndex(order.flatMap((k) => index[k]!));
  let start = 0;
  for (const k of order) {
    g.addGroup(start, index[k]!.length, k);
    start += index[k]!.length;
  }
  return g;
}

function Top({ panel, xray }: { panel: Panel; xray: boolean }) {
  const solid = materialFor(panel.material);
  const banded = bandOf(panel) !== null;
  const materials = useMemo(() => {
    // the band is a PVC strip of the same decor: a touch darker and smoother than the board
    const variant = (shade: number, roughness: number) => {
      const m = solid.clone();
      m.color.multiplyScalar(shade);
      m.roughness = roughness;
      return m;
    };
    const list = [
      variant(1, solid.roughness),
      banded ? variant(0.8, 0.45) : variant(1, solid.roughness),
      variant(0.3, 1),
    ];
    if (xray)
      for (const m of list) {
        m.transparent = true;
        m.opacity = 0.3;
        m.depthWrite = false;
      }
    return list;
  }, [solid, banded, xray]);
  useEffect(() => () => materials.forEach((m) => m.dispose()), [materials]);
  const geometry = useMemo(() => topGeometry(panel), [panel]);
  useEffect(() => () => geometry.dispose(), [geometry]);
  return (
    <mesh
      position={panel.position}
      geometry={geometry}
      material={materials}
      castShadow={!xray}
      receiveShadow={!xray}
    />
  );
}

export function LiftDesk({
  panels,
  xray,
  show = null,
}: {
  panels: Panel[];
  xray: boolean;
  /** the presentation: the desk goes up and down by itself */
  show?: LiftShow | null;
}) {
  const boxes = useMemo(() => new Map(panels.map((p) => [p.id, panelBox(p)])), [panels]);
  const box = (id: string) => boxes.get(id)!;
  const finish = panels.find((p) => p.role === 'frame')!.material;
  const { steel, steelInner } = finishOf(finish);
  const tops = panels.filter((p) => p.role === 'worktop');
  // the height the parts are built for, and the height shown now
  const target = Math.max(...tops.map((p) => panelBox(p).max[1]));
  const shown = useRef(target);
  const carriage = useRef<Group>(null);
  const spindles = useRef<(Group | null)[]>([]);
  // the presentation's stops already passed
  const stop = useRef(0);
  const stops = useMemo(() => (show ? showStops(show.range, target) : []), [show, target]);
  useEffect(() => {
    if (!show) return;
    const settle = () => {
      stop.current = stops.length;
      shown.current = target;
      if (carriage.current) carriage.current.position.y = 0;
    };
    settle();
    stop.current = 0;
    show.settle.current = settle;
    return () => {
      show.settle.current = null;
      settle();
    };
  }, [show, stops, target]);
  useFrame((_, dt) => {
    while (stop.current < stops.length && shown.current === stops[stop.current] && show?.active())
      stop.current += 1;
    const to = show?.active() ? (stops[stop.current] ?? target) : target;
    shown.current = liftStep(shown.current, to, dt, show ? SHOW_SPEED_MM_S : undefined);
    if (carriage.current) carriage.current.position.y = shown.current - target;
    for (const s of spindles.current) if (s) s.rotation.y = (shown.current * 2 * Math.PI) / PITCH;
  });

  const column = box('frame-column-left');
  const spindleLength = column.max[1] - column.min[1] - 20;
  const [fw, fh, fl] = size(box('frame-foot-left'));
  const foot = useMemo(() => footGeometry([fw, fh, fl]), [fw, fh, fl]);
  const [aw, ah, al] = size(box('frame-arm-left'));
  const arm = useMemo(() => armGeometry([aw, ah, al]), [aw, ah, al]);
  const thread = useMemo(
    () => new TubeGeometry(new Helix(SPINDLE_R, spindleLength), 700, 1.7, 5),
    [spindleLength],
  );
  useEffect(() => () => foot.dispose(), [foot]);
  useEffect(() => () => arm.dispose(), [arm]);
  useEffect(() => () => thread.dispose(), [thread]);
  const face = useMemo(handsetFace, []);
  useEffect(() => () => face?.dispose(), [face]);

  const tube = xray ? glass : steel;
  const inner = xray ? glass : steelInner;
  const control = box('frame-control');
  // the handset sits under the front edge, whatever the top's width
  const front = Math.max(...tops.map((p) => panelBox(p).max[2]));
  const drawn = box('frame-handset');
  const forward = front - 6 - drawn.max[2];
  // and on a short top still beside the front opening, not under it
  const opening = tops[0]!.contour?.front?.openMm ?? 0;
  const aside = Math.max(0, tops[0]!.position[0] + opening / 2 + 20 - drawn.min[0]);
  const handset: Box3mm = {
    min: [drawn.min[0] + aside, drawn.min[1], drawn.min[2] + forward],
    max: [drawn.max[0] + aside, drawn.max[1], drawn.max[2] + forward],
  };
  const [cx, , cz] = centre(control);
  const [hx, hy, hz] = centre(handset);
  const [hw, hh, hd] = size(handset);
  const railY = box('frame-beam-back').min[1];

  return (
    <group>
      {/* ---- on the floor ---- */}
      {panels
        .filter((p) => p.id.startsWith('glide-'))
        .map((p) => (
          <Glide key={p.id} box={box(p.id)} />
        ))}
      {(['left', 'right'] as const).map((side) => {
        const f = centre(box(`frame-foot-${side}`));
        const i = box(`frame-inner-${side}`);
        const tubeBox: Box3mm = { min: i.min, max: [i.max[0], INNER_TOP, i.max[2]] };
        const [iw, , id] = size(i);
        const [x, , z] = centre(i);
        return (
          <group key={side}>
            <mesh geometry={foot} position={f} material={steel} castShadow receiveShadow />
            {/* the welded plate the inner tube stands on, its four bolts */}
            <mesh position={[x, i.min[1] + 2, z]} material={steelInner}>
              <boxGeometry args={[iw + 18, 4, id + 34]} />
            </mesh>
            {[-1, 1].flatMap((sx) =>
              [-1, 1].map((sz) => (
                <mesh
                  key={`${sx}${sz}`}
                  position={[x + sx * (iw / 2 - 6), i.min[1] + 6, z + sz * (id / 2 + 10)]}
                  material={zinc}
                >
                  <cylinderGeometry args={[4.5, 4.5, 5, 6]} />
                </mesh>
              )),
            )}
            <Rounded box={tubeBox} radius={6} material={inner} />
            {/* the spindle's nut, fixed in the top of the inner tube */}
            {xray && (
              <group position={[x, INNER_TOP - 18, z]}>
                <mesh material={amber}>
                  <cylinderGeometry args={[17, 17, 30, 6]} />
                </mesh>
                <mesh position={[0, 12, 0]} material={plastic}>
                  <boxGeometry args={[iw - 5, 6, id - 5]} />
                </mesh>
              </group>
            )}
          </group>
        );
      })}

      {/* ---- riding with the top ---- */}
      <group ref={carriage}>
        {tops.map((p) => (
          <Top key={`${p.id}:${p.lengthMm}:${p.widthMm}:${p.material}`} panel={p} xray={xray} />
        ))}
        {(['left', 'right'] as const).map((side, k) => {
          const dir = side === 'left' ? 1 : -1;
          const c = box(`frame-column-${side}`);
          const a = box(`frame-arm-${side}`);
          const m = box(`frame-motor-${side}`);
          const [x, y, z] = centre(c);
          const [cw, , cd] = size(c);
          const collar: Box3mm = {
            min: [c.min[0] - 1, c.min[1] - 3, c.min[2] - 1],
            max: [c.max[0] + 1, c.min[1] + 9, c.max[2] + 1],
          };
          const motorEnd = centre(m)[0] + dir * 58;
          const motorY = centre(m)[1];
          return (
            <group key={side}>
              <Rounded box={c} radius={7} material={tube} />
              {/* the plastic guide the inner tube slides in */}
              <Rounded box={collar} radius={5} material={plastic} />
              <mesh geometry={arm} position={centre(a)} material={steel} castShadow />
              {[-1, 1].map((s) => (
                <Screw
                  key={s}
                  at={[centre(a)[0], a.max[1] - 11, centre(a)[2] + s * (size(a)[2] / 2 - 22)]}
                />
              ))}
              <Motor box={m} dir={dir} xray={xray} finish={finish} />
              {xray && (
                <>
                  {/* bevel gear and bearing over the spindle */}
                  <mesh position={[x, motorY, z]} material={amber}>
                    <cylinderGeometry args={[cw * 0.34, cw * 0.22, 22, 24]} />
                  </mesh>
                  <mesh position={[x, c.max[1] - 54, z]} material={steelInner}>
                    <boxGeometry args={[cw - 8, 8, cd - 8]} />
                  </mesh>
                  <group
                    position={[x, y, z]}
                    ref={(g) => {
                      spindles.current[k] = g;
                    }}
                  >
                    <mesh material={zinc}>
                      <cylinderGeometry args={[SPINDLE_R - 1, SPINDLE_R - 1, spindleLength, 16]} />
                    </mesh>
                    <mesh geometry={thread} material={amber} />
                  </group>
                </>
              )}
              <Cable
                points={[
                  [motorEnd, motorY + 6, z],
                  [motorEnd + dir * 45, motorY + 26, z + 12],
                  [cx - dir * 190, railY - 6, cz + 14 * dir],
                  [cx - dir * (size(control)[0] / 2 - 2), centre(control)[1], cz + 14 * dir],
                ]}
              />
            </group>
          );
        })}
        {(['back', 'front'] as const).map((end) => {
          const b = box(`frame-beam-${end}`);
          const [l, h, d] = size(b);
          const [x, y, z] = centre(b);
          // the rail slides in its two sleeves: the frame fits tops of several widths
          return (
            <group key={end}>
              <mesh position={[x, y, z]} material={steelInner} castShadow>
                <boxGeometry args={[l - 40, h - 4, d - 4]} />
              </mesh>
              {[-1, 1].map((s) => (
                <group key={s}>
                  <mesh position={[x + s * l * 0.34, y, z]} material={steel} castShadow>
                    <boxGeometry args={[l * 0.32, h, d]} />
                  </mesh>
                  <mesh position={[x + s * l * 0.2, y - h / 2 - 1, z]} material={zinc}>
                    <cylinderGeometry args={[4.5, 4.5, 4, 6]} />
                  </mesh>
                </group>
              ))}
            </group>
          );
        })}
        {/* the control box: cooling ribs, a status lamp */}
        <Rounded box={control} radius={6} material={xray ? amber : plastic} />
        {Array.from({ length: 9 }, (_, i) => (
          <mesh key={i} position={[cx - 80 + i * 20, control.max[1] + 0.5, cz]} material={steel}>
            <boxGeometry args={[6, 3, size(control)[2] - 24]} />
          </mesh>
        ))}
        <mesh position={[cx + 100, centre(control)[1], control.max[2] + 0.5]}>
          <boxGeometry args={[8, 5, 2]} />
          <meshBasicMaterial color="#5fd38a" />
        </mesh>
        {/* the handset under the front edge, its face tilted up to the user */}
        <group position={[hx, hy, hz]}>
          <RoundedBox args={[hw, hh, hd]} radius={5} smoothness={3} material={plastic} castShadow />
          <mesh position={[0, 0, hd / 2 + 0.6]}>
            <planeGeometry args={[hw - 8, hh - 4]} />
            {face ? <meshBasicMaterial map={face} /> : <meshBasicMaterial color="#141517" />}
          </mesh>
        </group>
        <Cable
          points={[
            [hx, hy + 4, handset.min[2] + 2],
            [hx - 30, hy + 6, handset.min[2] - 70],
            [cx + 230, railY - 5, cz + 34],
            [control.max[0] - 2, centre(control)[1], cz + 34],
          ]}
        />
      </group>
    </group>
  );
}
