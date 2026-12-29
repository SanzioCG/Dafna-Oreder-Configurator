import { OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree, type ThreeEvent } from '@react-three/fiber';
import { useEffect, useLayoutEffect, useMemo, useRef, type ReactNode, type RefObject } from 'react';
import { PerspectiveCamera, Plane, Raycaster, TOUCH, Vector2, Vector3, type Group } from 'three';
import type { ViewGeometry } from '../state/useConfigurator';
import { cssToken } from '../theme/cssToken';
import { useTheme } from '../theme/ThemeProvider';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import { fitToModelPose, type FrameBox } from '../viewer/framing';
import { SoftFloorShadow } from '../viewer/SoftFloorShadow';
import { StageLights } from '../viewer/StageLights';
import { Wardrobe3D } from '../viewer/Wardrobe3D';
import { WebGLUnavailableError, webglAvailable } from '../viewer/webgl';
import { MM, compareRow, moveItem, placeInRow } from './compareRow';

/** a long lens, nearly from the front: two products of one height look equally tall */
const FOV = 12;
const VIEW_DIR = new Vector3(0.24, 0.16, 1).normalize();
/** room for the size labels above the products, metres */
const LABEL_ROOM_M = 0.3;
const FILL = { height: 0.85, width: 0.87 };
/** turned further, the products would hide each other */
const MAX_TURN = (40 * Math.PI) / 180;
/** a finger that moved less than this still only touches the product */
const DRAG_START_PX = 6;
/** a dragged product passes in front of the others, not through them */
const DRAG_AHEAD_M = 0.1;

export interface StageItem {
  uid: string;
  name: string;
  view: ViewGeometry;
  /** "80 × 40 × 183 sm" */
  size: string;
  /** shown where the browser has no 3D */
  picture?: string;
}

/** The whole row in view; again when the row or the zone changes. */
function FitRow({ box }: { box: FrameBox }) {
  const camera = useThree((s) => s.camera);
  const size = useThree((s) => s.size);
  const controls = useThree((s) => s.controls) as unknown as {
    target: Vector3;
    minDistance: number;
    maxDistance: number;
    update: () => void;
  } | null;
  useLayoutEffect(() => {
    if (!(camera instanceof PerspectiveCamera) || !size.height) return;
    const pose = fitToModelPose(box, box, camera.fov, size.width / size.height, VIEW_DIR, FILL);
    const target = new Vector3(...pose.target);
    camera.position.set(...pose.position);
    camera.lookAt(target);
    if (!controls) return;
    const distance = camera.position.distanceTo(target);
    controls.minDistance = distance * 0.4;
    controls.maxDistance = distance * 1.3;
    controls.target.copy(target);
    controls.update();
  }, [box, camera, controls, size.width, size.height]);
  return null;
}

/** The product under the finger: its centre and how far it stands ahead of the row, metres. */
interface Drag {
  uid: string;
  x: number;
  ahead: number;
}

/**
 * Drag a product along the row: its neighbours make room and the row's order changes. A drag that
 * starts beside the products turns the scene, and a second finger zooms, as before.
 */
