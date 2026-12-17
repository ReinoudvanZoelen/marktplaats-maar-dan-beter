import { describe, expect, it } from 'vitest';
import { accountMonths, trustWarnings } from '../src/seller-trust';

describe('accountMonths', () => {
  it('reads the wording of seller pages', () => {
    expect(accountMonths('15 jaar')).toBe(180);
    expect(accountMonths('1 jaar')).toBe(12);
    expect(accountMonths('3 maanden')).toBe(3);
    expect(accountMonths('1 maand')).toBe(1);
    expect(accountMonths('2 weken')).toBe(0);
    expect(accountMonths('5 dagen')).toBe(0);
    expect(accountMonths('1 dag')).toBe(0);
    expect(accountMonths('2 uur')).toBe(0);
    expect(accountMonths('10 minuten')).toBe(0);
  });

  it('gives up on wording it does not know', () => {
    expect(accountMonths(undefined)).toBeUndefined();
    expect(accountMonths('sinds kort')).toBeUndefined();
  });
});

describe('trustWarnings', () => {
  const both = { noReviews: true, minAccountMonths: 6 };

  it('warns about new accounts and sellers without reviews', () => {
    expect(trustWarnings({ activeFor: '3 maanden', reviewCount: 0 }, both)).toEqual(['account van 3 maanden', 'geen ervaringen']);
    expect(trustWarnings({ activeFor: '2 weken', reviewCount: 4, rating: 5 }, both)).toEqual(['account van 2 weken']);
  });

  it('trusts established sellers with reviews', () => {
    expect(trustWarnings({ activeFor: '7 jaar', reviewCount: 23, rating: 4.8 }, both)).toEqual([]);
  });

  it('only checks what is switched on', () => {
    const info = { activeFor: '3 maanden', reviewCount: 0 };
    expect(trustWarnings(info, { noReviews: false, minAccountMonths: 6 })).toEqual(['account van 3 maanden']);
    expect(trustWarnings(info, { noReviews: true, minAccountMonths: 0 })).toEqual(['geen ervaringen']);
  });
});
