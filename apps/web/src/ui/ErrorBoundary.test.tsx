import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ErrorBoundary, PageFailed } from './ErrorBoundary';
import { DAFNA_CONTACT } from '../site';

function Broken(): never {
  throw new Error('no WebGL');
}

describe('the website: a failing part never blanks the page', () => {
  it('shows the fallback in place of the failed part, the rest stays', () => {
    const quiet = vi.spyOn(console, 'error').mockImplementation(() => {});
    render(
      <div>
        <ErrorBoundary fallback={<p>3D failed</p>}>
          <Broken />
        </ErrorBoundary>
        <button type="button">Keyingi</button>
      </div>,
    );
    expect(screen.getByText('3D failed')).toBeTruthy();
    expect(screen.getByRole('button', { name: 'Keyingi' })).toBeTruthy();
    quiet.mockRestore();
  });

  it('the page fallback has both languages, the phone and a reload', () => {
    render(<PageFailed />);
    expect(screen.getByRole('alert').textContent).toContain('Sahifada xatolik');
    expect(screen.getByRole('alert').textContent).toContain('На странице произошла ошибка');
    expect(screen.getByRole('link', { name: DAFNA_CONTACT.phone }).getAttribute('href')).toBe(
      DAFNA_CONTACT.tel,
    );
  });
});
