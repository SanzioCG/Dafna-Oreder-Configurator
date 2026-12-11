import { render, screen } from '@testing-library/react';
import { describe, expect, it, vi } from 'vitest';
import { ErrorBoundary, PageFailed } from './ErrorBoundary';
import { DAFNA_CONTACT } from '../site';
import {
  isWebGLError,
  resetWebGLProbe,
  WebGLUnavailableError,
  webglAvailable,
} from '../viewer/webgl';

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

describe('2026-12-11: a browser without WebGL (hardware acceleration off)', () => {
  function NoWebGL(): never {
    throw new WebGLUnavailableError();
  }

  it('passes the error to the fallback and logs one warning, not render_failed', () => {
    const err = vi.spyOn(console, 'error').mockImplementation(() => {});
    const warn = vi.spyOn(console, 'warn').mockImplementation(() => {});
    render(
      <ErrorBoundary
        fallback={(e) => <p>{isWebGLError(e) ? 'enable acceleration' : 'other failure'}</p>}
      >
        <NoWebGL />
      </ErrorBoundary>,
    );
    expect(screen.getByText('enable acceleration')).toBeTruthy();
    expect(warn).toHaveBeenCalledWith('webgl_unavailable', expect.any(String));
    expect(err.mock.calls.some((c) => c[0] === 'render_failed')).toBe(false);
    err.mockRestore();
    warn.mockRestore();
  });

  it("recognises three.js' own context-creation error", () => {
    expect(isWebGLError(new Error('THREE.WebGLRenderer: Error creating WebGL context.'))).toBe(
      true,
    );
    expect(isWebGLError(new Error('boom'))).toBe(false);
  });

  it('the probe reports false when the browser returns no context', () => {
    resetWebGLProbe();
    const spy = vi.spyOn(HTMLCanvasElement.prototype, 'getContext').mockReturnValue(null);
    expect(webglAvailable()).toBe(false);
    spy.mockRestore();
    resetWebGLProbe();
  });
});
