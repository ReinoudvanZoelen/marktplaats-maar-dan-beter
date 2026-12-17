// @vitest-environment jsdom
import { beforeEach, describe, expect, it } from 'vitest';
import { CATEGORY_GROUPS, labelCategoryMenus } from '../src/categories';

const dropdown = (ids: number[]) => {
  const options = [0, ...ids].map((id) => `<div class="hz-Custom-Option" data-value="${id}"></div>`).join('');
  document.body.innerHTML = `<div class="hz-Options-container" aria-labelledby="categoryId">${options}</div>`;
  return document.querySelector<HTMLElement>('.hz-Options-container')!;
};

describe('category dropdown', () => {
  beforeEach(() => {
    document.body.innerHTML = '';
  });

  it('groups the main categories', () => {
    const menu = dropdown(CATEGORY_GROUPS.flatMap((g) => g.ids));
    labelCategoryMenus(document);
    expect(menu.classList.contains('mpf-cat-grouped')).toBe(true);
    expect(menu.querySelectorAll('.mpf-cat-heading')).toHaveLength(CATEGORY_GROUPS.length);
  });

  it('leaves the subcategories of a category page alone', () => {
    // Sport en Fitness with Badminton, Ballet and Fitnessapparatuur.
    const menu = dropdown([784, 785, 1780, 789]);
    labelCategoryMenus(document);
    expect(menu.classList.contains('mpf-cat-grouped')).toBe(false);
    expect(menu.querySelectorAll('.mpf-cat-heading')).toHaveLength(0);
  });
});
