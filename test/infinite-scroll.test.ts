// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { beforeEach, describe, expect, it, vi } from 'vitest';
import { InfiniteScroll, parsePage, searchKey } from '../src/infinite-scroll';

// A real search result page for "fiets", saved from marktplaats.nl.
const html = readFileSync('test/fixtures/search-fiets.html', 'utf8');

beforeEach(() => {
  document.documentElement.innerHTML = html;
});

const hrefOf = (li: Element) => li.querySelector('a[href*="/v/"]')?.getAttribute('href') ?? undefined;
const keyOf = (li: Element) => hrefOf(li) ?? li.querySelector('h3')?.textContent ?? undefined;

describe('parsePage', () => {
  it('takes the listings, the next page and the page data', () => {
    const page = parsePage(html, document);
    expect(page.items).toHaveLength(37);
    expect(page.items.every((li) => li.matches('li.hz-Listing') && li.ownerDocument === document)).toBe(true);
    expect(page.next).toBe('/q/fiets/p/2/');
    expect(page.data).toHaveProperty('props');
  });

  it('gives every photo a source, loaded lazily', () => {
    const imgs = parsePage(html, document).items.flatMap((li) => [...li.querySelectorAll('img[data-src]')]);
    expect(imgs.length).toBeGreaterThan(0);
    expect(imgs.every((img) => img.getAttribute('src') && img.getAttribute('loading') === 'lazy')).toBe(true);
  });
});

