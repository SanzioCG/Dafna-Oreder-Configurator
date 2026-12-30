import { useEffect, useState } from 'react';
import { keptAs } from './demo';
import { MAX_B2B_LINES, MAX_B2B_MARKUP, MAX_B2B_REQUESTS } from './limits';
import type { B2bLine } from './request';
import { offersOf, type Offer } from './offer';
import { newId, sameThing, settled, usable, withCount } from './requestState';

/** the way to an agreement; the order itself is placed in the CRM the office has */
export const STAGES = ['customer', 'furniture', 'pictures', 'offer'] as const;
export type Stage = (typeof STAGES)[number];

/**
 * ADR-048, update 2026-12-29: one request for one customer, several of them side by side. They
 * stay in this browser until the server keeps them. Who the customer is never leaves it: the
 * server is sent the lines and the markup only.
 */
export interface CustomerRequest {
  id: string;
  /** the customer or the organisation; '' = not written yet */
  name: string;
  /** who speaks for them, how to reach them, what they need and by when, in their words */
  who: string;
  tel: string;
  need: string;
  /** added to the cost for the customer's price, %; null = the office's own (/manager) */
  markup: number | null;
  /** what the customer was given, the first one first */
  offers: Offer[];
  /** last changed, ISO */
  at: string;
  lines: B2bLine[];
  /** its cost when it was last open, for the list of requests */
  total: number | null;
  /** lines dropped since: what they are made of has changed */
  lost: number;
}
interface Saved {
  requests: CustomerRequest[];
  /** the request on screen; null = the list of them */
  open: string | null;
}

const STORE = 'dafna-b2b-requests';
/**
 * Which request is on screen is every tab's own, so it is kept apart from the requests: together,
 * two tabs with two customers open would write over each other without end. '' = the list.
 */
const OPEN_STORE = 'dafna-b2b-open';
/** before there were several: the lines of the only one */
const OLD_STORE = 'dafna-b2b-request';

function checked(raw: Partial<CustomerRequest> | null): CustomerRequest | null {
  if (typeof raw?.id !== 'string' || !Array.isArray(raw.lines)) return null;
  const lines = settled(raw.lines.filter(usable).slice(0, MAX_B2B_LINES));
  const text = (x: unknown) => (typeof x === 'string' ? x : '');
  const lost = raw.lines.length - lines.length;
  return {
    id: raw.id,
    name: text(raw.name),
    who: text(raw.who),
    tel: text(raw.tel),
    need: text(raw.need),
    markup:
      typeof raw.markup === 'number' && raw.markup >= 0 && raw.markup <= MAX_B2B_MARKUP
        ? raw.markup
        : null,
    offers: offersOf(raw.offers),
    at: typeof raw.at === 'string' ? raw.at : new Date().toISOString(),
    lines,
    total: lost === 0 && typeof raw.total === 'number' ? raw.total : null,
    lost: lost + (Number(raw.lost) || 0),
  };
}

/** where the work on it stands */
const stageOf = (r: CustomerRequest | undefined): Stage =>
  !r || (r.lines.length === 0 && r.lost === 0)
    ? 'customer'
    : r.offers.length > 0
      ? 'offer'
      : 'furniture';

function load(): Saved {
  try {
    const saved = JSON.parse(
      localStorage.getItem(keptAs(STORE)) ?? 'null',
    ) as Partial<Saved> | null;
    if (Array.isArray(saved?.requests)) {
      const requests = saved.requests.map(checked).filter((r) => r !== null);
      // before OPEN_STORE it was kept with them
      const open = localStorage.getItem(keptAs(OPEN_STORE)) ?? saved.open;
      return { requests, open: requests.find((r) => r.id === open)?.id ?? null };
    }
    const lines: unknown = JSON.parse(localStorage.getItem(keptAs(OLD_STORE)) ?? '[]');
    const only = Array.isArray(lines) && lines.length > 0 && checked({ id: newId(), lines });
    if (only) return { requests: [only], open: only.id };
  } catch {
    // cannot be read: start empty, but what was there is not written over for good
    try {
      const was = localStorage.getItem(keptAs(STORE));
      if (was) localStorage.setItem(`${keptAs(STORE)}-unread`, was);
    } catch {
      // no storage at all
    }
  }
  return { requests: [], open: null };
}

