import { normalizeName, type Settings } from './settings';

/** What the site's own JSON tells us about a listing, keyed by item id. */
export interface ListingData {
  itemId: string;
  title?: string;
  sellerId?: number;
  sellerName?: string;
  hasWebsite: boolean;
  priceKind?: string;
  /** Destination for a route: "Utrecht, Nederland". */
  place?: string;
  /** Path of the listing page, "/v/...". */
  url?: string;
  /** Asking price in cents: a fixed price or "Bieden vanaf". */
  priceCents?: number;
}

/**
 * Listings without a plain price, keyed by the site's priceInfo.priceType, plus
 * RESERVED for its separate "reserved" flag. "Bieden vanaf € …" (MIN_BID) has a price.
 */
export const PRICE_KINDS: Record<string, string> = {
  FAST_BID: 'Bieden',
  RESERVED: 'Gereserveerd',
  SEE_DESCRIPTION: 'Zie omschrijving',
  ON_REQUEST: 'Op aanvraag',
  NOTK: 'N.o.t.k.',
  FREE: 'Gratis',
};

const priceKindOf = (obj: Record<string, unknown>): string | undefined => {
  if (obj.reserved === true) return 'RESERVED';
  const type = (obj.priceInfo as Record<string, unknown> | undefined)?.priceType;
  return typeof type === 'string' ? type : undefined;
};

const placeOf = (obj: Record<string, unknown>): string | undefined => {
  const location = obj.location as Record<string, unknown> | undefined;
  // Webshops may list "Heel Nederland" (onCountryLevel): no place to drive to.
  if (typeof location?.cityName !== 'string' || !location.cityName || location.onCountryLevel === true) return undefined;
  return typeof location.countryName === 'string' ? `${location.cityName}, ${location.countryName}` : location.cityName;
};

const priceCentsOf = (obj: Record<string, unknown>): number | undefined => {
  const info = obj.priceInfo as { priceType?: string; priceCents?: number } | undefined;
  const hasPrice = info?.priceType === 'FIXED' || info?.priceType === 'MIN_BID';
  return hasPrice && typeof info.priceCents === 'number' && info.priceCents > 0 ? info.priceCents : undefined;
};

/** "€ 1.100,00" or "Bieden vanaf € 95" in cents, for listings missing from the page data. */
export function priceCentsFromText(text: string): number | undefined {
  const match = /\u20ac\s*([\d.]+)(?:,(\d{2}|-))?/.exec(text);
  if (!match) return undefined;
  const cents = Number(match[1].replace(/\./g, '')) * 100 + (match[2] && match[2] !== '-' ? Number(match[2]) : 0);
  return cents > 0 ? cents : undefined;
}

const listingUrlOf = (obj: Record<string, unknown>): string | undefined =>
  typeof obj.vipUrl === 'string' && obj.vipUrl.startsWith('/v/') ? obj.vipUrl : undefined;

/** One rendered search result, combined from the DOM and ListingData. */
export interface Listing {
  itemId?: string;
  title: string;
  description: string;
  sellerId?: number;
  sellerName: string;
  /** Text of the priority badge: "Topadvertentie", "Dagtopper" or empty. */
  priority: string;
  isAdmarkt: boolean;
  hasWebsite: boolean;
  /** A PRICE_KINDS key, FIXED, MIN_BID, or undefined when unknown. */
  priceKind?: string;
  place?: string;
  url?: string;
  priceCents?: number;
}

/** A search result in list view, or a card in photo view ("#view:gallery-view"). */
export const LISTING_SELECTOR = 'li.hz-Listing, ul.hz-ContentCards > li:has(> article.hz-StructuredListing)';

const ITEM_ID_IN_URL = /\/([am]\d+)-/;

/**
 * Collects listing data from any JSON the site produces (__NEXT_DATA__,
 * /lrp/api/search, complementary listings): every object with an itemId and
 * sellerInformation, wherever it sits.
 */
export function extractListingData(json: unknown, into = new Map<string, ListingData>()) {
  const stack: unknown[] = [json];
  while (stack.length) {
    const node = stack.pop();
    if (!node || typeof node !== 'object') continue;
    if (Array.isArray(node)) {
      stack.push(...node);
      continue;
    }
    const obj = node as Record<string, unknown>;
    const seller = obj.sellerInformation as Record<string, unknown> | undefined;
    if (typeof obj.itemId === 'string' && seller && typeof seller === 'object') {
      into.set(obj.itemId, {
        itemId: obj.itemId,
        title: typeof obj.title === 'string' ? obj.title.trim() : undefined,
        sellerId: typeof seller.sellerId === 'number' ? seller.sellerId : undefined,
        sellerName: typeof seller.sellerName === 'string' ? seller.sellerName : undefined,
        hasWebsite: seller.showWebsiteUrl === true,
        priceKind: priceKindOf(obj),
        place: placeOf(obj),
        url: listingUrlOf(obj),
        priceCents: priceCentsOf(obj),
      });
    }
    stack.push(...Object.values(obj));
  }
  return into;
}

