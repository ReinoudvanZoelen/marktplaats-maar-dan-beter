import { describe, expect, it } from 'vitest';
import { applyPreset, DEFAULT_SETTINGS, matchingPreset, PRESETS, type Settings } from '../src/settings';

const preset = (id: string) => PRESETS.find((p) => p.id === id)!;
const mine: Settings = {
  ...DEFAULT_SETTINGS,
  hideDagtoppers: true,
  routeOrigin: 'Utrecht',
  blockedSellers: [{ id: 1, name: 'Spammer' }],
  blockedKeywords: ['replica'],
};

describe('presets', () => {
  it('sets every feature, so none is left from before', () => {
    const keys = Object.keys(DEFAULT_SETTINGS).filter((k) => !['enabled', 'blockedSellers', 'blockedKeywords', 'routeOrigin'].includes(k)).sort();
    for (const p of PRESETS) expect(Object.keys(p.settings).sort()).toEqual(keys);
  });

  it('go from few changes to many', () => {
    const on = (s: object) => Object.values(s).filter((v) => v === true).length;
    const counts = PRESETS.map((p) => on(p.settings));
    expect(counts).toEqual([...counts].sort((a, b) => a - b));
    expect(preset('full').settings).toMatchObject({ hideDagtoppers: true, compactLayout: true });
    expect(preset('light').settings).toMatchObject({ hideTopAds: true, itemPagePanel: false, largePhotos: false });
  });

  it('keep the user\'s own lists and route start', () => {
    const result = applyPreset(preset('light'), mine, false);
    expect(result.blockedSellers).toEqual(mine.blockedSellers);
    expect(result.blockedKeywords).toEqual(['replica']);
    expect(result.routeOrigin).toBe('Utrecht');
    expect(result.hideDagtoppers).toBe(false);
  });

  it('can clear the blocked sellers and words', () => {
    const result = applyPreset(preset('standard'), mine, true);
    expect(result.blockedSellers).toEqual([]);
    expect(result.blockedKeywords).toEqual([]);
  });

  it('recognise the preset in use', () => {
    expect(matchingPreset(DEFAULT_SETTINGS)?.id).toBe('standard');
    expect(matchingPreset(applyPreset(preset('full'), mine, false))?.id).toBe('full');
    expect(matchingPreset(mine)).toBeUndefined();
  });
});
