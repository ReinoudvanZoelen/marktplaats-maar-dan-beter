// Smoke test on the live site: loads dist-firefox into a fresh, headless Firefox profile over
// WebDriver BiDi, then checks filtering, seller info, "Meer", hiding with ✕, and the popup.
// Usage: npm run test:firefox   (set FIREFOX to the firefox executable if it is not in the default place)
// Screenshots and the throwaway profile go to a temp folder, printed at the end.
import { spawn } from 'node:child_process';
import { cpSync, mkdirSync, readFileSync, rmSync, writeFileSync } from 'node:fs';
import { tmpdir } from 'node:os';
import { join, resolve } from 'node:path';

const repo = resolve('.');
const out = join(tmpdir(), 'marktplaats-filter-firefox-test');
const FIREFOX = process.env.FIREFOX ?? 'C:/Program Files/Mozilla Firefox/firefox.exe';
const PORT = 9333;
const ID = 'marktplaats-filter@reinoudvanzoelen';
const UUID = '6f1b8f1e-1d2a-4c55-9a51-0d1e2f3a4b5c';
const profile = join(out, 'profile');

rmSync(profile, { recursive: true, force: true });
mkdirSync(out, { recursive: true });
// Test copy only: lets a normal tab open popup.html, which the remote protocol cannot navigate to directly.
const ext = join(out, 'ext');
rmSync(ext, { recursive: true, force: true });
cpSync(join(repo, 'dist-firefox'), ext, { recursive: true });
const manifest = JSON.parse(readFileSync(join(ext, 'manifest.json'), 'utf8'));
manifest.web_accessible_resources = [{ resources: ['popup.html', 'popup.js', 'popup.css'], matches: ['https://www.marktplaats.nl/*'] }];
writeFileSync(join(ext, 'manifest.json'), JSON.stringify(manifest));
mkdirSync(profile, { recursive: true });
// A fixed internal UUID, so the popup can be opened at a known moz-extension:// address.
writeFileSync(
  join(profile, 'user.js'),
  [
    `user_pref("extensions.webextensions.uuids", ${JSON.stringify(JSON.stringify({ [ID]: UUID }))});`,
    'user_pref("browser.shell.checkDefaultBrowser", false);',
    'user_pref("datareporting.policy.dataSubmissionEnabled", false);',
    'user_pref("toolkit.telemetry.reportingpolicy.firstRun", false);',
    'user_pref("browser.aboutwelcome.enabled", false);',
  ].join('\n'),
);

const ff = spawn(FIREFOX, ['--headless', '--no-remote', '-remote-allow-system-access', '--profile', profile, `--remote-debugging-port=${PORT}`, '--window-size=1280,1000'], {
  stdio: 'ignore',
});
const sleep = (ms) => new Promise((r) => setTimeout(r, ms));

let ws;
for (let i = 0; i < 60 && !ws; i++) {
  await sleep(500);
  try {
    ws = await new Promise((ok, fail) => {
      const s = new WebSocket(`ws://127.0.0.1:${PORT}/session`);
      s.onopen = () => ok(s);
      s.onerror = fail;
    });
  } catch {}
}
if (!ws) throw new Error('Firefox did not open its remote port');

let nextId = 1;
const pending = new Map();
ws.onmessage = (event) => {
  const msg = JSON.parse(event.data);
  if (msg.id && pending.has(msg.id)) {
    const { ok, fail } = pending.get(msg.id);
    pending.delete(msg.id);
    msg.type === 'error' ? fail(new Error(`${msg.error}: ${msg.message}`)) : ok(msg.result);
  }
};
const send = (method, params = {}) =>
  new Promise((ok, fail) => {
    const id = nextId++;
    pending.set(id, { ok, fail });
    ws.send(JSON.stringify({ id, method, params }));
  });

