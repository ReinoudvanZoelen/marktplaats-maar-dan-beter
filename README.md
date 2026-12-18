# Marktplaats maar dan beter

Extensie voor Chrome, Edge en Firefox (Manifest V3, TypeScript) die de zoekresultaten op marktplaats.nl opruimt:

- verberg topadvertenties, webwinkeladvertenties (Admarkt), dagtoppers en verkopers met een website
- blokkeer verkopers met de 🚫-knop naast hun naam (onthouden op verkoper-id)
- blokkeer trefwoorden in titel of omschrijving
- verberg advertenties zonder vaste prijs, per soort: Bieden, Gereserveerd, Zie omschrijving, Op aanvraag, N.o.t.k., Gratis
- klik op een plaatsnaam voor een route in Google Maps (vanaf je huidige locatie, of vanaf een startadres uit de instellingen)
- categoriemenu's (het uitklapmenu "Alle categorieën" en de keuzelijst in de zoekbalk) in groepen: Vervoer, Wonen en tuin, Elektronica, ... (subcategorieën op categoriepagina's blijven zoals ze zijn)
- ⚠ waarschuwing (of verbergen) bij verkopers met een nieuw account, standaard jonger dan 6 maanden, en eventueel bij verkopers zonder ervaringen
- extra advertenties van dezelfde verkoper op een pagina (3 of meer) klappen in onder de eerste, met "▾ 5 meer van deze verkoper" om ze te tonen
- ✕ naast de verkoper verbergt één advertentie (met ongedaan maken); de instellingen tonen hoeveel het er zijn en kunnen ze allemaal terughalen
- "Nieuw" bij advertenties die je bij een vorig bezoek nog niet zag, en "was € 450" als de prijs sindsdien is verlaagd; eerder geziene advertenties kunnen vervagen. Wordt 90 dagen lokaal onthouden en is te wissen in de instellingen
- passende categorieën boven de zoeksuggesties, bijvoorbeeld "skateboard" linkt naar Sport en Fitness › Skateboarden (de categorielijst wordt eens per week opgehaald)
- verberg de links Help en info / Voorwaarden / Veiligheidscentrum bovenaan, en de footer, de categorielinks onderaan en de banner onderaan
- een samenvatting boven de zoekfilters: wat er verborgen is en waarom, met een knop om alles te tonen
- "Meer" bij elk resultaat laadt de advertentie en toont de volledige omschrijving, de kenmerken, het hoogste bod, het aantal keer bekeken en de datum
- verberg banners en de strook "Ook van deze adverteerder", optioneel een compacte lijst
- verkopersinfo bij elk resultaat: hoe lang actief, beoordeling en aantal ervaringen (per verkoper een week bewaard)
- werkt in de lijstweergave en de fotoweergave
- eindeloos scrollen in de lijstweergave: onderaan laden de volgende pagina's vanzelf, met een scheidingslijn per pagina, in plaats van de paginaknoppen; de filters blijven daarbij in beeld. Werkt ook met filters op afstand, postcode of datum: die pagina's worden dan uit de zoekgegevens van Marktplaats opgebouwd
- slaat pagina's over waarop alles verborgen is: kijkt vooruit via de zoek-API van de site en springt naar de eerste pagina met zichtbare resultaten
- verborgen resultaten klappen in tot een regel van één zin; klik erop om ze toch te tonen
- het icoon in de werkbalk opent de instellingen in een zijbalk (zijpaneel in Chrome en Edge, zijbalk in Firefox), die openblijft terwijl je zoekt en meetelt met het tabblad dat je bekijkt
- op de advertentiepagina zelf, naast de prijs: het hoogste bod tegenover de vraagprijs, alle biedingen met tijd, vanaf welk bedrag je kunt bieden, de verzendkosten (of "Alleen ophalen"), hoe vaak de advertentie is bekeken en bewaard, en sinds wanneer je hem kent. Met knoppen om de advertentie te verbergen of de verkoper te blokkeren, en een melding als de advertentie in je zoekresultaten verborgen zou zijn
- de advertentiepagina krijgt een nieuwe indeling: titel met Bewaar en Delen bovenaan, dan de foto's over de volle breedte (zo groot als het scherm toelaat), en daaronder de kenmerken en omschrijving met de prijs en verkoper ernaast
- één verkopersblok op de advertentiepagina: het grote blok onder de omschrijving verdwijnt, de kaart wordt breder met de woonplaats (en route) erboven en de naam van de verkoper linkt naar diens pagina
- ook op de advertentiepagina: meteen de hele omschrijving zonder "Lees meer", de plaatsnaam opent de route, waarschuwing bij een nieuw verkopersaccount, en de inlog-pop-up, lege reclamevakken, "Gesponsorde producten", "Bekijk ook deze" (webwinkels) en de populaire zoektermen zijn weg
- drie voorinstellingen onderaan de instellingen: Licht (alleen topadvertenties, webwinkels en reclame weg), Standaard en Alles. Je geblokkeerde verkopers en woorden blijven daarbij bewaard; die wis je bij de lijsten zelf

