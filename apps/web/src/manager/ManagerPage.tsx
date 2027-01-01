import {
  EMPTY_EXTENSION,
  applyCatalogExtension,
  type ErpSync,
  type HeldPrice,
  type PriceList,
} from '@dafna/engine';
import { useCallback, useEffect, useMemo, useRef, useState, type FormEvent } from 'react';
import {
  ROLE_LABEL,
  authError,
  getMe,
  setStaffHint,
  signIn,
  seesMoney,
  signOut,
  type Role,
  type StaffUser,
} from '../auth/staffSession';
import {
  ArrowUpRight,
  Calculator,
  ChartColumn,
  ClipboardList,
  Home,
  Layers,
  LayoutGrid,
  Lock,
  LogOut,
  Moon,
  PackagePlus,
  Percent,
  RefreshCw,
  Scissors,
  Sun,
  Users,
  Wrench,
  type LucideIcon,
} from 'lucide-react';
import { useTheme } from '../theme/ThemeProvider';
import { Button } from '../ui/Button';
import './admin.css';
import { CollectionsSection } from './CollectionsSection';
import { HardwareSection } from './HardwareSection';
import { HomeSection } from './HomeSection';
import { OrdersSection } from './OrdersSection';
import { MaterialsSection } from './MaterialsSection';
import { OutsideSection } from './OutsideSection';
import { ProjectsSection } from './ProjectsSection';
import { projectsToFill } from './projects';
import { ProfitSection } from './ProfitSection';
import { Readiness } from './Readiness';
import { needsBySection, readiness } from './needs';
import { ServicesSection } from './ServicesSection';
import { StaffSection } from './StaffSection';
import { StatsSection } from './StatsSection';
import { ChangePasswordForm, ForgotForm, ResetForm } from './PasswordForms';
import { PriceAlerts, priceName } from './PriceAlerts';
import { ERP_ERRORS, ErpContext, acceptHeld, applyErpPrices, erpApi, erpRefs } from './erp';
import {
  managerLoad,
  managerSave,
  managerDownloadFile,
  managerUploadFile,
  managerUploadTexture,
  type ManagerOutcome,
  type ManagerState,
} from './managerApi';
import { ERRORS, fieldText, toServiceModel, type CatalogDraft } from './model';
import { MoneyContext } from './money';
import { draftOf, mergeWork, type Work } from './sharedEdit';
import { TypedSizeContext, type TypedSize } from './typedSize';
import { useFresh } from './useFresh';

export type { CatalogDraft } from './model';

/**
 * D-19 / D-20: Dafna's admin page (`/manager`; D-38: staff sign in with a login and a password,
 * the admin also manages the staff in "Xodimlar"). Sections:
 * - D-47 Bosh sahifa: today's applications at a glance; Buyurtmalar: the applications of the
 *   Google Sheet "Arizalar" with their status and the manager's note;
 * - Materiallar: every board with all its data, 1C code and sheet price; the edge band price;
 *   new boards (they appear in the kiosk at once);
 * - Furnitura: every hardware item with 1C code and price; new hinges / slides;
 * - Xizmatlar: work and services per m² of board, per metre of edge band, per product or %;
 * - Foyda va narx: the overall profit % and the resulting price of each product.
 * The kiosk price is computed from these on the server; customers only see the final number.
 * D-54 roles: the admin sees everything; a manager everything but "Xodimlar"; an operator only
 * "Bosh sahifa" and "Buyurtmalar" (ADR-031: every application; no catalogue, no prices).
 * Nothing in the catalog is ever deleted (only hidden), so stored applications regenerate.
 * Board prices will come from Dafna's 1C (by the 1C code); until then they are typed here.
 * An internal page for Dafna's office: Uzbek only.
 */
type Section =
  | 'home'
  | 'orders'
  | 'collections'
  | 'materials'
  | 'hardware'
  | 'outside'
  | 'services'
  | 'profit'
  | 'staff'
  | 'stats';
