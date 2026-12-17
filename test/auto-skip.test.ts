import { describe, expect, it } from 'vitest';
import { findFirstVisiblePage, pageUrl } from '../src/auto-skip';

const SEARCH = '/lrp/api/search?l1CategoryId=784&limit=30&offset=0&viewOptions=list-view';

/** Fake search API: pages before `firstVisible` hold only Dagtoppers; `lastPage` is the end. */
function fakeApi(firstVisible: number, lastPage: number) {
  const requested: number[] = [];
  const fetchJson = async (url: string) => {
    const offset = Number(new URL(url, 'https://x').searchParams.get('offset'));
    const page = offset / 30 + 1;
    requested.push(page);
    if (page > lastPage) return { listings: [] };
    const priorityProduct = page < firstVisible ? 'DAGTOPPER' : 'NONE';
    return { listings: [{ itemId: `m${page}`, priorityProduct }] };
  };
  return { fetchJson, requested };
}

const isVisible = (l: Record<string, unknown>) => l.priorityProduct !== 'DAGTOPPER';

describe('findFirstVisiblePage', () => {
  it('finds the first page after a long run of paid listings with few requests', async () => {
    const api = fakeApi(47, 300);
    expect(await findFirstVisiblePage(SEARCH, 1, isVisible, api.fetchJson)).toBe(47);
    expect(api.requested.length).toBeLessThanOrEqual(12);
  });

  it('finds the very next page', async () => {
    const api = fakeApi(3, 300);
    expect(await findFirstVisiblePage(SEARCH, 2, isVisible, api.fetchJson)).toBe(3);
    expect(api.requested).toEqual([3]);
  });

  it('returns null when every remaining page is hidden', async () => {
    const api = fakeApi(1000, 60);
    expect(await findFirstVisiblePage(SEARCH, 1, isVisible, api.fetchJson)).toBeNull();
  });
});

describe('pageUrl', () => {
  it('adds or replaces the page part of the path', () => {
    expect(pageUrl('/l/sport-en-fitness/', 5)).toBe('/l/sport-en-fitness/p/5/');
    expect(pageUrl('/l/sport-en-fitness/p/11/', 47)).toBe('/l/sport-en-fitness/p/47/');
    expect(pageUrl('/q/fiets/p/3/', 1)).toBe('/q/fiets/');
  });
});
