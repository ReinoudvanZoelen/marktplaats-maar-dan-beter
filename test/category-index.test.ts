import { readFileSync } from 'node:fs';
import { describe, expect, it } from 'vitest';
import { entriesFromOptions, matchCategories } from '../src/category-index';

// searchCategoryOptions of the search API for Sport en Fitness (l1CategoryId=784).
const options = JSON.parse(readFileSync('test/fixtures/category-options-784.json', 'utf8')).searchCategoryOptions;
const entries = entriesFromOptions(784, options);

describe('category index', () => {
  it('builds category urls from the main category and subcategory keys', () => {
    expect(entries[0]).toEqual({ id: 784, name: 'Sport en Fitness', url: '/l/sport-en-fitness/', l1Id: 784 });
    expect(entries.find((e) => e.name === 'Skateboarden')).toMatchObject({
      url: '/l/sport-en-fitness/skateboarden/',
      l1Id: 784,
      parentName: 'Sport en Fitness',
    });
  });

  it('finds a category from a search query', () => {
    expect(matchCategories(entries, 'Skateboard').map((e) => e.name)).toEqual(['Skateboarden']);
    expect(matchCategories(entries, 'fitness').map((e) => e.name)).toEqual(
      expect.arrayContaining(['Fitnessapparatuur', 'Sport en Fitness']),
    );
  });

  it('ignores case, accents and very short queries', () => {
    expect(matchCategories(entries, 'BADMINTÓN').map((e) => e.name)).toEqual(['Badminton']);
    expect(matchCategories(entries, 'sk')).toEqual([]);
  });
});
