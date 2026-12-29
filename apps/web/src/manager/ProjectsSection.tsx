import type { PriceList } from '@dafna/engine';
import { CircleCheck, CircleDashed, Download } from 'lucide-react';
import { useEffect, useRef, useState } from 'react';
import { Button } from '../ui/Button';
import { shrinkImage } from './image';
import { ERRORS, type CatalogDraft, type ProjectDraft, type UploadTexture } from './model';
import { itemName } from './outside';
import { boardChoice, boardName, fittingChoice, kindName, needsOf } from './projects';

interface Props {
  list: PriceList;
  draft: CatalogDraft;
  setDraft: (d: CatalogDraft) => void;
  uploadTexture: UploadTexture;
  uploadFile: (file: File) => Promise<{ ok: true; url: string } | { ok: false; code: string }>;
  /** a saved file as it was sent; null = it could not be read */
  downloadFile: (projectId: string, place: number) => Promise<Blob | null>;
}

const EMPTY: ProjectDraft = {
  name: '',
  photos: [],
  files: [],
  decors: [],
  hardware: [],
  closed: false,
};

/**
 * ADR-057 (user 2026-12-29): a new collection's project has come from the constructors. The staff
 * open it here, put in its files, photos, boards and fittings, and see what is still missing. The
 * site's models are built from the Bazis files by a developer: nothing here shows on the site.
 */
export function ProjectsSection(props: Props) {
  const { draft, setDraft } = props;
  const projects = draft.projects ?? [];
  const [name, setName] = useState('');
  const [open, setOpen] = useState<number | null>(null);
  const taken = projects.some(
    (p) => !p.closed && p.name.toLowerCase() === name.trim().toLowerCase(),
  );
  const add = () => {
    if (!name.trim() || taken) return;
    setDraft({ ...draft, projects: [...projects, { ...EMPTY, name: name.trim() }] });
    setOpen(projects.length);
    setName('');
  };
  return (
    <section className="mgr-section" data-testid="mgr-projects">
      <header className="mgr-section-head">
        <div>
          <h2>Yangi kolleksiya tayyorlash</h2>
          <p className="mgr-note">
            Kolleksiya loyihasi kelganda shu yerda oching: nima yetishmayotgani ko&apos;rinib
            turadi. Saytga faqat konfigurator modeli tayyor bo&apos;lgach chiqadi.
          </p>
        </div>
      </header>
      {projects.map((p, i) =>
        p.closed ? null : (
          <ProjectCard
            key={p.id ?? `new-${i}`}
            {...props}
            project={p}
            index={i}
            open={open === i}
            onToggle={() => setOpen(open === i ? null : i)}
          />
        ),
      )}
      <form
        className="mgr-card mgr-inline mgr-project-new"
        onSubmit={(e) => {
          e.preventDefault();
          add();
        }}
      >
        <input
          type="text"
          maxLength={60}
          value={name}
          placeholder="Kolleksiya nomi"
          onChange={(e) => setName(e.target.value)}
          aria-label="Yangi kolleksiya nomi"
          data-testid="project-name"
        />
        <Button
          type="submit"
          variant="secondary"
          disabled={!name.trim() || taken}
          data-testid="project-add"
        >
          + Yangi kolleksiya
        </Button>
        {taken && <span className="mgr-sub">Bu nom ro&apos;yxatda bor.</span>}
      </form>
    </section>
  );
}

