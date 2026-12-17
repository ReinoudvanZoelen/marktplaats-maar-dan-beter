/** What the seller's own page (/u/<name>/<id>/) says about them. */
export interface SellerInfo {
  /** As the site phrases it, e.g. "7 jaar". */
  activeFor?: string;
  rating?: number;
  reviewCount?: number;
}

interface CacheEntry {
  info: SellerInfo | null;
  fetchedAt: number;
}

const CACHE_TTL = 7 * 24 * 60 * 60 * 1000;
const FAILED_TTL = 30 * 60 * 1000;
const MAX_PARALLEL = 2;

/** Reads the seller block from a seller page's __NEXT_DATA__; null when the page has none. */
export function parseSellerPage(html: string): SellerInfo | null {
  const match = /<script id="__NEXT_DATA__"[^>]*>(.*?)<\/script>/s.exec(html);
  if (!match) return null;
  const stack: unknown[] = [JSON.parse(match[1])];
  while (stack.length) {
    const node = stack.pop();
    if (!node || typeof node !== 'object') continue;
    const obj = node as Record<string, unknown>;
    if (typeof obj.periodSinceRegistrationDate === 'string') {
      const reviews = Array.isArray(obj.reviews) ? (obj.reviews as Record<string, unknown>[]) : [];
      const review = reviews.find((r) => r.reviewSystem === 'INTERNAL_REVIEWS') ?? reviews[0];
      return {
        activeFor: obj.periodSinceRegistrationDate,
        rating: typeof review?.rating === 'number' ? review.rating : undefined,
        reviewCount: typeof review?.numberOfReviews === 'number' ? review.numberOfReviews : 0,
      };
    }
    stack.push(...Object.values(obj));
  }
  return null;
}

export function formatSellerInfo(info: SellerInfo): string {
  const parts: string[] = [];
  if (info.activeFor) parts.push(`${info.activeFor} actief`);
  if (info.reviewCount) {
    const rating = info.rating !== undefined ? `★ ${info.rating.toFixed(1).replace('.', ',')} · ` : '';
    parts.push(`${rating}${info.reviewCount} ${info.reviewCount === 1 ? 'ervaring' : 'ervaringen'}`);
  } else {
    parts.push('geen ervaringen');
  }
  return parts.join(' · ');
}

/**
 * Seller info with a cache in chrome.storage.local. Seller pages are 100-400 kB,
 * so each seller is fetched at most once a week and only a few at a time.
 */
export class SellerInfoStore {
  private readonly memory = new Map<number, CacheEntry>();
  private readonly pending = new Set<number>();
  private readonly queue: number[] = [];
  private running = 0;

  constructor(private readonly onLoaded: () => void) {}

  /** Returns cached info, or undefined while it is being loaded (onLoaded fires when it arrives). */
  get(sellerId: number): SellerInfo | null | undefined {
    const entry = this.memory.get(sellerId);
    if (entry && Date.now() - entry.fetchedAt < (entry.info ? CACHE_TTL : FAILED_TTL)) return entry.info;
    if (!this.pending.has(sellerId)) {
      this.pending.add(sellerId);
      void this.load(sellerId);
    }
    return undefined;
  }

  private async load(sellerId: number) {
    const key = `seller:${sellerId}`;
    const stored = (await chrome.storage.local.get(key))[key] as CacheEntry | undefined;
    if (stored && Date.now() - stored.fetchedAt < (stored.info ? CACHE_TTL : FAILED_TTL)) {
      this.finish(sellerId, stored, false);
      return;
    }
    this.queue.push(sellerId);
    this.pump();
  }

  private pump() {
    while (this.running < MAX_PARALLEL && this.queue.length) {
      const sellerId = this.queue.shift()!;
      this.running++;
      void this.fetchSeller(sellerId).finally(() => {
        this.running--;
        this.pump();
      });
    }
  }

  private async fetchSeller(sellerId: number) {
    let info: SellerInfo | null = null;
    try {
      // The name part of the URL is not checked; the site redirects to the right one.
      const response = await fetch(`/u/-/${sellerId}/`, { credentials: 'same-origin' });
      if (response.ok) info = parseSellerPage(await response.text());
    } catch {
      // Network error: retried after FAILED_TTL.
    }
    this.finish(sellerId, { info, fetchedAt: Date.now() }, true);
  }

  private finish(sellerId: number, entry: CacheEntry, store: boolean) {
    this.memory.set(sellerId, entry);
    this.pending.delete(sellerId);
    if (store) void chrome.storage.local.set({ [`seller:${sellerId}`]: entry });
    this.onLoaded();
  }
}
