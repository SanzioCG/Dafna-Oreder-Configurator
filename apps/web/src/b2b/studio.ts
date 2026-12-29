import { useState, useSyncExternalStore } from 'react';
import { studioTicket } from './b2bApi';
import { keptAs } from './demo';
import { readPicture } from './pictureFile';
import { shows, type Pictures } from './pictures';
import type { B2bLine } from './request';
import { STUDIO_URL } from './studioLink';

/**
 * ADR-048, update 2026-12-29: one person takes an offer from the customer to the PDF, so a
 * picture is asked for here and comes back by itself. The studio (tools/render/cloud) draws it;
 * it is told the furniture only. What is being drawn is remembered: a page closed meanwhile
 * fetches it when it is open again.
 */
export interface Job {
  /** the line's id */
  id: string;
  /** the furniture as the studio takes it */
  of: string;
  /** the studio's number of it; null = not asked yet */
  order: string | null;
  state: 'waiting' | 'drawing' | 'failed';
  /** why not */
  error?: string;
}
interface StudioOrder {
  id: string;
  status: 'waiting' | 'working' | 'done' | 'failed';
  error?: string;
  /** what the studio had to guess, in Uzbek: a decor without a photo */
  warnings?: string[];
  /** there is one without a background too */
  clear?: string;
}

const STORE = 'dafna-b2b-drawing';
/** the studio draws two at a time; more in its queue would keep others waiting */
const AT_ONCE = 3;
const EVERY_MS = 3000;
/** the studio sleeps when nobody uses it: waking up takes it a while */
const PATIENCE_MS = 60_000;
/** so many silences one after another, and the staff are told */
const SILENCES = 3;
const SILENT = "Rasm serveri javob bermadi. Birozdan keyin qayta urinib ko'ring";

export interface StudioDeps {
  ticket: () => Promise<string | null>;
  done: (id: string, of: string, data: string, note: string | null) => void;
  read?: (file: Blob) => Promise<string>;
  fetchImpl?: typeof fetch;
  everyMs?: number;
}

export class Studio {
  private jobs: readonly Job[] = [];
  private listeners = new Set<() => void>();
  private timer: ReturnType<typeof setTimeout> | null = null;
  private busy = false;
  private silences = 0;
  private pass: string | null = null;

  constructor(private readonly deps: StudioDeps) {
    try {
      const kept = JSON.parse(localStorage.getItem(keptAs(STORE)) ?? '[]') as Job[];
      if (Array.isArray(kept))
        this.jobs = kept.filter((j) => typeof j?.id === 'string' && typeof j.of === 'string');
    } catch {
      // nothing readable: nothing is being drawn
    }
  }

  readonly subscribe = (f: () => void) => {
    this.listeners.add(f);
    this.wake(0);
    return () => {
      this.listeners.delete(f);
      if (this.listeners.size === 0 && this.timer) clearTimeout(this.timer);
      if (this.listeners.size === 0) this.timer = null;
    };
  };
  readonly list = () => this.jobs;

  /** asked again after a failure, or for furniture changed since, it takes the older one's place */
  add(lines: B2bLine[]) {
    const fresh = lines.map((l): Job => {
      const of = shows(l);
      // the studio fell silent while it drew this very furniture: fetched, not drawn twice
      const order = this.jobs.find((j) => j.id === l.id && j.of === of)?.order ?? null;
      return { id: l.id, of, order, state: 'waiting' };
    });
    this.silences = 0;
    this.set([...this.jobs.filter((j) => !fresh.some((f) => f.id === j.id)), ...fresh]);
    this.wake(0);
  }
  /** not wanted any more; what the studio has begun it finishes */
  drop(id: string) {
    this.set(this.jobs.filter((j) => j.id !== id));
  }

  private set(jobs: readonly Job[]) {
    this.jobs = jobs;
    try {
      localStorage.setItem(keptAs(STORE), JSON.stringify(jobs));
    } catch {
      // private mode: they live as long as the page
    }
    this.listeners.forEach((f) => f());
  }
  private change(job: Job, to: Partial<Job>) {
    this.set(this.jobs.map((j) => (j.id === job.id && j.of === job.of ? { ...j, ...to } : j)));
  }
  private wake(ms: number) {
    if (this.timer || this.busy || !this.jobs.some((j) => j.state !== 'failed')) return;
    this.timer = setTimeout(() => {
      this.timer = null;
      this.busy = true;
      void this.round().finally(() => {
        this.busy = false;
        if (this.listeners.size > 0) this.wake(this.deps.everyMs ?? EVERY_MS);
      });
    }, ms);
  }

