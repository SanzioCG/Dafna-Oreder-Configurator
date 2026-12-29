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
  money,
  newRef,
  type CatalogDraft,
  type GoodsDraft,
  type HardwareDraft,
  type MaterialDraft,
  type UploadTexture,
} from './model';
import { useMoney } from './money';
import {
  OUTSIDE_BOARD_MM,
  addDecor,
  boardFamilies,
  customerPrice,
  forget,
  goodsFamilies,
  putInSlots,
  slotsOf,
  slotsWith,
} from './outside';

type Kind = 'goods' | 'fitting' | 'board';
const KINDS: { id: Kind; name: string; hint: string }[] = [
  { id: 'fitting', name: 'Furnitura', hint: 'Petlya, tutqich, oyoqcha, ilgich, mexanizm' },
  { id: 'board', name: 'Plita', hint: 'Kolleksiyaga yangi rang (LDSP 16 mm)' },
  { id: 'goods', name: 'Tayyor tovar', hint: 'Stul, kreslo, lampa' },
];
/** a new entry of this kind, or one of the list being changed (its place in the draft) */
type Open = { kind: Kind; index?: number } | { kind: 'choose' };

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

interface Props {
  list: PriceList;
  edit: (l: PriceList) => void;
  draft: CatalogDraft;
  setDraft: (d: CatalogDraft) => void;
  uploadTexture?: UploadTexture;
}

const freshKey = () =>
  Math.random().toString(36).slice(2, 10).padEnd(8, '0') + Date.now().toString(36).slice(-4);

/**
 * ADR-058 (user 2026-12-29): what Dafna buys outside 1C - imported, or from a local shop - added in
 * one place and one save: a fitting (its type says where it lands), a board as a collection's new
 * colour, a finished thing sold next to the furniture. Its photo is what the customer sees.
 */
