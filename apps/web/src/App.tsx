import { chosenGoods, goodsSum, offeredGoods } from './state/goods';
import { MAX_GOODS_QUANTITY } from './lead/api';
import { useEffect, useMemo, useRef, useState } from 'react';
import { I18nProvider } from './i18n/I18n';
import { isKioskDevice } from './site';
import { SiteHeader } from './ui/SiteHeader';
import { CartSheet } from './cart/CartSheet';
import { CompareSheet } from './cart/CompareSheet';
import { MAX_ORDER_ITEMS, clampQuantity, newCartUid, orderItems, type CartItem } from './cart/cart';
import { ContactScreen } from './contact/ContactScreen';
import { HelpSheet } from './contact/HelpSheet';
import type { HelpRequest, HelpStep, RequestKind } from './lead/api';
import { SubmittedScreen } from './contact/SubmittedScreen';
import { installKioskGuards, kioskId, requestConsultant } from './kiosk';
import { summarizeParams } from './lead/summary';
import { parseMode, type Mode } from './mode';
import { planReveal, type RevealEvent, type RevealKind } from './presentation/reveal';
import { Button } from './ui/Button';
import { useI18n } from './i18n/I18n';
import { ConsultantButton } from './ui/ConsultantButton';
import { ConsultantModal } from './ui/ConsultantModal';
import { nextFlow, type FlowEvent, type FlowState } from './state/flow';
import { useConfigurator } from './state/useConfigurator';
import { TemplateContext } from './state/templateContext';
import { isBazis, kindOf, modelName, modelsOf, templateFor, type ProductId } from './state/models';
import { stepsFor } from './steps';
import { money, priceVisible, usePrice } from './ui/PriceTag';
import { useOrderQuote, type OrderLine } from './state/priceSource';
import { ThemeProvider, useTheme } from './theme/ThemeProvider';
import { StepPanel } from './ui/StepPanel';
import { ReviewPanel, presentSubtitleKey } from './ui/ReviewPanel';
import type { CaptureFn } from './viewer/renderCapture';
import { liftRangeOf } from './viewer/liftMotion';
import { modelMechanisms, type MechanismDemo, type MechanismKind } from './viewer/mechanisms';
import { Viewer } from './viewer/Viewer';
import { useStaffHere } from './state/useStaffHere';
import { useCatalogExtension, useCatalogRefresh } from './state/catalogSource';
import { STAFF_EXIT_EVENT, STAFF_REQUEST_EVENT, exitStaff } from './state/staffAccess';
import { CUSTOMER_IDLE_S, STAFF_IDLE_S, useIdle } from './state/useIdle';
import { IdleWarning } from './ui/IdleWarning';
import { StaffLogin } from './ui/StaffLogin';
import { ErrorBoundary } from './ui/ErrorBoundary';
import { isTestMode } from './lead/sample';
import { TestMode } from './ui/TestMode';
import { deviceKind, useVisitStats, type Screen } from './stats/visit';
import { isWebGLError } from './viewer/webgl';

/** prefers-reduced-motion: the reveal shows its final state directly. */
export function prefersReducedMotion(): boolean {
  return typeof window.matchMedia === 'function'
    ? window.matchMedia('(prefers-reduced-motion: reduce)').matches
    : false;
}

/** The step the configurator returns to from the presentation (last configurator step). */
const EDIT_STEP = 'interior';

