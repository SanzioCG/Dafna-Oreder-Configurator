import { OrbitControls } from '@react-three/drei';
import { Canvas, useFrame, useThree } from '@react-three/fiber';
import { useLayoutEffect, useMemo, useRef, type RefObject } from 'react';
import { PerspectiveCamera, TOUCH, Vector3 } from 'three';
import type { ViewGeometry } from '../state/useConfigurator';
import { cssToken } from '../theme/cssToken';
import { useTheme } from '../theme/ThemeProvider';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import { fitToModelPose, type FrameBox } from '../viewer/framing';
import { SoftFloorShadow } from '../viewer/SoftFloorShadow';
import { StageLights } from '../viewer/StageLights';
import { Wardrobe3D } from '../viewer/Wardrobe3D';
import { WebGLUnavailableError, webglAvailable } from '../viewer/webgl';
import { MM, compareRow } from './compareRow';

/** a long lens, nearly from the front: two products of one height look equally tall */
const FOV = 12;
const VIEW_DIR = new Vector3(0.24, 0.16, 1).normalize();
/** room for the size labels above the products, metres */
const LABEL_ROOM_M = 0.3;
const FILL = { height: 0.85, width: 0.87 };
/** turned further, the products would hide each other */
const MAX_TURN = (40 * Math.PI) / 180;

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

/** Keeps each size label above its product; runs after the controls have moved the camera. */
function TagProjector({ tops, tags }: { tops: Vector3[]; tags: RefObject<HTMLDivElement | null> }) {
  const at = useRef(new Vector3());
  useFrame(({ camera, size }) => {
    tops.forEach((top, i) => {
      const el = tags.current?.children[i] as HTMLElement | undefined;
      if (!el) return;
      at.current.copy(top).project(camera);
      const px = ((at.current.x + 1) / 2) * size.width;
      const py = ((1 - at.current.y) / 2) * size.height;
      el.style.transform = `translate(${px.toFixed(1)}px, ${py.toFixed(1)}px) translate(-50%, -100%)`;
    });
  });
  return null;
}

function Row({ items, doorsOpen }: { items: StageItem[]; doorsOpen: boolean }) {
  // no WebGL: the ErrorBoundary shows the pictures taken for the cart
  if (!webglAvailable()) throw new WebGLUnavailableError();
  const { x, box } = useMemo(() => compareRow(items.map((i) => i.view)), [items]);
  const frame = useMemo<FrameBox>(
    () => ({ min: box.min, max: [box.max[0], box.max[1] + LABEL_ROOM_M, box.max[2]] }),
    [box],
  );
  const tops = useMemo(
    () =>
      items.map(
        ({ view }, i) => new Vector3(x[i], view.heightMm * MM + 0.05, (-view.depthMm / 2) * MM),
      ),
    [items, x],
  );
  const tags = useRef<HTMLDivElement>(null);
  const shadowColor = cssToken('--stage-shadow', '#2a2928');
  const shadowOpacity = Number(cssToken('--stage-shadow-opacity', '0.8')) || 0.8;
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
        <StageLights reach={Math.max(4, box.max[0] + 1)} />
        {items.map(({ uid, view }, i) => (
          <group key={uid} position={[x[i]!, 0, (-view.depthMm / 2) * MM]}>
            <group scale={MM} position={[(-view.widthMm / 2) * MM, 0, (-view.depthMm / 2) * MM]}>
              <Wardrobe3D
                panels={view.result.panels}
                rails={view.result.rails}
                doorsOpen={doorsOpen}
              />
            </group>
            <SoftFloorShadow
              widthM={view.widthMm * MM}
              depthM={view.depthMm * MM}
              color={shadowColor}
              opacity={shadowOpacity}
            />
          </group>
        ))}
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
        <TagProjector tops={tops} tags={tags} />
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
 * products together in ONE live 3D scene, on one floor at true size, turned as one row.
 */
export function CompareStage({
  items,
  doorsOpen,
  label,
}: {
  items: StageItem[];
  doorsOpen: boolean;
  label: string;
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
        <Row key={theme} items={items} doorsOpen={doorsOpen} />
      </ErrorBoundary>
    </div>
  );
}