describe('InfiniteScroll', () => {
  const setup = (pages: Record<string, string>) => {
    const fetched: string[] = [];
    const data: unknown[] = [];
    const scroll = new InfiniteScroll(
      document,
      { onData: (d) => data.push(d), describe: (li) => ({ key: keyOf(li), url: hrefOf(li) }) },
      async (url) => {
        fetched.push(url);
        if (!(url in pages)) throw new Error('404');
        return pages[url];
      },
    );
    return { scroll, fetched, data };
  };

  it('adds its own list after the site\'s, and hides the page buttons', () => {
    const { scroll } = setup({});
    scroll.update(true);
    const ours = document.querySelector('ul.mpf-more-listings')!;
    expect(ours.previousElementSibling?.matches('ul.hz-Listings--list-view')).toBe(true);
    expect(document.documentElement.classList.contains('mpf-infinite')).toBe(true);
    expect(scroll.active).toBe(true);
  });

  it('appends the next page under a marker, without listings already shown', async () => {
    // Page 2 repeats two of page 1's listings, the way paid listings come back.
    const page1 = parsePage(html, document).items;
    const fresh = Object.assign(document.createElement('li'), { className: 'hz-Listing hz-Listing--list-item', innerHTML: '<a href="/v/x/y/m1-nieuw">Nieuw</a>' });
    const page2 = html.replace(/<ul class="hz-Listings hz-Listings--list-view listings-container">[\s\S]*?<\/ul>/, `<ul class="hz-Listings hz-Listings--list-view listings-container">${page1[0].outerHTML}${page1[1].outerHTML}${fresh.outerHTML}</ul>`).replace(/href="\/q\/fiets\/p\/2\/" role="button"><i/, 'href="/q/fiets/p/3/" role="button"><i');
    const { scroll, fetched, data } = setup({ '/q/fiets/p/2/': page2 });
    scroll.update(true);
    await scroll.loadMore();
    // The end of the list stays in reach here (no layout), so it goes on to page 3.
    expect(fetched).toEqual(['/q/fiets/p/2/', '/q/fiets/p/3/']);
    expect(data).toHaveLength(1);
    const ours = [...document.querySelectorAll('ul.mpf-more-listings > li')];
    expect(ours.map((li) => li.className)).toEqual(['mpf-page-marker', 'hz-Listing hz-Listing--list-item']);
    expect(ours[0].textContent).toBe('Pagina 2');
    expect(hrefOf(ours[1])).toBe('/v/x/y/m1-nieuw');
  });

  it('gives rows without a link address the listing\'s address', async () => {
    const bare = Object.assign(document.createElement('li'), { className: 'hz-Listing hz-Listing--list-item', innerHTML: '<a class="coverLink" role="link"><span>Zonder adres</span></a>' });
    const page2 = html.replace(/<ul class="hz-Listings hz-Listings--list-view listings-container">[\s\S]*?<\/ul>/, `<ul class="hz-Listings hz-Listings--list-view listings-container">${bare.outerHTML}</ul>`);
    const scroll = new InfiniteScroll(
      document,
      { onData: () => {}, describe: (li) => (li.textContent === 'Zonder adres' ? { key: 'm9', url: '/v/a/b/m9-zonder-adres' } : { key: keyOf(li) }) },
      async (url) => (url === '/q/fiets/p/2/' ? page2 : Promise.reject(new Error('404'))),
    );
    scroll.update(true);
    await scroll.loadMore();
    expect(document.querySelector('ul.mpf-more-listings a.coverLink')?.getAttribute('href')).toBe('/v/a/b/m9-zonder-adres');
  });

  it('loads on when a filter pass leaves the end of the list in reach', async () => {
    const fetched: string[] = [];
    const scroll = new InfiniteScroll(document, { onData: () => {}, describe: () => ({}) }, (url) => {
      fetched.push(url);
      return new Promise<string>(() => {});
    });
    // Out of reach while setting up: nothing loads yet.
    const status = () => document.querySelector('.mpf-infinite-status')!;
    const far = { top: 99999 } as DOMRect;
    const near = { top: 0 } as DOMRect;
    let rect = far;
    const original = HTMLElement.prototype.getBoundingClientRect;
    HTMLElement.prototype.getBoundingClientRect = function (this: HTMLElement) {
      return this === status() ? rect : original.call(this);
    };
    try {
      scroll.update(true);
      expect(fetched).toEqual([]);
      // The pass hid everything that was added: the end comes up without scrolling.
      rect = near;
      scroll.update(true);
      expect(fetched).toEqual(['/q/fiets/p/2/']);
    } finally {
      HTMLElement.prototype.getBoundingClientRect = original;
    }
  });

  it('steps aside when the search has filters after the #, which the next page would ignore', () => {
    const scroll = new InfiniteScroll(document, { onData: () => {}, describe: () => ({}) }, () => new Promise<string>(() => {}));
    scroll.update(true);
    expect(scroll.active).toBe(true);
    location.hash = '#postcode:1234AB|distanceMeters:50000';
    try {
      scroll.update(true);
      expect(scroll.active).toBe(false);
      expect(document.querySelector('.mpf-more-listings')).toBeNull();
      expect(document.documentElement.classList.contains('mpf-infinite')).toBe(false);
    } finally {
      location.hash = '';
    }
  });

  it('shows that it is loading only while a page is on its way', async () => {
    let finish!: (html: string) => void;
    const scroll = new InfiniteScroll(document, { onData: () => {}, describe: () => ({}) }, (url) =>
      url === '/q/fiets/p/2/' ? new Promise<string>((resolve) => (finish = resolve)) : new Promise<string>(() => {}),
    );
    // jsdom has no layout, so the end of the list is always in reach and loading starts at once.
    scroll.update(true);
    const status = document.querySelector('.mpf-infinite-status')!;
    expect(status.classList.contains('mpf-loading')).toBe(true);
    expect(status.textContent).toBe('Pagina 2 laden…');
    finish(html.replace(/href="\/q\/fiets\/p\/2\/" role="button"><i/, 'href="/q/fiets/p/3/" role="button"><i'));
    await new Promise((r) => setTimeout(r, 0));
    // Page 3 never arrives, so it is still loading; page 2 is in.
    expect(status.textContent).toBe('Pagina 3 laden…');
  });

  it('tries again by itself when a page could not be loaded', async () => {
    vi.useFakeTimers();
    try {
      const { scroll, fetched } = setup({});
      scroll.update(true);
      await scroll.loadMore();
      const status = document.querySelector('.mpf-infinite-status')!;
      expect(status.textContent).toBe('Laden lukte niet; zo meteen opnieuw…');
      expect(status.querySelector('button')).toBeNull();
      await vi.advanceTimersByTimeAsync(2000);
      expect(fetched).toHaveLength(2);
    } finally {
      vi.useRealTimers();
    }
  });

  it('starts over when the search changes, and goes away when switched off', () => {
    const { scroll } = setup({});
    scroll.update(true);
    const first = document.querySelector('ul.mpf-more-listings');
    const site = document.querySelector('ul.hz-Listings--list-view')!;
    site.replaceWith(site.cloneNode(true)); // the site re-renders its list for a new filter
    scroll.update(true);
    expect(document.querySelectorAll('ul.mpf-more-listings')).toHaveLength(1);
    expect(document.querySelector('ul.mpf-more-listings')).not.toBe(first);
    scroll.update(false);
    expect(document.querySelector('ul.mpf-more-listings, .mpf-infinite-status')).toBeNull();
    expect(document.documentElement.classList.contains('mpf-infinite')).toBe(false);
  });

  it('ignores the page number when comparing searches', () => {
    expect(searchKey('/q/fiets/p/3/', '?a=1')).toBe(searchKey('/q/fiets/', '?a=1'));
  });
});
