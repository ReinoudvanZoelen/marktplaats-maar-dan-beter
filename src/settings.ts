export interface BlockedSeller {
  /** Marktplaats seller id; missing when the seller was blocked before its id was known. */
  id?: number;
  name: string;
}

import type { TrustMode } from './seller-trust';

export type HiddenStyle = 'remove' | 'collapse';

export interface Settings {
  enabled: boolean;
  /** "Topadvertentie": paid slots shown above the results. */
  hideTopAds: boolean;
  /** "Dagtopper": listings that paid to be bumped to the top of the list. */
  hideDagtoppers: boolean;
  /** Admarkt: paid ads from (web)shops, item ids starting with "a". */
  hideAdmarkt: boolean;
  /** Sellers that show a link to their own website. */
  hideWebsiteSellers: boolean;
  /** Fold a seller's extra ads on a page under its first one. */
  collapseSellerListings: boolean;
  /** "Ook van deze adverteerder" strips under a listing. */
  hideOtherSellerBlocks: boolean;
  hideBanners: boolean;
  /** The help/terms/safety links at the top of every page. */
  hideHeaderLinks: boolean;
  /** Site footer, footer category links, suggested searches, place tiles and the banner above them. */
  hideFooter: boolean;
  /** Show a summary of what was hidden above the search filters. */
  showSummary: boolean;
  /** A "Meer" button per listing that loads the full description, specs and bids. */
  expandableListings: boolean;
  /** On a listing's own page: bids, shipping, statistics and seller actions near the price. */
  itemPagePanel: boolean;
  /** On a listing's own page: the whole description, without the "Lees meer" button. */
  fullDescription: boolean;
  /** On a listing's own page: title on top, then the photos at full width, then the rest. */
  largePhotos: boolean;
  /** On a listing's own page: one seller block (on the right) and a full-width map. */
  tidySeller: boolean;
  /** PRICE_KINDS keys (listings.ts) to hide, e.g. "Bieden" or "Zie omschrijving". */
  hiddenPriceKinds: string[];
  /** "Nieuw" on listings first seen during this visit. */
  markNewListings: boolean;
  /** Fade listings seen on an earlier visit. */
  dimSeenListings: boolean;
  /** "was € 450" on listings whose price went down since we saw them. */
  showPriceDrops: boolean;
  /** Matching categories above the search suggestions. */
  categorySuggestions: boolean;
  /** Show the category menus in groups (Vervoer, Wonen en tuin, ...). */
  groupCategories: boolean;
  /** Clicking the city opens a Google Maps route to it. */
  cityRoutes: boolean;
  /** Route start; empty lets Google Maps use the current location. */
  routeOrigin: string;
  /** Go to the next page automatically when every result on a page is hidden. */
  skipEmptyPages: boolean;
  /** Load the next page's results below the list while scrolling, instead of page buttons. */
  infiniteScroll: boolean;
  compactLayout: boolean;
  /** Warn about, or hide, sellers with a new account or no reviews. */
  sellerTrust: TrustMode;
  trustNoReviews: boolean;
  /** Accounts younger than this many months count as new; 0 turns the check off. */
  trustMinAccountMonths: number;
  /** Years active, rating and number of reviews next to the seller name. */
  showSellerInfo: boolean;
  hiddenStyle: HiddenStyle;
  blockedSellers: BlockedSeller[];
  blockedKeywords: string[];
}

export const DEFAULT_SETTINGS: Settings = {
  enabled: true,
  hideTopAds: true,
  hideDagtoppers: false,
  hideAdmarkt: true,
  hideWebsiteSellers: false,
  hideOtherSellerBlocks: true,
  collapseSellerListings: true,
  hideBanners: true,
  hideHeaderLinks: true,
  hideFooter: true,
  showSummary: true,
  expandableListings: true,
  itemPagePanel: true,
  fullDescription: true,
  largePhotos: true,
  tidySeller: true,
  hiddenPriceKinds: [],
  groupCategories: true,
  categorySuggestions: true,
  markNewListings: true,
  dimSeenListings: false,
  showPriceDrops: true,
  cityRoutes: true,
  routeOrigin: '',
  skipEmptyPages: true,
  infiniteScroll: true,
  compactLayout: false,
  showSellerInfo: true,
  sellerTrust: 'flag',
  trustNoReviews: false,
  trustMinAccountMonths: 6,
  hiddenStyle: 'collapse',
  blockedSellers: [],
  blockedKeywords: [],
};

