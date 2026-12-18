import type { SeenEntry } from './history';
import { euro } from './listing-details';
import type { Listing } from './listings';

// A listing's own page (/v/...): its data from window.__CONFIG__, the lines of our panel
// next to the price, and the panel itself.

export interface Bid {
  value: number;
  /** ISO date. */
  date?: string;
}

export interface ItemPage {
  itemId: string;
  title: string;
  sellerId?: number;
  sellerName: string;
  /** As the site phrases it, e.g. "17 jaar". */
  activeFor?: string;
  /** Route destination, "Veldhoven, Nederland"; undefined for country-wide sellers. */
  place?: string;
  /** Asking price in cents: a fixed price or "Bieden vanaf". */
  priceCents?: number;
  priceType?: string;
  reserved: boolean;
  isAdmarkt: boolean;
  hasWebsite: boolean;
  biddingEnabled: boolean;
  /** Highest first. */
  bids: Bid[];
  /** The lowest bid the site accepts, in cents. */
  minimumBid?: number;
  views?: number;
  favorites?: number;
  since?: string;
  /** "Ophalen", "Verzenden" or "Ophalen of Verzenden". */
  delivery?: string;
  /** e.g. { label: 'Afhaalpunt via DHL vanaf', price: '€ 3,29' }. */
  shipping: { label: string; price: string }[];
  /** Photo addresses with "#" where the size goes: "…?rule=ecg_mp_eps$_#.jpg". */
  images: string[];
}

const obj = (v: unknown) => (v && typeof v === 'object' ? (v as Record<string, unknown>) : {});
const num = (v: unknown) => (typeof v === 'number' && Number.isFinite(v) ? v : undefined);
const str = (v: unknown) => (typeof v === 'string' && v ? v : undefined);

/** Reads window.__CONFIG__.listing of a listing page; null when it is not one. */
export function readItemPage(listing: Record<string, unknown>): ItemPage | null {
  const itemId = str(listing.itemId);
  if (!itemId) return null;
  const seller = obj(listing.seller);
  const location = obj(seller.location);
  const price = obj(listing.priceInfo);
  const bidsInfo = obj(listing.bidsInfo);
  const stats = obj(listing.stats);
  const shipping = obj(listing.shippingInformation);
  const gallery = obj(listing.gallery);

  const city = str(location.cityName);
  const country = str(location.countryName);
  const priceType = str(price.priceType);
  const priceCents = num(price.priceCents);
  const bids = (Array.isArray(bidsInfo.bids) ? bidsInfo.bids : [])
    .flatMap((b): Bid[] => {
      const value = num(obj(b).value);
      return value === undefined ? [] : [{ value, date: str(obj(b).date) }];
    })
    .sort((a, b) => b.value - a.value);
  const labels = (Array.isArray(shipping.augmentedLabels) ? shipping.augmentedLabels : []).flatMap((group) =>
    Array.isArray(obj(group).labels) ? (obj(group).labels as unknown[]) : [],
  );

  return {
    itemId,
    title: str(listing.title) ?? '',
    sellerId: num(seller.id),
    sellerName: str(seller.name) ?? '',
    activeFor: str(seller.activeSinceDiff),
    place: city && location.isOnCountryLevel !== true ? (country ? `${city}, ${country}` : city) : undefined,
    priceCents: (priceType === 'FIXED' || priceType === 'MIN_BID') && priceCents ? priceCents : undefined,
    priceType,
    reserved: listing.isReserved === true,
    isAdmarkt: itemId.startsWith('a') || obj(listing.flags).isAdmarkt === true,
    hasWebsite: typeof seller.websiteUrl === 'string' || seller.showWebsiteUrl === true,
    biddingEnabled: bidsInfo.isBiddingEnabled === true,
    bids,
    minimumBid: num(bidsInfo.currentMinimumBid) || undefined,
    views: num(stats.viewCount),
    favorites: num(stats.favoritedCount),
    since: str(stats.since),
    delivery: str(obj(shipping.deliveryType).attributeValueKey),
    shipping: labels
      .map((l) => ({ label: str(obj(l).label) ?? '', price: str(obj(l).price) ?? '' }))
      .filter((l) => l.label && l.price),
    images: (Array.isArray(gallery.imageUrls) ? gallery.imageUrls : []).filter((u): u is string => typeof u === 'string'),
  };
}

