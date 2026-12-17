import { removeExpand, renderExpand } from './details-panel';
import type { Sighting } from './history';
import type { DetailsState } from './listing-details';
import { LOCATION, type Listing } from './listings';
import { formatSellerInfo, type SellerInfo } from './seller-info';
import type { Settings } from './settings';

// Everything we add to a listing. Each function only touches the DOM when something
// changed, because our MutationObserver sees every write.

export interface DecorateOptions {
  settings: Settings;
  /** A hidden listing gets no seller info, warning or "Meer" button. */
  hidden: boolean;
  info?: SellerInfo;
  /** Trust warnings about the seller, e.g. "account van 3 dagen". */
  warnings: string[];
  /** Opened with "Meer"; details holds what was loaded for it. */
  expanded: boolean;
  details?: DetailsState;
}

/** Seller line (info, warning, block and hide buttons), city link and the "Meer" button. */
export function decorate(li: Element, listing: Listing, options: DecorateOptions) {
  const { settings, hidden, info } = options;
  const warnings = !hidden ? options.warnings : [];
  // The warning needs the seller info for context, even when the info is switched off.
  const infoText = info && !hidden && (settings.showSellerInfo || warnings.length) ? formatSellerInfo(info) : '';

  // List view renders each listing three times (desktop, tablet, mobile); only one is visible.
  const nameContainers = li.querySelectorAll('[class*="hz-Listing-seller-name-container"]');
  for (const container of nameContainers) {
    let line = container.nextElementSibling;
    if (!line?.classList.contains('mpf-seller')) {
      line = createSellerLine(li.ownerDocument, false);
      container.after(line);
    }
    fillSellerLine(line, listing.sellerName, infoText, warnings);
  }

  // Photo view has no seller name at all, so the line includes it.
  const card = nameContainers.length ? null : li.querySelector('article');
  if (card) {
    let line = card.querySelector(':scope > .mpf-seller');
    if (!line) {
      line = createSellerLine(li.ownerDocument, true);
      card.append(line);
    }
    fillSellerLine(line, listing.sellerName, infoText, warnings);
  }

  if (listing.place) markCity(li, listing.place);

  if (settings.expandableListings && listing.url && !hidden) renderExpand(li, options.expanded, options.details);
  else removeExpand(li);
}

const euro = (cents: number) =>
  new Intl.NumberFormat('nl-NL', { style: 'currency', currency: 'EUR', minimumFractionDigits: cents % 100 ? 2 : 0 }).format(cents / 100);

const PRICE_ELEMENTS = 'h5[class*="hz-Listing-price"], article .hz-Title--title5';

/** "Nieuw" and "was € 450" next to the price; faded when seen on an earlier visit. */
export function markHistory(li: HTMLElement, sighting: Sighting | undefined, price: number | undefined, settings: Settings) {
  const isNew = !!sighting?.isNew && settings.markNewListings;
  const was = settings.showPriceDrops ? sighting?.was : undefined;
  // A price drop is worth a look, so it is not faded like other listings seen before.
  li.classList.toggle('mpf-seen', !!sighting && !sighting.isNew && was === undefined);

  const doc = li.ownerDocument;
  const key = `${isNew}:${was ?? ''}`;
  for (const priceEl of li.querySelectorAll(PRICE_ELEMENTS)) {
    let badges = priceEl.nextElementSibling as HTMLElement | null;
    if (!badges?.classList.contains('mpf-badges')) {
      if (!isNew && was === undefined) continue;
      badges = Object.assign(doc.createElement('span'), { className: 'mpf-badges' });
      priceEl.after(badges);
    }
    if (badges.dataset.key === key) continue;
    badges.dataset.key = key;
    const parts: HTMLElement[] = [];
    if (isNew) parts.push(Object.assign(doc.createElement('span'), { className: 'mpf-badge mpf-badge-new', textContent: 'Nieuw' }));
    if (was !== undefined) {
      const drop = Object.assign(doc.createElement('span'), { className: 'mpf-badge mpf-badge-drop', textContent: `↓ was ${euro(was)}` });
      if (price !== undefined) drop.title = `${euro(was - price)} goedkoper dan toen je deze advertentie eerder zag`;
      parts.push(drop);
    }
    badges.replaceChildren(...parts);
  }
}

