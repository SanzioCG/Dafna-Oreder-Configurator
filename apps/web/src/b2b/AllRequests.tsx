import { Plus, Trash2 } from 'lucide-react';
import { money } from '../manager/model';
import { Button } from '../ui/Button';
import { day } from './day';
import { MAX_B2B_REQUESTS } from './limits';
import { STATES } from './offer';
import { NO_NAME, type CustomerRequest, type RequestsState } from './requests';
import { Thumb } from './Thumb';

/** where the talk with the customer stands */
const standing = (r: CustomerRequest) => {
  const last = r.offers.at(-1);
  if (last) return STATES[last.state];
  return r.lines.length > 0 ? 'Taklif tayyorlanmoqda' : "Mebel qo'shilmagan";
};
export const countOf = (lines: { quantity: number }[]) =>
  `${lines.length} xil, ${lines.reduce((s, l) => s + l.quantity, 0)} dona`;

/** Every customer's request kept in this browser. */
export function Requests({ state, onNew }: { state: RequestsState; onNew: () => void }) {
  const { requests } = state;
  if (requests.length === 0)
    return (
      <main className="b2b-empty">
        <h2>Hali so&apos;rov yo&apos;q</h2>
        <p>
          Har mijozga bitta so&apos;rov oching. Mebel, kreslo va boshqa hamma narsasi shunga
          yig&apos;iladi: tannarxi, rasmlari va mijozga taklif.
        </p>
        <Button variant="primary" onClick={onNew} data-testid="b2b-new">
          Yangi so&apos;rov
        </Button>
      </main>
    );
  return (
    <main className="b2b-page">
      <div className="b2b-page-head">
        <h2>So&apos;rovlar</h2>
        <Button
          variant="primary"
          icon={<Plus className="mgr-icon" aria-hidden />}
          onClick={onNew}
          disabled={requests.length >= MAX_B2B_REQUESTS}
          data-testid="b2b-new"
        >
          Yangi so&apos;rov
        </Button>
      </div>
      {requests.length >= MAX_B2B_REQUESTS && (
        <p className="b2b-hint" role="status">
          Bu brauzerga {MAX_B2B_REQUESTS} ta so&apos;rov sig&apos;adi. Yangisini ochish uchun
          keraksizini o&apos;chiring.
        </p>
      )}
      <ul className="b2b-requests">
        {requests.map((r) => (
          <li key={r.id}>
            <button type="button" onClick={() => state.open(r.id)} data-testid="b2b-request">
              <span>
                <strong>{r.name || NO_NAME}</strong>
                <small>
                  {[day(r.at), r.lines.length > 0 && countOf(r.lines)].filter(Boolean).join(', ')}
                </small>
                <em className="b2b-tag">{standing(r)}</em>
              </span>
              <span className="b2b-thumbs">
                {r.lines.slice(0, 6).map((l) => (
                  <Thumb key={l.id} line={l} />
                ))}
              </span>
              <Sum of={r} />
            </button>
            <button
              type="button"
              className="b2b-icon-btn"
              aria-label={`${r.name || NO_NAME}: so'rovni o'chirish`}
              title="So'rovni o'chirish"
              onClick={() => state.drop(r)}
            >
              <Trash2 className="mgr-icon" aria-hidden />
            </button>
          </li>
        ))}
      </ul>
      <p className="mgr-sub">
        So&apos;rovlar shu kompyuterning brauzerida saqlanadi, boshqa kompyuterda ko&apos;rinmaydi.
      </p>
    </main>
  );
}

/** what the customer was offered; before that, what it costs to make */
function Sum({ of: r }: { of: CustomerRequest }) {
  const last = r.offers.at(-1);
  const sum = last?.total ?? (r.lines.length > 0 ? r.total : null);
  if (sum === null) return <b />;
  return (
    <b>
      {money(sum)} so&apos;m<small>{last ? 'taklif' : 'tannarx'}</small>
    </b>
  );
}
