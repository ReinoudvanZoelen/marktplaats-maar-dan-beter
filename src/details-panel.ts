import { type DetailsState, formatFacts } from './listing-details';

const DESCRIPTION = '[class*="hz-Listing-description-new"]';

const el = <K extends keyof HTMLElementTagNameMap>(tag: K, className: string, text?: string) => {
  const node = document.createElement(tag);
  node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
};

function detailsContent(state: DetailsState): Node[] {
  if (state.status === 'loading') return [el('div', 'mpf-details-muted', 'Laden…')];
  if (state.status === 'error') {
    return [el('div', 'mpf-details-muted', 'Kon de advertentie niet laden. Klik nog eens op "Meer" om het opnieuw te proberen.')];
  }
  const { details } = state;
  const nodes: Node[] = [el('div', 'mpf-details-text', details.description || '(geen beschrijving)')];
  const facts = formatFacts(details);
  if (facts) nodes.push(el('div', 'mpf-details-facts', facts));
  if (details.attributes.length) {
    const list = el('dl', 'mpf-details-attributes');
    for (const [label, value] of details.attributes) list.append(el('dt', '', label), el('dd', '', value));
    nodes.push(list);
  }
  return nodes;
}

/**
 * Keeps a "Meer" button, and when expanded the loaded details, after the description
 * (list view; each of its three renderings) or after our seller line (photo view).
 */
export function renderExpand(li: Element, expanded: boolean, state: DetailsState | undefined) {
  li.classList.toggle('mpf-expanded', expanded);
  let anchors = [...li.querySelectorAll(DESCRIPTION)];
  if (!anchors.length) anchors = [...li.querySelectorAll('article > .mpf-seller')];

  const key = `${expanded}:${state?.status ?? ''}`;
  for (const anchor of anchors) {
    let box = anchor.nextElementSibling as HTMLElement | null;
    if (!box?.classList.contains('mpf-expand')) {
      box = el('div', 'mpf-expand');
      anchor.after(box);
    }
    if (box.dataset.key === key) continue;
    box.dataset.key = key;

    const button = el('button', 'mpf-more', expanded ? 'Minder ▴' : 'Meer ▾');
    button.type = 'button';
    button.title = expanded ? 'Inklappen' : 'Volledige beschrijving, kenmerken en biedingen laden';
    if (expanded && state) {
      const details = el('div', 'mpf-details');
      details.append(...detailsContent(state));
      box.replaceChildren(details, button);
    } else {
      box.replaceChildren(button);
    }
  }
}

/** Removes the button and panel, e.g. when the setting is turned off. */
export function removeExpand(li: Element) {
  li.classList.remove('mpf-expanded');
  for (const box of li.querySelectorAll('.mpf-expand')) box.remove();
}
