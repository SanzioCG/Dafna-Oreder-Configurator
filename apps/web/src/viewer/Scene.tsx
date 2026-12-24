import { OrbitControls } from '@react-three/drei';
import { Canvas, useFrame } from '@react-three/fiber';
import { TOUCH } from 'three';
import type { ViewGeometry } from '../state/useConfigurator';
import { useRef, useState, type MutableRefObject, type ReactNode } from 'react';
import type { Group } from 'three';
import type { CameraCommand } from './cameraCommands';
import { CameraRig, type CameraApi, type FrameBox } from './CameraRig';
import { DimensionProjector, type DimRegistry } from './DimensionOverlay';
import type { DimSpec, V3 } from './dimensions';
import { cssToken } from '../theme/cssToken';
import type { ConfettiHandle } from '../presentation/Confetti';
import { PresentationPlatform } from '../presentation/PresentationPlatform';
import { RevealDriver } from '../presentation/RevealDriver';
import type { RevealDirector, RevealEvent, RevealKind } from '../presentation/reveal';
import { SectionPicker, type SectionBox } from './SectionPicker';
import { RenderCapture, type CaptureFn } from './renderCapture';
import { RoomLight } from './RoomLight';
import { SoftFloorShadow } from './SoftFloorShadow';
import type { MechanismView } from './mechanisms';
import { Wardrobe3D } from './Wardrobe3D';
import { WebGLUnavailableError, webglAvailable } from './webgl';

export const MM = 0.001;

/**
 * Turntable: rotates its children (wardrobe + floor shadow) around the vertical axis through
 * the product centre by `angle.current` radians, applied in the render loop (no re-render).
 */
function Turntable({ angle, children }: { angle?: MutableRefObject<number>; children: ReactNode }) {
  const group = useRef<Group>(null);
  useFrame(() => {
    if (group.current) group.current.rotation.y = angle?.current ?? 0;
  });
  return <group ref={group}>{children}</group>;
}

export interface SceneProps {
  /** the customer turned or zoomed the model */
  onOrbit?: () => void;
  view: ViewGeometry;
  dims: DimSpec[];
  dimRegistry: DimRegistry;
  /** open doors / pulled-out drawers the dimension lines keep clear of */
  obstacles: V3[][];
  toWorld: (p: V3) => V3;
  toProduct: (p: V3) => V3;
  remPx: number;
  lineScale: number;
  product: FrameBox;
  extent: FrameBox;
  resetToken: number;
  doorsOpen: boolean;
  /** interior step: section hit volumes + selected outline */
  interactive: boolean;
  sectionBoxes: SectionBox[];
  selectedSection: number | null;
  onSectionTap: (index: number) => void;
  /** explicit camera move (smart camera) */
  cameraCommand?: CameraCommand | null;
  /** true while a pointer is down on the 3D zone (camera moves wait for release) */
  pointerDown?: MutableRefObject<boolean>;
  /** imperative camera API for scripted sequences (presentation) */
  cameraApi?: MutableRefObject<CameraApi | null>;
  /** presentation reveal: user orbit off */
  cameraLocked?: boolean;
  /** wardrobe turn angle in radians (presentation 360° turn); 0 = showcase angle */
  turn?: MutableRefObject<number>;
  /** scripted door progress (reveal), null = follow doorsOpen */
  doorOverride?: MutableRefObject<number | null>;
  /** D-10: mechanisms step (hinges / slides highlighted, closing demo) */
  mech?: MechanismView;
  /** presentation reveal driver (null outside the presentation) */
  reveal?: {
    director: RevealDirector;
    generation: number;
    kind: RevealKind;
    onEvents: (events: RevealEvent[]) => void;
    confetti: MutableRefObject<ConfettiHandle | null>;
  } | null;
  /** current UI theme: re-renders the scene so themed colours (edges, shadow) update */
  theme?: string;
  /** filled with a PNG capture of the 3D view (contact screen, D-5) */
  capture?: MutableRefObject<CaptureFn | null>;
  /** nobody sees it now (behind the comparison, scrolled away): no frames are drawn */
  paused?: boolean;
}

/**
 * Everything that needs WebGL. Kept separate from <Viewer> (overlays, buttons, labels) so the
 * viewer shell can be tested in jsdom with this module mocked.
 */
