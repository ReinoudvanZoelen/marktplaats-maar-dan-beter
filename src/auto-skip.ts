/** Most search API requests per jump: enough for a few hundred pages. */
const MAX_PROBES = 20;
/** Pages clicked through one by one (no search API URL known yet) before asking. */
const MAX_CLICKS = 10;
const SETTLE_MS = 800;
const STATE_KEY = 'mpf-auto-skip';

interface SkipState {
  /** Pages skipped since the last page with visible results. */
  chain: number;
  /** The last page we left, and its item ids: while the next page loads the old results may still show. */
  lastPage: string;
  lastSignature: string;
  /** When we last moved on; older state belongs to an earlier search and is ignored. */
  at: number;
}

const EMPTY_STATE: SkipState = { chain: 0, lastPage: '', lastSignature: '', at: 0 };
const STATE_TTL = 60_000;

/**
 * Whether the page now shown was reached with Back/Forward. Such pages are never
 * skipped, or Back would bounce straight forward again.
 */
let reachedByHistory =
  (performance.getEntriesByType('navigation')[0] as PerformanceNavigationTiming | undefined)?.type === 'back_forward';

// The Navigation API also reports the site's in-page navigations (pushState, popstate).
(globalThis as { navigation?: EventTarget }).navigation?.addEventListener('navigate', (event) => {
  reachedByHistory = (event as Event & { navigationType?: string }).navigationType === 'traverse';
});

// A page restored from the back/forward cache keeps running scripts but fires no "navigate".
globalThis.addEventListener?.('pageshow', (event) => {
  if ((event as PageTransitionEvent).persisted) reachedByHistory = true;
});
// A skip still pending when the page is left would otherwise resume when Back restores it.
globalThis.addEventListener?.('pagehide', () => {
  clearTimeout(timer);
  timer = undefined;
});

export interface SkipContext {
  enabled: boolean;
  /** The last /lrp/api/search URL the site requested; used as a template to look ahead. */
  searchUrl?: string;
  /** Whether a raw search API listing would stay visible with the current settings. */
  isVisible: (listing: Record<string, unknown>) => boolean;
}

// sessionStorage survives full page loads within the tab.
function loadState(): SkipState {
  try {
    const state: SkipState = { ...EMPTY_STATE, ...JSON.parse(sessionStorage.getItem(STATE_KEY) ?? '{}') };
    return Date.now() - state.at < STATE_TTL ? state : EMPTY_STATE;
  } catch {
    return EMPTY_STATE;
  }
}

const saveState = (state: SkipState) => sessionStorage.setItem(STATE_KEY, JSON.stringify(state));

const pageKey = () => location.pathname + location.search;

const currentPage = () => Number(/\/p\/(\d+)\/?$/.exec(location.pathname)?.[1] ?? 1);

/** URL of page n of the current search, keeping filters in the query and hash. */
export function pageUrl(path: string, n: number): string {
  const base = path.replace(/\/p\/\d+\/?$/, '/').replace(/\/?$/, '/');
  return base + (n > 1 ? `p/${n}/` : '');
}

const nextPageLink = () => document.querySelector<HTMLAnchorElement>('.hz-PaginationControls a[aria-label="Volgende"][href]');

type ProbeResult = 'visible' | 'hidden' | 'end';

/**
 * Finds the first page after `from` with a visible listing, using the site's search API.
 * Paid listings come first, so it probes 1, 2, 4, 8… pages ahead and then halves the gap.
 * Returns null when no such page exists (or MAX_PROBES runs out).
 */
export async function findFirstVisiblePage(
  searchUrl: string,
  from: number,
  isVisible: SkipContext['isVisible'],
  fetchJson: (url: string) => Promise<unknown> = (url) => fetch(url, { credentials: 'same-origin' }).then((r) => r.json()),
): Promise<number | null> {
  const url = new URL(searchUrl, 'https://www.marktplaats.nl');
  const limit = Number(url.searchParams.get('limit')) || 30;
  let probes = 0;

  const probe = async (page: number): Promise<ProbeResult> => {
    probes++;
    url.searchParams.set('offset', String((page - 1) * limit));
    const json = (await fetchJson(url.pathname + url.search)) as { listings?: Record<string, unknown>[] };
    const listings = json?.listings ?? [];
    if (listings.length === 0) return 'end';
    return listings.some(isVisible) ? 'visible' : 'hidden';
  };

  // Gallop until a visible page or the end of the results.
  let lo = from;
  let hi = from;
  let hiResult: ProbeResult = 'end';
  for (let step = 1; probes < MAX_PROBES; step *= 2) {
    hi = from + step;
    hiResult = await probe(hi);
    if (hiResult !== 'hidden') break;
    lo = hi;
  }
  if (hiResult === 'hidden') return null;

  // Halve (lo, hi]: lo is all hidden, hi is visible or past the end.
  while (hi - lo > 1 && probes < MAX_PROBES) {
    const mid = Math.floor((lo + hi) / 2);
    const result = await probe(mid);
    if (result === 'hidden') lo = mid;
    else [hi, hiResult] = [mid, result];
  }
  return hiResult === 'visible' && hi - lo === 1 ? hi : null;
}

