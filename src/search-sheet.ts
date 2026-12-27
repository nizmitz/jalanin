// Search sheet (Task A9): same sheet chrome and a11y as the About/layer-panel/exemptions sheets
// (focus trap + hideBackground from src/dialog.ts), with a text input and a listbox of results
// on top. Input is debounced; arrow keys and pointer taps both work.
import { escapeHtml } from './html';
import { hideBackground, trapTabKey } from './dialog';
import { getLayerDef } from './layers/registry';
import { t } from './i18n';
import type { Lang } from './i18n';
import type { SearchItem } from './search';

export interface SearchSheetOptions {
  lang: Lang;
  search: (query: string) => SearchItem[];
  onChoose: (item: SearchItem) => void;
  onClose: () => void;
}

export interface SearchSheet {
  open(): void;
  close(): void;
  setLang(lang: Lang): void;
}

const DEBOUNCE_MS = 120;

export function mountSearchSheet(root: HTMLElement, opts: SearchSheetOptions): SearchSheet {
  let lang = opts.lang;
  let opener: HTMLElement | null = null;
  let restoreBackground: (() => void) | null = null;
  let results: SearchItem[] = [];
  let activeIndex = -1;
  let debounceTimer: ReturnType<typeof setTimeout> | null = null;
  let inputEl: HTMLInputElement | null = null;
  let listEl: HTMLUListElement | null = null;

  const sheet = document.createElement('div');
  sheet.className = 'sheet search-sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-labelledby', 'search-sheet-title');
  sheet.hidden = true;
  root.appendChild(sheet);

  function rowHtml(item: SearchItem, index: number): string {
    const dot = item.colour
      ? `<span class="search-sheet__dot" style="background:${escapeHtml(item.colour)}"></span>`
      : '';
    const sub = item.sub ? `<span class="search-sheet__sub">${escapeHtml(item.sub)}</span>` : '';
    const labelKey = getLayerDef(item.layerId)?.labelKey;
    const tag = labelKey
      ? `<span class="search-sheet__tag">${escapeHtml(t(labelKey, lang))}</span>`
      : '';
    return `
      <li class="search-sheet__row" role="option" id="search-sheet-option-${String(index)}" data-index="${String(index)}" aria-selected="${index === activeIndex ? 'true' : 'false'}">
        ${dot}<span class="search-sheet__name">${escapeHtml(item.name)}</span>${sub}${tag}
      </li>`;
  }

  function renderResults(): void {
    if (!listEl || !inputEl) return;
    const query = inputEl.value.trim();
    if (results.length === 0) {
      listEl.innerHTML =
        query.length > 0
          ? `<li class="search-sheet__empty">${escapeHtml(t('noResults', lang))}</li>`
          : '';
      inputEl.setAttribute('aria-expanded', 'false');
      inputEl.removeAttribute('aria-activedescendant');
      return;
    }
    listEl.innerHTML = results.map(rowHtml).join('');
    inputEl.setAttribute('aria-expanded', 'true');
    if (activeIndex >= 0) {
      inputEl.setAttribute('aria-activedescendant', `search-sheet-option-${String(activeIndex)}`);
    } else {
      inputEl.removeAttribute('aria-activedescendant');
    }
  }

  function runQuery(): void {
    const query = inputEl?.value.trim() ?? '';
    results = query.length > 0 ? opts.search(query) : [];
    activeIndex = results.length > 0 ? 0 : -1;
    renderResults();
  }

  function onInput(): void {
    if (debounceTimer !== null) clearTimeout(debounceTimer);
    debounceTimer = setTimeout(runQuery, DEBOUNCE_MS);
  }

  function moveActive(delta: number): void {
    if (results.length === 0) return;
    activeIndex = (activeIndex + delta + results.length) % results.length;
    renderResults();
    const row = sheet.querySelector<HTMLElement>(`[data-index="${String(activeIndex)}"]`);
    // Guarded: jsdom (and some older mobile browsers) has no scrollIntoView.
    if (typeof row?.scrollIntoView === 'function') row.scrollIntoView({ block: 'nearest' });
  }

  function choose(item: SearchItem | undefined): void {
    if (!item) return;
    close();
    opts.onChoose(item);
  }

  function onInputKeydown(e: KeyboardEvent): void {
    if (e.key === 'ArrowDown') {
      e.preventDefault();
      moveActive(1);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      moveActive(-1);
    } else if (e.key === 'Enter') {
      e.preventDefault();
      choose(results[activeIndex] ?? results[0]);
    }
  }

  function onListClick(e: MouseEvent): void {
    const row = (e.target as HTMLElement).closest<HTMLElement>('[data-index]');
    if (!row?.dataset.index) return;
    choose(results[Number(row.dataset.index)]);
  }

  function onKeydown(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault();
      close();
      opts.onClose();
      return;
    }
    trapTabKey(sheet, e);
  }

  function render(): void {
    sheet.innerHTML = `
      <div class="sheet__header">
        <h2 class="sheet__title" id="search-sheet-title">${escapeHtml(t('search', lang))}</h2>
        <button type="button" class="sheet__close" data-close aria-label="${escapeHtml(t('close', lang))}">✕</button>
      </div>
      <div class="sheet__body search-sheet__body">
        <input
          type="search"
          inputmode="search"
          autocomplete="off"
          class="search-sheet__input"
          data-input
          role="combobox"
          aria-expanded="false"
          aria-controls="search-sheet-listbox"
          aria-autocomplete="list"
          placeholder="${escapeHtml(t('searchPlaceholder', lang))}"
        />
        <ul class="search-sheet__list" id="search-sheet-listbox" role="listbox" data-list></ul>
      </div>
    `;
    inputEl = sheet.querySelector<HTMLInputElement>('[data-input]');
    listEl = sheet.querySelector<HTMLUListElement>('[data-list]');
    sheet.querySelector<HTMLButtonElement>('[data-close]')?.addEventListener('click', () => {
      close();
      opts.onClose();
    });
    inputEl?.addEventListener('input', onInput);
    inputEl?.addEventListener('keydown', onInputKeydown);
    listEl?.addEventListener('click', onListClick);
  }

  function open(): void {
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    results = [];
    activeIndex = -1;
    if (inputEl) inputEl.value = '';
    renderResults();
    sheet.hidden = false;
    restoreBackground = hideBackground(sheet);
    document.addEventListener('keydown', onKeydown);
    inputEl?.focus();
  }

  function close(): void {
    if (debounceTimer !== null) {
      clearTimeout(debounceTimer);
      debounceTimer = null;
    }
    sheet.hidden = true;
    document.removeEventListener('keydown', onKeydown);
    restoreBackground?.();
    restoreBackground = null;
    opener?.focus();
    opener = null;
  }

  render();

  return {
    open,
    close,
    setLang(next) {
      lang = next;
      render();
    },
  };
}
