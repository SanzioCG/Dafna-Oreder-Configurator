import {
  FAMILY_MODELS,
  allMaterials,
  getMaterial,
  hardwareV1,
  textureFor,
  type PriceList,
} from '@dafna/engine';
import { translate } from '../i18n/I18n';
import { HW_KIND, type CatalogDraft, type ProjectDraft } from './model';
import { itemName } from './outside';
import { isReal, sourceOfPart } from './realPrices';

/** ADR-057: what a collection being prepared still needs before it can be sold on the site. */
export interface Need {
  key: 'files' | 'photos' | 'decors' | 'hardware' | 'prices' | 'pictures' | 'model';
  label: string;
  done: boolean;
  /** what exactly is missing, or what is there */
  detail: string;
  /** false = our own work, the staff only wait for it */
  staff: boolean;
}

export const boardName = (id: string, draft: CatalogDraft): string => {
  const own = draft.materials.find((m) => m.id === id);
  const m = own ? undefined : getMaterial(allMaterials, id);
  return own ? own.name : m ? translate('uz', m.decorName) : id;
};

/** the collection stands on the site: its models are built */
const isLive = (name: string) =>
  FAMILY_MODELS.some((m) => m.bazis!.family.toLowerCase() === name.trim().toLowerCase());

/** a long list is cut: the page shows the rest once these are done */
const names = (all: string[]) =>
  all.slice(0, 5).join(', ') + (all.length > 5 ? ` va yana ${all.length - 5} ta` : '');

export function needsOf(p: ProjectDraft, list: PriceList, draft: CatalogDraft): Need[] {
  const unpriced = [
    ...p.decors
      .filter((id) => !isReal(sourceOfPart({ id, kind: 'board' }, list)))
      .map((id) => boardName(id, draft)),
    ...p.hardware
      .filter((id) => !isReal(sourceOfPart({ id, kind: 'hardware' }, list)))
      .map(itemName),
  ];
  const bare = [
    ...p.decors
      .filter((id) => !draft.textures?.[id] && !textureFor(id))
      .map((id) => boardName(id, draft)),
    // a built-in fitting has its drawing; one the staff added has only its photo
    ...draft.hardware
      .filter((h) => h.id && p.hardware.includes(h.id) && !h.photoUrl)
      .map((h) => `${h.brand} ${h.model}`),
  ];
  const chosen = p.decors.length + p.hardware.length > 0;
  const live = isLive(p.name);
  const need = (
    key: Need['key'],
    label: string,
    done: boolean,
    detail: string,
    staff = true,
  ): Need => ({ key, label, done, detail, staff });
  return [
    need(
      'files',
      'Bazis fayllari',
      p.files.length > 0,
      p.files.length ? `${p.files.length} ta fayl` : 'Har model uchun .b3d faylni yuklang',
    ),
    need(
      'photos',
      'Kolleksiya rasmlari',
      p.photos.length > 0,
      p.photos.length ? `${p.photos.length} ta rasm` : 'Kamida bitta rasm yuklang',
    ),
    need(
      'decors',
      'Plitalar (ranglar)',
      p.decors.length > 0,
      p.decors.length ? `${p.decors.length} ta rang` : 'Qaysi ranglarda sotilishini tanlang',
    ),
    need(
      'hardware',
      'Furnitura',
      p.hardware.length > 0,
      p.hardware.length
        ? `${p.hardware.length} ta`
        : 'Petlya, oyoqcha, tutqich va boshqasini tanlang',
    ),
    need(
      'prices',
      'Narxlar',
      chosen && unpriced.length === 0,
      !chosen
        ? 'Avval plita va furniturani tanlang'
        : unpriced.length
          ? `Haqiqiy narxi yo'q: ${names(unpriced)}`
          : 'Hammasining narxi bor',
    ),
    need(
      'pictures',
      'Plita va furnitura rasmlari',
      chosen && bare.length === 0,
      !chosen
        ? 'Avval plita va furniturani tanlang'
        : bare.length
          ? `Rasmi yo'q: ${names(bare)}`
          : 'Hammasining rasmi bor',
    ),
    need(
      'model',
      'Konfigurator modeli',
      live,
      live ? 'Saytda bor' : "Bazis faylidan dasturchi yasaydi, o'zi avtomatik chiqmaydi",
      false,
    ),
  ];
}

/** the collections the staff still have something to fill in for */
export const projectsToFill = (list: PriceList, draft: CatalogDraft) =>
  (draft.projects ?? [])
    .filter((p) => !p.closed)
    .map((p) => ({
      name: p.name,
      missing: needsOf(p, list, draft).filter((n) => n.staff && !n.done),
    }))
    .filter((p) => p.missing.length > 0);

export const kindName = (kind: string) => HW_KIND[kind] ?? kind;

/** the fittings a new collection may be made with, by what they are */
export function fittingChoice(): { kind: string; items: { id: string; name: string }[] }[] {
  const by = new Map<string, { id: string; name: string }[]>();
  for (const i of hardwareV1.items) {
    if (i.use === 'production' || i.use === 'legacy') continue;
    by.set(i.kind, [...(by.get(i.kind) ?? []), { id: i.id, name: itemName(i.id) }]);
  }
  return [...by].map(([kind, items]) => ({ kind, items }));
}

/** the boards on sale: the built-in ones and those the staff added */
export const boardChoice = (draft: CatalogDraft): { id: string; name: string }[] => [
  ...allMaterials.materials
    .filter((m) => m.customerVisible && m.kind !== 'hdf')
    .map((m) => ({
      id: m.id,
      name: `${translate('uz', m.decorName)}${m.code ? ` (${m.code})` : ''} · ${m.thicknessMm} mm`,
    })),
  ...draft.materials.flatMap((m) =>
    m.id && m.visible ? [{ id: m.id, name: `${m.name} · ${m.thicknessMm} mm` }] : [],
  ),
];
