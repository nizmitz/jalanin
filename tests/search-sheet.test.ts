import { afterEach, beforeEach, describe, expect, it, vi } from 'vitest';
import { mountSearchSheet } from '../src/search-sheet';
import type { SearchItem } from '../src/search';

const ITEMS: SearchItem[] = [
  { id: 'a', layerId: 'mrt', name: 'Bundaran HI', kind: 'station', lon: 106.82, lat: -6.19 },
  { id: 'b', layerId: 'krl', name: 'Stasiun Sudirman', kind: 'station', lon: 106.82, lat: -6.2 },
  {
    id: 'c',
    layerId: 'transjakarta',
    name: 'Transjakarta BRT 9',
    sub: '9C',
    colour: '#1A6FB0',
    kind: 'line',
    lon: 106.8,
    lat: -6.2,
  },
];

function deps(overrides: Partial<Parameters<typeof mountSearchSheet>[1]> = {}) {
  return {
    lang: 'id' as const,
    search: vi.fn((q: string) =>
      ITEMS.filter((i) => i.name.toLowerCase().includes(q.toLowerCase())),
    ),
    onChoose: vi.fn(),
    onClose: vi.fn(),
    ...overrides,
  };
}

let root: HTMLElement;
let opener: HTMLButtonElement;

beforeEach(() => {
  vi.useFakeTimers();
  root = document.createElement('div');
  opener = document.createElement('button');
  document.body.append(root, opener);
  opener.focus();
});

afterEach(() => {
  vi.useRealTimers();
  document.body.innerHTML = '';
});

function type(value: string): void {
  const input = root.querySelector<HTMLInputElement>('[data-input]');
  if (!input) throw new Error('missing input');
  input.value = value;
  input.dispatchEvent(new Event('input', { bubbles: true }));
  vi.advanceTimersByTime(200); // past the 120 ms debounce
}

describe('mountSearchSheet', () => {
  it('is a labelled modal dialog, hidden until opened', () => {
    const sheet = mountSearchSheet(root, deps());
    const dialog = root.querySelector('[role="dialog"]');
    expect(dialog?.getAttribute('aria-modal')).toBe('true');
    expect((dialog as HTMLElement).hidden).toBe(true);
    sheet.open();
    expect((dialog as HTMLElement).hidden).toBe(false);
  });

  it('debounces the query and renders one row per result', () => {
    const d = deps();
    const sheet = mountSearchSheet(root, d);
    sheet.open();
    const input = root.querySelector<HTMLInputElement>('[data-input]');
    if (!input) throw new Error('missing input');
    input.value = 'sudir';
    input.dispatchEvent(new Event('input', { bubbles: true }));
    expect(d.search).not.toHaveBeenCalled(); // still inside the debounce window
    vi.advanceTimersByTime(200);
    expect(d.search).toHaveBeenCalledWith('sudir');
    expect(root.querySelectorAll('[role="option"]')).toHaveLength(1);
  });

  it('shows a no-results line when nothing matches', () => {
    const sheet = mountSearchSheet(root, deps());
    sheet.open();
    type('zzzz');
    expect(root.querySelectorAll('[role="option"]')).toHaveLength(0);
    expect(root.querySelector('.search-sheet__empty')).not.toBeNull();
  });

  it('moves the active option with the arrow keys', () => {
    const sheet = mountSearchSheet(root, deps());
    sheet.open();
    type('a'); // matches Bundaran HI and Transjakarta BRT 9
    const input = root.querySelector<HTMLInputElement>('[data-input]');
    expect(input?.getAttribute('aria-activedescendant')).toBe('search-sheet-option-0');
    input?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowDown', bubbles: true }));
    expect(input?.getAttribute('aria-activedescendant')).toBe('search-sheet-option-1');
    input?.dispatchEvent(new KeyboardEvent('keydown', { key: 'ArrowUp', bubbles: true }));
    expect(input?.getAttribute('aria-activedescendant')).toBe('search-sheet-option-0');
  });

  it('chooses the active result on Enter and closes', () => {
    const d = deps();
    const sheet = mountSearchSheet(root, d);
    sheet.open();
    type('sudir');
    const input = root.querySelector<HTMLInputElement>('[data-input]');
    input?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Enter', bubbles: true }));
    expect(d.onChoose).toHaveBeenCalledWith(expect.objectContaining({ name: 'Stasiun Sudirman' }));
    expect(root.querySelector<HTMLElement>('[role="dialog"]')?.hidden).toBe(true);
  });

  it('chooses a result on tap', () => {
    const d = deps();
    const sheet = mountSearchSheet(root, d);
    sheet.open();
    type('bundaran');
    root
      .querySelector<HTMLElement>('[data-index="0"]')
      ?.dispatchEvent(new MouseEvent('click', { bubbles: true }));
    expect(d.onChoose).toHaveBeenCalledWith(expect.objectContaining({ name: 'Bundaran HI' }));
  });

  it('closes on Escape and returns focus to the opener', () => {
    const d = deps();
    const sheet = mountSearchSheet(root, d);
    opener.focus();
    sheet.open();
    root
      .querySelector('[role="dialog"]')
      ?.dispatchEvent(new KeyboardEvent('keydown', { key: 'Escape', bubbles: true }));
    expect(d.onClose).toHaveBeenCalled();
    expect(document.activeElement).toBe(opener);
  });

  it('escapes result text', () => {
    const evil: SearchItem = {
      id: 'x',
      layerId: 'mrt',
      name: '<img src=x onerror=alert(1)>',
      kind: 'station',
      lon: 0,
      lat: 0,
    };
    const sheet = mountSearchSheet(root, deps({ search: vi.fn(() => [evil]) }));
    sheet.open();
    type('img');
    expect(root.querySelector('img')).toBeNull();
    expect(root.innerHTML).toContain('&lt;img');
  });
});
