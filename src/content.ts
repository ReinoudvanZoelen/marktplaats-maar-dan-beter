import { checkForEmptyPage, showNotice } from './auto-skip';
import { type CategoryEntry, loadCategoryIndex } from './category-index';
import { isSearchInput, renderCategorySuggestions } from './category-suggestions';
import { categoryCss, labelCategoryMenus } from './categories';
import { removeExpand, renderExpand } from './details-panel';
import { HiddenListings } from './hidden-listings';
import { ListingHistory, type Sighting } from './history';
import { ListingDetailsStore } from './listing-details';
import {
  extractListingData,
  hideReason,
  LISTING_SELECTOR,
  listingFromJson,
  LOCATION,
  readListing,
  type Listing,
  type ListingData,
} from './listings';
import { LISTINGS_MESSAGE, type Stats, type StatsRequest } from './messages';
import { routeUrl } from './route';
import { formatSellerInfo, type SellerInfo, SellerInfoStore } from './seller-info';
import { trustWarnings } from './seller-trust';
import { groupBySeller, type SellerGroups } from './seller-groups';
import { renderSummary } from './summary';
import { addBlockedSeller, DEFAULT_SETTINGS, normalizeName, loadSettings, onSettingsChanged, saveSettings, type Settings } from './settings';

const listingData = new Map<string, ListingData>();
/** Item ids the user chose to show anyway; kept by id because React may re-create the <li>. */
const revealed = new Set<string>();
let settings: Settings = DEFAULT_SETTINGS;
let stats: Stats = { total: 0, hidden: 0, reasons: {} };
const sellerInfo = new SellerInfoStore(() => scheduleProcess());
const listingDetails = new ListingDetailsStore(() => scheduleProcess());
/** Listing urls the user expanded with "Meer". */
const expanded = new Set<string>();
/** The summary's "show hidden listings" button. */
let showingAll = false;
/** Listings seen before and their prices, for "Nieuw" and price drops. */
const history = new ListingHistory();
/** Listings hidden one by one with the ✕ button. */
const hiddenListings = new HiddenListings();
/** Sellers whose folded ads the user opened with "+N meer van deze verkoper". */
const openSellers = new Set<string>();
/** All categories, loaded the first time the search box gets focus. */
let categoryIndex: CategoryEntry[] | undefined;
/** The site's last search API request, reused by auto-skip to look ahead. */
let lastSearchUrl: string | undefined;

// --- Page-wide switches, applied as classes on <html> (see content.css) ---

function applyRootClasses() {
  const root = document.documentElement.classList;
  const on = settings.enabled;
  root.toggle('mpf-enabled', on);
  root.toggle('mpf-hide-banners', on && settings.hideBanners);
  root.toggle('mpf-hide-other-sellers', on && settings.hideOtherSellerBlocks);
  root.toggle('mpf-hide-header-links', on && settings.hideHeaderLinks);
  root.toggle('mpf-hide-footer', on && settings.hideFooter);
  root.toggle('mpf-city-routes', on && settings.cityRoutes);
  root.toggle('mpf-dim-seen', on && settings.dimSeenListings);
  root.toggle('mpf-group-categories', on && settings.groupCategories);
  root.toggle('mpf-compact', on && settings.compactLayout);
  root.toggle('mpf-style-collapse', settings.hiddenStyle === 'collapse');
}

// --- Per listing ---