/** D-47: the sections without the catalogue's "Saqlash" / "1C narxlarini olish" */
const OWN_SAVE: Section[] = ['home', 'orders', 'staff', 'stats'];
interface NavItem {
  id: Section;
  label: string;
  icon: LucideIcon;
  /** D-38 / D-54: who sees it (unset = every role) */
  roles?: Role[];
}
/** D-54: the catalogue is the office's, not an operator's (ADR-031: the assistant's too) */
const OFFICE: Role[] = ['admin', 'manager', 'assistant'];
/** ADR-031: services and the profit % are money: the admin and the manager only */
const MONEY: Role[] = ['admin', 'manager'];
/** D-42: the admin panel's menu (Figma "Admin"): D-47 orders, catalogue, then settings */
const NAV: { group: string; items: NavItem[] }[] = [
  {
    group: 'Asosiy',
    items: [
      { id: 'home', label: 'Bosh sahifa', icon: Home },
      { id: 'orders', label: 'Buyurtmalar', icon: ClipboardList },
      // ADR-032: how far the site's visitors get
      { id: 'stats', label: 'Statistika', icon: ChartColumn, roles: OFFICE },
    ],
  },
  {
    group: 'Katalog',
    items: [
      // founder 2026-12-01: a collection's decors, hardware and sizes on the site
      { id: 'collections', label: 'Kolleksiyalar', icon: LayoutGrid, roles: OFFICE },
      { id: 'materials', label: 'Materiallar', icon: Layers, roles: OFFICE },
      { id: 'hardware', label: 'Furnitura', icon: Wrench, roles: OFFICE },
      // ADR-058: what Dafna buys outside 1C: imported, or from local shops
      { id: 'outside', label: 'Tashqi tovarlar', icon: PackagePlus, roles: OFFICE },
      { id: 'services', label: 'Xizmatlar', icon: Scissors, roles: MONEY },
    ],
  },
  {
    group: 'Sozlamalar',
    items: [
      { id: 'profit', label: 'Foyda va narx', icon: Percent, roles: MONEY },
      { id: 'staff', label: 'Xodimlar', icon: Users, roles: ['admin'] },
    ],
  },
];
/** the sections /b2b leads to, by the address after # */
const LINKED: Record<string, Section> = {
  '#narxlar': 'materials',
  '#tovarlar': 'outside',
  '#foyda': 'profit',
};
const FIRST = (): Section => LINKED[window.location.hash] ?? 'home';
const LABEL: Record<Section, string> = Object.fromEntries(
  NAV.flatMap((g) => g.items.map((i) => [i.id, i.label])),
) as Record<Section, string>;
const GROUP: Record<Section, string> = Object.fromEntries(
  NAV.flatMap((g) => g.items.map((i) => [i.id, g.group])),
) as Record<Section, string>;

/** "Aziza Karimova" -> "AK" */
const initials = (name: string) =>
  name
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]!.toUpperCase())
    .join('');

/** ADR-030 update: what both people changed, by name ("boardSheets.x_m1.price" -> the board) */
function clashText(paths: string[]): string {
  const LABELS: Record<string, string> = {
    services: 'xizmatlar',
    markupPct: 'foyda foizi',
    b2bMarkupPct: 'B2B ustamasi',
    usdRate: 'dollar kursi',
    offerInfo: 'B2B taklifidagi matn',
    confirmed: 'tasdiqlangan narx',
    goodsMarkupPct: 'tashqi tovar foizi',
    edgePerM: 'kromka narxi',
    collections: 'kolleksiya',
    materials: 'material',
    textures: 'rasm',
    hardwarePhotos: 'furnitura rasmi',
    offList: "ro'yxatdan chiqarilgani",
    goods: 'tashqi tovar',
    projects: 'yangi kolleksiya',
  };
  const names = paths.map((p) => {
    const [part = '', id] = p.replace(/^(list|draft)\./, '').split('.');
    if (['boardSheets', 'hardware', 'erpCodes', 'erpKeys'].includes(part) && id)
      return priceName(id);
    return part === 'collections' && id ? `${LABELS[part]} ${id}` : (LABELS[part] ?? 'sozlama');
  });
  return `Boshqa xodim ham xuddi shu joyni o'zgartirgan: ${[...new Set(names)].join(', ')}. Hozir sizniki turibdi, hali saqlanmadi. Tekshirib, «Saqlash»ni yana bosing`;
}

