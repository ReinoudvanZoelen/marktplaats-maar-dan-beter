import { decorate, markHistory, renderGroupToggle } from './decorations';
import type { Sighting } from './history';
import type { DetailsState } from './listing-details';
import { hideReason, LISTING_SELECTOR, readListing, type Listing, type ListingData } from './listings';
import type { Stats } from './messages';
import { groupBySeller, type SellerGroups } from './seller-groups';
import type { SellerInfo } from './seller-info';
import { trustWarnings } from './seller-trust';
import { normalizeName, type Settings } from './settings';

/** Everything one pass over the listings reads; the stores behind it live in content.ts. */
export interface PassState {
  settings: Settings;
  /** A seller's own page (/u/...): every ad is theirs, so the seller rules stay out. */
  sellerPage: boolean;
  listingData: Map<string, ListingData>;
  /** Item ids the user chose to show anyway. */
  revealed: ReadonlySet<string>;
  /** The summary's "show hidden listings" button. */
  showingAll: boolean;
  /** Sellers whose folded ads the user opened. */
  openSellers: ReadonlySet<string>;
  /** Listing urls opened with "Meer". */
  expanded: ReadonlySet<string>;
  /** Hidden one by one with the ✕ button. */
  hiddenByUser(itemId: string | undefined): boolean;
  /** Cached seller info; undefined while it loads. */
  sellerInfo(sellerId: number): SellerInfo | null | undefined;
  /** Records that the listing was seen; undefined while the history loads. */
  sighting(itemId: string, priceCents: number | undefined): Sighting | undefined;
  /** Loads the details behind "Meer". */
  details(url: string): DetailsState;
}

export interface PassResult {
  stats: Stats;
  /** Listings visible after the pass, for auto-skip. */
  shown: number;
  itemIds: string[];
}

/** Why a listing is hidden before seller info is known (blocked, keywords, ✕, ...). */
export function reasonToHide(listing: Listing, state: Pick<PassState, 'settings' | 'hiddenByUser'>): string | null {
  if (state.settings.enabled && state.hiddenByUser(listing.itemId)) return 'Door jou verborgen';
  return hideReason(listing, state.settings);
}

export const sellerKey = (listing: Listing) =>
  listing.sellerId !== undefined ? `id:${listing.sellerId}` : listing.sellerName ? `name:${normalizeName(listing.sellerName)}` : undefined;

/** Hides, folds, marks and decorates every listing under root. */
export function runListingPass(root: ParentNode, state: PassState): PassResult {
  const { settings } = state;
  const stats: Stats = { total: 0, hidden: 0, reasons: {}, newCount: 0, priceDrops: 0 };
  const itemIds: string[] = [];
  let shown = 0;

  // First decide each listing's own fate: the seller groups depend on which are visible.
  const rows = [...root.querySelectorAll<HTMLElement>(LISTING_SELECTOR)].map((li) => {
    const listing = readListing(li, state.listingData);
    let reason = reasonToHide(listing, state);
    const info = reason === null ? sellerInfoFor(listing, state) : undefined;
    const warnings = info && settings.enabled && settings.sellerTrust !== 'off' ? trustWarnings(info, trustOptions(settings)) : [];
    if (warnings.length && settings.sellerTrust === 'hide' && !state.sellerPage) reason = `Weinig bekende verkoper: ${warnings.join(', ')}`;
    return { li, listing, reason, info, warnings };
  });
  const groups: SellerGroups =
    settings.enabled && settings.collapseSellerListings && !state.sellerPage
      ? groupBySeller(rows.map((row) => (row.reason === null ? sellerKey(row.listing) : undefined)))
      : { folded: new Map(), extra: new Map() };

  rows.forEach(({ li, listing, reason: ownReason, info, warnings }, index) => {
    const leader = groups.folded.get(index);
    const groupOpen = state.showingAll || (leader !== undefined && state.openSellers.has(sellerKey(rows[leader].listing)!));
    const folded = leader !== undefined && !groupOpen;
    // Folded ads count as hidden, but disappear entirely instead of leaving a collapsed row.
    const reason = ownReason ?? (folded ? `Meer van dezelfde verkoper: ${listing.sellerName}` : null);
    const isRevealed = state.showingAll || (listing.itemId !== undefined && state.revealed.has(listing.itemId));
    const hiddenNow = reason !== null && !isRevealed;

    stats.total++;
    if (reason) {
      stats.hidden++;
      const key = reason.split(':')[0];
      stats.reasons[key] = (stats.reasons[key] ?? 0) + 1;
    }

    li.classList.toggle('mpf-folded', folded);
    li.classList.toggle('mpf-group-member', leader !== undefined && !folded);
    li.classList.toggle('mpf-hidden', ownReason !== null && !isRevealed);
    li.classList.toggle('mpf-revealed', reason !== null && isRevealed);
    if (reason) li.dataset.mpfReason = reason;
    else delete li.dataset.mpfReason;

    const sighting = settings.enabled && listing.itemId ? state.sighting(listing.itemId, listing.priceCents) : undefined;
    if (!hiddenNow && sighting?.isNew && settings.markNewListings) stats.newCount!++;
    if (!hiddenNow && sighting?.was !== undefined && settings.showPriceDrops) stats.priceDrops!++;

    if (settings.enabled) {
      const expanded = listing.url !== undefined && state.expanded.has(listing.url);
      const wantsDetails = expanded && settings.expandableListings && !hiddenNow;
      decorate(li, listing, {
        settings,
        hidden: hiddenNow,
        info,
        warnings,
        expanded,
        details: wantsDetails ? state.details(listing.url!) : undefined,
      });
    }
    markHistory(li, settings.enabled ? sighting : undefined, listing.priceCents, settings);
    const key = sellerKey(listing);
    renderGroupToggle(li, key, groups.extra.get(index), state.showingAll || state.openSellers.has(key ?? ''));
    if (listing.itemId) itemIds.push(listing.itemId);
    if (!hiddenNow) shown++;
  });
  return { stats, shown, itemIds };
}

/** Seller info when it is wanted: shown next to the name, or needed for the trust check. */
function sellerInfoFor(listing: Listing, state: PassState): SellerInfo | undefined {
  const { settings } = state;
  const wanted = settings.enabled && (settings.showSellerInfo || settings.sellerTrust !== 'off');
  if (!wanted || listing.sellerId === undefined) return undefined;
  return state.sellerInfo(listing.sellerId) ?? undefined;
}

const trustOptions = (settings: Settings) => ({
  noReviews: settings.trustNoReviews,
  minAccountMonths: settings.trustMinAccountMonths,
});