function process() {
  if (settings.enabled && settings.groupCategories) labelCategoryMenus(document);
  renderCategorySuggestions(categoryIndex, settings.enabled && settings.categorySuggestions);
  const next: Stats = { total: 0, hidden: 0, reasons: {}, newCount: 0, priceDrops: 0 };
  const itemIds: string[] = [];
  let shown = 0;
  const rows = [...document.querySelectorAll<HTMLElement>(LISTING_SELECTOR)].map((li) => {
    const listing = readListing(li, listingData);
    let reason = reasonToHide(listing);
    const info = reason === null ? sellerInfoFor(listing) : undefined;
    const warnings = info && settings.enabled && settings.sellerTrust !== 'off' ? trustWarnings(info, trustOptions()) : [];
    if (warnings.length && settings.sellerTrust === 'hide') reason = `Weinig bekende verkoper: ${warnings.join(', ')}`;
    return { li, listing, reason, info, warnings };
  });
  const groups: SellerGroups =
    settings.enabled && settings.collapseSellerListings
      ? groupBySeller(rows.map((row) => (row.reason === null ? sellerKey(row.listing) : undefined)))
      : { folded: new Map(), extra: new Map() };

  rows.forEach(({ li, listing, reason: ownReason, info, warnings }, index) => {
    const leader = groups.folded.get(index);
    const groupOpen = showingAll || (leader !== undefined && openSellers.has(sellerKey(rows[leader].listing)!));
    const folded = leader !== undefined && !groupOpen;
    // Folded ads count as hidden, but disappear entirely instead of leaving a collapsed row.
    const reason = ownReason ?? (folded ? `Meer van dezelfde verkoper: ${listing.sellerName}` : null);
    const isRevealed = showingAll || (listing.itemId !== undefined && revealed.has(listing.itemId));

    next.total++;
    if (reason) {
      next.hidden++;
      const key = reason.split(':')[0];
      next.reasons[key] = (next.reasons[key] ?? 0) + 1;
    }

    li.classList.toggle('mpf-folded', folded);
    li.classList.toggle('mpf-group-member', leader !== undefined && !folded);
    li.classList.toggle('mpf-hidden', ownReason !== null && !isRevealed);
    li.classList.toggle('mpf-revealed', reason !== null && isRevealed);
    if (reason) li.dataset.mpfReason = reason;
    else delete li.dataset.mpfReason;

    const sighting = settings.enabled && history.ready && listing.itemId ? history.see(listing.itemId, listing.priceCents) : undefined;
    const shownNow = reason === null || isRevealed;
    if (shownNow && sighting?.isNew && settings.markNewListings) next.newCount!++;
    if (shownNow && sighting?.was !== undefined && settings.showPriceDrops) next.priceDrops!++;

    if (settings.enabled) decorate(li, listing, reason !== null && !isRevealed, info, warnings);
    markHistory(li, settings.enabled ? sighting : undefined, listing.priceCents);
    renderGroupToggle(li, sellerKey(listing), groups.extra.get(index), showingAll || openSellers.has(sellerKey(listing) ?? ''));
    if (listing.itemId) itemIds.push(listing.itemId);
    if (reason === null || isRevealed) shown++;
  });
  stats = next;
  renderSummary({ stats, settings, showingAll });
  checkForEmptyPage(next.total, shown, itemIds.join(','), {
    enabled: settings.enabled && settings.skipEmptyPages,
    searchUrl: lastSearchUrl,
    isVisible: (json) => reasonToHide(listingFromJson(json)) === null,
  });
}

/** Seller info when it is wanted: shown next to the name, or needed for the trust check. */
function sellerInfoFor(listing: Listing): SellerInfo | undefined {
  const wanted = settings.enabled && (settings.showSellerInfo || settings.sellerTrust !== 'off');
  if (!wanted || listing.sellerId === undefined) return undefined;
  return sellerInfo.get(listing.sellerId) ?? undefined;
}

const trustOptions = () => ({ noReviews: settings.trustNoReviews, minAccountMonths: settings.trustMinAccountMonths });

function reasonToHide(listing: Listing): string | null {
  if (settings.enabled && hiddenListings.has(listing.itemId)) return 'Door jou verborgen';
  return hideReason(listing, settings);
}

const sellerKey = (listing: Listing) =>
  listing.sellerId !== undefined ? `id:${listing.sellerId}` : listing.sellerName ? `name:${normalizeName(listing.sellerName)}` : undefined;

