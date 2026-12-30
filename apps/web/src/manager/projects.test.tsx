import { cleanup, fireEvent, render, screen, waitFor } from '@testing-library/react';
import { priceListDemo } from '@dafna/engine';
import { useState } from 'react';
import { afterEach, describe, expect, it } from 'vitest';
import type { CatalogDraft } from './model';
import { needsOf, projectsToFill } from './projects';
import { ProjectsSection } from './ProjectsSection';

afterEach(cleanup);

const list = { ...priceListDemo, demo: false };
const nova = {
  name: 'NOVA',
  photos: [],
  files: [],
  decors: ['ldsp_white_16'],
  hardware: ['foot_bingo_20'],
  closed: false,
};

describe('ADR-057 a collection being prepared', () => {
  it('says what is missing; our own step is no reminder for the staff', () => {
    const draft = { materials: [], hardware: [], projects: [nova] };
    const undone = needsOf(nova, list, draft)
      .filter((n) => !n.done)
      .map((n) => n.key);
    expect(undone).toEqual(expect.arrayContaining(['files', 'photos', 'prices', 'model']));
    expect(undone).not.toContain('decors');
    expect(projectsToFill(list, draft)[0]!.missing.map((n) => n.key)).not.toContain('model');
    expect(projectsToFill(list, { ...draft, projects: [{ ...nova, closed: true }] })).toEqual([]);
    expect(needsOf({ ...nova, name: 'Modest' }, list, draft).at(-1)!.done).toBe(true);
  });

  it('is opened by its name; files that go up tick their line, a refused one is named', async () => {
    let now: CatalogDraft = { materials: [], hardware: [] };
    function Page() {
      const [draft, setDraft] = useState(now);
      now = draft;
      return (
        <ProjectsSection
          list={list}
          draft={draft}
          setDraft={setDraft}
          uploadTexture={async () => ({ ok: false, code: 'network' })}
          uploadFile={async (f) =>
            f.name.endsWith('.b3d')
              ? { ok: true, url: `https://x.test/${f.name}` }
              : { ok: false, code: 'invalid_file' }
          }
          downloadFile={async () => null}
        />
      );
    }
    render(<Page />);
    fireEvent.change(screen.getByTestId('project-name'), { target: { value: 'NOVA' } });
    fireEvent.click(screen.getByTestId('project-add'));
    expect(screen.getByTestId('need-files').className).not.toContain('done');
    fireEvent.change(screen.getByTestId('project-files'), {
      target: {
        files: [new File(['a'], '1.b3d'), new File(['b'], '2.b3d'), new File(['c'], 'c.exe')],
      },
    });
    await waitFor(() => expect(screen.getByRole('alert').textContent).toContain('c.exe'));
    expect(now.projects![0]!.files.map((f) => f.name)).toEqual(['1.b3d', '2.b3d']);
    expect(screen.getByTestId('need-files').className).toContain('done');
    fireEvent.change(screen.getByTestId('project-hw'), { target: { value: 'foot_bingo_20' } });
    expect(now.projects![0]!.hardware).toEqual(['foot_bingo_20']);
  });
});
