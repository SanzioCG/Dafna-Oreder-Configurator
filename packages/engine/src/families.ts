import cyberOfficeV5Json from '../templates/bazis/cyber-office.v5.json' with { type: 'json' };
import cyberOfficeSmallV5Json from '../templates/bazis/cyber-office-small.v5.json' with { type: 'json' };
import cyberWardrobeV4Json from '../templates/bazis/cyber-wardrobe.v4.json' with { type: 'json' };
import cyberWardrobeSmallV4Json from '../templates/bazis/cyber-wardrobe-small.v4.json' with { type: 'json' };
import cyberCombinedV5Json from '../templates/bazis/cyber-combined.v5.json' with { type: 'json' };
import liftDesk1V1Json from '../templates/bazis/tinario-desk-1.v1.json' with { type: 'json' };
import liftDesk2V1Json from '../templates/bazis/tinario-desk-2.v1.json' with { type: 'json' };
import liftDesk3V1Json from '../templates/bazis/tinario-desk-3.v1.json' with { type: 'json' };
import modestCombinedV5Json from '../templates/bazis/modest-combined.v5.json' with { type: 'json' };
import modestDeskV6Json from '../templates/bazis/modest-desk.v6.json' with { type: 'json' };
import modestOfficeOpenV5Json from '../templates/bazis/modest-office-open.v5.json' with { type: 'json' };
import modestOfficeV5Json from '../templates/bazis/modest-office.v5.json' with { type: 'json' };
import modestPedestal2V6Json from '../templates/bazis/modest-pedestal-2.v6.json' with { type: 'json' };
import modestPedestal3V5Json from '../templates/bazis/modest-pedestal-3.v5.json' with { type: 'json' };
import modestWardrobeV5Json from '../templates/bazis/modest-wardrobe.v5.json' with { type: 'json' };
import modestWorkdesk1V5Json from '../templates/bazis/modest-workdesk-1.v5.json' with { type: 'json' };
import modestWorkdesk2V5Json from '../templates/bazis/modest-workdesk-2.v5.json' with { type: 'json' };
import { PRODUCT_TEMPLATES } from './template.js';
import type { Template } from './types.js';

/**
 * ADR-025: the current models of Dafna's families, in the order the site shows them (a family
 * after the one before it; within a family as Dafna listed them). ADR-029: each is the newest
 * version in bazisArchive.ts (a test checks it); a new version is added there and here.
 */
export const FAMILY_MODELS: readonly Template[] = [
  modestDeskV6Json,
  modestWorkdesk1V5Json,
  modestWorkdesk2V5Json,
  modestPedestal3V5Json,
  modestPedestal2V6Json,
  modestWardrobeV5Json,
  modestOfficeV5Json,
  modestOfficeOpenV5Json,
  modestCombinedV5Json,
  // CYBER (2026-12-21): the five cabinets (4.0.0: sizes, body decor, interior; 5.0.0: the rows even at
  // every height), white body + green fronts
  cyberOfficeV5Json,
  cyberOfficeSmallV5Json,
  cyberWardrobeV4Json,
  cyberWardrobeSmallV4Json,
  cyberCombinedV5Json,
  // ADR-042 (2026-12-23): the electric height-adjustable desk, from the founder's pictures
  liftDesk1V1Json,
  liftDesk2V1Json,
  liftDesk3V1Json,
].map((json: unknown) => json as Template);

/**
 * The current template of a product id: a family model ('modest-desk', …) or one of the
 * parametric products ('wardrobe' | 'pedestal' | 'desk', archived since ADR-025 M-2).
 */
export function currentTemplate(id: string): Template | undefined {
  return FAMILY_MODELS.find((m) => m.templateId === id) ?? PRODUCT_TEMPLATES[id];
}

/**
 * ADR-025: every board a family model is made of or offered in (the manager page links them to
 * 1C; a bought metal frame is no board): the drawn boards and, founder 2026-12-01, the decors of the parametric models.
 */
export const FAMILY_BOARDS: ReadonlySet<string> = new Set([
  ...FAMILY_MODELS.flatMap((m) =>
    m.bazis!.sizes.flatMap((s) =>
      s.panels.filter((p) => p.role !== 'frame').map((p) => p.material),
    ),
  ),
  ...FAMILY_MODELS.flatMap((m) =>
    (m.parameters.find((p) => p.key === 'decor')?.options ?? []).map(String),
  ),
]);
