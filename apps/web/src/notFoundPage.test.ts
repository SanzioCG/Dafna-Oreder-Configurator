// @vitest-environment jsdom
import { afterEach, describe, expect, it } from 'vitest';
import html from '../public/404.html?raw';
import { DAFNA_CONTACT } from './site';

/** loads public/404.html into the test document and runs its script */
function open() {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  document.head.innerHTML = doc.head.innerHTML;
  document.body.innerHTML = doc.body.innerHTML;
  const script = doc.querySelector('script')?.textContent ?? '';
  new Function(script)();
}
const text = (key: string) => document.querySelector(`[data-t="${key}"]`)?.textContent?.trim();

afterEach(() => {
  window.localStorage.clear();
  document.head.innerHTML = '';
  document.body.innerHTML = '';
});

describe('ADR-034: the 404 page (designer Figma "Dafna Konfigurator — 404 sahifa")', () => {
  it("shows the shop's phone from site.ts as a call link", () => {
    expect(html).toContain(DAFNA_CONTACT.phone);
    expect(html).toContain(`href="${DAFNA_CONTACT.tel}"`);
  });

  it('opens in Uzbek; RU switches every text and is remembered', () => {
    open();
    expect(document.documentElement.lang).toBe('uz');
    expect(text('title')).toBe("Havola eskirgan yoki noto'g'ri");
    expect(text('call')).toBe("Qo'ng'iroq qilish");
    (document.querySelector('[data-lang="ru"]') as HTMLButtonElement).click();
    expect(document.documentElement.lang).toBe('ru');
    expect(text('title')).toBe('Ссылка устарела или неверна');
    expect(text('home')).toBe('Выбрать новую мебель');
    expect(document.querySelector('[data-lang="ru"]')?.getAttribute('aria-pressed')).toBe('true');
    for (const el of document.querySelectorAll('[data-t]'))
      expect(el.textContent).not.toContain('undefined');
    open();
    expect(text('chip')).toBe('Ошибка 404');
  });

  it('is not indexed and goes home with "Yangi mebel tanlash"', () => {
    open();
    expect(document.querySelector('meta[name="robots"]')?.getAttribute('content')).toBe('noindex');
    expect(document.querySelector('a.btn-secondary')?.getAttribute('href')).toBe('/');
  });
});