/** "+3 meer van deze verkoper" under the seller line of a group's first listing. */
function renderGroupToggle(li: HTMLElement, seller: string | undefined, extra: number | undefined, open: boolean) {
  const key = extra ? `${extra}:${open}` : '';
  for (const line of li.querySelectorAll('.mpf-seller')) {
    let toggle = line.nextElementSibling as HTMLElement | null;
    if (!toggle?.classList.contains('mpf-group')) {
      if (!extra) continue;
      toggle = Object.assign(document.createElement('div'), { className: 'mpf-group' });
      line.after(toggle);
    }
    if (!extra) {
      toggle.remove();
      continue;
    }
    if (toggle.dataset.key === key) continue;
    toggle.dataset.key = key;
    const button = Object.assign(document.createElement('button'), {
      type: 'button',
      className: 'mpf-group-btn',
      textContent: open ? `▴ ${extra} meer van deze verkoper inklappen` : `▾ ${extra} meer van deze verkoper`,
      title: open ? 'De andere advertenties van deze verkoper weer wegvouwen' : 'De andere advertenties van deze verkoper op deze pagina tonen',
    });
    button.dataset.seller = seller;
    toggle.replaceChildren(button);
  }
}

/** Adds a seller line (info + block button) under the seller name, or to a photo-view card. */
function decorate(li: Element, listing: Listing, hidden: boolean, info: SellerInfo | undefined, warnings: string[]) {
  const warning = !hidden && warnings.length ? warnings : [];
  // The warning needs the seller info for context, even when the info is switched off.
  const infoText = info && !hidden && (settings.showSellerInfo || warning.length) ? formatSellerInfo(info) : '';

  // List view renders each listing three times (desktop, tablet, mobile); only one is visible.
  const nameContainers = li.querySelectorAll('[class*="hz-Listing-seller-name-container"]');
  for (const container of nameContainers) {
    let line = container.nextElementSibling;
    if (!line?.classList.contains('mpf-seller')) {
      line = createSellerLine(false);
      container.after(line);
    }
    fillSellerLine(line, listing.sellerName, infoText, warning);
  }

  // Photo view has no seller name at all, so the line includes it.
  const card = nameContainers.length ? null : li.querySelector('article');
  if (card) {
    let line = card.querySelector(':scope > .mpf-seller');
    if (!line) {
      line = createSellerLine(true);
      card.append(line);
    }
    fillSellerLine(line, listing.sellerName, infoText, warning);
  }

  if (listing.place) markCity(li, listing.place);

  if (settings.expandableListings && listing.url && !hidden) {
    const isExpanded = expanded.has(listing.url);
    renderExpand(li, isExpanded, isExpanded ? listingDetails.get(listing.url) : undefined);
  } else {
    removeExpand(li);
  }
}

const euro = (cents: number) =>
  new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);

const PRICE_ELEMENTS = 'h5[class*="hz-Listing-price"], article .hz-Title--title5';

/** "Nieuw" and "was € 450" next to the price; faded when seen on an earlier visit. */
function markHistory(li: HTMLElement, sighting: Sighting | undefined, price: number | undefined) {
  const isNew = !!sighting?.isNew && settings.markNewListings;
  const was = settings.showPriceDrops ? sighting?.was : undefined;
  // A price drop is worth a look, so it is not faded like other listings seen before.
  li.classList.toggle('mpf-seen', !!sighting && !sighting.isNew && was === undefined);

  const key = `${isNew}:${was ?? ''}`;
  for (const priceEl of li.querySelectorAll(PRICE_ELEMENTS)) {
    let badges = priceEl.nextElementSibling as HTMLElement | null;
    if (!badges?.classList.contains('mpf-badges')) {
      if (!isNew && was === undefined) continue;
      badges = Object.assign(document.createElement('span'), { className: 'mpf-badges' });
      priceEl.after(badges);
    }
    if (badges.dataset.key === key) continue;
    badges.dataset.key = key;
    const parts: HTMLElement[] = [];
    if (isNew) parts.push(Object.assign(document.createElement('span'), { className: 'mpf-badge mpf-badge-new', textContent: 'Nieuw' }));
    if (was !== undefined) {
      const drop = Object.assign(document.createElement('span'), { className: 'mpf-badge mpf-badge-drop', textContent: `↓ was ${euro(was)}` });
      if (price !== undefined) drop.title = `${euro(was - price)} goedkoper dan toen je deze advertentie eerder zag`;
      parts.push(drop);
    }
    badges.replaceChildren(...parts);
  }
}