function ProjectCard({
  project: p,
  index,
  open,
  onToggle,
  list,
  draft,
  setDraft,
  uploadTexture,
  uploadFile,
  downloadFile,
}: Props & { project: ProjectDraft; index: number; open: boolean; onToggle: () => void }) {
  const [busy, setBusy] = useState<string | null>(null);
  const [error, setError] = useState<string | null>(null);
  // an upload takes a while: what was typed meanwhile stays
  const latest = useRef(draft);
  useEffect(() => {
    latest.current = draft;
  }, [draft]);
  const put = (change: (p: ProjectDraft) => Partial<ProjectDraft>) => {
    const d = latest.current;
    const next = {
      ...d,
      projects: (d.projects ?? []).map((x, j) => (j === index ? { ...x, ...change(x) } : x)),
    };
    latest.current = next;
    setDraft(next);
  };

  const needs = needsOf(p, list, draft);
  const ready = needs.filter((n) => n.done).length;

  const upload = async (files: File[], one: (f: File) => Promise<string | null>) => {
    setError(null);
    for (const [n, f] of files.entries()) {
      setBusy(`Yuklanmoqda: ${n + 1} / ${files.length}`);
      const failed = await one(f);
      if (failed) {
        setError(`${f.name}: ${failed}`);
        break;
      }
    }
    setBusy(null);
  };
  const addPhoto = async (f: File) => {
    try {
      const r = await uploadTexture('collection', await shrinkImage(f, 1600));
      if (!r.ok) return ERRORS[r.code] ?? ERRORS.network!;
      put((x) => ({ photos: [...x.photos, r.url] }));
      return null;
    } catch {
      return "rasmni o'qib bo'lmadi";
    }
  };
  const addFile = async (f: File) => {
    const r = await uploadFile(f);
    if (!r.ok) return ERRORS[r.code] ?? ERRORS.network!;
    const file = { name: f.name, url: r.url, sizeKb: Math.ceil(f.size / 1024) };
    put((x) => ({ files: [...x.files, file] }));
    return null;
  };
  const download = async (place: number, name: string) => {
    setError(null);
    const blob = p.id ? await downloadFile(p.id, place) : null;
    if (!blob) return setError(`${name}: faylni o'qib bo'lmadi`);
    const a = document.createElement('a');
    a.href = URL.createObjectURL(blob);
    a.download = name;
    a.click();
    setTimeout(() => URL.revokeObjectURL(a.href), 10_000);
  };

  return (
    <div className="mgr-card mgr-project" data-testid={`project-${p.id ?? 'new'}`}>
      <div className="mgr-modal-head">
        <h3>
          {p.name} {p.id === undefined && <b className="mgr-badge">saqlanmagan</b>}
        </h3>
        <span className="mgr-inline">
          <span className="mgr-sub">
            {ready} / {needs.length} tayyor
          </span>
          <Button variant="secondary" onClick={onToggle} data-testid="project-open">
            {open ? 'Yopish' : "To'ldirish"}
          </Button>
        </span>
      </div>
      <ul className="mgr-needs">
        {needs.map((n) => (
          <li key={n.key} className={n.done ? 'done' : ''} data-testid={`need-${n.key}`}>
            {n.done ? (
              <CircleCheck className="mgr-icon" aria-label="tayyor" />
            ) : (
              <CircleDashed className="mgr-icon" aria-label="yetishmayapti" />
            )}
            <span>
              <strong>{n.label}</strong>
              <small>{n.detail}</small>
            </span>
          </li>
        ))}
      </ul>
      {open && (
        <div className="mgr-out-form">
          <div className="mgr-field">
            <span>Bazis va boshqa model fayllari (faqat xodimlar ochadi)</span>
            <ul className="mgr-project-files">
              {p.files.map((f, i) => (
                <li key={f.url}>
                  {f.name} <small>{f.sizeKb} KB</small>
                  {p.id !== undefined && (
                    <button
                      type="button"
                      className="mgr-erp-find"
                      onClick={() => void download(i, f.name)}
                      aria-label={`${f.name}: yuklab olish`}
                      data-testid={`project-file-${i}`}
                    >
                      <Download className="mgr-icon" aria-hidden />
                    </button>
                  )}
                  <button
                    type="button"
                    className="mgr-del"
                    onClick={() => put((x) => ({ files: x.files.filter((y) => y.url !== f.url) }))}
                    aria-label={`${f.name}: olib tashlash`}
                  >
                    Olib tashlash
                  </button>
                </li>
              ))}
            </ul>
            <input
              type="file"
              multiple
              disabled={busy !== null}
              accept=".b3d,.bmf,.frw,.pdf,.dwg,.dxf,.step,.stp,.obj,.glb,.fbx,.zip"
              onChange={(e) => {
                void upload([...(e.target.files ?? [])], addFile);
                e.target.value = '';
              }}
              aria-label="Model fayllari"
              data-testid="project-files"
            />
          </div>
          <div className="mgr-field">
            <span>Kolleksiya rasmlari</span>
            <div className="mgr-project-photos">
              {p.photos.map((url, i) => (
                <span key={url}>
                  <img src={url} alt="" className="mgr-hw-photo" />
                  <button
                    type="button"
                    className="mgr-del"
                    onClick={() => put((x) => ({ photos: x.photos.filter((y) => y !== url) }))}
                    aria-label={`${i + 1}-rasm: olib tashlash`}
                  >
                    Olib tashlash
                  </button>
                </span>
              ))}
            </div>
            <input
              type="file"
              multiple
              accept="image/jpeg,image/png,image/webp"
              disabled={busy !== null}
              onChange={(e) => {
                void upload([...(e.target.files ?? [])], addPhoto);
                e.target.value = '';
              }}
              aria-label="Kolleksiya rasmlari"
              data-testid="project-photos"
            />
          </div>
          {busy && (
            <p className="mgr-note" role="status">
              {busy}
            </p>
          )}
          {error && (
            <p className="mgr-error" role="alert">
              {error}
            </p>
          )}
          <Chosen
            label="Plitalar (ranglar)"
            ids={p.decors}
            nameOf={(id) => boardName(id, draft)}
            groups={[{ label: 'Plitalar', items: boardChoice(draft) }]}
            onChange={(decors) => put(() => ({ decors }))}
            testId="project-decor"
          />
          <Chosen
            label="Furnitura"
            ids={p.hardware}
            nameOf={itemName}
            groups={fittingChoice().map((g) => ({ label: kindName(g.kind), items: g.items }))}
            onChange={(hardware) => put(() => ({ hardware }))}
            testId="project-hw"
          />
          <p className="mgr-note">
            Ro&apos;yxatda yo&apos;q plita yoki furniturani avval «Tashqi tovarlar» yoki «1C
            katalogi»da qo&apos;shib saqlang.
          </p>
          <label className="mgr-field">
            <span>Izoh</span>
            <input
              type="text"
              maxLength={400}
              value={p.note ?? ''}
              onChange={(e) => put(() => ({ note: e.target.value }))}
            />
          </label>
          <Button
            variant="secondary"
            onClick={() => {
              if (p.id === undefined)
                setDraft({
                  ...draft,
                  projects: draft.projects?.filter((_, j) => j !== index),
                });
              else put(() => ({ closed: true }));
            }}
            data-testid="project-close"
          >
            Ro&apos;yxatdan olish
          </Button>
        </div>
      )}
    </div>
  );
}

