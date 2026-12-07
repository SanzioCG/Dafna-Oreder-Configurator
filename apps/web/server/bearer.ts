import { createHash, timingSafeEqual } from 'node:crypto';

/**
 * The cron endpoints' check: "Authorization: Bearer <CRON_SECRET>", compared in constant time
 * (a plain !== tells by its timing how much of a guess was right). No secret = always false.
 */
export function bearerMatches(header: string | null, secret: string | undefined): boolean {
  if (!secret || !header) return false;
  const digest = (s: string) => createHash('sha256').update(s).digest();
  return timingSafeEqual(digest(header), digest(`Bearer ${secret}`));
}
