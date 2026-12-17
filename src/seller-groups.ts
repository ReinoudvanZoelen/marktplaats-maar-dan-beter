export interface SellerGroups {
  /** Index of each folded-away listing → index of its group's first listing. */
  folded: Map<number, number>;
  /** Index of a group's first listing → number of listings folded under it. */
  extra: Map<number, number>;
}

/** A seller needs this many ads on one page before the rest are folded away. */
export const MIN_GROUP_SIZE = 3;

/**
 * Groups the listings on a page by seller: the first stays, the others fold under it.
 * `sellers` holds one key per listing in page order; undefined skips a listing
 * (already hidden, or seller unknown).
 */
export function groupBySeller(sellers: (string | undefined)[], minSize = MIN_GROUP_SIZE): SellerGroups {
  const bySeller = new Map<string, number[]>();
  sellers.forEach((seller, i) => {
    if (seller === undefined) return;
    const list = bySeller.get(seller);
    if (list) list.push(i);
    else bySeller.set(seller, [i]);
  });
  const groups: SellerGroups = { folded: new Map(), extra: new Map() };
  for (const [first, ...rest] of bySeller.values()) {
    if (rest.length + 1 < minSize) continue;
    groups.extra.set(first, rest.length);
    for (const i of rest) groups.folded.set(i, first);
  }
  return groups;
}
