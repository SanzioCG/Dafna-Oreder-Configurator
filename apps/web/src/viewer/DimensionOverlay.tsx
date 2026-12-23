import { useFrame, useThree } from '@react-three/fiber';
import { useRef, type MutableRefObject } from 'react';
import { Vector3 } from 'three';
import { layoutDimensions, type Segment } from './dimensionLayout';
import type { DimAxis, DimSpec, V3 } from './dimensions';

/** SVG elements of one dimension, collected once at mount (no DOM queries per frame). */
export interface DimElements {
  /** line halves (2), ticks (2), extension lines (2) */
  lines: SVGLineElement[];
  label: SVGTextElement;
  group: SVGGElement;
}

export type DimRegistry = MutableRefObject<Map<string, DimElements>>;

/** Label font size in rem (primary / secondary); the overlay converts with the root font size. */
export const LABEL_REM = { primary: 0.95, secondary: 0.8 };

/** the 3D view's own buttons along its bottom edge */
const BUTTONS_REM = 3.25;
/** a dimension that moves to another edge of the product fades in there */
const FADE_S = 0.25;

/**
 * One SVG overlay for all dimension annotations (ADR-044: hairlines in a quiet grey with the
 * number in a gap of the line, no pill, always beside the product). React renders the structure
 * once per spec change; <DimensionProjector> (inside the canvas render loop) writes the projected
 * coordinates straight into the elements via refs - no React state during camera motion.
 */
export function DimensionSvg({
  dims,
  registry,
  remPx,
}: {
  dims: DimSpec[];
  registry: DimRegistry;
  remPx: number;
}) {
  return (
    <svg className="dim-overlay" aria-hidden="true" data-testid="dim-overlay">
      {dims.map((d) => (
        <g
          key={d.key}
          data-dim={d.key}
          className={`dim dim-${d.kind}`}
          visibility="hidden"
          ref={(g) => {
            if (!g) {
              registry.current.delete(d.key);
              return;
            }
            const label = g.querySelector('text');
            if (label)
              registry.current.set(d.key, {
                group: g,
                lines: Array.from(g.querySelectorAll('line')),
                label,
              });
          }}
        >
          <line className="dim-line" />
          <line className="dim-line" />
          <line className="dim-line" />
          <line className="dim-line" />
          <line className="dim-ext" />
          <line className="dim-ext" />
          <text
            className="dim-label"
            data-dim-label={d.key}
            dominantBaseline="central"
            textAnchor="middle"
            style={{ fontSize: LABEL_REM[d.kind] * remPx }}
          >
            {d.label}
          </text>
        </g>
      ))}
    </svg>
  );
}

function setLine(el: SVGLineElement | undefined, s: Segment | null) {
  if (!el) return;
  el.setAttribute('visibility', s ? 'inherit' : 'hidden');
  if (!s) return;
  el.setAttribute('x1', s[0].x.toFixed(1));
  el.setAttribute('y1', s[0].y.toFixed(1));
  el.setAttribute('x2', s[1].x.toFixed(1));
  el.setAttribute('y2', s[1].y.toFixed(1));
}

/**
 * Inside the <Canvas>: projects the product each frame, lets dimensionLayout.ts place the
 * dimensions around its outline and moves the SVG elements. `toWorld` maps product mm to world
 * metres, `toProduct` back (same transform as the product group).
 */
export function DimensionProjector({
  dims,
  size,
  obstacles,
  registry,
  toWorld,
  toProduct,
  remPx,
}: {
  dims: DimSpec[];
  size: { widthMm: number; heightMm: number; depthMm: number };
  /** open doors / pulled-out drawers, polygons in product mm */
  obstacles: V3[][];
  registry: DimRegistry;
  toWorld: (p: V3) => V3;
  toProduct: (p: V3) => V3;
  remPx: number;
}) {
  const camera = useThree((s) => s.camera);
  const viewport = useThree((s) => s.size);
  const v = useRef(new Vector3());
  const edges = useRef(new Map<DimAxis, string>());
  const alpha = useRef(new Map<DimAxis, number>());

  useFrame((_, dt) => {
    if (dims.length === 0) return;
    // the camera has moved in this frame but is rendered later: project with where it is now
    camera.updateMatrixWorld();
    const project = (p: V3) => {
      v.current.set(...toWorld(p)).project(camera);
      return {
        x: ((v.current.x + 1) / 2) * viewport.width,
        y: ((1 - v.current.y) / 2) * viewport.height,
        front: v.current.z < 1,
      };
    };
    const layout = layoutDimensions({
      size,
      dims,
      project,
      camera: toProduct([camera.position.x, camera.position.y, camera.position.z]),
      obstacles,
      viewport,
      bottomInset: BUTTONS_REM * remPx,
      fontPx: { primary: LABEL_REM.primary * remPx, secondary: LABEL_REM.secondary * remPx },
      previous: edges.current,
    });
    for (const axis of ['x', 'y', 'z'] as const) {
      const moved = layout.edges.get(axis) !== edges.current.get(axis);
      const now = moved ? 0 : (alpha.current.get(axis) ?? 0);
      alpha.current.set(axis, Math.min(1, now + dt / FADE_S));
    }
    edges.current = layout.edges;
    for (const d of dims) {
      const el = registry.current.get(d.key);
      if (!el) continue;
      const p = layout.placements.get(d.key);
      el.group.setAttribute('visibility', p?.visible ? 'visible' : 'hidden');
      if (!p) continue;
      el.group.setAttribute('opacity', (alpha.current.get(d.axis) ?? 1).toFixed(2));
      [...p.lines, ...p.ticks, ...p.ext].forEach((s, i) => setLine(el.lines[i], s));
      el.label.setAttribute('visibility', p.label ? 'inherit' : 'hidden');
      if (p.label) {
        el.label.setAttribute('x', p.label.x.toFixed(1));
        el.label.setAttribute('y', p.label.y.toFixed(1));
      }
    }
  });
  return null;
}
