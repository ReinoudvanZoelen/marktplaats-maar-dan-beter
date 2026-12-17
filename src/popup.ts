import { clearHiddenListings, hiddenListingCount } from './hidden-listings';
import { clearHistory, historySize } from './history';
import type { Stats, StatsRequest } from './messages';
import { loadSettings, saveSettings, type Settings } from './settings';

let settings: Settings;

function bindSettingInputs() {
  for (const input of document.querySelectorAll<HTMLInputElement | HTMLSelectElement>('[data-setting]')) {
    const key = input.dataset.setting as keyof Settings;
    if (input instanceof HTMLInputElement && input.type === 'checkbox') {
      input.checked = settings[key] as boolean;
      input.addEventListener('change', () => void saveSettings({ [key]: input.checked }));
    } else if (input instanceof HTMLInputElement && input.type === 'number') {
      input.value = String(settings[key]);
      input.addEventListener('change', () => {
        const value = Math.max(0, Math.round(Number(input.value) || 0));
        input.value = String(value);
        void saveSettings({ [key]: value });
      });
    } else {
      input.value = String(settings[key]);
      input.addEventListener('change', () => void saveSettings({ [key]: input.value }));
    }
  }
}

function bindPriceKinds() {
  const boxes = [...document.querySelectorAll<HTMLInputElement>('[data-price-kind]')];
  for (const box of boxes) {
    box.checked = settings.hiddenPriceKinds.includes(box.dataset.priceKind!);
    box.addEventListener('change', () => {
      const hiddenPriceKinds = boxes.filter((b) => b.checked).map((b) => b.dataset.priceKind!);
      void saveSettings({ hiddenPriceKinds });
    });
  }
}

function bindKeywords() {
  const textarea = document.getElementById('keywords') as HTMLTextAreaElement;
  textarea.value = settings.blockedKeywords.join('\n');
  let timer: number | undefined;
  textarea.addEventListener('input', () => {
    clearTimeout(timer);
    timer = window.setTimeout(() => {
      const blockedKeywords = textarea.value
        .split('\n')
        .map((k) => k.trim())
        .filter(Boolean);
      void saveSettings({ blockedKeywords });
    }, 400);
  });
}

function renderSellers() {
  const list = document.getElementById('sellers')!;
  document.getElementById('seller-count')!.textContent = `(${settings.blockedSellers.length})`;
  list.replaceChildren(
    ...settings.blockedSellers
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name, 'nl'))
      .map((seller) => {
        const li = document.createElement('li');
        const name = document.createElement('span');
        name.textContent = seller.name;
        const remove = document.createElement('button');
        remove.textContent = 'Deblokkeren';
        remove.addEventListener('click', async () => {
          settings.blockedSellers = settings.blockedSellers.filter((s) => s !== seller);
          await saveSettings({ blockedSellers: settings.blockedSellers });
          renderSellers();
        });
        li.append(name, remove);
        return li;
      }),
  );
}

async function showHiddenListings() {
  const count = await hiddenListingCount();
  const text = document.getElementById('hidden-listings')!;
  const button = document.getElementById('clear-hidden-listings')!;
  text.textContent = count
    ? `${count} ${count === 1 ? 'advertentie' : 'advertenties'} zelf verborgen met ✕.`
    : 'Verberg één advertentie met ✕ naast de verkoper.';
  button.hidden = !count;
  button.onclick = async () => {
    await clearHiddenListings();
    await showHiddenListings();
  };
}

async function showHistory() {
  const size = await historySize();
  document.getElementById('history-size')!.textContent =
    size ? `${size} advertenties onthouden (90 dagen).` : 'Nog niets onthouden.';
}

function bindClearHistory() {
  document.getElementById('clear-history')!.addEventListener('click', async () => {
    await clearHistory();
    document.getElementById('history-size')!.textContent = 'Gewist. Herlaad open Marktplaats-tabbladen.';
  });
}

async function showStats() {
  const el = document.getElementById('stats')!;
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  if (!tab?.id || !tab.url?.startsWith('https://www.marktplaats.nl/')) {
    el.textContent = 'Open een zoekpagina op marktplaats.nl.';
    return;
  }
  try {
    const stats: Stats = await chrome.tabs.sendMessage(tab.id, { type: 'getStats' } satisfies StatsRequest);
    const details = Object.entries(stats.reasons)
      .map(([reason, count]) => `${count}× ${reason}`)
      .join(', ');
    const extra = [
      stats.newCount ? `${stats.newCount} nieuw` : '',
      stats.priceDrops ? `${stats.priceDrops} in prijs verlaagd` : '',
    ].filter(Boolean);
    el.textContent =
      `${stats.hidden} van ${stats.total} resultaten verborgen${details ? `: ${details}` : ''}.` +
      (extra.length ? ` ${extra.join(', ')}.` : '');
  } catch {
    el.textContent = 'Herlaad de pagina om het filter te activeren.';
  }
}

void (async () => {
  settings = await loadSettings();
  bindSettingInputs();
  bindPriceKinds();
  bindKeywords();
  renderSellers();
  bindClearHistory();
  await Promise.all([showStats(), showHistory(), showHiddenListings()]);
})();
