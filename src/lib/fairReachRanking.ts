import type { SupplierOrder, SupplierProfile } from '../types/fairmeds';

export interface RankedSupplier {
  supplier: SupplierProfile;
  confirmedOrdersCount: number;
  disputedOrdersCount: number;
  unconfirmedOrdersCount: number;
  rawOnTimePercent: number;
  rawCorrectPercent: number;
  smoothedOnTimeRate: number; // 0..100
  smoothedCorrectRate: number; // 0..100
  deterministicScore: number; // 0..100
  hasLimitedEvidence: boolean;
  explanation: string;
}

const PRIOR_STRENGTH_M = 10;

/**
 * Deterministic, size-neutral Bayesian-smoothed supplier ranking algorithm.
 * Uses NO LLM or modelled predictions.
 * Formula: Smoothed success rate = (s + m * p) / (n + m)
 */
export function rankSuppliersDeterministically(
  suppliers: SupplierProfile[],
  orders: SupplierOrder[]
): RankedSupplier[] {
  // Compute population baseline rates p from suppliers with confirmed order history
  const totalConfirmedPop = suppliers.reduce((acc, s) => acc + Math.max(0, s.confirmedOrdersCount), 0);
  const popOnTimeSuccess = suppliers.reduce(
    (acc, s) => acc + (s.onTimeRate / 100) * Math.max(0, s.confirmedOrdersCount),
    0
  );
  const popCorrectSuccess = suppliers.reduce(
    (acc, s) => acc + (s.accuracyRate / 100) * Math.max(0, s.confirmedOrdersCount),
    0
  );

  const pOnTime = totalConfirmedPop > 0 ? popOnTimeSuccess / totalConfirmedPop : 0.88;
  const pCorrect = totalConfirmedPop > 0 ? popCorrectSuccess / totalConfirmedPop : 0.90;

  const ranked = suppliers.map((s) => {
    const n = Math.max(0, s.confirmedOrdersCount);
    const sOnTime = (s.onTimeRate / 100) * n;
    const sCorrect = (s.accuracyRate / 100) * n;

    // Bayesian smoothed rates
    const smoothedOnTime = ((sOnTime + PRIOR_STRENGTH_M * pOnTime) / (n + PRIOR_STRENGTH_M)) * 100;
    const smoothedCorrect = ((sCorrect + PRIOR_STRENGTH_M * pCorrect) / (n + PRIOR_STRENGTH_M)) * 100;

    // Order audit breakdown from current store orders
    const relatedOrders = orders.filter((o) => o.supplierId === s.id);
    const disputedOrdersCount = relatedOrders.filter((o) => o.status === 'disputed').length;
    const unconfirmedOrdersCount = relatedOrders.filter((o) => o.status === 'ordered').length;

    // Size-neutral deterministic composite score:
    // 40% smoothed on-time + 40% smoothed order accuracy + 15% verified credentials + 5% proximity
    const credentialPoints =
      (s.drugLicenceStatus === 'verified' ? 10 : 0) + (s.gstStatus === 'verified' ? 5 : 0);
    const proximityPoints = Math.max(0, 5 - s.distanceKm * 0.4);
    const score =
      smoothedOnTime * 0.4 +
      smoothedCorrect * 0.4 +
      credentialPoints +
      proximityPoints;

    const hasLimitedEvidence = n < 15;
    const roundedOnTime = Math.round(smoothedOnTime * 10) / 10;
    const roundedCorrect = Math.round(smoothedCorrect * 10) / 10;
    const roundedScore = Math.round(score * 10) / 10;

    const explanation = hasLimitedEvidence
      ? `${n} confirmed orders — Bayesian smoothing (prior strength m=${PRIOR_STRENGTH_M}) moderates raw ${s.onTimeRate}%/${s.accuracyRate}% toward baseline until more deliveries are confirmed.`
      : `Based on ${n} pharmacy-confirmed orders (${s.onTimeRate}% on-time, ${s.accuracyRate}% correct) and ${
          s.drugLicenceStatus === 'verified' ? 'verified Drug Licence' : 'pending verification'
        }.`;

    return {
      supplier: s,
      confirmedOrdersCount: n,
      disputedOrdersCount,
      unconfirmedOrdersCount,
      rawOnTimePercent: s.onTimeRate,
      rawCorrectPercent: s.accuracyRate,
      smoothedOnTimeRate: roundedOnTime,
      smoothedCorrectRate: roundedCorrect,
      deterministicScore: roundedScore,
      hasLimitedEvidence,
      explanation,
    };
  });

  return ranked.sort((a, b) => b.deterministicScore - a.deterministicScore);
}
