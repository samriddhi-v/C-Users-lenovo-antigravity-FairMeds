import type {
  DeliveryFeedbackRecord,
  SupplierOrder,
  SupplierProfile,
} from '../types/fairmeds';
import {
  formatIssueCategoryLabel,
  isFeedbackEligibleForRanking,
} from './deliveryFeedback';

export type SupplierGrade = 'A' | 'B' | 'C' | 'D';

export type SupplierVerificationStatus =
  | 'Verified – Good Standing'
  | 'Verified – Under Review'
  | 'Pending Credential Check'
  | 'Verification Suspended'
  | 'Verification Revoked';

export interface SupplierFaultBreakdown {
  onTimeCount: number;
  lateCount: number;
  missingItemsCount: number;
  incorrectProductCount: number;
  damagedCount: number;
  qualityConcernCount: number;
  issuesOtherCount: number;
  disputedCount: number;
  faultyOrdersCount: number;
  totalFaultSeverity: number;
  repeatPenalty: number;
  timelyBonus: number;
  totalPenalty: number;
  fulfillmentReliabilityPercent: number | null;
}

export interface SupplierScoreAuditEntry {
  orderId?: string;
  feedbackId?: string;
  dateLabel: string;
  event: string;
  impact: number;
  severity: 'positive' | 'minor' | 'moderate' | 'serious';
  detail: string;
}

export interface RankedSupplier {
  supplier: SupplierProfile;
  confirmedOrdersCount: number;
  disputedOrdersCount: number;
  unconfirmedOrdersCount: number;
  confirmedFeedbackCount: number;
  pendingFeedbackCount: number;
  rejectedFeedbackCount: number;
  resolvedFeedbackCount: number;
  ignoredDuplicateFeedbackCount: number;
  rawOnTimePercent: number;
  rawCorrectPercent: number;
  smoothedOnTimeRate: number; // 0..100
  smoothedCorrectRate: number; // 0..100
  baseScore: number; // Bayesian baseline before confirmed feedback adjustments
  deterministicScore: number; // 0..100 final reliability score
  grade: SupplierGrade;
  verificationStatus: SupplierVerificationStatus;
  verificationTone: 'success' | 'warn' | 'danger';
  verificationReason: string;
  faultBreakdown: SupplierFaultBreakdown;
  auditTrail: SupplierScoreAuditEntry[];
  hasLimitedEvidence: boolean;
  explanation: string;
}

const PRIOR_STRENGTH_M = 10;

function round1(val: number): number {
  return Math.round(val * 10) / 10;
}

function clamp(val: number, min: number, max: number): number {
  return Math.min(max, Math.max(min, val));
}

function computeGrade(score: number): SupplierGrade {
  if (score >= 85) return 'A';
  if (score >= 72) return 'B';
  if (score >= 58) return 'C';
  return 'D';
}

/**
 * Evaluates strictly a single *confirmed* structured DeliveryFeedbackRecord.
 * Never inspects free-text regexes on order notes or disputeReason.
 */
