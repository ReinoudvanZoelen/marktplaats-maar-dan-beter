// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it, vi } from 'vitest';
import {
  ago,
  applyGalleryLayout,
  fillThumbnails,
  linkSellerName,
  sellerPageUrl,
  bidCountText,
  earlierText,
  highestBidText,
  type ItemPage,
  markItemCity,
  popularityText,
  readItemPage,
  renderItemPanel,
  shippingText,
  thumbnailUrl,
} from '../src/item-page';
import { configListing } from '../src/listing-details';

const html = (name: string) => readFileSync(`test/fixtures/${name}`, 'utf8');
const page = (name: string) => readItemPage(configListing(html(name)))!;
const dom = (name: string) => new DOMParser().parseFromString(html(name), 'text/html');
const clean = (s: string | undefined) => s?.replace(/\s/g, ' ');

// The treadmill page was saved a few hours after its last bid.
const NOW = Date.parse('2026-12-18T00:35:03Z');

describe('readItemPage', () => {
  it('reads price, bids, statistics and shipping', () => {
    const p = page('listing-loopband.html');
    expect(p.itemId).toBe('m2478030486');
    expect(p.priceCents).toBe(9000);
    expect(p.bids.map((b) => b.value)).toEqual([10000, 9000, 7500, 6800, 6000]);
    expect(p.minimumBid).toBe(5400);
    expect(p.place).toBe('Veldhoven, Nederland');
    expect(p.activeFor).toBe('17 jaar');
    expect(p.delivery).toBe('Ophalen');
    expect(p.shipping[0]).toEqual({ label: 'Afhaalpunt via DHL vanaf', price: '€ 3,29' });
  });

  it('returns null without listing data', () => {
    expect(readItemPage({})).toBeNull();
  });
});

describe('panel lines', () => {
  it('compares the highest bid with the asking price', () => {
    const p = page('listing-loopband.html');
    expect(clean(highestBidText(p))).toBe('Hoogste € 100, 11% boven de vraagprijs');
    expect(clean(highestBidText({ ...p, bids: [{ value: 6000 }] }))).toBe('Hoogste € 60, 33% onder de vraagprijs');
    expect(highestBidText({ ...p, bids: [] })).toBeUndefined();
  });

  it('counts the bids and says when the last one came in', () => {
    expect(bidCountText(page('listing-loopband.html'), NOW)).toBe('5 biedingen, laatste 3 uur geleden');
  });

  it('describes how long ago something happened', () => {
    const at = (minutesAgo: number) => new Date(NOW - minutesAgo * 60_000).toISOString();
    expect(ago(at(0), NOW)).toBe('zojuist');
    expect(ago(at(12), NOW)).toBe('12 min geleden');
    expect(ago(at(60 * 26), NOW)).toBe('gisteren');
    expect(ago(at(60 * 24 * 4), NOW)).toBe('4 dagen geleden');
    expect(ago(at(60 * 24 * 20), NOW)).toMatch(/^op 28 nov$/);
  });

  it('sums up the interest in the listing', () => {
    expect(popularityText(page('listing-loopband.html'), NOW)).toBe('63× bekeken · 11× bewaard · sinds gisteren online');
  });

  it('leaves out generic shipping prices for pickup-only listings', () => {
    // The car page lists DHL parcel prices too.
    expect(shippingText(page('listing-car.html'))).toBe('Alleen ophalen');
    expect(shippingText(page('listing-loopband.html'))).toBe('Alleen ophalen');
  });

  it('shows the shipping costs when the seller ships', () => {
    expect(clean(shippingText(page('listing-bids.html')))).toBe('Verzenden voor € 3,50 · ophalen kan ook');
    const shipped: ItemPage = {
      ...page('listing-loopband.html'),
      delivery: 'Verzenden',
    };
    expect(clean(shippingText(shipped))).toBe('Afhaalpunt via DHL vanaf € 3,29 · Thuisbezorgd via PostNL vanaf € 6,69');
  });

  it('tells what our history knew before this visit', () => {
    const visit = Date.parse('2026-12-17T20:00:00Z');
    const day = 24 * 60 * 60 * 1000;
    expect(earlierText(undefined, visit, 9000)).toBeUndefined();
    // Seen for the first time during this visit, on the search page.
    expect(earlierText({ first: visit + 1000, last: visit + 1000, price: 9000 }, visit, 9000)).toBeUndefined();
    expect(earlierText({ first: visit - 14 * day, last: visit - day, price: 9000 }, visit, 9000)).toBe('sinds 3 dec');
    expect(clean(earlierText({ first: visit - 14 * day, last: visit, price: 9000, was: 12000, droppedAt: visit }, visit, 9000))).toBe(
      'sinds 3 dec, toen € 120',
    );
    expect(earlierText({ first: 0, last: visit - day }, visit, 9000)).toBe('al eerder');
  });
});

