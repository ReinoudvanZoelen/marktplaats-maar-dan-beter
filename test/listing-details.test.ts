// @vitest-environment jsdom
import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { formatFacts, parseListingPage } from '../src/listing-details';

const fixture = (name: string) => readFileSync(`test/fixtures/${name}`, 'utf8');

describe('parseListingPage', () => {
  it('reads the full description with its line breaks', () => {
    // Search results stop at 200 characters; this one is much longer.
    const details = parseListingPage(fixture('listing-car.html'))!;
    expect(details.description.length).toBeGreaterThan(400);
    expect(details.description).toContain('Pluspunten:\n\nNieuwe koppeling\n');
    expect(details.description).not.toMatch(/<br|&amp;/);
  });

  it('reads the specs and statistics', () => {
    const details = parseListingPage(fixture('listing-bank.html'))!;
    expect(details.attributes).toContainEqual(['Conditie', 'Gebruikt']);
    expect(details.attributes).toContainEqual(['Aantal personen', 'Driepersoons']);
    expect(details.bidCount).toBe(0);
    expect(details.views).toBe(68);
  });

  it('reads the bids', () => {
    const details = parseListingPage(fixture('listing-bids.html'))!;
    expect(details.bidCount).toBe(1);
    expect(details.highestBid).toBe(35000);
    expect(formatFacts(details).replace(/\s/g, " ")).toMatch(/^Hoogste bod € 350 \(1 bod\) · 25× bekeken · 2× bewaard · online sinds 17 dec\.? 2026$/);
  });

  it('returns null for a page without a listing', () => {
    expect(parseListingPage('<html><body>Niet gevonden</body></html>')).toBeNull();
  });
});
