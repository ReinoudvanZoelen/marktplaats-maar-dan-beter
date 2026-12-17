# Marktplaats Filter

Chrome/Edge extension (Manifest V3, TypeScript) that cleans up search results on marktplaats.nl:

- hide top ads ("Topadvertentie"), Admarkt webshop ads, Dagtoppers, sellers with a website
- block sellers with the 🚫 button next to their name (stored by seller id)
- block keywords in title/description
- hide listings without a fixed price, per kind: Bieden, Gereserveerd, Zie omschrijving, Op aanvraag, N.o.t.k., Gratis
- click a city for a Google Maps route there (from your location, or a start address set in the popup)
- category menus (the "Alle categorieën" foldout and the search-bar dropdown) in groups: Vervoer, Wonen en tuin, Elektronica, ... (subcategory lists on category pages stay as they are)
- ⚠ warning (or hiding) for sellers with a new account, younger than 6 months by default, and optionally sellers without reviews
- a seller's extra ads on a page (3 or more) fold under the first one, with "▾ 5 meer van deze verkoper" to open them
- ✕ next to the seller hides a single listing (with undo); the popup shows how many and can bring them all back
- "Nieuw" on listings you had not seen on an earlier visit, and "was € 450" when a price went down since you last saw it; optionally fade listings seen before. Remembered locally for 90 days, cleared from the popup
- matching categories above the search suggestions, e.g. "skateboard" links to Sport en Fitness › Skateboarden (category list fetched once a week)
- hide the Help en info / Voorwaarden / Veiligheidscentrum links in the header, and the footer, footer category links and bottom banner
- a summary above the search filters: what was hidden and why, with a button to show it all
- "Meer" on each result loads the listing page and shows the full description, specs ("Kenmerken"), highest bid, views and date
- hide banners and "Ook van deze adverteerder" strips, optional compact list
- seller info next to each result: years active, rating and number of reviews (cached a week per seller)
- works in list view and photo view
- skips pages where everything is hidden: looks ahead with the site's search API and jumps to the first page with visible results
- hidden results collapse to a one-line label you can click to show them

## Develop

```
npm install
npm run watch      # rebuilds dist/ on every change
npm test           # filter logic against a saved search page
npm run typecheck
```

Load it: `chrome://extensions` (or `edge://extensions`) → Developer mode → **Load unpacked** → pick `dist/`.
After a rebuild, click the reload icon on the extension card and refresh the Marktplaats tab.

`npm run zip` builds a zip for the Chrome Web Store / Edge Add-ons.

## How it works

| File | Role |
| --- | --- |
| `src/page-hook.ts` | Runs in the page's own JS world; forwards `/lrp/api/search` responses (client-side paging/filtering) to the content script. |
| `src/content.ts` | Reads `__NEXT_DATA__` and the forwarded JSON for seller ids, marks `li.hz-Listing` elements, adds block buttons. |
| `src/listings.ts` | Pure logic: extract listing data, read a listing from the DOM, decide whether to hide it. |
| `src/popup.ts` | Settings popup (also the options page); settings live in `chrome.storage.sync`. |
| `public/content.css` | Hiding, collapsed labels and layout tweaks. |

The site uses CSS modules (`ListingTitle_hz-Listing-title-new__nbyD0`), so selectors match the stable
`hz-Listing-…` part. When Marktplaats changes its markup, refresh `test/fixtures/search-fiets.html`
and run the tests.
