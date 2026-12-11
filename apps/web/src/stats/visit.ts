import { useEffect, useRef } from 'react';

/**
 * ADR-032: an anonymous summary of one customer visit (which screens, how long, back and forth,
 * help presses, invalid configurations, sent or not), sent to /api/stats with
 * navigator.sendBeacon when the page is hidden or closed, the session ends or the application
 * is sent. Nothing personal: no phone, no name, no stored id (a new random id per page load /
 * kiosk session). Staff mode is never tracked. The server repeats this contract in
 * server/stats.ts (parseVisit).
 */
export type Screen =
  | 'products'
  | 'models'
  | 'size'
  | 'color'
  | 'interior'
  | 'hardware'
  | 'review'
  | 'contact'
  | 'submitted';

const SCREENS = new Set<string>([
  'products',
  'models',
  'size',
  'color',
  'interior',
  'hardware',
  'review',
  'contact',
  'submitted',
]);
export const MAX_PATH = 80;
const MAX_STAY_S = 30 * 60;

export interface VisitInfo {
  channel: 'site' | 'kiosk';
  device: 'mobile' | 'tablet' | 'desktop';
  lang: 'uz' | 'ru';
  product?: string;
  model?: string;
  /** the chosen model's configurator steps in its order (src/steps.ts stepsFor keys) */
  steps?: Screen[];
}

export function newVisitId(): string {
  const bytes = new Uint8Array(12);
  crypto.getRandomValues(bytes);
  return Array.from(bytes, (b) => (b % 36).toString(36)).join('');
}

/** a stay on `screen`: merged into the last step when it is the same screen */
function addStay(path: [Screen, number][], screen: Screen, s: number) {
  const last = path.at(-1);
  if (last && last[0] === screen) last[1] = Math.min(MAX_STAY_S, last[1] + s);
  else if (path.length < MAX_PATH) path.push([screen, Math.min(MAX_STAY_S, s)]);
}

/** The visit's state; `now` is milliseconds (performance.now in the page). */
export class VisitTracker {
  private path: [Screen, number][] = [];
  private current: Screen | null = null;
  private enteredAt = 0;
  private paused = false;
  private helps = 0;
  private cart = 0;
  private invalid = new Set<Screen>();
  private done = false;
  private seq = 0;
  private lastSent = '';

  constructor(
    readonly sid: string,
    private readonly now: () => number,
  ) {}

  /** the visitor is on `screen` now */
  enter(screen: Screen) {
    if (!SCREENS.has(screen) || screen === this.current) return;
    this.close();
    this.current = screen;
    this.enteredAt = this.now();
    if (screen === 'submitted') this.done = true;
  }

  /** the tab is hidden: the time stops (the stay goes on when it is visible again) */
  pause() {
    if (this.paused) return;
    this.close();
    this.paused = true;
  }
  resume() {
    if (!this.paused) return;
    this.paused = false;
    this.enteredAt = this.now();
  }

  help() {
    this.helps += 1;
  }
  addedToCart() {
    this.cart += 1;
  }
  markInvalid() {
    if (this.current) this.invalid.add(this.current);
  }

  private elapsed() {
    return this.current && !this.paused
      ? Math.max(0, Math.round((this.now() - this.enteredAt) / 1000))
      : 0;
  }

  /** the time on the current screen so far goes into the path */
  private close() {
    if (!this.current || this.paused) return;
    addStay(this.path, this.current, this.elapsed());
    this.enteredAt = this.now();
  }

  /**
   * The beacon body, or null when nothing changed since the last one (or nothing to say).
   * The current stay is counted up to now without ending it.
   */
  report(info: VisitInfo): string | null {
    const path = this.path.map((p) => [...p] as [Screen, number]);
    if (this.current) addStay(path, this.current, this.elapsed());
    if (path.length === 0) return null;
    const body = {
      v: 1,
      sid: this.sid,
      channel: info.channel,
      device: info.device,
      lang: info.lang,
      ...(info.product ? { product: info.product } : {}),
      ...(info.model ? { model: info.model } : {}),
      ...(info.steps?.length ? { steps: info.steps } : {}),
      path,
      helps: this.helps,
      cart: this.cart,
      invalid: [...this.invalid],
      done: this.done,
    };
    const key = JSON.stringify(body);
    if (key === this.lastSent) return null;
    this.lastSent = key;
    this.seq += 1;
    return JSON.stringify({ ...body, seq: this.seq });
  }
}

export function deviceKind(): VisitInfo['device'] {
  const w = Math.min(window.innerWidth || 0, window.screen?.width || Infinity);
  if (w < 700) return 'mobile';
  if (w < 1100 && window.matchMedia?.('(pointer: coarse)').matches) return 'tablet';
  return 'desktop';
}

/** sendBeacon only (every current browser has it): it survives the page closing */
function send(body: string) {
  try {
    navigator.sendBeacon?.('/api/stats', new Blob([body], { type: 'application/json' }));
  } catch {
    // statistics never break the configurator
  }
}

export interface VisitApi {
  help: () => void;
  addedToCart: () => void;
  /** sends now (the application was sent) */
  flush: () => void;
}

/**
 * Tracks the visit while `enabled` (customer mode); `screen`, `invalid` and `info` are read on
 * every render. Sends on page hide / close and when the component unmounts (a kiosk session
 * ends), and through `flush`.
 */
export function useVisitStats(
  enabled: boolean,
  screen: Screen,
  invalid: boolean,
  info: VisitInfo,
): VisitApi {
  const tracker = useRef<VisitTracker | null>(null);
  if (enabled && !tracker.current && typeof performance !== 'undefined')
    tracker.current = new VisitTracker(newVisitId(), () => performance.now());
  const infoRef = useRef(info);
  infoRef.current = info;

  const flush = useRef(() => {
    const body = tracker.current?.report(infoRef.current);
    if (body) send(body);
  });

  useEffect(() => {
    if (!enabled) return;
    tracker.current?.enter(screen);
    // the application is sent: say so at once (the visitor may close the page right away)
    if (screen === 'submitted') flush.current();
  }, [enabled, screen]);
  useEffect(() => {
    if (enabled && invalid) tracker.current?.markInvalid();
  }, [enabled, invalid, screen]);

  useEffect(() => {
    if (!enabled) return;
    const send = flush.current;
    const onVisibility = () => {
      if (document.visibilityState === 'hidden') {
        flush.current();
        tracker.current?.pause();
      } else tracker.current?.resume();
    };
    const onHide = () => flush.current();
    document.addEventListener('visibilitychange', onVisibility);
    window.addEventListener('pagehide', onHide);
    return () => {
      document.removeEventListener('visibilitychange', onVisibility);
      window.removeEventListener('pagehide', onHide);
      send();
    };
  }, [enabled]);

  return {
    help: () => tracker.current?.help(),
    addedToCart: () => tracker.current?.addedToCart(),
    flush: () => flush.current(),
  };
}
