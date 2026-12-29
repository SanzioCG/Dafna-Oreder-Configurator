import {
  useCallback,
  useEffect,
  useMemo,
  useRef,
  useState,
  type PointerEvent,
  type MutableRefObject,
  type ReactNode,
} from 'react';
import { Confetti, type ConfettiHandle } from '../presentation/Confetti';
import { RevealDirector, type RevealEvent, type RevealKind } from '../presentation/reveal';
import { useI18n } from '../i18n/I18n';
import { useTheme } from '../theme/ThemeProvider';
import { ReframeIcon } from '../ui/icons';
import { StatusMessage } from '../ui/StatusMessage';
import type { CameraApi } from './CameraRig';
import type { ViewGeometry } from '../state/useConfigurator';
import type { FrameBox } from './CameraRig';
import type { Mode } from '../mode';
import { DimensionSvg, type DimElements } from './DimensionOverlay';
import {
  buildDimensions,
  dimensionVisibility,
  formatLength,
  formatSize,
  unitSystemFor,
  type V3,
} from './dimensions';
import type { CameraCommand, CameraRequest } from './cameraCommands';
import type { CaptureFn } from './renderCapture';
import { hingesForDoor } from '@dafna/engine';
import { DRAWER_SHOW_PULL, MECH_COLOR, type MechanismDemo, type MechanismView } from './mechanisms';
import { MM, Scene } from './Scene';
import { openParts } from './obstacles';
import type { SectionBox } from './SectionPicker';
import { isLiftDesk, type LiftRange, type LiftShow } from './liftMotion';

interface ViewerProps {
  view: ViewGeometry;
  /** customer / staff (units are mm in both modes since design system V2) */
  mode?: Mode;
  invalid: boolean;
  /** current wizard step: 'interior' opens the doors and enables section picking */
  activeStep?: string;
  /** selected section on the interior step (null elsewhere) */
  selectedSection?: number | null;
  onSelectSection?: (index: number) => void;
  /** increments on every explicit section selection (tab or 3D tap): frames that section */
  selectionSeq?: number;
  /** presentation mode ("Ko'rib chiqish"): the reveal to play; null = configurator */
  presentation?: { kind: RevealKind; runId: number } | null;
  /** discrete reveal events (doors closed, title, done) */
  onRevealEvents?: (events: RevealEvent[]) => void;
  /** stable-state content (summary, confirm / edit), shown as soon as the doors have closed */
  presentationContent?: ReactNode;
  /** filled with a PNG capture of the 3D view (contact screen, D-5) */
  captureRef?: MutableRefObject<CaptureFn | null>;
  /** D-8: "Korpus: … · Eshik: …" / "Stoleshnitsa: … · Oyoq: …" (product summary) */
  summaryColors?: string;
  /** the line under "Ajoyib tanlov!" for this product (the wardrobe's when absent) */
  presentSubtitle?: string;
  /** ADR-051: the shared model page: two buttons (doors, dimensions), no lines until asked */
  simple?: boolean;
  /** hidden behind the comparison: draws nothing */
  paused?: boolean;
  /** D-10: chosen mechanism brands and the closing demo to play ("Ko'rish") */
  mechanism?: {
    hingeBrand: string;
    slideBrand: string;
    demo: MechanismDemo | null;
    /** ADR-025: a collection model's hinges per leaf (its Bazis file) */
    hingesPerDoor?: number | null;
    /** ADR-042: an electric desk's height range */
    liftRange?: LiftRange | null;
    /** no motion of its own in the presentation (prefers-reduced-motion) */
    still?: boolean;
  };
}

interface RevealUi {
  running: boolean;
  title: boolean;
  doorsClosed: boolean;
}

const REVEAL_IDLE: RevealUi = { running: false, title: false, doorsClosed: false };
/** the website on a computer (2026-12-05): a mouse and a wheel, not fingers */
const FINE_POINTER =
  typeof window !== 'undefined' &&
  typeof window.matchMedia === 'function' &&
  window.matchMedia('(hover: hover) and (pointer: fine)').matches;

/**
 * Detects a double tap (touch or mouse) without interfering with orbit gestures, and tracks
 * whether a pointer is down on the 3D zone (`pointerDown`): camera moves wait for release.
 */