export function useRequests() {
  const [state, setState] = useState(load);
  /** the line whose construction and cost are on screen; null = the list of lines */
  const [selected, setSelected] = useState<string | null>(null);
  const [stage, setStage] = useState<Stage>(() =>
    stageOf(state.requests.find((r) => r.id === state.open)),
  );
  const [undo, setUndo] = useState<{ text: string; was: Saved } | null>(null);
  /** the browser refused to keep them: they live as long as the page */
  const [unkept, setUnkept] = useState(false);
  const { requests, open } = state;
  useEffect(() => {
    try {
      localStorage.setItem(keptAs(STORE), JSON.stringify({ requests }));
      setUnkept(false);
    } catch {
      // private mode or no room: the requests live as long as the page, and that is said
      setUnkept(true);
    }
  }, [requests]);
  useEffect(() => {
    try {
      localStorage.setItem(keptAs(OPEN_STORE), open ?? '');
    } catch {
      // as above
    }
  }, [open]);
  useEffect(() => {
    // another tab changed them: what it wrote must not be written over from here
    const other = (e: StorageEvent) => {
      if (e.key !== keptAs(STORE)) return;
      const now = load();
      setUndo(null);
      setState((s) => ({
        requests: now.requests,
        open: now.requests.some((r) => r.id === s.open) ? s.open : null,
      }));
    };
    window.addEventListener('storage', other);
    return () => window.removeEventListener('storage', other);
  }, []);

  const current = state.requests.find((r) => r.id === state.open) ?? null;
  const lines = current?.lines ?? NONE;

  /** the open request's lines; `text` = what is said beside "Qaytarish" */
  const setLines = (change: (ls: B2bLine[]) => B2bLine[], text?: string) => {
    setUndo(text === undefined ? null : { text, was: state });
    setState((s) => ({
      ...s,
      requests: s.requests.map((r) =>
        r.id === s.open
          ? { ...r, lines: settled(change(r.lines)), at: new Date().toISOString() }
          : r,
      ),
    }));
  };

  return {
    requests: state.requests,
    current,
    unkept,
    lines,
    line: lines.find((l) => l.id === selected) ?? null,
    select(id: string | null) {
      setSelected(id);
      setUndo(null);
    },
    stage,
    go(to: Stage) {
      setStage(to);
      setSelected(null);
      setUndo(null);
    },
    full: lines.length >= MAX_B2B_LINES,
    undo: undo && {
      text: undo.text,
      back: () => {
        setState(undo.was);
        setUndo(null);
      },
      close: () => setUndo(null),
    },
    open(id: string | null) {
      setSelected(null);
      setUndo(null);
      setStage(stageOf(state.requests.find((r) => r.id === id)));
      // opened and left with nothing written: not a request
      setState((s) => ({ requests: s.requests.filter((r) => r.id === id || !blank(r)), open: id }));
    },
    create() {
      const r: CustomerRequest = {
        id: newId(),
        name: '',
        who: '',
        tel: '',
        need: '',
        markup: null,
        offers: [],
        at: new Date().toISOString(),
        lines: [],
        total: null,
        lost: 0,
      };
      setSelected(null);
      setUndo(null);
      setStage('customer');
      setState((s) => ({
        requests: [r, ...s.requests].slice(0, MAX_B2B_REQUESTS),
        open: r.id,
      }));
    },
    drop(r: CustomerRequest) {
      setUndo({ text: `So'rov o'chirildi: ${r.name || NO_NAME}`, was: state });
      setState((s) => ({ ...s, requests: s.requests.filter((x) => x.id !== r.id) }));
    },
    /** anything of it but its lines */
    note(patch: Partial<Omit<CustomerRequest, 'id' | 'lines' | 'at'>>) {
      setState((s) => ({
        ...s,
        requests: s.requests.map((r) => (r.id === s.open ? { ...r, ...patch } : r)),
      }));
    },
    /** a paper given out; it takes a while to make, and another customer may be open by then */
    give(id: string, offer: Offer) {
      setState((s) => ({
        ...s,
        requests: s.requests.map((r) => (r.id === id ? { ...r, offers: [...r.offers, offer] } : r)),
      }));
    },
    add(l: B2bLine) {
      setLines((ls) => [...ls, l]);
    },
    /** so many of a thing as it comes from the list; 0 takes it out */
    put(thing: B2bLine, quantity: number) {
      setLines((ls) => {
        const has = ls.find((l) => sameThing(l, thing));
        if (!has)
          return quantity > 0 && ls.length < MAX_B2B_LINES
            ? [...ls, { ...withCount(structuredClone(thing), quantity), id: newId() }]
            : ls;
        return quantity > 0
          ? ls.map((l) => (l === has ? withCount(l, quantity) : l))
          : ls.filter((l) => l !== has);
      });
    },
    update(next: B2bLine) {
      setLines((ls) => ls.map((l) => (l.id === next.id ? next : l)));
    },
    /** several lines at once, with a way back */
    updateAll(next: B2bLine[], text: string) {
      setLines((ls) => ls.map((l) => next.find((n) => n.id === l.id) ?? l), text);
    },
    /** the same change to every line of every request; a line that comes back itself is left */
    each(change: (l: B2bLine) => B2bLine) {
      setState((s) => {
        let changed = false;
        const requests = s.requests.map((r) => {
          const next = r.lines.map(change);
          if (next.every((l, i) => l === r.lines[i])) return r;
          changed = true;
          return { ...r, lines: next, total: null };
        });
        return changed ? { ...s, requests } : s;
      });
    },
    copy(l: B2bLine) {
      const twin = { ...structuredClone(l), id: newId() };
      const goods = lines.flatMap((g) =>
        g.kind === 'goods' && g.to?.line === l.id
          ? [{ ...structuredClone(g), id: newId(), to: { ...g.to, line: twin.id } }]
          : [],
      );
      const more = lines.length + 1 + goods.length <= MAX_B2B_LINES ? [twin, ...goods] : [twin];
      setLines((ls) => ls.flatMap((x) => (x.id === l.id ? [x, ...more] : [x])));
      setSelected(twin.id);
    },
    remove(ids: string[]) {
      const out = lines.filter(
        // a line goes with the goods attached to it
        (l) => ids.includes(l.id) || (l.kind === 'goods' && l.to && ids.includes(l.to.line)),
      );
      setLines((ls) => ls.filter((l) => !out.includes(l)), `${out.length} ta qator o'chirildi`);
      if (selected !== null && ids.includes(selected)) setSelected(null);
    },
  };
}
export type RequestsState = ReturnType<typeof useRequests>;

export const NO_NAME = 'Nomsiz mijoz';
const NONE: B2bLine[] = [];
const blank = (r: CustomerRequest) =>
  r.lines.length === 0 && r.lost === 0 && !(r.name || r.who || r.tel || r.need).trim();
