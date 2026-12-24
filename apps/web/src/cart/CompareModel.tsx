import { useEffect, useRef, useState } from 'react';
import type { ViewGeometry } from '../state/useConfigurator';
import { useTheme } from '../theme/ThemeProvider';
import { ErrorBoundary } from '../ui/ErrorBoundary';
import type { FrameBox } from '../viewer/CameraRig';
import type { DimElements } from '../viewer/DimensionOverlay';
import type { V3 } from '../viewer/dimensions';
import { MM, Scene } from '../viewer/Scene';

const same = (p: V3): V3 => p;
const NONE: never[] = [];
const noop = () => {};

/** One box (world metres) that holds every product: the cards share its scale and floor line. */
export function commonFrame(views: ViewGeometry[]): FrameBox {
  const max = (pick: (v: ViewGeometry) => number) => Math.max(1, ...views.map(pick)) * MM;
  const w = max((v) => v.widthMm);
  const h = max((v) => v.heightMm);
  const d = max((v) => v.depthMm);
  return { min: [-w / 2, 0, -d / 2], max: [w / 2, h, d / 2] };
}

/**
 * ADR-046: one compared product in live 3D (turned with a finger or the mouse). The camera frames
 * the common box, so a 120 cm cabinet looks smaller than a 183 cm one. A card scrolled out of
 * sight starts no 3D, or draws no frames.
 */
export function CompareModel({
  view,
  frame,
  doorsOpen,
  label,
  picture,
}: {
  view: ViewGeometry;
  frame: FrameBox;
  doorsOpen: boolean;
  label: string;
  /** shown where the browser has no 3D */
  picture?: string;
}) {
  const { theme } = useTheme();
  const box = useRef<HTMLDivElement>(null);
  const registry = useRef(new Map<string, DimElements>());
  const watched = typeof IntersectionObserver !== 'undefined';
  const [visible, setVisible] = useState(!watched);
  const [started, setStarted] = useState(!watched);
  useEffect(() => {
    if (!watched || !box.current) return;
    const io = new IntersectionObserver((entries) => {
      const seen = entries.at(-1)?.isIntersecting ?? false;
      setVisible(seen);
      if (seen) setStarted(true);
    });
    io.observe(box.current);
    return () => io.disconnect();
  }, [watched]);
  return (
    <div className="compare-3d" ref={box} role="img" aria-label={label}>
      {started && (
        <ErrorBoundary fallback={picture ? <img src={picture} alt="" /> : null}>
          <Scene
            view={view}
            dims={NONE}
            dimRegistry={registry}
            obstacles={NONE}
            toWorld={same}
            toProduct={same}
            // no dimension lines: the camera keeps no room for them
            remPx={0}
            lineScale={1}
            product={frame}
            extent={frame}
            resetToken={0}
            doorsOpen={doorsOpen}
            interactive={false}
            sectionBoxes={NONE}
            selectedSection={null}
            onSectionTap={noop}
            theme={theme}
            paused={!visible}
          />
        </ErrorBoundary>
      )}
    </div>
  );
}
