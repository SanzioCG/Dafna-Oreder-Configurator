import {
  allMaterials,
  collectionDecors,
  decorThickness,
  generate,
  getMaterial,
  type Template,
} from '@dafna/engine';
import { PRODUCTS, modelsOf } from '../state/models';

/**
 * User 2026-12-23: "bir nomdagilar faqat bitta bo'ladi" - a decor is in the office's lists once.
 * The same decor in another thickness is another board (a model may be drawn in it).
 */

/** what a 1C name says besides the decor: the board, its maker, the finish */
const NOISE =
  /^(лдсп|лмдф|лхдф|дсп|мдф|хдф|двп|ультрадекор|кроношпан|кроноспан|кроностар|эггер|кастамону|старвуд|деконекст|самарканд|уфа|мм|кв|м)$/;
/** Latin letters typed for Cyrillic ones inside a Russian word ("Cонома") */
const LOOKALIKE: Record<string, string> = {
  a: 'а',
  c: 'с',
  e: 'е',
  k: 'к',
  m: 'м',
  o: 'о',
  p: 'р',
  t: 'т',
  x: 'х',
};

/** "ЛДСП Ультрадекор 4,575 Кашемир 16мм" and "Кашемир" -> "кашемир"; '' = no decor in the name */
export const decorKey = (name: string): string =>
  name
    .toLowerCase()
    .replace(/ё/g, 'е')
    .split(/[^a-zа-я]+/)
    .filter((w) => /[а-я]/.test(w))
    .map((w) => w.replace(/[acekmoptx]/g, (l) => LOOKALIKE[l]!))
    .filter((w) => !NOISE.test(w))
    .join(' ');

export interface NamedBoard {
  name: string;
  thicknessMm: number;
}
export const sameBoard = (a: NamedBoard, b: NamedBoard): boolean =>
  a.thicknessMm === b.thicknessMm &&
  decorKey(a.name) !== '' &&
  decorKey(a.name) === decorKey(b.name);

/** the models the site sells (a model built but not offered yet needs no boards) */
export const offeredModels = (): Template[] => PRODUCTS.flatMap(modelsOf);

/**
 * Every board the sold models are made of or offered in; `collections`: as edited on the page
 * (not saved yet), else the saved ones.
 */
export const usedBoards = (collections?: Collections): Set<string> =>
  new Set(boardPlaces(collections).keys());

type Collections = Record<string, { decors?: string[] }>;

/** where each of them stands: a colour of a collection, or a part its models are drawn in */
export function boardPlaces(collections?: Collections): Map<string, Set<string>> {
  const places = new Map<string, Set<string>>();
  const put = (id: string, place: string) =>
    places.set(id, (places.get(id) ?? new Set()).add(place));
  for (const t of offeredModels()) {
    const saved = collectionDecors(t, allMaterials);
    const mm = decorThickness(t);
    const edited = collections?.[t.bazis!.family]?.decors?.filter(
      (id) => getMaterial(allMaterials, id)?.thicknessMm === mm,
    );
    for (const id of edited?.length ? edited : saved) put(id, `${t.bazis!.family} ranglari`);
    // the boards no decor replaces: the back, the drawer bottoms, CYBER's green fronts; drawn in
    // two decors, what follows the decor is told from what stays
    for (const decor of saved.slice(0, 2))
      for (const p of generate(t, { decor }).panels)
        if (p.role !== 'frame' && p.material !== decor)
          put(p.material, `${t.bazis!.family} modellari`);
  }
  return places;
}
