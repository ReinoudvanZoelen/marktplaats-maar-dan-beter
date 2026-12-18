import { clearHiddenListings, hiddenListingCount } from './hidden-listings';
import { clearHistory, historySize } from './history';
import type { Stats, StatsRequest, StatsUpdate } from './messages';
import { applyPreset, loadSettings, matchingPreset, PRESETS, saveSettings, type Settings } from './settings';

let settings: Settings;

const $ = <T extends HTMLElement = HTMLElement>(id: string) => document.getElementById(id) as T;

function el<K extends keyof HTMLElementTagNameMap>(tag: K, className = '', text?: string) {
  const node = document.createElement(tag);
  if (className) node.className = className;
  if (text !== undefined) node.textContent = text;
  return node;
}

async function save(patch: Partial<Settings>) {
  Object.assign(settings, patch);
  refresh();
  showCurrentPreset();
  await saveSettings(patch);
}

// --- Plain settings: toggles, radio groups, number and text fields ---

function bindSettingInputs() {
  for (const input of document.querySelectorAll<HTMLInputElement>('input[data-setting]')) {
    const key = input.dataset.setting as keyof Settings;
    if (input.type === 'checkbox') {
      input.checked = settings[key] as boolean;
      input.addEventListener('change', () => void save({ [key]: input.checked }));
    } else if (input.type === 'radio') {
      input.checked = settings[key] === input.value;
      input.addEventListener('change', () => input.checked && void save({ [key]: input.value }));
    } else if (input.type === 'number') {
      input.value = String(settings[key]);
      input.addEventListener('change', () => {
        const value = Math.max(0, Math.round(Number(input.value) || 0));
        input.value = String(value);
        void save({ [key]: value });
      });
    } else {
      input.value = String(settings[key]);
      input.addEventListener('change', () => void save({ [key]: input.value }));
    }
  }
}

function bindPriceKinds() {
  const boxes = [...document.querySelectorAll<HTMLInputElement>('[data-price-kind]')];
  for (const box of boxes) {
    box.checked = settings.hiddenPriceKinds.includes(box.dataset.priceKind!);
    box.addEventListener('change', () => {
      void save({ hiddenPriceKinds: boxes.filter((b) => b.checked).map((b) => b.dataset.priceKind!) });
    });
  }
}

/** Dims sub-settings whose parent is off, counts what is on per group, greys out everything when off. */
function refresh() {
  const enabled: Record<string, boolean> = {
    cityRoutes: settings.cityRoutes,
    sellerTrust: settings.sellerTrust !== 'off',
  };
  for (const sub of document.querySelectorAll<HTMLElement>('[data-depends]')) {
    sub.classList.toggle('disabled', !enabled[sub.dataset.depends!]);
  }
  for (const group of document.querySelectorAll<HTMLElement>('.group')) {
    const on = group.querySelectorAll('input.toggle:checked, .chip input:checked').length;
    group.querySelector('.count')!.textContent = on ? `${on} aan` : '';
  }
  document.body.classList.toggle('off', !settings.enabled);
  document.querySelector('.master-label')!.textContent = settings.enabled ? 'Aan' : 'Uit';
}

/** Remembers which groups the user opened, for the next time the popup opens. */
function bindGroups() {
  const key = 'mpf-open-groups';
  const stored = localStorage.getItem(key);
  const open = new Set<string>(stored ? JSON.parse(stored) : ['filters']);
  for (const group of document.querySelectorAll<HTMLDetailsElement>('.group')) {
    group.open = open.has(group.dataset.group!);
    group.addEventListener('toggle', () => {
      if (group.open) open.add(group.dataset.group!);
      else open.delete(group.dataset.group!);
      localStorage.setItem(key, JSON.stringify([...open]));
    });
  }
}

// --- Lists: blocked words and sellers ---

function removeButton(label: string, onClick: () => void) {
  const button = el('button', '', '✕');
  button.type = 'button';
  button.title = label;
  button.setAttribute('aria-label', label);
  button.addEventListener('click', onClick);
  return button;
}