function useDoubleTap(onDoubleTap: () => void, pointerDown: { current: boolean }) {
  const down = useRef<{ x: number; y: number; t: number } | null>(null);
  const lastTap = useRef<{ x: number; y: number; t: number } | null>(null);
  const active = useRef(0);
  const sync = () => {
    pointerDown.current = active.current > 0;
  };
  return {
    onPointerDown: (e: PointerEvent) => {
      active.current += 1;
      sync();
      down.current = active.current === 1 ? { x: e.clientX, y: e.clientY, t: e.timeStamp } : null;
    },
    onPointerUp: (e: PointerEvent) => {
      active.current = Math.max(0, active.current - 1);
      sync();
      const d = down.current;
      down.current = null;
      if (!d || e.timeStamp - d.t > 300 || Math.hypot(e.clientX - d.x, e.clientY - d.y) > 12) {
        return;
      }
      const tap = { x: e.clientX, y: e.clientY, t: e.timeStamp };
      const prev = lastTap.current;
      if (prev && tap.t - prev.t < 400 && Math.hypot(tap.x - prev.x, tap.y - prev.y) < 40) {
        lastTap.current = null;
        onDoubleTap();
      } else {
        lastTap.current = tap;
      }
    },
    onPointerCancel: () => {
      active.current = Math.max(0, active.current - 1);
      sync();
      down.current = null;
    },
  };
}

/** Root font size / 16: 1 at 1080p, 2 at 4K (see styles.css). Scales pixel line widths. */
function useUiScale(): number {
  const read = () => parseFloat(getComputedStyle(document.documentElement).fontSize) / 16 || 1;
  const [scale, setScale] = useState(read);
  useEffect(() => {
    const onResize = () => setScale(read());
    window.addEventListener('resize', onResize);
    return () => window.removeEventListener('resize', onResize);
  }, []);
  return scale;
}

