import { describe, expect, it } from 'vitest';
import { groupBySeller } from '../src/seller-groups';

describe('groupBySeller', () => {
  it('keeps the first ad of a seller and folds the rest under it', () => {
    const groups = groupBySeller(['shop', 'anna', 'shop', 'shop', 'bob', 'shop']);
    expect(groups.extra).toEqual(new Map([[0, 3]]));
    expect([...groups.folded.keys()]).toEqual([2, 3, 5]);
    expect(groups.folded.get(5)).toBe(0);
  });

  it('leaves sellers with only a couple of ads alone', () => {
    const groups = groupBySeller(['anna', 'anna', 'bob']);
    expect(groups.extra.size).toBe(0);
    expect(groups.folded.size).toBe(0);
  });

  it('skips listings without a seller key, such as ones already hidden', () => {
    const groups = groupBySeller([undefined, 'shop', undefined, 'shop', 'shop']);
    expect(groups.extra).toEqual(new Map([[1, 2]]));
  });
});
