import { describe, expect, it } from 'vitest';
import { recordSighting, type SeenEntry, visitStart } from '../src/history';
import { priceCentsFromText } from '../src/listings';

const HOUR = 60 * 60 * 1000;
const DAY = 24 * HOUR;
const TRACKING = 1_000_000;

/** Sees a listing over several visits; returns the sighting of the last one. */
function visits(...steps: { at: number; price?: number }[]) {
  let entry: SeenEntry | undefined;
  let last;
  for (const step of steps) {
    const result = recordSighting(entry, step.price, step.at, step.at, TRACKING);
    entry = result.entry;
    last = result.sighting;
  }
  return last!;
}

describe('new since last visit', () => {
  it('marks a listing first seen in this visit as new', () => {
    expect(visits({ at: TRACKING + DAY }).isNew).toBe(true);
  });

  it('stays new while the visit lasts, then not', () => {
    const first = recordSighting(undefined, undefined, TRACKING + DAY, TRACKING + DAY, TRACKING);
    const sameVisit = recordSighting(first.entry, undefined, TRACKING + DAY + HOUR, TRACKING + DAY, TRACKING);
    const nextVisit = recordSighting(sameVisit.entry, undefined, TRACKING + 2 * DAY, TRACKING + 2 * DAY, TRACKING);
    expect(sameVisit.sighting.isNew).toBe(true);
    expect(nextVisit.sighting.isNew).toBe(false);
  });

  it('does not mark anything on the very first visit', () => {
    // The visit started before tracking did: everything on screen was already there.
    const { entry, sighting } = recordSighting(undefined, undefined, TRACKING + 5, TRACKING - 10, TRACKING);
    expect(sighting.isNew).toBe(false);
    expect(entry.first).toBe(0);
  });
});

describe('price drops', () => {
  it('remembers the higher price after a drop', () => {
    expect(visits({ at: TRACKING + DAY, price: 45000 }, { at: TRACKING + 2 * DAY, price: 39500 }).was).toBe(45000);
  });

  it('keeps the highest earlier price over several drops', () => {
    const drop = visits(
      { at: TRACKING + DAY, price: 45000 },
      { at: TRACKING + 2 * DAY, price: 40000 },
      { at: TRACKING + 3 * DAY, price: 35000 },
    );
    expect(drop.was).toBe(45000);
  });

  it('forgets the drop when the price goes back up, or after a month', () => {
    expect(visits({ at: TRACKING + DAY, price: 45000 }, { at: TRACKING + 2 * DAY, price: 40000 }, { at: TRACKING + 3 * DAY, price: 45000 }).was).toBeUndefined();
    expect(visits({ at: TRACKING + DAY, price: 45000 }, { at: TRACKING + 2 * DAY, price: 40000 }, { at: TRACKING + 40 * DAY, price: 40000 }).was).toBeUndefined();
  });

  it('ignores listings without a price', () => {
    expect(visits({ at: TRACKING + DAY, price: 45000 }, { at: TRACKING + 2 * DAY }).was).toBeUndefined();
  });
});

describe('visitStart', () => {
  const memory = () => {
    const data = new Map<string, string>();
    return { getItem: (k: string) => data.get(k) ?? null, setItem: (k: string, v: string) => void data.set(k, v) } as Storage;
  };

  it('keeps the visit while pages keep opening, and starts anew after half an hour away', () => {
    const storage = memory();
    expect(visitStart(1000, storage)).toBe(1000);
    expect(visitStart(1000 + 20 * 60 * 1000, storage)).toBe(1000);
    expect(visitStart(1000 + 80 * 60 * 1000, storage)).toBe(1000 + 80 * 60 * 1000);
  });
});

describe('priceCentsFromText', () => {
  it('reads list and photo view prices', () => {
    expect(priceCentsFromText('€ 1.100,00')).toBe(110000);
    expect(priceCentsFromText('Bieden vanaf € 95,-')).toBe(9500);
    expect(priceCentsFromText('€ 50')).toBe(5000);
    expect(priceCentsFromText('Zie omschrijving')).toBeUndefined();
    expect(priceCentsFromText('€ 0,00')).toBeUndefined();
  });
});