function renderKeywords() {
  const input = $<HTMLInputElement>('keyword-input');
  const tags = settings.blockedKeywords.map((word) => {
    const tag = el('span', 'tag', word);
    tag.append(
      removeButton(`"${word}" niet meer blokkeren`, () => {
        void save({ blockedKeywords: settings.blockedKeywords.filter((w) => w !== word) }).then(renderKeywords);
      }),
    );
    return tag;
  });
  $('keywords').replaceChildren(...tags, input);
}

function bindKeywords() {
  const box = $('keywords');
  const input = $<HTMLInputElement>('keyword-input');
  const update = (blockedKeywords: string[]) =>
    void save({ blockedKeywords }).then(() => {
      renderKeywords();
      input.focus();
    });
  box.addEventListener('click', (event) => {
    if (event.target === box) input.focus();
  });
  input.addEventListener('keydown', (event) => {
    const word = input.value.trim();
    if ((event.key === 'Enter' || event.key === ',') && word) {
      event.preventDefault();
      input.value = '';
      const lower = word.toLocaleLowerCase('nl');
      if (!settings.blockedKeywords.some((w) => w.toLocaleLowerCase('nl') === lower)) {
        update([...settings.blockedKeywords, word]);
      }
    } else if (event.key === 'Backspace' && !input.value && settings.blockedKeywords.length) {
      update(settings.blockedKeywords.slice(0, -1));
    }
  });
  renderKeywords();
}

function renderSellers() {
  $('seller-count').textContent = String(settings.blockedSellers.length);
  $('sellers').replaceChildren(
    ...settings.blockedSellers
      .slice()
      .sort((a, b) => a.name.localeCompare(b.name, 'nl'))
      .map((seller) => {
        const li = el('li');
        li.append(
          el('span', '', seller.name),
          removeButton(`${seller.name} deblokkeren`, () => {
            void save({ blockedSellers: settings.blockedSellers.filter((s) => s !== seller) }).then(renderSellers);
          }),
        );
        return li;
      }),
  );

  // Two clicks: the first only asks.
  const clear = $('clear-sellers');
  const count = settings.blockedSellers.length;
  clear.hidden = count < 2;
  clear.textContent = 'Alle deblokkeren';
  clear.onclick = () => {
    if (clear.dataset.asking !== '1') {
      clear.dataset.asking = '1';
      clear.textContent = `Klik nogmaals om alle ${count} te deblokkeren`;
      return;
    }
    delete clear.dataset.asking;
    void save({ blockedSellers: [] }).then(renderSellers);
  };
  delete clear.dataset.asking;
}

// --- Stored data: hidden listings and history ---

async function showHiddenListings() {
  const count = await hiddenListingCount();
  const button = $('clear-hidden-listings');
  $('hidden-listings').textContent = count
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
  const button = $('clear-history');
  $('history-size').textContent = size ? `${size} advertenties onthouden, 90 dagen lang.` : 'Nog niets onthouden.';
  button.hidden = !size;
  button.onclick = async () => {
    await clearHistory();
    button.hidden = true;
    $('history-size').textContent = 'Gewist. Herlaad open Marktplaats-tabbladen.';
  };
}

// --- Presets: from a few fixes to everything ---

function showCurrentPreset() {
  const current = matchingPreset(settings);
  $('preset-current').textContent = current ? `Nu: ${current.title}` : 'Nu: aangepast';
}

function bindReset() {
  const start = $('reset');
  const confirm = $('reset-confirm');
  const list = $('presets');
  const current = matchingPreset(settings)?.id ?? 'standard';
  list.replaceChildren(
    ...PRESETS.map((preset) => {
      const option = el('label', 'preset');
      const radio = Object.assign(el('input'), { type: 'radio', name: 'preset', value: preset.id, checked: preset.id === current });
      const text = el('span', 'text');
      text.append(el('span', 'title', preset.title), el('span', 'hint', preset.hint));
      option.append(radio, text);
      return option;
    }),
  );
  showCurrentPreset();

  const show = (asking: boolean) => {
    start.hidden = asking;
    confirm.hidden = !asking;
  };
  start.addEventListener('click', () => {
    show(true);
    list.querySelector<HTMLInputElement>('input:checked')?.focus();
  });
  $('reset-cancel').addEventListener('click', () => show(false));
  $('reset-yes').addEventListener('click', async () => {
    const chosen = PRESETS.find((p) => p.id === list.querySelector<HTMLInputElement>('input:checked')?.value);
    if (!chosen) return;
    await saveSettings(applyPreset(chosen, settings));
    location.reload(); // rebinds every control to the new values
  });
}

