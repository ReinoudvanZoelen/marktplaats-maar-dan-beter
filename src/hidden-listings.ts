/** Listings the user hid one by one with the ✕ button, kept in storage.local. */
interface HiddenEntry {
  title: string;
  at: number;
}

const STORAGE_KEY = 'hiddenListings:v1';
/** Listings rarely stay online this long; forgetting them keeps storage small. */
const KEEP_DAYS = 180;
const DAY = 24 * 60 * 60 * 1000;

type Stored = Record<string, HiddenEntry>;

async function read(): Promise<Stored> {
  return ((await chrome.storage.local.get(STORAGE_KEY))[STORAGE_KEY] as Stored | undefined) ?? {};
}

export class HiddenListings {
  private items: Stored = {};

  /** Loads the list and keeps it current when another tab changes it. */
  async load(onChange: () => void) {
    this.items = await read();
    const cutoff = Date.now() - KEEP_DAYS * DAY;
    const expired = Object.keys(this.items).filter((id) => this.items[id].at < cutoff);
    if (expired.length) {
      for (const id of expired) delete this.items[id];
      await chrome.storage.local.set({ [STORAGE_KEY]: this.items });
    }
    chrome.storage.onChanged.addListener((changes, area) => {
      if (area !== 'local' || !(STORAGE_KEY in changes)) return;
      this.items = (changes[STORAGE_KEY].newValue as Stored | undefined) ?? {};
      onChange();
    });
    onChange();
  }

  has(itemId: string | undefined): boolean {
    return itemId !== undefined && itemId in this.items;
  }

  async add(itemId: string, title: string) {
    this.items = { ...(await read()), [itemId]: { title, at: Date.now() } };
    await chrome.storage.local.set({ [STORAGE_KEY]: this.items });
  }

  async remove(itemId: string) {
    const items = await read();
    delete items[itemId];
    this.items = items;
    await chrome.storage.local.set({ [STORAGE_KEY]: items });
  }
}

/** For the popup. */
export async function hiddenListingCount(): Promise<number> {
  return Object.keys(await read()).length;
}

export async function clearHiddenListings() {
  await chrome.storage.local.remove(STORAGE_KEY);
}