/** The page as a search result, for the filter rules in hideReason(). */
export function asListing(page: ItemPage, description: string): Listing {
  return {
    itemId: page.itemId,
    title: page.title,
    description,
    sellerId: page.sellerId,
    sellerName: page.sellerName,
    priority: '',
    isAdmarkt: page.isAdmarkt,
    hasWebsite: page.hasWebsite,
    priceKind: page.reserved ? 'RESERVED' : page.priceType,
    place: page.place,
    priceCents: page.priceCents,
  };
}

// --- The lines of the panel ---

const MINUTE = 60 * 1000;
const DAY = 24 * 60 * MINUTE;
const startOfDay = (ms: number) => new Date(ms).setHours(0, 0, 0, 0);
const shortDate = (ms: number) => new Date(ms).toLocaleDateString('nl-NL', { day: 'numeric', month: 'short' }).replace('.', '');

/** "zojuist", "12 min geleden", "3 uur geleden", "gisteren", "4 dagen geleden", "op 2 dec". */
export function ago(iso: string, now: number): string {
  const ms = Date.parse(iso);
  if (Number.isNaN(ms)) return '';
  const minutes = Math.max(0, Math.floor((now - ms) / MINUTE));
  if (minutes < 1) return 'zojuist';
  if (minutes < 60) return `${minutes} min geleden`;
  if (minutes < 24 * 60) return `${Math.floor(minutes / 60)} uur geleden`;
  const days = Math.floor(minutes / (24 * 60));
  if (days === 1) return 'gisteren';
  if (days < 7) return `${days} dagen geleden`;
  return `op ${shortDate(ms)}`;
}

/** "Hoogste € 100, 11% boven de vraagprijs". */
export function highestBidText(page: ItemPage): string | undefined {
  const top = page.bids[0]?.value;
  if (top === undefined) return undefined;
  const asking = page.priceCents;
  if (!asking) return `Hoogste ${euro(top)}`;
  const pct = Math.round(((top - asking) / asking) * 100);
  const relation = pct === 0 ? 'gelijk aan de vraagprijs' : `${Math.abs(pct)}% ${pct > 0 ? 'boven' : 'onder'} de vraagprijs`;
  return `Hoogste ${euro(top)}, ${relation}`;
}

/** "5 biedingen, laatste 2 uur geleden". */
export function bidCountText(page: ItemPage, now: number): string {
  const n = page.bids.length;
  const latest = page.bids.map((b) => b.date ?? '').sort().pop();
  const count = n === 1 ? '1 bod' : `${n} biedingen`;
  return latest ? `${count}, laatste ${ago(latest, now)}` : count;
}

/** "63× bekeken · 11× bewaard · 1 dag online". */
export function popularityText(page: ItemPage, now: number): string | undefined {
  const parts: string[] = [];
  if (page.views !== undefined) parts.push(`${page.views}× bekeken`);
  if (page.favorites) parts.push(`${page.favorites}× bewaard`);
  const since = page.since ? Date.parse(page.since) : NaN;
  if (!Number.isNaN(since)) {
    // Calendar days: posted yesterday evening is "gisteren", even 10 hours later.
    const days = Math.round((startOfDay(now) - startOfDay(since)) / DAY);
    parts.push(days < 1 ? 'vandaag geplaatst' : days === 1 ? 'sinds gisteren online' : `${days} dagen online`);
  }
  return parts.length ? parts.join(' · ') : undefined;
}

/**
 * Shipping costs. A pickup-only listing still carries the site's generic shipping
 * prices (even a car does), so those are left out.
 */
export function shippingText(page: ItemPage): string | undefined {
  if (page.delivery === 'Ophalen') return 'Alleen ophalen';
  const parts = page.shipping.map((s) => `${s.label} ${s.price}`.replace(/\s+/g, ' '));
  if (!parts.length) return page.delivery;
  if (page.delivery?.includes('Ophalen')) parts.push('ophalen kan ook');
  return parts.join(' · ');
}

