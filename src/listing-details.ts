/** What a listing's own page adds to a search result. */
export interface ListingDetails {
  /** Full description; line breaks kept as \n. */
  description: string;
  /** "Kenmerken": label and value. */
  attributes: [string, string][];
  bidCount: number;
  /** Highest bid in cents. */
  highestBid?: number;
  views?: number;
  favorites?: number;
  /** ISO date the listing went online. */
  since?: string;
}

/** Text of an element with <br> and block ends turned into line breaks. */
function textWithBreaks(el: Element): string {
  const copy = el.cloneNode(true) as Element;
  for (const br of copy.querySelectorAll('br')) br.replaceWith('\n');
  for (const block of copy.querySelectorAll('p, div, li')) block.append('\n');
  return (copy.textContent ?? '').replace(/\n{3,}/g, '\n\n').trim();
}

/**
 * The listing object of window.__CONFIG__ in a listing page's HTML, or in the text of the
 * script that sets it. Empty when there is none.
 */
export function configListing(html: string): Record<string, unknown> {
  const config = /window\.__CONFIG__\s*=\s*(\{.*?\});\s*(?:<\/script>|$)/s.exec(html);
  try {
    if (config) return (JSON.parse(config[1]).listing ?? {}) as Record<string, unknown>;
  } catch {
    // Not valid JSON: no data.
  }
  return {};
}

/** Reads a listing page (/v/...). Returns null when it holds no listing. */
export function parseListingPage(html: string): ListingDetails | null {
  const doc = new DOMParser().parseFromString(html, 'text/html');
  const descriptionEl = doc.querySelector('[data-collapsable="description"]');

  const attributes: [string, string][] = [];
  for (const item of doc.querySelectorAll('[class*="Attributes-module-item"]')) {
    const label = item.querySelector('[class*="Attributes-module-label"]')?.textContent?.trim();
    const value = item.querySelector('[class*="Attributes-module-value"]')?.textContent?.trim();
    if (label && value) attributes.push([label, value]);
  }

  // The page's own data: bids and statistics.
  const listing = configListing(html);
  if (!descriptionEl && !listing.itemId) return null;

  const bids = ((listing.bidsInfo as { bids?: { value?: number }[] } | undefined)?.bids ?? []).filter(
    (b) => typeof b.value === 'number',
  );
  const stats = (listing.stats ?? {}) as { viewCount?: number; favoritedCount?: number; since?: string };
  return {
    description: descriptionEl ? textWithBreaks(descriptionEl) : '',
    attributes,
    bidCount: bids.length,
    highestBid: bids.length ? Math.max(...bids.map((b) => b.value!)) : undefined,
    views: stats.viewCount,
    favorites: stats.favoritedCount,
    since: stats.since,
  };
}

export const euro = (cents: number) =>
  new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);

/** One line with bids and statistics: "Hoogste bod € 400 (3 biedingen) · 712× bekeken · ...". */
export function formatFacts(details: ListingDetails): string {
  const parts: string[] = [];
  if (details.highestBid !== undefined) {
    const count = details.bidCount === 1 ? '1 bod' : `${details.bidCount} biedingen`;
    parts.push(`Hoogste bod ${euro(details.highestBid)} (${count})`);
  }
  if (details.views !== undefined) parts.push(`${details.views}× bekeken`);
  if (details.favorites) parts.push(`${details.favorites}× bewaard`);
  if (details.since) {
    const date = new Date(details.since);
    if (!Number.isNaN(date.getTime())) {
      parts.push(`online sinds ${date.toLocaleDateString('nl-NL', { day: 'numeric', month: 'short', year: 'numeric' })}`);
    }
  }
  return parts.join(' · ');
}

export type DetailsState = { status: 'loading' } | { status: 'error' } | { status: 'done'; details: ListingDetails };

/** Loads listing pages on demand, once per url for the lifetime of the page. */
export class ListingDetailsStore {
  private readonly states = new Map<string, DetailsState>();

  constructor(private readonly onChange: () => void) {}

  get(url: string): DetailsState {
    let state = this.states.get(url);
    if (!state) {
      state = { status: 'loading' };
      this.states.set(url, state);
      void this.load(url);
    }
    return state;
  }

  /** Lets a failed load be tried again. */
  retryIfFailed(url: string) {
    if (this.states.get(url)?.status === 'error') this.states.delete(url);
  }

  private async load(url: string) {
    let state: DetailsState = { status: 'error' };
    try {
      const response = await fetch(url, { credentials: 'same-origin' });
      const details = response.ok ? parseListingPage(await response.text()) : null;
      if (details) state = { status: 'done', details };
    } catch {
      // Shown as an error; a reload tries again.
    }
    this.states.set(url, state);
    this.onChange();
  }
}
