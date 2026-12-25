import type { CostGroup, CostLine } from '@dafna/engine';
import { SlidersHorizontal, TriangleAlert } from 'lucide-react';
import { useState } from 'react';
import { MAX_B2B_QUANTITY } from './limits';
import { money } from '../manager/model';
import { priceName } from '../manager/PriceAlerts';
import { modelName } from '../state/models';
import type { Configurator } from '../state/useConfigurator';
import { Button } from '../ui/Button';
import type { CostAnswer, CostReport } from './b2bApi';
import { SOURCE, amount, lineName, unitName } from './labels';

const GROUPS: { id: CostGroup; label: string }[] = [
  { id: 'board', label: 'Plita' },
  { id: 'edge', label: 'Kromka' },
  { id: 'hardware', label: 'Furnitura' },
  { id: 'work', label: 'Ishlar' },
];

const ERRORS: Record<string, string> = {
  unauthorized: 'Kirish muddati tugadi. Sahifani yangilab, qayta kiring',
  forbidden: "Tannarxni ko'rishga ruxsat yo'q",
  rate_limited: "So'rovlar juda ko'p. Bir necha daqiqadan keyin urinib ko'ring",
};

/** What the furniture on screen costs to make, line by line, with the trial prices marked. */
export function CostPanel({
  config,
  cost,
  quantity,
  onQuantity,
  onItems,
}: {
  config: Configurator;
  cost: CostAnswer;
  quantity: number;
  onQuantity: (n: number) => void;
  onItems: () => void;
}) {
  const { widthMm, depthMm, heightMm } = config.view;
  const r = config.hasErrors ? null : cost.report;
  return (
    <section className="b2b-cost" aria-label="Tannarx">
      <div>
        <h2>{modelName(config.template, 'uz')}</h2>
        <p className="mgr-sub">
          {widthMm} × {depthMm} × {heightMm} mm
        </p>
      </div>
      {config.hasErrors ? (
        <p className="mgr-error" role="alert">
          Bu o&apos;lchamda mebel yig&apos;ilmaydi. O&apos;lchamni o&apos;zgartiring.
        </p>
      ) : cost.error ? (
        <div className="b2b-failed" role="alert">
          <p className="mgr-error">
            {ERRORS[cost.error] ??
              "Tannarx hisoblanmadi. Internetni tekshirib, qayta urinib ko'ring"}
          </p>
          <Button onClick={cost.retry}>Qayta urinish</Button>
        </div>
      ) : null}
      <div className="b2b-total" data-stale={cost.stale || undefined} aria-live="polite">
        <div>
          <span>Tannarx, 1 dona</span>
          <strong data-testid="b2b-total">{r ? `${money(r.total)} so'm` : '—'}</strong>
        </div>
        <Quantity value={quantity} onChange={onQuantity} />
        {quantity > 1 && (
          <div>
            <span>Jami, {quantity} dona</span>
            <strong className="b2b-order" data-testid="b2b-order">
              {r ? `${money(r.orderTotal)} so'm` : '—'}
            </strong>
          </div>
        )}
        {r && quantity > 1 && r.quantity === quantity && r.alone > r.total && (
          <p className="mgr-sub">
            Bittadan qilinsa {money(r.alone)} so&apos;m. Birga kesilganda plita kamroq ketadi.
          </p>
        )}
      </div>
      {r && <Trust report={r} />}
      {r &&
        GROUPS.map(({ id, label }) => {
          const lines = r.lines.filter((l) => l.group === id);
          if (lines.length === 0) return null;
          const sum = lines.reduce((s, l) => s + (l.on ? l.cost : 0), 0);
          return (
            <div className="b2b-group" key={id} data-testid={`b2b-group-${id}`}>
              <h3>
                <span>{label}</span>
                <span>{money(sum)}</span>
              </h3>
              <ul>
                {lines.map((l) => (
                  <Line key={`${l.item}-${l.ref}`} line={l} />
                ))}
              </ul>
            </div>
          );
        })}
      {r && r.boards.length > 0 && (
        <p className="mgr-sub">
          Plita butun listlar bilan hisoblanadi.{' '}
          {quantity > 1 ? `${quantity} donaga` : 'Shu mebelga'}{' '}
          {r.boards.reduce((s, b) => s + b.sheets, 0)} ta list ketadi.
        </p>
      )}
      {r && r.uncounted.length > 0 && (
        <p className="mgr-sub" data-testid="b2b-uncounted">
          Hali hisobda yo&apos;q:{' '}
          {r.uncounted.map((u) => `${priceName(u.ref)} (${u.qty} ta)`).join(', ')}.
        </p>
      )}
      <Button
        icon={<SlidersHorizontal className="mgr-icon" aria-hidden />}
        onClick={onItems}
        data-testid="b2b-items-open"
      >
        Hisobga nimalar kirishini tanlash
      </Button>
    </section>
  );
}

function Quantity({ value, onChange }: { value: number; onChange: (n: number) => void }) {
  const [text, setText] = useState(String(value));
  return (
    <label>
      <span>Soni</span>
      <input
        type="text"
        inputMode="numeric"
        value={text}
        onChange={(e) => {
          const digits = e.target.value.replace(/\D/g, '').slice(0, 3);
          const n = Math.min(MAX_B2B_QUANTITY, Number(digits));
          setText(digits && n >= 1 ? String(n) : digits);
          if (n >= 1) onChange(n);
        }}
        onBlur={() => setText(String(value))}
        data-testid="b2b-quantity"
      />
    </label>
  );
}

/** How far the number can be trusted. */
function Trust({ report }: { report: CostReport }) {
  const share = report.total > 0 ? Math.round((report.demo / report.total) * 100) : 0;
  const problems = report.problems.map((p) => (p === 'configuration' ? "o'lcham" : priceName(p)));
  if (share === 0 && report.unpriced === 0 && problems.length === 0) return null;
  return (
    <div className="b2b-trust" role="note" data-testid="b2b-trust">
      <TriangleAlert className="mgr-icon" aria-hidden />
      <div>
        {report.demo > 0 && (
          <p>
            <strong>{share > 0 ? `${share}%` : '1% dan kami'} sinov narxida.</strong> Mijozga bu
            raqam bilan narx aytmang.
          </p>
        )}
        {report.unpriced > 0 && (
          <p>{report.unpriced} ta bandning narxi kiritilmagan, hisobda 0 turibdi.</p>
        )}
        {problems.length > 0 && <p>Hisob to&apos;liq emas, tekshiring: {problems.join(', ')}.</p>}
      </div>
    </div>
  );
}

function Line({ line }: { line: CostLine }) {
  const source = SOURCE[line.source];
  const how =
    line.unit === 'pct'
      ? `xarajatlardan ${amount(line.unitPrice)}%`
      : line.unit === 'product'
        ? '1 mahsulotga'
        : line.sheets !== undefined
          ? `${amount(line.sheets)} list × ${money(line.unitPrice)}`
          : `${amount(line.qty)} ${unitName(line)} × ${money(line.unitPrice)}`;
  return (
    <li data-off={!line.on || undefined}>
      <span className="b2b-line-name">
        {lineName(line)}
        <small>
          {how}
          {line.on ? (
            <em className={`b2b-tag ${line.source}`} title={source.title}>
              {source.label}
            </em>
          ) : (
            <em className="b2b-tag">hisobga olinmaydi</em>
          )}
        </small>
      </span>
      <span className="b2b-line-cost">{line.on ? money(line.cost) : '—'}</span>
    </li>
  );
}
