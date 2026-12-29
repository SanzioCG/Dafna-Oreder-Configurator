import { readGoods } from '../lead/goods';
import { useEffect, useMemo, useRef, useState } from 'react';
import {
  Box,
  ChevronDown,
  ChevronLeft,
  ChevronRight,
  ChevronUp,
  ExternalLink,
  FileText,
  MoreHorizontal,
  RefreshCw,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import type { Role } from '../auth/staffSession';
import { useFresh } from './useFresh';
import { Button } from '../ui/Button';
import { money } from './model';
import { useMoney } from './money';
import { OrderEditor } from './OrderEditor';
import {
  ORDER_STATUSES,
  CANCELLED_STATUS,
  PRODUCTION_STATUS,
  customerName,
  listOrders,
  orderError,
  orderPhone,
  orderPrice,
  orderSource,
  orderTime,
  statusTone,
  revertOrder,
  deleteOrder,
  tashkentDay,
  updateOrder,
  workshopAssemblyPath,
  workshopPdfPath,
  type OrderRow,
  type Person,
  type WorkshopOutcome,
} from './ordersApi';

type Period = 'all' | 'today' | '7' | '30';
/** in this order (an object would put the numeric keys "7", "30" first) */
const PERIODS: [Period, string][] = [
  ['all', 'Butun davr'],
  ['today', 'Bugun'],
  ['7', 'Oxirgi 7 kun'],
  ['30', 'Oxirgi 30 kun'],
];
type Source = 'all' | 'site' | 'kiosk';
const SOURCES: Record<Source, string> = { all: 'Manba: hammasi', site: 'Sayt', kiosk: 'Kiosklar' };
const PAGE_SIZES = [25, 50, 100];

/** a status as a coloured pill (admin.css .mgr-pill) */
export function StatusPill({ status }: { status: string }) {
  return (
    <span className="mgr-pill" data-tone={statusTone(status)}>
      {status}
    </span>
  );
}

/**
 * D-54: who can take an application ("Mas'ul"), operators first; a login no longer in the list
 * (blocked) stays visible as it is
 */
function AssigneeOptions({ people, current }: { people: Person[]; current: string }) {
  const groups: [Role, string][] = [
    ['operator', 'Operatorlar'],
    ['manager', 'Menejerlar'],
    ['assistant', 'Menejerlar (narxsiz)'],
  ];
  return (
    <>
      <option value="">— Biriktirilmagan —</option>
      {current && !people.some((p) => p.login === current) && (
        <option value={current}>{current} (faol emas)</option>
      )}
      {groups.map(([role, label]) => {
        const list = people.filter((p) => p.role === role);
        return list.length === 0 ? null : (
          <optgroup key={role} label={label}>
            {list.map((p) => (
              <option key={p.login} value={p.login}>
                {p.name}
              </option>
            ))}
          </optgroup>
        );
      })}
    </>
  );
}

/** the applications: loaded on opening a section, then kept fresh ("Yangilash" asks at once) */
export function useOrders(fetchImpl?: typeof fetch) {
  const [orders, setOrders] = useState<OrderRow[] | null>(null);
  const [sheetUrl, setSheetUrl] = useState<string | null>(null);
  /** D-54: who an application can be given to (empty for an operator) */
  const [people, setPeople] = useState<Person[]>([]);
  const [error, setError] = useState<string | null>(null);
  const [loading, setLoading] = useState(false);
  const reload = async () => {
    setLoading(true);
    setError(null);
    const r = await listOrders(fetchImpl);
    setLoading(false);
    if (!r.ok) return setError(orderError(r.code));
    setOrders(r.value.orders);
    setSheetUrl(r.value.sheetUrl);
    setPeople(r.value.people);
  };
  useEffect(() => {
    void reload();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [fetchImpl]);
  // a colleague's change (status, note, who works on it) shows up by itself; a failed quiet
  // check changes nothing, and one that started before my own change is dropped
  const changes = useRef(0);
  useFresh(orders !== null && !loading, () => {
    const at = changes.current;
    void listOrders(fetchImpl).then((r) => {
      if (!r.ok || at !== changes.current) return;
      setOrders(r.value.orders);
      setPeople(r.value.people);
    });
  });
  const replace = (o: OrderRow) => {
    changes.current++;
    setOrders((list) => list?.map((x) => (x.ref === o.ref && x.id === o.id ? o : x)) ?? null);
  };
  return { orders, sheetUrl, people, error, loading, reload, replace };
}

/**
 * D-47 "Buyurtmalar" (Figma "Admin / Buyurtmalar"): the applications of the Google Sheet
 * "Arizalar" - tabs by status, search, period / product / source filters, pages; a row opens a
 * drawer with the details, the status and the manager's note (saved to the sheet with the
 * manager's name). The sheet stays the store: nothing is copied anywhere else.
 * D-54: the admin and managers give each application to an operator ("Mas'ul", in the row or the
 * drawer); ADR-031: an operator works on every application, but never gives one out.
 */
export function OrdersSection({
  fetchImpl,
  role,
  openId,
  onOpened,
}: {
  fetchImpl?: typeof fetch;
  /** D-54: the signed-in staff member's role */
  role: Role;
  /** an order to open at once ("Bosh sahifa" row) */
  openId?: string | null;
  onOpened?: () => void;
}) {
  const { orders, sheetUrl, people, error, loading, reload, replace } = useOrders(fetchImpl);
  /** D-54: the admin / a manager (gives applications out); an operator never does */
  const office = role !== 'operator';
  /** ADR-031: the price column (the server gives no prices to the others) */
  const showMoney = useMoney();
  /** D-54: "Mas'ul" filter: 'all', 'none' (nobody yet) or a login */
  const [who, setWho] = useState('all');
  /** D-54: the row being given to someone right now, and why it failed */
  const [assigning, setAssigning] = useState<string | null>(null);
  const [assignError, setAssignError] = useState<string | null>(null);
  const [tab, setTab] = useState<string>('all');
  const [query, setQuery] = useState('');
  const [period, setPeriod] = useState<Period>('all');
  const [product, setProduct] = useState('all');
  const [source, setSource] = useState<Source>('all');
  const [newestFirst, setNewestFirst] = useState(true);
  const [pageSize, setPageSize] = useState(25);
  const [page, setPage] = useState(0);
  const [open, setOpen] = useState<OrderRow | null>(null);

  // "Bosh sahifa" -> this order's drawer
  useEffect(() => {
    if (!openId || !orders) return;
    const o = orders.find((x) => x.id === openId);
    if (o) setOpen(o);
    onOpened?.();
  }, [openId, orders, onOpened]);

  const products = useMemo(
    () => [...new Set((orders ?? []).map((o) => o.product).filter(Boolean))].sort(),
    [orders],
  );

  /** every filter but the status tab (the tabs count what the other filters leave) */
  const filtered = useMemo(() => {
    const q = query.trim().toLowerCase();
    const digits = q.replace(/\D/g, '');
    const today = tashkentDay();
    const since =
      period === 'today'
        ? today
        : period === 'all'
          ? ''
          : tashkentDay(new Date(), -(Number(period) - 1));
    return (orders ?? []).filter((o) => {
      if (since && orderTime(o.createdAt).day < since) return false;
      if (product !== 'all' && o.product !== product) return false;
      if (source === 'site' && o.kiosk) return false;
      if (source === 'kiosk' && !o.kiosk) return false;
      if (who === 'none' ? o.assignee !== '' : who !== 'all' && o.assignee !== who) return false;
      if (!q) return true;
      return (
        o.id.toLowerCase().includes(q) ||
        customerName(o).toLowerCase().includes(q) ||
        (digits.length >= 3 && o.phone.replace(/\D/g, '').includes(digits))
      );
    });
  }, [orders, query, period, product, source, who]);

  const counts = useMemo(() => {
    const c: Record<string, number> = { all: filtered.length };
    for (const s of ORDER_STATUSES) c[s] = 0;
    for (const o of filtered) c[o.status] = (c[o.status] ?? 0) + 1;
    return c;
  }, [filtered]);

  const shown = useMemo(() => {
    const rows = tab === 'all' ? filtered : filtered.filter((o) => o.status === tab);
    return newestFirst ? rows : [...rows].reverse();
  }, [filtered, tab, newestFirst]);

  const pages = Math.max(1, Math.ceil(shown.length / pageSize));
  const at = Math.min(page, pages - 1);
  const slice = shown.slice(at * pageSize, at * pageSize + pageSize);
  // any filter change goes back to the first page
  useEffect(() => setPage(0), [tab, query, period, product, source, who, pageSize]);

  /** D-54: gives an application to someone at once (the row's "Mas'ul") */
  const assign = async (o: OrderRow, assignee: string) => {
    setAssigning(o.id);
    setAssignError(null);
    const r = await updateOrder(o, { assignee }, fetchImpl);
    setAssigning(null);
    if (!r.ok) return setAssignError(orderError(r.code));
    replace(r.value.order);
  };
  const cols = (office ? 10 : 9) - (showMoney ? 0 : 1);

  return (
    <section className="mgr-section" data-testid="mgr-orders">
      <header className="mgr-section-head">
        <div>
          <h2>Buyurtmalar</h2>
          {office ? (
            <p className="mgr-note">
              Saytdan va kiosklardan kelgan arizalar (Google Sheet «Arizalar»). Har arizani
              «Mas&apos;ul» ustunida kimga berilganini belgilang. Holat va izoh jadvalga kim
              o&apos;zgartirgani bilan yoziladi.
            </p>
          ) : (
            <p className="mgr-note">
              Barcha arizalar. Mijozga qo&apos;ng&apos;iroq qilib, holat va izohni shu yerda yozing.
            </p>
          )}
        </div>
        <span className="mgr-inline">
          <Button
            variant="secondary"
            icon={<RefreshCw className="mgr-icon" aria-hidden />}
            onClick={() => void reload()}
            disabled={loading}
            data-testid="orders-reload"
          >
            Yangilash
          </Button>
          {sheetUrl && (
            <a
              className="btn btn-secondary"
              href={sheetUrl}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="orders-sheet"
            >
              <ExternalLink className="mgr-icon" aria-hidden />
              Google Sheetda ochish
            </a>
          )}
        </span>
      </header>
      {(error || assignError) && (
        <p className="mgr-error" role="alert">
          {error ?? assignError}
        </p>
      )}

      <div className="mgr-status-tabs" role="tablist" aria-label="Holat">
        {(['all', ...ORDER_STATUSES] as string[]).map((s) => (
          <button
            key={s}
            type="button"
            role="tab"
            aria-selected={tab === s}
            className={tab === s ? 'active' : undefined}
            onClick={() => setTab(s)}
            data-testid={`orders-tab-${s === 'all' ? 'all' : ORDER_STATUSES.indexOf(s as (typeof ORDER_STATUSES)[number])}`}
          >
            {s === 'all' ? 'Hammasi' : s}
            <span className="mgr-tab-count">{counts[s] ?? 0}</span>
          </button>
        ))}
      </div>

      <div className="mgr-toolbar">
        <span className="mgr-search">
          <Search className="mgr-icon" aria-hidden />
          <input
            type="search"
            placeholder="Qidirish: ID, ism, telefon"
            value={query}
            onChange={(e) => setQuery(e.target.value)}
            aria-label="Qidirish"
            data-testid="orders-search"
          />
        </span>
        <select
          value={period}
          onChange={(e) => setPeriod(e.target.value as Period)}
          aria-label="Davr"
          data-testid="orders-period"
        >
          {PERIODS.map(([k, label]) => (
            <option key={k} value={k}>
              {label}
            </option>
          ))}
        </select>
        <select
          value={product}
          onChange={(e) => setProduct(e.target.value)}
          aria-label="Mahsulot"
          data-testid="orders-product"
        >
          <option value="all">Mahsulot: hammasi</option>
          {products.map((p) => (
            <option key={p} value={p}>
              {p}
            </option>
          ))}
        </select>
        <select
          value={source}
          onChange={(e) => setSource(e.target.value as Source)}
          aria-label="Manba"
          data-testid="orders-source"
        >
          {(Object.keys(SOURCES) as Source[]).map((k) => (
            <option key={k} value={k}>
              {SOURCES[k]}
            </option>
          ))}
        </select>
        {office && (
          <select
            value={who}
            onChange={(e) => setWho(e.target.value)}
            aria-label="Mas'ul"
            data-testid="orders-who"
          >
            <option value="all">Mas&apos;ul: hammasi</option>
            <option value="none">Biriktirilmagan</option>
            {people.map((p) => (
              <option key={p.login} value={p.login}>
                {p.name}
              </option>
            ))}
          </select>
        )}
      </div>

      <div className="mgr-card mgr-table-wrap">
        <table className="mgr-table mgr-orders-table">
          <thead>
            <tr>
              <th>ID</th>
              <th aria-sort={newestFirst ? 'descending' : 'ascending'}>
                <button
                  type="button"
                  className="mgr-sort"
                  onClick={() => setNewestFirst(!newestFirst)}
                  data-testid="orders-sort"
                >
                  Sana
                  {newestFirst ? (
                    <ChevronDown className="mgr-icon" aria-hidden />
                  ) : (
                    <ChevronUp className="mgr-icon" aria-hidden />
                  )}
                </button>
              </th>
              <th>Mijoz</th>
              <th>Mahsulot</th>
              <th>O&apos;lcham, mm</th>
              {showMoney && <th className="mgr-num">Narx, so&apos;m</th>}
              <th>Holat</th>
              {office && <th>Mas&apos;ul</th>}
              <th>Manba</th>
              <th aria-label="Ochish" />
            </tr>
          </thead>
          <tbody>
            {orders === null ? (
              <tr>
                <td colSpan={cols} className="mgr-empty">
                  {loading ? 'Yuklanmoqda…' : '—'}
                </td>
              </tr>
            ) : slice.length === 0 ? (
              <tr>
                <td colSpan={cols} className="mgr-empty">
                  {orders.length === 0
                    ? office
                      ? 'Hali ariza kelmagan.'
                      : 'Sizga hali ariza berilmagan.'
                    : 'Bu filtrlar bo‘yicha ariza yo‘q.'}
                </td>
              </tr>
            ) : (
              slice.map((o) => (
                <tr
                  key={`${o.ref}-${o.id}`}
                  className="mgr-row-open"
                  onClick={() => setOpen(o)}
                  data-testid={`orders-row-${o.id}`}
                >
                  <td className="mgr-order-id">{o.id}</td>
                  <td className="mgr-dim">{orderTime(o.createdAt).short}</td>
                  <td>
                    <span className="mgr-customer">
                      {customerName(o)}
                      <small>{orderPhone(o)}</small>
                      {o.request && (
                        <small className="mgr-request" data-testid={`orders-request-${o.id}`}>
                          {o.request}
                        </small>
                      )}
                    </span>
                  </td>
                  <td>
                    {o.product}
                    {o.quantity > 1 && <small className="mgr-dim"> × {o.quantity}</small>}
                    {readGoods(o.goods).map((g, i) => (
                      <small className="mgr-order-goods" key={i}>
                        + {g.name} × {g.quantity}
                      </small>
                    ))}
                  </td>
                  <td className="mgr-dim">{o.sizeMm}</td>
                  {showMoney && (
                    <td className="mgr-num" data-testid={`orders-price-${o.id}`}>
                      {o.price === null ? (
                        <span className="mgr-dim">—</span>
                      ) : (
                        <>
                          {money(o.price)}
                          {o.priceList.startsWith('demo') && (
                            <small className="mgr-dim mgr-price-demo">sinov narxi</small>
                          )}
                        </>
                      )}
                    </td>
                  )}
                  <td>
                    <StatusPill status={o.status} />
                  </td>
                  {office && (
                    <td onClick={(e) => e.stopPropagation()}>
                      <select
                        className="mgr-assign"
                        value={o.assignee}
                        disabled={assigning === o.id}
                        onChange={(e) => void assign(o, e.target.value)}
                        aria-label={`${o.id}: mas'ul`}
                        data-testid={`orders-assign-${o.id}`}
                      >
                        <AssigneeOptions people={people} current={o.assignee} />
                      </select>
                    </td>
                  )}
                  <td className="mgr-dim">{orderSource(o)}</td>
                  <td>
                    <button
                      type="button"
                      className="mgr-close"
                      aria-label={`${o.id}: ochish`}
                      onClick={(e) => {
                        e.stopPropagation();
                        setOpen(o);
                      }}
                    >
                      <MoreHorizontal className="mgr-icon" aria-hidden />
                    </button>
                  </td>
                </tr>
              ))
            )}
          </tbody>
        </table>
        {shown.length > 0 && (
          <footer className="mgr-pager">
            <span className="mgr-inline">
              <span className="mgr-count" data-testid="orders-range">
                {at * pageSize + 1}–{Math.min(shown.length, (at + 1) * pageSize)} / {shown.length}{' '}
                ta
              </span>
              <select
                value={pageSize}
                onChange={(e) => setPageSize(Number(e.target.value))}
                aria-label="Sahifada"
              >
                {PAGE_SIZES.map((n) => (
                  <option key={n} value={n}>
                    {n} ta
                  </option>
                ))}
              </select>
            </span>
            <span className="mgr-inline mgr-pages">
              <button
                type="button"
                disabled={at === 0}
                onClick={() => setPage(at - 1)}
                aria-label="Oldingi sahifa"
              >
                <ChevronLeft className="mgr-icon" aria-hidden />
              </button>
              {Array.from({ length: pages }, (_, i) => i)
                .filter((i) => pages <= 7 || Math.abs(i - at) <= 2 || i === 0 || i === pages - 1)
                .map((i) => (
                  <button
                    key={i}
                    type="button"
                    className={i === at ? 'active' : undefined}
                    aria-current={i === at ? 'page' : undefined}
                    onClick={() => setPage(i)}
                  >
                    {i + 1}
                  </button>
                ))}
              <button
                type="button"
                disabled={at >= pages - 1}
                onClick={() => setPage(at + 1)}
                aria-label="Keyingi sahifa"
              >
                <ChevronRight className="mgr-icon" aria-hidden />
              </button>
            </span>
          </footer>
        )}
      </div>

      {open && (
        <OrderDrawer
          key={`${open.ref}-${open.id}`}
          order={open}
          office={office}
          admin={role === 'admin'}
          people={people}
          fetchImpl={fetchImpl}
          onClose={() => setOpen(null)}
          onSaved={(o) => {
            replace(o);
            setOpen(o);
          }}
          onDeleted={() => {
            setOpen(null);
            // ADR-037: the rows below moved up in the sheet: their row numbers changed
            void reload();
          }}
        />
      )}
    </section>
  );
}

/** the open application on the right: details, status, note (D-54: who has it) */
function OrderDrawer({
  order,
  office,
  admin = false,
  people,
  fetchImpl,
  onClose,
  onSaved,
  onDeleted,
}: {
  order: OrderRow;
  /** D-54: the admin / a manager can give it to someone */
  office: boolean;
  /** ADR-037: only the admin may delete an application */
  admin?: boolean;
  people: Person[];
  fetchImpl?: typeof fetch;
  onClose: () => void;
  onSaved: (o: OrderRow) => void;
  onDeleted?: () => void;
}) {
  const showMoney = useMoney();
  const [status, setStatus] = useState(order.status);
  const [note, setNote] = useState(order.managerNote);
  const [assignee, setAssignee] = useState(order.assignee);
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [saved, setSaved] = useState(false);
  /** founder 2026-12-03: what the last save did with the workshop */
  const [workshop, setWorkshop] = useState<WorkshopOutcome>(undefined);
  /** ADR-026 update: the product's choices open for a change agreed on the phone */
  const [editing, setEditing] = useState(false);
  const [edited, setEdited] = useState(false);
  /** "Asl holatga qaytarish" asks once more before it writes ('done' = reverted now) */
  const [revert, setRevert] = useState<'idle' | 'confirm' | 'busy' | 'done'>('idle');

  const doRevert = async () => {
    setRevert('busy');
    setError(null);
    const r = await revertOrder(order, fetchImpl);
    if (!r.ok) {
      setRevert('idle');
      return setError(orderError(r.code));
    }
    setRevert('done');
    setEdited(false);
    onSaved(r.value);
  };
  /** ADR-037: "Arizani o'chirish" asks once more, naming the application */
  const [removing, setRemoving] = useState<'idle' | 'confirm' | 'busy'>('idle');
  const doDelete = async () => {
    setRemoving('busy');
    setError(null);
    const r = await deleteOrder(order, fetchImpl);
    if (!r.ok) {
      setRemoving('idle');
      return setError(orderError(r.code));
    }
    onDeleted?.();
  };
  const choice = order.choice;
  // ADR-026 update: not once given to production, nor once cancelled
  const canEdit =
    choice !== undefined && order.status !== PRODUCTION_STATUS && order.status !== CANCELLED_STATUS;
  const changed =
    status !== order.status || note !== order.managerNote || assignee !== order.assignee;
  /** this save gives the application to production: its files go to the workshop */
  const toWorkshop = status === PRODUCTION_STATUS && order.status !== PRODUCTION_STATUS;

  const save = async () => {
    setBusy(true);
    setError(null);
    const r = await updateOrder(
      order,
      {
        ...(status !== order.status ? { status } : {}),
        ...(note !== order.managerNote ? { managerNote: note } : {}),
        ...(office && assignee !== order.assignee ? { assignee } : {}),
      },
      fetchImpl,
    );
    setBusy(false);
    if (!r.ok) return setError(orderError(r.code));
    setSaved(true);
    setWorkshop(r.value.workshop);
    onSaved(r.value.order);
  };

  const facts: [string, string][] = [
    ...(order.request ? ([["So'rov", order.request]] as [string, string][]) : []),
    ['Mahsulot', order.quantity > 1 ? `${order.product} × ${order.quantity}` : order.product],
    // founder 2026-12-03: what the customer saw when sending (ADR-031: who sees money)
    ...(showMoney
      ? ([['Narx', orderPrice(order) ?? '— (narx saqlanmagan)']] as [string, string][])
      : []),
    // ADR-058: chairs and the like: each with its own sum, not in the price above
    ...(order.goods ? ([["Qo'shimcha tovarlar", order.goods]] as [string, string][]) : []),
    ["O'lcham, mm", order.sizeMm],
    ['Korpus', order.corpus],
    // ADR-042: the electric desk has a steel frame instead of doors
    [order.choice?.values.frameColor ? 'Karkas rangi' : 'Eshik / fasad', order.door],
    ['Qismlar', order.sections],
    ['Manba', orderSource(order)],
    ...(order.orderId && order.orderId !== order.id
      ? ([['Buyurtma', `${order.orderId} (${order.orderItem})`]] as [string, string][])
      : []),
    [
      'Telegram',
      order.telegram === 'sent'
        ? 'Yuborilgan'
        : order.telegram === 'failed'
          ? 'Yuborilmagan'
          : 'Kutilmoqda',
    ],
    ['Oxirgi o‘zgartirgan', order.manager || '—'],
    // ADR-026 update: changed on the phone - and what the customer sent
    ...(order.edited
      ? ([
          ["Mahsulot o'zgartirildi", order.edited],
          [
            'Mijoz yuborgan',
            [
              order.original?.sizeMm,
              order.original?.corpus,
              order.original && order.original.quantity > 1
                ? `${order.original.quantity} dona`
                : '',
              order.original && showMoney ? (orderPrice(order.original) ?? 'narxsiz') : '',
            ]
              .filter(Boolean)
              .join(' · '),
          ],
        ] as [string, string][])
      : []),
  ];

  return (
    <>
      <div className="mgr-drawer-backdrop" onClick={onClose} aria-hidden="true" />
      <aside className="mgr-drawer" role="dialog" aria-label={order.id} data-testid="order-drawer">
        <header className="mgr-drawer-head">
          <div>
            <h2>{order.id}</h2>
            <small>{orderTime(order.createdAt).short}</small>
          </div>
          <button type="button" className="mgr-close" onClick={onClose} aria-label="Yopish">
            <X className="mgr-icon" aria-hidden />
          </button>
        </header>
        <div className="mgr-drawer-body mgr-order-body">
          <div className="mgr-card mgr-order-customer">
            <strong>{customerName(order)}</strong>
            <a href={`tel:${order.phone.replace(/[^\d+]/g, '')}`}>{orderPhone(order)}</a>
          </div>
          <dl className="mgr-facts">
            {facts.map(([k, v]) => (
              <div key={k}>
                <dt>{k}</dt>
                <dd>{v || '—'}</dd>
              </div>
            ))}
          </dl>
          {canEdit && !editing && (
            <Button
              variant="secondary"
              onClick={() => {
                setEditing(true);
                setEdited(false);
                setRevert('idle');
              }}
              data-testid="order-edit-open"
            >
              Mahsulotni o&apos;zgartirish
            </Button>
          )}
          {canEdit && editing && choice && (
            <OrderEditor
              order={{ ...order, choice }}
              fetchImpl={fetchImpl}
              onCancel={() => setEditing(false)}
              onSaved={(o) => {
                setEditing(false);
                setEdited(true);
                onSaved(o);
              }}
            />
          )}
          {edited && (
            <p className="mgr-note" role="status" data-testid="order-edit-done">
              {showMoney ? (
                <>
                  Mahsulot o&apos;zgartirildi, narx qayta hisoblandi:{' '}
                  {orderPrice(order) ?? 'narx hisoblanmadi'}
                </>
              ) : (
                <>Mahsulot o&apos;zgartirildi.</>
              )}
            </p>
          )}
          {order.canRevert && !editing && revert !== 'confirm' && revert !== 'busy' && (
            <Button
              variant="text"
              onClick={() => setRevert('confirm')}
              data-testid="order-revert-open"
            >
              Mijoz yuborgan holatga qaytarish
            </Button>
          )}
          {(revert === 'confirm' || revert === 'busy') && (
            <div className="mgr-card mgr-order-edit" data-testid="order-revert">
              <p className="mgr-note">
                O&apos;lcham, rang, soni va narx mijoz yuborgandek bo&apos;ladi:{' '}
                {[order.original?.sizeMm, order.original ? orderPrice(order.original) : null]
                  .filter(Boolean)
                  .join(' · ')}
              </p>
              <div className="mgr-order-edit-actions">
                <Button
                  variant="text"
                  onClick={() => setRevert('idle')}
                  disabled={revert === 'busy'}
                >
                  Bekor qilish
                </Button>
                <Button
                  variant="primary"
                  onClick={() => void doRevert()}
                  disabled={revert === 'busy'}
                  data-testid="order-revert-confirm"
                >
                  {revert === 'busy' ? 'Qaytarilmoqda…' : 'Ha, qaytarish'}
                </Button>
              </div>
            </div>
          )}
          {revert === 'done' && (
            <p className="mgr-note" role="status" data-testid="order-revert-done">
              Mijoz yuborgan holatga qaytarildi
            </p>
          )}
          {/* ADR-051 update: the model and the one drawing in sight, the workshop's own papers folded */}
          <div className="mgr-order-docs">
            {order.modelPath && (
              <a
                className="btn btn-secondary"
                href={order.modelPath}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="order-model"
              >
                <Box className="mgr-icon" aria-hidden />
                3D model
              </a>
            )}
            {/* ADR-026 update: what the workshop would get now, checked before the hand-off */}
            <a
              className="btn btn-secondary"
              href={workshopPdfPath(order)}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="order-workshop-pdf"
            >
              <FileText className="mgr-icon" aria-hidden />
              Chizma (PDF)
            </a>
          </div>
          <details className="mgr-order-more" data-testid="order-more-docs">
            <summary>Boshqa hujjatlar</summary>
            {/* ADR-035: the masters' drawing: views, positions, specification */}
            <a
              href={workshopAssemblyPath(order)}
              target="_blank"
              rel="noopener noreferrer"
              data-testid="order-workshop-assembly"
            >
              <span>Ustalar varag&apos;i (PDF)</span>
              <small>Detallar va furnitura ro&apos;yxati, sex uchun</small>
            </a>
            {order.pdfPath && (
              <a
                href={order.pdfPath}
                target="_blank"
                rel="noopener noreferrer"
                data-testid="order-pdf"
              >
                <span>Yig&apos;ish yo&apos;riqnomasi (PDF)</span>
                <small>Mebelni qadam-baqadam yig&apos;ish</small>
              </a>
            )}
          </details>
          {office && (
            <label className="mgr-field">
              <span>Mas&apos;ul (kim qo&apos;ng&apos;iroq qiladi)</span>
              <select
                value={assignee}
                onChange={(e) => {
                  setAssignee(e.target.value);
                  setSaved(false);
                }}
                data-testid="order-assignee"
              >
                <AssigneeOptions people={people} current={order.assignee} />
              </select>
            </label>
          )}
          <label className="mgr-field">
            <span>Holat</span>
            <select
              value={status}
              onChange={(e) => {
                setStatus(e.target.value);
                setSaved(false);
              }}
              data-testid="order-status"
            >
              {/* an old value typed in the sheet by hand stays visible */}
              {!(ORDER_STATUSES as readonly string[]).includes(order.status) && (
                <option value={order.status}>{order.status}</option>
              )}
              {ORDER_STATUSES.map((s) => (
                <option key={s} value={s}>
                  {s}
                </option>
              ))}
            </select>
          </label>
          <label className="mgr-field">
            <span>Menejer izohi</span>
            <textarea
              rows={4}
              maxLength={1000}
              value={note}
              onChange={(e) => {
                setNote(e.target.value);
                setSaved(false);
              }}
              placeholder="Masalan: o'lchovga 26-noyabr, 15:00"
              data-testid="order-note"
            />
          </label>
          {toWorkshop && (
            <p className="mgr-note mgr-workshop-note" data-testid="order-workshop-hint">
              Saqlaganda chizma (PDF) va GibLab fayli sexga Telegram orqali yuboriladi. Telefonda
              kelishilgan o&apos;zgarishlarni avval izohga yozing — sex ham uni ko&apos;radi.
            </p>
          )}
          {admin && removing === 'idle' && (
            <Button
              variant="text"
              className="mgr-danger-text"
              icon={<Trash2 className="mgr-icon" aria-hidden />}
              onClick={() => setRemoving('confirm')}
              data-testid="order-delete-open"
            >
              Arizani o&apos;chirish
            </Button>
          )}
          {admin && removing !== 'idle' && (
            <div className="mgr-card mgr-order-edit mgr-danger-card" data-testid="order-delete">
              <p className="mgr-note">
                <strong>{order.id}</strong> ({customerName(order)}) Google Sheetdan butunlay
                o&apos;chiriladi. Faqat test yoki keraksiz arizalarni o&apos;chiring.
              </p>
              <div className="mgr-order-edit-actions">
                <Button
                  variant="text"
                  onClick={() => setRemoving('idle')}
                  disabled={removing === 'busy'}
                >
                  Bekor qilish
                </Button>
                <Button
                  variant="primary"
                  className="mgr-danger-btn"
                  onClick={() => void doDelete()}
                  disabled={removing === 'busy'}
                  data-testid="order-delete-confirm"
                >
                  {removing === 'busy' ? "O'chirilmoqda…" : "Ha, o'chirish"}
                </Button>
              </div>
            </div>
          )}
          {error && (
            <p className="mgr-error" role="alert">
              {error}
            </p>
          )}
        </div>
        <footer className="mgr-drawer-foot">
          <p className="mgr-note" data-testid="order-saved">
            {!saved
              ? 'Google Sheetga yoziladi'
              : workshop === 'sent'
                ? 'Sexga yuborildi: PDF va GibLab'
                : workshop === 'off'
                  ? 'Holat saqlandi. Telegram ulanmagan: sexga fayl yuborilmadi'
                  : 'Jadvalga yozildi'}
          </p>
          <Button
            variant="primary"
            onClick={() => void save()}
            disabled={busy || !changed}
            data-testid="order-save"
          >
            {busy ? 'Saqlanmoqda…' : toWorkshop ? 'Sexga topshirish' : 'Saqlash'}
          </Button>
        </footer>
      </aside>
    </>
  );
}