function useRowDrag(
  items: StageItem[],
  drag: RefObject<Drag | null>,
  onMove: (from: number, to: number) => void,
) {
  const camera = useThree((s) => s.camera);
  const canvas = useThree((s) => s.gl.domElement);
  const controls = useThree((s) => s.controls) as unknown as { enabled: boolean } | null;
  const live = useRef({ items, onMove });
  live.current = { items, onMove };
  const stop = useRef<(() => void) | null>(null);
  useEffect(() => () => stop.current?.(), []);

  return (e: ThreeEvent<PointerEvent>, uid: string, centre: number) => {
    e.stopPropagation();
    const down = e.nativeEvent;
    if (down.button !== 0 || stop.current) return;
    // the upright plane through the touched point, parallel to the row
    const plane = new Plane(new Vector3(0, 0, 1), -e.point.z);
    const grab = centre - e.point.x;
    const deepest = Math.max(...live.current.items.map((i) => i.view.depthMm)) * MM;
    const ray = new Raycaster();
    const hit = new Vector3();
    const move = (ev: PointerEvent) => {
      if (ev.pointerId !== down.pointerId) return;
      if (!drag.current) {
        if (Math.hypot(ev.clientX - down.clientX, ev.clientY - down.clientY) < DRAG_START_PX)
          return;
        if (controls) controls.enabled = false;
        canvas.style.cursor = 'grabbing';
      }
      const zone = canvas.getBoundingClientRect();
      ray.setFromCamera(
        new Vector2(
          ((ev.clientX - zone.left) / zone.width) * 2 - 1,
          1 - ((ev.clientY - zone.top) / zone.height) * 2,
        ),
        camera,
      );
      if (!ray.ray.intersectPlane(plane, hit)) return;
      const { items: row, onMove: moveTo } = live.current;
      const from = row.findIndex((i) => i.uid === uid);
      if (from < 0) return end();
      const sizes = row.map((i) => i.view);
      const { box } = compareRow(sizes);
      const half = (sizes[from]!.widthMm * MM) / 2;
      const x = Math.min(box.max[0] - half, Math.max(box.min[0] + half, hit.x + grab));
      drag.current = { uid, x, ahead: deepest + DRAG_AHEAD_M };
      const to = placeInRow(sizes, from, x);
      if (to !== from) moveTo(from, to);
    };
    const up = (ev: PointerEvent) => {
      if (ev.pointerId === down.pointerId) end();
    };
    // a second finger: the two of them zoom
    const second = (ev: PointerEvent) => {
      if (ev.pointerId !== down.pointerId) end();
    };
    const end = () => {
      window.removeEventListener('pointermove', move);
      window.removeEventListener('pointerup', up);
      window.removeEventListener('pointercancel', up);
      window.removeEventListener('pointerdown', second);
      drag.current = null;
      stop.current = null;
      canvas.style.cursor = '';
      if (controls) controls.enabled = true;
    };
    stop.current = end;
    window.addEventListener('pointermove', move);
    window.addEventListener('pointerup', up);
    window.addEventListener('pointercancel', up);
    window.addEventListener('pointerdown', second);
  };
}

/** One product in the row: glides to its place, or follows the finger. */
function Place({
  item,
  x,
  drag,
  places,
  onGrab,
  children,
}: {
  item: StageItem;
  x: number;
  drag: RefObject<Drag | null>;
  /** every product's group, for the labels */
  places: RefObject<Map<string, Group>>;
  onGrab: (e: ThreeEvent<PointerEvent>, uid: string, centre: number) => void;
  children: ReactNode;
}) {
  const group = useRef<Group>(null);
  const { uid, view } = item;
  const z = (-view.depthMm / 2) * MM;
  const start = useRef(x);
  useLayoutEffect(() => {
    const g = group.current!;
    const all = places.current;
    g.position.set(start.current, 0, z);
    all.set(uid, g);
    return () => void all.delete(uid);
  }, [places, uid, z]);
  useFrame((_, dt) => {
    const g = group.current;
    if (!g) return;
    const held = drag.current?.uid === uid ? drag.current : null;
    const ease = 1 - Math.exp(-12 * Math.min(dt, 0.1));
    g.position.x = held ? held.x : g.position.x + (x - g.position.x) * ease;
    g.position.z += (z + (held?.ahead ?? 0) - g.position.z) * ease;
  });
  return (
    <group ref={group} onPointerDown={(e) => onGrab(e, uid, group.current!.position.x)}>
      {/* the whole body can be held, open compartments too; it is never drawn */}
      <mesh visible={false} position={[0, (view.heightMm * MM) / 2, 0]}>
        <boxGeometry args={[view.widthMm * MM, view.heightMm * MM, view.depthMm * MM]} />
      </mesh>
      {children}
    </group>
  );
}

