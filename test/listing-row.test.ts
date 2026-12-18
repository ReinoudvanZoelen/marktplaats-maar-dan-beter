// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it } from 'vitest';
import { buildRow, pickTemplate, priceText } from '../src/listing-row';
import { InfiniteScroll, parseSearchData, withOffset } from '../src/infinite-scroll';
import { readListing } from '../src/listings';

const html = readFileSync('test/fixtures/search-fiets.html', 'utf8');

beforeEach(() => {
  document.documentElement.innerHTML = html;
});

// One listing as the site's search data gives it (trimmed).
const listing = {
  itemId: 'm2478128653',
  title: 'Yamaha PSR-280 Keyboard met standaard',
  description: 'Te koop aangeboden: een keyboard.',
  categorySpecificDescription: 'Te koop aangeboden: een keyboard.',
  priceInfo: { priceCents: 125000, priceType: 'MIN_BID' },
  location: { cityName: 'Nijmegen', distanceMeters: 43000 },
  date: 'Vandaag',
  imageUrls: ['//images.marktplaats.com/api/v1/hz-mp-pro-listing/images/6e4b?rule=ecg_mp_eps$_82.jpg'],
  pictures: [{ largeUrl: 'https://images.marktplaats.com/api/v1/hz-mp-pro-listing/images/6e4b?rule=ecg_mp_eps$_83.jpg' }],
  sellerInformation: { sellerId: 1, sellerName: 'Verkoper 1', showWebsiteUrl: false, isVerified: false },
  priorityProduct: 'NONE',
  attributes: [{ key: 'condition', value: 'Gebruikt' }, { key: 'delivery', value: 'Ophalen' }],
  extendedAttributes: [{ key: 'brand', value: 'Yamaha' }],
  vipUrl: '/v/muziek-en-instrumenten/keyboards/m2478128653-yamaha-psr-280-keyboard',
};

const siteList = () => document.querySelector('ul.hz-Listings--list-view')!;

describe('buildRow', () => {
  it('fills a copy of a site row with the listing', () => {
    const row = buildRow(pickTemplate(siteList())!, listing)!;
    const texts = (selector: string) => [...new Set([...row.querySelectorAll(selector)].map((el) => el.textContent!.trim()))];
    expect(texts('[class*="hz-Listing-title-new"]')).toEqual([listing.title]);
    expect(texts('[class*="hz-Listing-description-new"]')).toEqual([listing.description]);
    expect(texts('[class*="hz-Listing-price__"]')).toEqual(['€ 1.250,00']);
    expect(texts('[data-testid="location-label"]')).toEqual(['Nijmegen']);
    // The template has no distance (no postcode in that search): none is added.
    expect(texts('[class*="hz-Listing-location-distance"]')).toEqual([]);
    expect(texts('.hz-Listing-seller-name-new')).toEqual(['Verkoper 1']);
    expect(texts('.hz-attributes > span')).toEqual(['Gebruikt', 'Ophalen']);
    expect([...row.querySelectorAll('a[href*="/v/"]')].every((a) => a.getAttribute('href') === listing.vipUrl)).toBe(true);
    expect([...row.querySelectorAll('img')].map((img) => img.getAttribute('src'))).toEqual(
      Array(3).fill(listing.pictures[0].largeUrl),
    );
    // The extension reads it like any other row.
    expect(readListing(row, new Map())).toMatchObject({ itemId: 'm2478128653', title: listing.title, place: 'Nijmegen' });
  });

  it('leaves out what the extension added to the template row', () => {
    const li = siteList().querySelector<HTMLElement>('li.hz-Listing')!;
    li.classList.add('mpf-hidden');
    li.dataset.mpfReason = 'x';
    li.append(Object.assign(document.createElement('div'), { className: 'mpf-details', textContent: 'Meer' }));
    const template = pickTemplate(siteList())!;
    expect(template.outerHTML).not.toContain('mpf');
  });

  it('gives each row its own distance', () => {
    const template = pickTemplate(siteList())!;
    template.querySelectorAll('[data-testid="location-label"]').forEach((el) =>
      el.after(Object.assign(document.createElement('span'), { className: 'ListingLocationDetails_hz-Listing-location-distance__x', textContent: '43 km' })),
    );
    const at = (distanceMeters?: number) =>
      [...new Set([...buildRow(template, { ...listing, location: { cityName: 'Asten', distanceMeters } })!.querySelectorAll('[class*="hz-Listing-location-distance"]')].map((el) => el.textContent))];
    expect(at(9000)).toEqual(['9 km']);
    expect(at(300)).toEqual(['1 km']);
    expect(at(undefined)).toEqual([]);
  });

  it('writes prices the way the site does', () => {
    expect(priceText({ priceInfo: { priceCents: 5000, priceType: 'FIXED' } })).toBe('€ 50,00');
    expect(priceText({ priceInfo: { priceCents: 0, priceType: 'FAST_BID' } })).toBe('Bieden');
    expect(priceText({ priceInfo: { priceCents: 0, priceType: 'SEE_DESCRIPTION' } })).toBe('Zie omschrijving');
    expect(priceText({ reserved: true, priceInfo: { priceCents: 5000, priceType: 'FIXED' } })).toBe('Gereserveerd');
  });
});

describe('pages from the search data', () => {
  const searchUrl = 'https://www.marktplaats.nl/lrp/api/search?distanceMeters=50000&limit=30&offset=0&postcode=1234AB';

  it('knows when there is another page', () => {
    const page = (offset: number, total: number, count = 30) =>
      parseSearchData(JSON.stringify({ listings: Array(count).fill(listing), totalResultCount: total }), withOffset(searchUrl, offset), pickTemplate(siteList())!);
    expect(page(30, 100).next).toBe('/lrp/api/search?distanceMeters=50000&limit=30&offset=60&postcode=1234AB');
    expect(page(60, 90).next).toBeNull();
    expect(page(30, 100, 0).next).toBeNull();
    expect(page(30, 100).items).toHaveLength(30);
  });

  it('reads the next pages of a search with filters after the #', async () => {
    location.hash = '#postcode:1234AB|distanceMeters:50000';
    try {
      const fetched: string[] = [];
      const scroll = new InfiniteScroll(
        document,
        { onData: () => {}, searchUrl: () => searchUrl, describe: (li) => ({ key: readListing(li, new Map()).itemId }) },
        async (url) => {
          fetched.push(url);
          return url.includes('offset=30') ? JSON.stringify({ listings: [listing], totalResultCount: 31 }) : Promise.reject(new Error('404'));
        },
      );
      scroll.update(true);
      await new Promise((r) => setTimeout(r, 0));
      expect(fetched).toEqual(['/lrp/api/search?distanceMeters=50000&limit=30&offset=30&postcode=1234AB']);
      const ours = [...document.querySelectorAll('ul.mpf-more-listings > li')];
      expect(ours.map((li) => li.className)).toEqual(['mpf-page-marker', 'hz-Listing hz-Listing--list-item']);
      expect(ours[1].querySelector('a[href*="/v/"]')?.getAttribute('href')).toBe(listing.vipUrl);
      expect(document.querySelector('.mpf-infinite-status')?.textContent).toBe('Dit waren alle advertenties.');
    } finally {
      location.hash = '';
    }
  });
});