export function Scene({
  onOrbit,
  view,
  dims,
  dimRegistry,
  obstacles,
  toWorld,
  toProduct,
  remPx,
  lineScale,
  product,
  extent,
  resetToken,
  doorsOpen,
  interactive,
  sectionBoxes,
  selectedSection,
  onSectionTap,
  cameraCommand = null,
  pointerDown,
  cameraApi,
  cameraLocked = false,
  doorOverride,
  mech,
  turn,
  reveal = null,
  capture,
  paused = false,
}: SceneProps) {
  // no WebGL (hardware acceleration off, sandboxed browser): the surrounding ErrorBoundary
  // shows the "enable graphics acceleration" note instead of letting three.js throw
  if (!webglAvailable()) throw new WebGLUnavailableError();
  const { widthMm: W, depthMm: D } = view;
  // Single-layer layout: the canvas is transparent and sits on the page background
  // (tokens.css --bg); there is no floor plane, so no visible floor edge.
  // highlightSelection(id) from the camera controller: "section-1" / "door-1" -> section 1
  const [highlight, setHighlight] = useState<string | null>(null);
  const highlightIndex = highlight ? Number(highlight.split('-')[1]) : null;
  const shadowColor = cssToken('--stage-shadow', '#2a2928');
  const shadowOpacity = Number(cssToken('--stage-shadow-opacity', '0.8')) || 0.8;
  const rimLight = Number(cssToken('--rim-light', '0')) || 0;
  return (
    <Canvas
      frameloop={paused ? 'never' : 'always'}
      dpr={[1, 2]}
      shadows="soft"
      camera={{ fov: 32, near: 0.05, far: 200, position: [2, 1.6, 5] }}
      gl={{ antialias: true, alpha: true, preserveDrawingBuffer: false }}
      // ADR-039: no filmic tone mapping. R3F's default (ACES) darkened dark decors by 20-25 %
      // (Antratsit #3b3c3e read as #2d2e30): the lit front face now shows the catalogue colour.
      flat
      onCreated={({ gl }) => gl.setClearColor(0x000000, 0)}
    >
      {/*
        Lighting for legibility on a light background: ONE directional key light (front-left,
        above) casting shadows into the carcass and door gaps, plus a soft hemisphere ambient
        (sky slightly brighter than ground) so faces facing away stay readable but darker.
        Founder 2026-12-05 ("soyalar juda qattiq"): soft-edged shadows (PCF soft) at half strength -
        the shelves' shadows inside the carcass read as shade, not black bands; the lit faces (and
        so the decor colours) are unchanged.
      */}
      {/*
        ADR-039 (founder 2026-12-17, "ba'zi materiallar juda qora"): no tone mapping, a soft room
        environment, and the hemisphere / key light lowered to match. Measured on a flat board
        (front face): white #f4f4f1 -> #efefed, oak #c69661 -> #c39666, Antratsit #3b3c3e ->
        #464748; the side away from the key light went from #1c1d1e to #29292b on Antratsit.
      */}
      <RoomLight intensity={0.25} />
      <hemisphereLight args={['#ffffff', '#b9bcc2', 0.7]} />
      <directionalLight
        position={[-2.2, 4.5, 4]}
        intensity={1.9}
        castShadow
        shadow-mapSize={[2048, 2048]}
        shadow-camera-left={-4}
        shadow-camera-right={4}
        shadow-camera-top={4}
        shadow-camera-bottom={-4}
        shadow-bias={-0.0004}
        shadow-normalBias={0.02}
        shadow-intensity={0.5}
      />
      {/*
        Rim / back light (Dark theme only, --rim-light): from behind and above, no shadows. It
        lights top faces and the silhouette from behind, never the front faces the customer
        judges the decor on, so decor colours do not shift; it separates dark decors
        (Antratsit) from the graphite background.
      */}
      {rimLight > 0 && <directionalLight position={[1.8, 3.2, -4.5]} intensity={rimLight} />}

      <Turntable angle={turn}>
        <group scale={MM} position={[(-W / 2) * MM, 0, (-D / 2) * MM]}>
          <Wardrobe3D
            panels={view.result.panels}
            rails={view.result.rails}
            doorsOpen={doorsOpen}
            doorOverride={doorOverride}
            mech={mech}
          />
          {interactive && (
            <SectionPicker
              boxes={sectionBoxes}
              selected={highlightIndex ?? selectedSection}
              onTap={onSectionTap}
              lineScale={lineScale}
            />
          )}
        </group>

        {/*
        Floor = soft contact shadow only (no floor plane, no edge). The key light's own floor
        shadow is not used: on a transparent canvas it read as a hard grey slab. The key light
        still shadows the carcass interior and door gaps.
      */}
        <SoftFloorShadow
          widthM={W * MM}
          depthM={D * MM}
          color={shadowColor}
          opacity={shadowOpacity}
        />
      </Turntable>

      <OrbitControls
        makeDefault
        onStart={onOrbit}
        enablePan={false}
        enableDamping
        dampingFactor={0.12}
        rotateSpeed={0.7}
        maxPolarAngle={Math.PI / 2 - 0.04}
        touches={{ ONE: TOUCH.ROTATE, TWO: TOUCH.DOLLY_PAN }}
      />
      {reveal && cameraApi && doorOverride && turn && (
        <RevealDriver
          director={reveal.director}
          generation={reveal.generation}
          cameraApi={cameraApi}
          doorOverride={doorOverride}
          turn={turn}
          productHeightM={view.heightMm * MM}
          confetti={reveal.confetti}
          onEvents={reveal.onEvents}
        />
      )}
      {/* presentation: static platform (outside the turntable, never slides during the turn) */}
      {reveal && <PresentationPlatform widthM={W * MM} depthM={D * MM} />}
      <CameraRig
        product={product}
        extent={extent}
        remPx={remPx}
        resetToken={resetToken}
        command={cameraCommand}
        pointerDown={pointerDown}
        apiRef={cameraApi}
        locked={cameraLocked}
        presenting={reveal !== null}
        onHighlight={setHighlight}
      />
      {/* last: after the controls and the camera rig have moved the camera in this frame */}
      <DimensionProjector
        dims={dims}
        size={view}
        obstacles={obstacles}
        registry={dimRegistry}
        toWorld={toWorld}
        toProduct={toProduct}
        remPx={remPx}
      />
      <RenderCapture target={capture} before={mech?.liftShow?.settle} />
    </Canvas>
  );
}