const results = {};
try {
  await send('session.new', { capabilities: {} });
  const installed = await send('webExtension.install', { extensionData: { type: 'path', path: ext } });
  results.installed = installed.extension;

  const { contexts } = await send('browsingContext.getTree', {});
  let context = contexts[0].context;
  const evaluate = async (expression) => {
    const r = await send('script.evaluate', { expression, target: { context }, awaitPromise: true, resultOwnership: 'none' });
    if (r.type === 'exception') throw new Error(r.exceptionDetails.text);
    return JSON.parse(r.result.value);
  };
  const shot = async (name) => {
    const { data } = await send('browsingContext.captureScreenshot', { context });
    writeFileSync(join(out, name), Buffer.from(data, 'base64'));
  };

  // 1. A search page: filtering, seller info (fetched per seller), folding, summary.
  await send('browsingContext.navigate', { context, url: 'https://www.marktplaats.nl/l/doe-het-zelf-en-verbouw/', wait: 'complete' });
  await sleep(8000);
  results.page = await evaluate(`(() => {
    const L = [...document.querySelectorAll('li.hz-Listing')];
    return JSON.stringify({
      htmlClasses: document.documentElement.className,
      total: L.length,
      hidden: L.filter(l => l.classList.contains('mpf-hidden')).length,
      folded: L.filter(l => l.classList.contains('mpf-folded')).length,
      sellerLines: document.querySelectorAll('.mpf-seller').length,
      sellerInfo: [...document.querySelectorAll('.mpf-seller-info')].map(e => e.textContent).filter(Boolean).slice(0, 3),
      groups: [...document.querySelectorAll('.mpf-group-btn')].map(b => b.textContent),
      summary: document.querySelector('.mpf-summary')?.innerText.replace(/\\n/g, ' | ').slice(0, 220),
      consentBanner: !!document.querySelector('[id*="consent" i], [class*="consent" i]'),
    });
  })()`);
  await shot('firefox-search.png');

  // 2. "Meer": loads the listing page from the content script.
  results.details = await evaluate(`(async () => {
    const btn = [...document.querySelectorAll('.mpf-more')].find(b => b.offsetParent);
    if (!btn) return JSON.stringify({ error: 'no Meer button' });
    const li = btn.closest('li');
    btn.click();
    for (let i = 0; i < 40; i++) {
      await new Promise(r => setTimeout(r, 250));
      const d = li.querySelector('.mpf-details');
      if (d && !/Laden/.test(d.textContent)) return JSON.stringify({ text: d.textContent.slice(0, 160) });
    }
    return JSON.stringify({ error: 'still loading' });
  })()`);

  // 3. Hide one listing with ✕, then undo.
  results.hide = await evaluate(`(async () => {
    const li = [...document.querySelectorAll('li.hz-Listing')].find(l => l.offsetParent && !/mpf-(hidden|folded|group-member|expanded)/.test(l.className));
    [...li.querySelectorAll('.mpf-hide-btn')].find(b => b.offsetParent).click();
    await new Promise(r => setTimeout(r, 600));
    const hidden = li.classList.contains('mpf-hidden');
    const notice = document.getElementById('mpf-notice')?.innerText.split('\\n')[0];
    document.querySelector('#mpf-notice .mpf-notice-action')?.click();
    await new Promise(r => setTimeout(r, 600));
    return JSON.stringify({ hidden, notice, undone: !li.classList.contains('mpf-hidden') });
  })()`);

  // 4. The popup, opened as a page.
  const tab = (await send('browsingContext.create', { type: 'tab' })).context;
  await send('browsingContext.navigate', { context: tab, url: 'https://www.marktplaats.nl/', wait: 'complete' });
  context = tab;
  await evaluate(`location.href = 'moz-extension://${UUID}/popup.html'; '1'`);
  await sleep(2500);
  results.popup = await evaluate(`JSON.stringify({
    accessBannerHidden: document.getElementById('access').hidden,
    groups: [...document.querySelectorAll('.group-title')].map(g => g.firstChild.textContent),
    counts: [...document.querySelectorAll('.count')].map(c => c.textContent),
    stats: document.getElementById('stats').innerText,
    history: document.getElementById('history-size').textContent,
  })`);
  // 5. Take site access away, as a user can in Firefox: the popup must say so.
  await evaluate(`chrome.permissions.remove({ origins: ['https://www.marktplaats.nl/*'] }).then(r => { location.reload(); return JSON.stringify(r); })`);
  await sleep(2000);
  results.withoutAccess = await evaluate(`JSON.stringify({
    contains: 'pending',
    bannerHidden: document.getElementById('access').hidden,
    text: document.getElementById('access').innerText.split('\\n')[0],
  })`);
} catch (error) {
  results.error = String(error);
} finally {
  console.log(JSON.stringify(results, null, 2));
  console.log(`Screenshots in ${out}`);
  process.exitCode = results.error ? 1 : 0;
  try {
    await send('browser.close', {});
  } catch {}
  ff.kill();
}