/** Marks the city label(s) so a click opens a route (see the click handler). */
function markCity(li: Element, place: string) {
  let labels = [...li.querySelectorAll<HTMLElement>(LOCATION)];
  if (!labels.length) {
    // Photo view: an unmarked element holding just the city name.
    const city = place.split(',')[0].trim();
    labels = [...li.querySelectorAll<HTMLElement>('article span, article div')].filter(
      (el) => el.childElementCount === 0 && el.textContent?.trim() === city,
    );
  }
  for (const label of labels) {
    if (label.dataset.mpfPlace === place) continue;
    label.classList.add('mpf-city');
    label.dataset.mpfPlace = place;
    label.title = `Route naar ${place} in Google Maps`;
  }
}

function createSellerLine(withName: boolean): Element {
  const line = document.createElement('div');
  line.className = 'mpf-seller';
  if (withName) line.append(Object.assign(document.createElement('span'), { className: 'mpf-seller-name' }));
  line.append(Object.assign(document.createElement('span'), { className: 'mpf-seller-info' }));
  const button = document.createElement('button');
  button.type = 'button';
  button.className = 'mpf-block-btn';
  button.title = 'Verkoper blokkeren';
  button.textContent = '🚫';
  const hide = document.createElement('button');
  hide.type = 'button';
  hide.className = 'mpf-hide-btn';
  hide.title = 'Alleen deze advertentie verbergen';
  hide.textContent = '✕';
  line.append(button, hide);
  return line;
}

// Only touch the DOM when something changed: our MutationObserver sees every write.
function fillSellerLine(line: Element, name: string, infoText: string, warnings: string[]) {
  const setText = (el: Element | null, value: string) => {
    if (el && el.textContent !== value) el.textContent = value;
  };
  setText(line.querySelector('.mpf-seller-name'), name);
  const info = line.querySelector<HTMLElement>('.mpf-seller-info');
  setText(info, warnings.length ? `⚠ ${infoText}` : infoText);
  const title = warnings.length
    ? `Let op: ${warnings.join(' en ')}. Betaal niet vooruit en spreek liever af om te ruilen of op te halen.`
    : '';
  if (info && info.title !== title) info.title = title;
  if (line.classList.contains('mpf-seller-warn') !== warnings.length > 0) line.classList.toggle('mpf-seller-warn', warnings.length > 0);
}

async function hideListing(li: Element) {
  const { itemId, title } = readListing(li, listingData);
  if (!itemId) return;
  await hiddenListings.add(itemId, title);
  revealed.delete(itemId);
  showNotice('Advertentie verborgen.', { label: 'Ongedaan maken', onClick: () => void hiddenListings.remove(itemId) }, 10000);
}

async function blockSellerOf(li: Element) {
  const listing = readListing(li, listingData);
  if (!listing.sellerName) return;
  const blockedSellers = addBlockedSeller(settings.blockedSellers, {
    id: listing.sellerId,
    name: listing.sellerName,
  });
  await saveSettings({ blockedSellers }); // onSettingsChanged re-runs process()
}

