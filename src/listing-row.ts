import { PRICE_KINDS } from './listings';

// Builds a search result row from the site's search data, for pages the site's HTML can't give
// (filters after the #). One of the site's own rows serves as the template; a row holds the same
// parts three times (desktop, tablet, phone) under the same class names, so each is filled in all.

type Json = Record<string, unknown>;

const PRIORITY: Record<string, string> = { TOPADVERTENTIE: 'Topadvertentie', DAGTOPPER: 'Dagtopper' };

/** A clean copy of a plain row of the site's list, or null when there is none to copy. */
export function pickTemplate(siteList: Element): HTMLElement | null {
  const rows = [...siteList.querySelectorAll<HTMLElement>(':scope > li.hz-Listing')].filter(
    (li) => li.querySelector('a[href*="/v/"]') && li.querySelector('img') && li.querySelector('[class*="hz-Listing-title-new"]'),
  );
  const plain = rows.find((li) => !li.querySelector('.hz-Listing-seller-external-link') && !text(li, '[class*="hz-Listing-priority-new"]'));
  const row = plain ?? rows[0];
  if (!row) return null;
  const copy = row.cloneNode(true) as HTMLElement;
  // Take out what this extension added.
  copy.querySelectorAll('[class*="mpf-"]').forEach((el) => {
    if ([...el.classList].every((c) => c.startsWith('mpf-'))) el.remove();
  });
  for (const el of [copy, ...copy.querySelectorAll<HTMLElement>('*')]) {
    [...el.classList].filter((c) => c.startsWith('mpf-')).forEach((c) => el.classList.remove(c));
    [...el.attributes].filter((a) => a.name.startsWith('data-mpf')).forEach((a) => el.removeAttribute(a.name));
  }
  return copy;
}

const text = (root: Element, selector: string) => root.querySelector(selector)?.textContent?.trim() ?? '';

/** The price as the site writes it: "€ 1.250,00", or "Bieden" and the like. */
export function priceText(listing: Json): string {
  const info = (listing.priceInfo ?? {}) as Json;
  const type = String(info.priceType ?? '');
  if (listing.reserved === true) return PRICE_KINDS.RESERVED;
  if (PRICE_KINDS[type]) return PRICE_KINDS[type];
  if (type === 'EXCHANGE') return 'Ruilen';
  const cents = Number(info.priceCents ?? 0);
  const euros = (cents / 100).toLocaleString('nl-NL', { minimumFractionDigits: 2, maximumFractionDigits: 2 });
  return `€ ${euros}`;
}

function imageOf(listing: Json): string | undefined {
  const picture = (listing.pictures as Json[] | undefined)?.[0];
  const url = picture?.largeUrl ?? picture?.mediumUrl ?? (listing.imageUrls as string[] | undefined)?.[0];
  if (typeof url !== 'string') return undefined;
  return url.startsWith('//') ? `https:${url}` : url;
}

const values = (list: unknown) => ((list as Json[] | undefined) ?? []).map((a) => String(a.value ?? '')).filter(Boolean);

/** Puts one copy of the first child per value, with that value as its text. */
function fillList(container: Element, items: string[]) {
  const sample = container.firstElementChild;
  if (!sample) return;
  container.replaceChildren(
    ...items.map((value) => {
      const item = sample.cloneNode(true) as Element;
      const leaf = [...item.querySelectorAll('*')].reverse().find((el) => !el.children.length) ?? item;
      leaf.textContent = `${value} `;
      return item;
    }),
  );
}

function setAll(row: Element, selector: string, value: string) {
  row.querySelectorAll(selector).forEach((el) => {
    // The priority label keeps its inner span.
    const target = el.children.length === 1 && !el.firstElementChild!.children.length ? el.firstElementChild! : el;
    target.textContent = value;
  });
}

export function buildRow(template: HTMLElement, listing: Json): HTMLElement | null {
  const url = typeof listing.vipUrl === 'string' ? listing.vipUrl : undefined;
  if (!url) return null;
  const row = template.cloneNode(true) as HTMLElement;
  const title = String(listing.title ?? '');
  const seller = (listing.sellerInformation ?? {}) as Json;
  const location = (listing.location ?? {}) as Json;

  row.querySelectorAll('a[href*="/v/"]').forEach((a) => {
    a.setAttribute('href', url);
    a.removeAttribute('data-tracking');
  });

  // One photo, like the site's own rows before they are hovered.
  row.querySelectorAll('.hz-imageContainer').forEach((box) => [...box.children].slice(1).forEach((el) => el.remove()));
  const image = imageOf(listing);
  row.querySelectorAll('img').forEach((img) => {
    if (image) {
      img.setAttribute('src', image);
      img.setAttribute('data-src', image);
    } else img.remove();
    img.removeAttribute('srcset');
    img.setAttribute('alt', title);
    img.setAttribute('title', title);
  });

  setAll(row, '[class*="hz-Listing-title-new"]', title);
  setAll(row, '[class*="hz-Listing-description-new"]', String(listing.categorySpecificDescription ?? listing.description ?? ''));
  setAll(row, '[class*="hz-Listing-price__"]', priceText(listing));
  setAll(row, '[class*="hz-Listing-date"]', String(listing.date ?? ''));
  setAll(row, '[class*="hz-Listing-priority-new"]', PRIORITY[String(listing.priorityProduct)] ?? ' ');
  setAll(row, '.hz-Listing-seller-name-new', String(seller.sellerName ?? ''));
  setAll(row, '[data-testid="location-label"]', String(location.cityName ?? ''));
  // Only there when the search has a postcode.
  const meters = Number(location.distanceMeters);
  if (meters > 0) setAll(row, '[class*="hz-Listing-location-distance"]', `${Math.max(1, Math.round(meters / 1000))} km`);
  else row.querySelectorAll('[class*="hz-Listing-location-distance"]').forEach((el) => el.remove());
  if (seller.isVerified !== true) row.querySelectorAll('.hz-SvgIconCheckmarkCircle').forEach((el) => el.remove());

  row.querySelectorAll('.hz-attributes').forEach((el) => fillList(el, values(listing.attributes)));
  row.querySelectorAll('.hz-Listing-extended-attributes-mweb').forEach((el) => fillList(el, values(listing.extendedAttributes)));
  return row;
}