// --- Site access: Firefox lets users take it away, after which nothing is filtered ---

const SITE = { origins: ['https://www.marktplaats.nl/*'] };

async function checkSiteAccess() {
  const box = $('access');
  box.hidden = await chrome.permissions.contains(SITE);
  $('grant-access').onclick = async () => {
    // Must run straight from the click: browsers only show the prompt for a user action.
    if (await chrome.permissions.request(SITE)) {
      box.hidden = true;
      $('stats').replaceChildren(el('p', 'stats-empty', 'Toegang gegeven. Herlaad het Marktplaats-tabblad.'));
    }
  };
}

// --- What the filter did on the current tab ---

/** The tab the statistics are about: the active tab of this sidebar's window. */
let statsTabId: number | undefined;

async function showStats() {
  const box = $('stats');
  const message = (text: string) => box.replaceChildren(el('p', 'stats-empty', text));
  const [tab] = await chrome.tabs.query({ active: true, currentWindow: true });
  statsTabId = tab?.id;
  if (!tab?.id || !tab.url?.startsWith('https://www.marktplaats.nl/')) {
    message('Open een zoekpagina op marktplaats.nl om te zien wat er gefilterd wordt.');
    return;
  }
  let stats: Stats;
  try {
    stats = await chrome.tabs.sendMessage(tab.id, { type: 'getStats' } satisfies StatsRequest);
  } catch {
    message('Herlaad de pagina om het filter te activeren.');
    return;
  }
  renderStats(stats);
}

function renderStats(stats: Stats) {
  const box = $('stats');
  const message = (text: string) => box.replaceChildren(el('p', 'stats-empty', text));
  if (!stats.total) {
    message('Geen zoekresultaten op deze pagina.');
    return;
  }

  const main = el('p', 'stats-main');
  main.append(
    el('span', 'stats-number', String(stats.hidden)),
    el('span', 'stats-of', `van ${stats.total} advertenties verborgen op deze pagina`),
  );
  const chips = el('div', 'stats-chips');
  for (const [reason, count] of Object.entries(stats.reasons).sort((a, b) => b[1] - a[1])) {
    chips.append(el('span', 'pill blue', `${reason} ${count}`));
  }
  if (stats.newCount) chips.append(el('span', 'pill lime', `${stats.newCount} nieuw`));
  if (stats.priceDrops) chips.append(el('span', 'pill orange', `↓ ${stats.priceDrops} goedkoper`));
  box.replaceChildren(main, ...(chips.childElementCount ? [chips] : []));
}

void (async () => {
  settings = await loadSettings();
  bindGroups();
  bindSettingInputs();
  bindPriceKinds();
  bindKeywords();
  renderSellers();
  bindReset();
  refresh();
  await Promise.all([checkSiteAccess(), showStats(), showHistory(), showHiddenListings()]);
  followTabs();
})();

/** In the sidebar, which stays open: keep the statistics in step with the tab being viewed. */
function followTabs() {
  void chrome.windows.getCurrent().then((win) => {
    chrome.tabs.onActivated.addListener((info) => {
      if (info.windowId === win.id) void showStats();
    });
    chrome.tabs.onUpdated.addListener((tabId, change) => {
      if (tabId === statsTabId && change.status === 'complete') void showStats();
    });
  });
  chrome.runtime.onMessage.addListener((message: StatsUpdate, sender) => {
    if (message.type === 'stats' && sender.tab?.id !== undefined && sender.tab.id === statsTabId) renderStats(message.stats);
  });
}