/** "sinds 3 dec, toen € 120": what our history knew before this visit. */
export function earlierText(entry: SeenEntry | undefined, visitStart: number, price: number | undefined): string | undefined {
  if (!entry) return undefined;
  const seenBefore = entry.first === 0 || entry.first < visitStart;
  const drop = entry.was !== undefined && price !== undefined && entry.was > price ? `, toen ${euro(entry.was)}` : '';
  if (!seenBefore) return drop ? `vandaag${drop}` : undefined;
  return entry.first === 0 ? `al eerder${drop}` : `sinds ${shortDate(entry.first)}${drop}`;
}

// --- The panel ---

export interface PanelState {
  page: ItemPage;
  now: number;
  /** Why the listing would be hidden in search results, or null. */
  hiddenReason: string | null;
  /** True when that is the user's own ✕ or blocked seller, which can be undone here. */
  undoable: boolean;
  /** Trust warnings about the seller, e.g. "account van 3 maanden". */
  warnings: string[];
  earlier?: string;
}

export interface PanelActions {
  blockSeller(): void;
  hideListing(): void;
  undo(): void;
}

/** Below the title and price, in the column on the right. */
const ANCHOR = 'header[class*="ListingHeader-module-header"], [class*="ListingHeader-module-header"]';

function row(doc: Document, label: string, value: Node | string, className = '') {
  const dt = Object.assign(doc.createElement('dt'), { textContent: label });
  const dd = doc.createElement('dd');
  dd.append(value);
  if (className) dd.className = className;
  return [dt, dd];
}

/** Draws or updates the panel; removes it when state is null. */
export function renderItemPanel(doc: Document, state: PanelState | null, actions: PanelActions) {
  let panel = doc.querySelector<HTMLElement>('.mpf-item-panel');
  if (!state) {
    panel?.remove();
    return;
  }
  const anchor = doc.querySelector(ANCHOR);
  if (!anchor) return;
  if (!panel) {
    panel = Object.assign(doc.createElement('div'), { className: 'mpf-item-panel' });
  }
  if (anchor.nextElementSibling !== panel) anchor.after(panel);

  const { page, now } = state;
  const bidsText = page.bids.length ? bidCountText(page, now) : undefined;
  const lines = {
    highest: highestBidText(page),
    bids: bidsText,
    list: page.bids.map((b) => [euro(b.value), b.date ? ago(b.date, now) : '']),
    minimum: page.biddingEnabled && page.minimumBid ? euro(page.minimumBid) : undefined,
    shipping: shippingText(page),
    popularity: popularityText(page, now),
    earlier: state.earlier,
    warnings: state.warnings,
    hidden: state.hiddenReason,
    undoable: state.undoable,
  };
  const key = JSON.stringify(lines);
  if (panel.dataset.key === key) return;
  panel.dataset.key = key;

  const facts = doc.createElement('dl');
  if (lines.highest || lines.bids) {
    const bids = doc.createElement('div');
    if (lines.highest) bids.append(Object.assign(doc.createElement('div'), { className: 'mpf-item-strong', textContent: lines.highest }));
    if (lines.bids) {
      // Keep the list open across redraws.
      const wasOpen = panel.querySelector('details')?.open ?? false;
      const details = Object.assign(doc.createElement('details'), { open: wasOpen });
      details.append(Object.assign(doc.createElement('summary'), { textContent: lines.bids }));
      const list = doc.createElement('ol');
      for (const [value, when] of lines.list) {
        const item = doc.createElement('li');
        item.append(Object.assign(doc.createElement('span'), { textContent: value }), Object.assign(doc.createElement('span'), { className: 'mpf-item-muted', textContent: when }));
        list.append(item);
      }
      details.append(list);
      bids.append(details);
    }
    facts.append(...row(doc, 'Biedingen', bids));
  } else if (page.biddingEnabled) {
    facts.append(...row(doc, 'Biedingen', 'Nog geen biedingen'));
  }
  if (lines.minimum) facts.append(...row(doc, 'Bieden vanaf', lines.minimum));
  if (lines.shipping) facts.append(...row(doc, 'Levering', lines.shipping));
  if (lines.popularity) facts.append(...row(doc, 'Interesse', lines.popularity));
  if (lines.earlier) facts.append(...row(doc, 'Eerder gezien', lines.earlier));
  if (lines.warnings.length) facts.append(...row(doc, 'Let op', `⚠ ${lines.warnings.join(', ')}`, 'mpf-item-warn'));

  const footer = Object.assign(doc.createElement('div'), { className: 'mpf-item-actions' });
  const button = (text: string, title: string, onClick: () => void) => {
    const b = Object.assign(doc.createElement('button'), { type: 'button', textContent: text, title });
    b.addEventListener('click', onClick);
    return b;
  };
  if (lines.hidden) {
    footer.append(Object.assign(doc.createElement('span'), { className: 'mpf-item-hidden', textContent: `Verborgen in je zoekresultaten: ${lines.hidden}` }));
    if (lines.undoable) footer.append(button('Ongedaan maken', 'Deze advertentie weer tonen in zoekresultaten', actions.undo));
  } else {
    footer.append(
      button('✕ Niet meer tonen', 'Deze advertentie verbergen in je zoekresultaten', actions.hideListing),
      button('🚫 Verkoper blokkeren', 'Alle advertenties van deze verkoper verbergen', actions.blockSeller),
    );
  }

  panel.replaceChildren(facts, footer);
}

