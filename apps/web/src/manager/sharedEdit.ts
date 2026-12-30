import type { CatalogExtension, PriceList } from '@dafna/engine';
import { linkErp } from './erpApply';
import { erpDecor, newRef, type CatalogDraft } from './model';

/**
 * ADR-030 update (founder 2026-12-23: "bir kishi saqlagan narsa hammaga ketadi"): several people
 * work on the same prices and collections. When someone else saved first, a save is put together
 * from three copies - the one both started from, mine and theirs: each keeps what they changed.
 * Only a value both changed differently is a clash: mine stays on the page and I am told.
 */
export interface Work {
  list: PriceList;
  draft: CatalogDraft;
}

type Rec = Record<string, unknown>;
const isRec = (x: unknown): x is Rec => typeof x === 'object' && x !== null && !Array.isArray(x);
const hasId = (x: unknown): x is Rec & { id: string } => isRec(x) && typeof x.id === 'string';

/** the same value (a field set to undefined is the same as no field) */
export function same(a: unknown, b: unknown): boolean {
  if (Object.is(a, b)) return true;
  if (Array.isArray(a) && Array.isArray(b))
    return a.length === b.length && a.every((x, i) => same(x, b[i]));
  if (!isRec(a) || !isRec(b)) return false;
  return [...new Set([...Object.keys(a), ...Object.keys(b)])].every((k) => same(a[k], b[k]));
}

/** entries with an id: matched by it, in their order; mine without an id (not saved yet) stay */
function mergeById(base: unknown[], mine: unknown[], theirs: unknown[], path: string, c: string[]) {
  const of = (list: unknown[], id: string) => list.find((x) => hasId(x) && x.id === id);
  const ids = [...theirs, ...mine].filter(hasId).map((x) => x.id);
  const merged = [...new Set(ids)]
    .map((id) => merge(of(base, id), of(mine, id), of(theirs, id), `${path}.${id}`, c))
    .filter((x) => x !== undefined);
  return [...mine.filter((x) => !hasId(x)), ...merged];
}

/** plain values (decors, sizes): theirs without what I removed, with what I added */
function mergeValues(base: unknown[], mine: unknown[], theirs: unknown[]) {
  const out = [
    ...theirs.filter((x) => mine.includes(x) || !base.includes(x)),
    ...mine.filter((x) => !base.includes(x) && !theirs.includes(x)),
  ];
  return out.every((x) => typeof x === 'number') ? out.sort((a, b) => a - b) : out;
}

function merge(base: unknown, mine: unknown, theirs: unknown, path: string, c: string[]): unknown {
  if (same(mine, base)) return theirs;
  if (same(theirs, base) || same(mine, theirs)) return mine;
  if (isRec(mine) && isRec(theirs)) {
    const b = isRec(base) ? base : {};
    const out: Rec = {};
    for (const k of new Set([...Object.keys(theirs), ...Object.keys(mine)])) {
      const v = merge(b[k], mine[k], theirs[k], path ? `${path}.${k}` : k, c);
      if (v !== undefined) out[k] = v;
    }
    return out;
  }
  if (Array.isArray(mine) && Array.isArray(theirs)) {
    const b = Array.isArray(base) ? base : [];
    return [...mine, ...theirs].some(isRec)
      ? mergeById(b, mine, theirs, path, c)
      : mergeValues(b, mine, theirs);
  }
  c.push(path);
  return mine;
}

/**
 * A board I added that the other save already holds (we both picked it, or my own save got
 * through only in part): it is not added twice, and my collections and link take its id.
 */
function dropAlreadyAdded(base: Work, work: Work): Work {
  let { list } = work;
  let collections = work.draft.collections;
  const fresh = work.draft.materials.filter(
    (m) => m.id !== undefined && !base.draft.materials.some((b) => b.id === m.id),
  );
  const materials = work.draft.materials.filter((m) => {
    if (m.id !== undefined) return true;
    const twin = fresh.find((f) =>
      m.erpKey && list.erpKeys?.[f.id!]
        ? list.erpKeys[f.id!] === m.erpKey
        : f.name === m.name && f.code === m.code && f.thicknessMm === m.thicknessMm,
    );
    if (!twin) return true;
    const id = twin.id!;
    if (m.erpArticle && !list.erpCodes?.[id]) {
      list = linkErp(list, id, m.erpArticle, m.erpKey);
      if (m.erpPrice !== undefined && m.erpSheet && !list.boardSheets?.[id])
        list = {
          ...list,
          boardSheets: { ...list.boardSheets, [id]: { price: m.erpPrice, ...m.erpSheet } },
        };
    }
    const temp = m.erpKey ? erpDecor(m.erpKey) : m.newKey ? newRef(m.newKey) : undefined;
    if (temp && collections) {
      collections = Object.fromEntries(
        Object.entries(collections).map(([family, s]) => [
          family,
          s.decors ? { ...s, decors: [...new Set(s.decors.map((d) => (d === temp ? id : d)))] } : s,
        ]),
      );
    }
    return false;
  });
  return { list, draft: { ...work.draft, materials, collections } };
}

export function mergeWork(base: Work, mine: Work, theirs: Work): Work & { clashes: string[] } {
  const clashes: string[] = [];
  const work = merge(base, mine, theirs, '', clashes) as Work;
  return { ...dropAlreadyAdded(base, work), clashes };
}

/** the stored catalogue as the page edits it */
export const draftOf = (c: CatalogExtension): CatalogDraft => ({
  materials: c.materials,
  hardware: c.hardware,
  textures: c.textures ?? {},
  collections: c.collections ?? {},
  goods: c.goods ?? [],
  projects: c.projects ?? [],
  offList: c.offList ?? [],
  hardwarePhotos: c.hardwarePhotos ?? {},
});
