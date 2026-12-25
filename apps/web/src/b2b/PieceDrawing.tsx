import { allMaterials, getMaterial, type GenerateResult } from '@dafna/engine';
import { memo } from 'react';
import { panelBox } from '../viewer/mechanisms';

/** A piece from the front, drawn from its own boards (B2B's furniture has no pictures). */
export const PieceDrawing = memo(function PieceDrawing({ result }: { result: GenerateResult }) {
  const d = result.dimensions;
  if (!d) return null;
  const boxes = result.panels
    .map((p) => ({ p, ...panelBox(p) }))
    .sort((a, b) => a.max[2] - b.max[2]);
  return (
    <svg
      className="b2b-drawing"
      viewBox={`-20 -20 ${d.widthMm + 40} ${d.heightMm + 40}`}
      aria-hidden
    >
      {boxes.map(({ p, min, max }) => (
        <rect
          key={p.id}
          x={min[0]}
          y={d.heightMm - max[1]}
          width={max[0] - min[0]}
          height={max[1] - min[1]}
          fill={getMaterial(allMaterials, p.material)?.colorHex ?? '#cccccc'}
        />
      ))}
    </svg>
  );
});
