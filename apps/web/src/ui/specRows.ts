import type { GenerateResult, Params, Template } from '@dafna/engine';
import { summarizeResult } from '../lead/summary';
import { translate, type Lang } from '../i18n/translate';
import { isBazis } from '../state/models';
import { liftFrameOf } from '../viewer/liftMotion';
import { addedFittings, modelHangers, modelMechanisms } from '../viewer/mechanisms';

/**
 * A configuration as the customer reads it: [label, value] rows (model, size, decors, what is
 * inside, mechanisms). The review's table and the side-by-side comparison show the same rows.
 */
export function specRows(
  params: Params,
  result: GenerateResult,
  lang: Lang,
  template: Template,
): [string, string][] {
  const t = (key: string, values?: Record<string, string | number>) => translate(lang, key, values);
  const summary = summarizeResult(params, result, lang, template);
  const product = template.templateId;
  const bazis = isBazis(template);
  // the two decors are named per product (as in the summary line)
  const [mainLabel, secondLabel] =
    product === 'desk'
      ? [
          t('present.top'),
          // the legs' decor or the lift frame's colour (never the legs row's word: "Опоры" twice)
          t(params.legs === 'metal_lift' ? 'param.frameColor' : 'param.legMaterial'),
        ]
      : product === 'pedestal'
        ? [t('present.corpus'), t('present.front')]
        : [t('present.corpus'), t('present.door')];
  const sectionsLabel =
    product === 'desk'
      ? t('param.legs')
      : product === 'pedestal'
        ? t('param.layout')
        : t('summary.sectionsRow');
  // ADR-025: a collection model - the model, its size, its decor (founder 2026-12-01: and its
  // own mechanisms, "Samet Master 18 mm — 4 ta · Camet SO Class — 1 juft")
  const added = bazis ? addedFittings(result, template) : [];
  const mechs = bazis
    ? modelMechanisms(result, template)
        .map((m) => `${m.name} — ${t(`hw.bazis.count.${m.kind}`, { count: m.qty })}`)
        // founder 2026-12-05 (Figma B4): and the hanger the price includes
        .concat(
          modelHangers(result, template).map(
            (h) =>
              `${h.added?.name ?? t(`hw.hanger.${h.kind}`, { length: h.lengthMm })} — ${t('hw.bazis.count.hinge', { count: h.count })}`,
          ),
        )
        // ADR-058: and what the staff added for the collection (the frame has its own row)
        .concat(
          added
            .filter((a) => a.kind !== 'lift_frame' && !a.drawn)
            .map((a) => `${a.name} — ${t('hw.bazis.count.hinge', { count: a.qty })}`),
        )
        .join(' · ')
    : '';
  return bazis
    ? [
        [t('summary.model'), summary.productName],
        [t('summary.size'), summary.sizeCm],
        // ADR-042: the electric desk's top and its frame's colour
        [t(summary.door ? 'param.topMaterial' : 'param.decor'), summary.corpus],
        ...(summary.door ? ([[t('param.frameColor'), summary.door]] as [string, string][]) : []),
        // founder 2026-12-01: "Polkalar soni: 5" / "Tortmalar soni: 4" where it is a choice
        ...summary.sections
          .split(' · ')
          .filter(Boolean)
          .map((s) => s.split(': ') as [string, string]),
        ...(liftFrameOf(result)
          ? ([
              [
                t('hw.lift.title'),
                added.find((a) => a.kind === 'lift_frame')?.name ?? t('hw.lift.name'),
              ],
            ] as [string, string][])
          : []),
        ...(mechs ? ([[t('summary.mechanisms'), mechs]] as [string, string][]) : []),
      ]
    : [
        [t('summary.size'), summary.sizeCm],
        [mainLabel, summary.corpus],
        ...(summary.door ? ([[secondLabel, summary.door]] as [string, string][]) : []),
        ...(summary.sections ? ([[sectionsLabel, summary.sections]] as [string, string][]) : []),
      ];
}
