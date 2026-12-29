import { useEffect, useState } from 'react';
import { MAX_B2B_LINES, MAX_B2B_QUANTITY, MAX_B2B_REQUESTS } from './limits';
import type { B2bLine } from './request';
import { newId, sameThing, usable } from './requestState';

/**
 * ADR-048, update 2026-12-29: one request for one customer, several of them side by side. They
 * stay in this browser until the server keeps them. The customer's name never leaves it: the
 * server is sent the lines only.
 */
export interface CustomerRequest {
  id: string;
  /** the customer or the organisation; '' = not written yet */
  name: string;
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
/** before there were several: the lines of the only one */
const OLD_STORE = 'dafna-b2b-request';

function checked(raw: Partial<CustomerRequest> | null): CustomerRequest | null {
  if (typeof raw?.id !== 'string' || !Array.isArray(raw.lines)) return null;
  const lines = raw.lines.filter(usable).slice(0, MAX_B2B_LINES);
  const lost = raw.lines.length - lines.length;
  return {
    id: raw.id,
    name: typeof raw.name === 'string' ? raw.name : '',
    at: typeof raw.at === 'string' ? raw.at : new Date().toISOString(),
    lines,
    total: lost === 0 && typeof raw.total === 'number' ? raw.total : null,
    lost: lost + (Number(raw.lost) || 0),
  };
}

function load(): Saved {
  try {
    const saved = JSON.parse(localStorage.getItem(STORE) ?? 'null') as Partial<Saved> | null;
    if (Array.isArray(saved?.requests)) {
      const requests = saved.requests.map(checked).filter((r) => r !== null);
      return { requests, open: requests.find((r) => r.id === saved.open)?.id ?? null };
    }
    const lines: unknown = JSON.parse(localStorage.getItem(OLD_STORE) ?? '[]');
    const only = Array.isArray(lines) && lines.length > 0 && checked({ id: newId(), lines });
    if (only) return { requests: [only], open: only.id };
  } catch {
    // nothing readable is kept: start empty
  }
  return { requests: [], open: null };
}

export function useRequests() {
  const [state, setState] = useState(load);
  /** the line whose construction and cost are on screen; null = the list of lines */
  const [selected, setSelected] = useState<string | null>(null);
  const [undo, setUndo] = useState<{ text: string; was: Saved } | null>(null);
  useEffect(() => {
    try {
      localStorage.setItem(STORE, JSON.stringify(state));
    } catch {
      // private mode: the requests live as long as the page
    }
  }, [state]);
  useEffect(() => {
    // another tab changed them: what it wrote must not be written over from here
    const other = (e: StorageEvent) => {
      if (e.key !== STORE) return;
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
        r.id === s.open ? { ...r, lines: change(r.lines), at: new Date().toISOString() } : r,
      ),
    }));
  };

  return {
    requests: state.requests,
    current,
    lines,
    line: lines.find((l) => l.id === selected) ?? null,
    select(id: string | null) {
      setSelected(id);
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
      setState((s) => ({ ...s, open: id }));
    },
    create(name: string) {
      const r: CustomerRequest = {
        id: newId(),
        name: name.trim(),
        at: new Date().toISOString(),
        lines: [],
        total: null,
        lost: 0,
      };
      setSelected(null);
      setUndo(null);
      setState((s) => ({
        requests: [r, ...s.requests].slice(0, MAX_B2B_REQUESTS),
        open: r.id,
      }));
    },
    drop(r: CustomerRequest) {
      setUndo({ text: `So'rov o'chirildi: ${r.name || NO_NAME}`, was: state });
      setState((s) => ({ ...s, requests: s.requests.filter((x) => x.id !== r.id) }));
    },
    /** its name, its last cost; not a change of its lines */
    note(patch: Partial<Pick<CustomerRequest, 'name' | 'total' | 'lost'>>) {
      setState((s) => ({
        ...s,
        requests: s.requests.map((r) => (r.id === s.open ? { ...r, ...patch } : r)),
      }));
    },
    add(l: B2bLine) {
      setLines((ls) => [...ls, l]);
    },
    /** so many of a thing as it comes from the list; 0 takes it out */
    put(thing: B2bLine, quantity: number) {
      const n = Math.min(MAX_B2B_QUANTITY, quantity);
      setLines((ls) => {
        const has = ls.find((l) => sameThing(l, thing));
        if (!has)
          return n > 0 && ls.length < MAX_B2B_LINES
            ? [...ls, { ...structuredClone(thing), id: newId(), quantity: n }]
            : ls;
        return n > 0
          ? ls.map((l) => (l === has ? { ...l, quantity: n } : l))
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
      setLines((ls) => ls.flatMap((x) => (x.id === l.id ? [x, twin] : [x])));
      setSelected(twin.id);
    },
    remove(ids: string[]) {
      setLines((ls) => ls.filter((l) => !ids.includes(l.id)), `${ids.length} ta qator o'chirildi`);
      if (selected !== null && ids.includes(selected)) setSelected(null);
    },
  };
}
export type RequestsState = ReturnType<typeof useRequests>;

export const NO_NAME = 'Nomsiz mijoz';
const NONE: B2bLine[] = [];
