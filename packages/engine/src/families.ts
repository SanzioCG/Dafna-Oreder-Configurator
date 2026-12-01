import modestCombinedV1Json from '../templates/bazis/modest-combined.v1.json' with { type: 'json' };
import modestDeskV1Json from '../templates/bazis/modest-desk.v1.json' with { type: 'json' };
import modestOfficeOpenV1Json from '../templates/bazis/modest-office-open.v1.json' with { type: 'json' };
import modestOfficeV1Json from '../templates/bazis/modest-office.v1.json' with { type: 'json' };
import modestPedestal2V1Json from '../templates/bazis/modest-pedestal-2.v1.json' with { type: 'json' };
import modestPedestal3V1Json from '../templates/bazis/modest-pedestal-3.v1.json' with { type: 'json' };
import modestWardrobeV1Json from '../templates/bazis/modest-wardrobe.v1.json' with { type: 'json' };
import modestWorkdesk1V1Json from '../templates/bazis/modest-workdesk-1.v1.json' with { type: 'json' };
import modestWorkdesk2V1Json from '../templates/bazis/modest-workdesk-2.v1.json' with { type: 'json' };
import { PRODUCT_TEMPLATES } from './template.js';
import type { Template } from './types.js';

const t = (json: unknown) => json as Template;

/**
 * ADR-025: every released version of every family model (by templateId, then version). Archived
 * like the other templates: a file is never edited, a change is a new version
 * (tools/bazis/import_family.py writes it).
 */
export const BAZIS_ARCHIVE: Readonly<Record<string, Readonly<Record<string, Template>>>> =
  Object.fromEntries(
    [
      modestDeskV1Json,
      modestWorkdesk1V1Json,
      modestWorkdesk2V1Json,
      modestPedestal3V1Json,
      modestPedestal2V1Json,
      modestWardrobeV1Json,
      modestOfficeV1Json,
      modestOfficeOpenV1Json,
      modestCombinedV1Json,
    ]
      .map(t)
      .map((x) => [x.templateId, { [x.templateVersion]: x }]),
  );

/**
 * ADR-025: the current models of Dafna's families, in the order the site shows them (a family
 * after the one before it; within a family as Dafna listed them).
 */
export const FAMILY_MODELS: readonly Template[] = [
  'modest-desk',
  'modest-workdesk-1',
  'modest-workdesk-2',
  'modest-pedestal-3',
  'modest-pedestal-2',
  'modest-wardrobe',
  'modest-office',
  'modest-office-open',
  'modest-combined',
].map((id) => {
  const versions = BAZIS_ARCHIVE[id]!;
  return versions[Object.keys(versions).sort().at(-1)!]!;
});

/**
 * The current template of a product id: a family model ('modest-desk', …) or one of the
 * parametric products ('wardrobe' | 'pedestal' | 'desk', archived since ADR-025 M-2).
 */
export function currentTemplate(id: string): Template | undefined {
  return FAMILY_MODELS.find((m) => m.templateId === id) ?? PRODUCT_TEMPLATES[id];
}

/** ADR-025: every board a family model is made of (the manager page links them to 1C). */
export const FAMILY_BOARDS: ReadonlySet<string> = new Set(
  FAMILY_MODELS.flatMap((m) => m.bazis!.sizes.flatMap((s) => s.panels.map((p) => p.material))),
);
