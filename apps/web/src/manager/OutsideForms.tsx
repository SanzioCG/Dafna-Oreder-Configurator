import { FITTING_KINDS, type FittingKind, type PriceList } from '@dafna/engine';
import { useState, type ReactNode } from 'react';
import { Button } from '../ui/Button';
import { ColorField } from './ColorField';
import { shrinkImage } from './image';
import {
  ERRORS,
  FITTING_LABEL,
  NEW_HARDWARE,
  NEW_MATERIAL,
  draftRef,
  newRef,
  type CatalogDraft,
  type HardwareDraft,
  type MaterialDraft,
  type UploadTexture,
} from './model';
import { useMoney } from './money';
import {
  OUTSIDE_BOARD_MM,
  addDecor,
  boardFamilies,
  putInSlots,
  slotsOf,
  slotsWith,
} from './outside';

/**
 * ADR-058: the forms for what 1C does not have: a fitting (opened on "Furnitura") and a board
 * (on "Materiallar"), and their fields, which "Tashqi tovarlar" shares. A price is entered once: a
 * new thing's in its form, a saved one's on its page.
 */

/** what to keep in mind so that the part fits the drawn model; the 3D stays as drawn */
const FIT_HINT: Partial<Record<FittingKind, string>> = {
  hinge: "Yangi petlya o'rniga qo'yiladigani bilan bir xil turda bo'lsin (0 mm yoki 18 mm).",
  slide: "Uzunligi modeldagi tortmaga mos bo'lsin.",
  hanger:
    "Uzunligi o'rniga qo'yiladigan ilgichnikidek bo'lsin, aks holda shkafga sig'masligi mumkin.",
  handle:
    "Teshiklari orasi o'rniga qo'yiladigan tutqichnikidek bo'lsin, aks holda teshik mos kelmaydi.",
  foot: "Balandligi o'rniga qo'yiladigan oyoqchanikidek bo'lsin, aks holda mebel balandligi o'zgaradi.",
};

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
}: {
  value?: string;
  onChange: (url: string | undefined) => void;
  /** an upload is under way: the form must wait for it */
  onBusy: (busy: boolean) => void;
  uploadTexture?: UploadTexture;
}) {
  const [busy, setBusy] = useState(false);
  const [error, setError] = useState<string | null>(null);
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
      {value && <img src={value} alt="" className="mgr-hw-photo" />}
      {uploadTexture ? (
        <input
          type="file"
          accept="image/jpeg,image/png,image/webp"
          disabled={busy}
          onChange={(e) => void pick(e.target.files?.[0])}
          aria-label="Rasmi"
          data-testid="out-photo"
        />
      ) : (
        <p className="mgr-note">Rasm yuklash sozlanmagan.</p>
      )}
      {busy && <p className="mgr-note">Rasm yuklanmoqda…</p>}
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
}: {
  label: string;
  value: number;
  onChange: (v: number) => void;
}) {
  const showMoney = useMoney();
  if (!showMoney) return <p className="mgr-note">Narxini bosh menejer yozadi.</p>;
  return (
    <Field label={label}>
      <input
        type="number"
        min={0}
        value={value || ''}
        onChange={(e) => onChange(Math.max(0, Math.round(Number(e.target.value))))}
        data-testid="out-cost"
      />
    </Field>
  );
}

export function Families({
  legend,
  all,
  value,
  onChange,
}: {
  legend: string;
  all: string[];
  value: string[];
  onChange: (v: string[]) => void;
}) {
  return (
    <fieldset className="mgr-out-checks">
      <legend>{legend}</legend>
      {all.map((f) => (
        <label key={f}>
          <input
            type="checkbox"
            checked={value.includes(f)}
            onChange={(e) =>
              onChange(e.target.checked ? [...value, f] : value.filter((x) => x !== f))
            }
            data-testid={`out-family-${f}`}
          />
          {f}
        </label>
      ))}
    </fieldset>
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
    <>
      {missing.length > 0 && <p className="mgr-note">To&apos;ldiring: {missing.join(', ')}.</p>}
      <Button
        variant="primary"
        disabled={missing.length > 0 || busy}
        onClick={onDone}
        data-testid="out-done"
      >
        {label}
      </Button>
      <p className="mgr-note">Keyin sahifadagi «Saqlash»ni bosing.</p>
    </>
  );
}

