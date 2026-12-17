import { describe, expect, it } from 'vitest';
import { routeUrl } from '../src/route';

describe('routeUrl', () => {
  it('routes from the current location by default', () => {
    expect(routeUrl('Utrecht, Nederland', ' ')).toBe('https://www.google.com/maps/dir/?api=1&destination=Utrecht%2C+Nederland');
  });

  it('uses the configured start address', () => {
    const url = new URL(routeUrl("'s-Hertogenbosch, Nederland", 'Stationsplein 1, Zwolle'));
    expect(url.searchParams.get('destination')).toBe("'s-Hertogenbosch, Nederland");
    expect(url.searchParams.get('origin')).toBe('Stationsplein 1, Zwolle');
  });
});