function evaluateConfirmedFeedback(
  fb: DeliveryFeedbackRecord,
  order: SupplierOrder
): {
  onTime: boolean;
  late: boolean;
  missing: boolean;
  incorrect: boolean;
  damaged: boolean;
  qualityConcern: boolean;
  otherIssue: boolean;
  disputed: boolean;
  faulty: boolean;
  severityWeight: number;
  impact: number;
  entry: SupplierScoreAuditEntry | null;
} {
  const isOrderDisputed = order.status === 'disputed';
  const cats = new Set(fb.issueCategories || []);
  const dateLabel = fb.reviewedAt || fb.submittedAt || order.dateLabel || '';

  if (fb.outcome === 'not_yet_received') {
    return {
      onTime: false,
      late: false,
      missing: false,
      incorrect: false,
      damaged: false,
      qualityConcern: false,
      otherIssue: false,
      disputed: false,
      faulty: false,
      severityWeight: 0,
      impact: 0,
      entry: null,
    };
  }

  const hasIncorrect = cats.has('incorrect_products');
  const hasDamaged = cats.has('damaged_packaging');
  const hasQuality = cats.has('quality_concern');
  const hasMissing = cats.has('missing_items');
  const hasLate = fb.outcome === 'late' || cats.has('late_delivery');
  const hasOther = cats.has('other');

  if (
    fb.outcome === 'on_time' &&
    !hasIncorrect &&
    !hasDamaged &&
    !hasQuality &&
    !hasMissing &&
    !hasLate &&
    !hasOther
  ) {
    return {
      onTime: true,
      late: false,
      missing: false,
      incorrect: false,
      damaged: false,
      qualityConcern: false,
      otherIssue: false,
      disputed: false,
      faulty: false,
      severityWeight: 0,
      impact: 2,
      entry: {
        orderId: order.id,
        feedbackId: fb.id,
        dateLabel,
        event: 'Confirmed On-Time Delivery',
        impact: 2,
        severity: 'positive',
        detail: fb.note || `Confirmed on-time fulfillment (${order.itemsSummary})`,
      },
    };
  }

  let penalty = 0;
  let severityWeight = 0;
  const labels: string[] = [];

  if (hasIncorrect) {
    penalty = Math.max(penalty, 6.5);
    severityWeight = Math.max(severityWeight, 2.5);
    labels.push(formatIssueCategoryLabel('incorrect_products'));
  }
  if (hasQuality) {
    penalty = Math.max(penalty, 6.5);
    severityWeight = Math.max(severityWeight, 2.5);
    labels.push(formatIssueCategoryLabel('quality_concern'));
  }
  if (hasDamaged) {
    penalty = Math.max(penalty, 6.0);
    severityWeight = Math.max(severityWeight, 2.5);
    labels.push(formatIssueCategoryLabel('damaged_packaging'));
  }
  if (hasMissing) {
    penalty = Math.max(penalty, 5.5);
    severityWeight = Math.max(severityWeight, 2.0);
    labels.push(formatIssueCategoryLabel('missing_items'));
  }
  if (hasLate) {
    if (penalty === 0) {
      penalty = 2.5;
      severityWeight = 1.0;
    } else {
      penalty += 1.0;
      severityWeight += 0.5;
    }
    labels.push(formatIssueCategoryLabel('late_delivery'));
  }
  const otherIssue = hasOther || (fb.outcome === 'received_with_issues' && labels.length === 0);
  if (otherIssue) {
    if (penalty === 0) {
      penalty = 4.5;
      severityWeight = 1.5;
    }
    labels.push('Other confirmed issue');
  }
  if (isOrderDisputed) {
    penalty += 1.0;
    severityWeight += 0.5;
    labels.push('Linked disputed order');
  }

  const auditSeverity: SupplierScoreAuditEntry['severity'] =
    isOrderDisputed || severityWeight >= 2.5
      ? 'serious'
      : severityWeight >= 2
      ? 'moderate'
      : 'minor';

  return {
    onTime: false,
    late: hasLate,
    missing: hasMissing,
    incorrect: hasIncorrect,
    damaged: hasDamaged,
    qualityConcern: hasQuality,
    otherIssue,
    disputed: isOrderDisputed,
    faulty: true,
    severityWeight,
    impact: -round1(penalty),
    entry: {
      orderId: order.id,
      feedbackId: fb.id,
      dateLabel,
      event: `Confirmed: ${labels.join(' · ')}`,
      impact: -round1(penalty),
      severity: auditSeverity,
      detail: fb.note || `Confirmed issue on order ${order.id}`,
    },
  };
}

/**
 * Separates credential verification status from dynamic reliability ranking.
 * CRITICAL: Unverified complaints and feedback scores NEVER auto-suspend or
 * revoke a supplier's Drug Licence / GST verification status.
 */
