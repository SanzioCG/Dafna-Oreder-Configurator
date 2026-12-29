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
import { useMemo } from 'react';
import { priceName } from '../manager/PriceAlerts';
import { modelName, startParams } from '../state/models';
import { toView, type ViewGeometry } from '../state/useConfigurator';
import { ownName } from './labels';
import type { B2bLine, Changes, ErpFound, ErpPickRef, GoodsLine, SiteGoods } from './request';

let last = 0;
/** never twice in a page, nor after a reload */
export const newId = () => {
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
export function usable(l: B2bLine): boolean {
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

/** the same thing in the same form: one more of it is a larger quantity, not another line */
export function sameThing(a: B2bLine, b: B2bLine): boolean {
  if (a.kind === 'goods' || b.kind === 'goods') {
    if (a.kind !== b.kind || a.kind !== 'goods' || b.kind !== 'goods') return false;
    if (a.site || b.site) return a.site?.url === b.site?.url;
    return a.pick !== null && a.pick.key === b.pick?.key;
  }
  const bare = (l: B2bLine) => JSON.stringify({ ...l, id: '', quantity: 0 });
  return bare(a) === bare(b);
}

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