export function OutsideSection(props: Props) {
  const { list, edit, draft, setDraft } = props;
  const showMoney = useMoney();
  const [open, setOpen] = useState<Open | null>(null);
  const outside = (x: { id?: string; newKey?: string }) =>
    x.id === undefined ? x.newKey !== undefined : !list.erpCodes?.[x.id];
  const goods = draft.goods ?? [];

  const fittings = draft.hardware.flatMap((h, i) => (outside(h) ? [{ h, i }] : []));
  const boards = draft.materials.flatMap((m, i) => (outside(m) ? [{ m, i }] : []));
  const setHardwarePrice = (id: string, v: number) =>
    edit({ ...list, hardware: { ...list.hardware, [id]: v } });

  const slotText = (h: HardwareDraft) => {
    const ref = draftRef(h);
    const at = slotsOf(h.kind).filter(
      (s) => ref && draft.collections?.[s.family]?.hardware?.[s.ref] === ref,
    );
    return at.length
      ? at.map((s) => `${s.family}: ${s.drawn} o'rniga`).join(' · ')
      : 'Hech bir kolleksiyaga biriktirilmagan';
  };
  const boardText = (m: MaterialDraft) => {
    const ref = draftRef(m);
    const at = Object.entries(draft.collections ?? {}).filter(
      ([, c]) => ref && c.decors?.includes(ref),
    );
    return at.length ? at.map(([f]) => f).join(', ') : "Kolleksiya ranglariga qo'shilmagan";
  };

  const price = (
    x: { id?: string; erpPrice?: number },
    name: string,
    value: number,
    set: (v: number) => void,
    unit = "so'm",
  ) => (
    <label className="mgr-inline">
      <input
        type="number"
        min={0}
        value={value || ''}
        placeholder="Narxi"
        readOnly={!showMoney}
        onChange={(e) => set(Math.max(0, Math.round(Number(e.target.value))))}
        aria-label={`${name}: narxi`}
        data-testid={`out-price-${x.id ?? 'new'}`}
      />
      <span className="mgr-sub">{unit}</span>
    </label>
  );

  return (
    <section className="mgr-section" data-testid="mgr-outside">
      <header className="mgr-section-head">
        <div>
          <h2>Tashqi tovarlar</h2>
          <p className="mgr-note">
            1C&apos;da yo&apos;q, import qilingan yoki mahalliy do&apos;kondan olingan tovarlar.
            Turini, rasmini va kolleksiyasini belgilang; «Saqlash»dan keyin konfiguratorda chiqadi.
          </p>
        </div>
        <Button variant="primary" onClick={() => setOpen({ kind: 'choose' })} data-testid="out-add">
          + Tovar qo&apos;shish
        </Button>
      </header>

      <Group title="Furnitura" empty={fittings.length === 0}>
        {fittings.map(({ h, i }) => (
          <Row
            key={h.id ?? h.newKey}
            id={h.id ?? 'new'}
            photo={h.photoUrl}
            name={`${h.brand} ${h.model}`}
            meta={`${FITTING_LABEL[h.kind]} · ${slotText(h)}`}
            fresh={h.id === undefined}
            onEdit={() => setOpen({ kind: 'fitting', index: i })}
            onRemove={() =>
              setDraft({
                ...draft,
                hardware: draft.hardware.filter((_, j) => j !== i),
                collections: forget(draft.collections, h.newKey!),
              })
            }
          >
            {price(
              h,
              h.model,
              h.id === undefined ? (h.erpPrice ?? 0) : (list.hardware[h.id] ?? 0),
              (v) =>
                h.id === undefined
                  ? setDraft({
                      ...draft,
                      hardware: draft.hardware.map((x, j) => (j === i ? { ...x, erpPrice: v } : x)),
                    })
                  : setHardwarePrice(h.id, v),
              `so'm / ${unitOf(h.kind)}`,
            )}
          </Row>
        ))}
      </Group>

      <Group title="Plitalar" empty={boards.length === 0}>
        {boards.map(({ m, i }) => {
          const sheet = m.id === undefined ? undefined : list.boardSheets?.[m.id];
          return (
            <Row
              key={m.id ?? m.newKey}
              id={m.id ?? 'new'}
              photo={m.erpPicture ?? (m.id ? draft.textures?.[m.id]?.url : undefined)}
              color={m.colorHex}
              name={m.name}
              meta={`${m.thicknessMm} mm · ${boardText(m)}`}
              fresh={m.id === undefined}
              onRemove={() =>
                setDraft({
                  ...draft,
                  materials: draft.materials.filter((_, j) => j !== i),
                  collections: forget(draft.collections, m.newKey!),
                })
              }
            >
              {price(
                m,
                m.name,
                m.id === undefined ? (m.erpPrice ?? 0) : (sheet?.price ?? 0),
                (v) =>
                  m.id === undefined
                    ? setDraft({
                        ...draft,
                        materials: draft.materials.map((x, j) =>
                          j === i ? { ...x, erpPrice: v } : x,
                        ),
                      })
                    : edit({
                        ...list,
                        boardSheets: {
                          ...list.boardSheets,
                          [m.id]: { lengthMm: 2750, widthMm: 1830, ...sheet, price: v },
                        },
                      }),
                "so'm / list",
              )}
            </Row>
          );
        })}
      </Group>

      <Group title="Tayyor tovarlar" empty={goods.length === 0}>
        {goods.map((g, i) => (
          <Row
            key={g.id ?? g.newKey}
            id={g.id ?? 'new'}
            photo={g.photoUrl}
            name={g.name}
            meta={`${g.collections.join(', ')}${g.visible ? '' : ' · yashirin'}`}
            fresh={g.id === undefined}
            onEdit={() => setOpen({ kind: 'goods', index: i })}
            onRemove={() => setDraft({ ...draft, goods: goods.filter((_, j) => j !== i) })}
          >
            {price(
              g,
              g.name,
              g.id === undefined ? (g.erpPrice ?? 0) : (list.hardware[g.id] ?? 0),
              (v) =>
                g.id === undefined
                  ? setDraft({
                      ...draft,
                      goods: goods.map((x, j) => (j === i ? { ...x, erpPrice: v } : x)),
                    })
                  : setHardwarePrice(g.id, v),
              "so'm / dona",
            )}
          </Row>
        ))}
      </Group>

      {open?.kind === 'choose' && (
        <Modal title="Nima qo'shasiz?" onClose={() => setOpen(null)}>
          <div className="mgr-out-kinds">
            {KINDS.map((k) => (
              <button
                key={k.id}
                type="button"
                onClick={() => setOpen({ kind: k.id })}
                data-testid={`out-kind-${k.id}`}
              >
                <strong>{k.name}</strong>
                <small>{k.hint}</small>
              </button>
            ))}
          </div>
        </Modal>
      )}
      {open?.kind === 'fitting' && (
        <FittingForm {...props} index={open.index} onClose={() => setOpen(null)} />
      )}
      {open?.kind === 'board' && <BoardForm {...props} onClose={() => setOpen(null)} />}
      {open?.kind === 'goods' && (
        <GoodsForm {...props} index={open.index} onClose={() => setOpen(null)} />
      )}
    </section>
  );
}

