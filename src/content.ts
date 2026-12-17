import { checkForEmptyPage, showNotice } from './auto-skip';
import { type CategoryEntry, loadCategoryIndex } from './category-index';
import { isSearchInput, renderCategorySuggestions } from './category-suggestions';
import { categoryCss, labelCategoryMenus } from './categories';
import { handleClick } from './click-handler';
import { HiddenListings } from './hidden-listings';
import { ListingHistory } from './history';
import { ListingDetailsStore } from './listing-details';
import { reasonToHide, runListingPass, type PassState } from './listing-pass';
import { extractListingData, listingFromJson, readListing, type ListingData } from './listings';
import { LISTINGS_MESSAGE, type Stats, type StatsRequest } from './messages';
import { routeUrl } from './route';
import { SellerInfoStore } from './seller-info';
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

const passState = (): PassState => ({
  settings,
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

function process() {
  if (settings.enabled && settings.groupCategories) labelCategoryMenus(document);
  renderCategorySuggestions(categoryIndex, settings.enabled && settings.categorySuggestions);

  const state = passState();
  const result = runListingPass(document, state);
  stats = result.stats;
  renderSummary({ stats, settings, showingAll });
  checkForEmptyPage(stats.total, result.shown, result.itemIds.join(','), {
    enabled: settings.enabled && settings.skipEmptyPages,
    searchUrl: lastSearchUrl,
    isVisible: (json) => reasonToHide(listingFromJson(json), state) === null,
  });
}

let scheduled = false;
function scheduleProcess() {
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
      openRoute: (place) => {
        if (!settings.enabled || !settings.cityRoutes) return false;
        window.open(routeUrl(place, settings.routeOrigin), '_blank', 'noopener');
        return true;
      },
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
