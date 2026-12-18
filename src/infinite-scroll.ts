// Endless list: when the user nears the end of the results, the next page is fetched
// and its listings are added below the site's own list. The site's list belongs to
// React, so ours is a separate <ul> next to it, cleared when the search changes.

const SITE_LIST = 'ul.hz-Listings--list-view';
const NEXT_LINK = '.hz-PaginationControls a[aria-label="Volgende"][href]';
/** Start loading this far before the end of the list. */
const MARGIN_PX = 1500;
/** After a failed load, wait this long before trying again; doubles up to the maximum. */
const RETRY_MS = 2000;
const MAX_RETRY_MS = 30_000;

export interface FetchedPage {
  /** The page's listing rows, ready to append to this document. */
  items: HTMLElement[];
  /** The page after it, or null at the end of the results. */
  next: string | null;
  /** The page's __NEXT_DATA__, for seller ids and the like. */
  data: unknown;
}

/** Reads the listings, the next page link and the page data from a search page's HTML. */
export function parsePage(html: string, doc: Document): FetchedPage {
  const page = new DOMParser().parseFromString(html, 'text/html');
  const items = [...page.querySelectorAll<HTMLElement>(`${SITE_LIST} > li.hz-Listing`)].map((li) => {
    const copy = doc.importNode(li, true);
    // The site sets most photos from data-src with its own script, which doesn't run here.
    for (const img of copy.querySelectorAll<HTMLImageElement>('img[data-src]')) {
      if (!img.getAttribute('src')) img.setAttribute('src', img.dataset.src!);
      img.setAttribute('loading', 'lazy');
      img.removeAttribute('fetchpriority');
    }
    return copy;
  });
  let data: unknown = null;
  try {
    data = JSON.parse(page.getElementById('__NEXT_DATA__')?.textContent ?? 'null');
  } catch {
    // Listings still work without it; only seller ids may be missing.
  }
  return { items, next: page.querySelector<HTMLAnchorElement>(NEXT_LINK)?.getAttribute('href') ?? null, data };
}

export interface InfiniteContext {
  /** New page data to learn seller ids from. */
  onData(data: unknown): void;
  /** The listing's id (the same one can come back on later pages) and its address. */
  describe(li: Element): { key?: string; url?: string };
}

/**
 * Some rows have no link: the site opens them from its own click handler, which doesn't
 * run on our copies. Open the listing from the row ourselves.
 */
function makeClickable(li: HTMLElement, url: string | undefined) {
  if (!url || li.querySelector('a[href*="/v/"]')) return;
  // Usually the row's cover link is there, only without an address.
  const links = li.querySelectorAll<HTMLAnchorElement>('a:not([href])');
  if (links.length) {
    links.forEach((a) => a.setAttribute('href', url));
    return;
  }
  li.style.cursor = 'pointer';
  li.addEventListener('click', (event) => {
    if ((event.target as Element).closest('a, button, input, summary, .mpf-details')) return;
    if (event.ctrlKey || event.metaKey || event.button === 1) window.open(url, '_blank', 'noopener');
    else location.assign(url);
  });
}

type State = 'idle' | 'loading' | 'end' | 'error';

export class InfiniteScroll {
  private list: HTMLUListElement | null = null;
  private status: HTMLElement | null = null;
  private siteList: Element | null = null;
  private search = '';
  private next: string | null = null;
  private page = 1;
  private state: State = 'idle';
  /** Pages fetched for this search; a "next" link back to one of them ends the list. */
  private fetched = new Set<string>();
  private retryMs = RETRY_MS;
  private retryTimer: ReturnType<typeof setTimeout> | undefined;
  private seen = new Set<string>();
  private onScroll: (() => void) | null = null;

  constructor(
    private doc: Document,
    private ctx: InfiniteContext,
    private fetchHtml: (url: string) => Promise<string> = (url) =>
      fetch(url, { credentials: 'same-origin' }).then((r) => {
        if (!r.ok) throw new Error(String(r.status));
        return r.text();
      }),
  ) {}

  /** Whether our list is on this page. */
  get active() {
    return !!this.list;
  }

  /** Called after every filter pass: sets up, resets after a new search, or tears down. */
  update(on: boolean) {
    // Filters after the # (distance, postcode, "vandaag", ...) only exist in the site's own
    // script: the HTML of the next page ignores them and would bring in the wrong listings.
    const hashFilters = (this.doc.location?.hash ?? '').length > 1;
    const siteList = on && !hashFilters ? this.doc.querySelector(SITE_LIST) : null;
    const search = searchKey(this.doc.location?.pathname ?? '', this.doc.location?.search ?? '');
    if (!siteList) {
      this.teardown();
      return;
    }
    if (siteList !== this.siteList || search !== this.search || !this.list?.isConnected) this.reset(siteList, search);
    this.doc.documentElement.classList.toggle('mpf-infinite', true);
    // The filter pass may just have hidden a whole page, pulling the end of the list up
    // without any scrolling: check again.
    if (this.state === 'idle' && this.nearEnd()) void this.loadMore();
  }

