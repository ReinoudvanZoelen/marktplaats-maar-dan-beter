// Runs in the page's own JavaScript world (manifest "world": "MAIN") so it can
// see the site's fetch calls. It forwards search API responses to content.ts,
// which needs them for seller ids of results loaded after the first page load.
// Keep this file tiny: no chrome.* APIs are available here.
import { LISTINGS_MESSAGE } from './messages';

const WATCHED = /\/lrp\/api\/(search|complementary-listings)\?|\/_next\/data\//;

const originalFetch = window.fetch;
window.fetch = async function (...args: Parameters<typeof fetch>) {
  const response = await originalFetch.apply(this, args);
  try {
    const input = args[0];
    const url = typeof input === 'string' ? input : input instanceof URL ? input.href : input.url;
    if (WATCHED.test(url) && response.ok) {
      response
        .clone()
        .json()
        .then((json) => window.postMessage({ type: LISTINGS_MESSAGE, url, json }, location.origin))
        .catch(() => {});
    }
  } catch {
    // Never break the site's own requests.
  }
  return response;
};
