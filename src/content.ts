import { checkForEmptyPage, showNotice } from './auto-skip';
import { type CategoryEntry, loadCategoryIndex } from './category-index';
import { isSearchInput, renderCategorySuggestions } from './category-suggestions';
import { categoryCss, labelCategoryMenus } from './categories';
import { handleClick } from './click-handler';
import { InfiniteScroll } from './infinite-scroll';
import { HiddenListings } from './hidden-listings';
import { ListingHistory, type SeenEntry } from './history';
import { applyGalleryLayout, asListing, earlierText, fillThumbnails, type ItemPage, linkSellerName, markItemCity, renderPlaceTitle, readItemPage as parseItemPage, renderItemPanel } from './item-page';
import { configListing, ListingDetailsStore } from './listing-details';
import { reasonToHide, runListingPass, type PassState } from './listing-pass';
import { extractListingData, listingFromJson, readListing, type ListingData } from './listings';
import { LISTINGS_MESSAGE, type Stats, type StatsRequest, type StatsUpdate } from './messages';
import { routeUrl } from './route';
import { SellerInfoStore } from './seller-info';
import { trustWarnings } from './seller-trust';
import { renderSummary } from './summary';
import { addBlockedSeller, DEFAULT_SETTINGS, loadSettings, onSettingsChanged, saveSettings, type Settings } from './settings';

// --- State of this tab ---

let settings: Settings = DEFAULT_SETTINGS;
let stats: Stats = { total: 0, hidden: 0, reasons: {} };
const listingData = new Map<string, ListingData>();
/** Item ids the user chose to show anyway; kept by id because React may re-create the <li>. */
const revealed = new Set<string>();
/** The summary's "show hidden listings" button. */
let showingAll = false;
/** Sellers whose folded ads the user opened with "▾ N meer van deze verkoper". */
const openSellers = new Set<string>();
/** Listing urls the user expanded with "Meer". */
const expanded = new Set<string>();
const sellerInfo = new SellerInfoStore(() => scheduleProcess());
const listingDetails = new ListingDetailsStore(() => scheduleProcess());
/** Listings seen before and their prices, for "Nieuw" and price drops. */
const history = new ListingHistory();
/** Listings hidden one by one with the ✕ button. */
const hiddenListings = new HiddenListings();
/** All categories, loaded the first time the search box gets focus. */
let categoryIndex: CategoryEntry[] | undefined;
/** The site's last search API request, reused by auto-skip to look ahead. */
let lastSearchUrl: string | undefined;
/** On a listing's own page: its data, and what our history knew before this page recorded it. */
let itemPage: ItemPage | null = null;
let itemEarlier: SeenEntry | undefined;
let itemRecorded = false;

const passState = (): PassState => ({
  settings,
  sellerPage: location.pathname.startsWith('/u/'),
  listingData,
  revealed,
  showingAll,
  openSellers,
  expanded,
  hiddenByUser: (itemId) => hiddenListings.has(itemId),
  sellerInfo: (sellerId) => sellerInfo.get(sellerId),
  sighting: (itemId, price) => (history.ready ? history.see(itemId, price) : undefined),
  details: (url) => listingDetails.get(url),
});

// --- Page-wide switches, applied as classes on <html> (see content.css) ---

function applyRootClasses() {
  const root = document.documentElement.classList;
  const on = settings.enabled;
  root.toggle('mpf-enabled', on);
  root.toggle('mpf-hide-banners', on && settings.hideBanners);
  root.toggle('mpf-hide-admarkt', on && settings.hideAdmarkt);
  root.toggle('mpf-full-description', on && settings.fullDescription);
  root.toggle('mpf-vip-layout', on && settings.largePhotos);
  root.toggle('mpf-tidy-seller', on && settings.tidySeller);
  root.toggle('mpf-hide-other-sellers', on && settings.hideOtherSellerBlocks);
  root.toggle('mpf-hide-header-links', on && settings.hideHeaderLinks);
  root.toggle('mpf-hide-footer', on && settings.hideFooter);
  root.toggle('mpf-city-routes', on && settings.cityRoutes);
  root.toggle('mpf-dim-seen', on && settings.dimSeenListings);
  root.toggle('mpf-group-categories', on && settings.groupCategories);
  root.toggle('mpf-compact', on && settings.compactLayout);
  root.toggle('mpf-style-collapse', settings.hiddenStyle === 'collapse');
}

// --- One pass over the page ---

// Created on first use: it needs the stores above.
let infinite: InfiniteScroll | undefined;

function process() {
  if (settings.enabled && settings.groupCategories) labelCategoryMenus(document);
  renderCategorySuggestions(categoryIndex, settings.enabled && settings.categorySuggestions);

  const state = passState();
  const result = runListingPass(document, state);
  stats = result.stats;
  announceStats();
  renderSummary({ stats, settings, showingAll });
  infinite ??= new InfiniteScroll(document, {
    isVisible: (li) => reasonToHide(readListing(li, listingData), passState()) === null,
    onData: (data) => extractListingData(data, listingData),
    describe: (li) => {
      const { itemId, url } = readListing(li, listingData);
      return { key: itemId, url };
    },
  });
  infinite.update(settings.enabled && settings.infiniteScroll);
  // With the endless list, a page of hidden results just loads the next one.
  checkForEmptyPage(stats.total, result.shown, result.itemIds.join(','), {
    enabled: settings.enabled && settings.skipEmptyPages && !infinite.active,
    searchUrl: lastSearchUrl,
    isVisible: (json) => reasonToHide(listingFromJson(json), state) === null,
  });
  if (itemPage) processItemPage(itemPage);
}

