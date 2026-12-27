// First-run cards: plate parity, location permission, offline download. Shown once (the caller
// gates on getOnboarded()); every card can be skipped, and finishing always reports back exactly
// once so the caller can persist that it ran.
import { hideBackground, trapTabKey } from './dialog';
import { escapeHtml } from './html';
import { t } from './i18n';
import { offlineSupported } from './offline';
import type { Parity } from './gage';
import type { Lang, StringKey } from './i18n';

export interface OnboardingOptions {
  lang: Lang;
  onParity: (p: Parity) => void;
  onAllowLocation: () => void;
  onDownloadOffline: () => void;
  onDone: () => void;
}

export interface Onboarding {
  open: () => void;
  close: () => void;
}

type CardId = 'parity' | 'location' | 'offline';

interface ConnectionInfo {
  type?: string;
  saveData?: boolean;
}

// An 80 MB download is a bad thing to put in front of someone on mobile data, so the offline
// card only appears when the connection looks unmetered. The API is Chromium-only; when it is
// absent we can't tell, and the card stays (its own copy states the size).
function onMeteredConnection(): boolean {
  const connection = (navigator as Navigator & { connection?: ConnectionInfo }).connection;
  if (!connection) return false;
  return connection.type === 'cellular' || connection.saveData === true;
}

function cardIds(): CardId[] {
  const ids: CardId[] = ['parity', 'location'];
  if (offlineSupported() && !onMeteredConnection()) ids.push('offline');
  return ids;
}

const TITLE_KEY: Record<CardId, StringKey> = {
  parity: 'onboardTitle1',
  location: 'onboardTitle2',
  offline: 'onboardTitle3',
};

const BODY_KEY: Record<CardId, StringKey> = {
  parity: 'onboardBody1',
  location: 'onboardBody2',
  offline: 'onboardBody3',
};

export function mountOnboarding(root: HTMLElement, opts: OnboardingOptions): Onboarding {
  const lang = opts.lang;
  const ids = cardIds();
  let index = 0;
  let opener: HTMLElement | null = null;
  let restoreBackground: (() => void) | null = null;
  let finished = false;

  const overlay = document.createElement('div');
  overlay.className = 'onboarding';
  overlay.setAttribute('role', 'dialog');
  overlay.setAttribute('aria-modal', 'true');
  overlay.setAttribute('aria-labelledby', 'onboarding-title');
  overlay.hidden = true;
  root.appendChild(overlay);

  function buttonsHtml(id: CardId): string {
    if (id === 'parity') {
      return `
        <button type="button" class="onboarding__choice" data-parity="odd">${escapeHtml(t('odd', lang))}</button>
        <button type="button" class="onboarding__choice" data-parity="even">${escapeHtml(t('even', lang))}</button>`;
    }
    if (id === 'location') {
      return `
        <button type="button" class="onboarding__primary" data-allow>${escapeHtml(t('follow', lang))}</button>
        <button type="button" class="onboarding__secondary" data-next>${escapeHtml(t('later', lang))}</button>`;
    }
    return `
      <button type="button" class="onboarding__primary" data-download>${escapeHtml(t('downloadMap', lang))}</button>
      <button type="button" class="onboarding__secondary" data-next>${escapeHtml(t('skip', lang))}</button>`;
  }

  function render(): void {
    const id = ids[index] ?? 'parity';
    const dots = ids
      .map(
        (_, i) =>
          `<span class="onboarding__dot${i === index ? ' onboarding__dot--on' : ''}" aria-hidden="true"></span>`,
      )
      .join('');
    overlay.innerHTML = `
      <div class="onboarding__card">
        <h2 class="onboarding__title" id="onboarding-title">${escapeHtml(t(TITLE_KEY[id], lang))}</h2>
        <p class="onboarding__body">${escapeHtml(t(BODY_KEY[id], lang))}</p>
        <div class="onboarding__actions">${buttonsHtml(id)}</div>
        <div class="onboarding__footer">
          <div class="onboarding__dots" role="presentation">${dots}</div>
          <button type="button" class="onboarding__skip" data-skip>${escapeHtml(t('skip', lang))}</button>
        </div>
      </div>`;
    overlay.querySelector<HTMLButtonElement>('button')?.focus();
  }

  function advance(): void {
    if (index < ids.length - 1) {
      index += 1;
      render();
      return;
    }
    finish();
  }

  function finish(): void {
    if (finished) return;
    finished = true;
    close();
    opts.onDone();
  }

  function onClick(e: MouseEvent): void {
    const target = e.target;
    if (!(target instanceof HTMLElement)) return;
    const parity = target.closest<HTMLElement>('[data-parity]')?.dataset.parity;
    if (parity === 'odd' || parity === 'even') {
      opts.onParity(parity);
      advance();
      return;
    }
    if (target.closest('[data-allow]')) {
      opts.onAllowLocation();
      advance();
      return;
    }
    if (target.closest('[data-download]')) {
      opts.onDownloadOffline();
      finish();
      return;
    }
    if (target.closest('[data-next]')) {
      advance();
      return;
    }
    if (target.closest('[data-skip]')) finish();
  }

  function onKeydown(e: KeyboardEvent): void {
    if (e.key === 'Escape') {
      e.preventDefault();
      finish();
      return;
    }
    trapTabKey(overlay, e);
  }

  overlay.addEventListener('click', onClick);

  function open(): void {
    opener = document.activeElement instanceof HTMLElement ? document.activeElement : null;
    index = 0;
    render();
    overlay.hidden = false;
    restoreBackground = hideBackground(overlay);
    document.addEventListener('keydown', onKeydown);
  }

  function close(): void {
    overlay.hidden = true;
    document.removeEventListener('keydown', onKeydown);
    restoreBackground?.();
    restoreBackground = null;
    opener?.focus();
    opener = null;
  }

  return { open, close };
}
