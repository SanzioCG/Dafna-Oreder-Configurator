import {
  allMaterials,
  getMaterial,
  hardwareV1,
  type HeldPrice,
  type PriceList,
} from '@dafna/engine';
import { translate } from '../i18n/translate';
import { Button } from '../ui/Button';
import { B2B_PART, EDGE_BAND_KEY, HW_KIND, money } from './model';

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

/**
 * ADR-045: the 1C prices that jumped, on top of the catalogue pages: each is taken only by "Qabul
 * qilish", then "Saqlash". What has no real price yet is on "Bosh sahifa" (Readiness.tsx).
 */
export function PriceAlerts({
  list,
  held,
  onAccept,
}: {
  list: PriceList;
  held: HeldPrice[];
  /** undefined = this person may not accept (ADR-031 update: an assistant) */
  onAccept?: (h: HeldPrice[]) => void;
}) {
  const nameOf = (id: string) => list.services?.find((s) => s.id === id)?.name ?? priceName(id);
  if (held.length === 0) return null;
  return (
    <div className="mgr-card mgr-alerts" data-testid="mgr-price-alerts">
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
    </div>
  );
}
