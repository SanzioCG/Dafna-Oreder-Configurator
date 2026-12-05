import type { InteriorPreset } from '@dafna/engine';
import type { ReactNode } from 'react';
import { PresetIcon } from './icons';

/**
 * Figma B1 / B2 (2026-12-05): the designer's MODEST icons (24 grid, stroke 1.5) for what a
 * compartment holds and a pedestal's drawers; the other presets keep the older icons.
 */
const BOX =
  'M5.5 2.5H18.5C19.33 2.5 20 3.17 20 4V20C20 20.83 19.33 21.5 18.5 21.5H5.5C4.67 21.5 4 20.83 4 20V4C4 3.17 4.67 2.5 5.5 2.5Z';
const PEDESTAL =
  'M6.5 3H17.5C18.33 3 19 3.67 19 4.5V19.5C19 20.33 18.33 21 17.5 21H6.5C5.67 21 5 20.33 5 19.5V4.5C5 3.67 5.67 3 6.5 3Z';

const FIGMA_PRESETS: Partial<Record<InteriorPreset, string[]>> = {
  long_hang: [
    BOX,
    'M4 6H20',
    'M6.5 8.5H17.5',
    'M12 8.5V10',
    'M8.5 12L12 10L15.5 12H8.5Z',
    'M9.25 12V19.5H14.75V12',
  ],
  short_hang: [
    BOX,
    'M6.5 5H17.5',
    'M12 5V6.5',
    'M8.5 8.5L12 6.5L15.5 8.5H8.5Z',
    'M9.25 8.5V11H14.75V8.5',
    'M4 14H20',
    'M4 17.75H20',
  ],
  shelves: [
    BOX,
    'M4 7.25H20',
    'M4 12H20',
    'M4 16.75H20',
    'M8.5 9.5H15.5Q16 9.5 16 10V11.5Q16 12 15.5 12H8.5Q8 12 8 11.5V10Q8 9.5 8.5 9.5Z',
    'M8.5 14.25H15.5Q16 14.25 16 14.75V16.25Q16 16.75 15.5 16.75H8.5Q8 16.75 8 16.25V14.75Q8 14.25 8.5 14.25Z',
  ],
};

function Lines({ paths }: { paths: string[] }): ReactNode {
  return (
    <svg
      viewBox="0 0 24 24"
      fill="none"
      stroke="currentColor"
      strokeWidth={1.5}
      strokeLinecap="round"
      strokeLinejoin="round"
      className="icon"
      aria-hidden
      focusable={false}
    >
      {paths.map((d) => (
        <path key={d} d={d} />
      ))}
    </svg>
  );
}

export function InteriorIcon({ preset }: { preset: string }) {
  const paths = FIGMA_PRESETS[preset as InteriorPreset];
  return paths ? <Lines paths={paths} /> : <PresetIcon preset={preset as InteriorPreset} />;
}

/** a pedestal's front with its drawers, equal heights, a handle on each */
export function DrawersIcon({ count }: { count: number }) {
  const n = Math.max(1, count);
  const h = 18 / n;
  const paths = [PEDESTAL];
  for (let i = 1; i < n; i++) paths.push(`M5 ${3 + h * i}H19`);
  for (let i = 0; i < n; i++) paths.push(`M10.5 ${3 + h * (i + 0.5)}H13.5`);
  return <Lines paths={paths} />;
}
