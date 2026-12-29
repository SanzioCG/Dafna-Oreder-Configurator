import { useCallback, useEffect, useState } from 'react';
import type { B2bLine } from './request';
import { studioItem } from './studioLink';

/**
 * ADR-048, update 2026-12-29: the finished pictures of a request's furniture. The studio
 * (tools/render) is a page of its own, so the staff bring its picture here themselves. Kept in
 * this browser like the requests, in IndexedDB: localStorage has no room for pictures.
 */
interface Kept {
  /** the line's id */
  id: string;
  /** the furniture it shows; changed since = the picture is old */
  of: string;
  data: string;
}
export interface Pictures {
  /** the picture of a line, and whether the furniture is still the one on it */
  of: (l: B2bLine) => { data: string; old: boolean } | null;
  byId: (id: string) => string | null;
  put: (l: B2bLine, data: string) => void;
  drop: (id: string) => void;
  /** the browser refused to keep one: it lives as long as the page */
  unkept: boolean;
}

const DB = 'dafna-b2b-pictures';
const TABLE = 'pictures';
const shows = (l: B2bLine) => JSON.stringify(studioItem(l));

let opened: Promise<IDBDatabase> | null = null;
const open = () =>
  (opened ??= new Promise((done, failed) => {
    const ask = indexedDB.open(DB, 1);
    ask.onupgradeneeded = () => ask.result.createObjectStore(TABLE, { keyPath: 'id' });
    ask.onsuccess = () => done(ask.result);
    ask.onerror = () => failed(ask.error);
  }));

async function act<T>(
  mode: IDBTransactionMode,
  run: (t: IDBObjectStore) => IDBRequest<T>,
): Promise<T> {
  const work = (await open()).transaction(TABLE, mode);
  const ask = run(work.objectStore(TABLE));
  return new Promise((done, failed) => {
    work.oncomplete = () => done(ask.result);
    work.onerror = work.onabort = () => failed(work.error);
  });
}

/** `used` = the lines of every request and every offer; pictures of others are thrown away */
export function usePictures(used: () => Set<string>): Pictures {
  const [kept, setKept] = useState<ReadonlyMap<string, Kept>>(new Map());
  const [unkept, setUnkept] = useState(false);
  useEffect(() => {
    let live = true;
    void act<Kept[]>('readonly', (t) => t.getAll())
      .then((all) => {
        const ids = used();
        for (const { id } of all)
          if (!ids.has(id)) void act('readwrite', (t) => t.delete(id)).catch(() => {});
        // one added while they were being read stays
        if (live)
          setKept(
            (now) =>
              new Map([...all.filter((p) => ids.has(p.id)).map((p) => [p.id, p] as const), ...now]),
          );
      })
      .catch(() => {});
    return () => {
      live = false;
    };
    // read once, as the page opens
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, []);
  const put = useCallback((l: B2bLine, data: string) => {
    const one = { id: l.id, of: shows(l), data };
    setKept((now) => new Map(now).set(l.id, one));
    act('readwrite', (t) => t.put(one)).catch(() => setUnkept(true));
  }, []);
  const drop = useCallback((id: string) => {
    setKept((now) => new Map([...now].filter(([k]) => k !== id)));
    act('readwrite', (t) => t.delete(id)).catch(() => {});
  }, []);
  return {
    of: (l) => {
      const one = kept.get(l.id);
      return one ? { data: one.data, old: one.of !== shows(l) } : null;
    },
    byId: (id) => kept.get(id)?.data ?? null,
    put,
    drop,
    unkept,
  };
}