let timer: number | undefined;
let timerSignature = '';
let busy = false;

/**
 * Called after every filter pass. When every result on the page is hidden and the
 * results stay the same for a moment, moves on to the first page with visible results.
 */
export function checkForEmptyPage(total: number, shown: number, signature: string, ctx: SkipContext) {
  const allHidden = ctx.enabled && total > 0 && shown === 0;
  // Unrelated DOM changes (banners, our own notice) re-run this; keep a pending timer for the same results.
  if (busy || (allHidden && timer !== undefined && timerSignature === signature)) return;
  clearTimeout(timer);
  timer = undefined;
  if (!ctx.enabled || total === 0) return;

  if (!allHidden) {
    const state = loadState();
    if (state.chain > 0) {
      const pages = state.chain === 1 ? 'pagina' : "pagina's";
      showNotice(`${state.chain} ${pages} met alleen verborgen resultaten overgeslagen.`, null, 6000);
      saveState({ ...state, chain: 0 });
    }
    return;
  }

  timerSignature = signature;
  timer = window.setTimeout(() => {
    timer = undefined;
    busy = true;
    void skip(signature, ctx).finally(() => (busy = false));
  }, SETTLE_MS);
}

async function skip(signature: string, ctx: SkipContext) {
  const state = loadState();
  const page = pageKey();
  // The site may still show the page we just left while the next one loads.
  if (signature === state.lastSignature && page !== state.lastPage) return;

  const next = nextPageLink();
  const clickNext = () => {
    saveState({ ...loadState(), chain: 0 });
    next?.click();
  };
  const leave = (skippedPages: number) =>
    saveState({ chain: state.chain + skippedPages, lastPage: page, lastSignature: signature, at: Date.now() });

  if (reachedByHistory) {
    showNotice('Alle resultaten op deze pagina zijn verborgen.', next ? { label: 'Volgende pagina', onClick: clickNext } : null);
    return;
  }

  // With a search API URL, look ahead and jump straight to the right page.
  if (ctx.searchUrl) {
    const from = currentPage();
    showNotice('Alles op deze pagina is verborgen; zoeken naar een pagina met resultaten…', null);
    let target: number | null = null;
    try {
      target = await findFirstVisiblePage(ctx.searchUrl, from, ctx.isVisible);
    } catch {
      // Fall back to clicking "Volgende" below.
    }
    // The look-ahead takes a moment; the user may have moved on (or come back) meanwhile.
    if (reachedByHistory || pageKey() !== page) return;
    if (target !== null) {
      leave(target - from);
      location.assign(pageUrl(location.pathname, target) + location.search + location.hash);
      return;
    }
    if (target === null && !next) {
      showNotice('Alle resultaten zijn verborgen en er zijn geen volgende pagina\'s.', null);
      return;
    }
    showNotice('Geen pagina met zichtbare resultaten gevonden in de volgende pagina\'s.', next ? { label: 'Volgende pagina', onClick: clickNext } : null);
    return;
  }

  // First page of a fresh page load: no API URL yet, so click once; the site then fetches page 2 via the API.
  if (!next) {
    showNotice('Alle resultaten zijn verborgen en er zijn geen volgende pagina\'s.', null);
    return;
  }
  if (state.chain >= MAX_CLICKS) {
    showNotice(`${state.chain} pagina's achter elkaar hadden alleen verborgen resultaten.`, { label: 'Verder zoeken', onClick: clickNext });
    return;
  }
  leave(1);
  showNotice('Alles op deze pagina is verborgen, naar de volgende pagina…', null);
  next.click();
}

// --- Notice: our own element on <body>, outside the site's React tree ---

let noticeTimer: number | undefined;

export function showNotice(text: string, action: { label: string; onClick: () => void } | null, hideAfterMs?: number) {
  let notice = document.getElementById('mpf-notice');
  // Rebuilding the notice is a DOM change, which re-runs the filter pass; avoid that loop.
  if (notice?.dataset.text === text) return;
  if (!notice) {
    notice = document.createElement('div');
    notice.id = 'mpf-notice';
    document.body.append(notice);
  }
  const message = document.createElement('span');
  message.textContent = text;
  const close = document.createElement('button');
  close.textContent = '✕';
  close.title = 'Sluiten';
  close.addEventListener('click', () => notice!.remove());
  const parts: Node[] = [message];
  if (action) {
    const button = document.createElement('button');
    button.className = 'mpf-notice-action';
    button.textContent = action.label;
    button.addEventListener('click', () => {
      notice!.remove();
      action.onClick();
    });
    parts.push(button);
  }
  notice.replaceChildren(...parts, close);
  notice.dataset.text = text;

  clearTimeout(noticeTimer);
  if (hideAfterMs) noticeTimer = window.setTimeout(() => notice!.remove(), hideAfterMs);
}
