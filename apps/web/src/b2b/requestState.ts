import {
  B2B_HARDWARE,
  allMaterials,
  boardThickness,
  buildB2b,
  checkB2bPiece,
  currentTemplate,
  generate,
  kioskParams,
  newB2bPiece,
  type GenerateResult,
} from '@dafna/engine';
import { useEffect, useMemo, useState } from 'react';
import { priceName } from '../manager/PriceAlerts';
import { modelName, startParams } from '../state/models';
import { toView, type ViewGeometry } from '../state/useConfigurator';
import { MAX_B2B_LINES } from './limits';
import { ownName } from './labels';
import type { B2bLine, Changes, ErpFound, ErpPickRef, GoodsLine, SiteGoods } from './request';

/** ADR-048: the request on screen. It stays in this browser until the offer tool can keep it. */
const STORE = 'dafna-b2b-request';

let last = 0;
/** never twice in a page, nor after a reload */
const newId = () => {
  last = Math.max(last + 1, Date.now());
  return last.toString(36);
};
const noChanges = (): Changes => ({ swap: {}, counts: {}, added: [] });

export const newOwn = (model: string): B2bLine => ({
  id: newId(),
  kind: 'own',
  quantity: 1,
  piece: newB2bPiece(model),
  ...noChanges(),
});
export const newSite = (model: string): B2bLine => {
  const template = currentTemplate(model)!;
  return {
    id: newId(),
    kind: 'site',
    quantity: 1,
    templateId: template.templateId,
    templateVersion: template.templateVersion,
    params: kioskParams(template, startParams(template)),
    ...noChanges(),
  };
};
export const newGoods = (found: ErpFound | null): GoodsLine => ({
  id: newId(),
  kind: 'goods',
  quantity: 1,
  name: found?.name ?? '',
  price: found?.price ?? 0,
  pick: found ? pickOf(found) : null,
});
export const newSiteGoods = ({ article, url, image, price, name }: SiteGoods): GoodsLine => ({
  ...newGoods(null),
  name,
  price,
  site: { article, url, image, price },
});
export const pickOf = (f: ErpFound): ErpPickRef => ({
  key: f.key,
  name: f.name,
  unit: f.unit,
  per: 1,
});

/** a saved line, unless what it is made of is gone since */
function usable(l: B2bLine): boolean {
  if (typeof l?.id !== 'string' || !(l.quantity >= 1)) return false;
  if (l.kind === 'goods') return typeof l.name === 'string' && typeof l.price === 'number';
  if (!l.swap || !l.counts || !Array.isArray(l.added)) return false;
  if (l.kind === 'own') return checkB2bPiece(l.piece, () => true) !== null;
  return (
    l.kind === 'site' &&
    typeof l.params === 'object' &&
    currentTemplate(l.templateId)?.templateVersion === l.templateVersion
  );
}

function load(): B2bLine[] {
  try {
    const saved: unknown = JSON.parse(localStorage.getItem(STORE) ?? '[]');
    return Array.isArray(saved) ? (saved as B2bLine[]).filter(usable).slice(0, MAX_B2B_LINES) : [];
  } catch {
    return [];
  }
}

export function useRequest() {
  const [lines, setLines] = useState(load);
  const [selected, setSelected] = useState<string | null>(lines[0]?.id ?? null);
  useEffect(() => {
    try {
      localStorage.setItem(STORE, JSON.stringify(lines));
    } catch {
      // private mode: the request lives as long as the page
    }
  }, [lines]);
  const line = lines.find((l) => l.id === selected) ?? null;
  return {
    lines,
    line,
    select: setSelected,
    add(l: B2bLine) {
      setLines((ls) => [...ls, l]);
      setSelected(l.id);
    },
    update(next: B2bLine) {
      setLines((ls) => ls.map((l) => (l.id === next.id ? next : l)));
    },
    /** the same change to every line; a line that comes back itself is left as it is */
    each(change: (l: B2bLine) => B2bLine) {
      setLines((ls) => {
        const next = ls.map(change);
        return next.some((l, i) => l !== ls[i]) ? next : ls;
      });
    },
    copy(l: B2bLine) {
      const twin = { ...structuredClone(l), id: newId() };
      setLines((ls) => ls.flatMap((x) => (x.id === l.id ? [x, twin] : [x])));
      setSelected(twin.id);
    },
    remove(id: string) {
      const i = lines.findIndex((l) => l.id === id);
      const rest = lines.filter((l) => l.id !== id);
      setLines(rest);
      if (selected === id) setSelected(rest[Math.min(i, rest.length - 1)]?.id ?? null);
    },
  };
}
export type RequestState = ReturnType<typeof useRequest>;

/** the line's furniture; null = a bought-in thing */
export function resultOf(l: B2bLine): GenerateResult | null {
  if (l.kind === 'goods') return null;
  return l.kind === 'own'
    ? buildB2b(l.piece, boardThickness(allMaterials.materials))
    : generate(currentTemplate(l.templateId)!, l.params);
}

/** what the 3D shows; null = nothing to show */
export function useLineView(l: B2bLine | null): ViewGeometry | null {
  // only the furniture itself draws it anew, not its quantity or its 1C items
  const what = l?.kind === 'own' ? l.piece : l?.kind === 'site' ? l.params : null;
  return useMemo(() => {
    if (!l) return null;
    const result = resultOf(l);
    if (!result?.dimensions) return null;
    if (l.kind === 'site') return toView(result, l.params, currentTemplate(l.templateId));
    const { widthMm, heightMm, depthMm } = result.dimensions;
    return { result, widthMm, heightMm, depthMm };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [what, l?.id]);
}

export const lineTitle = (l: B2bLine): string =>
  l.kind === 'goods'
    ? l.name || 'Nomsiz mahsulot'
    : l.kind === 'own'
      ? ownName(l.piece.model)
      : modelName(currentTemplate(l.templateId)!, 'uz');

/** the name of our own material or hardware */
export const ourName = (id: string): string =>
  B2B_HARDWARE.some((h) => h.id === id) ? ownName(id) : priceName(id);
