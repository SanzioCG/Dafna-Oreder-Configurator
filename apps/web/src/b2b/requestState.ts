import { ownSections } from './inside';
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
import type { CustomGoods } from '@dafna/engine';
import { useMemo } from 'react';
import { priceName } from '../manager/PriceAlerts';
import { modelName, startParams } from '../state/models';
import { toView, type ViewGeometry } from '../state/useConfigurator';
import { ownName } from './labels';
import { MAX_B2B_EACH, MAX_B2B_QUANTITY } from './limits';
import { outsideOf } from './outsideGoods';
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
export const newOutside = ({ id, name }: CustomGoods): GoodsLine => ({
  ...newGoods(null),
  name,
  outside: id,
});
/** the goods as they go with one line of furniture */
export const goingWith = (g: GoodsLine, to: B2bLine | null): GoodsLine =>
  to ? { ...g, to: { line: to.id, each: 1 } } : g;
/** the number the staff change: of a thing that goes with furniture, how many with one piece */
export const countIn = (l: B2bLine) => (l.kind === 'goods' && l.to ? l.to.each : l.quantity);
export const withCount = (l: B2bLine, n: number): B2bLine =>
  l.kind === 'goods' && l.to
    ? { ...l, to: { ...l.to, each: Math.min(MAX_B2B_EACH, n) } }
    : { ...l, quantity: Math.min(MAX_B2B_QUANTITY, n) };
export const mostOf = (l: B2bLine) =>
  l.kind === 'goods' && l.to ? MAX_B2B_EACH : MAX_B2B_QUANTITY;

/** every furniture line with its own goods right after it, their quantities worked out anew */
export function settled(lines: B2bLine[]): B2bLine[] {
  const own = (l: B2bLine) =>
    l.kind === 'goods' && l.to && lines.find((x) => x.id === l.to!.line && x.kind !== 'goods');
  return lines.flatMap((l): B2bLine[] => {
    if (own(l)) return [];
    if (l.kind === 'goods') {
      // its furniture is gone: it stays as a thing of its own
      const { to, ...alone } = l;
      return [to ? alone : l];
    }
    const mine = lines.filter((g): g is GoodsLine => g.kind === 'goods' && g.to?.line === l.id);
    return [l, ...mine.map((g) => ({ ...g, quantity: g.to!.each * l.quantity }))];
  });
}

export const pickOf = (f: ErpFound): ErpPickRef => ({
  key: f.key,
  name: f.name,
  unit: f.unit,
  per: 1,
});

/** a saved line, unless what it is made of is gone since */
export function usable(l: B2bLine): boolean {
  if (typeof l?.id !== 'string' || !(l.quantity >= 1)) return false;
  if (l.kind === 'goods')
    return (
      typeof l.name === 'string' &&
      typeof l.price === 'number' &&
      (l.to === undefined || (typeof l.to?.line === 'string' && l.to.each >= 1))
    );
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
    if (a.to?.line !== b.to?.line) return false;
    if (a.outside || b.outside) return a.outside === b.outside;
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
    const sections = l.kind === 'own' ? ownSections(l.piece) : [];
    return { result: { ...result, sections }, widthMm, heightMm, depthMm };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [what, l?.id]);
}

export const lineTitle = (l: B2bLine): string =>
  l.kind === 'goods'
    ? (outsideOf(l)?.name ?? l.name) || 'Nomsiz mahsulot'
    : l.kind === 'own'
      ? ownName(l.piece.model)
      : modelName(currentTemplate(l.templateId)!, 'uz');

/** the name of our own material or hardware */
export const ourName = (id: string): string =>
  B2B_HARDWARE.some((h) => h.id === id) ? ownName(id) : priceName(id);

/** its own part again in the place of a 1C item (one item may stand for several of ours) */
export function withoutSwap(l: B2bLine, own: string): B2bLine {
  if (l.kind === 'goods') return l;
  const key = l.swap[own]?.key;
  return {
    ...l,
    swap: Object.fromEntries(Object.entries(l.swap).filter(([, p]) => p.key !== key)),
  };
}