/** Viewer shell: 3D scene + DOM overlays (dimension labels, buttons, banners). */
export function Viewer({
  view,
  mode = 'customer',
  invalid,
  activeStep = 'size',
  selectedSection = null,
  onSelectSection,
  selectionSeq = 0,
  presentation = null,
  onRevealEvents,
  presentationContent,
  captureRef,
  summaryColors,
  presentSubtitle,
  mechanism,
  paused = false,
  simple = false,
}: ViewerProps) {
  const { t } = useI18n();
  const { theme, logoUrl } = useTheme();
  const presenting = presentation !== null;
  const [resetToken, setResetToken] = useState(0);
  const [doorsOpen, setDoorsOpen] = useState(false);
  const [sizesShown, setSizesShown] = useState(!simple);
  // Interior and mechanisms steps: doors open automatically; leaving restores the previous state.
  const savedDoors = useRef<boolean | null>(null);
  const hardwareStep = activeStep === 'hardware' && !presenting;
  const interior = activeStep === 'interior' || hardwareStep;
  useEffect(() => {
    if (interior && savedDoors.current === null) {
      setDoorsOpen((prev) => {
        savedDoors.current = prev;
        return true;
      });
    } else if (!interior && savedDoors.current !== null) {
      const restore = savedDoors.current;
      savedDoors.current = null;
      setDoorsOpen(restore);
    }
  }, [interior]);
  const reframe = () => setResetToken((n) => n + 1);
  const pointerDown = useRef(false);
  const tap = useDoubleTap(reframe, pointerDown);
  // ADR-044: the "how to turn it" hint goes once the customer has turned it
  const [touched, setTouched] = useState(false);
  const { widthMm: W, heightMm: H, depthMm: D } = view;
  const hasDoors = view.result.panels.some((p) => p.role === 'door');
  const hasDrawers = view.result.panels.some((p) => p.role === 'drawer_front');
  // D-10: the mechanisms step shows hinges / slides; the legend counts them like the BOM
  // ADR-042 (founder 2026-12-23): in the presentation the electric desk goes up and down, one time,
  // when the opening turn is over
  const [director] = useState(() => new RevealDirector());
  const liftSettle = useRef<(() => void) | null>(null);
  const liftRange = mechanism?.liftRange ?? null;
  const liftStill = mechanism?.still ?? false;
  const liftShow = useMemo<LiftShow | null>(
    () =>
      presenting && liftRange && !liftStill
        ? {
            range: liftRange,
            active: () => {
              if (director.wasSkipped || (director.kind !== 'full' && director.kind !== 'short'))
                return false;
              const { phase } = director.sample();
              return phase === 'lift' || phase === 'done';
            },
            settle: liftSettle,
          }
        : null,
    [presenting, liftRange, liftStill, director],
  );
  const mech = useMemo<MechanismView>(
    () => ({
      show: hardwareStep,
      hingeBrand: mechanism?.hingeBrand ?? 'strax',
      slideBrand: mechanism?.slideBrand ?? 'strax',
      demo: mechanism?.demo ?? null,
      hingesPerDoor: mechanism?.hingesPerDoor ?? null,
      liftShow,
    }),
    [
      hardwareStep,
      mechanism?.hingeBrand,
      mechanism?.slideBrand,
      mechanism?.demo,
      mechanism?.hingesPerDoor,
      liftShow,
    ],
  );
  const hingeTotal = view.result.panels
    .filter((p) => p.role === 'door')
    .reduce((n, d) => n + (mech.hingesPerDoor ?? hingesForDoor(d)), 0);
  const slidePairs = view.result.panels.filter((p) => p.role === 'drawer_front').length;

  // ADR-042: in the presentation the electric desk goes up and down - the camera keeps still,
  // framed for its highest position
  const frameH = liftShow ? Math.max(H, liftRange?.maxMm ?? H) : H;

  // World space is metres with the product centred on the origin, standing on the floor (y=0).
  const product = useMemo<FrameBox>(
    () => ({
      min: [(-W / 2) * MM, 0, (-D / 2) * MM],
      max: [(W / 2) * MM, frameH * MM, (D / 2) * MM],
    }),
    [W, frameH, D],
  );
  const extent = useMemo<FrameBox>(
    () => ({
      min: [(-W / 2) * MM, 0, (-D / 2) * MM],
      max: [
        (W / 2) * MM,
        frameH * MM,
        // D-10: pulled-out drawers stick out in front on the mechanisms step
        (D / 2 + (hardwareStep && hasDrawers ? DRAWER_SHOW_PULL * D : 0)) * MM,
      ],
    }),
    [W, frameH, D, hardwareStep, hasDrawers],
  );

  const sections = view.result.sections;
  // Dimension values come from the engine output only (result.dimensions / sections).
  // the shared model page writes millimetres, as the drawing it is opened from
  const units = simple ? 'mm' : unitSystemFor(mode);
  const unitLabel = t(units === 'cm' ? 'unit.cm' : 'unit.mm');
  const engineSize = view.result.dimensions ?? { widthMm: W, heightMm: H, depthMm: D };
  const visibility = dimensionVisibility({
    step: activeStep,
    presentation: presenting || !sizesShown,
    hasDoors,
    doorsOpen,
  });
  const dims = useMemo(
    () =>
      buildDimensions(engineSize, sections, (mm) => formatLength(mm, units, unitLabel), visibility),
    // eslint-disable-next-line react-hooks/exhaustive-deps -- primitive deps below
    [
      engineSize.widthMm,
      engineSize.heightMm,
      engineSize.depthMm,
      sections,
      units,
      unitLabel,
      visibility.primary,
      visibility.secondary,
    ],
  );
  // wardrobe turn angle during the presentation (radians, written in the render loop)
  const turn = useRef(0);
  // product mm -> world metres (same transform as the product group in <Scene>, including the
  // turntable rotation around the vertical axis through the product centre)
  const toWorld = useMemo(
    () =>
      (p: V3): V3 => {
        const x = (p[0] - W / 2) * MM;
        const z = (p[2] - D / 2) * MM;
        const a = turn.current;
        if (a === 0) return [x, p[1] * MM, z];
        const c = Math.cos(a);
        const s = Math.sin(a);
        return [x * c + z * s, p[1] * MM, -x * s + z * c];
      },
    [W, D],
  );
  const toProduct = useMemo(
    () =>
      (p: V3): V3 => [p[0] / MM + W / 2, p[1] / MM, p[2] / MM + D / 2],
    [W, D],
  );
  const obstacles = useMemo(
    () => openParts(view.result.panels, { doors: hasDoors && doorsOpen, drawers: hardwareStep }, D),
    [view.result.panels, hasDoors, doorsOpen, hardwareStep, D],
  );
  const dimRegistry = useRef(new Map<string, DimElements>());
  const uiScale = useUiScale();
  const remPx = uiScale * 16;

  // section inner boxes (mm) for picking / highlighting on the interior step
  const sectionBoxes = useMemo<SectionBox[]>(() => {
    const dimsInfo = view.result.dimensions;
    const t = view.result.panels.find((p) => p.id === 'side-left')?.thicknessMm ?? 16;
    if (!dimsInfo) return [];
    const z0 = dimsInfo.backThicknessMm;
    return sections.map((s) => ({
      index: s.index,
      x0: s.xStartMm,
      x1: s.xStartMm + s.innerWidthMm,
      y0: dimsInfo.plinthHeightMm + t,
      y1: H - t,
      z0,
      z1: z0 + dimsInfo.carcassDepthMm,
    }));
  }, [view.result.dimensions, view.result.panels, sections, H]);

  // ---- smart camera: explicit selections only ----
  const picking = activeStep === 'interior' || activeStep === 'doors';
  const [cameraCommand, setCameraCommand] = useState<CameraCommand | null>(null);
  const commandSeq = useRef(0);
  const issue = (c: CameraRequest) => {
    commandSeq.current += 1;
    setCameraCommand({ ...c, seq: commandSeq.current });
  };
  // dimensions / colours steps: full-model view (on entering the step, not on first render)
  const prevStep = useRef(activeStep);
  useEffect(() => {
    if (prevStep.current === activeStep) return;
    prevStep.current = activeStep;
    if (activeStep === 'size' || activeStep === 'color' || activeStep === 'hardware') {
      issue({ kind: 'model' });
    }
  }, [activeStep]);
  // a section picked (tab or 3D tap): frame it (interior) or its door(s) (doors step)
  const lastSelectionSeq = useRef(selectionSeq);
  useEffect(() => {
    if (lastSelectionSeq.current === selectionSeq) return;
    lastSelectionSeq.current = selectionSeq;
    const b = sectionBoxes.find((s) => s.index === selectedSection);
    if (!b || !picking) return;
    const t = view.result.panels.find((p) => p.id === 'side-left')?.thicknessMm ?? 16;
    const doorsStep = activeStep === 'doors';
    const mm: [number, number, number, number, number, number] = doorsStep
      ? [b.x0 - t / 2, b.x1 + t / 2, b.y0 - t, b.y1 + t, D - 30, D]
      : [b.x0, b.x1, b.y0, b.y1, b.z0, D];
    const box: FrameBox = {
      min: [(mm[0] - W / 2) * MM, mm[2] * MM, (mm[4] - D / 2) * MM],
      max: [(mm[1] - W / 2) * MM, mm[3] * MM, (mm[5] - D / 2) * MM],
    };
    issue({ kind: 'selection', box, id: `${doorsStep ? 'door' : 'section'}-${b.index}` });
    // eslint-disable-next-line react-hooks/exhaustive-deps -- only an explicit selection moves the camera
  }, [selectionSeq]);

  // presentation summary line: overall size + the product's decors (lead/summary)
  const presentSummaryLine = [
    formatSize(
      engineSize.widthMm,
      isLiftDesk(view.result.panels) ? null : engineSize.heightMm,
      engineSize.depthMm,
      units,
      unitLabel,
    ),
    ...(summaryColors ? [summaryColors] : []),
  ].join(' · ');

  // ---- presentation reveal (driven in the render loop; React hears discrete events) ----
  const [generation, setGeneration] = useState(0);
  const [revealUi, setRevealUi] = useState<RevealUi>(REVEAL_IDLE);
  const doorOverride = useRef<number | null>(null);
  const confettiRef = useRef<ConfettiHandle | null>(null);
  const cameraApi = useRef<CameraApi | null>(null);
  const onRevealEventsRef = useRef(onRevealEvents);
  onRevealEventsRef.current = onRevealEvents;

  const handleRevealEvents = useCallback((events: RevealEvent[]) => {
    if (events.length === 0) return;
    setRevealUi((prev) => ({
      running: prev.running && !events.includes('done'),
      title: prev.title || events.includes('title'),
      doorsClosed: prev.doorsClosed || events.includes('doorsClosed'),
    }));
    onRevealEventsRef.current?.(events);
  }, []);

  const runId = presentation?.runId ?? null;
  useEffect(() => {
    if (!presentation) {
      director.cancel();
      setRevealUi(REVEAL_IDLE);
      return;
    }
    director.cancel();
    director.start(
      presentation.kind,
      hasDoors && doorsOpen ? 1 : 0,
      isLiftDesk(view.result.panels) ? 'lift' : 'doors',
    );
    setDoorsOpen(false); // the reveal ends with closed doors; they stay closed afterwards
    setGeneration((g) => g + 1);
    if (director.isRunning) {
      setRevealUi({ running: true, title: false, doorsClosed: false });
    } else {
      // none / instant (reduced motion): final state directly
      setRevealUi(REVEAL_IDLE);
      handleRevealEvents(director.skip());
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps -- one start per presentation run
  }, [runId]);

  const skipReveal = () => {
    const events = director.skip();
    setGeneration((g) => g + 1);
    setRevealUi((prev) => ({ ...prev, running: false }));
    handleRevealEvents(events);
  };

  return (
    <div className={presenting ? 'viewer presenting' : 'viewer'} {...tap} data-testid="viewer">
      <Scene
        onOrbit={() => setTouched(true)}
        paused={paused}
        capture={captureRef}
        view={view}
        dims={dims}
        dimRegistry={dimRegistry}
        obstacles={obstacles}
        toWorld={toWorld}
        toProduct={toProduct}
        remPx={remPx}
        lineScale={uiScale}
        product={product}
        extent={extent}
        resetToken={resetToken}
        doorsOpen={hasDoors && doorsOpen}
        interactive={picking}
        cameraCommand={cameraCommand}
        pointerDown={pointerDown}
        sectionBoxes={sectionBoxes}
        selectedSection={selectedSection}
        onSectionTap={(i) => onSelectSection?.(i)}
        theme={theme}
        cameraApi={cameraApi}
        cameraLocked={revealUi.running}
        doorOverride={doorOverride}
        mech={mech}
        turn={turn}
        reveal={
          presenting
            ? {
                director,
                generation,
                kind: presentation.kind,
                onEvents: handleRevealEvents,
                confetti: confettiRef,
              }
            : null
        }
      />
      <DimensionSvg dims={dims} registry={dimRegistry} remPx={remPx} />
      {hardwareStep && (hingeTotal > 0 || slidePairs > 0) && (
        <ul className="mech-legend" data-testid="mech-legend">
          {hingeTotal > 0 && (
            <li>
              <span className="mech-dot" style={{ background: MECH_COLOR }} />
              {t('hw.legend.hinge', {
                brand: t(`hw.model.hinge.${mech.hingeBrand}`),
                count: hingeTotal,
              })}
            </li>
          )}
          {slidePairs > 0 && (
            <li>
              <span className="mech-dot" style={{ background: MECH_COLOR }} />
              {t('hw.legend.slide', {
                brand: t(`hw.model.slide.${mech.slideBrand}`),
                count: slidePairs,
              })}
            </li>
          )}
        </ul>
      )}

      {hardwareStep && isLiftDesk(view.result.panels) && (
        <ul className="mech-legend lift-legend" data-testid="mech-legend">
          <li>
            <span className="mech-dot" style={{ background: MECH_COLOR }} />
            {t('hw.legend.lift')}
          </li>
        </ul>
      )}

      {presenting && (
        <>
          <img className="present-logo" src={logoUrl} alt={t('app.brand')} draggable={false} />
          <Confetti ref={confettiRef} />
          <div className="present-head" data-testid="present-title">
            <h2>{t('present.title')}</h2>
            <p className="present-sub">{presentSubtitle ?? t('present.subtitle')}</p>
            <p className="present-line" data-testid="present-summary-line">
              {presentSummaryLine}
            </p>
          </div>
          {revealUi.running && (
            <button type="button" className="btn btn-secondary present-skip" onClick={skipReveal}>
              {t('present.skip')}
            </button>
          )}
          {revealUi.doorsClosed && presentationContent}
        </>
      )}

      <div className="viewer-actions" hidden={presenting && revealUi.running}>
        {hasDoors && !presenting && (
          <button
            type="button"
            className="btn btn-floating"
            aria-pressed={doorsOpen}
            onClick={() => setDoorsOpen((o) => !o)}
          >
            {doorsOpen ? t('viewer.doorsClose') : t('viewer.doorsOpen')}
          </button>
        )}
        {simple ? (
          <button
            type="button"
            className="btn btn-floating"
            aria-pressed={sizesShown}
            onClick={() => setSizesShown((s) => !s)}
          >
            {t('viewer.sizes')}
          </button>
        ) : (
          <button type="button" className="btn btn-floating" onClick={reframe}>
            <ReframeIcon />
            {t('viewer.reframe')}
          </button>
        )}
      </div>
      {!presenting && (
        <p className="viewer-hint" hidden={touched}>
          <span className="viewer-hint-full">
            {t(FINE_POINTER ? 'viewer.hint.mouse' : simple ? 'viewer.hint.touch' : 'viewer.hint')}
          </span>
          <span className="viewer-hint-touch">{t('viewer.hint.touch')}</span>
        </p>
      )}
      {invalid && (
        <div className="viewer-stale" role="alert">
          <StatusMessage tone="error" role="note" className="viewer-invalid">
            {t('viewer.invalid')}
          </StatusMessage>
        </div>
      )}
    </div>
  );
}
