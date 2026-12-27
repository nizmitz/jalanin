// Exemptions sheet (Task A8): which vehicles are exempt from gage, why, and as of when. Same
// sheet chrome and a11y as the About/layer-panel sheets (focus trap + hideBackground from
// src/dialog.ts). Reachable from the "Pengecualian" link next to the gage status chip and from
// an entry in the About sheet (src/about.ts).
import { escapeHtml } from './html';
import { hideBackground, trapTabKey } from './dialog';
import { freshness } from './freshness';
import { EXEMPTIONS } from './exemptions';
import { t } from './i18n';
import type { ExemptionItem } from './exemptions';
import type { Lang } from './i18n';

export interface ExemptionsSheetOptions {
  lang: Lang;
  onClose: () => void;
  // Injected for tests so a fixed "now" can be asserted against the real as_of without waiting
  // for it to actually go stale (mirrors src/about.ts).
  now?: Date;
}

export interface ExemptionsSheet {
  open(): void;
  close(): void;
  setLang(lang: Lang): void;
}

export function mountExemptionsSheet(
  root: HTMLElement,
  opts: ExemptionsSheetOptions,
): ExemptionsSheet {
  let lang = opts.lang;
  let opener: HTMLElement | null = null;
  let restoreBackground: (() => void) | null = null;

  const sheet = document.createElement('div');
  sheet.className = 'sheet exemptions-sheet';
  sheet.setAttribute('role', 'dialog');
  sheet.setAttribute('aria-modal', 'true');
  sheet.setAttribute('aria-labelledby', 'exemptions-sheet-title');
  sheet.hidden = true;
  root.appendChild(sheet);

  function itemHtml(item: ExemptionItem): string {
    const label = lang === 'id' ? item.id_label : item.en_label;
    const note = lang === 'id' ? item.note_id : item.note_en;
    return `
      <li class="exemptions-item" data-exemption-item="${escapeHtml(item.id)}">
        <span class="exemptions-item__label">${escapeHtml(label)}</span>
        <span class="exemptions-item__note">${escapeHtml(note)}</span>
      </li>`;
  }

  function sourceLinksHtml(): string {
    return EXEMPTIONS.source
      .map((href, i) => {
        const label =
          EXEMPTIONS.source.length > 1
            ? `${t('sourceLink', lang)} ${String(i + 1)}`
            : t('sourceLink', lang);
        return `<a href="${escapeHtml(href)}" target="_blank" rel="noopener noreferrer">${escapeHtml(label)}</a>`;
      })
      .join(' ');
  }

  function render(): void {
    const stale = freshness(EXEMPTIONS.as_of, opts.now) === 'stale';
    const badge = stale
      ? `<span class="badge badge--amber" data-badge>${escapeHtml(t('needsReview', lang))}</span>`
      : '';
    sheet.innerHTML = `
      <div class="sheet__header">
        <h2 class="sheet__title" id="exemptions-sheet-title">${escapeHtml(t('exemptions', lang))}</h2>
        <button type="button" class="sheet__close" data-close aria-label="${escapeHtml(t('close', lang))}">✕</button>
      </div>
      <div class="sheet__body exemptions-sheet__body">
        <p>${escapeHtml(t('exemptionsIntro', lang))}</p>
        <ul class="exemptions-list">${EXEMPTIONS.items.map(itemHtml).join('')}</ul>
        <p class="exemptions-asof" data-asof>${escapeHtml(EXEMPTIONS.as_of)} ${badge}</p>
        <p class="exemptions-asof-source" data-asof-source>${sourceLinksHtml()}</p>
      </div>
    `;
    wireClose();
  }

  function wireClose(): void {
    sheet.querySelector<HTMLButtonElement>('[data-close]')?.addEventListener('click', () => {
      close();
      opts.onClose();
    });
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

  function open(): void {
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    render();
    sheet.hidden = false;
    restoreBackground = hideBackground(sheet);
    document.addEventListener('keydown', onKeydown);
    sheet.querySelector<HTMLButtonElement>('[data-close]')?.focus();
  }

  function close(): void {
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
