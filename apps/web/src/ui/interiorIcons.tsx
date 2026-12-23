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

/**
 * Figma B2 (founder 2026-12-05): the icons beside what the chosen size does on "Joy" - the post
 * from 90 cm, a door in two leaves, the pull-out hanger, the flanged rail from 55 cm deep.
 */
const NOTE_ICONS: Record<string, string[]> = {
  'c.hint.post': [
    'M4 3.5H20C20.83 3.5 21.5 4.17 21.5 5V19C21.5 19.83 20.83 20.5 20 20.5H4C3.17 20.5 2.5 19.83 2.5 19V5C2.5 4.17 3.17 3.5 4 3.5Z',
    'M11 3.5V20.5',
    'M13 3.5V20.5',
    'M4.5 7H9',
    'M15 7H19.5',
  ],
  'c.hint.twoLeaves': [
    'M7 3H17C17.55 3 18 3.45 18 4V20C18 20.55 17.55 21 17 21H7C6.45 21 6 20.55 6 20V4C6 3.45 6.45 3 7 3Z',
    'M12 3V21',
    'M6 3L2.5 5V19L6 21',
    'M18 3L21.5 5V19L18 21',
    'M10.5 11V13',
    'M13.5 11V13',
  ],
  'c.hint.pullOut': [
    'M4 3.5H12C12.83 3.5 13.5 4.17 13.5 5V19C13.5 19.83 12.83 20.5 12 20.5H4C3.17 20.5 2.5 19.83 2.5 19V5C2.5 4.17 3.17 3.5 4 3.5Z',
    'M5 7H21',
    'M17 7V8.5',
    'M14.5 10.5L17 8.5L19.5 10.5H14.5Z',
    'M15 10.5V14.5H19V10.5',
    'M15.5 18.5H21',
    'M19 16.5L21 18.5L19 20.5',
  ],
  // ADR-042: the electric desk moves up and down
  'c.hint.lift': [
    'M2.5 9H21.5',
    'M6 9V20',
    'M18 9V20',
    'M3.5 20H8.5',
    'M15.5 20H20.5',
    'M12 12V20',
    'M9.5 14L12 11.5L14.5 14',
    'M9.5 18L12 20.5L14.5 18',
  ],
  'c.hint.flangeRail': [
    'M3.5 5H4.5Q5 5 5 5.5V10.5Q5 11 4.5 11H3.5Q3 11 3 10.5V5.5Q3 5 3.5 5Z',
    'M19.5 5H20.5Q21 5 21 5.5V10.5Q21 11 20.5 11H19.5Q19 11 19 10.5V5.5Q19 5 19.5 5Z',
    'M6 7H18A1 1 0 0 1 18 9H6A1 1 0 0 1 6 7Z',
    'M12 9V10.5',
    'M8.5 12.5L12 10.5L15.5 12.5H8.5Z',
    'M9.25 12.5V19.5H14.75V12.5',
  ],
};

export function NoteIcon({ note }: { note: string }) {
  const paths = NOTE_ICONS[note];
  return paths ? <Lines paths={paths} /> : null;
}