## Ontwikkelen

```
npm install
npm run watch      # bouwt dist/ opnieuw bij elke wijziging
npm test           # tests, onder andere op opgeslagen pagina's van de site
npm run typecheck
```

Laden: `chrome://extensions` (of `edge://extensions`) → Ontwikkelaarsmodus → **Uitgepakte extensie laden** → kies `dist/`.
Klik na het opnieuw bouwen op het herlaadicoon van de extensie en ververs het tabblad met Marktplaats.

`npm run zip` maakt een zip voor de Chrome Web Store of Edge Add-ons.

### Firefox

Firefox krijgt een eigen build in `dist-firefox/`, met een add-on-id en de verklaring dat de extensie geen
gegevens verzamelt (vereist door addons.mozilla.org). Werkt vanaf Firefox 140, en Firefox voor Android 142.

```
npm run build:firefox   # of npm run watch:firefox
npm run test:firefox    # start Firefox zonder venster en test de extensie op marktplaats.nl
npm run zip:firefox     # zip voor addons.mozilla.org
```

Laden: `about:debugging#/runtime/this-firefox` → **Tijdelijke add-on laden** → kies `dist-firefox/manifest.json`.
Een tijdelijke add-on verdwijnt als Firefox sluit.

In Firefox kan een gebruiker de toegang tot marktplaats.nl uitzetten; de instellingen tonen dan een knop om die
weer te geven. Bij het indienen op addons.mozilla.org vraagt Mozilla om de broncode, omdat de code gebundeld
is: upload een zip van deze repository en verwijs naar de stappen hierboven.

## Hoe het werkt

| Bestand | Rol |
| --- | --- |
| `src/page-hook.ts` | Draait in de JavaScript-omgeving van de pagina zelf; stuurt antwoorden van `/lrp/api/search` (bladeren en filteren zonder herladen) door naar het content script. |
| `src/content.ts` | Houdt de toestand van het tabblad bij en koppelt alles aan elkaar: leest `__NEXT_DATA__` en de doorgestuurde JSON, laadt instellingen en geschiedenis. |
| `src/listing-pass.ts` | Eén ronde over alle advertenties: verbergen, inklappen per verkoper, tellen. |
| `src/decorations.ts` | Alles wat de extensie aan een advertentie toevoegt: verkopersregel, knoppen, plaatsnaam-link, labels. |
| `src/click-handler.ts` | Zet klikken op die toevoegingen om in acties, zonder dat de advertentie zelf opent. |
| `src/listings.ts` | Advertentiegegevens uit JSON en uit de pagina lezen, en bepalen of een advertentie verborgen wordt. |
| `src/infinite-scroll.ts` | Eindeloos scrollen: haalt de volgende zoekpagina op (of de zoekgegevens, bij filters na de `#`) en zet de advertenties in een eigen lijst onder die van de site. |
| `src/listing-row.ts` | Bouwt een resultaatregel uit de zoekgegevens, met een regel van de site als sjabloon. |
| `src/item-page.ts` | De advertentiepagina (`/v/...`): leest `window.__CONFIG__` en tekent het blok naast de prijs. |
| `src/popup.ts` | De instellingen in de zijbalk (ook de optiepagina); instellingen staan in `chrome.storage.sync`. |
| `src/background.ts` | Laat het icoon de zijbalk openen: het zijpaneel van Chrome en Edge, de zijbalk van Firefox, of anders de instellingen in een tabblad. |
| `public/content.css` | Verbergen, ingeklapte regels en opmaak. |
| `scripts/make-icons.py` | Tekent het icoon (`public/icons/`, `store/icon-300.png`); nodig: Pillow. |
| `store/` | Teksten, screenshots en een checklist voor de extensiewinkels, plus `PRIVACY.md` in de hoofdmap. |

De site gebruikt CSS-modules (`ListingTitle_hz-Listing-title-new__nbyD0`), dus selectors gebruiken alleen het
vaste deel `hz-Listing-…`. Verandert Marktplaats de opmaak, sla dan `test/fixtures/search-fiets.html` opnieuw op
en draai de tests.

De opgeslagen pagina's in `test/fixtures/` zijn geanonimiseerd: namen en nummers van verkopers en bieders en
telefoonnummers zijn vervangen. Doe dat ook met een nieuw opgeslagen pagina voordat je hem commit:

```
python scripts/scrub-fixtures.py test/fixtures
```

## Licentie

MIT, zie [LICENSE](LICENSE).