function Group({ title, empty, children }: { title: string; empty: boolean; children: ReactNode }) {
  return (
    <div className="mgr-card">
      <h3>{title}</h3>
      {empty ? (
        <p className="mgr-sub">Hali yo&apos;q.</p>
      ) : (
        <ul className="mgr-col-list mgr-out-list">{children}</ul>
      )}
    </div>
  );
}

function Row({
  id,
  photo,
  color,
  name,
  meta,
  fresh,
  onEdit,
  onRemove,
  children,
}: {
  id: string;
  photo?: string;
  color?: string;
  name: string;
  meta: string;
  /** not saved yet: it may still be taken out (a saved one is only hidden) */
  fresh: boolean;
  onEdit?: () => void;
  onRemove: () => void;
  children: ReactNode;
}) {
  return (
    <li data-testid={`out-row-${id}`}>
      {photo ? (
        <img src={photo} alt="" className="mgr-out-photo" />
      ) : (
        <span className="mgr-out-photo" style={color ? { background: color } : undefined} />
      )}
      <span className="mgr-col-name">
        <strong>
          {name} {fresh && <b className="mgr-badge">saqlanmagan</b>}
        </strong>
        <small>{meta}</small>
      </span>
      {children}
      {onEdit && (
        <button
          type="button"
          className="mgr-erp-find"
          onClick={onEdit}
          data-testid={`out-edit-${id}`}
        >
          O&apos;zgartirish
        </button>
      )}
      {fresh && (
        <button
          type="button"
          className="mgr-del"
          onClick={onRemove}
          aria-label={`${name}: olib tashlash`}
        >
          Olib tashlash
        </button>
      )}
    </li>
  );
}