describe('renderItemPanel', () => {
  const actions = () => ({ blockSeller: vi.fn(), hideListing: vi.fn(), undo: vi.fn() });

  it('puts the facts under the title and price', () => {
    const doc = dom('listing-loopband.html');
    const p = page('listing-loopband.html');
    renderItemPanel(doc, { page: p, now: NOW, hiddenReason: null, undoable: false, warnings: [] }, actions());
    const panel = doc.querySelector('.mpf-item-panel')!;
    expect(panel.previousElementSibling?.querySelector('h1')?.textContent).toContain('Dreaver Loopband');
    const rows = [...panel.querySelectorAll('dt')].map((dt) => `${dt.textContent}: ${clean(dt.nextElementSibling?.textContent ?? '')}`);
    expect(rows).toEqual([
      'Biedingen: Hoogste € 100, 11% boven de vraagprijs5 biedingen, laatste 3 uur geleden€ 1003 uur geleden€ 907 uur geleden€ 757 uur geleden€ 684 uur geleden€ 608 uur geleden',
      'Bieden vanaf: € 54',
      'Levering: Alleen ophalen',
      'Interesse: 63× bekeken · 11× bewaard · sinds gisteren online',
    ]);
  });

  it('offers to hide the listing or block the seller', () => {
    const doc = dom('listing-loopband.html');
    const a = actions();
    renderItemPanel(doc, { page: page('listing-loopband.html'), now: NOW, hiddenReason: null, undoable: false, warnings: [] }, a);
    const buttons = [...doc.querySelectorAll<HTMLButtonElement>('.mpf-item-actions button')];
    buttons.find((b) => b.textContent?.includes('Verkoper blokkeren'))!.click();
    buttons.find((b) => b.textContent?.includes('Niet meer tonen'))!.click();
    expect(a.blockSeller).toHaveBeenCalledOnce();
    expect(a.hideListing).toHaveBeenCalledOnce();
  });

  it('says why the listing is hidden in search results, and undoes it', () => {
    const doc = dom('listing-loopband.html');
    const a = actions();
    const state = { page: page('listing-loopband.html'), now: NOW, hiddenReason: 'Door jou verborgen', undoable: true, warnings: ['account van 2 weken'] };
    renderItemPanel(doc, state, a);
    const panel = doc.querySelector('.mpf-item-panel')!;
    expect(panel.querySelector('.mpf-item-hidden')?.textContent).toBe('Verborgen in je zoekresultaten: Door jou verborgen');
    expect(panel.querySelector('.mpf-item-warn')?.textContent).toBe('⚠ account van 2 weken');
    panel.querySelector<HTMLButtonElement>('.mpf-item-actions button')!.click();
    expect(a.undo).toHaveBeenCalledOnce();
  });

  it('only redraws when something changed, and keeps the bid list open', () => {
    const doc = dom('listing-loopband.html');
    const state = { page: page('listing-loopband.html'), now: NOW, hiddenReason: null, undoable: false, warnings: [] };
    renderItemPanel(doc, state, actions());
    const dl = doc.querySelector('.mpf-item-panel dl');
    doc.querySelector('.mpf-item-panel details')!.setAttribute('open', '');
    renderItemPanel(doc, state, actions());
    expect(doc.querySelector('.mpf-item-panel dl')).toBe(dl);
    renderItemPanel(doc, { ...state, warnings: ['geen ervaringen'] }, actions());
    expect(doc.querySelector<HTMLDetailsElement>('.mpf-item-panel details')?.open).toBe(true);
  });

  it('removes the panel when it is switched off', () => {
    const doc = dom('listing-loopband.html');
    renderItemPanel(doc, { page: page('listing-loopband.html'), now: NOW, hiddenReason: null, undoable: false, warnings: [] }, actions());
    renderItemPanel(doc, null, actions());
    expect(doc.querySelector('.mpf-item-panel')).toBeNull();
  });
});

describe('markItemCity', () => {
  it('turns the town into a route link', () => {
    const doc = dom('listing-loopband.html');
    const open = vi.fn(() => true);
    markItemCity(doc, 'Veldhoven, Nederland', open);
    const label = doc.querySelector<HTMLElement>('.mpf-city')!;
    expect(label.textContent).toBe('Veldhoven');
    label.click();
    expect(open).toHaveBeenCalledWith('Veldhoven, Nederland');
  });
});

