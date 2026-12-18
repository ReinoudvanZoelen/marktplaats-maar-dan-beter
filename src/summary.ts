import type { Stats } from './messages';
import type { Settings } from './settings';

/** Page clean-ups that apply everywhere, as named in the summary. */
function pageCleanups(settings: Settings): string[] {
  const names: string[] = [];
  if (settings.hideBanners) names.push('reclame');
  if (settings.hideOtherSellerBlocks) names.push('"Ook van deze adverteerder"');
  if (settings.hideHeaderLinks) names.push('links bovenaan');
  if (settings.hideFooter) names.push('footer');
  return names;
}

export interface SummaryState {
  stats: Stats;
  settings: Settings;
  /** Hidden listings are shown anyway (the summary's button). */
  showingAll: boolean;
}

/**
 * Keeps a summary of what the extension hid right under the "Verfijn resultaten"
 * header of the search filters. Rewrites it only when its content changes.
 */
export function renderSummary(state: SummaryState) {
  const filters = document.querySelector('.hz-Filters');
  const header = filters?.querySelector(':scope > .hz-RowHeader');
  let box = filters?.querySelector<HTMLElement>(':scope > .mpf-summary') ?? null;
  if (!filters || !header || !state.settings.enabled || !state.settings.showSummary) {
    box?.remove();
    return;
  }
  if (!box) {
    box = document.createElement('div');
    box.className = 'mpf-summary';
  }
  if (header.nextElementSibling !== box) header.after(box);

  const { stats, settings, showingAll } = state;
  const key = JSON.stringify([stats, showingAll, pageCleanups(settings)]);
  if (box.dataset.key === key) return;
  box.dataset.key = key;

  const title = Object.assign(document.createElement('div'), { className: 'mpf-summary-title', textContent: 'Marktplaats maar dan beter' });
  const total = document.createElement('div');
  total.textContent = stats.hidden
    ? `${stats.hidden} van ${stats.total} advertenties verborgen`
    : `Niets verborgen op deze pagina (${stats.total} advertenties)`;
  const parts: Node[] = [title, total];
  const history = [
    stats.newCount ? `${stats.newCount} nieuw sinds je vorige bezoek` : '',
    stats.priceDrops ? `${stats.priceDrops} in prijs verlaagd` : '',
  ].filter(Boolean);
  if (history.length) parts.push(Object.assign(document.createElement('div'), { className: 'mpf-summary-history', textContent: history.join(' · ') }));

  const reasons = Object.entries(stats.reasons).sort((a, b) => b[1] - a[1]);
  if (reasons.length) {
    const list = document.createElement('ul');
    for (const [reason, count] of reasons) {
      const item = document.createElement('li');
      item.append(Object.assign(document.createElement('span'), { textContent: reason }));
      item.append(Object.assign(document.createElement('span'), { className: 'mpf-summary-count', textContent: String(count) }));
      list.append(item);
    }
    parts.push(list);
  }

  const cleanups = pageCleanups(settings);
  if (cleanups.length) {
    parts.push(Object.assign(document.createElement('div'), {
      className: 'mpf-summary-muted',
      textContent: `Ook weggehaald: ${cleanups.join(', ')}.`,
    }));
  }

  if (stats.hidden) {
    const button = document.createElement('button');
    button.type = 'button';
    button.className = 'mpf-summary-toggle';
    button.textContent = showingAll ? 'Verborgen advertenties weer verbergen' : 'Verborgen advertenties tonen';
    parts.push(button);
  }
  box.replaceChildren(...parts);
}
