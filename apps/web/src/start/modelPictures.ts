import type { ProductId } from '../state/models';

/**
 * Figma B7 (2026-12-05): the designer's vector drawing of each model (Kashemir decor,
 * the same in both themes), served from public/illustrations/models/ (templateId -> its picture).
 * A model without one is drawn from its geometry (ModelThumbnail).
 */
const MODELS = [
  'modest-wardrobe',
  'modest-office',
  'modest-office-open',
  'modest-combined',
  'modest-pedestal-2',
  'modest-pedestal-3',
  'modest-desk',
  'modest-workdesk-1',
  'modest-workdesk-2',
  // CYBER (2026-12-21, ADR-038): same flat style, drawn from the Bazis geometry (white body,
  // smoky green fronts, no handles); the designer may replace them
  'cyber-office',
  'cyber-office-small',
  'cyber-wardrobe',
  'cyber-wardrobe-small',
  'cyber-combined',
  // ADR-042: the three electric desks, in the same flat style
  'tinario-desk-1',
  'tinario-desk-2',
  'tinario-desk-3',
];

export const MODEL_PICTURES: Record<string, string> = Object.fromEntries(
  MODELS.map((id) => [id, `/illustrations/models/${id}.svg`]),
);

/** the website's product rows show a model's picture (Figma: no separate product icons) */
export const PRODUCT_PICTURES: Record<ProductId, string> = {
  wardrobe: MODEL_PICTURES['modest-wardrobe']!,
  pedestal: MODEL_PICTURES['modest-pedestal-3']!,
  desk: MODEL_PICTURES['modest-workdesk-1']!,
};