  private async ask(path: string, body?: string): Promise<Response> {
    const go = async () => {
      this.pass ??= await this.deps.ticket();
      if (!this.pass) throw new Error('ticket');
      return (this.deps.fetchImpl ?? fetch)(`${STUDIO_URL}api/orders${path}`, {
        method: body === undefined ? 'GET' : 'POST',
        headers: {
          authorization: `Bearer ${this.pass}`,
          ...(body !== undefined && { 'content-type': 'application/json' }),
        },
        body,
        signal: AbortSignal.timeout(PATIENCE_MS),
      });
    };
    const res = await go();
    if (res.status !== 401) return res;
    // the ticket has run out
    this.pass = null;
    return go();
  }

  /** one look at everything: what is ready is fetched, what waits is asked for */
  private async round() {
    try {
      for (const job of this.jobs) if (job.order && job.state !== 'failed') await this.look(job);
      for (const job of this.jobs) {
        const going = this.jobs.filter((j) => j.order && j.state !== 'failed').length;
        if (going >= AT_ONCE) break;
        if (!job.order && job.state === 'waiting' && !(await this.send(job))) break;
      }
      this.silences = 0;
    } catch {
      this.silences += 1;
      if (this.silences < SILENCES) return;
      this.set(
        this.jobs.map((j) => (j.state === 'failed' ? j : { ...j, state: 'failed', error: SILENT })),
      );
    }
  }

  /** false = its queue is full: later */
  private async send(job: Job): Promise<boolean> {
    const res = await this.ask('', JSON.stringify({ scene: 'dafna', items: [JSON.parse(job.of)] }));
    if (res.status === 429) return false;
    if (res.status >= 500 || res.status === 401) throw new Error(`studio ${res.status}`);
    const said = (await res.json().catch(() => null)) as
      StudioOrder[] | { detail?: unknown } | null;
    if (res.ok && Array.isArray(said) && said[0]) this.change(job, { order: said[0].id });
    else
      this.fail(
        job,
        said && !Array.isArray(said) && typeof said.detail === 'string' ? said.detail : null,
      );
    return true;
  }

  private async look(job: Job) {
    const res = await this.ask(`/${job.order}`);
    if (res.status === 404) return this.fail(job, null);
    if (!res.ok) throw new Error(`studio ${res.status}`);
    const order = (await res.json()) as StudioOrder;
    if (order.status === 'failed') return this.fail(job, order.error ?? null);
    if (order.status === 'working' && job.state !== 'drawing')
      this.change(job, { state: 'drawing' });
    if (order.status !== 'done') return;
    const picture = await this.ask(`/${job.order}.png${order.clear ? '?fonsiz=true' : ''}`);
    if (!picture.ok) throw new Error(`studio ${picture.status}`);
    const data = await (this.deps.read ?? readPicture)(await picture.blob());
    // changed or taken away while it was on its way: the newer wish counts
    if (!this.jobs.some((j) => j.id === job.id && j.of === job.of)) return;
    this.deps.done(job.id, job.of, data, order.warnings?.[0] ?? null);
    this.drop(job.id);
  }

  private fail(job: Job, why: string | null) {
    this.change(job, {
      order: null,
      state: 'failed',
      error: why ?? "Rasm chizilmadi. Qayta urinib ko'ring",
    });
  }
}

export function useStudio(pictures: Pictures, fetchImpl?: typeof fetch) {
  const { put } = pictures;
  const [studio] = useState(
    () => new Studio({ ticket: () => studioTicket(fetchImpl), done: put, fetchImpl }),
  );
  const jobs = useSyncExternalStore(studio.subscribe, studio.list);
  return {
    of: (l: B2bLine): Job | null => jobs.find((j) => j.id === l.id && j.of === shows(l)) ?? null,
    add: (lines: B2bLine[]) => studio.add(lines),
    drop: (id: string) => studio.drop(id),
  };
}
export type StudioState = ReturnType<typeof useStudio>;