const PRIORITY_LABELS: Record<string, string> = { TOPADVERTENTIE: 'Topadvertentie', DAGTOPPER: 'Dagtopper' };

/** Builds a Listing straight from a search API result, for pages that are not rendered. */
export function listingFromJson(obj: Record<string, unknown>): Listing {
  const seller = (obj.sellerInformation ?? {}) as Record<string, unknown>;
  const itemId = typeof obj.itemId === 'string' ? obj.itemId : undefined;
  return {
    itemId,
    title: String(obj.title ?? ''),
    description: String(obj.description ?? ''),
    sellerId: typeof seller.sellerId === 'number' ? seller.sellerId : undefined,
    sellerName: String(seller.sellerName ?? ''),
    priority: PRIORITY_LABELS[String(obj.priorityProduct)] ?? '',
    isAdmarkt: itemId?.startsWith('a') ?? false,
    hasWebsite: seller.showWebsiteUrl === true,
    priceKind: priceKindOf(obj),
    place: placeOf(obj),
    url: listingUrlOf(obj),
    priceCents: priceCentsOf(obj),
  };
}

// List view uses CSS modules (ListingTitle_hz-Listing-title-new__nbyD0), so match on the stable
// part; photo view uses plain classes. Each field lists the list-view selector first.
const text = (root: Element, selector: string) => root.querySelector(selector)?.textContent?.trim() ?? '';

const TITLE = '[class*="hz-Listing-title-new"], .hz-StructuredListing-title';
const DESCRIPTION = '[class*="hz-Listing-description-new"]';
const SELLER_NAME = '.hz-Listing-seller-name-new';
const PRIORITY = '[class*="hz-Listing-priority-new"], .hz-priority-product';
const PRICE = 'h5[class*="hz-Listing-price"], article .hz-Title--title5';
export const LOCATION = '[data-testid="location-label"]';

/** Reads the price kind from the price text, for listings missing from the page data. */
function priceKindFromText(price: string): string | undefined {
  return Object.keys(PRICE_KINDS).find((kind) => PRICE_KINDS[kind].toLowerCase() === price.toLowerCase());
}

export function readListing(li: Element, data: Map<string, ListingData>): Listing {
  const title = text(li, TITLE);
  const href = (li.querySelector('a[href*="/v/"]')?.getAttribute('href') ?? '').replace(/^https:\/\/www\.marktplaats\.nl/, '');
  let itemId = ITEM_ID_IN_URL.exec(href)?.[1];
  let known = itemId ? data.get(itemId) : undefined;
  if (!itemId) {
    // Some results have no href (the site navigates in a click handler); match them by title.
    known = [...data.values()].find((d) => d.title === title);
    itemId = known?.itemId;
  }
  return {
    itemId,
    title,
    description: text(li, DESCRIPTION),
    sellerId: known?.sellerId,
    sellerName: known?.sellerName ?? text(li, SELLER_NAME),
    priority: text(li, PRIORITY),
    isAdmarkt: itemId?.startsWith('a') ?? false,
    hasWebsite: known?.hasWebsite ?? li.querySelector('.hz-Listing-seller-external-link') !== null,
    priceKind: known?.priceKind ?? priceKindFromText(text(li, PRICE)),
    place: known ? known.place : text(li, LOCATION) || undefined,
    url: href.startsWith('/v/') ? href : known?.url,
    priceCents: known ? known.priceCents : priceCentsFromText(text(li, PRICE)),
  };
}

/** Returns why a listing should be hidden (shown to the user), or null to keep it. */
export function hideReason(listing: Listing, settings: Settings): string | null {
  if (!settings.enabled) return null;

  const sellerName = normalizeName(listing.sellerName);
  const blocked = settings.blockedSellers.find((s) =>
    s.id !== undefined && listing.sellerId !== undefined
      ? s.id === listing.sellerId
      : normalizeName(s.name) === sellerName,
  );
  if (blocked) return `Geblokkeerde verkoper: ${listing.sellerName}`;

  const haystack = `${listing.title} ${listing.description}`.toLocaleLowerCase('nl');
  const keyword = settings.blockedKeywords.find(
    (k) => k.trim() && haystack.includes(k.trim().toLocaleLowerCase('nl')),
  );
  if (keyword) return `Bevat "${keyword.trim()}"`;

  const priority = listing.priority.toLowerCase();
  if (settings.hideTopAds && priority.includes('topadvertentie')) return 'Topadvertentie';
  if (settings.hideDagtoppers && priority.includes('dagtopper')) return 'Dagtopper';
  if (settings.hideAdmarkt && listing.isAdmarkt) return `Advertentie van webwinkel: ${listing.sellerName}`;
  if (settings.hideWebsiteSellers && listing.hasWebsite) return `Verkoper met website: ${listing.sellerName}`;
  if (listing.priceKind && settings.hiddenPriceKinds.includes(listing.priceKind)) {
    return `Geen prijs: ${PRICE_KINDS[listing.priceKind] ?? listing.priceKind}`;
  }
  return null;
}
