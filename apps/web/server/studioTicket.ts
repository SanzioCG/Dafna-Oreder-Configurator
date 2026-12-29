import { createHmac, timingSafeEqual } from 'node:crypto';

/**
 * ADR-048, update 2026-12-29: the B2B page has its pictures drawn by the studio (tools/render,
 * on Modal) straight from the browser. The studio does not know our staff, so the page takes it a
 * ticket signed here, and the studio asks us whether it is ours: no key is kept in two places.
 * The ticket says nothing but until when it is good.
 */
export const TICKET_MS = 3600_000;

const mark = (until: string, secret: string) =>
  createHmac('sha256', secret).update(`studio|${until}`).digest();

export function signTicket(secret: string, now: number): string {
  const until = String(Math.floor((now + TICKET_MS) / 1000));
  return `${until}.${mark(until, secret).toString('base64url')}`;
}

export function isTicket(ticket: string, secret: string, now: number): boolean {
  const [until, mac] = ticket.split('.');
  if (!until || !mac || !/^\d{10}$/.test(until) || Number(until) * 1000 < now) return false;
  const want = mark(until, secret);
  const got = Buffer.from(mac, 'base64url');
  return got.length === want.length && timingSafeEqual(got, want);
}