function Chosen({
  label,
  ids,
  nameOf,
  groups,
  onChange,
  testId,
}: {
  label: string;
  ids: string[];
  nameOf: (id: string) => string;
  groups: { label: string; items: { id: string; name: string }[] }[];
  onChange: (ids: string[]) => void;
  testId: string;
}) {
  return (
    <div className="mgr-field">
      <span>{label}</span>
      {ids.length > 0 && (
        <ul className="mgr-project-files">
          {ids.map((id) => (
            <li key={id}>
              {nameOf(id)}
              <button
                type="button"
                className="mgr-del"
                onClick={() => onChange(ids.filter((x) => x !== id))}
                aria-label={`${nameOf(id)}: olib tashlash`}
              >
                Olib tashlash
              </button>
            </li>
          ))}
        </ul>
      )}
      <select
        value=""
        onChange={(e) => e.target.value && onChange([...ids, e.target.value])}
        aria-label={`${label}: qo'shish`}
        data-testid={testId}
      >
        <option value="">+ Qo&apos;shish…</option>
        {groups.map((g) => (
          <optgroup key={g.label} label={g.label}>
            {g.items
              .filter((i) => !ids.includes(i.id))
              .map((i) => (
                <option key={i.id} value={i.id}>
                  {i.name}
                </option>
              ))}
          </optgroup>
        ))}
      </select>
    </div>
  );
}