function determineVerificationStatus(
  supplier: SupplierProfile,
  faults: SupplierFaultBreakdown,
  pendingFeedbackCount: number
): {
  status: SupplierVerificationStatus;
  tone: 'success' | 'warn' | 'danger';
  reason: string;
} {
  const credentialsPending =
    supplier.drugLicenceStatus !== 'verified' || supplier.gstStatus !== 'verified';

  if (credentialsPending) {
    const missingLabel =
      supplier.drugLicenceStatus !== 'verified' && supplier.gstStatus !== 'verified'
        ? 'Drug Licence & GST'
        : supplier.drugLicenceStatus !== 'verified'
        ? 'Drug Licence'
        : 'GST';
    return {
      status: 'Pending Credential Check',
      tone: 'warn',
      reason: `${missingLabel} verification is pending manual review. Rankings stay fair using Bayesian smoothing.`,
    };
  }

  // Advisory review flag only — requires multiple *confirmed* feedback faults.
  // Never auto-suspends or revokes verification.
  if (faults.faultyOrdersCount >= 2 || faults.totalFaultSeverity >= 2.5) {
    return {
      status: 'Verified – Under Review',
      tone: 'warn',
      reason: `Credentials remain verified; ${faults.faultyOrdersCount} confirmed feedback issue${
        faults.faultyOrdersCount === 1 ? '' : 's'
      } flagged for advisory review. Formal suspension/revocation requires manual compliance review.`,
    };
  }

  if (faults.faultyOrdersCount === 1 && faults.lateCount === 1) {
    return {
      status: 'Verified – Good Standing',
      tone: 'success',
      reason:
        'Single confirmed late delivery recorded; overall credential verification remains in good standing.',
    };
  }

  if (pendingFeedbackCount > 0) {
    return {
      status: 'Verified – Good Standing',
      tone: 'success',
      reason: `Verified credentials. ${pendingFeedbackCount} feedback report${
        pendingFeedbackCount === 1 ? ' is' : 's are'
      } awaiting review and do not affect standing.`,
    };
  }

  return {
    status: 'Verified – Good Standing',
    tone: 'success',
    reason:
      faults.onTimeCount > 0
        ? `Verified credentials with ${faults.onTimeCount} confirmed on-time delivery report${
            faults.onTimeCount === 1 ? '' : 's'
          }.`
        : 'Verified credentials and no confirmed delivery faults recorded.',
  };
}

/**
 * Deterministic, size-neutral Bayesian-smoothed supplier ranking + confirmed-feedback grading.
 * Single source of truth for supplier score, grade, verification standing, and audit trail.
 *
 * Ranking integrity guarantees:
 * - Preserves Bayesian smoothing (m=10), credentials (DL: 10, GST: 5), and proximity (max 5).
 * - Consumes ONLY eligible `confirmed` DeliveryFeedbackRecord entries linked to a matching order.
 * - Counts at most ONE confirmed feedback record per orderId.
 * - Pending and rejected feedback NEVER penalise or credit a supplier.
 * - Does NOT inspect free-text regexes on order notes/disputeReason.
 * - Does NOT auto-suspend or revoke verification status.
 * - Applies deterministic multi-key tie-breaking.
 */
