import {
  FITTING_KINDS,
  trialBoard,
  trialFitting,
  type FittingKind,
  type PriceList,
} from '@dafna/engine';
import { ImagePlus } from 'lucide-react';
import { useContext, useState, type ReactNode } from 'react';
import { Button } from '../ui/Button';
import { ColorField } from './ColorField';
import { ErpContext, pictureWarning } from './erp';
import { isMetre } from './erpApply';
import { shrinkImage } from './image';
import {
  ERRORS,
  FITTING_LABEL,
  NEW_HARDWARE,
  NEW_MATERIAL,
  money,
  type CatalogDraft,
  type HardwareDraft,
  type MaterialDraft,
  type UploadTexture,
} from './model';
import { useMoney } from './money';
import { OUTSIDE_BOARD_MM, slotsOf } from './outside';
import { UploadButton } from './Upload';

/**
 * ADR-058: the forms for what 1C does not have: a fitting (opened on "Furnitura") and a board
 * (on "Materiallar"), and their fields, which "Tashqi tovarlar" shares. A price is entered once: a
 * new thing's in its form, a saved one's on its page.
 */

const unitOf = (k: FittingKind) => (k === 'slide' ? 'juft' : k === 'rail' ? 'metr' : 'dona');

export interface CatalogProps {
  list: PriceList;
  edit: (l: PriceList) => void;
  draft: CatalogDraft;
  setDraft: (d: CatalogDraft) => void;
  uploadTexture?: UploadTexture;
}

/** a form writes into the draft only */
type FormProps = Pick<CatalogProps, 'draft' | 'setDraft' | 'uploadTexture'>;

export const freshKey = () =>
  Math.random().toString(36).slice(2, 10).padEnd(8, '0') + Date.now().toString(36).slice(-4);

export function Modal({
  title,
  onClose,
  children,
}: {
  title: string;
  onClose: () => void;
  children: ReactNode;
}) {
  return (
    <div className="mgr-modal" role="dialog" aria-label={title} data-testid="out-form">
      <div className="mgr-card mgr-modal-card">
        <header className="mgr-modal-head">
          <h3>{title}</h3>
          <Button variant="secondary" onClick={onClose}>
            Yopish
          </Button>
        </header>
        <div className="mgr-out-form">{children}</div>
      </div>
    </div>
  );
}

export function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="mgr-field">
      <span>{label}</span>
      {children}
    </label>
  );
}

