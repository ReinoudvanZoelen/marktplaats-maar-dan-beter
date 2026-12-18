# Teksten voor de extensiewinkels

Kopieer deze teksten in de Chrome Web Store, Edge Add-ons en addons.mozilla.org (AMO).

## Naam

**Marktplaats maar dan beter**, gelijk aan de repository. De winkels lezen de naam uit `public/manifest.json`.

De winkels weigeren extensies die lijken op een officieel product van een merk. Daarom staat onderaan de
beschrijving dat de extensie niet officieel is; laat die zin staan.

## Korte beschrijving

Chrome (max. 132 tekens), Edge en AMO-samenvatting. Dit is ook de `description` in de manifest:

> Verberg topadvertenties, webwinkels en ongewenste verkopers in de zoekresultaten van Marktplaats.

## Lange beschrijving

> Zoeken op Marktplaats zonder ruis. Deze extensie ruimt de zoekresultaten op en geeft je meer informatie per advertentie.
>
> OPRUIMEN
> • Verberg topadvertenties, dagtoppers en advertenties van webwinkels
> • Blokkeer verkopers met één klik, en trefwoorden in titel of omschrijving
> • Verberg advertenties zonder vaste prijs: Bieden, Gereserveerd, Zie omschrijving en meer (per soort in te stellen)
> • Verberg één advertentie met ✕, met ongedaan maken
> • Meerdere advertenties van dezelfde verkoper klappen in onder de eerste
> • Waarschuwing bij verkopers met een nieuw account of zonder ervaringen
> • Minder banners, links en reclamevakken, en een compacte lijstweergave
>
> EINDELOOS SCROLLEN
> • Geen paginaknoppen meer: onderaan laden de volgende pagina's vanzelf, met een scheidingslijn per pagina
> • De zoekfilters blijven in beeld terwijl je scrolt
> • Werkt ook met filters op afstand, postcode en datum
>
> DE ADVERTENTIEPAGINA
> • Titel bovenaan en de foto's over de volle breedte, zo groot als je scherm toelaat
> • Meteen de hele omschrijving, zonder "Lees meer"
> • Naast de prijs: het hoogste bod, alle biedingen, de verzendkosten en hoe vaak de advertentie is bekeken
> • Eén verkopersblok, met de woonplaats boven een brede kaart
>
> MEER INFORMATIE
> • Bij elke advertentie: hoe lang de verkoper actief is, de beoordeling en het aantal ervaringen
> • "Meer" toont de volledige omschrijving, de kenmerken, het hoogste bod en hoe vaak de advertentie is bekeken
> • "Nieuw" bij advertenties die je nog niet zag, en "was € 450" als de prijs is verlaagd
> • Klik op een plaatsnaam voor de route in Google Maps
> • Categorieën in overzichtelijke groepen, en passende categorieën bij het zoeken
>
> Boven de zoekfilters zie je wat er verborgen is en waarom, met één klik toon je alles weer.
> Kies in de instellingen een voorinstelling: Licht (alleen de ergste ruis weg), Standaard of Alles.
>
> PRIVACY
> De extensie verzamelt niets en stuurt niets naar derden. Alles blijft in je browser.
> De broncode is openbaar: https://github.com/ReinoudvanZoelen/marktplaats-maar-dan-beter
>
> Niet officieel: deze extensie is niet gemaakt door en niet verbonden aan Marktplaats.

## Overige velden

| Veld | Waarde |
|---|---|
| Categorie | Chrome: *Hulpmiddelen* (Tools) of *Winkelen* · Edge: *Shopping* · AMO: *Shopping* |
| Taal | Nederlands |
| Website / ondersteuning | https://github.com/ReinoudvanZoelen/marktplaats-maar-dan-beter/issues |
| Privacybeleid | https://github.com/ReinoudvanZoelen/marktplaats-maar-dan-beter/blob/master/PRIVACY.md |
| Licentie (AMO) | MIT (zie `LICENSE`) |
| Prijs | Gratis |

## Chrome: privacytab

**Enkel doel** (single purpose):

> Zoekresultaten op marktplaats.nl filteren en aanvullen met informatie over advertenties en verkopers.

**Rechtvaardiging per recht:**

| Recht | Uitleg |
|---|---|
| `storage` | Bewaart de instellingen van de gebruiker (geblokkeerde verkopers, trefwoorden, filters) en een lokale cache van verkopersinfo en eerder geziene advertenties. |
| `sidePanel` | Het icoon in de werkbalk opent de instellingen in het zijpaneel, zodat de gebruiker ze kan aanpassen terwijl de zoekresultaten ernaast zichtbaar blijven. |
| Hosttoegang `https://www.marktplaats.nl/*` | De extensie werkt alleen op marktplaats.nl: ze past de zoekresultaten en advertentiepagina's aan, en haalt verkoperspagina's, advertenties en de volgende zoekpagina's van dezelfde site op om informatie te tonen en de lijst aan te vullen. |
| Externe code | Nee. Alle code zit in het pakket. |

**Gegevensgebruik:** vink niets aan bij de soorten gegevens. Vink de drie verklaringen aan (geen verkoop aan
derden, geen gebruik buiten het doel, geen kredietbeoordeling).

## AMO: notities voor de beoordelaar

> De code in het pakket is gebundeld met esbuild uit TypeScript. De broncode zit in de bijgevoegde zip
> (of op https://github.com/ReinoudvanZoelen/marktplaats-maar-dan-beter).
> Bouwen: Node 20 of nieuwer, `npm ci`, dan `npm run build:firefox`. Het resultaat staat in `dist-firefox/`.
> Testen: open https://www.marktplaats.nl/l/doe-het-zelf-en-verbouw/ . Topadvertenties en webwinkels worden
> ingeklapt, en boven de filters links staat een samenvatting. Scrol naar beneden: de volgende pagina's laden
> vanzelf. Open een advertentie voor de nieuwe indeling van de advertentiepagina. Er is geen account nodig.