// Capture phase: our elements sit inside the site's links, which must not navigate.
document.addEventListener(
  'click',
  (event) => {
    const target = event.target as Element | null;
    if (target?.closest('.mpf-summary-toggle')) {
      showingAll = !showingAll;
      process();
      return;
    }
    const li = target?.closest(LISTING_SELECTOR);
    if (!target || !li) return;

    if (target.closest('.mpf-more')) {
      event.preventDefault();
      event.stopPropagation();
      const { url } = readListing(li, listingData);
      if (!url) return;
      if (expanded.delete(url)) {
        process();
        return;
      }
      listingDetails.retryIfFailed(url);
      expanded.add(url);
      process();
      return;
    }
    // Reading or selecting the details must not open the listing.
    if (target.closest('.mpf-details')) {
      event.preventDefault();
      event.stopPropagation();
      return;
    }

    const city = target.closest<HTMLElement>('.mpf-city');
    if (city?.dataset.mpfPlace && settings.enabled && settings.cityRoutes) {
      event.preventDefault();
      event.stopPropagation();
      window.open(routeUrl(city.dataset.mpfPlace, settings.routeOrigin), '_blank', 'noopener');
      return;
    }

    const groupButton = target.closest<HTMLElement>('.mpf-group-btn');
    if (groupButton?.dataset.seller) {
      event.preventDefault();
      event.stopPropagation();
      const seller = groupButton.dataset.seller;
      if (!openSellers.delete(seller)) openSellers.add(seller);
      process();
      return;
    }

    if (target.closest('.mpf-hide-btn')) {
      event.preventDefault();
      event.stopPropagation();
      void hideListing(li);
      return;
    }

    if (target.closest('.mpf-block-btn')) {
      event.preventDefault();
      event.stopPropagation();
      void blockSellerOf(li);
      return;
    }
    // A collapsed listing has only its ::before label visible; clicking it shows the listing.
    if (li.classList.contains('mpf-hidden') && target === li) {
      const { itemId } = readListing(li, listingData);
      if (itemId) revealed.add(itemId);
      event.preventDefault();
      event.stopPropagation();
      process();
    }
  },
  true,
);

// --- Category suggestions in the search box ---

document.addEventListener('focusin', (event) => {
  if (categoryIndex || !settings.enabled || !settings.categorySuggestions || !isSearchInput(event.target)) return;
  void loadCategoryIndex().then((entries) => {
    categoryIndex = entries;
    scheduleProcess();
  });
});

document.addEventListener('input', (event) => {
  if (isSearchInput(event.target)) scheduleProcess();
});

// The suggestion list closes when the search box loses focus, which a mousedown on
// our link would cause before its click lands.
document.addEventListener(
  'mousedown',
  (event) => {
    if ((event.target as Element | null)?.closest?.('.mpf-cat-suggestion')) event.preventDefault();
  },
  true,
);

// --- Wiring ---

let scheduled = false;
function scheduleProcess() {
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    process();
  });
}

window.addEventListener('message', (event) => {
  if (event.source !== window || event.data?.type !== LISTINGS_MESSAGE) return;
  if (typeof event.data.url === 'string' && event.data.url.includes('/lrp/api/search?')) lastSearchUrl = event.data.url;
  extractListingData(event.data.json, listingData);
  scheduleProcess();
});

// Back/Forward may restore a page from the cache without any DOM change; re-check it.
window.addEventListener('pageshow', (event) => {
  if (event.persisted) scheduleProcess();
});

chrome.runtime.onMessage.addListener((message: StatsRequest, _sender, sendResponse) => {
  if (message.type === 'getStats') sendResponse(stats);
});

function readNextData() {
  const script = document.getElementById('__NEXT_DATA__');
  if (!script?.textContent) return;
  try {
    extractListingData(JSON.parse(script.textContent), listingData);
  } catch {
    // Not a page with listing data.
  }
}

// Generated from the category groups, so it can't live in content.css.
const categoryStyle = Object.assign(document.createElement('style'), { textContent: categoryCss() });
document.documentElement.append(categoryStyle);

function start() {
  readNextData();
  process();
  // Our own edits (classes, buttons) also trigger this; process() is idempotent and cheap.
  new MutationObserver(scheduleProcess).observe(document.body, { childList: true, subtree: true });
}

void history.load().then(scheduleProcess);
void hiddenListings.load(scheduleProcess);

void loadSettings().then((loaded) => {
  settings = loaded;
  applyRootClasses();
  if (document.readyState === 'loading') document.addEventListener('DOMContentLoaded', start, { once: true });
  else start();
});

onSettingsChanged((changed) => {
  settings = changed;
  applyRootClasses();
  process();
});
