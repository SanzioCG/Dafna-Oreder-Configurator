import { createHash } from 'node:crypto';

/**
 * ADR-030: optimistic check on the office's tabs ("Narxlar", "Katalog", "Xodimlar"). Google Sheets
 * has no compare-and-set, so a save names the version it started from (a hash of what it read)
 * and the tab is read again just before the write: if someone saved in between (the 1C cron, a
 * second manager, another server instance), the save is refused instead of silently undoing it.
 */
export class TabConflict extends Error {
  constructor(readonly tab: string) {
    super(`tab_conflict: ${tab}`);
    this.name = 'TabConflict';
  }
}

export interface Versioned<T> {
  value: T;
  /** the content's hash at the time it was read */
  version: string;
}

/** a short, stable hash of any JSON value (the rows of a tab, or a memory store's content) */
export const versionOf = (x: unknown): string =>
  createHash('sha256')
    .update(JSON.stringify(x) ?? 'null')
    .digest('base64url')
    .slice(0, 22);

/** throws TabConflict when the version a save started from is no longer the current one */
export function checkVersion(tab: string, current: string, expected?: string): void {
  if (expected !== undefined && expected !== current) throw new TabConflict(tab);
}
