import type { PriceList } from '@dafna/engine';
import { useContext, useState } from 'react';
import { Button } from '../ui/Button';
import { boardType } from './boardType';
import { guessFromName, quickDraft, type ErpRow } from './ErpCatalogSection';
import { ERP_ERRORS, ErpContext, ErpPicker, pictureWarning, type ErpItem } from './erp';
import { money, type MaterialDraft } from './model';
import { useMoney } from './money';

/** the thickness a 1C name states ("16мм", "22 мм"); null when it states none */
export const statedThickness = (name: string): number | null => {
  const t = /(\d{1,2}(?:[.,]\d)?)\s*мм/i.exec(name)?.[1];
  return t ? Number(t.replace(',', '.')) : null;
};

/** why a 1C item cannot be a decor of the collection (null: it can) */
export function misfit(name: string, thicknesses: number[]): string | null {
  if (boardType(name) !== 'ldsp')
    return 'Bu tovar ЛДСП emas: kolleksiya modellari faqat ЛДСП plitadan yasaladi';
  const t = statedThickness(name);
  if (t !== null && !thicknesses.includes(t))
    return `Bu plita ${t} mm, kolleksiyaga ${thicknesses.join(' yoki ')} mm kerak`;
  return null;
}

/**
 * ADR-045 (user 2026-12-23): a board is searched in 1C and put straight into the collection: the
 * original name, price and sheet size come from the 1C item, its photo from eman.uz. Without a
 * photo the manager sets the colour, so a customer never sees a made-up one.
 */
export function BoardFromErp({
  list,
  thicknesses,
  onAdd,
  onClose,
}: {
  list: PriceList;
  thicknesses: number[];
  onAdd: (board: MaterialDraft, warning?: string) => void;
  onClose: () => void;
}) {
  const api = useContext(ErpContext)!;
  const showMoney = useMoney();
  const [row, setRow] = useState<ErpRow | null>(null);
  const [picture, setPicture] = useState<string | null>(null);
  const [color, setColor] = useState('');
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const pick = async (item: ErpItem) => {
    // an item without an article is linked by its key; its name stands for the code
    const article = item.article || item.name.slice(0, 40);
    setRow({ ...item, article, price: null, currency: null, stock: null });
    setError(null);
    setBusy(true);
    const [p, pics] = await Promise.all([
      api.prices([item.key]),
      item.article ? api.pictures([item.article]) : null,
    ]);
    setBusy(false);
    if (!p.ok) setError(ERP_ERRORS[p.code] ?? ERP_ERRORS.network!);
    const found = p.ok ? p.value[item.key] : undefined;
    if (found) setRow({ ...item, ...found, article, name: item.name });
    setPicture((pics?.ok && pics.value[item.article]) || null);
  };

  if (!row)
    return (
      <ErpPicker
        api={api}
        scope={{ group: 'material', sub: 'ldsp' }}
        onPick={(_article, _key, item) => void pick(item)}
        onClose={onClose}
      />
    );

  const problem = misfit(row.name, thicknesses);
  const sheet = guessFromName(row.name).sheet;
  const draft = quickDraft(row, 'material', list);
  const board = draft?.type === 'material' ? draft.item : null;

  const add = async () => {
    if (!board) return;
    let erpPicture: string | undefined;
    let warning: string | undefined;
    if (picture) {
      setBusy(true);
      const r = await api.copyPicture(row.article);
      setBusy(false);
      if (r.ok) erpPicture = r.value;
      else {
        // no photo after all: the colour is asked for instead
        setPicture(null);
        return setError(pictureWarning(r.code));
      }
    }
    if (row.price === null && showMoney)
      warning = "1C da narxi yo'q: mijoz «Narxni menejer aytadi» yozuvini ko'radi";
    onAdd(
      {
        ...board,
        thicknessMm: statedThickness(row.name) ?? thicknesses[0]!,
        ...(color ? { colorHex: color } : {}),
        erpPicture,
      } as MaterialDraft,
      warning,
    );
  };

  return (
    <div
      className="mgr-modal"
      role="dialog"
      aria-label="Kolleksiyaga qo'shish"
      data-testid="mgr-board-erp"
    >
      <div className="mgr-card mgr-modal-card">
        <header className="mgr-modal-head">
          <h3>Kolleksiyaga qo&apos;shish</h3>
          <Button variant="secondary" onClick={onClose}>
            Yopish
          </Button>
        </header>
        <p>
          <strong>{row.name}</strong>
        </p>
        <p className="mgr-note" data-testid="mgr-board-facts">
          artikul {row.article} · list {sheet.lengthMm} × {sheet.widthMm} mm
          {showMoney &&
            !busy &&
            ` · ${board?.erpPrice ? `${money(board.erpPrice)} so'm` : "narxi yo'q"}`}
        </p>
        {problem && (
          <p className="mgr-error" role="alert">
            {problem}.
          </p>
        )}
        {error && (
          <p className="mgr-error" role="alert">
            {error}
          </p>
        )}
        {!problem && !busy && picture && <img className="mgr-pic" src={picture} alt="" />}
        {!problem && !busy && !picture && (
          <label className="mgr-field">
            <span>eman.uz da rasmi yo&apos;q. Mijoz ko&apos;radigan rangni tanlang</span>
            <input
              type="color"
              value={color || '#ffffff'}
              onChange={(e) => setColor(e.target.value)}
              data-testid="mgr-board-color"
            />
          </label>
        )}
        <div className="mgr-inline">
          <Button variant="secondary" onClick={() => setRow(null)}>
            Boshqasini izlash
          </Button>
          <Button
            variant="primary"
            disabled={busy || problem !== null || !board || (!picture && !color)}
            onClick={() => void add()}
            data-testid="mgr-board-add"
          >
            {busy ? 'Yuklanmoqda…' : "Qo'shish"}
          </Button>
        </div>
      </div>
    </div>
  );
}
