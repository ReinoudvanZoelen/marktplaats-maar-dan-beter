// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { beforeAll, beforeEach, describe, expect, it } from 'vitest';
import type { Sighting } from '../src/history';
import { runListingPass, type PassState } from '../src/listing-pass';
import { extractListingData, LISTING_SELECTOR, readListing, type ListingData } from '../src/listings';
import type { SellerInfo } from '../src/seller-info';
import { DEFAULT_SETTINGS, type Settings } from '../src/settings';

// A real search result page for "fiets", saved from marktplaats.nl.
let html: string;

beforeAll(() => {
  html = readFileSync('test/fixtures/search-fiets.html', 'utf8');
});

let listingData: Map<string, ListingData>;

beforeEach(() => {
  document.documentElement.innerHTML = html;
  listingData = extractListingData(JSON.parse(document.getElementById('__NEXT_DATA__')!.textContent!));
});

const state = (patch: Partial<Omit<PassState, 'settings'>> & { settings?: Partial<Settings> } = {}): PassState => ({
  sellerPage: false,
  listingData,
  revealed: new Set(),
  showingAll: false,
  openSellers: new Set(),
  expanded: new Set(),
  hiddenByUser: () => false,
  sellerInfo: () => undefined,
  sighting: () => undefined,
  details: () => ({ status: 'loading' }),
  ...patch,
  settings: { ...DEFAULT_SETTINGS, ...patch.settings },
});

const items = () => [...document.querySelectorAll<HTMLElement>(LISTING_SELECTOR)];
const idOf = (li: Element) => readListing(li, listingData).itemId!;
const visible = () => items().filter((li) => !li.classList.contains('mpf-hidden') && !li.classList.contains('mpf-folded'));

describe('the listing pass', () => {
  it('hides top ads and webshop ads and counts them', () => {
    const { stats, shown } = runListingPass(document, state());
    const hidden = items().filter((li) => li.classList.contains('mpf-hidden'));
    const folded = items().filter((li) => li.classList.contains('mpf-folded'));
    expect(stats.total).toBe(items().length);
    // Folded ads of sellers with many ads count as hidden too, but leave no collapsed row.
    expect(stats.hidden).toBe(hidden.length + folded.length);
    expect(shown).toBe(stats.total - stats.hidden);
    expect(Object.keys(stats.reasons)).toEqual(expect.arrayContaining(['Topadvertentie', 'Advertentie van webwinkel']));
    expect(hidden.every((li) => li.dataset.mpfReason)).toBe(true);
  });

  it('gives every visible listing one seller line with block and hide buttons', () => {
    runListingPass(document, state());
    for (const li of visible()) {
      const lines = li.querySelectorAll('.mpf-seller');
      expect(lines.length).toBeGreaterThan(0);
      for (const line of lines) {
        expect(line.querySelector('.mpf-block-btn')).not.toBeNull();
        expect(line.querySelector('.mpf-hide-btn')).not.toBeNull();
      }
    }
  });

  it('changes nothing when run again', () => {
    const first = runListingPass(document, state());
    const before = document.body.innerHTML;
    const second = runListingPass(document, state());
    expect(second.stats).toEqual(first.stats);
    expect(document.body.innerHTML).toBe(before);
  });

  it('leaves the page alone when the filter is off', () => {
    const { stats } = runListingPass(document, state({ settings: { enabled: false } }));
    expect(stats.hidden).toBe(0);
    expect(document.querySelector('.mpf-seller, .mpf-hidden, .mpf-badges')).toBeNull();
  });

  it('shows everything again with "Verborgen advertenties tonen"', () => {
    runListingPass(document, state({ showingAll: true }));
    expect(document.querySelector('li.mpf-hidden')).toBeNull();
    expect(document.querySelectorAll('li.mpf-revealed').length).toBeGreaterThan(0);
  });
});

describe('hiding single listings', () => {
  it('hides what the user hid with ✕, and shows it again when clicked', () => {
    runListingPass(document, state());
    const target = idOf(visible()[0]);
    runListingPass(document, state({ hiddenByUser: (id) => id === target }));
    const li = items().find((item) => idOf(item) === target)!;
    expect(li.classList.contains('mpf-hidden')).toBe(true);
    expect(li.dataset.mpfReason).toBe('Door jou verborgen');

    runListingPass(document, state({ hiddenByUser: (id) => id === target, revealed: new Set([target]) }));
    expect(li.classList.contains('mpf-hidden')).toBe(false);
    expect(li.classList.contains('mpf-revealed')).toBe(true);
  });
});