export const need = (...x: [boolean, string][]) => x.filter(([ok]) => !ok).map(([, name]) => name);

export function FittingForm({
  draft,
  setDraft,
  uploadTexture,
  index,
  onClose,
}: FormProps & { index?: number; onClose: () => void }) {
  const old = index === undefined ? undefined : draft.hardware[index];
  const [h, setH] = useState<HardwareDraft>(
    old ?? { ...NEW_HARDWARE, softClose: false, newKey: freshKey() },
  );
  /** no type until it is chosen: it decides where the fitting lands */
  const [kind, setKind] = useState<FittingKind | ''>(old?.kind ?? '');
  const slots = kind ? slotsOf(kind) : [];
  const [chosen, setChosen] = useState<string[]>(() =>
    old ? slotsWith(draft.collections, slotsOf(old.kind), draftRef(old) ?? '') : [],
  );
  const [cost, setCost] = useState(old?.erpPrice ?? 0);
  const [busy, setBusy] = useState(false);
  const put = (p: Partial<HardwareDraft>) => setH((x) => ({ ...x, ...p }));

  const done = () => {
    if (!kind) return;
    const item: HardwareDraft = {
      ...h,
      kind,
      brand: h.brand.trim(),
      model: h.model.trim(),
      softClose: (kind === 'hinge' || kind === 'slide') && h.softClose,
      // one taken from 1C without a usable price keeps having none
      ...(h.id === undefined && (cost > 0 || !h.erpKey) ? { erpPrice: cost } : {}),
    };
    setDraft({
      ...draft,
      hardware: old
        ? draft.hardware.map((x, i) => (i === index ? item : x))
        : [...draft.hardware, item],
      collections: putInSlots(draft.collections, slots, chosen, draftRef(item)!),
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
          onChange={(e) => {
            setKind(e.target.value as FittingKind);
            setChosen([]);
          }}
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
            onChange={(photoUrl) => put({ photoUrl })}
            onBusy={setBusy}
            uploadTexture={uploadTexture}
          />
          <Field label="Mijoz uchun ma'lumot">
            <input
              type="text"
              maxLength={400}
              value={h.info ?? ''}
              onChange={(e) => put({ info: e.target.value })}
            />
          </Field>
          {slots.length === 0 ? (
            <p className="mgr-note mgr-warn-text" data-testid="out-no-slot">
              Hozirgi kolleksiyalarda bunday furnitura turadigan model yo&apos;q. Ro&apos;yxatga
              saqlanadi, lekin konfiguratorda hali chiqmaydi.
            </p>
          ) : (
            <fieldset className="mgr-out-checks">
              <legend>Qaysi kolleksiyada va nimaning o&apos;rniga?</legend>
              {slots.map((s) => (
                <label key={s.key}>
                  <input
                    type="checkbox"
                    checked={chosen.includes(s.key)}
                    onChange={(e) =>
                      setChosen(
                        e.target.checked ? [...chosen, s.key] : chosen.filter((x) => x !== s.key),
                      )
                    }
                    data-testid={`out-slot-${s.key}`}
                  />
                  <span>
                    {s.family}: {s.drawn}
                    <small>{s.models.join(', ')}</small>
                  </span>
                </label>
              ))}
              {FIT_HINT[kind] && <p className="mgr-note">{FIT_HINT[kind]}</p>}
              <p className="mgr-note">
                Rasm «Mexanizm» qadamida chiqadi. 3D&apos;da esa hozircha avvalgisi chizilgan holda
                qoladi.
              </p>
            </fieldset>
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
  const [families, setFamilies] = useState<string[]>([]);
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
      {fits ? (
        <Families
          legend="Qaysi kolleksiya ranglariga qo'shilsin? (keyin «Kolleksiyalar»da ham mumkin)"
          all={boardFamilies()}
          value={families}
          onChange={setFamilies}
        />
      ) : (
        <p className="mgr-note" data-testid="out-board-no-family">
          Kolleksiya rangi faqat {OUTSIDE_BOARD_MM} mm LDSP bo&apos;ladi.
        </p>
      )}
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
            collections: addDecor(draft.collections, fits ? families : [], newRef(m.newKey!)),
          });
          onClose();
        }}
      />
    </Modal>
  );
}