/** Keeps each size label above its product; runs after the controls have moved the camera. */
function TagProjector({
  items,
  places,
  tags,
}: {
  items: StageItem[];
  places: RefObject<Map<string, Group>>;
  tags: RefObject<HTMLDivElement | null>;
}) {
  const at = useRef(new Vector3());
  useFrame(({ camera, size }) => {
    items.forEach(({ uid, view }, i) => {
      const el = tags.current?.children[i] as HTMLElement | undefined;
      const place = places.current.get(uid);
      if (!el || !place) return;
      at.current.copy(place.position).setY(view.heightMm * MM + 0.05);
      at.current.project(camera);
      const px = ((at.current.x + 1) / 2) * size.width;
      const py = ((1 - at.current.y) / 2) * size.height;
      el.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) translate(-50%, -100%)`;
    });
  });
  return null;
}

/** The products and their labels, inside the canvas. */
function Products({
  items,
  x,
  doorsOpen,
  tags,
  onMove,
}: {
  items: StageItem[];
  x: number[];
  doorsOpen: boolean;
  tags: RefObject<HTMLDivElement | null>;
  onMove: (from: number, to: number) => void;
}) {
  const drag = useRef<Drag | null>(null);
  const places = useRef(new Map<string, Group>());
  const grab = useRowDrag(items, drag, onMove);
  const shadowColor = cssToken('--stage-shadow', '#2a2928');
  const shadowOpacity = Number(cssToken('--stage-shadow-opacity', '0.8')) || 0.8;
  return (
    <>
      {items.map((item, i) => (
        <Place key={item.uid} item={item} x={x[i]!} drag={drag} places={places} onGrab={grab}>
          <group
            scale={MM}
            position={[(-item.view.widthMm / 2) * MM, 0, (-item.view.depthMm / 2) * MM]}
          >
            <Wardrobe3D
              panels={item.view.result.panels}
              rails={item.view.result.rails}
              fittings={item.view.fittings}
              doorsOpen={doorsOpen}
            />
          </group>
          <SoftFloorShadow
            widthM={item.view.widthMm * MM}
            depthM={item.view.depthMm * MM}
            color={shadowColor}
            opacity={shadowOpacity}
          />
        </Place>
      ))}
      <TagProjector items={items} places={places} tags={tags} />
    </>
  );
}

function Row({
  items,
  doorsOpen,
  onMove,
}: {
  items: StageItem[];
  doorsOpen: boolean;
  onMove: (from: number, to: number) => void;
}) {
  // no WebGL: the ErrorBoundary shows the pictures taken for the cart
  if (!webglAvailable()) throw new WebGLUnavailableError();
  const { x, box } = useMemo(() => compareRow(items.map((i) => i.view)), [items]);
  // to the millimetre: another order of the same products must not move the camera
  const [halfW, height, depth] = [box.max[0], box.max[1], -box.min[2]].map(
    (m) => Math.round(m * 1000) / 1000,
  ) as [number, number, number];
  const frame = useMemo<FrameBox>(
    () => ({ min: [-halfW, 0, -depth], max: [halfW, height + LABEL_ROOM_M, 0] }),
    [halfW, height, depth],
  );
  const tags = useRef<HTMLDivElement>(null);
  return (
    <>
      <Canvas
        dpr={[1, 2]}
        shadows="soft"
        camera={{ fov: FOV, near: 0.05, far: 200, position: [2, 1.6, 8] }}
        gl={{ antialias: true, alpha: true }}
        flat
        onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
      >
        <StageLights reach={Math.max(4, halfW + 1)} />
        <OrbitControls
          makeDefault
          enablePan={false}
          enableDamping
          dampingFactor={0.12}
          rotateSpeed={0.7}
          minAzimuthAngle={-MAX_TURN}
          maxAzimuthAngle={MAX_TURN}
          maxPolarAngle={Math.PI / 2 - 0.04}
          touches={{ ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN }}
        />
        <FitRow box={frame} />
        <Products items={items} x={x} doorsOpen={doorsOpen} tags={tags} onMove={onMove} />
      </Canvas>
      <div className="compare-tags" ref={tags}>
        {items.map(({ uid, size }, i) => (
          <span key={uid} className="compare-tag">
            <b>{i + 1}</b>
            <span>{size}</span>
          </span>
        ))}
      </div>
    </>
  );
}

/**
 * ADR-046 (founder 2026-12-24: "proporsiyalarini bir-biriga nisbatan ko'rishsa"): the compared
 * products together in ONE live 3D scene, on one floor at true size, turned as one row. Founder,
 * the same day: the customer can change their places (drag a product along the row).
 */
export function CompareStage({
  items,
  doorsOpen,
  label,
  hint,
  onReorder,
}: {
  items: StageItem[];
  doorsOpen: boolean;
  label: string;
  /** how to move a product and turn the scene */
  hint: string;
  /** the products' uids in their new order, left to right */
  onReorder: (uids: string[]) => void;
}) {
  const { theme } = useTheme();
  return (
    <div
      className="compare-stage"
      role="img"
      aria-label={label}
      data-many={items.length > 3 || undefined}
      data-testid="compare-stage"
    >
      <ErrorBoundary
        fallback={
          <div className="compare-pictures">
            {items.map((i) => i.picture && <img key={i.uid} src={i.picture} alt={i.name} />)}
          </div>
        }
      >
        {/* a new theme has other light and shadow colours */}
        <Row
          key={theme}
          items={items}
          doorsOpen={doorsOpen}
          onMove={(from, to) =>
            onReorder(
              moveItem(
                items.map((i) => i.uid),
                from,
                to,
              ),
            )
          }
        />
        <p className="compare-tip">{hint}</p>
      </ErrorBoundary>
    </div>
  );
}