  private teardown() {
    if (this.onScroll) {
      this.doc.defaultView?.removeEventListener('scroll', this.onScroll);
      this.doc.defaultView?.removeEventListener('resize', this.onScroll);
    }
    this.onScroll = null;
    clearTimeout(this.retryTimer);
    this.list?.remove();
    this.status?.remove();
    this.list = this.status = this.siteList = null;
    this.doc.documentElement.classList.remove('mpf-infinite');
  }

  private reset(siteList: Element, search: string) {
    this.teardown();
    this.siteList = siteList;
    this.search = search;
    this.next = this.doc.querySelector<HTMLAnchorElement>(NEXT_LINK)?.getAttribute('href') ?? null;
    this.page = currentPage(this.doc.location?.pathname ?? '');
    this.state = this.next ? 'idle' : 'end';
    this.retryMs = RETRY_MS;
    this.fetched = new Set();
    this.seen = new Set([...siteList.querySelectorAll('li.hz-Listing')].map((li) => this.ctx.describe(li).key).filter((k): k is string => !!k));

    this.list = Object.assign(this.doc.createElement('ul'), { className: 'hz-Listings hz-Listings--list-view mpf-more-listings' });
    this.status = Object.assign(this.doc.createElement('div'), { className: 'mpf-infinite-status' });
    siteList.after(this.list, this.status);
    this.renderStatus();

    // A scroll check rather than an IntersectionObserver: a fast jump to the bottom can
    // pass the end of the list without it ever being in the observed zone.
    const view = this.doc.defaultView;
    if (view) {
      let queued = false;
      this.onScroll = () => {
        if (queued) return;
        queued = true;
        view.requestAnimationFrame(() => {
          queued = false;
          if (this.nearEnd()) void this.loadMore();
        });
      };
      view.addEventListener('scroll', this.onScroll, { passive: true });
      view.addEventListener('resize', this.onScroll, { passive: true });
    }
  }

  /** Loads pages until the end of the list is out of reach again. */
  async loadMore(): Promise<void> {
    if (this.state !== 'idle' || !this.next || !this.list) return;
    const list = this.list;
    this.state = 'loading';
    this.renderStatus();
    try {
      const url = this.next;
      const page = parsePage(await this.fetchHtml(url), this.doc);
      if (this.list !== list) return; // a new search started meanwhile
      this.ctx.onData(page.data);
      this.page++;
      const fresh = page.items.filter((li) => {
        const { key, url } = this.ctx.describe(li);
        if (key && this.seen.has(key)) return false;
        if (key) this.seen.add(key);
        makeClickable(li, url);
        return true;
      });
      const marker = Object.assign(this.doc.createElement('li'), { className: 'mpf-page-marker', textContent: `Pagina ${this.page}` });
      list.append(marker, ...fresh);
      this.next = page.next;
      this.fetched.add(url);
      if (this.next && this.fetched.has(this.next)) this.next = null;
      this.state = this.next ? 'idle' : 'end';
      this.retryMs = RETRY_MS;
    } catch {
      if (this.list !== list) return;
      // Try again by itself, a little later each time (the connection may be gone for a while).
      this.state = 'error';
      clearTimeout(this.retryTimer);
      this.retryTimer = setTimeout(() => {
        if (this.list !== list || this.state !== 'error') return;
        this.state = 'idle';
        this.renderStatus();
        if (this.nearEnd()) void this.loadMore();
      }, this.retryMs);
      this.retryMs = Math.min(this.retryMs * 2, MAX_RETRY_MS);
    }
    this.renderStatus();
    // Pages that added nothing to see leave the end in reach: the observer won't fire again.
    if (this.state === 'idle' && this.nearEnd()) void this.loadMore();
  }

  /** True when the end of our list is above the bottom of the screen plus the margin. */
  private nearEnd() {
    const view = this.doc.defaultView;
    return !!this.status && !!view && this.status.getBoundingClientRect().top < view.innerHeight + MARGIN_PX;
  }

  private renderStatus() {
    const status = this.status;
    if (!status) return;
    const text = (t: string) => Object.assign(this.doc.createElement('span'), { textContent: t });
    status.classList.toggle('mpf-loading', this.state === 'loading');
    if (this.state === 'loading') {
      const spinner = Object.assign(this.doc.createElement('span'), { className: 'mpf-spinner' });
      spinner.setAttribute('aria-hidden', 'true');
      status.replaceChildren(spinner, text(`Pagina ${this.page + 1} laden…`));
    }
    else if (this.state === 'end') status.replaceChildren(text(this.list?.children.length ? 'Dit waren alle advertenties.' : ''));
    else if (this.state === 'error') status.replaceChildren(text('Laden lukte niet; zo meteen opnieuw…'));
    // Idle: nothing to show until the next page is actually on its way.
    else status.replaceChildren();
  }
}

/** The search without its page number: page 3 and page 1 of one search are the same list. */
export const searchKey = (path: string, query: string) => path.replace(/\/p\/\d+\/?$/, '/') + query;

const currentPage = (path: string) => Number(/\/p\/(\d+)\/?$/.exec(path)?.[1] ?? 1);
