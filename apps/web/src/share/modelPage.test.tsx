import { FAMILY_MODELS, defaultParams, generate } from '@dafna/engine';
import { cleanup, fireEvent, render, screen } from '@testing-library/react';
import { afterEach, describe, expect, it, vi } from 'vitest';
import { toView } from '../state/useConfigurator';
import { ThemeProvider } from '../theme/ThemeProvider';
import { ModelPage } from './ModelPage';

vi.mock('../viewer/Scene', () => ({ MM: 0.001, Scene: () => null }));

const template = FAMILY_MODELS.find((m) => m.templateId === 'modest-combined')!;
const params = defaultParams(template);
const answer = (status: number, body: unknown) =>
  vi.stubGlobal(
    'fetch',
    vi.fn(async () => new Response(JSON.stringify(body), { status })),
  );
const open = () =>
  render(
    <ThemeProvider fallback="light">
      <ModelPage />
    </ThemeProvider>,
  );

afterEach(() => {
  cleanup();
  vi.unstubAllGlobals();
});

describe('ADR-051: the model page', () => {
  it('the name, the size and two buttons, in the language of the application', async () => {
    answer(200, {
      lang: 'ru',
      name: 'Шкаф',
      sizeMm: '800 × 400 × 1830',
      view: toView(generate(template, params), params, template),
    });
    open();
    expect(await screen.findByRole('heading', { name: 'Шкаф' })).toBeTruthy();
    expect(screen.getByText(/800 × 400 × 1830/)).toBeTruthy();
    expect(screen.getAllByRole('button').map((b) => b.textContent)).toEqual([
      'Открыть двери',
      'Размеры',
    ]);
    const sizes = screen.getByRole('button', { name: 'Размеры' });
    expect(sizes.getAttribute('aria-pressed')).toBe('false');
    fireEvent.click(sizes);
    expect(sizes.getAttribute('aria-pressed')).toBe('true');
  });

  it('a wrong link and a lost connection each say what to do', async () => {
    answer(404, {});
    open();
    expect(await screen.findByText(/Havola noto'g'ri/)).toBeTruthy();
    answer(503, {});
    open();
    expect(await screen.findByText(/Internetni tekshirib/)).toBeTruthy();
  });
});
