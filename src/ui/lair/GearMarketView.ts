import type { AlphaUpgradeSpec } from '../../types';

export function sortMarketUpgrades(specs: readonly AlphaUpgradeSpec[], ownedIds: readonly string[]): AlphaUpgradeSpec[] {
  return [...specs].sort((a, b) => {
    const ao = ownedIds.includes(a.id) ? 1 : 0;
    const bo = ownedIds.includes(b.id) ? 1 : 0;
    if (ao !== bo) return ao - bo;
    return a.supplyCost - b.supplyCost;
  });
}
