/** how long a tab read earlier may stand in while Google Sheets does not answer */
export const STALE_MS = 60 * 60_000;
/** after a failed read the kept value is given at once for this long, without asking again */
const RETRY_MS = 10_000;

/**
 * ADR-045 update 4: a tab of the Google Sheet, read at most once per `ttlMs` per warm instance.
 * Requests that come while it is being read share that one read, and when the read fails the last
 * good value (at most STALE_MS old) is given: a hiccup of Google took every price off the site
 * (2026-12-29 23:03). Nothing kept, or too old: the failure goes on to the caller.
 */
export class LastGood<T> {
  private kept: { value: T; at: number } | null = null;
  private reading: Promise<T> | null = null;
  private failedAt = -Infinity;

  constructor(
    private readonly read: () => Promise<T>,
    private readonly ttlMs: number,
    private readonly now: () => number,
  ) {}

  async get(): Promise<T> {
    const t = this.now();
    if (this.kept) {
      const age = t - this.kept.at;
      if (age < this.ttlMs || (age < STALE_MS && t - this.failedAt < RETRY_MS))
        return this.kept.value;
    }
    this.reading ??= this.refresh().finally(() => {
      this.reading = null;
    });
    return this.reading;
  }

  /** after a save: this instance uses the new value at once */
  set(value: T) {
    this.kept = { value, at: this.now() };
  }

  private async refresh(): Promise<T> {
    const before = this.kept;
    try {
      const value = await this.read();
      // saved while the tab was being read: what was read is the older one
      if (this.kept && this.kept !== before) return this.kept.value;
      this.set(value);
      return value;
    } catch (e) {
      const kept = this.kept;
      if (!kept || this.now() - kept.at >= STALE_MS) throw e;
      this.failedAt = this.now();
      console.error(
        JSON.stringify({ event: 'sheet_stale', message: e instanceof Error ? e.message : '' }),
      );
      return kept.value;
    }
  }
}
