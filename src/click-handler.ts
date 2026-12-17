import { LISTING_SELECTOR } from './listings';

/** What a click on one of our elements asks for; content.ts carries it out. */
export interface ClickActions {
  toggleShowAll(): void;
  /** "Meer" / "Minder" on a listing. */
  toggleDetails(li: Element): void;
  /** Open or fold a seller's other ads; key from sellerKey(). */
  toggleSeller(key: string): void;
  /** Click on a city; returns false when routes are switched off, so the site handles the click. */
  openRoute(place: string): boolean;
  hideListing(li: Element): void;
  blockSeller(li: Element): void;
  /** Click on a collapsed "Verborgen · …" row. */
  reveal(li: Element): void;
}

/**
 * Click handler for the capture phase: our elements sit inside the site's links,
 * which must not navigate when one of them is clicked.
 */
export function handleClick(event: Event, actions: ClickActions) {
  const target = event.target as Element | null;
  if (target?.closest('.mpf-summary-toggle')) {
    actions.toggleShowAll();
    return;
  }
  const li = target?.closest(LISTING_SELECTOR);
  if (!target || !li) return;

  const consume = () => {
    event.preventDefault();
    event.stopPropagation();
  };

  if (target.closest('.mpf-more')) {
    consume();
    actions.toggleDetails(li);
    return;
  }
  // Reading or selecting the details must not open the listing.
  if (target.closest('.mpf-details')) {
    consume();
    return;
  }

  const place = target.closest<HTMLElement>('.mpf-city')?.dataset.mpfPlace;
  if (place && actions.openRoute(place)) {
    consume();
    return;
  }

  const seller = target.closest<HTMLElement>('.mpf-group-btn')?.dataset.seller;
  if (seller) {
    consume();
    actions.toggleSeller(seller);
    return;
  }

  if (target.closest('.mpf-hide-btn')) {
    consume();
    actions.hideListing(li);
    return;
  }

  if (target.closest('.mpf-block-btn')) {
    consume();
    actions.blockSeller(li);
    return;
  }

  // A collapsed listing has only its ::before label visible; clicking it shows the listing.
  if (li.classList.contains('mpf-hidden') && target === li) {
    consume();
    actions.reveal(li);
  }
}