/** the photo the customer sees; uploaded at once, kept with the entry on "Saqlash" */
export function PhotoField({
  value,
  onChange,
  onBusy,
  uploadTexture,
  article,
}: {
  value?: string;
  /** its 1C article: the eman.uz picture of it can be taken */
  article?: string;
  onChange: (url: string | undefined) => void;
  /** an upload is under way: the form must wait for it */
  onBusy: (busy: boolean) => void;
  uploadTexture?: UploadTexture;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const api = useContext(ErpContext);
  const fromEman = async () => {
    if (!api || !article) return;
    setBusy(true);
    onBusy(true);
    setError(null);
    const r = await api.copyPicture(article);
    if (r.ok) onChange(r.value);
    else setError(pictureWarning(r.code));
    setBusy(false);
    onBusy(false);
  };
  const pick = async (file: File | undefined) => {
    if (!file || !uploadTexture) return;
    setBusy(true);
    onBusy(true);
    setError(null);
    try {
      const r = await uploadTexture(`out_${freshKey()}`, await shrinkImage(file, 1200));
      if (r.ok) onChange(r.url);
      else setError(ERRORS[r.code] ?? ERRORS.network!);
    } catch {
      setError("Rasmni o'qib bo'lmadi");
    }
    setBusy(false);
    onBusy(false);
  };
  return (
    <div className="mgr-field">
      <span>Rasmi (konfiguratorda shu rasm ko&apos;rinadi)</span>
      {uploadTexture ? (
        <div className="mgr-out-pick">
          {value ? (
            <img src={value} alt="" className="mgr-hw-photo" />
          ) : (
            <ImagePlus className="mgr-icon" aria-hidden />
          )}
          <div>
            <span className="mgr-inline">
              <UploadButton
                label={busy ? 'Yuklanmoqda…' : value ? 'Boshqa rasm' : 'Rasm tanlash'}
                name="Rasmi"
                accept="image/jpeg,image/png,image/webp"
                disabled={busy}
                onFiles={(files) => void pick(files[0])}
                testId="out-photo"
              />
              {api && article && (
                <Button
                  variant="secondary"
                  disabled={busy}
                  onClick={() => void fromEman()}
                  data-testid="out-photo-eman"
                >
                  eman.uz dagi rasmini olish
                </Button>
              )}
              {value && !busy && (
                <button type="button" className="mgr-del" onClick={() => onChange(undefined)}>
                  Olib tashlash
                </button>
              )}
            </span>
            <small>JPG, PNG yoki WebP</small>
          </div>
        </div>
      ) : (
        <p className="mgr-note">Rasm yuklash sozlanmagan.</p>
      )}
      {error && (
        <p className="mgr-error" role="alert">
          {error}
        </p>
      )}
    </div>
  );
}

export function PriceField({
  label,
  value,
  onChange,
  trial,
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
  /** ADR-060 update: the trial price it gets while this field is empty */
  trial?: number;
}) {
  const showMoney = useMoney();
  if (!showMoney)
    return (
      <p className="mgr-note">
        Narxini bosh menejer yozadi.{trial ? ' Ungacha sinov narxida turadi.' : ''}
      </p>
    );
  return (
    <Field label={label}>
      <input
        type="number"
        min={0}
        value={value || ''}
        onChange={(e) => onChange(Math.max(0, Math.round(Number(e.target.value))))}
        data-testid="out-cost"
      />
      {!!trial && !value && (
        <small data-testid="out-trial">
          Narxi noma&apos;lum bo&apos;lsa, bo&apos;sh qoldiring: {money(trial)} so&apos;m sinov
          narxi qo&apos;yiladi.
        </small>
      )}
    </Field>
  );
}

export function Done({
  missing,
  busy,
  onDone,
  label = "Ro'yxatga qo'yish",
}: {
  label?: string;
  /** what still has to be filled in */
  missing: string[];
  busy: boolean;
  onDone: () => void;
}) {
  return (
    <footer className="mgr-out-foot">
      <p className="mgr-note">
        {missing.length > 0
          ? `To'ldiring: ${missing.join(', ')}.`
          : 'Keyin sahifadagi «Saqlash»ni bosing.'}
      </p>
      <Button
        variant="primary"
        disabled={missing.length > 0 || busy}
        onClick={onDone}
        data-testid="out-done"
      >
        {label}
      </Button>
    </footer>
  );
}

export const need = (...x: [boolean, string][]) => x.filter(([ok]) => !ok).map(([, name]) => name);

/** founder 2026-12-30: a photo for a fitting of the collections' own (an added one has its form) */
export function PhotoForm({
  title,
  value,
  article,
  onChange,
  uploadTexture,
  onClose,
}: {
  title: string;
  value?: string;
  article?: string;
  onChange: (url: string | undefined) => void;
  uploadTexture?: UploadTexture;
  onClose: () => void;
}) {
  const [busy, setBusy] = useState(false);
  return (
    <Modal title={title} onClose={onClose}>
      <PhotoField
        value={value}
        article={article}
        onChange={onChange}
        onBusy={setBusy}
        uploadTexture={uploadTexture}
      />
      <Done missing={[]} busy={busy} onDone={onClose} label="Tayyor" />
    </Modal>
  );
}

export function FittingForm({
  draft,
  setDraft,
  uploadTexture,
  index,
  start,
  unit,
  article,
  onClose,
}: FormProps & {
  index?: number;
  /** a new one taken from 1C: what its 1C item says; `unit` = what 1C counts it in */
  start?: Partial<HardwareDraft>;
  unit?: string;
  /** the 1C article of a saved one */
  article?: string;
  onClose: () => void;
}) {
  const old = index === undefined ? undefined : draft.hardware[index];
  const [h, setH] = useState<HardwareDraft>(
    old ?? { ...NEW_HARDWARE, softClose: false, newKey: freshKey(), ...start },
  );
  /** no type until it is chosen: it decides where the fitting lands */
  const [kind, setKind] = useState<FittingKind | ''>(old?.kind ?? start?.kind ?? '');
  const [cost, setCost] = useState(old?.erpPrice ?? start?.erpPrice ?? 0);
  const [busy, setBusy] = useState(false);
  const put = (p: Partial<HardwareDraft>) => setH((x) => ({ ...x, ...p }));

  /** a rail is counted by the metre: the 1C price of a whole bar is not its price */
  const byBar = kind === 'rail' && unit !== undefined && !isMetre(unit);
  const done = () => {
    if (!kind) return;
    const item: HardwareDraft = {
      ...h,
      ...(byBar ? { erpArticle: undefined, erpKey: undefined, erpPrice: undefined } : {}),
      kind,
      brand: h.brand.trim(),
      model: h.model.trim(),
      softClose: (kind === 'hinge' || kind === 'slide') && h.softClose,
      // one taken from 1C without a usable price keeps having none
      ...(h.id === undefined && !(byBar && cost === start?.erpPrice) && (cost > 0 || !h.erpKey)
        ? { erpPrice: cost }
        : {}),
    };
    setDraft({
      ...draft,
      hardware: old
        ? draft.hardware.map((x, i) => (i === index ? item : x))
        : [...draft.hardware, item],
    });
    onClose();
  };

  return (
    <Modal title={old ? 'Furniturani o‘zgartirish' : 'Yangi furnitura'} onClose={onClose}>
      <Field label="Bu nima? *">
        <select
          value={kind}
          // a new one has no place yet; a listed one's places hang on its type
          disabled={old !== undefined}
          onChange={(e) => setKind(e.target.value as FittingKind)}
          data-testid="out-type"
        >
          <option value="">Turini tanlang…</option>
          {FITTING_KINDS.map((k) => (
            <option key={k} value={k}>
              {FITTING_LABEL[k]}
            </option>
          ))}
        </select>
      </Field>
      {start?.note && !old && <p className="mgr-note">{start.note}</p>}
      {byBar && (
        <p className="mgr-note mgr-warn-text" data-testid="out-by-bar">
          1C da bu shtanganing narxi 1 metr uchun emas («{unit}»). 1 metr narxini qo&apos;lda
          yozing.
        </p>
      )}
      {kind && (
        <>
          <div className="mgr-grid">
            <Field label="Brend yoki do'kon *">
              <input
                type="text"
                maxLength={40}
                value={h.brand}
                onChange={(e) => put({ brand: e.target.value })}
                data-testid="out-brand"
              />
            </Field>
            <Field label="Nomi / modeli *">
              <input
                type="text"
                maxLength={60}
                value={h.model}
                onChange={(e) => put({ model: e.target.value })}
                data-testid="out-model"
              />
            </Field>
            {h.id === undefined && (
              <PriceField
                label={`Tannarxi, so'm / ${unitOf(kind)}`}
                value={cost}
                onChange={setCost}
                trial={h.erpArticle && !byBar ? undefined : trialFitting(kind)}
              />
            )}
          </div>
          {(kind === 'hinge' || kind === 'slide') && (
            <label className="mgr-inline">
              <input
                type="checkbox"
                checked={h.softClose}
                onChange={(e) => put({ softClose: e.target.checked })}
              />
              Yumshoq yopiladi
            </label>
          )}
          <PhotoField
            value={h.photoUrl}
            article={h.id === undefined ? h.erpArticle : article}
            onChange={(photoUrl) => put({ photoUrl })}
            onBusy={setBusy}
            uploadTexture={uploadTexture}
          />
          <Field label="Mijoz uchun ma'lumot">
            <textarea
              rows={2}
              maxLength={400}
              value={h.info ?? ''}
              onChange={(e) => put({ info: e.target.value })}
            />
          </Field>
          {slotsOf(kind).length === 0 ? (
            <p className="mgr-note mgr-warn-text" data-testid="out-no-slot">
              Hozirgi kolleksiyalarda bunday furnitura turadigan model yo&apos;q. Ro&apos;yxatga
              saqlanadi, lekin konfiguratorda hali chiqmaydi.
            </p>
          ) : (
            <p className="mgr-note" data-testid="out-fitting-place">
              «Saqlash»dan keyin «Kolleksiyalar»da kolleksiyani oching, «Furnitura» papkasida
              ro&apos;yxatdan qo&apos;shing.
            </p>
          )}
          <Done
            missing={need([h.brand.trim() !== '', 'brend'], [h.model.trim() !== '', 'nomi'])}
            busy={busy}
            onDone={done}
            label={old ? 'Tayyor' : undefined}
          />
        </>
      )}
    </Modal>
  );
}

export function BoardForm({
  draft,
  setDraft,
  uploadTexture,
  onClose,
}: FormProps & { onClose: () => void }) {
  const [m, setM] = useState<MaterialDraft>({
    ...NEW_MATERIAL,
    thicknessMm: OUTSIDE_BOARD_MM,
    erpSheet: { lengthMm: 2750, widthMm: 1830 },
    newKey: freshKey(),
  });
  const [busy, setBusy] = useState(false);
  const put = (p: Partial<MaterialDraft>) => setM((x) => ({ ...x, ...p }));
  const sheet = m.erpSheet!;
  const fits = m.kind === 'ldsp' && m.thicknessMm === OUTSIDE_BOARD_MM;
  const okSize = (v: number) => v >= 300 && v <= 6000;

  return (
    <Modal title="Yangi plita (1C'da yo'q)" onClose={onClose}>
      <div className="mgr-grid">
        <Field label="Nomi (tarjima qilinmaydi) *">
          <input
            type="text"
            maxLength={80}
            value={m.name}
            onChange={(e) => put({ name: e.target.value })}
            data-testid="out-name"
          />
        </Field>
        <PriceField
          label="Tannarxi, so'm / list"
          value={m.erpPrice ?? 0}
          onChange={(erpPrice) => put({ erpPrice })}
          trial={okSize(sheet.lengthMm) && okSize(sheet.widthMm) ? trialBoard(m, sheet) : undefined}
        />
        <Field label="List uzunligi, mm">
          <input
            type="number"
            value={sheet.lengthMm || ''}
            onChange={(e) => put({ erpSheet: { ...sheet, lengthMm: Number(e.target.value) } })}
          />
        </Field>
        <Field label="List eni, mm">
          <input
            type="number"
            value={sheet.widthMm || ''}
            onChange={(e) => put({ erpSheet: { ...sheet, widthMm: Number(e.target.value) } })}
          />
        </Field>
        <Field label="Turi">
          <select
            value={m.kind}
            onChange={(e) => put({ kind: e.target.value as MaterialDraft['kind'] })}
            data-testid="out-board-kind"
          >
            <option value="ldsp">LDSP</option>
            <option value="mdf">MDF / LMDF</option>
          </select>
        </Field>
        <Field label="Qalinligi">
          <select
            value={m.thicknessMm}
            onChange={(e) => put({ thicknessMm: Number(e.target.value) })}
            data-testid="out-board-mm"
          >
            {[16, 16.7, 18, 22, 25].map((t) => (
              <option key={t} value={t}>
                {t} mm
              </option>
            ))}
          </select>
        </Field>
        <Field label="Ko'rinishi">
          <select
            value={m.group}
            onChange={(e) => {
              const wood = e.target.value === 'wood';
              put({ group: wood ? 'wood' : 'plain', grain: wood });
            }}
          >
            <option value="wood">Yog&apos;och (tolasi bor)</option>
            <option value="plain">Bir xil rang</option>
          </select>
        </Field>
        <div className="mgr-field">
          <span>Rangi (rasm bo&apos;lmasa)</span>
          <span className="mgr-inline">
            <ColorField value={m.colorHex} onChange={(colorHex) => put({ colorHex })} />
          </span>
        </div>
      </div>
      <PhotoField
        value={m.erpPicture}
        onChange={(erpPicture) => put({ erpPicture })}
        onBusy={setBusy}
        uploadTexture={uploadTexture}
      />
      <p className="mgr-note" data-testid="out-board-place">
        {fits
          ? '«Saqlash»dan keyin «Kolleksiyalar»da kerakli kolleksiya ranglariga qo‘shasiz.'
          : `Kolleksiya rangi faqat ${OUTSIDE_BOARD_MM} mm LDSP bo'ladi, bu plita ro'yxatda turadi.`}
      </p>
      <Done
        missing={need(
          [m.name.trim() !== '', 'nomi'],
          [okSize(sheet.lengthMm) && okSize(sheet.widthMm), "list o'lchami (300-6000 mm)"],
        )}
        busy={busy}
        onDone={() => {
          setDraft({
            ...draft,
            materials: [...draft.materials, { ...m, name: m.name.trim() }],
          });
          onClose();
        }}
      />
    </Modal>
  );
}
