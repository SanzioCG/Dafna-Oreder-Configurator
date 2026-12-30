import { allMaterials, collectionDecors, extensionHardware, KASHEMIR_BOARD } from '@dafna/engine';
import { useI18n } from '../i18n/I18n';
import { kindOf } from '../state/models';
import type { Configurator } from '../state/useConfigurator';
import { liftFrameOf, liftRangeOf } from '../viewer/liftMotion';
import {
  addedFittings,
  modelHangers,
  modelMechanisms,
  type MechanismKind,
} from '../viewer/mechanisms';
import { HangerPicture } from './HangerPicture';
import { MaterialSwatch } from './MaterialSwatch';
import { LiftCard } from './LiftCard';
import { MechPhoto } from './MechPhoto';

/**
 * Founder 2026-12-01: "Mexanizmlar" of a collection model - its own hinges and slides as the
 * Bazis file has them (Samet), with their count; nothing to choose. The 3D view opens the doors
 * and pulls the drawers out with the mechanisms highlighted; "Yopilishini ko'rish" plays how one
 * closes (soft close or not, from the catalogue).
 */
export function BazisMechanismStep({
  config,
  onDemo,
}: {
  config: Configurator;
  onDemo?: (kind: MechanismKind, brand: string) => void;
}) {
  const { t } = useI18n();
  const mechs = modelMechanisms(config.view.result, config.template);
  // founder 2026-12-05 (Figma B4): the hanger follows the depth - the customer pays for it
  const hangers = modelHangers(config.view.result, config.template);
  // ADR-042: the electric desk's lifting frame
  const lift = liftFrameOf(config.view.result) && liftRangeOf(config.template);
  // ADR-058: what the staff added for the collection, with its photo
  const added = addedFittings(config.view.result, config.template);
  const others = added.filter((a) => a.kind !== 'lift_frame');
  const moving = lift || mechs.length > 0;
  const depthCm = Math.round(Number(config.params.depth ?? 400) / 10);
  return (
    <section
      className="card step-card hardware-card"
      data-step="hardware"
      data-card="hardware"
      data-testid="hardware"
    >
      <div className="card-head">
        <h2>{t('hw.title')}</h2>
        <p className="muted">
          {t(lift ? 'hw.hint.lift' : moving ? 'hw.hint.bazis' : 'hw.hint.added')}
        </p>
      </div>
      {lift && <LiftCard range={lift} added={added.find((a) => a.kind === 'lift_frame')} />}
      {mechs.map((m) => (
        <div className="param" key={m.ref} data-testid={`mech-${m.kind}`}>
          <div className="hw-head">
            <span className="param-label">{t(`hw.bazis.${m.kind}`)}</span>
            {onDemo && (
              <button
                type="button"
                className="btn btn-secondary hw-demo"
                data-testid={`demo-${m.kind}`}
                onClick={() => onDemo(m.kind, m.brand)}
              >
                ▶ {t(`hw.demo.${m.kind}`)}
              </button>
            )}
          </div>
          {/* Figma B4 "Mexanizm / Ixcham karta": picture, name, one line, the count */}
          <div className="mech-card">
            <MechPhoto kind={m.kind} brand={m.brand} item={m.ref} alt={m.name} />
            <span className="option-text">
              <span className="option-title">{m.name}</span>
              {m.softClose && <span className="option-hint">{t('hw.softClose')}</span>}
              {extensionHardware(m.ref)?.info && (
                <span className="option-hint">{extensionHardware(m.ref)!.info}</span>
              )}
              <span className="mech-pill">{t(`hw.bazis.count.${m.kind}`, { count: m.qty })}</span>
            </span>
          </div>
        </div>
      ))}
      {others.map((a) => (
        <div className="param" key={a.ref} data-testid={`mech-${a.kind}`}>
          <div className="hw-head">
            <span className="param-label">{t(`hw.bazis.${a.kind}`)}</span>
          </div>
          <div className="mech-card">
            {a.photoUrl && (
              <span className="mech-photo">
                <img src={a.photoUrl} alt={t(a.name)} loading="lazy" />
              </span>
            )}
            <span className="option-text">
              <span className="option-title">{t(a.name)}</span>
              {a.info && <span className="option-hint">{a.info}</span>}
              <span className="mech-pill">{t('hw.bazis.count.hinge', { count: a.qty })}</span>
            </span>
          </div>
        </div>
      ))}
      {hangers.map((h) => (
        <div className="param" key={h.ref} data-testid={`mech-${h.kind}`}>
          <div className="hw-head">
            <span className="param-label">{t('hw.bazis.hanger')}</span>
          </div>
          <div className="mech-card">
            {h.photoUrl ? (
              <span className="mech-photo">
                <img src={h.photoUrl} alt={h.added?.name ?? ''} loading="lazy" />
              </span>
            ) : (
              <HangerPicture kind={h.kind} />
            )}
            <span className="option-text">
              <span className="option-title">
                {h.added?.name ?? t(`hw.hanger.${h.kind}`, { length: h.lengthMm })}
              </span>
              <span className="option-hint">
                {h.added?.info ?? t(`hw.hanger.${h.kind}.hint`, { depth: depthCm })}
              </span>
              {/* a pull-out hanger: how many; a rail: its length (cut to the compartment) */}
              <span className="mech-pill">
                {h.kind === 'rail'
                  ? `${h.count > 1 ? `${h.count} × ` : ''}${t('hw.hanger.length', {
                      length: Math.round(h.lengthMm / 10),
                    })}`
                  : t('hw.bazis.count.hinge', { count: h.count })}
              </span>
            </span>
          </div>
        </div>
      ))}
    </section>
  );
}

/**
 * ADR-025 step 2 "Rang" of a collection model: founder 2026-12-01, the collection's decors
 * (MODEST: Kashemir as drawn, white, Sonoma oak, anthracite) as swatches; every 16 mm
 * board of the model takes the chosen one.
 */
export function BazisColorStep({ config }: { config: Configurator }) {
  const { t } = useI18n();
  // ADR-042: the electric desk - the top's decor and the steel frame's colour
  const frame = config.template.parameters.find((p) => p.key === 'frameColor');
  const label = t(frame ? 'param.topMaterial' : 'param.decor');
  const options = collectionDecors(config.template, allMaterials);
  const value = String(config.params.decor ?? KASHEMIR_BOARD);
  return (
    <section className="card step-card" data-step="color" data-card="color">
      <div className="card-head">
        <h2>{t(`step.color.title.${kindOf(config.template)}`)}</h2>
        <p className="muted">
          {t('step.color.hint.bazis', { name: config.template.bazis!.family })}
        </p>
      </div>
      <div className="param" data-param="decor">
        {/* the only choice of the step: its title has said it */}
        {frame && <span className="param-label">{label}</span>}
        <MaterialSwatch
          options={options}
          value={value}
          corpusValue={value}
          mode="customer"
          label={label}
          onChange={(id) => config.setParam('decor', id)}
        />
      </div>
      {frame && (
        <div className="param" data-param="frameColor">
          <span className="param-label">{t('param.frameColor')}</span>
          <MaterialSwatch
            options={frame.options ?? []}
            value={String(config.params.frameColor ?? frame.default)}
            corpusValue={value}
            mode="customer"
            label={t('param.frameColor')}
            onChange={(id) => config.setParam('frameColor', id)}
          />
        </div>
      )}
    </section>
  );
}