function Configurator({
  mode,
  onFinish,
  kiosk = true,
}: {
  mode: Mode;
  onFinish: () => void;
  /** D-43: a shop kiosk (its own header, idle reset); false = the website */
  kiosk?: boolean;
}) {
  // D-43: the website lays the product screen out without the 3D view
  const [startProduct, setStartProduct] = useState<ProductId | null>(null);
  const config = useConfigurator(mode);
  const { t, lang } = useI18n();
  // PNG capture of the 3D view, taken when the application is submitted (D-5)
  const captureRef = useRef<CaptureFn | null>(null);
  const [submission, setSubmission] = useState<{
    id: string;
    renderPng?: string;
    assemblyPath?: string;
    items?: { id: string; name: string; line: string; quantity: number; assemblyPath?: string }[];
  } | null>(null);
  // D-25: the cart (several products in one order) and where the contact form was opened from
  const [cart, setCart] = useState<CartItem[]>([]);
  const [cartOpen, setCartOpen] = useState(false);
  const [checkoutFrom, setCheckoutFrom] = useState<'review' | 'cart'>('review');
  // ADR-046: the cart's products next to each other; "Faqat shuni olish" orders that one alone (the
  // others stay in the cart until the application is sent)
  const [compareOpen, setCompareOpen] = useState(false);
  /** ADR-046: the compared products' uids as the customer placed them, left to right */
  const [comparePlaces, setComparePlaces] = useState<string[]>([]);
  const [onlyUid, setOnlyUid] = useState<string | null>(null);
  const ordered = onlyUid === null ? cart : cart.filter((c) => c.uid === onlyUid);
  const staffHere = useStaffHere(!kiosk && mode === 'customer');
  const price = usePrice(config);
  // shared by the sheet and the 3D view: the interior step opens the doors and selects sections
  // everyone starts on the products / models screen (step 0); ADR-025 M-2: staff too - there is no
  // configuration "from scratch" any more, a model is always one of a collection's
  const [step, setStep] = useState('start');
  const [section, setSection] = useState(0);
  // every explicit selection (tab or 3D tap) bumps this: the smart camera frames the selection
  const [selectionSeq, setSelectionSeq] = useState(0);
  const selectSection = (i: number) => {
    setSection(i);
    setSelectionSeq((n) => n + 1);
  };
  const picking = step === 'interior';
  // D-10: "Ko'rish" (or picking a brand) plays how that mechanism closes in 3D
  const [mechDemo, setMechDemo] = useState<MechanismDemo | null>(null);
  const playMechanism = (kind: MechanismKind, brand: string) =>
    setMechDemo((d) => ({ kind, brand, seq: (d?.seq ?? 0) + 1 }));
  // ADR-025: a collection model's mechanisms are its own (the Bazis file: Samet), not a choice
  const modelMech = config.template.bazis
    ? modelMechanisms(config.view.result, config.template)
    : null;
  const doorCount = config.view.result.panels.filter((p) => p.role === 'door').length;
  const fileHinges = modelMech?.filter((m) => m.kind === 'hinge').reduce((n, m) => n + m.qty, 0);
  const mechanismView = {
    hingeBrand: modelMech
      ? (modelMech.find((m) => m.kind === 'hinge')?.brand ?? 'strax')
      : String(config.params.hingeBrand ?? 'strax'),
    slideBrand: modelMech
      ? (modelMech.find((m) => m.kind === 'slide')?.brand ?? 'strax')
      : String(config.params.slideBrand ?? 'strax'),
    demo: mechDemo,
    hingesPerDoor: fileHinges && doorCount > 0 ? Math.round(fileHinges / doorCount) : null,
    liftRange: liftRangeOf(config.template),
    still: prefersReducedMotion(),
  };

  // ---- customer flow (state machine, see state/flow.ts) ----
  const [flow, setFlow] = useState<FlowState>('configurator');
  // founder 2026-12-23: what the office saves reaches an open page (between two customers)
  useCatalogRefresh(step === 'start' && flow === 'configurator' && cart.length === 0);
  const flowRef = useRef(flow);
  flowRef.current = flow;
  /** applies an event; a rejected transition changes nothing and returns false */
  const dispatch = (event: FlowEvent): boolean => {
    const next = nextFlow(flowRef.current, event);
    if (!next) return false;
    flowRef.current = next;
    setFlow(next);
    return true;
  };

  // presentation reveal: full once per configuration revision, short after an edit, none if
  // nothing changed since the last reveal (independent of the flow state)
  const lastRevealed = useRef<string | null>(null);
  const runSeq = useRef(0);
  const [presentation, setPresentation] = useState<{ kind: RevealKind; runId: number } | null>(
    null,
  );

  const present = () => {
    if (!dispatch('present')) return;
    const revision = JSON.stringify(config.params);
    const kind = planReveal({
      revision,
      lastRevealed: lastRevealed.current,
      reducedMotion: prefersReducedMotion(),
    });
    lastRevealed.current = revision;
    runSeq.current += 1;
    setPresentation({ kind, runId: runSeq.current });
    setStep('review');
  };

  /** back to the configurator at `target`; params and the section selection are kept */
  const edit = (target: string = isBazis(config.template) ? 'color' : EDIT_STEP) => {
    if (!dispatch('edit')) return;
    setPresentation(null);
    setStep(target);
  };

  /** D-25: the product on screen goes into the cart; the customer picks the next product */
  const addToCart = () => {
    const renderPng = captureRef.current?.('screen') ?? undefined;
    const orderPicture = captureRef.current?.('order') ?? undefined;
    setCart((c) => [
      ...c,
      {
        uid: newCartUid(),
        product: config.product,
        params: config.params,
        quantity: 1,
        ...(renderPng ? { renderPng } : {}),
        ...(orderPicture ? { orderPicture } : {}),
        price: price ? { total: price.total, demo: price.demo, currency: price.currency } : null,
      },
    ]);
    visit.addedToCart();
    edit('start');
  };
  const canAddMore = cart.length + 1 < MAX_ORDER_ITEMS;
  /** ADR-046: the finished product joins the cart and stands next to the ones already there */
  const compareWithCart =
    cart.length > 0 && cart.length < MAX_ORDER_ITEMS && !config.hasErrors
      ? () => {
          addToCart();
          setCompareOpen(true);
        }
      : undefined;
  const editItem = (uid: string) => {
    const item = cart.find((x) => x.uid === uid);
    if (!item) return;
    setCart((c) => c.filter((x) => x.uid !== uid));
    config.switchProduct(item.product, item.params);
    // ADR-050: it was finished once: every value is the customer's
    seenSteps.current = new Set(['size', 'interior', 'color']);
    setCartOpen(false);
    setCompareOpen(false);
    setStep('size');
  };
  /** the contact form for the cart, or for one of its products */
  const checkoutCart = (only: string | null) => {
    setCartOpen(false);
    setCompareOpen(false);
    setOnlyUid(only);
    setCheckoutFrom('cart');
    dispatch('checkout');
  };
  const confirmReview = () => {
    setOnlyUid(null);
    setCheckoutFrom('review');
    dispatch('confirm');
  };
  const cartPieces = cart.reduce((n, c) => n + c.quantity, 0);
  /** the cart opens over the configurator (from the review: back to it first) */
  const openCart = () => {
    if (flowRef.current === 'ready_to_confirm') edit();
    setCartOpen(true);
  };

  // D-60: the whole order is priced as one raskroy (its pieces nested together): the cart, and
  // on the review the cart with the product on screen
  const cartLines = useMemo<OrderLine[]>(
    () => cart.map((c) => ({ product: c.product, params: c.params, quantity: c.quantity })),
    [cart],
  );
  const cartQuote = useOrderQuote(cartLines);
  const reviewLines = useMemo<OrderLine[]>(
    () =>
      flow === 'ready_to_confirm' && cart.length > 0 && !config.hasErrors
        ? [...cartLines, { product: config.product, params: config.params, quantity: 1 }]
        : [],
    [flow, cart.length, cartLines, config.hasErrors, config.product, config.params],
  );
  const reviewOrder = useOrderQuote(reviewLines);
  const orderShown = reviewOrder && priceVisible(mode, reviewOrder);
  // ADR-045: 'ask' = a product has no sure price, the manager tells it
  const furnitureTotal =
    cart.length > 0
      ? orderShown
        ? (reviewOrder.total ?? ('ask' as const))
        : null
      : price && !price.stale && priceVisible(mode, price)
        ? (price.total ?? ('ask' as const))
        : null;
  // ADR-058: the finished goods chosen so far; they stay while the customer takes another product
  const [goodsQty, setGoodsQty] = useState<Record<string, number>>({});
  const goodsLines = chosenGoods(goodsQty);
  const goodsTotal = goodsSum(goodsLines);
  const orderTotal =
    furnitureTotal === null
      ? null
      : furnitureTotal === 'ask' || goodsTotal === null
        ? ('ask' as const)
        : furnitureTotal + goodsTotal;
  const setGoodsQuantity = (id: string, q: number) =>
    setGoodsQty((all) => ({ ...all, [id]: Math.max(0, Math.min(MAX_GOODS_QUANTITY, q)) }));
  const family = config.template.bazis?.family ?? '';
  /** ordering one of the compared products alone takes the goods of its collection only */
  const orderedGoods = (
    onlyUid === null
      ? goodsLines
      : goodsLines.filter((g) =>
          ordered.some((c) => g.collections.includes(templateFor(c.product).bazis?.family ?? '')),
        )
  ).map(({ id, quantity }) => ({ id, quantity }));

  const changeStep = (next: string) => {
    if (next === step) return;
    if (next === 'review') present();
    else setStep(next);
  };

  // The website (2026-12-05): the phone's / browser's back button goes to the previous screen
  // (step, models list, review, contact form) instead of off the site. Each screen is one history
  // entry; a kiosk has no back button and keeps no history.
  const navKey = `${step}|${startProduct ?? ''}|${flow === 'contact' ? 'contact' : ''}`;
  const navKeyRef = useRef(navKey);
  navKeyRef.current = navKey;
  const fromHistory = useRef<string | null>(null);
  useEffect(() => {
    if (kiosk) return;
    if (fromHistory.current === navKey) {
      fromHistory.current = null;
      return;
    }
    const state = (window.history.state ?? {}) as { dafna?: string };
    if (state.dafna === navKey) return;
    // the first screen replaces the page's own entry; every other screen is a new one
    if (state.dafna === undefined) window.history.replaceState({ ...state, dafna: navKey }, '');
    else window.history.pushState({ dafna: navKey }, '');
  }, [navKey, kiosk]);
  const onHistoryBack = useRef<(key: string) => void>(() => {});
  onHistoryBack.current = (key: string) => {
    // the comparison covers the page: back closes it, the page under it stays
    if (compareOpen) {
      setCompareOpen(false);
      setCartOpen(true);
      window.history.pushState({ dafna: navKeyRef.current }, '');
      return;
    }
    const [to = 'start', product = '', contact = ''] = key.split('|');
    const now = flowRef.current;
    let ok = true;
    if (now === 'submitted') ok = false;
    else if (now === 'contact' && !contact)
      ok = dispatch(checkoutFrom === 'cart' ? 'cancel' : 'back');
    if (
      ok &&
      to !== 'review' &&
      (flowRef.current === 'presentation' || flowRef.current === 'ready_to_confirm')
    ) {
      ok = dispatch('edit');
      if (ok) setPresentation(null);
    }
    if (!ok) {
      // nowhere to go back to (the application is sent): stay on this screen
      window.history.pushState({ dafna: navKeyRef.current }, '');
      return;
    }
    if (key !== navKeyRef.current) fromHistory.current = key;
    if (to === 'review' && flowRef.current === 'configurator') {
      present();
      return;
    }
    setStartProduct((product || null) as ProductId | null);
    setStep(to);
  };
  useEffect(() => {
    if (kiosk) return;
    const onPop = (e: PopStateEvent) => {
      const key = (e.state as { dafna?: string } | null)?.dafna;
      if (key !== undefined) onHistoryBack.current(key);
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, [kiosk]);

  const onRevealEvents = (events: RevealEvent[]) => {
    if (events.includes('doorsClosed')) dispatch('doorsClosed');
  };

  // the models list of a product: the 3D behind it shows that product (its first model), not the
  // model held before (the default wardrobe behind a desk list); same product: kept as it is
  const switchProduct = config.switchProduct;
  const heldKind = kindOf(config.template);
  useEffect(() => {
    if (step !== 'start' || !startProduct || heldKind === startProduct) return;
    const first = modelsOf(startProduct)[0];
    if (first) switchProduct(first.templateId);
  }, [step, startProduct, heldKind, switchProduct]);

  const inPresentation = flow !== 'configurator';
  // ADR-050: the review's own phone form counts as the "contact" screen once the visitor is in it
  const [formTouched, setFormTouched] = useState(false);
  useEffect(() => {
    if (flow !== 'ready_to_confirm') setFormTouched(false);
  }, [flow]);
  // ADR-032: the anonymous funnel (customers only; staff mode is never counted)
  const screen: Screen =
    flow === 'submitted'
      ? 'submitted'
      : flow === 'contact' || (flow === 'ready_to_confirm' && formTouched)
        ? 'contact'
        : inPresentation
          ? 'review'
          : step === 'start'
            ? startProduct
              ? 'models'
              : 'products'
            : (step as Screen);
  const chosenModel = useRef<{ product: string; model: string; steps: Screen[] } | null>(null);
  if (screen !== 'products' && screen !== 'models')
    chosenModel.current = {
      product: config.product,
      model: config.template.templateId,
      // the model's own step order (a collection cabinet: Joy → Ichki → Rang)
      steps: stepsFor(config.template, config.view.result).map((s) => s.key as Screen),
    };
  const visit = useVisitStats(
    mode === 'customer' && !staffHere.maybe && !isTestMode(),
    screen,
    config.hasErrors,
    {
      channel: kiosk ? 'kiosk' : 'site',
      device: deviceKind(),
      lang,
      ...(chosenModel.current ?? {}),
    },
  );
  // D-13: idle reset. Customers: 2 min (20 s warning), never on the untouched start screen and
  // not on the submitted screen (it has its own countdown). Staff: 5 min, then back to customer.
  const idle = useIdle({
    enabled: kiosk && flow !== 'submitted' && !(mode === 'customer' && step === 'start'),
    timeoutS: mode === 'staff' ? STAFF_IDLE_S : CUSTOMER_IDLE_S,
    onIdle: mode === 'staff' ? exitStaff : onFinish,
  });
  // Until D-2a: an honest modal (ask a nearby employee or call 1408) + the internal event that
  // D-2a will deliver to staff. Never touches the configuration, never fakes a confirmation.
  const [consultantOpen, setConsultantOpen] = useState(false);
  const callConsultant = () => {
    visit.help();
    requestConsultant(inPresentation ? flow : step, JSON.stringify(config.params));
    setConsultantOpen(true);
  };
  // ADR-050: the website's "Yordam beramiz" / "Qayta qo'ng'iroq": the number and the product on screen
  const [help, setHelp] = useState<HelpRequest | null>(null);
  /** the steps opened for this product: the others still hold the model's own values */
  const seenSteps = useRef(new Set<string>());
  useEffect(() => {
    if (step === 'start') seenSteps.current = new Set();
    // the review shows every value
    else if (step === 'review') seenSteps.current = new Set(['size', 'interior', 'color']);
    else seenSteps.current.add(step);
  }, [step]);
  const askHelp = (kind: RequestKind) => {
    visit.help();
    const opened = seenSteps.current;
    setHelp({
      kind,
      step: step as HelpStep,
      // "Mexanizm" is only shown, there is nothing to choose on it
      notChosen: stepsFor(config.template, config.view.result)
        .map((s) => s.key)
        .filter((k): k is HelpStep => (k === 'interior' || k === 'color') && !opened.has(k)),
    });
  };
  const canAskHelp =
    !kiosk && mode === 'customer' && flow === 'configurator' && step !== 'start' && !compareOpen;
  const captureRender: CaptureFn = (kind) => captureRef.current?.(kind) ?? null;
  /** the application is sent, from the review's form or from the contact screen */
  const showSubmitted = (
    source: 'review' | 'cart',
    sentCart: CartItem[],
    id: string,
    renderPng: string | undefined,
    assemblyPath?: string,
    order?: { ids?: string[]; assemblyPaths?: string[] },
  ) => {
    // D-25: every product of the order with its ID and assembly link
    const ids = order?.ids ?? [];
    const sent = orderItems(
      sentCart,
      source === 'review' ? { product: config.product, params: config.params } : null,
    );
    const items =
      ids.length > 1
        ? sent.map((it, i) => {
            const template = templateFor(it.product);
            const s = summarizeParams(it.params, lang, template);
            const path = order?.assemblyPaths?.[i];
            return {
              id: ids[i] ?? id,
              name: modelName(template, lang),
              line: `${s.sizeCm} · ${s.colorsLine}`,
              quantity: it.quantity ?? 1,
              ...(path ? { assemblyPath: path } : {}),
            };
          })
        : undefined;
    setSubmission({ id, renderPng, assemblyPath, ...(items ? { items } : {}) });
    dispatch('submitted');
  };
  return (
    <TemplateContext.Provider value={config.template}>
      <div
        className={`app mode-${mode} ${kiosk ? 'kiosk' : 'site'}${inPresentation ? ' presenting' : ''}`}
        data-flow={flow}
        data-start={step === 'start' ? (startProduct ? 'models' : 'products') : undefined}
        data-config-model={config.template.templateId}
      >
        {!kiosk && (
          <SiteHeader
            cart={
              flow === 'configurator' || flow === 'ready_to_confirm'
                ? { count: cartPieces, onOpen: openCart }
                : null
            }
            staff={staffHere.signedIn}
            onCallback={canAskHelp ? () => askHelp('callback') : undefined}
          />
        )}
        {/* the website: a 3D failure (no WebGL, out of GPU memory) keeps the steps and the form */}
        <ErrorBoundary
          fallback={(error) => (
            <div className="viewer viewer-failed" role="note" data-testid="viewer-failed">
              <div>
                <p>{t('viewer.failed')}</p>
                {isWebGLError(error) && <p className="viewer-failed-hint">{t('viewer.noWebgl')}</p>}
              </div>
            </div>
          )}
        >
          <Viewer
            view={config.view}
            paused={compareOpen}
            mode={mode}
            invalid={config.hasErrors}
            activeStep={step}
            selectedSection={picking ? section : null}
            onSelectSection={selectSection}
            selectionSeq={selectionSeq}
            presentation={inPresentation ? presentation : null}
            onRevealEvents={onRevealEvents}
            captureRef={captureRef}
            summaryColors={summarizeParams(config.params, lang, config.template).colorsLine}
            presentSubtitle={t(presentSubtitleKey(kindOf(config.template)))}
            mechanism={mechanismView}
            presentationContent={
              flow === 'ready_to_confirm' ? (
                <div className="present-actions" data-testid="present-actions">
                  {/* D-43: the price before "Tasdiqlash" (Figma "Ko'rib chiqish") */}
                  {/* D-59: only the price of this very configuration */}
                  {price && !price.stale && priceVisible(mode, price) && !config.hasErrors && (
                    <p className="present-price" data-testid="present-price">
                      <span>{t('price.total')}</span>
                      <strong>
                        {price.total === null
                          ? t('price.ask')
                          : `${money(price.total)} ${t('price.currency')}`}
                      </strong>
                    </p>
                  )}
                  {cart.length > 0 && (
                    <p className="present-cart-note" data-testid="present-cart-note">
                      {t('cart.note', { count: cart.length })}
                    </p>
                  )}
                  {cart.length > 0 && orderTotal !== null && (
                    <p className="present-price present-order" data-testid="present-order-total">
                      <span>{t('cart.orderTotal')}</span>
                      <strong>
                        {orderTotal === 'ask'
                          ? t('price.ask')
                          : `${money(orderTotal)} ${t('price.currency')}`}
                      </strong>
                    </p>
                  )}
                  <Button variant="success" large onClick={confirmReview}>
                    {t(cart.length > 0 ? 'cart.orderAll' : 'present.confirm')}
                  </Button>
                  {canAddMore && (
                    <Button variant="secondary" onClick={addToCart} data-testid="cart-add">
                      {t('cart.addMore')}
                    </Button>
                  )}
                  {compareWithCart && (
                    <Button
                      variant="secondary"
                      onClick={compareWithCart}
                      data-testid="present-compare"
                    >
                      {t('compare.open')}
                    </Button>
                  )}
                  <Button variant="secondary" onClick={() => edit()}>
                    {t('present.edit')}
                  </Button>
                </div>
              ) : null
            }
          />
        </ErrorBoundary>
        {/* D-58: the review on a phone (hidden by CSS on a computer; never on a kiosk) */}
        {!kiosk && flow === 'ready_to_confirm' && (
          <ReviewPanel
            config={config}
            price={
              price && !price.stale && priceVisible(mode, price) && !config.hasErrors
                ? (price.total ?? 'ask')
                : null
            }
            cartCount={cart.length}
            goods={{
              family,
              offers: offeredGoods(family, goodsQty),
              lines: goodsLines,
              onQuantity: setGoodsQuantity,
            }}
            orderTotal={orderTotal}
            canAddMore={canAddMore}
            source={{
              product: config.product,
              params: config.params,
              cart,
              goods: goodsLines.map(({ id, quantity }) => ({ id, quantity })),
              captureRender,
            }}
            onSubmitted={(o) => showSubmitted('review', cart, o.id, o.renderPng, o.assemblyPath, o)}
            onTouched={() => setFormTouched(true)}
            onCompare={compareWithCart}
            onAddMore={addToCart}
            onEdit={() => edit()}
            onStep={(target) => (target === 'review' ? undefined : edit(target))}
          />
        )}
        <StepPanel
          mode={mode}
          config={config}
          step={step}
          onStepChange={changeStep}
          hidden={inPresentation}
          selectedSection={section}
          onSelectSection={selectSection}
          onCallConsultant={callConsultant}
          onMechanismDemo={playMechanism}
          onPickModel={(templateId) => {
            config.switchProduct(templateId);
            setStep('size');
          }}
          cartCount={cartPieces}
          // D-61: on the website the cart is in the header
          onOpenCart={kiosk ? openCart : undefined}
          site={!kiosk}
          onStartProduct={setStartProduct}
          startProduct={kiosk ? undefined : startProduct}
          onHelp={canAskHelp ? () => askHelp('help') : undefined}
        />
        {cartOpen && flow === 'configurator' && (
          <CartSheet
            mode={mode}
            cart={cart}
            goods={{ lines: goodsLines, onQuantity: setGoodsQuantity }}
            order={cartQuote}
            onQuantity={(uid, q) =>
              setCart((c) =>
                c.map((x) => (x.uid === uid ? { ...x, quantity: clampQuantity(q) } : x)),
              )
            }
            onRemove={(uid) => {
              const rest = cart.filter((x) => x.uid !== uid);
              setCart(rest);
              if (rest.length === 0) setCartOpen(false);
            }}
            onEdit={editItem}
            onOrder={() => checkoutCart(null)}
            onCompare={() => {
              setCartOpen(false);
              setCompareOpen(true);
            }}
            onClose={() => setCartOpen(false)}
          />
        )}
        {compareOpen && flow === 'configurator' && (
          <CompareSheet
            mode={mode}
            cart={cart}
            order={cartQuote}
            places={comparePlaces}
            onPlaces={setComparePlaces}
            canAdd={cart.length < MAX_ORDER_ITEMS}
            onAdd={() => {
              setCompareOpen(false);
              setStep('start');
            }}
            onOnly={(uid) => checkoutCart(uid)}
            onOrder={() => checkoutCart(null)}
            onEdit={editItem}
            onRemove={(uid) => {
              const rest = cart.filter((x) => x.uid !== uid);
              setCart(rest);
              // one product has nothing to stand next to
              if (rest.length < 2) {
                setCompareOpen(false);
                setCartOpen(rest.length > 0);
              }
            }}
            onClose={() => {
              setCompareOpen(false);
              setCartOpen(true);
            }}
          />
        )}
        {flow === 'contact' && (
          <ContactScreen
            product={config.product}
            params={config.params}
            kioskId={kioskId()}
            nativeKeyboard={!kiosk}
            cart={ordered}
            goods={orderedGoods}
            includeCurrent={checkoutFrom === 'review'}
            onBack={() => dispatch(checkoutFrom === 'cart' ? 'cancel' : 'back')}
            captureRender={captureRender}
            onSubmitted={(id, renderPng, assemblyPath, order) =>
              showSubmitted(checkoutFrom, ordered, id, renderPng, assemblyPath, order)
            }
          />
        )}
        {flow === 'submitted' && submission && (
          <SubmittedScreen
            id={submission.id}
            renderPng={submission.renderPng}
            assemblyPath={submission.assemblyPath}
            {...(submission.items ? { items: submission.items } : {})}
            summary={summarizeParams(config.params, lang, config.template)}
            onFinish={onFinish}
            site={!kiosk}
          />
        )}
        {mode === 'customer' && inPresentation && kiosk && (
          <ConsultantButton className="present-consultant" onCall={callConsultant} />
        )}
        {help && (
          <HelpSheet
            request={help}
            source={{ product: config.product, params: config.params, captureRender }}
            productLine={`${modelName(config.template, lang)} · ${summarizeParams(config.params, lang, config.template).sizeCm}`}
            onClose={() => setHelp(null)}
          />
        )}
        {consultantOpen && <ConsultantModal onClose={() => setConsultantOpen(false)} />}
        {idle.secondsLeft !== null && (
          <IdleWarning secondsLeft={idle.secondsLeft} onStay={idle.stay} />
        )}
      </div>
    </TemplateContext.Provider>
  );
}

/**
 * One customer session. "Yakunlash" (or the submitted-screen countdown) ends it with a FULL
 * reset: configuration, flow, contact data and language (remount via `key`), theme back to
 * the kiosk default (device choice forgotten).
 */
function Session({
  mode,
  onEnd,
  pin,
  kiosk,
}: {
  mode: Mode;
  onEnd: () => void;
  kiosk: boolean;
  /** D-13 / D-38: the staff sign-in is open */
  pin: { onSuccess: () => void; onCancel: () => void } | null;
}) {
  const { resetTheme } = useTheme();
  return (
    <I18nProvider initial="uz">
      <Configurator
        mode={mode}
        kiosk={kiosk}
        onFinish={() => {
          resetTheme();
          onEnd();
        }}
      />
      {pin && <StaffLogin onSuccess={pin.onSuccess} onCancel={pin.onCancel} />}
    </I18nProvider>
  );
}

export function App() {
  // D-13 / D-38: staff mode needs a staff sign-in; `?mode=staff` asks for it, a dev build
  // opens staff mode straight away. Entering or leaving staff mode starts a fresh session.
  const wantsStaff = parseMode(window.location.search) === 'staff';
  // D-20: materials / hardware added on the manager page (re-renders the kiosk when they arrive)
  useCatalogExtension();
  const [mode, setMode] = useState<Mode>(wantsStaff && import.meta.env.DEV ? 'staff' : 'customer');
  const [pinOpen, setPinOpen] = useState(wantsStaff && !import.meta.env.DEV);
  const [session, setSession] = useState(0);
  // D-43: a shop kiosk (opened once with ?kiosk=1) or the website
  const [kiosk] = useState(() => isKioskDevice());
  useEffect(() => (kiosk ? installKioskGuards() : undefined), [kiosk]);
  useEffect(() => {
    const ask = () => setPinOpen(true);
    const leave = () => {
      setPinOpen(false);
      setMode('customer');
      setSession((n) => n + 1);
    };
    window.addEventListener(STAFF_REQUEST_EVENT, ask);
    window.addEventListener(STAFF_EXIT_EVENT, leave);
    return () => {
      window.removeEventListener(STAFF_REQUEST_EVENT, ask);
      window.removeEventListener(STAFF_EXIT_EVENT, leave);
    };
  }, []);
  return (
    <ThemeProvider fallback={kiosk ? undefined : 'light'}>
      {isTestMode() && <TestMode />}
      <Session
        key={session}
        mode={mode}
        kiosk={kiosk}
        onEnd={() => setSession((n) => n + 1)}
        pin={
          pinOpen && mode === 'customer'
            ? {
                onSuccess: () => {
                  setPinOpen(false);
                  setMode('staff');
                  setSession((n) => n + 1);
                },
                onCancel: () => setPinOpen(false),
              }
            : null
        }
      />
    </ThemeProvider>
  );
}