let announced = '';
/** Tells an open sidebar about new statistics; nobody listening is fine. */
function announceStats() {
  const key = JSON.stringify(stats);
  if (key === announced) return;
  announced = key;
  try {
    chrome.runtime.sendMessage({ type: 'stats', stats } satisfies StatsUpdate).catch(() => {});
  } catch {
    // The extension was reloaded; see extensionAlive().
  }
}

function processItemPage(page: ItemPage) {
  markItemCity(document, page.place, openRoute);
  applyGalleryLayout(document, settings.enabled && settings.largePhotos);
  if (settings.enabled && settings.largePhotos) fillThumbnails(document, page.images);
  linkSellerName(document, page, settings.enabled && settings.tidySeller);
  renderPlaceTitle(document, page.place, settings.enabled && settings.tidySeller, openRoute);
  if (history.ready && !itemRecorded) {
    itemEarlier = history.peek(page.itemId);
    history.see(page.itemId, page.priceCents);
    itemRecorded = true;
  }
  if (!settings.enabled || !settings.itemPagePanel) {
    renderItemPanel(document, null, itemActions(page));
    return;
  }

  const description = document.querySelector('[data-collapsable="description"]')?.textContent ?? '';
  const hiddenReason = reasonToHide(asListing(page, description), passState());
  const undoable = hiddenListings.has(page.itemId) || isBlocked(page);

  let warnings: string[] = [];
  if (settings.sellerTrust !== 'off' && page.sellerId !== undefined) {
    // Until the seller page is loaded, judge the account age from this page only.
    const info = sellerInfo.get(page.sellerId) ?? { activeFor: page.activeFor, reviewCount: 1 };
    warnings = trustWarnings(info, { noReviews: settings.trustNoReviews, minAccountMonths: settings.trustMinAccountMonths });
  }
  const showHistory = settings.markNewListings || settings.showPriceDrops;

  renderItemPanel(
    document,
    {
      page,
      now: Date.now(),
      hiddenReason,
      undoable,
      warnings,
      earlier: showHistory && history.ready ? earlierText(itemEarlier, history.visit, page.priceCents) : undefined,
    },
    itemActions(page),
  );
}

const isBlocked = (page: ItemPage) => blockedIndex(page) >= 0;

function blockedIndex(page: ItemPage) {
  const name = page.sellerName.trim().toLocaleLowerCase('nl');
  return settings.blockedSellers.findIndex((s) =>
    s.id !== undefined && page.sellerId !== undefined ? s.id === page.sellerId : s.name.trim().toLocaleLowerCase('nl') === name,
  );
}

const itemActions = (page: ItemPage) => ({
  blockSeller: () => {
    const blockedSellers = addBlockedSeller(settings.blockedSellers, { id: page.sellerId, name: page.sellerName });
    void saveSettings({ blockedSellers });
  },
  hideListing: () => void hiddenListings.add(page.itemId, page.title),
  undo: () => {
    if (hiddenListings.has(page.itemId)) void hiddenListings.remove(page.itemId);
    const index = blockedIndex(page);
    if (index >= 0) void saveSettings({ blockedSellers: settings.blockedSellers.filter((_, i) => i !== index) });
  },
});

function openRoute(place: string): boolean {
  if (!settings.enabled || !settings.cityRoutes) return false;
  window.open(routeUrl(place, settings.routeOrigin), '_blank', 'noopener');
  return true;
}

/**
 * False once the extension was reloaded or updated while this tab stayed open: this copy
 * of the script has lost the extension, and every chrome.* call would throw.
 */
function extensionAlive(): boolean {
  try {
    return chrome.runtime?.id !== undefined;
  } catch {
    return false;
  }
}

const observer = new MutationObserver(() => scheduleProcess());

let scheduled = false;
function scheduleProcess() {
  if (!extensionAlive()) {
    observer.disconnect();
    return;
  }
  if (scheduled) return;
  scheduled = true;
  requestAnimationFrame(() => {
    scheduled = false;
    process();
  });
}

// --- Clicks on our own elements ---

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
  const blockedSellers = addBlockedSeller(settings.blockedSellers, { id: listing.sellerId, name: listing.sellerName });
  await saveSettings({ blockedSellers }); // onSettingsChanged re-runs process()
}

const toggle = <T>(set: Set<T>, value: T) => {
  if (!set.delete(value)) set.add(value);
};

document.addEventListener(
  'click',
  (event) =>
    handleClick(event, {
      toggleShowAll: () => {
        showingAll = !showingAll;
        process();
      },
      toggleDetails: (li) => {
        const { url } = readListing(li, listingData);
        if (!url) return;
        if (!expanded.has(url)) listingDetails.retryIfFailed(url);
        toggle(expanded, url);
        process();
      },
      toggleSeller: (key) => {
        toggle(openSellers, key);
        process();
      },
      openRoute,
      hideListing: (li) => void hideListing(li),
      blockSeller: (li) => void blockSellerOf(li),
      reveal: (li) => {
        const { itemId } = readListing(li, listingData);
        if (itemId) revealed.add(itemId);
        process();
      },
    }),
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

function readItemPage() {
  if (!location.pathname.startsWith('/v/')) return;
  const script = [...document.scripts].find((s) => s.textContent?.includes('window.__CONFIG__'));
  if (script?.textContent) itemPage = parseItemPage(configListing(script.textContent));
}

function start() {
  readNextData();
  readItemPage();
  process();
  // Our own edits (classes, buttons) also trigger this; process() is idempotent and cheap.
  observer.observe(document.body, { childList: true, subtree: true });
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
