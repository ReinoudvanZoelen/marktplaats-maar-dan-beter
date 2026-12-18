# Eerste publicatie: checklist

Alles wat je nodig hebt staat in deze map: [listing.md](listing.md) (teksten), `icon-300.png`, `screenshots/` (vier stuks,
1280×800: zoekresultaten, "Meer", de instellingen en de advertentiepagina) en de icoontjes in `public/icons/`.
De verkopersnamen en de profielfoto op de screenshots zijn vervangen. Na deze eerste keer kan een GitHub-workflow nieuwe versies automatisch uploaden.

## 0. Voorbereiden

- [ ] `npm ci`, `npm test`, `npm run test:firefox`
- [ ] `npm run zip` → `marktplaats-filter-<versie>.zip` (Chrome en Edge; nu 0.22.0)
- [ ] `npm run zip:firefox` → `marktplaats-filter-<versie>-firefox.zip`
- [ ] De zips maakt de build zelf (`scripts/zip.mjs`), los van welke `tar` er op de computer staat.
- [ ] Bronzip voor Mozilla: `git archive -o bron.zip HEAD`

## 1. Chrome Web Store

1. [ ] Ga naar https://chrome.google.com/webstore/devconsole en registreer als ontwikkelaar (eenmalig $5).
       Gebruik je privé-Google-account; je e-mailadres wordt zichtbaar in de winkel, tenzij je een ander contactadres instelt.
2. [ ] Klik **Nieuw item** en upload de Chrome-zip.
3. [ ] **Winkelvermelding** (Store listing): beschrijving, categorie, taal Nederlands, icoon (de 128 px uit het pakket wordt
       overgenomen), screenshots uit `screenshots/`. Een kleine promotietegel (440×280) is optioneel.
4. [ ] **Privacy**: enkel doel, rechtvaardiging voor `storage`, `sidePanel` en de hosttoegang, geen externe code,
       geen gegevens aangevinkt, de drie verklaringen aangevinkt, URL van het privacybeleid. Alles staat in listing.md.
5. [ ] **Distributie**: openbaar, alle regio's (of alleen Nederland en België).
6. [ ] **Indienen ter beoordeling**. Reken op een paar dagen; de eerste keer kan het langer duren
       omdat de extensie een andere site leest.

## 2. Microsoft Edge Add-ons

1. [ ] Ga naar https://partner.microsoft.com/dashboard/microsoftedge en meld je aan voor het Edge-programma (gratis).
2. [ ] **Create new extension** en upload dezelfde Chrome-zip.
3. [ ] **Availability**: openbaar, markten naar keuze.
4. [ ] **Properties**: categorie Shopping, URL van het privacybeleid, website.
5. [ ] **Store listings** → Nederlands: beschrijving (min. 250 tekens), korte beschrijving, logo `icon-300.png`,
       screenshots.
6. [ ] **Submit**, met in de notities voor de testers de testinstructies uit het AMO-blok in listing.md.

## 3. Firefox (addons.mozilla.org)

1. [ ] Ga naar https://addons.mozilla.org/developers/ en log in met een Mozilla-account.
2. [ ] **Submit a New Add-on** → *On this site* (openbaar in de winkel).
3. [ ] Upload de Firefox-zip. De add-on-id `marktplaats-filter@reinoudvanzoelen` staat in het pakket
       en ligt daarna vast.
4. [ ] Vraag "gebruikt je add-on gebundelde of geminimaliseerde code?": **ja**, upload `bron.zip`.
5. [ ] Beschrijving, samenvatting, categorie Shopping, licentie, URL van het privacybeleid, screenshots.
6. [ ] Notities voor de beoordelaar: het AMO-blok uit listing.md.
7. [ ] Indienen. Een Firefox-add-on is meestal binnen een dag beschikbaar; de inhoudelijke beoordeling kan daarna volgen.
       Kies bij de vraag om Firefox voor Android ook die optie aan, de extensie werkt daar vanaf versie 142.

## 4. Na goedkeuring

- [ ] Zet de winkellinks in de README.
- [ ] Bewaar voor automatisch publiceren:
  - Chrome: extensie-id, plus een OAuth-client en refresh-token voor de Chrome Web Store API
  - Edge: product-id, client-id en API-sleutel (Partner Center → Publish API)
  - Firefox: JWT-issuer en -secret (https://addons.mozilla.org/developers/addon/api/key/)
- [ ] Die waarden gaan later als secrets in de GitHub-repository, niet in de code.