describe('applyGalleryLayout', () => {
  it('puts the title bar and the photos above both columns', () => {
    const doc = dom('listing-loopband.html');
    applyGalleryLayout(doc, true);
    const content = doc.querySelector('.hz-Page-content')!;
    const top = content.querySelector(':scope > .mpf-vip-top')!;
    expect(top.nextElementSibling?.id).toBe('listing-root');
    expect(top.nextElementSibling?.nextElementSibling?.classList.contains('hz-Page-element--main')).toBe(true);
    expect(top.querySelector('h1')?.textContent).toBe('Dreaver Loopband - Zo goed als nieuw');
    expect([...top.querySelectorAll('button')].map((b) => b.textContent)).toEqual(['Bewaar', 'Delen']);
  });

  it('lets the copied buttons press the site\'s own', () => {
    const doc = dom('listing-loopband.html');
    applyGalleryLayout(doc, true);
    const share = vi.fn();
    doc.querySelectorAll('#seller-sidebar-root [class*="ListingHeader-module-actions"] button')[1].addEventListener('click', share);
    doc.querySelectorAll<HTMLButtonElement>('.mpf-vip-top button')[1].click();
    expect(share).toHaveBeenCalledOnce();
  });

  it('changes nothing on a second pass', () => {
    const doc = dom('listing-loopband.html');
    applyGalleryLayout(doc, true);
    const h1 = doc.querySelector('.mpf-vip-top h1');
    applyGalleryLayout(doc, true);
    expect(doc.querySelector('.mpf-vip-top h1')).toBe(h1);
    expect(doc.querySelectorAll('.mpf-vip-top, .mpf-gallery-home')).toHaveLength(2);
  });

  it('puts everything back when switched off', () => {
    const doc = dom('listing-loopband.html');
    const parent = doc.getElementById('listing-root')!.parentElement;
    applyGalleryLayout(doc, true);
    applyGalleryLayout(doc, false);
    expect(doc.getElementById('listing-root')!.parentElement).toBe(parent);
    expect(doc.querySelector('.mpf-vip-top, .mpf-gallery-home')).toBeNull();
  });
});

describe('fillThumbnails', () => {
  const thumbs = (doc: Document) => [...doc.querySelectorAll<HTMLElement>('#listing-root [class*="Thumbnails-module-item"]')];

  it('builds the site\'s thumbnail address', () => {
    expect(thumbnailUrl('//images.marktplaats.com/api/v1/x/images/abc?rule=ecg_mp_eps$_#.jpg')).toBe('//images.marktplaats.com/api/v1/x/images/abc?rule=ecg_mp_eps$_82');
  });

  it('gives every thumbnail its photo, and keeps the ones the site set', () => {
    const doc = dom('listing-many-photos.html');
    const before = thumbs(doc).map((t) => t.style.backgroundImage);
    expect(before.filter(Boolean)).toHaveLength(5);
    fillThumbnails(doc, page('listing-many-photos.html').images);
    const after = thumbs(doc).map((t) => t.style.backgroundImage);
    expect(after).toHaveLength(22);
    expect(after.every(Boolean)).toBe(true);
    expect(after.slice(0, 5)).toEqual(before.slice(0, 5));
    expect(after[21]).toMatch(/\?rule=ecg_mp_eps\$_82"?\)$/);
  });
});

describe('one seller block', () => {
  it('shows the town in the panel, as a route link', () => {
    const doc = dom('listing-loopband.html');
    const p = page('listing-loopband.html');
    const openRoute = vi.fn(() => true);
    renderItemPanel(doc, { page: p, now: NOW, hiddenReason: null, undoable: false, warnings: [], showPlace: true }, { blockSeller: vi.fn(), hideListing: vi.fn(), undo: vi.fn(), openRoute });
    const town = doc.querySelector<HTMLElement>('.mpf-item-panel .mpf-city')!;
    expect(town.textContent).toBe(p.place);
    town.click();
    expect(openRoute).toHaveBeenCalledWith(p.place);
  });

  it('leaves the town out by default', () => {
    const doc = dom('listing-loopband.html');
    renderItemPanel(doc, { page: page('listing-loopband.html'), now: NOW, hiddenReason: null, undoable: false, warnings: [] }, { blockSeller: vi.fn(), hideListing: vi.fn(), undo: vi.fn() });
    expect(doc.querySelector('.mpf-item-panel .mpf-city')).toBeNull();
  });

  it('builds the seller page address', () => {
    expect(sellerPageUrl(1572742, 'TVL')).toBe('/u/tvl/1572742/');
    expect(sellerPageUrl(5, 'Jan & Piet!')).toBe('/u/jan-piet/5/');
    expect(sellerPageUrl(5, '...')).toBe('/u/verkoper/5/');
  });

  it('points the seller name to the seller page, and back', () => {
    const doc = dom('listing-loopband.html');
    const p = page('listing-loopband.html');
    const link = () => doc.querySelector<HTMLAnchorElement>('#seller-sidebar-root a.hz-Link')!;
    linkSellerName(doc, p, true);
    expect(link().getAttribute('href')).toBe(sellerPageUrl(p.sellerId!, p.sellerName));
    linkSellerName(doc, p, true);
    expect(link().getAttribute('href')).toBe(sellerPageUrl(p.sellerId!, p.sellerName));
    linkSellerName(doc, p, false);
    expect(link().getAttribute('href')).toBe('#verkoper');
  });
});