/** "▾ 3 meer van deze verkoper" under the seller line of a group's first listing. */
export function renderGroupToggle(li: HTMLElement, seller: string | undefined, extra: number | undefined, open: boolean) {
  const key = extra ? `${extra}:${open}` : '';
  for (const line of li.querySelectorAll('.mpf-seller')) {
    let toggle = line.nextElementSibling as HTMLElement | null;
    if (!toggle?.classList.contains('mpf-group')) {
      if (!extra) continue;
      toggle = Object.assign(li.ownerDocument.createElement('div'), { className: 'mpf-group' });
      line.after(toggle);
    }
    if (!extra) {
      toggle.remove();
      continue;
    }
    if (toggle.dataset.key === key) continue;
    toggle.dataset.key = key;
    const button = Object.assign(li.ownerDocument.createElement('button'), {
      type: 'button',
      className: 'mpf-group-btn',
      textContent: open ? `▴ ${extra} meer van deze verkoper inklappen` : `▾ ${extra} meer van deze verkoper`,
      title: open ? 'De andere advertenties van deze verkoper weer wegvouwen' : 'De andere advertenties van deze verkoper op deze pagina tonen',
    });
    button.dataset.seller = seller;
    toggle.replaceChildren(button);
  }
}

/** Marks the city label(s) so a click opens a route (see the click handler). */
function markCity(li: Element, place: string) {
  let labels = [...li.querySelectorAll<HTMLElement>(LOCATION)];
  if (!labels.length) {
    // Photo view: an unmarked element holding just the city name.
    const city = place.split(',')[0].trim();
    labels = [...li.querySelectorAll<HTMLElement>('article span, article div')].filter(
      (el) => el.childElementCount === 0 && el.textContent?.trim() === city,
    );
  }
  for (const label of labels) {
    if (label.dataset.mpfPlace === place) continue;
    label.classList.add('mpf-city');
    label.dataset.mpfPlace = place;
    label.title = `Route naar ${place} in Google Maps`;
  }
}

function createSellerLine(doc: Document, withName: boolean): Element {
  const line = doc.createElement('div');
  line.className = 'mpf-seller';
  if (withName) line.append(Object.assign(doc.createElement('span'), { className: 'mpf-seller-name' }));
  line.append(Object.assign(doc.createElement('span'), { className: 'mpf-seller-info' }));
  const block = Object.assign(doc.createElement('button'), {
    type: 'button',
    className: 'mpf-block-btn',
    title: 'Verkoper blokkeren',
    textContent: '🚫',
  });
  const hide = Object.assign(doc.createElement('button'), {
    type: 'button',
    className: 'mpf-hide-btn',
    title: 'Alleen deze advertentie verbergen',
    textContent: '✕',
  });
  line.append(block, hide);
  return line;
}

function fillSellerLine(line: Element, name: string, infoText: string, warnings: string[]) {
  const setText = (el: Element | null, value: string) => {
    if (el && el.textContent !== value) el.textContent = value;
  };
  setText(line.querySelector('.mpf-seller-name'), name);
  const info = line.querySelector<HTMLElement>('.mpf-seller-info');
  setText(info, warnings.length ? `⚠ ${infoText}` : infoText);
  const title = warnings.length
    ? `Let op: ${warnings.join(' en ')}. Betaal niet vooruit en spreek liever af om te ruilen of op te halen.`
    : '';
  if (info && info.title !== title) info.title = title;
  if (line.classList.contains('mpf-seller-warn') !== warnings.length > 0) line.classList.toggle('mpf-seller-warn', warnings.length > 0);
}
