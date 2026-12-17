import { readFileSync } from 'node:fs';
import { JSDOM } from 'jsdom';
import { beforeAll, describe, expect, it } from 'vitest';
import { extractListingData, hideReason, LISTING_SELECTOR, readListing, type ListingData } from '../src/listings';
import { DEFAULT_SETTINGS, type Settings } from '../src/settings';

// A real search result page for "fiets", saved from marktplaats.nl.
let doc: Document;
let data: Map<string, ListingData>;

beforeAll(() => {
  doc = new JSDOM(readFileSync('test/fixtures/search-fiets.html', 'utf8')).window.document;
  data = extractListingData(JSON.parse(doc.getElementById('__NEXT_DATA__')!.textContent!));
});

const listings = () => [...doc.querySelectorAll(LISTING_SELECTOR)].map((li) => readListing(li, data));
const settings = (patch: Partial<Settings> = {}): Settings => ({ ...DEFAULT_SETTINGS, ...patch });

describe('reading listings', () => {
  it('finds every result with its item id and seller', () => {
    const all = listings();
    expect(all.length).toBeGreaterThan(20);
    for (const listing of all) {
      expect(listing.itemId).toMatch(/^[am]\d+$/);
      expect(listing.title).not.toBe('');
      expect(listing.sellerName).not.toBe('');
      expect(listing.sellerId).toBeTypeOf('number');
    }
  });

  it('reads the priority badges', () => {
    const priorities = new Set(listings().map((l) => l.priority));
    expect(priorities).toContain('Topadvertentie');
    expect(priorities).toContain('Dagtopper');
  });
});

describe('hideReason', () => {
  it('keeps everything when the filter is off', () => {
    const off = settings({ enabled: false, blockedKeywords: ['fiets'] });
    expect(listings().every((l) => hideReason(l, off) === null)).toBe(true);
  });

  it('hides top ads and Admarkt ads by default, but keeps ordinary listings', () => {
    const reasons = listings().map((l) => hideReason(l, settings()));
    expect(reasons.some((r) => r === 'Topadvertentie')).toBe(true);
    expect(reasons.some((r) => r?.startsWith('Advertentie van webwinkel'))).toBe(true);
    expect(reasons.some((r) => r === null)).toBe(true);
  });

  it('hides Dagtoppers only when asked', () => {
    const dagtopper = listings().find((l) => l.priority === 'Dagtopper')!;
    expect(hideReason(dagtopper, settings())).toBeNull();
    expect(hideReason(dagtopper, settings({ hideDagtoppers: true }))).toBe('Dagtopper');
  });

  it('blocks a seller by id, even when the name is written differently', () => {
    const target = listings().find((l) => l.priority === 'Dagtopper')!;
    const blocked = settings({ blockedSellers: [{ id: target.sellerId, name: 'old name' }] });
    const hidden = listings().filter((l) => hideReason(l, blocked)?.startsWith('Geblokkeerde verkoper'));
    expect(hidden.length).toBeGreaterThan(0);
    expect(hidden.every((l) => l.sellerId === target.sellerId)).toBe(true);
  });

  it('blocks a seller by name, ignoring case, when no id is known', () => {
    const target = listings()[0];
    const blocked = settings({ blockedSellers: [{ name: target.sellerName.toUpperCase() }] });
    expect(hideReason({ ...target, sellerId: undefined }, blocked)).toMatch(/^Geblokkeerde verkoper/);
  });

  it('hides listings containing a blocked keyword', () => {
    const blocked = settings({ blockedKeywords: ['  FATBIKE '] });
    const hidden = listings().filter((l) => hideReason(l, blocked) === 'Bevat "FATBIKE"');
    expect(hidden.length).toBeGreaterThan(0);
  });
});

describe('price kinds and places', () => {
  it('reads the price kind and the place for every result', () => {
    const all = listings();
    expect(all.filter((l) => l.priceKind === 'SEE_DESCRIPTION').length).toBeGreaterThan(0);
    expect(all.every((l) => l.priceKind !== undefined)).toBe(true);
    // Private sellers have a city and country; webshops may only say "Heel Nederland".
    expect(all.filter((l) => !l.isAdmarkt).every((l) => /^[^,]+, Nederland$/.test(l.place ?? ''))).toBe(true);
    expect(all.some((l) => l.place?.includes('Heel Nederland'))).toBe(false);
  });

  it('hides only the chosen kinds of listings without a price', () => {
    // In this fixture every ordinary result is a Dagtopper, which the default settings keep.
    const ordinary = listings().filter((l) => !l.isAdmarkt && l.priority !== 'Topadvertentie');
    const noPrice = ordinary.find((l) => l.priceKind === 'SEE_DESCRIPTION')!;
    const plain = ordinary.find((l) => l.priceKind === 'FIXED')!;
    const hideIt = settings({ hiddenPriceKinds: ['SEE_DESCRIPTION', 'FAST_BID'] });
    expect(hideReason(noPrice, settings())).toBeNull();
    expect(hideReason(noPrice, hideIt)).toBe('Geen prijs: Zie omschrijving');
    expect(hideReason(plain, hideIt)).toBeNull();
  });

  it('treats a reserved listing as its own kind, whatever its price type', () => {
    const data = extractListingData({ itemId: 'm1', reserved: true, priceInfo: { priceType: 'FIXED' }, sellerInformation: {} });
    expect(data.get('m1')?.priceKind).toBe('RESERVED');
  });
});
