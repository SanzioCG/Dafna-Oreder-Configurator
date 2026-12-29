import { afterEach, describe, expect, it, vi } from 'vitest';
import type { B2bLine } from './request';
import { newOwn } from './requestState';
import { Studio } from './studio';

afterEach(() => localStorage.clear());

type Status = 'waiting' | 'working' | 'done' | 'failed';
/** a studio that draws one step further at every look */
function setup(o: { full?: () => boolean; down?: () => boolean; expires?: boolean } = {}) {
  const orders = new Map<string, { status: Status; error?: string; item: { model: string } }>();
  const steps: Record<Status, Status> = {
    waiting: 'working',
    working: 'done',
    done: 'done',
    failed: 'failed',
  };
  let most = 0;
  let tickets = 0;
  const fetchImpl = (async (url: string, init: RequestInit = {}) => {
    if (o.down?.()) throw new TypeError('network');
    const pass = new Headers(init.headers).get('authorization');
    if (o.expires && pass === 'Bearer t1') return new Response('{}', { status: 401 });
    if (init.method === 'POST') {
      if (o.full?.()) return Response.json({ detail: 'Navbatda 12 ta rasm bor' }, { status: 429 });
      const item = JSON.parse(init.body as string).items[0] as { model: string };
      if (item.model === 'b2b-reze')
        return Response.json({ detail: "Bunday mebel yo'q" }, { status: 400 });
      const id = `o${orders.size + 1}`;
      orders.set(id, { status: 'waiting', item });
      most = Math.max(most, [...orders.values()].filter((x) => x.status !== 'done').length);
      return Response.json([{ id, status: 'waiting' }]);
    }
    const id = /orders\/(\w+)/.exec(url)![1]!;
    if (url.includes('.png')) return new Response(`picture of ${id}`);
    const order = orders.get(id)!;
    order.status = steps[order.status];
    return Response.json({ id, status: order.status, warnings: ['Rang fotosiz'] });
  }) as typeof fetch;
  const done = vi.fn();
  const make = () => {
    const s = new Studio({
      ticket: async () => `t${++tickets}`,
      done,
      read: async (b) => b.text(),
      fetchImpl,
      everyMs: 1,
    });
    return { s, close: s.subscribe(() => {}) };
  };
  return { make, done, orders, most: () => most, tickets: () => tickets };
}
const furniture = (n: number): B2bLine[] => Array.from({ length: n }, () => newOwn('b2b-wardrobe'));

describe('ADR-048 pictures drawn without leaving the page', () => {
  it('every one comes back by itself, a few at a time', async () => {
    const t = setup();
    const { s, close } = t.make();
    const lines = furniture(7);
    s.add(lines);
    await vi.waitFor(() => expect(t.done).toHaveBeenCalledTimes(7));
    expect(t.done.mock.calls.map((c) => c[0]).sort()).toEqual(lines.map((l) => l.id).sort());
    expect(t.done.mock.calls[0]!.slice(2)).toEqual(['picture of o1', 'Rang fotosiz']);
    expect(t.most()).toBeLessThanOrEqual(3);
    expect(s.list()).toEqual([]);
    close();
  });

  it('a page closed meanwhile fetches what was drawn, and does not ask twice', async () => {
    const t = setup();
    const first = t.make();
    first.s.add(furniture(1));
    // closed the moment the studio has taken it
    const off = first.s.subscribe(() => {
      if (first.s.list()[0]?.order) [off, first.close].forEach((f) => f());
    });
    await vi.waitFor(() => expect(t.orders.size).toBe(1));
    await new Promise((r) => setTimeout(r, 30));
    expect(t.done).not.toHaveBeenCalled();
    t.make();
    await vi.waitFor(() => expect(t.done).toHaveBeenCalledTimes(1));
    expect(t.orders.size).toBe(1);
  });

  it('refused: said why, the others go on; a full queue and an old ticket are waited out', async () => {
    let full = true;
    const t = setup({ full: () => full, expires: true });
    const { s, close } = t.make();
    const [good] = furniture(1);
    s.add([newOwn('b2b-reze'), good!]);
    await new Promise((r) => setTimeout(r, 30));
    expect(s.list().every((j) => j.state === 'waiting')).toBe(true);
    full = false;
    await vi.waitFor(() => expect(t.done).toHaveBeenCalledTimes(1));
    expect(s.list()).toMatchObject([{ state: 'failed', error: "Bunday mebel yo'q" }]);
    expect(t.tickets()).toBe(2);
    close();
  });

  it('a studio that is silent is said, and may be asked again', async () => {
    let down = true;
    const t = setup({ down: () => down });
    const { s, close } = t.make();
    const lines = furniture(2);
    s.add(lines);
    await vi.waitFor(() => expect(s.list().every((j) => j.state === 'failed')).toBe(true));
    expect(s.list()[0]!.error).toContain('javob bermadi');
    down = false;
    s.add(lines);
    await vi.waitFor(() => expect(t.done).toHaveBeenCalledTimes(2));
    close();
  });

  it('the network gone for a moment: what was being drawn is fetched, not drawn again', async () => {
    let down = false;
    const t = setup({ down: () => down });
    const { s, close } = t.make();
    const lines = furniture(1);
    const off = s.subscribe(() => {
      if (s.list()[0]?.order) down = true;
    });
    s.add(lines);
    await vi.waitFor(() => expect(s.list()[0]?.state).toBe('failed'));
    off();
    down = false;
    s.add(lines);
    await vi.waitFor(() => expect(t.done).toHaveBeenCalledTimes(1));
    expect(t.orders.size).toBe(1);
    close();
  });
});
