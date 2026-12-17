import { type CategoryEntry, matchCategories } from './category-index';

const INPUT = 'input.hz-Header-Autocomplete-input';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) => {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

/** Keeps the postcode and distance of the current search ("#postcode:5283ZB|distanceMeters:10000"). */
function locationHash(): string {
  const kept = location.hash
    .replace(/^#/, '')
    .split('|')
    .filter((part) => /^(postcode|distanceMeters):/.test(part));
  return kept.length ? `#${kept.join('|')}` : '';
}

function suggestionItem(entry: CategoryEntry): HTMLLIElement {
  const li = el('li', 'hz-Nav-pill hz-Nav-pill--horizontal mpf-cat-suggestion');
  li.setAttribute('role', 'option');
  const link = el('a', 'hz-Link hz-Link--block');
  link.href = entry.url + locationHash();
  const body = el('div', 'hz-MultilineAttribute');
  const icon = el('i', `hz-Icon hz-SvgIcon hz-SvgIcon${entry.l1Id} mpf-cat-suggestion-icon`);
  icon.setAttribute('aria-hidden', 'true');
  const text = el('div', 'hz-MultilineAttribute-wrapQuery');
  text.append(el('p', 'hz-MultilineAttribute-title', entry.name));
  text.append(el('p', 'hz-MultilineAttribute-description', entry.parentName ? `Categorie in ${entry.parentName}` : 'Hoofdcategorie'));
  body.append(icon, text);
  link.append(body);
  li.append(link);
  return li;
}

/**
 * Puts matching categories above the site's own search suggestions, as links to the
 * category page. Rebuilt only when the query changes.
 */
export function renderCategorySuggestions(entries: CategoryEntry[] | undefined, enabled: boolean) {
  const input = document.querySelector<HTMLInputElement>(INPUT);
  const list = input?.parentElement?.querySelector<HTMLUListElement>('ul.hz-Nav-dropdown-menu');
  if (!list) return;
  const ours = [...list.querySelectorAll<HTMLElement>(':scope > .mpf-cat-title, :scope > .mpf-cat-suggestion')];
  const matches = enabled && entries ? matchCategories(entries, input!.value) : [];
  if (!matches.length) {
    for (const node of ours) node.remove();
    return;
  }

  const key = `${input!.value}|${location.hash}`;
  const title = ours[0]?.classList.contains('mpf-cat-title') ? ours[0] : undefined;
  if (title?.dataset.key === key && list.firstElementChild === title) return;

  for (const node of ours) node.remove();
  const heading = el('li', 'hz-Nav-pill hz-Nav-pill--horizontal mpf-cat-title');
  heading.dataset.key = key;
  heading.setAttribute('role', 'presentation');
  const headingBox = el('div', 'hz-Nav-dropdown-menu-titleWithoutLink');
  headingBox.append(el('div', 'hz-Nav-dropdown-menu-titleWithoutLink-title', 'Categorieën'));
  heading.append(headingBox);
  list.prepend(heading, ...matches.map(suggestionItem));
}

/** Whether the event happened in the search box, so the category list can be loaded. */
export const isSearchInput = (target: EventTarget | null) => target instanceof Element && target.matches(INPUT);
