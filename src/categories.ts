/**
 * Groups for the 36 top-level categories, by the site's category id. Used for the
 * "Alle categorieën" foldout under the header and the category dropdown in the search bar.
 */
export const CATEGORY_GROUPS: { name: string; ids: number[] }[] = [
  // Auto's, Auto-onderdelen, Auto diversen, Motoren, Fietsen en Brommers, Caravans en Kamperen, Watersport en Boten
  { name: 'Vervoer', ids: [91, 2600, 48, 678, 445, 289, 976] },
  // Huis en Inrichting, Huizen en Kamers, Tuin en Terras, Doe-het-zelf en Verbouw, Witgoed en Apparatuur, Dieren en Toebehoren
  { name: 'Wonen en tuin', ids: [504, 1032, 1847, 239, 537, 395] },
  // Audio, Tv en Foto, Computers en Software, Spelcomputers en Games, Telecommunicatie
  { name: 'Elektronica', ids: [31, 322, 356, 820] },
  // Kleding | Dames, Kleding | Heren, Sieraden, Tassen en Uiterlijk, Kinderen en Baby's
  { name: 'Kleding en kinderen', ids: [621, 1776, 1826, 565] },
  // Sport en Fitness, Hobby en Vrije tijd, Vakantie, Tickets en Kaartjes
  { name: 'Vrije tijd', ids: [784, 1099, 856, 1984] },
  // Boeken, Cd's en Dvd's, Muziek en Instrumenten
  { name: 'Boeken en muziek', ids: [201, 1744, 728] },
  // Antiek en Kunst, Verzamelen, Postzegels en Munten
  { name: 'Verzamelen', ids: [1, 895, 1784] },
  // Diensten en Vakmensen, Vacatures, Zakelijke goederen, Contacten en Berichten, Diversen
  { name: 'Overig', ids: [1098, 167, 1085, 378, 428] },
];

const COLUMNS = 4;
const ROOT = '.mpf-group-categories';
const FOLDOUT = `${ROOT} .hz-CategoryMenuBar-list`;
export const DROPDOWN = '.hz-Options-container[aria-labelledby="categoryId"]';
/** On a category page the dropdown lists that category's subcategories; those stay as they are. */
const GROUPED_DROPDOWN = `${DROPDOWN}.mpf-cat-grouped`;
const TOP_LEVEL_IDS = new Set(CATEGORY_GROUPS.flatMap((g) => g.ids));

/**
 * Stylesheet that regroups both menus without touching the site's own elements:
 * the foldout becomes a grid in bands of four groups (each first item carries the
 * group name), the dropdown a flex column ordered by group.
 */
export function categoryCss(): string {
  const rules: string[] = [
    `${FOLDOUT} { display: grid !important; grid-template-columns: repeat(${COLUMNS}, 1fr); column-count: auto !important; height: auto !important; column-gap: 24px; }`,
    `${FOLDOUT} > li { grid-row: 99; }`,
    `${FOLDOUT} > li.mpf-cat-first::before { content: attr(data-mpf-group); display: block; margin: 12px 0 4px; font-weight: 700; font-size: 13px; color: #2d3c4d; }`,
    `${ROOT} ${GROUPED_DROPDOWN} { display: flex !important; flex-direction: column; }`,
    `${ROOT} ${GROUPED_DROPDOWN} > .hz-Custom-Option { order: 10000; }`,
    `${ROOT} ${GROUPED_DROPDOWN} > .hz-Custom-Option[data-value="0"] { order: 0; }`,
    `${ROOT} ${GROUPED_DROPDOWN} > .mpf-cat-heading { padding: 10px 12px 2px; font-weight: 700; font-size: 12px; color: #6b6b6b; text-transform: uppercase; letter-spacing: 0.03em; pointer-events: none; }`,
  ];

  let bandStart = 1;
  for (let band = 0; band * COLUMNS < CATEGORY_GROUPS.length; band++) {
    const groups = CATEGORY_GROUPS.slice(band * COLUMNS, (band + 1) * COLUMNS);
    groups.forEach((group, column) => {
      group.ids.forEach((id, i) => {
        rules.push(
          `${FOLDOUT} > li:has(> .hz-CategoryMenuBar-Item > a[href^="/cp/${id}/"]) { grid-column: ${column + 1}; grid-row: ${bandStart + i}; }`,
        );
      });
    });
    bandStart += Math.max(...groups.map((g) => g.ids.length));
  }

  CATEGORY_GROUPS.forEach((group, g) => {
    rules.push(`${ROOT} ${GROUPED_DROPDOWN} > .mpf-cat-heading[data-group="${g}"] { order: ${(g + 1) * 100}; }`);
    group.ids.forEach((id, i) => {
      rules.push(`${ROOT} ${GROUPED_DROPDOWN} > .hz-Custom-Option[data-value="${id}"] { order: ${(g + 1) * 100 + 1 + i}; }`);
    });
  });
  return rules.join('\n');
}

const FIRST_IDS = new Map(CATEGORY_GROUPS.map((g) => [g.ids[0], g.name]));

/**
 * Adds the group names: as a data attribute on the first foldout item of each group
 * (shown by the stylesheet), and as heading elements in the dropdown, which the site
 * rebuilds every time it opens.
 */
export function labelCategoryMenus(root: ParentNode) {
  for (const li of root.querySelectorAll<HTMLElement>('.hz-CategoryMenuBar-list > li:not(.mpf-cat-first)')) {
    const id = Number(/^\/cp\/(\d+)\//.exec(li.querySelector('a')?.getAttribute('href') ?? '')?.[1]);
    const name = FIRST_IDS.get(id);
    if (!name) continue;
    li.classList.add('mpf-cat-first');
    li.dataset.mpfGroup = name;
  }

  const dropdown = root.querySelector(DROPDOWN);
  if (!dropdown) return;
  const options = [...dropdown.querySelectorAll<HTMLElement>(':scope > .hz-Custom-Option')];
  const topLevel = options.filter((o) => TOP_LEVEL_IDS.has(Number(o.dataset.value))).length;
  const grouped = topLevel > TOP_LEVEL_IDS.size / 2;
  if (dropdown.classList.contains('mpf-cat-grouped') !== grouped) dropdown.classList.toggle('mpf-cat-grouped', grouped);
  if (!grouped) {
    for (const heading of dropdown.querySelectorAll(':scope > .mpf-cat-heading')) heading.remove();
    return;
  }
  if (!dropdown.querySelector(':scope > .mpf-cat-heading')) {
    CATEGORY_GROUPS.forEach((group, g) => {
      const heading = document.createElement('div');
      heading.className = 'mpf-cat-heading';
      heading.dataset.group = String(g);
      heading.setAttribute('role', 'presentation');
      heading.textContent = group.name;
      dropdown.append(heading);
    });
  }
}