/** Makes the town under "Locatie" open a route; see routeUrl(). */
export function markItemCity(doc: Document, place: string | undefined, onClick: (place: string) => boolean) {
  if (!place) return;
  for (const label of doc.querySelectorAll<HTMLElement>('[class*="SellerLocationSection-module-locationName"]')) {
    if (label.dataset.mpfPlace === place) continue;
    label.classList.add('mpf-city');
    label.dataset.mpfPlace = place;
    label.title = `Route naar ${place} in Google Maps`;
    label.addEventListener('click', (event) => {
      if (onClick(place)) event.preventDefault();
    });
  }
}

// --- Layout: title and Bewaar/Delen on top, the photos at full width ---

const GALLERY = '#listing-root';
const SIDEBAR = '#seller-sidebar-root';
const SITE_ACTIONS = '[class*="ListingHeader-module-actions"] button';

/**
 * Puts the photos above both columns, under a title bar of our own. The photos are a
 * separate React root (#listing-root), so moving its container is safe; the title and
 * buttons belong to the sidebar's root, so the bar holds copies that press the originals.
 */
export function applyGalleryLayout(doc: Document, on: boolean) {
  const content = doc.querySelector('.hz-Page-content');
  const main = content?.querySelector(':scope > .hz-Page-element--main');
  const gallery = doc.querySelector(GALLERY);
  const sidebar = doc.querySelector(SIDEBAR);
  let top = doc.querySelector<HTMLElement>('.mpf-vip-top');
  let home = doc.querySelector('.mpf-gallery-home');

  if (!on || !content || !main || !gallery || !sidebar) {
    // Put the photos back where the site had them.
    if (gallery && home) home.replaceWith(gallery);
    else home?.remove();
    top?.remove();
    return;
  }

  if (!home) {
    home = Object.assign(doc.createElement('span'), { className: 'mpf-gallery-home', hidden: true });
    gallery.before(home);
  }
  if (!top) top = Object.assign(doc.createElement('div'), { className: 'mpf-vip-top' });
  if (main.previousElementSibling !== gallery || gallery.previousElementSibling !== top) main.before(top, gallery);

  // Copies of the site's title and buttons, redrawn when the originals change
  // (Bewaar turns into Bewaard).
  const title = sidebar.querySelector('h1');
  const buttons = [...sidebar.querySelectorAll<HTMLElement>(SITE_ACTIONS)];
  const key = [title?.outerHTML, ...buttons.map((b) => b.outerHTML)].join('');
  if (top.dataset.key === key) return;
  top.dataset.key = key;
  const parts: Node[] = [];
  if (title) parts.push(title.cloneNode(true));
  const actions = Object.assign(doc.createElement('div'), { className: 'mpf-vip-actions' });
  buttons.forEach((button, i) => {
    const copy = button.cloneNode(true) as HTMLElement;
    copy.removeAttribute('id');
    // Look the original up on click: React may have replaced it since.
    copy.addEventListener('click', () => doc.querySelectorAll<HTMLElement>(`${SIDEBAR} ${SITE_ACTIONS}`)[i]?.click());
    actions.append(copy);
  });
  parts.push(actions);
  top.replaceChildren(...parts);
}