export function rankSuppliersDeterministically(
  suppliers: SupplierProfile[],
  orders: SupplierOrder[],
  deliveryFeedback: DeliveryFeedbackRecord[] = []
): RankedSupplier[] {
  const orderById = new Map<string, SupplierOrder>();
  for (const ord of orders) {
    if (!orderById.has(ord.id)) {
      orderById.set(ord.id, ord);
    }
  }

  const totalConfirmedPop = suppliers.reduce(
    (acc, s) => acc + Math.max(0, s.confirmedOrdersCount),
    0
  );
  const popOnTimeSuccess = suppliers.reduce(
    (acc, s) => acc + (s.onTimeRate / 100) * Math.max(0, s.confirmedOrdersCount),
    0
  );
  const popCorrectSuccess = suppliers.reduce(
    (acc, s) => acc + (s.accuracyRate / 100) * Math.max(0, s.confirmedOrdersCount),
    0
  );

  const pOnTime = totalConfirmedPop > 0 ? popOnTimeSuccess / totalConfirmedPop : 0.88;
  const pCorrect = totalConfirmedPop > 0 ? popCorrectSuccess / totalConfirmedPop : 0.9;

  // Deterministic ordering before per-order deduplication
  const sortedFeedback = [...deliveryFeedback].sort((a, b) => a.id.localeCompare(b.id));

  const ranked = suppliers.map((s) => {
    const n = Math.max(0, s.confirmedOrdersCount);
    const sOnTime = (s.onTimeRate / 100) * n;
    const sCorrect = (s.accuracyRate / 100) * n;

    // Bayesian smoothed baseline rates (size-neutral so small/new suppliers stay fair)
    const smoothedOnTime = ((sOnTime + PRIOR_STRENGTH_M * pOnTime) / (n + PRIOR_STRENGTH_M)) * 100;
    const smoothedCorrect = ((sCorrect + PRIOR_STRENGTH_M * pCorrect) / (n + PRIOR_STRENGTH_M)) * 100;

    const credentialPoints =
      (s.drugLicenceStatus === 'verified' ? 10 : 0) + (s.gstStatus === 'verified' ? 5 : 0);
    const proximityPoints = Math.max(0, 5 - s.distanceKm * 0.4);
    const baseScore = round1(
      smoothedOnTime * 0.4 + smoothedCorrect * 0.4 + credentialPoints + proximityPoints
    );

    const relatedOrders = orders.filter((o) => o.supplierId === s.id);
    const unconfirmedOrdersCount = relatedOrders.filter((o) => o.status === 'ordered').length;
    const disputedOrdersCount = relatedOrders.filter((o) => o.status === 'disputed').length;

    const faultBreakdown: SupplierFaultBreakdown = {
      onTimeCount: 0,
      lateCount: 0,
      missingItemsCount: 0,
      incorrectProductCount: 0,
      damagedCount: 0,
      qualityConcernCount: 0,
      issuesOtherCount: 0,
      disputedCount: 0,
      faultyOrdersCount: 0,
      totalFaultSeverity: 0,
      repeatPenalty: 0,
      timelyBonus: 0,
      totalPenalty: 0,
      fulfillmentReliabilityPercent: null,
    };

    const auditTrail: SupplierScoreAuditEntry[] = [];
    const seenConfirmedOrderIds = new Set<string>();
    let confirmedFeedbackCount = 0;
    let pendingFeedbackCount = 0;
    let rejectedFeedbackCount = 0;
    let resolvedFeedbackCount = 0;
    let ignoredDuplicateFeedbackCount = 0;
    let rawPenaltySum = 0;
    let rawBonusSum = 0;

    for (const fb of sortedFeedback) {
      if (fb.supplierId !== s.id) continue;
      const ord = orderById.get(fb.orderId);
      // Ignore cross-pharmacy / nonexistent / cross-supplier feedback
      if (!ord || ord.pharmacyId !== fb.pharmacyId || ord.supplierId !== fb.supplierId) {
        continue;
      }

      if (fb.reviewStatus === 'pending') {
        pendingFeedbackCount += 1;
        continue;
      }
      if (fb.reviewStatus === 'rejected') {
        rejectedFeedbackCount += 1;
        continue;
      }
      if (fb.reviewStatus === 'resolved') {
        resolvedFeedbackCount += 1;
        continue;
      }

      if (!isFeedbackEligibleForRanking(fb, orderById, s.id)) continue;

      // Enforce at most 1 confirmed feedback record per order
      if (seenConfirmedOrderIds.has(fb.orderId)) {
        ignoredDuplicateFeedbackCount += 1;
        continue;
      }
      seenConfirmedOrderIds.add(fb.orderId);
      confirmedFeedbackCount += 1;

      const outcome = evaluateConfirmedFeedback(fb, ord);
      if (outcome.onTime) {
        faultBreakdown.onTimeCount += 1;
        rawBonusSum += outcome.impact;
      }
      if (outcome.late) faultBreakdown.lateCount += 1;
      if (outcome.missing) faultBreakdown.missingItemsCount += 1;
      if (outcome.incorrect) faultBreakdown.incorrectProductCount += 1;
      if (outcome.damaged) faultBreakdown.damagedCount += 1;
      if (outcome.qualityConcern) faultBreakdown.qualityConcernCount += 1;
      if (outcome.otherIssue) faultBreakdown.issuesOtherCount += 1;
      if (outcome.disputed) faultBreakdown.disputedCount += 1;
      if (outcome.faulty) {
        faultBreakdown.faultyOrdersCount += 1;
        faultBreakdown.totalFaultSeverity = round1(
          faultBreakdown.totalFaultSeverity + outcome.severityWeight
        );
        rawPenaltySum += Math.abs(outcome.impact);
      }
      if (outcome.entry) {
        auditTrail.push(outcome.entry);
      }
    }

    // Progressive penalty only for repeated *confirmed* delivery faults
    if (faultBreakdown.faultyOrdersCount >= 2) {
      const repeatPen = Math.min(18, (faultBreakdown.faultyOrdersCount - 1) * 3);
      faultBreakdown.repeatPenalty = round1(repeatPen);
      rawPenaltySum += repeatPen;
      auditTrail.push({
        dateLabel: 'Escalation',
        event: 'Repeated confirmed fault escalation',
        impact: -round1(repeatPen),
        severity: faultBreakdown.faultyOrdersCount >= 3 ? 'serious' : 'moderate',
        detail: `Progressive reliability penalty applied across ${faultBreakdown.faultyOrdersCount} confirmed faulty deliveries.`,
      });
    }

    const evaluatedFeedbackCount = faultBreakdown.onTimeCount + faultBreakdown.faultyOrdersCount;
    if (evaluatedFeedbackCount > 0) {
      faultBreakdown.fulfillmentReliabilityPercent = Math.round(
        (faultBreakdown.onTimeCount / evaluatedFeedbackCount) * 100
      );
    }

    // Cap timely bonus so a few reports cannot mask missing credentials or confirmed faults
    faultBreakdown.timelyBonus = round1(Math.min(8, rawBonusSum));
    faultBreakdown.totalPenalty = round1(rawPenaltySum);

    const finalScore = round1(
      clamp(baseScore + faultBreakdown.timelyBonus - faultBreakdown.totalPenalty, 0, 100)
    );
    const grade = computeGrade(finalScore);
    const verification = determineVerificationStatus(s, faultBreakdown, pendingFeedbackCount);

    auditTrail.sort((a, b) => {
      if (a.dateLabel === 'Escalation') return -1;
      if (b.dateLabel === 'Escalation') return 1;
      return b.dateLabel.localeCompare(a.dateLabel);
    });

    const hasLimitedEvidence = n < 15 && confirmedFeedbackCount < 5;
    const roundedOnTime = round1(smoothedOnTime);
    const roundedCorrect = round1(smoothedCorrect);

    const adjustmentParts: string[] = [];
    if (faultBreakdown.timelyBonus > 0) {
      adjustmentParts.push(`+${faultBreakdown.timelyBonus} confirmed on-time`);
    }
    if (faultBreakdown.totalPenalty > 0) {
      adjustmentParts.push(`-${faultBreakdown.totalPenalty} confirmed faults`);
    }

    const pendingNote =
      pendingFeedbackCount > 0
        ? ` ${pendingFeedbackCount} pending report${pendingFeedbackCount === 1 ? '' : 's'} excluded until reviewed.`
        : '';

    const explanation =
      adjustmentParts.length > 0
        ? `Base ${baseScore} (Bayesian prior m=${PRIOR_STRENGTH_M} on ${n} confirmed orders), adjusted ${adjustmentParts.join(', ')} from reviewed feedback.${pendingNote}`
        : hasLimitedEvidence
        ? `${n} confirmed orders — Bayesian smoothing (prior m=${PRIOR_STRENGTH_M}) keeps new or smaller suppliers fairly rated until more reviewed deliveries arrive.${pendingNote}`
        : `Based on ${n} confirmed orders (${s.onTimeRate}% on-time, ${s.accuracyRate}% correct) and ${
            s.drugLicenceStatus === 'verified' ? 'verified Drug Licence' : 'pending credential check'
          }.${pendingNote}`;

    return {
      supplier: s,
      confirmedOrdersCount: n,
      disputedOrdersCount,
      unconfirmedOrdersCount,
      confirmedFeedbackCount,
      pendingFeedbackCount,
      rejectedFeedbackCount,
      resolvedFeedbackCount,
      ignoredDuplicateFeedbackCount,
      rawOnTimePercent: s.onTimeRate,
      rawCorrectPercent: s.accuracyRate,
      smoothedOnTimeRate: roundedOnTime,
      smoothedCorrectRate: roundedCorrect,
      baseScore,
      deterministicScore: finalScore,
      grade,
      verificationStatus: verification.status,
      verificationTone: verification.tone,
      verificationReason: verification.reason,
      faultBreakdown,
      auditTrail,
      hasLimitedEvidence,
      explanation,
    };
  });

  // Deterministic multi-key tie-breaking
  return ranked.sort((a, b) => {
    if (b.deterministicScore !== a.deterministicScore) {
      return b.deterministicScore - a.deterministicScore;
    }
    if (b.confirmedOrdersCount !== a.confirmedOrdersCount) {
      return b.confirmedOrdersCount - a.confirmedOrdersCount;
    }
    if (a.supplier.distanceKm !== b.supplier.distanceKm) {
      return a.supplier.distanceKm - b.supplier.distanceKm;
    }
    const nameDiff = a.supplier.name.localeCompare(b.supplier.name);
    if (nameDiff !== 0) return nameDiff;
    return a.supplier.id.localeCompare(b.supplier.id);
  });
}
