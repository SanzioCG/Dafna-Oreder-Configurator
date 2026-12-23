import { useEffect, useRef } from 'react';

export const FRESH_MS = 60_000;
/** coming back to the tab asks at once, but not on every switch */
const FOCUS_GAP_MS = 10_000;

/**
 * What a colleague saved shows up by itself: `check` runs once a minute while the tab is in
 * front, and when the person comes back to it.
 */
export function useFresh(enabled: boolean, check: () => void): void {
  const ref = useRef(check);
  ref.current = check;
  useEffect(() => {
    if (!enabled) return;
    let last = Date.now();
    const run = (gap: number) => {
      if (document.visibilityState === 'hidden' || Date.now() - last < gap) return;
      last = Date.now();
      ref.current();
    };
    const timer = window.setInterval(() => run(0), FRESH_MS);
    const back = () => run(FOCUS_GAP_MS);
    window.addEventListener('focus', back);
    document.addEventListener('visibilitychange', back);
    return () => {
      window.clearInterval(timer);
      window.removeEventListener('focus', back);
      document.removeEventListener('visibilitychange', back);
    };
  }, [enabled]);
}
