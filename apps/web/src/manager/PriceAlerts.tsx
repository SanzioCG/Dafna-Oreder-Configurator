import {
  DEMO_BOARD_TOTALS,
  allMaterials,
  collectionHardware,
  getMaterial,
  hardwareV1,
  hasOwnBoardPrice,
  priceListDemo,
  type HeldPrice,
  type PriceList,
} from '@dafna/engine';
import { translate } from '../i18n/translate';
import { Button } from '../ui/Button';
import { B2B_PART, EDGE_BAND_KEY, HW_KIND, money } from './model';
import { offeredModels, usedBoards } from './sameBoard';

/** a board's / hardware item's / the edge band's name as the office reads it */
export function priceName(id: string): string {
  if (id === EDGE_BAND_KEY) return 'Kromka (1 metr)';
  if (B2B_PART[id]) return B2B_PART[id];
  const hw = hardwareV1.items.find((i) => i.id === id);
  if (hw?.kind === 'lift_frame') return translate('uz', 'hw.lift.name');
  if (hw) {
    const name = translate('uz', hw.nameKey);
    // most names stand in the catalogue as they are; one the site never words (hw.rail_…): its kind
    return name.startsWith('hw.') ? (HW_KIND[hw.kind] ?? id) : name;
  }
  const m = getMaterial(allMaterials, id);
  if (!m) return id;
  const name = `${translate('uz', m.decorName)} ${m.thicknessMm} mm`;
  // two boards of one name (Kashemir 5981 / 01901): the supplier's number from the id
  const no = m.code ?? /_(\d{4,5})_/.exec(id)?.[1];
  return no ? `${name} (${no})` : name;
}

/** ADR-045: boards the site offers that have no price: a customer who picks one sees no price */
export const unpricedBoards = (list: PriceList): string[] =>
  [...usedBoards()].filter((id) => !hasOwnBoardPrice(id, list));

/**
 * ADR-045: hardware of the site's models still at the demo list's price and in no 1C link: it may
 * never have been entered (a saved list takes the demo price of what it does not name)
 */
export function demoHardware(list: PriceList): string[] {
  const ids = new Set<string>();
  for (const t of offeredModels())
    for (const s of t.bazis!.sizes)
      for (const h of collectionHardware(t, s.hardware)) {
        const item = hardwareV1.items.find((i) => i.id === h.ref);
        if (item && item.use !== 'production') ids.add(h.ref);
      }
  return [...ids].filter(
    (id) => !list.erpCodes?.[id] && list.hardware[id] === priceListDemo.hardware[id],
  );
}

/**
 * ADR-045: what needs the manager before customers see a right price - on top of the catalogue
 * pages: the 1C prices that jumped (each is taken only by "Qabul qilish", then "Saqlash"), the
 * boards without a price and the hardware still at the demo price.
 */
export function PriceAlerts({
  list,
  held,
  heldOnly = false,
  onAccept,
}: {
  list: PriceList;
  held: HeldPrice[];
  /** the page shows the rest itself */
  heldOnly?: boolean;
  /** undefined = this person may not accept (ADR-031 update: an assistant) */
  onAccept?: (h: HeldPrice[]) => void;
}) {
  const boards = heldOnly ? [] : unpricedBoards(list);
  const hardware = heldOnly ? [] : demoHardware(list);
  const nameOf = (id: string) => list.services?.find((s) => s.id === id)?.name ?? priceName(id);
  if (held.length + boards.length + hardware.length === 0) return null;
  return (
    <div className="mgr-card mgr-alerts" data-testid="mgr-price-alerts">
      {held.length > 0 && (
        <div data-testid="mgr-held">
          <h3>1C dagi narx keskin o&apos;zgargan</h3>
          <p className="mgr-note">
            Bu narxlar saytga olinmadi, eskisi turibdi.{' '}
            {onAccept
              ? "To'g'ri bo'lsa «Qabul qilish», keyin «Saqlash»ni bosing."
              : 'Menejer tasdiqlashi kerak.'}
          </p>
          <ul>
            {held.map((h) => (
              <li key={h.id}>
                <span>
                  {nameOf(h.id)}: {h.from > 0 ? money(h.from) : '—'} →{' '}
                  <strong>{money(h.to)} so&apos;m</strong>
                </span>
                {onAccept && (
                  <Button variant="secondary" onClick={() => onAccept([h])}>
                    Qabul qilish
                  </Button>
                )}
              </li>
            ))}
          </ul>
        </div>
      )}
      {boards.length > 0 && (
        <p className="mgr-warn-text" data-testid="mgr-unpriced">
          Narxi kiritilmagan plitalar: {boards.map(priceName).join(', ')}.{' '}
          {DEMO_BOARD_TOTALS
            ? "Mijoz shu plitali mebelning sinov narxidagi summasini ko'radi."
            : "Mijoz shu plitali mebelda summa o'rniga «Narxni menejer aytadi» yozuvini ko'radi."}
        </p>
      )}
      {hardware.length > 0 && (
        <p className="mgr-note" data-testid="mgr-demo-hw">
          Sinov narxida turgan furnitura (tekshiring): {hardware.map(priceName).join(', ')}.
        </p>
      )}
    </div>
  );
}