/** The site's thumbnail size: "…?rule=ecg_mp_eps$_82". */
export const thumbnailUrl = (image: string) => image.replace(/\$_#(\.jpg)?$/, '$$_82');

/**
 * The site gives only the first five thumbnails a photo and fills the others as you click
 * through. The wide gallery shows more at once, so fill the ones in view, and more as
 * the row scrolls.
 */
export function fillThumbnails(doc: Document, images: string[]) {
  const row = doc.querySelector<HTMLElement>(`${GALLERY} [class*="Thumbnails-module-scroll"]`);
  if (!row || !images.length) return;
  const fill = () => {
    const view = row.getBoundingClientRect();
    row.querySelectorAll<HTMLElement>('[class*="Thumbnails-module-item"]').forEach((button, i) => {
      if (button.style.backgroundImage || !images[i]) return;
      const box = button.getBoundingClientRect();
      // Not laid out (a test page): fill all. Otherwise only what is in view, plus one.
      const inView = view.width === 0 || box.left < view.right + box.width;
      if (inView) button.style.backgroundImage = `url("${thumbnailUrl(images[i])}")`;
    });
  };
  fill();
  if (!row.dataset.mpfFill) {
    row.dataset.mpfFill = '1';
    row.addEventListener('scroll', fill, { passive: true });
  }
}

/** The seller's own page; the site redirects any name part to the right one. */
export const sellerPageUrl = (sellerId: number, name: string) =>
  `/u/${name.toLocaleLowerCase('nl').replace(/[^a-z0-9]+/g, '-').replace(/^-|-$/g, '') || 'verkoper'}/${sellerId}/`;

/**
 * The seller's name on the right jumps to the big seller block (#verkoper). With that
 * block hidden, send it to the seller's page instead.
 */
export function linkSellerName(doc: Document, page: Pick<ItemPage, 'sellerId' | 'sellerName'>, on: boolean) {
  for (const link of doc.querySelectorAll<HTMLAnchorElement>(`${SIDEBAR} a[href="#verkoper"], ${SIDEBAR} a[data-mpf-href]`)) {
    if (on && page.sellerId !== undefined) {
      link.dataset.mpfHref = '#verkoper';
      link.setAttribute('href', sellerPageUrl(page.sellerId, page.sellerName));
    } else if (link.dataset.mpfHref) {
      link.setAttribute('href', link.dataset.mpfHref);
      delete link.dataset.mpfHref;
    }
  }
}

/**
 * "Plaats: town" above the map, styled like the site's "Beschrijving" heading. Stands in
 * for the site's own town line, which sits beside the map and squeezes it.
 */
export function renderPlaceTitle(doc: Document, place: string | undefined, on: boolean, onClick: (place: string) => boolean) {
  const map = doc.querySelector('[class*="SellerLocationSection-module-locationMap"]');
  let title = doc.querySelector<HTMLElement>('.mpf-place-title');
  if (!on || !place || !map) {
    title?.remove();
    return;
  }
  if (title?.dataset.mpfPlace === place && title.nextElementSibling === map) return;
  title?.remove();
  title = Object.assign(doc.createElement('h2'), { className: 'Description-module-title mpf-place-title' });
  title.dataset.mpfPlace = place;
  const town = Object.assign(doc.createElement('span'), {
    className: 'mpf-city mpf-place-town hz-Text hz-Text--bodyBase',
    textContent: place,
    title: `Route naar ${place} in Google Maps`,
  });
  town.addEventListener('click', () => onClick(place));
  title.append('Plaats: ', town);
  map.before(title);
}
