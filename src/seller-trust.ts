import type { SellerInfo } from './seller-info';

export type TrustMode = 'off' | 'flag' | 'hide';

export interface TrustOptions {
  /** Warn about sellers without a single review. */
  noReviews: boolean;
  /** Warn about accounts younger than this; 0 turns the check off. */
  minAccountMonths: number;
}

/** Account age in months from the site's wording ("15 jaar", "3 maanden", "2 weken"). */
export function accountMonths(activeFor: string | undefined): number | undefined {
  if (!activeFor) return undefined;
  const text = activeFor.toLowerCase();
  const count = Number(/\d+/.exec(text)?.[0] ?? (/\b(een|1)\b/.test(text) ? 1 : NaN));
  if (/jaar|jaren/.test(text)) return Number.isNaN(count) ? undefined : count * 12;
  if (/maand/.test(text)) return Number.isNaN(count) ? 0 : count;
  // Weeks, days, hours or minutes: younger than a month.
  if (/week|weken|dag|uur|minu/.test(text)) return 0;
  return undefined;
}

/** Why a seller deserves a second look, e.g. ["account van 3 maanden", "geen ervaringen"]. */
export function trustWarnings(info: SellerInfo, options: TrustOptions): string[] {
  const warnings: string[] = [];
  const months = accountMonths(info.activeFor);
  if (options.minAccountMonths > 0 && months !== undefined && months < options.minAccountMonths) {
    warnings.push(`account van ${info.activeFor}`);
  }
  if (options.noReviews && !info.reviewCount) warnings.push('geen ervaringen');
  return warnings;
}
