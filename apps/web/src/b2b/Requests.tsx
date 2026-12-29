import { Plus, Trash2 } from 'lucide-react';
import { useState, type FormEvent } from 'react';
import { money } from '../manager/model';
import { Button } from '../ui/Button';
import { Dialog } from './Dialog';
import { MAX_B2B_REQUESTS } from './limits';
import { NO_NAME, type RequestsState } from './requests';
import { Thumb } from './Thumb';

const day = (iso: string) => {
  const d = new Date(iso);
  const two = (n: number) => String(n).padStart(2, '0');
  return `${two(d.getDate())}.${two(d.getMonth() + 1)}.${d.getFullYear()}`;
};
export const countOf = (lines: { quantity: number }[]) =>
  `${lines.length} xil, ${lines.reduce((s, l) => s + l.quantity, 0)} dona`;

/** Every customer's request kept in this browser. */
export function Requests({ state, onNew }: { state: RequestsState; onNew: () => void }) {
  const { requests } = state;
  if (requests.length === 0)
    return (
      <div className="b2b-empty">
        <h2>Hali so&apos;rov yo&apos;q</h2>
        <p>
          Har mijozga bitta so&apos;rov oching. Mebel, kreslo va boshqa hamma narsasi shunga
          yig&apos;iladi, tannarxi darrov chiqadi.
        </p>
        <Button variant="primary" onClick={onNew} data-testid="b2b-new">
          Yangi so&apos;rov
        </Button>
      </div>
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
      <ul className="b2b-requests">
        {requests.map((r) => (
          <li key={r.id}>
            <button type="button" onClick={() => state.open(r.id)} data-testid="b2b-request">
              <span>
                <strong>{r.name || NO_NAME}</strong>
                <small>
                  {day(r.at)}, {r.lines.length > 0 ? countOf(r.lines) : "hali bo'sh"}
                </small>
              </span>
              <span className="b2b-thumbs">
                {r.lines.slice(0, 6).map((l) => (
                  <Thumb key={l.id} line={l} />
                ))}
              </span>
              <b>{r.total !== null && r.lines.length > 0 ? `${money(r.total)} so'm` : ''}</b>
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

export function NewRequest({
  onCreate,
  onClose,
}: {
  onCreate: (name: string) => void;
  onClose: () => void;
}) {
  const [name, setName] = useState('');
  const submit = (e: FormEvent) => {
    e.preventDefault();
    onCreate(name);
  };
  return (
    <Dialog title="Yangi so'rov" onClose={onClose}>
      <form className="b2b-new" onSubmit={submit}>
        <label className="mgr-field">
          <span>Mijoz yoki tashkilot nomi</span>
          <input
            type="text"
            value={name}
            autoFocus
            autoComplete="off"
            maxLength={80}
            onChange={(e) => setName(e.target.value)}
            data-testid="b2b-customer"
          />
        </label>
        <p className="mgr-sub">Nomini keyin ham yozish yoki o&apos;zgartirish mumkin.</p>
        <Button variant="primary" type="submit" data-testid="b2b-create">
          Ochish va narsa qo&apos;shish
        </Button>
      </form>
    </Dialog>
  );
}