/** Settings that are the user's own lists and choices, which a preset leaves alone. */
const PERSONAL = ['enabled', 'blockedSellers', 'blockedKeywords', 'routeOrigin'] as const;
type Personal = (typeof PERSONAL)[number];
export type PresetSettings = Omit<Settings, Personal>;

const featuresOf = (settings: Settings): PresetSettings => {
  const copy: Partial<Settings> = { ...settings };
  for (const key of PERSONAL) delete copy[key];
  return copy as PresetSettings;
};

export interface Preset {
  id: 'light' | 'standard' | 'full';
  title: string;
  hint: string;
  settings: PresetSettings;
}

const STANDARD = featuresOf(DEFAULT_SETTINGS);

/** From a few fixes to everything, in that order. */
export const PRESETS: Preset[] = [
  {
    id: 'light',
    title: 'Licht',
    hint: 'Alleen de grootste ergernissen weg: topadvertenties, webwinkels en reclame. De site ziet er verder uit zoals je gewend bent.',
    settings: {
      ...STANDARD,
      hideTopAds: true,
      hideAdmarkt: true,
      hideBanners: true,
      hideOtherSellerBlocks: true,
      fullDescription: true,
      hideDagtoppers: false,
      hideWebsiteSellers: false,
      collapseSellerListings: false,
      hideHeaderLinks: false,
      hideFooter: false,
      showSummary: false,
      expandableListings: false,
      itemPagePanel: false,
      largePhotos: false,
      tidySeller: false,
      hiddenPriceKinds: [],
      markNewListings: false,
      dimSeenListings: false,
      showPriceDrops: false,
      categorySuggestions: false,
      groupCategories: false,
      cityRoutes: false,
      skipEmptyPages: false,
      infiniteScroll: false,
      compactLayout: false,
      sellerTrust: 'off',
      trustNoReviews: false,
      showSellerInfo: false,
      hiddenStyle: 'remove',
    },
  },
  {
    id: 'standard',
    title: 'Standaard',
    hint: 'Wat de extensie na installeren doet: reclame weg, extra informatie bij advertenties en verkopers, en een rustigere advertentiepagina.',
    settings: STANDARD,
  },
  {
    id: 'full',
    title: 'Alles',
    hint: 'Elke functie aan: ook dagtoppers en verkopers met een eigen website weg, al geziene advertenties vager en een waarschuwing bij verkopers zonder reviews.',
    settings: {
      ...STANDARD,
      hideDagtoppers: true,
      hideWebsiteSellers: true,
      dimSeenListings: true,
      trustNoReviews: true,
    },
  },
];

/** The preset's settings, keeping the user's own lists. */
export function applyPreset(preset: Preset, current: Settings): Settings {
  return { ...current, ...preset.settings };
}

/** The preset these settings match exactly, if any. */
export function matchingPreset(settings: Settings): Preset | undefined {
  const features = JSON.stringify(Object.entries(featuresOf(settings)).sort(([a], [b]) => a.localeCompare(b)));
  return PRESETS.find((p) => JSON.stringify(Object.entries(p.settings).sort(([a], [b]) => a.localeCompare(b))) === features);
}

// storage.sync follows the user across browsers they are signed in to.
export async function loadSettings(): Promise<Settings> {
  const stored = await chrome.storage.sync.get(DEFAULT_SETTINGS as unknown as Record<string, unknown>);
  return { ...DEFAULT_SETTINGS, ...(stored as Partial<Settings>) };
}

export async function saveSettings(patch: Partial<Settings>): Promise<void> {
  await chrome.storage.sync.set(patch);
}

export function onSettingsChanged(callback: (settings: Settings) => void): void {
  chrome.storage.onChanged.addListener((_changes, area) => {
    if (area === 'sync') void loadSettings().then(callback);
  });
}

export const normalizeName = (name: string): string => name.trim().toLocaleLowerCase('nl');

export function addBlockedSeller(list: BlockedSeller[], seller: BlockedSeller): BlockedSeller[] {
  const name = normalizeName(seller.name);
  const rest = list.filter(
    (s) => !(seller.id !== undefined && s.id === seller.id) && normalizeName(s.name) !== name,
  );
  return [...rest, seller];
}
