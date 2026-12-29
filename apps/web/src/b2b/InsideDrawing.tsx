import type { Front, Part } from './inside';

/**
 * ADR-059: a cabinet or one compartment of it from the front with its doors off, drawn from its
 * own boards: the shelves stand where they will be made. Clothes under a rail and things on the
 * shelves tell what the place is for.
 */
export function InsideDrawing({
  front,
  parts,
  only,
  width,
  height,
}: {
  front: Front;
  parts: Part[];
  /** one compartment, stretched to the picture's width */
  only?: Part;
  /** px */
  width: number;
  height: number;
}) {
  const from = only?.x0 ?? 0;
  const wide = only ? only.x1 - only.x0 : front.width;
  const [kx, ky] = [width / wide, height / front.height];
  const X = (mm: number) => (mm - from) * kx;
  const Y = (mm: number) => height - mm * ky;
  const seen = only ? [only] : parts;
  return (
    <svg
      className="b2b-inside-drawing"
      viewBox={`-1 -1 ${width + 2} ${height + 2}`}
      width={width + 2}
      height={height + 2}
      aria-hidden
      focusable={false}
    >
      {front.boards.map((b, i) => (
        <rect
          key={i}
          className="board"
          x={X(b.x)}
          y={Y(b.y + b.h)}
          width={Math.max(1.5, b.w * kx)}
          height={Math.max(1.5, b.h * ky)}
        />
      ))}
      {front.drawers.map((d, i) => (
        <g key={i}>
          <rect
            x={X(d.x) + 1}
            y={Y(d.y + d.h) + 1}
            width={Math.max(1, d.w * kx - 2)}
            height={Math.max(1, d.h * ky - 2)}
            rx={1.5}
          />
          <path d={`M${X(d.x + d.w / 2) - 5} ${Y(d.y + d.h / 2)}h10`} />
        </g>
      ))}
      {seen.map((p) => {
        const [x0, x1] = [X(p.x0), X(p.x1)];
        const mid = (p.x0 + p.x1) / 2;
        const rail = front.rails.find((r) => r.x > p.x0 && r.x < p.x1);
        const shelves = front.boards.filter(
          (b) => b.h < 40 && b.x < mid && b.x + b.w > mid && b.y + b.h < front.height - 5,
        );
        return (
          <g key={p.x0}>
            {rail && <Clothes x0={x0} x1={x1} y={Y(rail.y)} free={rail.free * ky} />}
            {shelves
              // clothes hang over the one below the rail
              .filter((b) => !rail || Math.abs(rail.y - rail.free - b.y - b.h) > 5)
              .map((b, i) => (
                <rect
                  key={i}
                  className="thing"
                  x={(x0 + x1) / 2 - Math.min(14, (x1 - x0) * 0.28)}
                  y={Y(b.y + b.h) - 8}
                  width={Math.min(28, (x1 - x0) * 0.56)}
                  height={8}
                  rx={1.5}
                />
              ))}
          </g>
        );
      })}
    </svg>
  );
}

function Clothes({ x0, x1, y, free }: { x0: number; x1: number; y: number; free: number }) {
  const n = Math.max(1, Math.min(5, Math.floor((x1 - x0 - 6) / 13)));
  const step = (x1 - x0) / (n + 0.4);
  return (
    <g className="clothes">
      <path d={`M${x0 + 2} ${y}H${x1 - 2}`} />
      {Array.from({ length: n }, (_, i) => {
        const x = x0 + step * (i + 0.7);
        const end = y + free * (i % 2 ? 0.8 : 0.9);
        return (
          <path key={i} d={`M${x} ${y}v3l-5 4h10l-5 -4M${x - 4} ${y + 7}V${end}h8V${y + 7}`} />
        );
      })}
    </g>
  );
}