function Modal({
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

function Field({ label, children }: { label: string; children: ReactNode }) {
  return (
    <label className="mgr-field">
      <span>{label}</span>
      {children}
    </label>
  );
}

/** the photo the customer sees; uploaded at once, kept with the entry on "Saqlash" */
function PhotoField({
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

function PriceField({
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

function Families({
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

function Done({
  missing,
  busy,
  onDone,
}: {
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
        Ro&apos;yxatga qo&apos;yish
      </Button>
      <p className="mgr-note">Keyin sahifadagi «Saqlash»ni bosing.</p>
    </>
  );
}

const need = (...x: [boolean, string][]) => x.filter(([ok]) => !ok).map(([, name]) => name);

function FittingForm({
  list,
  edit,
  draft,
  setDraft,
  uploadTexture,
  index,
  onClose,
}: Props & { index?: number; onClose: () => void }) {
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
  const [cost, setCost] = useState(
    old?.id === undefined ? (old?.erpPrice ?? 0) : (list.hardware[old.id] ?? 0),
  );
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
      ...(h.id === undefined ? { erpPrice: cost } : {}),
    };
    setDraft({
      ...draft,
      hardware: old
        ? draft.hardware.map((x, i) => (i === index ? item : x))
        : [...draft.hardware, item],
      collections: putInSlots(draft.collections, slots, chosen, draftRef(item)!),
    });
    if (item.id !== undefined && cost !== (list.hardware[item.id] ?? 0))
      edit({ ...list, hardware: { ...list.hardware, [item.id]: cost } });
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
            <PriceField
              label={`Tannarxi, so'm / ${unitOf(kind)}`}
              value={cost}
              onChange={setCost}
            />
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
          />
        </>
      )}
    </Modal>
  );
}

function BoardForm({ draft, setDraft, uploadTexture, onClose }: Props & { onClose: () => void }) {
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
  const okSize = (v: number) => v >= 300 && v <= 6000;

  return (
    <Modal title="Yangi plita (LDSP 16 mm)" onClose={onClose}>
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
      <Families
        legend="Qaysi kolleksiya ranglariga qo'shilsin? *"
        all={boardFamilies()}
        value={families}
        onChange={setFamilies}
      />
      <Done
        missing={need(
          [m.name.trim() !== '', 'nomi'],
          [okSize(sheet.lengthMm) && okSize(sheet.widthMm), "list o'lchami (300-6000 mm)"],
          [families.length > 0, 'kolleksiya'],
        )}
        busy={busy}
        onDone={() => {
          setDraft({
            ...draft,
            materials: [...draft.materials, { ...m, name: m.name.trim() }],
            collections: addDecor(draft.collections, families, newRef(m.newKey!)),
          });
          onClose();
        }}
      />
    </Modal>
  );
}

function GoodsForm({
  list,
  edit,
  draft,
  setDraft,
  uploadTexture,
  index,
  onClose,
}: Props & { index?: number; onClose: () => void }) {
  const showMoney = useMoney();
  const goods = draft.goods ?? [];
  const old = index === undefined ? undefined : goods[index];
  const [g, setG] = useState<GoodsDraft>(
    old ?? { name: '', collections: [], visible: true, newKey: freshKey() },
  );
  const [cost, setCost] = useState(
    old?.id === undefined ? (old?.erpPrice ?? 0) : (list.hardware[old.id] ?? 0),
  );
  const [busy, setBusy] = useState(false);
  const put = (p: Partial<GoodsDraft>) => setG((x) => ({ ...x, ...p }));

  return (
    <Modal title={old ? 'Tovarni o‘zgartirish' : 'Yangi tayyor tovar'} onClose={onClose}>
      <div className="mgr-grid">
        <Field label="Nomi *">
          <input
            type="text"
            maxLength={80}
            value={g.name}
            onChange={(e) => put({ name: e.target.value })}
            data-testid="out-name"
          />
        </Field>
        <PriceField label="Tannarxi, so'm / dona" value={cost} onChange={setCost} />
      </div>
      {showMoney && cost > 0 && (
        <p className="mgr-note" data-testid="out-customer">
          Mijoz ko&apos;radi: {money(customerPrice(cost, list))} so&apos;m (foyda {list.markupPct}
          %).
        </p>
      )}
      <PhotoField
        value={g.photoUrl}
        onChange={(photoUrl) => put({ photoUrl })}
        onBusy={setBusy}
        uploadTexture={uploadTexture}
      />
      <Field label="Mijoz uchun ma'lumot">
        <input
          type="text"
          maxLength={400}
          value={g.info ?? ''}
          onChange={(e) => put({ info: e.target.value })}
        />
      </Field>
      <Families
        legend="Qaysi kolleksiya bilan taklif qilinsin? *"
        all={goodsFamilies()}
        value={g.collections}
        onChange={(collections) => put({ collections })}
      />
      <label className="mgr-inline">
        <input
          type="checkbox"
          checked={g.visible}
          onChange={(e) => put({ visible: e.target.checked })}
          data-testid="out-visible"
        />
        Sotuvda (mijozga ko&apos;rinadi)
      </label>
      <Done
        missing={need([g.name.trim() !== '', 'nomi'], [g.collections.length > 0, 'kolleksiya'])}
        busy={busy}
        onDone={() => {
          const item = {
            ...g,
            name: g.name.trim(),
            ...(g.id === undefined ? { erpPrice: cost } : {}),
          };
          setDraft({
            ...draft,
            goods: old ? goods.map((x, i) => (i === index ? item : x)) : [...goods, item],
          });
          if (item.id !== undefined && cost !== (list.hardware[item.id] ?? 0))
            edit({ ...list, hardware: { ...list.hardware, [item.id]: cost } });
          onClose();
        }}
      />
    </Modal>
  );
}
