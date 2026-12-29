import type { SubmitSuccess } from './api';

/**
 * ADR-052: the test mode, opened by staff from /manager ("Sinab ko'rish", /?sinov=1). It lasts as
 * long as the browser tab. While it is on, every application and help request of this tab goes to
 * the staff-only sample address, which stores and sends nothing.
 */
const KEY = 'dafna.sinov';
export const SAMPLE_URL = '/api/orders?sample=1';

/** what the sales chat would have got for one product */
export interface SampleMessage {
  id: string;
  /** the message as Telegram gets it (its small HTML) */
  text: string;
  /** the order drawing, base64 */
  pdf?: string;
  /** the address in the drawing's QR code */
  modelUrl?: string;
}

export type SampleAnswer = SubmitSuccess & { sample: SampleMessage[] };

function read(): boolean {
  const flag = new URLSearchParams(window.location.search).get('sinov');
  try {
    if (flag === '1') window.sessionStorage.setItem(KEY, '1');
    return flag === '1' || window.sessionStorage.getItem(KEY) === '1';
  } catch {
    return flag === '1';
  }
}

// decided once, when the page opens: a tab never turns from "test" to "real" under the hand
let on: boolean | undefined;
export const isTestMode = (): boolean => (on ??= read());

/** tests only */
export const resetTestMode = () => {
  on = undefined;
};

/** back to the real site: a full reload, so nothing of the test is left */
export function leaveTestMode(): void {
  try {
    window.sessionStorage.removeItem(KEY);
  } catch {
    // no storage: the address alone decided it
  }
  window.location.assign('/');
}

/** null = the server did not take the test: the staff sign-in is over */
type Listener = (messages: SampleMessage[] | null) => void;
const listeners = new Set<Listener>();
export function onSample(fn: Listener): () => void {
  listeners.add(fn);
  return () => void listeners.delete(fn);
}
export const showSample = (messages: SampleMessage[] | null) =>
  listeners.forEach((fn) => fn(messages));
