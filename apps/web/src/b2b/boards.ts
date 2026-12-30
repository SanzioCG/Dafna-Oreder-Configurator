import {
  allMaterials,
  catalogExtension,
  getMaterial,
  isOffList,
  type Material,
} from '@dafna/engine';
import { translate } from '../i18n/translate';
import { sameBoard, usedBoards } from '../manager/sameBoard';

/**
 * ADR-048, update 2026-12-30 (founder: no trial prices any more): boards of the catalogue for
 * which no item to buy was found in this thickness, so they can never have a real price. B2B does
 * not offer them; a request saved in one still opens in it. Walnut H3710: "bu esa kerak emas"
 * (2026-12-25). Any other board of 1C is put in on the cost panel.
 */
const NOT_TO_BUY: ReadonlySet<string> = new Set([
  'egger_h3710_st12_16',
  'top_walnut_carini_19',
  // the second Кашемир: only 5981 BS is kept (founder 2026-12-23)
  'ldsp_kashemir_01901_16',
  'ldsp_white_moisture_16',
  'egger_w1000_st9_18',
  'egger_u104_st9_16',
  'egger_u707_st9_16',
  'ldsp_aluminium_16',
  'ldsp_red_16',
  'egger_h3860_st9_16',
  'egger_h2033_st10_16',
  'egger_h1199_st12_16',
  'egger_h3700_st10_25',
  'top_oak_wotan_19',
  'top_maple_champagne_19',
  'top_stone_grey_19',
]);

const named = (m: Material) => ({
  name: translate('uz', m.decorName),
  thicknessMm: m.thicknessMm,
});

/**
 * The boards B2B's own furniture is offered in, all of them on "Materiallar". One added on
 * /manager is left out when it is hidden there or repeats the name of another (a name only once,
 * founder 2026-12-23), unless a collection is sold in it.
 */
export const b2bBoards = (): Material[] => {
  // founder 2026-12-30: what is added on /manager reaches B2B too (it is in no catalog file)
  const own = (catalogExtension().materials ?? []).flatMap(
    (m) => getMaterial(allMaterials, m.id) ?? [],
  );
  const all = [...allMaterials.materials, ...own].filter(
    (m) => m.kind === 'ldsp' && !NOT_TO_BUY.has(m.id),
  );
  const added = (m: Material) => m.id.startsWith('x_');
  const sold = usedBoards();
  // founder 2026-12-30: one taken off "Materiallar" is offered no more
  const listed = all.filter((m) => sold.has(m.id) || !isOffList(m.id));
  return listed.filter(
    (m) =>
      !added(m) ||
      sold.has(m.id) ||
      (m.customerVisible && !listed.some((x) => !added(x) && sameBoard(named(x), named(m)))),
  );
};
