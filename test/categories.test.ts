import { describe, expect, it } from 'vitest';
import { CATEGORY_GROUPS, categoryCss } from '../src/categories';

// The top-level category ids as the site listed them in the "Alle categorieën" foldout.
const SITE_IDS = [
  1, 31, 91, 2600, 48, 201, 289, 1744, 322, 378, 1098, 395, 239, 445, 1099, 504, 1032, 565, 621, 1776, 678, 728,
  1784, 1826, 356, 784, 820, 1984, 1847, 167, 856, 895, 976, 537, 1085, 428,
];

describe('category groups', () => {
  it('put every category in exactly one group', () => {
    const ids = CATEGORY_GROUPS.flatMap((g) => g.ids);
    expect(new Set(ids).size).toBe(ids.length);
    expect([...ids].sort((a, b) => a - b)).toEqual([...SITE_IDS].sort((a, b) => a - b));
  });

  it('give every foldout item its own grid cell', () => {
    const cells = [...categoryCss().matchAll(/grid-column: (\d+); grid-row: (\d+);/g)].map((m) => `${m[1]}/${m[2]}`);
    expect(cells).toHaveLength(SITE_IDS.length);
    expect(new Set(cells).size).toBe(cells.length);
  });
});
