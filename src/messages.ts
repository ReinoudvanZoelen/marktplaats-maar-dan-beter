/** window.postMessage type used by page-hook.ts to hand JSON to content.ts. */
export const LISTINGS_MESSAGE = 'marktplaats-filter:listings';

/** chrome.runtime message the popup sends to ask the tab what was hidden. */
export interface StatsRequest {
  type: 'getStats';
}

/** chrome.runtime message a tab sends when its statistics change, for an open sidebar. */
export interface StatsUpdate {
  type: 'stats';
  stats: Stats;
}

export interface Stats {
  total: number;
  hidden: number;
  reasons: Record<string, number>;
  /** Shown listings first seen during this visit. */
  newCount?: number;
  /** Shown listings whose price recently went down. */
  priceDrops?: number;
}