describe('folding a seller with many ads', () => {
  /** Makes the first three visible listings come from one seller. */
  const oneSeller = () => {
    runListingPass(document, state());
    const ids = visible().slice(0, 3).map(idOf);
    for (const id of ids) listingData.set(id, { ...listingData.get(id)!, sellerId: 1, sellerName: 'Veelverkoper' });
    return ids;
  };

  it('keeps the first ad and folds the rest under it', () => {
    const [first, ...rest] = oneSeller();
    runListingPass(document, state());
    const ours = (li: HTMLElement) => listingData.get(idOf(li))?.sellerId === 1;
    const folded = items().filter((li) => ours(li) && li.classList.contains('mpf-folded')).map(idOf);
    expect(folded).toEqual(rest);
    expect(items().find((li) => idOf(li) === rest[0])!.dataset.mpfReason).toBe('Meer van dezelfde verkoper: Veelverkoper');
    const leader = items().find((li) => idOf(li) === first)!;
    expect(leader.querySelector('.mpf-group-btn')?.textContent).toBe('▾ 2 meer van deze verkoper');
  });

  it('opens the group when the user asks for it', () => {
    const [first, ...rest] = oneSeller();
    runListingPass(document, state({ openSellers: new Set(['id:1']) }));
    const byId = (id: string) => items().find((li) => idOf(li) === id)!;
    for (const id of rest) {
      expect(byId(id).classList.contains('mpf-folded')).toBe(false);
      expect(byId(id).classList.contains('mpf-group-member')).toBe(true);
    }
    expect(byId(first).querySelector('.mpf-group-btn')?.textContent).toBe('▴ 2 meer van deze verkoper inklappen');
  });

  it('can be switched off', () => {
    oneSeller();
    runListingPass(document, state({ settings: { collapseSellerListings: false } }));
    expect(document.querySelector('li.mpf-folded, .mpf-group-btn')).toBeNull();
  });

  it('folds nothing on the seller\'s own page', () => {
    oneSeller();
    runListingPass(document, state({ sellerPage: true }));
    expect(document.querySelector('li.mpf-folded, .mpf-group-btn')).toBeNull();
  });
});

describe('sellers with a new account', () => {
  const newSeller: SellerInfo = { activeFor: '2 dagen', reviewCount: 0 };
  let suspect: ListingData;

  beforeEach(() => {
    runListingPass(document, state());
    suspect = listingData.get(idOf(visible()[0]))!;
  });
  const info = (sellerId: number): SellerInfo => (sellerId === suspect.sellerId ? newSeller : { activeFor: '9 jaar', reviewCount: 12, rating: 4.9 });

  it('warns about them next to the seller name', () => {
    runListingPass(document, state({ sellerInfo: info }));
    const warned = [...document.querySelectorAll('.mpf-seller-warn .mpf-seller-info')];
    expect(warned.length).toBeGreaterThan(0);
    expect(warned[0].textContent).toBe('⚠ 2 dagen actief · geen ervaringen');
    expect((warned[0] as HTMLElement).title).toContain('account van 2 dagen');
  });

  it('hides them when asked to', () => {
    const { stats } = runListingPass(document, state({ sellerInfo: info, settings: { sellerTrust: 'hide' } }));
    expect(stats.reasons['Weinig bekende verkoper']).toBeGreaterThan(0);
    const li = items().find((item) => idOf(item) === suspect.itemId)!;
    expect(li.dataset.mpfReason).toBe('Weinig bekende verkoper: account van 2 dagen');
  });

  it('only marks them on the seller\'s own page', () => {
    const { stats } = runListingPass(document, state({ sellerInfo: info, sellerPage: true, settings: { sellerTrust: 'hide' } }));
    expect(stats.reasons['Weinig bekende verkoper']).toBeUndefined();
    expect(items().find((item) => idOf(item) === suspect.itemId)!.classList.contains('mpf-hidden')).toBe(false);
  });
});

describe('listings seen before', () => {
  it('marks new listings and price drops, and fades the rest', () => {
    runListingPass(document, state());
    const [fresh, cheaper, old] = visible().map(idOf);
    const sightings: Record<string, Sighting> = {
      [fresh]: { isNew: true },
      [cheaper]: { isNew: false, was: 99900 },
      [old]: { isNew: false },
    };
    const { stats } = runListingPass(document, state({ sighting: (id) => sightings[id] }));
    const byId = (id: string) => items().find((li) => idOf(li) === id)!;

    expect(stats.newCount).toBe(1);
    expect(stats.priceDrops).toBe(1);
    expect(byId(fresh).querySelector('.mpf-badge-new')?.textContent).toBe('Nieuw');
    expect(byId(cheaper).querySelector('.mpf-badge-drop')?.textContent).toMatch(/^↓ was €\s999$/);
    expect(byId(cheaper).classList.contains('mpf-seen')).toBe(false);
    expect(byId(old).classList.contains('mpf-seen')).toBe(true);
  });
});
