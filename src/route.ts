/** Google Maps directions to `place`; without an origin Maps starts at the current location. */
export function routeUrl(place: string, origin: string): string {
  const params = new URLSearchParams({ api: '1', destination: place });
  if (origin.trim()) params.set('origin', origin.trim());
  return `https://www.google.com/maps/dir/?${params}`;
}
