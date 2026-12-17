import { JSDOM } from 'jsdom';
import { describe, expect, it } from 'vitest';
import { hideReason, LISTING_SELECTOR, readListing, type ListingData } from '../src/listings';
import { formatSellerInfo, parseSellerPage } from '../src/seller-info';
import { DEFAULT_SETTINGS } from '../src/settings';

// Shape of a photo-view card ("#view:gallery-view") as rendered on the live site.
const GALLERY = `
<ul class="hz-ContentCards hz-ContentCards--grid">
  <li class="gallery-container bannerContainerLoading"><div id="banner-top-dt"></div></li>
  <li><article class="hz-StructuredListing hz-StructuredListing--vertical">
    <a class="hz-Link hz-Link--block" href="/v/fietsen/elektrische-fietsen/a1533245711-fatbike">
      <span class="hz-StructuredListing-title">Fatbike OUXI V20Pro</span>
      <span class="hz-priority-product">Topadvertentie</span>
    </a>
  </article></li>
  <li><article class="hz-StructuredListing hz-StructuredListing--vertical">
    <a class="hz-Link hz-Link--block" href="/v/fietsen/damesfietsen/m2473117368-omafiets">
      <span class="hz-StructuredListing-title">Omafiets</span>
    </a>
  </article></li>
</ul>`;

describe('photo view', () => {
  const doc = new JSDOM(GALLERY).window.document;
  const data = new Map<string, ListingData>([
    ['a1533245711', { itemId: 'a1533245711', sellerId: 50841961, sellerName: 'Fatbike Direct', hasWebsite: true }],
    ['m2473117368', { itemId: 'm2473117368', sellerId: 17562868, sellerName: 'ans', hasWebsite: false }],
  ]);
  const cards = [...doc.querySelectorAll(LISTING_SELECTOR)].map((li) => readListing(li, data));

  it('finds the cards but not the banner slot', () => {
    expect(cards.map((c) => c.itemId)).toEqual(['a1533245711', 'm2473117368']);
  });

  it('reads title and priority, and the seller from the page data', () => {
    expect(cards[0]).toMatchObject({ title: 'Fatbike OUXI V20Pro', priority: 'Topadvertentie', sellerName: 'Fatbike Direct' });
    expect(cards[1]).toMatchObject({ title: 'Omafiets', priority: '', sellerId: 17562868 });
  });

  it('applies the same filters as list view', () => {
    expect(hideReason(cards[0], DEFAULT_SETTINGS)).toBe('Topadvertentie');
    expect(hideReason(cards[1], DEFAULT_SETTINGS)).toBeNull();
    const blocked = { ...DEFAULT_SETTINGS, blockedSellers: [{ id: 17562868, name: 'ans' }] };
    expect(hideReason(cards[1], blocked)).toBe('Geblokkeerde verkoper: ans');
  });
});

const sellerPage = (seller: object) =>
  `<html><script id="__NEXT_DATA__" type="application/json">${JSON.stringify({ props: { pageProps: {} }, seller })}</script></html>`;

describe('seller info', () => {
  it('reads years active and the Marktplaats reviews', () => {
    const html = sellerPage({
      periodSinceRegistrationDate: '15 jaar',
      reviews: [
        { numberOfReviews: 300, rating: 4.1, reviewSystem: 'GOOGLE_REVIEWS' },
        { numberOfReviews: 11, rating: 4.6, reviewSystem: 'INTERNAL_REVIEWS' },
      ],
    });
    const info = parseSellerPage(html)!;
    expect(info).toEqual({ activeFor: '15 jaar', rating: 4.6, reviewCount: 11 });
    expect(formatSellerInfo(info)).toBe('15 jaar actief · ★ 4,6 · 11 ervaringen');
  });

  it('handles sellers without reviews', () => {
    const info = parseSellerPage(sellerPage({ periodSinceRegistrationDate: '3 maanden', reviews: [] }))!;
    expect(formatSellerInfo(info)).toBe('3 maanden actief · geen ervaringen');
  });

  it('returns null for a page without seller data (e.g. a bot challenge)', () => {
    expect(parseSellerPage('<html>challenge</html>')).toBeNull();
  });
});
