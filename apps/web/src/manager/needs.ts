import { isTrialWork, type PriceList } from '@dafna/engine';
import type { CatalogDraft } from './model';
import { isOutside } from './outside';
import { priceName } from './PriceAlerts';
import { isReal, priceOf, pricedParts, sourceOfPart, type Part } from './realPrices';

/**
 * ADR-060 (founder 2026-12-30: only linking the materials and entering the fittings on /manager
 * may be left to do): what still has to be typed before the site and B2B count right, where it is
 * typed, and what its absence does until then.
 */
export interface Need {
  id: string;
  title: string;
  /** what is missing, by name */
  names: string[];
  effect: string;
  section: 'materials' | 'hardware' | 'outside' | 'services' | 'profit';
  /** the site's customers are not touched by it */
  b2bOnly?: boolean;
}

/** `money` = this person sees the work's prices and the percents (ADR-031) */
export function readiness(
  list: PriceList,
  draft: Pick<CatalogDraft, 'offList' | 'materials'>,
  money: boolean,
): Need[] {
  const nameOf = (id: string) =>
    list.services?.find((s) => s.id === id)?.name ??
    draft.materials.find((m) => m.id === id)?.name ??
    priceName(id);
  const parts = pricedParts().filter((p) => !draft.offList?.includes(p.id));
  // linked, but the last refresh brought no price for it: the one we have may be an old one
  const sync = list.erpSync;
  const silent = new Set(
    [
      ...(sync?.notFound ?? []),
      ...(sync?.noPrice ?? []),
      ...(sync?.currency ?? []),
      ...(sync?.ambiguous ?? []),
    ].filter((id) => list.erpCodes?.[id] && list.confirmed?.[id] === undefined),
  );
  // these wait for a yes or no, not for a price
  const held = (sync?.held ?? []).filter((h) => !draft.offList?.includes(h.id));
  const asked = new Set(held.map((h) => h.id));
  const waiting = parts.filter(
    (p) =>
      !silent.has(p.id) &&
      !asked.has(p.id) &&
      !isOutside(p, list) &&
      !isReal(sourceOfPart(p, list)),
  );
  // ADR-058 update 5: what 1C does not have is priced on its own page
  const outside = parts.filter((p) => isOutside(p, list) && !isReal(sourceOfPart(p, list)));
  const names = (
    kinds: Part['kind'][],
    b2bOnly: boolean,
    more: (p: Part) => boolean = () => true,
  ) =>
    waiting
      .filter((p) => kinds.includes(p.kind) && !!p.b2bOnly === b2bOnly && more(p))
      .map((p) => nameOf(p.id));
  const work = (list.services ?? []).filter((s) => s.basis !== 'manual_m');
  const named = (xs: typeof work) => xs.map((s) => s.name || 'nomsiz xizmat');
  const silentOf = (kinds: Part['kind'][]) => {
    const quiet = parts.filter((p) => silent.has(p.id) && kinds.includes(p.kind));
    return { names: quiet.map((p) => nameOf(p.id)), b2bOnly: quiet.every((p) => p.b2bOnly) };
  };
  const TRIAL = "Mijoz hozir taxminiy (sinov) narxdagi summani ko'radi.";
  const SILENT =
    "Eski narxi turibdi. 1C tovarini qaytadan tanlang yoki 1C kodini o'chirib, narxini yozing.";
  const needs: Need[] = [
    {
      id: 'held',
      title: "1C da narxi keskin o'zgarganlar",
      names: held.map((h) => nameOf(h.id)),
      effect: 'Eski narxi turibdi. Sahifa tepasidagi «Qabul qilish»ni bosing, keyin saqlang.',
      section: 'materials',
    },
    {
      id: 'boards',
      title: 'Saytdagi plitalarning narxi',
      names: names(['board'], false),
      effect: TRIAL,
      section: 'materials',
    },
    {
      id: 'edge',
      title: 'Kromka narxi',
      names: names(['edge'], false),
      effect: TRIAL,
      section: 'materials',
    },
    {
      id: 'hardware',
      title: 'Saytdagi furnitura narxi',
      names: names(['hardware'], false),
      effect: TRIAL,
      section: 'hardware',
    },
    {
      id: 'outside',
      title: "1C'da yo'q tovarlarning narxi",
      names: outside.map((p) => nameOf(p.id)),
      effect: outside.every((p) => p.b2bOnly) ? 'B2B mebelining tannarxi taxminiy chiqadi.' : TRIAL,
      section: 'outside',
      b2bOnly: outside.every((p) => p.b2bOnly),
    },
    {
      id: 'silent-boards',
      title: '1C dan narxi kelmagan plitalar',
      ...silentOf(['board', 'edge']),
      effect: SILENT,
      section: 'materials',
    },
    {
      id: 'silent-hardware',
      title: '1C dan narxi kelmagan furnitura',
      ...silentOf(['hardware']),
      effect: SILENT,
      section: 'hardware',
    },
  ];
  if (money)
    needs.push(
      {
        id: 'work-none',
        title: 'Narxi 0 turgan ishlar',
        names: named(work.filter((s) => s.price <= 0)),
        effect:
          "Saytdagi narxga qo'shilmayapti, B2B taklifida esa narx chiqmaydi. Bunday ish bo'lmasa, uni ro'yxatdan o'chiring.",
        section: 'services',
      },
      {
        id: 'work-trial',
        title: 'Sinov narxidagi ishlar',
        names: named(work.filter((s) => isTrialWork(s, list))),
        effect: "Haqiqiy narxini yozing. Shu narx to'g'ri bo'lsa, «Narx to'g'ri»ni bosing.",
        section: 'services',
      },
      {
        id: 'b2b-markup',
        title: 'B2B ustama foizi',
        names: list.b2bMarkupPct === undefined ? ['kiritilmagan'] : [],
        effect: 'B2B taklifida mijoz narxi chiqmaydi.',
        section: 'profit',
        b2bOnly: true,
      },
    );
  needs.push(
    {
      id: 'b2b-hardware-none',
      title: "B2B mebelining narxi yo'q qismlari",
      names: names(['hardware'], true, (p) => priceOf(p, list) <= 0),
      effect: 'Shunday qism bor mebelga B2B taklifida narx chiqmaydi.',
      section: 'hardware',
      b2bOnly: true,
    },
    {
      id: 'b2b-hardware',
      title: 'B2B mebelining sinov narxidagi qismlari',
      names: names(['hardware'], true, (p) => priceOf(p, list) > 0),
      effect: 'Shunday qism bor mebelning tannarxi taxminiy chiqadi.',
      section: 'hardware',
      b2bOnly: true,
    },
    {
      id: 'b2b-boards',
      title: 'Faqat B2B ishlatadigan plitalar',
      names: names(['board'], true),
      effect:
        "Shu plita tanlangan mebelning tannarxi taxminiy chiqadi. Ishlatilmaydiganini ro'yxatdan chiqarib qo'ysa bo'ladi.",
      section: 'materials',
      b2bOnly: true,
    },
  );
  if (money)
    needs.push({
      id: 'offer-info',
      title: 'B2B taklifidagi telefon va shartlar',
      names: Object.keys(list.offerInfo ?? {}).length === 0 ? ['kiritilmagan'] : [],
      effect: "Taklif PDF fayli chiqadi, lekin unda Dafnaning telefoni va to'lov sharti bo'lmaydi.",
      section: 'profit',
      b2bOnly: true,
    });
  return needs.filter((n) => n.names.length > 0);
}

/** how many things wait on each page, for the menu */
export const needsBySection = (needs: Need[]): Partial<Record<Need['section'], number>> => {
  const by: Partial<Record<Need['section'], number>> = {};
  for (const n of needs) by[n.section] = (by[n.section] ?? 0) + n.names.length;
  return by;
};
