import { CATEGORY_GROUPS } from './categories';

/** A main category or subcategory that can be opened directly. */
export interface CategoryEntry {
  id: number;
  name: string;
  /** "/l/sport-en-fitness/skateboarden/" */
  url: string;
  /** Main category the icon comes from. */
  l1Id: number;
  /** Name of the main category, for subcategories. */
  parentName?: string;
}

const STORAGE_KEY = 'categories:v1';
const TTL = 7 * 24 * 60 * 60 * 1000;
const PARALLEL = 3;

interface CategoryOption {
  id: number;
  name: string;
  key: string;
  parentId?: number;
  parentKey?: string;
}

/** Entries from one main category's searchCategoryOptions (the category itself first). */
export function entriesFromOptions(l1Id: number, options: CategoryOption[]): CategoryEntry[] {
  const main = options.find((o) => o.id === l1Id && !o.parentId);
  if (!main) return [];
  return options.map((o) =>
    o === main
      ? { id: o.id, name: o.name, url: `/l/${o.key}/`, l1Id }
      : { id: o.id, name: o.name, url: `/l/${main.key}/${o.key}/`, l1Id, parentName: main.name },
  );
}

async function fetchMainCategory(l1Id: number): Promise<CategoryEntry[]> {
  const response = await fetch(`/lrp/api/search?l1CategoryId=${l1Id}&limit=1&offset=0`, { credentials: 'same-origin' });
  if (!response.ok) throw new Error(String(response.status));
  const json = (await response.json()) as { searchCategoryOptions?: CategoryOption[] };
  return entriesFromOptions(l1Id, json.searchCategoryOptions ?? []);
}

let loading: Promise<CategoryEntry[]> | undefined;

/**
 * All categories, from the cache in storage.local or, once a week, from the site's
 * search API: one request per main category, for its list of subcategories.
 */
export function loadCategoryIndex(): Promise<CategoryEntry[]> {
  loading ??= (async () => {
    const stored = (await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY] as
      | { fetchedAt: number; entries: CategoryEntry[] }
      | undefined;
    if (stored && Date.now() - stored.fetchedAt < TTL) return stored.entries;

    const ids = CATEGORY_GROUPS.flatMap((g) => g.ids);
    const results: CategoryEntry[][] = [];
    let failed = false;
    for (let i = 0; i < ids.length; i += PARALLEL) {
      const batch = await Promise.allSettled(ids.slice(i, i + PARALLEL).map(fetchMainCategory));
      for (const result of batch) {
        if (result.status === 'fulfilled') results.push(result.value);
        else failed = true;
      }
    }
    const entries = results.flat();
    // An incomplete list is used now but fetched again next time.
    if (!failed) await chrome.storage.local.set({ [STORAGE_KEY]: { fetchedAt: Date.now(), entries } });
    return entries;
  })();
  return loading;
}

const normalize = (text: string) =>
  text.normalize('NFD').replace(/[\u0300-\u036f]/g, '').toLowerCase().replace(/[^a-z0-9]+/g, ' ').trim();

/**
 * Categories whose name matches the query, best first: the name starts with it, then a
 * word in the name does, then it occurs anywhere. Main categories win ties.
 */
export function matchCategories(entries: CategoryEntry[], query: string, max = 5): CategoryEntry[] {
  const q = normalize(query);
  if (q.length < 3) return [];
  const scored: { entry: CategoryEntry; score: number }[] = [];
  for (const entry of entries) {
    const name = normalize(entry.name);
    let score: number;
    if (name.startsWith(q)) score = 0;
    else if (` ${name}`.includes(` ${q}`)) score = 1;
    else if (name.includes(q)) score = 2;
    // "skateboard" also finds "Skateboarden": a query a little longer than a name's word.
    else if (q.length >= 5 && name.split(' ').some((w) => w.length >= 4 && q.startsWith(w))) score = 3;
    else continue;
    scored.push({ entry, score: score * 2 + (entry.parentName ? 1 : 0) });
  }
  return scored
    .sort((a, b) => a.score - b.score || a.entry.name.length - b.entry.name.length)
    .slice(0, max)
    .map((s) => s.entry);
}