const errorText = (o: Extract<ManagerOutcome, { ok: false }>) =>
  (ERRORS[o.code] ?? ERRORS.network!) + fieldText(o.field);

const THEMES = [
  { theme: 'light', label: "Yorug'", Icon: Sun },
  { theme: 'dark', label: "Qorong'i", Icon: Moon },
] as const;

/**
 * Founder 2026-12-01: the staff panel has light and dark too - a two-part switch on the sign-in
 * card and by the logo in the sidebar; the choice is kept on the device (the site's own key).
 */
function ThemeSwitch() {
  const { theme, setTheme } = useTheme();
  return (
    <div className="mgr-theme" role="group" aria-label="Mavzu" data-testid="mgr-theme">
      {THEMES.map(({ theme: th, label, Icon }) => (
        <button
          key={th}
          type="button"
          className={theme === th ? 'active' : undefined}
          aria-pressed={theme === th}
          aria-label={label}
          title={label}
          onClick={() => setTheme(th)}
          data-testid={`mgr-theme-${th}`}
        >
          <Icon className="mgr-icon" aria-hidden />
        </button>
      ))}
    </div>
  );
}

export function ManagerPage({ fetchImpl }: { fetchImpl?: typeof fetch }) {
  const { logoUrl } = useTheme();
  const [loginName, setLoginName] = useState('');
  const [password, setPassword] = useState('');
  /** D-38: the signed-in staff member (null = the sign-in form) */
  const [user, setUser] = useState<StaffUser | null>(null);
  /** the first check of an open session (no form flash) */
  const [checking, setChecking] = useState(true);
  /** D-39: signed in with the admin's temporary password - must set their own first */
  const [pending, setPending] = useState<StaffUser | null>(null);
  /** D-39: "Parolni o'zgartirish" open / "Parolni unutdim" open */
  const [changing, setChanging] = useState(false);
  const [forgot, setForgot] = useState(false);
  /** D-39: the e-mailed reset link (/manager?reset=…) */
  const [resetToken, setResetToken] = useState(
    () => new URLSearchParams(window.location.search).get('reset') ?? '',
  );
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [list, setList] = useState<PriceList | null>(null);
  const [draft, setDraftState] = useState<CatalogDraft>(EMPTY_EXTENSION);
  const [updatedAt, setUpdatedAt] = useState<string | null>(null);
  /** ADR-030: what is stored, as this page last saw it: its edits started from here */
  const base = useRef<(Work & { version?: string }) | null>(null);
  /** ADR-030 update: a colleague's change reached this page / waits for my "Saqlash" */
  const [sharedNote, setSharedNote] = useState<string | null>(null);
  const [dirty, setDirty] = useState(false);
  const [justSaved, setJustSaved] = useState(false);
  /** sizes standing in a "Kolleksiyalar" field, not in a list yet (typedSize.ts) */
  const [typedSizes, setTypedSizes] = useState<Record<string, TypedSize>>({});
  const reportTyped = useCallback((id: string, typed: TypedSize | null) => {
    setTypedSizes((all) => {
      const rest = { ...all };
      delete rest[id];
      return typed ? { ...rest, [id]: typed } : rest;
    });
  }, []);
  const [section, setSection] = useState<Section>(FIRST);
  /** D-47: an order to open in "Buyurtmalar" (a "Bosh sahifa" row) */
  const [openBoard, setOpenBoard] = useState<string>();
  const [openOrder, setOpenOrder] = useState<string | null>(null);
  /** D-30: the last "1C narxlarini olish" result */
  /** ADR-045: the jumped prices of the last "1C narxlarini olish" (null: the daily refresh's) */
  const [pulledHeld, setPulledHeld] = useState<HeldPrice[] | null>(null);
  const [erpNote, setErpNote] = useState<string | null>(null);
  // one client while the kind groups stay the same (effects depend on it)
  const kindGroups = list?.erpKindGroups;
  const erp = useMemo(() => erpApi(fetchImpl, kindGroups), [fetchImpl, kindGroups]);

  /** the stored catalog becomes the engine's (labels, preview); the page's edits start here */
  const setBase = (s: ManagerState): Work => {
    if (s.catalog) applyCatalogExtension(s.catalog);
    const work = {
      list: toServiceModel(s.list),
      draft: s.catalog ? draftOf(s.catalog) : (base.current?.draft ?? draftOf(EMPTY_EXTENSION)),
    };
    base.current = { ...work, version: s.version };
    setUpdatedAt(s.updatedAt);
    return work;
  };
  /** shows what is stored, with nothing of mine on top */
  const takeState = (s: ManagerState) => {
    const work = setBase(s);
    setList(work.list);
    setDraftState(work.draft);
    setDirty(false);
  };

  /** the price list and catalog of a signed-in staff member */
  const load = async (who: StaffUser) => {
    if (who.mustChange) return setPending(who);
    // ADR-046: the site shows this browser the way back to the panel
    setStaffHint(true);
    setPending(null);
    // D-54: an operator works only on their applications - no price list, no catalogue
    if (who.role === 'operator') {
      setSection('home');
      return setUser(who);
    }
    const r = await managerLoad(fetchImpl);
    if (!r.ok) return setError(errorText(r));
    takeState(r);
    setUser(who);
  };

  // D-38: an open session (the cookie) skips the form
  useEffect(() => {
    let live = true;
    void getMe(fetchImpl).then(async (r) => {
      if (live && r.ok) await load(r.value);
      if (live) setChecking(false);
    });
    return () => {
      live = false;
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchImpl]);

  const login = async (e: FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setError(null);
    const r = await signIn(loginName.trim(), password, fetchImpl);
    if (!r.ok) {
      setBusy(false);
      return setError(authError(r.code));
    }
    setPassword('');
    await load(r.value);
    setBusy(false);
  };

  const logout = async () => {
    await signOut(fetchImpl);
    setUser(null);
    setPending(null);
    setChanging(false);
    setList(null);
    setSection('home');
  };

  /** D-39: leaves the reset page (the link is used up or not wanted) */
  const leaveReset = () => {
    window.history.replaceState(null, '', window.location.pathname);
    setResetToken('');
  };

  const save = async () => {
    if (!list) return;
    const refused = Object.values(typedSizes).find((x) => x.why !== null);
    if (refused) return setError(`Saqlanmadi. ${refused.what}: ${refused.why}`);
    setBusy(true);
    setError(null);
    setSharedNote(null);
    let mine: Work = { list, draft };
    let r = await managerSave(mine.list, mine.draft, base.current?.version, fetchImpl);
    // ADR-030 update: someone saved first - both people's changes are put together and saved.
    // Only when both changed the same value does the person decide (mine stays on the page)
    for (let i = 0; i < 3 && !r.ok && r.code === 'conflict' && r.current && base.current; i++) {
      const before = base.current;
      const { clashes, ...merged } = mergeWork(before, mine, setBase(r.current));
      mine = merged;
      setList(mine.list);
      setDraftState(mine.draft);
      if (clashes.length > 0) {
        setBusy(false);
        return setError(clashText(clashes));
      }
      r = await managerSave(mine.list, mine.draft, base.current.version, fetchImpl);
      if (r.ok)
        setSharedNote("Boshqa xodim saqlagan o'zgarishlar ham shu yerda, ikkalasi saqlandi");
    }
    setBusy(false);
    if (!r.ok) return setError(errorText(r));
    takeState(r);
    setJustSaved(true);
  };

  /** ADR-030 update: what a colleague (or the 1C refresh) saved comes to this page by itself */
  const now = useRef({ dirty, busy });
  now.current = { dirty, busy };
  useFresh(user !== null && list !== null, () => {
    const seen = base.current?.version;
    if (seen === undefined || now.current.busy) return;
    void managerLoad(fetchImpl).then((r) => {
      // a failed quiet check changes nothing; a save made meanwhile is newer than this answer
      if (!r.ok || r.version === seen || base.current?.version !== seen || now.current.busy) return;
      if (now.current.dirty)
        return setSharedNote(
          "Boshqa xodim yoki 1C yangi o'zgarish saqladi. «Saqlash»ni bossangiz, ikkalasi birlashadi",
        );
      takeState(r);
      setPulledHeld(null);
      setJustSaved(false);
      setSharedNote("Boshqa xodim yoki 1C saqlagan yangi o'zgarishlar ko'rsatildi");
    });
  });

  /** ADR-045: the manager takes 1C prices that jumped into the fields (saved with "Saqlash") */
  const takeHeld = (h: HeldPrice[]) => {
    if (!list) return;
    edit(acceptHeld(list, h));
    setPulledHeld((p) => p && p.filter((x) => !h.some((y) => y.id === x.id)));
  };

  /** D-30: the current 1C price of every linked item into the fields (saved with "Saqlash") */
  const pullErp = async () => {
    if (!list) return;
    const articles = erpRefs(list);
    if (articles.length === 0)
      return setErpNote(
        "Hali hech narsa 1C ga bog'lanmagan: «1C kodi» yonidagi «1C» tugmasi bilan toping",
      );
    setBusy(true);
    setErpNote(null);
    const r = await erp.prices(articles);
    setBusy(false);
    if (!r.ok) return setErpNote(ERP_ERRORS[r.code] ?? ERP_ERRORS.network!);
    const a = applyErpPrices(list, r.value);
    setPulledHeld(a.held);
    if (a.updated.length > 0) edit(a.list);
    const parts = [`1C dan ${a.updated.length} ta narx olindi`];
    if (a.notFound.length)
      parts.push(`${a.notFound.length} ta artikul 1C da topilmadi (${a.notFound.join(', ')})`);
    if (a.noPrice.length)
      parts.push(`${a.noPrice.length} tasining narxi yo'q (${a.noPrice.join(', ')})`);
    if (a.ambiguous.length)
      parts.push(
        `${a.ambiguous.length} tasining artikuli 1C da bir nechta tovarda bor, «1C» tugmasi bilan aniq tovarni tanlang (${a.ambiguous.map((id) => list.services?.find((s) => s.id === id)?.name ?? priceName(id)).join(', ')})`,
      );
    if (a.held.length) parts.push(`${a.held.length} tasi keskin o'zgargan, tasdiq kutmoqda`);
    if (a.currency.length)
      parts.push(`${a.currency.length} tasining valyutasi so'm emas (${a.currency.join(', ')})`);
    setErpNote(`${parts.join('; ')}.${a.updated.length ? ' Tekshirib, «Saqlash»ni bosing.' : ''}`);
  };

  const edit = (next: PriceList) => {
    setList(next);
    setDirty(true);
    setJustSaved(false);
  };
  const setDraft = (d: CatalogDraft) => {
    setDraftState(d);
    setDirty(true);
    setJustSaved(false);
  };

  if (resetToken) return <ResetForm token={resetToken} onDone={leaveReset} fetchImpl={fetchImpl} />;
  if (pending)
    return (
      <ChangePasswordForm
        user={pending}
        forced
        onDone={(u) => void load(u)}
        onCancel={() => void logout()}
        fetchImpl={fetchImpl}
      />
    );
  if (user && changing)
    return (
      <ChangePasswordForm
        user={user}
        forced={false}
        onDone={(u) => {
          setUser(u);
          setChanging(false);
        }}
        onCancel={() => setChanging(false)}
        fetchImpl={fetchImpl}
      />
    );
  if (!user || (!list && user.role !== 'operator')) {
    if (checking) return <main className="mgr-page mgr-login" aria-busy="true" />;
    if (forgot) return <ForgotForm onBack={() => setForgot(false)} fetchImpl={fetchImpl} />;
    return (
      <main className="mgr-page mgr-login">
        <form className="mgr-card mgr-login-card" onSubmit={login}>
          <div className="mgr-login-top">
            <img className="mgr-login-logo" src={logoUrl} alt="Dafna" draggable={false} />
            <ThemeSwitch />
          </div>
          <h1>Xodimlar uchun kirish</h1>
          <p className="mgr-note">Buyurtmalar, materiallar va narxlar</p>
          <label className="mgr-field">
            <span>Login</span>
            <input
              autoComplete="username"
              autoCapitalize="none"
              value={loginName}
              onChange={(e) => setLoginName(e.target.value)}
              data-testid="mgr-login"
            />
          </label>
          <label className="mgr-field">
            <span>Parol</span>
            <input
              type="password"
              autoComplete="current-password"
              value={password}
              onChange={(e) => setPassword(e.target.value)}
              data-testid="mgr-password"
            />
          </label>
          {error && (
            <p className="mgr-error" role="alert">
              {error}
            </p>
          )}
          <Button variant="primary" type="submit" disabled={busy || !loginName.trim() || !password}>
            Kirish
          </Button>
          <button
            type="button"
            className="mgr-link"
            onClick={() => setForgot(true)}
            data-testid="mgr-forgot"
          >
            Parolni unutdim
          </button>
          {/* D-55: the staff come in from the site's own address; the way back */}
          <a className="mgr-link mgr-login-back" href="/" data-testid="mgr-to-site">
            ← Saytga qaytish
          </a>
        </form>
      </main>
    );
  }

  const erpSyncLine = (s: ErpSync) =>
    s.failed
      ? `1C avtomatik (${s.at}): 1C javob bermadi, narxlar o'zgarmadi`
      : [
          `1C avtomatik (${s.at}): ${s.updated} ta narx`,
          ...(s.notFound.length ? [`${s.notFound.length} ta artikul topilmadi`] : []),
          ...(s.noPrice.length ? [`${s.noPrice.length} tasining narxi yo'q`] : []),
          ...(s.currency.length ? [`${s.currency.length} tasi so'mda emas`] : []),
          ...(s.ambiguous?.length ? [`${s.ambiguous.length} tasida aniq tovar tanlanmagan`] : []),
          ...(s.held?.length ? [`${s.held.length} tasi tasdiq kutmoqda`] : []),
        ].join(' · ');

  const status = dirty
    ? "Saqlanmagan o'zgarishlar bor"
    : !list || list.demo || !updatedAt
      ? "Narxlar hali saqlanmagan: saytda sinov narxlari ko'rinmoqda"
      : `Oxirgi saqlash: ${updatedAt}`;
  const toFill = list ? projectsToFill(list, draft) : [];
  // ADR-060: what is left to enter; an operator sees no catalogue, an assistant no work and no %
  const needs =
    list && OFFICE.includes(user.role) ? readiness(list, draft, seesMoney(user.role)) : [];
  const waiting: Partial<Record<Section, number>> = {
    ...needsBySection(needs),
    collections: toFill.length,
  };

  return (
    <ErpContext.Provider value={erp}>
      <MoneyContext.Provider value={seesMoney(user.role)}>
        <div className="mgr-shell">
          <aside className="mgr-side">
            <div className="mgr-brand">
              <img src={logoUrl} alt="Dafna" draggable={false} />
              <span>Admin</span>
              <ThemeSwitch />
            </div>
            {/* ADR-048: the B2B cost calculator, for those who see money */}
            {seesMoney(user.role) && (
              <a
                className="mgr-nav mgr-open-b2b"
                href="/b2b"
                target="_blank"
                rel="noreferrer"
                data-testid="mgr-open-b2b"
              >
                <Calculator className="mgr-icon" aria-hidden />
                <span>B2B tannarx</span>
              </a>
            )}
            <nav aria-label="Bo'limlar">
              {NAV.map((g) => ({
                ...g,
                items: g.items.filter((i) => !i.roles || i.roles.includes(user.role)),
              }))
                .filter((g) => g.items.length > 0)
                .map((g) => (
                  <div className="mgr-nav-group" key={g.group}>
                    <p className="mgr-nav-title">{g.group}</p>
                    {g.items.map(({ id, label, icon: Icon }) => (
                      <button
                        key={id}
                        type="button"
                        className={section === id ? 'mgr-nav active' : 'mgr-nav'}
                        aria-current={section === id ? 'page' : undefined}
                        onClick={() => {
                          setOpenBoard(undefined);
                          setSection(id);
                        }}
                        data-testid={`mgr-tab-${id}`}
                      >
                        <Icon className="mgr-icon" aria-hidden />
                        <span>{label}</span>
                        {!!waiting[id] && (
                          <b className="mgr-nav-count" data-testid={`mgr-nav-count-${id}`}>
                            {waiting[id]}
                          </b>
                        )}
                      </button>
                    ))}
                  </div>
                ))}
            </nav>
            <div className="mgr-user" data-testid="mgr-user">
              {/* ADR-046: straight to the configurator, still signed in; with unsaved changes it
                  opens beside this page, so nothing typed is lost */}
              <a
                className="mgr-nav mgr-open-site"
                href="/"
                target={dirty || Object.keys(typedSizes).length > 0 ? '_blank' : undefined}
                rel="noreferrer"
                data-testid="mgr-open-site"
              >
                <ArrowUpRight className="mgr-icon" aria-hidden />
                <span>Konfiguratorni ochish</span>
              </a>
              <div className="mgr-user-who">
                <span className="mgr-avatar" aria-hidden="true">
                  {initials(user.name)}
                </span>
                <span>
                  <strong>{user.name}</strong>
                  <small>{ROLE_LABEL[user.role]}</small>
                </span>
              </div>
              {user.login !== 'admin' && (
                <button
                  type="button"
                  className="mgr-nav"
                  onClick={() => setChanging(true)}
                  data-testid="mgr-change-password"
                >
                  <Lock className="mgr-icon" aria-hidden />
                  <span>Parolni o&apos;zgartirish</span>
                </button>
              )}
              <button
                type="button"
                className="mgr-nav"
                onClick={() => void logout()}
                data-testid="mgr-logout"
              >
                <LogOut className="mgr-icon" aria-hidden />
                <span>Chiqish</span>
              </button>
            </div>
          </aside>
          <div className="mgr-main">
            <header className="mgr-head">
              <nav className="mgr-breadcrumb" aria-label="Yo'l">
                <span>{GROUP[section]}</span>
                <span aria-hidden="true">›</span>
                <strong>{LABEL[section]}</strong>
              </nav>
              {/* D-47: the catalogue's buttons (an unsaved change still shows on the other pages) */}
              {list && (!OWN_SAVE.includes(section) || dirty) && (
                <>
                  <p
                    className={dirty ? 'mgr-status dirty' : 'mgr-status'}
                    data-testid="mgr-updated"
                  >
                    {status}
                  </p>
                  {/* founder 2026-12-01: the daily automatic 1C refresh and what it could not price */}
                  {list.erpSync && (
                    <p className="mgr-status" data-testid="mgr-erp-sync">
                      {erpSyncLine(list.erpSync)}
                    </p>
                  )}
                  {!OWN_SAVE.includes(section) && (
                    <Button
                      variant="secondary"
                      icon={<RefreshCw className="mgr-icon" aria-hidden />}
                      onClick={() => void pullErp()}
                      disabled={busy}
                      data-testid="mgr-erp-pull"
                    >
                      1C narxlarini olish
                    </Button>
                  )}
                  <Button
                    variant="primary"
                    onClick={() => void save()}
                    disabled={
                      busy || (!dirty && !list.demo && Object.keys(typedSizes).length === 0)
                    }
                    data-testid="mgr-save"
                  >
                    {busy ? 'Saqlanmoqda…' : justSaved ? 'Saqlandi' : 'Saqlash'}
                  </Button>
                </>
              )}
            </header>
            <main className="mgr-page">
              {error && (
                <p className="mgr-error" role="alert">
                  {error}
                </p>
              )}
              {sharedNote && !OWN_SAVE.includes(section) && (
                <p className="mgr-note mgr-erp-note" role="status" data-testid="mgr-shared-note">
                  {sharedNote}
                </p>
              )}
              {erpNote && (
                <p className="mgr-note mgr-erp-note" role="status" data-testid="mgr-erp-note">
                  {erpNote}
                </p>
              )}
              {list && !OWN_SAVE.includes(section) && (
                <PriceAlerts
                  list={list}
                  held={(pulledHeld ?? list.erpSync?.held ?? []).filter(
                    // one taken off the list is asked about no more
                    (h) => !draft.offList?.includes(h.id),
                  )}
                  onAccept={seesMoney(user.role) ? takeHeld : undefined}
                />
              )}
              {/* ADR-057: a new collection waits for the staff */}
              {section === 'home' && toFill.length > 0 && (
                <div className="mgr-card mgr-project-remind" data-testid="mgr-project-remind">
                  <div>
                    <h3>Yangi kolleksiya to&apos;ldirilishi kerak</h3>
                    {toFill.map(({ name, missing }) => (
                      <p className="mgr-sub" key={name}>
                        <strong>{name}</strong>: {missing.map((m) => m.label).join(', ')}
                      </p>
                    ))}
                  </div>
                  <Button variant="primary" onClick={() => setSection('collections')}>
                    To&apos;ldirish
                  </Button>
                </div>
              )}
              {section === 'home' && list && OFFICE.includes(user.role) && (
                <Readiness needs={needs} open={setSection} />
              )}
              {section === 'home' && (
                <HomeSection
                  userName={user.name}
                  fetchImpl={fetchImpl}
                  onOpenOrders={(id) => {
                    setOpenOrder(id ?? null);
                    setSection('orders');
                  }}
                />
              )}
              {section === 'orders' && (
                <OrdersSection
                  fetchImpl={fetchImpl}
                  role={user.role}
                  openId={openOrder}
                  onOpened={() => setOpenOrder(null)}
                />
              )}
              {section === 'materials' && list && (
                <MaterialsSection
                  key={openBoard}
                  openKey={openBoard}
                  toOutside={() => setSection('outside')}
                  list={list}
                  edit={edit}
                  draft={draft}
                  setDraft={setDraft}
                  uploadTexture={(id, image) => managerUploadTexture(id, image, fetchImpl)}
                />
              )}
              {section === 'hardware' && list && (
                <HardwareSection
                  toOutside={() => setSection('outside')}
                  list={list}
                  edit={edit}
                  draft={draft}
                  setDraft={setDraft}
                  uploadTexture={(id, image) => managerUploadTexture(id, image, fetchImpl)}
                />
              )}
              {section === 'outside' && list && (
                <OutsideSection
                  onOpenBoard={(key) => {
                    setOpenBoard(key);
                    setSection('materials');
                  }}
                  list={list}
                  edit={edit}
                  draft={draft}
                  setDraft={setDraft}
                  uploadTexture={(id, image) => managerUploadTexture(id, image, fetchImpl)}
                />
              )}
              {section === 'collections' && list && (
                <ProjectsSection
                  list={list}
                  draft={draft}
                  setDraft={setDraft}
                  uploadTexture={(id, image) => managerUploadTexture(id, image, fetchImpl)}
                  uploadFile={(file) => managerUploadFile(file, fetchImpl)}
                  downloadFile={(id, place) => managerDownloadFile(id, place, fetchImpl)}
                />
              )}
              {section === 'collections' && list && (
                <TypedSizeContext.Provider value={reportTyped}>
                  <CollectionsSection list={list} edit={edit} draft={draft} setDraft={setDraft} />
                </TypedSizeContext.Provider>
              )}
              {section === 'services' && list && seesMoney(user.role) && (
                <ServicesSection list={list} edit={edit} draft={draft} setDraft={setDraft} />
              )}
              {section === 'profit' && list && seesMoney(user.role) && (
                <ProfitSection list={list} edit={edit} fetchImpl={fetchImpl} />
              )}
              {section === 'staff' && user.role === 'admin' && (
                <StaffSection fetchImpl={fetchImpl} />
              )}
              {section === 'stats' && user.role !== 'operator' && (
                <StatsSection fetchImpl={fetchImpl} />
              )}
            </main>
          </div>
        </div>
      </MoneyContext.Provider>
    </ErpContext.Provider>
  );
}
