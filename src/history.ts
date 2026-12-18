/** What we remember about a listing we showed: when, and at what price. */
export interface SeenEntry {
  /** First seen (ms); 0 = already there when tracking started, so never "new". */
  first: number;
  /** Last seen (ms); entries not seen for HISTORY_DAYS are dropped. */
  last: number;
  /** Last known price in cents (fixed price or "Bieden vanaf"). */
  price?: number;
  /** The higher price before the last drop. */
  was?: number;
  droppedAt?: number;
}

export interface Sighting {
  isNew: boolean;
  /** Earlier, higher price when the price recently went down. */
  was?: number;
}

const STORAGE_KEY = 'history:v1';
const HISTORY_DAYS = 90;
/** A price drop stays marked for this long. */
const DROP_DAYS = 30;
const DAY = 24 * 60 * 60 * 1000;
/** A visit ends after this long without opening a Marktplaats page in the tab. */
const VISIT_GAP = 30 * 60 * 1000;
const SAVE_DELAY = 1000;

/**
 * Records one sighting of a listing. A listing is new when we first saw it during
 * the current visit (which must have started after tracking began).
 */
export function recordSighting(
  entry: SeenEntry | undefined,
  price: number | undefined,
  now: number,
  visitStart: number,
  trackingSince: number,
): { entry: SeenEntry; sighting: Sighting } {
  const next: SeenEntry = entry ? { ...entry, last: now } : { first: visitStart > trackingSince ? now : 0, last: now };
  if (price !== undefined) {
    if (next.price !== undefined && price < next.price) {
      next.was = Math.max(next.was ?? 0, next.price);
      next.droppedAt = now;
    } else if (next.was !== undefined && price >= next.was) {
      delete next.was;
      delete next.droppedAt;
    }
    next.price = price;
  }
  const recentDrop = next.was !== undefined && next.droppedAt !== undefined && now - next.droppedAt < DROP_DAYS * DAY;
  return {
    entry: next,
    sighting: {
      isNew: next.first !== 0 && next.first >= visitStart && visitStart > trackingSince,
      was: recentDrop ? next.was : undefined,
    },
  };
}

/** Start of the current visit in this tab, kept in sessionStorage. */
export function visitStart(now = Date.now(), storage: Storage = sessionStorage): number {
  const KEY = 'mpf-visit';
  let visit: { start: number; active: number } | undefined;
  try {
    visit = JSON.parse(storage.getItem(KEY) ?? 'null') ?? undefined;
  } catch {
    // Start a new visit.
  }
  if (!visit || now - visit.active > VISIT_GAP) visit = { start: now, active: now };
  visit.active = now;
  storage.setItem(KEY, JSON.stringify(visit));
  return visit.start;
}

interface Stored {
  trackingSince: number;
  items: Record<string, SeenEntry>;
}

/** The seen-listings history in storage.local, merged with other tabs on every save. */
export class ListingHistory {
  private items: Record<string, SeenEntry> = {};
  private trackingSince = 0;
  private readonly changed = new Set<string>();
  private timer: ReturnType<typeof setTimeout> | undefined;
  /** Start of the current visit (ms). */
  readonly visit = visitStart();
  ready = false;

  async load() {
    const stored = (await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY] as Stored | undefined;
    this.items = stored?.items ?? {};
    // First use: everything on screen now counts as already seen.
    this.trackingSince = stored?.trackingSince ?? Date.now();
    if (!stored) await chrome.storage.local.set({ [STORAGE_KEY]: { trackingSince: this.trackingSince, items: {} } });
    this.ready = true;
  }

  /** What we knew about a listing, without recording a sighting. */
  peek(itemId: string): SeenEntry | undefined {
    return this.items[itemId];
  }

  get size() {
    return Object.keys(this.items).length;
  }

  see(itemId: string, price: number | undefined): Sighting {
    const now = Date.now();
    const before = this.items[itemId];
    const { entry, sighting } = recordSighting(before, price, now, this.visit, this.trackingSince);
    // Saving on every pass would rewrite storage constantly; only real changes count.
    const meaningful = !before || before.price !== entry.price || now - before.last > 60 * 60 * 1000;
    this.items[itemId] = entry;
    if (meaningful) {
      this.changed.add(itemId);
      // A save can fail after the extension was reloaded under an open tab; nothing to do then.
      this.timer ??= setTimeout(() => void this.save().catch(() => {}), SAVE_DELAY);
    }
    return sighting;
  }

  private async save() {
    this.timer = undefined;
    const stored = (await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY] as Stored | undefined;
    const items = { ...(stored?.items ?? {}) };
    for (const id of this.changed) {
      const ours = this.items[id];
      const theirs = items[id];
      items[id] = theirs && theirs.last > ours.last ? theirs : { ...ours, first: theirs ? Math.min(theirs.first, ours.first) : ours.first };
    }
    this.changed.clear();
    const cutoff = Date.now() - HISTORY_DAYS * DAY;
    for (const [id, entry] of Object.entries(items)) if (entry.last < cutoff) delete items[id];
    // Stored entries are the merged truth; keep only our own entries that were not stored.
    this.items = { ...this.items, ...items };
    await chrome.storage.local.set({ [STORAGE_KEY]: { trackingSince: stored?.trackingSince ?? this.trackingSince, items } });
  }
}

/** Number of remembered listings, for the popup. */
export async function historySize(): Promise<number> {
  const stored = (await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY] as Stored | undefined;
  return Object.keys(stored?.items ?? {}).length;
}

/** Forgets everything; the next visit starts tracking afresh. */
export async function clearHistory() {
  await chrome.storage.local.remove(STORAGE_KEY);
}
