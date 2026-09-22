import { beforeEach, describe, expect, it, vi } from 'vitest';
import { mountExemptionsSheet } from '../src/exemptions-sheet';
import { EXEMPTIONS } from '../src/exemptions';

let root: HTMLElement;
let opener: HTMLButtonElement;

beforeEach(() => {
  root = document.createElement('div');
  document.body.appendChild(root);
  opener = document.createElement('button');
  document.body.appendChild(opener);
  opener.focus();
});

describe('mountExemptionsSheet', () => {
  it('is a labelled, modal dialog', () => {
    mountExemptionsSheet(root, { lang: 'id', onClose: vi.fn() });
    const sheet = root.querySelector('.sheet');
    expect(sheet?.getAttribute('role')).toBe('dialog');
    expect(sheet?.getAttribute('aria-modal')).toBe('true');
    expect(sheet?.getAttribute('aria-labelledby')).toBeTruthy();
  });

  it('renders one item per exemption entry', () => {
    mountExemptionsSheet(root, { lang: 'id', onClose: vi.fn() });
    const items = root.querySelectorAll('[data-exemption-item]');
    expect(items.length).toBe(EXEMPTIONS.items.length);
  });

  it('shows the Indonesian label by default and the English label after setLang', () => {
    const sheet = mountExemptionsSheet(root, { lang: 'id', onClose: vi.fn() });
    const first = EXEMPTIONS.items[0];
    if (!first) throw new Error('expected at least one exemption item');
    expect(root.textContent).toContain(first.id_label);
    sheet.setLang('en');
    expect(root.textContent).toContain(first.en_label);
  });

  it('shows the as_of date and its source link', () => {
    mountExemptionsSheet(root, { lang: 'id', onClose: vi.fn() });
    expect(root.querySelector('[data-asof]')?.textContent).toContain(EXEMPTIONS.as_of);
    const link = root.querySelector<HTMLAnchorElement>('[data-asof-source] a');
    expect(link).toBeTruthy();
    expect(link?.target).toBe('_blank');
    expect(link?.rel).toContain('noopener');
    expect(link?.href).toMatch(/^https?:\/\//);
  });

  it('flags a stale as_of with the amber badge', () => {
    const now = new Date('2099-01-01T00:00:00Z');
    mountExemptionsSheet(root, { lang: 'id', onClose: vi.fn(), now });
    expect(root.querySelector('[data-asof] [data-badge]')).toBeTruthy();
  });

  it('does not flag a fresh as_of', () => {
    const now = new Date(`${EXEMPTIONS.as_of}T00:00:00Z`);
    mountExemptionsSheet(root, { lang: 'id', onClose: vi.fn(), now });
    expect(root.querySelector('[data-asof] [data-badge]')).toBeNull();
  });

  it('Escape closes, calls onClose, and returns focus to the opener', () => {
    const onClose = vi.fn();
    const sheet = mountExemptionsSheet(root, { lang: 'id', onClose });
    sheet.open();
    expect(root.querySelector('.sheet')?.hasAttribute('hidden')).toBe(false);

    document.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape' }));

    expect(onClose).toHaveBeenCalledTimes(1);
    expect(root.querySelector('.sheet')?.hasAttribute('hidden')).toBe(true);
    expect(document.activeElement).toBe(opener);
  });

  it('close button also closes and returns focus', () => {
    const onClose = vi.fn();
    const sheet = mountExemptionsSheet(root, { lang: 'id', onClose });
    sheet.open();
    root.querySelector<HTMLButtonElement>('[data-close]')?.click();
    expect(onClose).toHaveBeenCalledTimes(1);
    expect(root.querySelector('.sheet')?.hasAttribute('hidden')).toBe(true);
    expect(document.activeElement).toBe(opener);
  });

  it('setLang re-renders in the new language', () => {
    const sheet = mountExemptionsSheet(root, { lang: 'id', onClose: vi.fn() });
    expect(root.textContent).toMatch(/ganjil-genap/i);
    sheet.setLang('en');
    expect(root.textContent).toMatch(/odd-even/i);
  });
});
