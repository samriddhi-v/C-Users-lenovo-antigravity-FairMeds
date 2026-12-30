import assert from 'node:assert/strict';
import {
  buildDeliveryFeedbackId,
  isValidDeliveryFeedbackRecord,
  validateDeliveryFeedbackInput,
  validateDeliveryFeedbackTransition,
} from './deliveryFeedback';
import { isValidPharmacyDemoState, PHARMACY_DEMO_SCHEMA_VERSION } from './demoPersistence';
import { createInitialDemoState } from './demoStore';
import { rankSuppliersDeterministically } from './fairReachRanking';
import type { DeliveryFeedbackRecord, SupplierOrder, SupplierProfile } from '../types/fairmeds';

function makeSupplier(overrides: Partial<SupplierProfile> = {}): SupplierProfile {
  return {
    id: 'sup_a',
    name: 'Alpha Pharma',
    city: 'Kesariyapur',
    distanceKm: 5,
    drugLicenceStatus: 'verified',
    gstStatus: 'verified',
    confirmedOrdersCount: 10,
    onTimeRate: 90,
    accuracyRate: 90,
    isNewSmallSupplier: false,
    specialties: ['general'],
    catalogSummary: ['Paracetamol'],
    businessContact: '9999900001',
    locality: 'Main Market',
    isPublic: true,
    ownerId: 'sup_a_owner',
    ...overrides,
  };
}

function makeOrder(overrides: Partial<SupplierOrder> = {}): SupplierOrder {
  return {
    id: 'ord_1',
    pharmacyId: 'pharm_1',
    ownerId: 'pharm_1',
    supplierId: 'sup_a',
    supplierName: 'Alpha Pharma',
    itemsSummary: 'Dolo 650 (10 strips)',
    totalAmount: 500,
    status: 'delivered',
    disputeReason: '',
    dateLabel: '2026-12-20',
    ...overrides,
  };
}

function makeFeedback(overrides: Partial<DeliveryFeedbackRecord> = {}): DeliveryFeedbackRecord {
  return {
    id: 'pharm_1__ord_1',
    pharmacyId: 'pharm_1',
    supplierId: 'sup_a',
    orderId: 'ord_1',
    submitterId: 'pharm_1',
    submittedAt: '2026-12-20 12:00',
    outcome: 'received_with_issues',
    issueCategories: ['damaged_packaging'],
    note: 'Damaged carton',
    reviewStatus: 'pending',
    ...overrides,
  };
}

let passed = 0;
function test(name: string, fn: () => void) {
  fn();
  passed += 1;
  console.log(`  PASS  ${name}`);
}

console.log('Running FairMeds Phase 2 Unit Tests...');

// 1. Pending feedback must NOT penalise supplier
test('1. Pending feedback does not penalise supplier score or verification', () => {
  const s = makeSupplier();
  const o = makeOrder();
  const baseline = rankSuppliersDeterministically([s], [o], [])[0];
  const withPending = rankSuppliersDeterministically([s], [o], [makeFeedback({ reviewStatus: 'pending' })])[0];
  assert.equal(withPending.deterministicScore, baseline.deterministicScore);
  assert.equal(withPending.grade, baseline.grade);
  assert.equal(withPending.pendingFeedbackCount, 1);
  assert.equal(withPending.confirmedFeedbackCount, 0);
  assert.equal(withPending.verificationStatus, 'Verified – Good Standing');
});

// 2. Rejected feedback must NOT penalise supplier
test('2. Rejected feedback does not penalise supplier', () => {
  const s = makeSupplier();
  const o = makeOrder();
  const baseline = rankSuppliersDeterministically([s], [o], [])[0];
  const withRejected = rankSuppliersDeterministically([s], [o], [makeFeedback({ reviewStatus: 'rejected' })])[0];
  assert.equal(withRejected.deterministicScore, baseline.deterministicScore);
  assert.equal(withRejected.rejectedFeedbackCount, 1);
  assert.equal(withRejected.confirmedFeedbackCount, 0);
});

// 3. Confirmed feedback counts once and affects score; free-text order disputeReason is NOT scored
test('3. Confirmed structured feedback adjusts score; raw disputeReason regexes ignored', () => {
  const s = makeSupplier();
  const o = makeOrder({
    status: 'disputed',
    disputeReason: 'missing incorrect wrong damaged broken late delay',
  });
  const withoutFb = rankSuppliersDeterministically([s], [o], [])[0];
  assert.equal(withoutFb.deterministicScore, withoutFb.baseScore);
  assert.equal(withoutFb.faultBreakdown.faultyOrdersCount, 0);

  const withConfirmed = rankSuppliersDeterministically(
    [s],
    [o],
    [makeFeedback({ reviewStatus: 'confirmed', issueCategories: ['damaged_packaging'] })]
  )[0];
  assert.ok(withConfirmed.deterministicScore < withoutFb.baseScore);
  assert.equal(withConfirmed.confirmedFeedbackCount, 1);
  assert.equal(withConfirmed.faultBreakdown.damagedCount, 1);
  assert.equal(withConfirmed.faultBreakdown.missingItemsCount, 0);
});

// 4. Duplicate feedback rejected on submission AND deduplicated in ranking
test('4. Duplicate feedback per order rejected and deduplicated in ranking', () => {
  const o = makeOrder();
  const existing = [makeFeedback({ id: buildDeliveryFeedbackId('pharm_1', 'ord_1')! })];
  const dupAttempt = validateDeliveryFeedbackInput({
    pharmacyId: 'pharm_1',
    order: o,
    submitterId: 'pharm_1',
    outcome: 'on_time',
    existingFeedback: existing,
  });
  assert.equal(dupAttempt.ok, false);

  const s = makeSupplier();
  const ranked = rankSuppliersDeterministically([s], [o], [
    makeFeedback({ id: 'pharm_1__ord_1', reviewStatus: 'confirmed', outcome: 'on_time', issueCategories: [] }),
    makeFeedback({ id: 'pharm_1__ord_1_dup', reviewStatus: 'confirmed', outcome: 'on_time', issueCategories: [] }),
  ])[0];
  assert.equal(ranked.confirmedFeedbackCount, 1);
  assert.equal(ranked.ignoredDuplicateFeedbackCount, 1);
});

// 5. Cross-supplier feedback rejected in ranking
test('5. Cross-supplier feedback ignored by ranking', () => {
  const sA = makeSupplier({ id: 'sup_a' });
  const oB = makeOrder({ id: 'ord_b', supplierId: 'sup_b' });
  const forged = makeFeedback({ id: 'pharm_1__ord_b', orderId: 'ord_b', supplierId: 'sup_a', reviewStatus: 'confirmed' });
  const ranked = rankSuppliersDeterministically([sA], [oB], [forged])[0];
  assert.equal(ranked.confirmedFeedbackCount, 0);
  assert.equal(ranked.deterministicScore, ranked.baseScore);
});

// 6. Cross-pharmacy feedback rejected on submission and ignored in ranking
test('6. Cross-pharmacy feedback rejected on submission and ignored in ranking', () => {
  const o = makeOrder({ pharmacyId: 'victim_pharm' });
  const res = validateDeliveryFeedbackInput({
    pharmacyId: 'attacker_pharm',
    order: o,
    submitterId: 'attacker_pharm',
    outcome: 'received_with_issues',
    issueCategories: ['missing_items'],
  });
  assert.equal(res.ok, false);

  const ranked = rankSuppliersDeterministically([makeSupplier()], [o], [
    makeFeedback({ pharmacyId: 'attacker_pharm', reviewStatus: 'confirmed' }),
  ])[0];
  assert.equal(ranked.confirmedFeedbackCount, 0);
});

// 7. Self-review rejected
test('7. Submitter cannot self-review feedback', () => {
  const res = validateDeliveryFeedbackTransition({
    existing: makeFeedback({ submitterId: 'user_1', reviewStatus: 'pending' }),
    nextReviewStatus: 'confirmed',
    actorUid: 'user_1',
    isAuthorizedReviewer: true,
    reviewReason: 'Trying to self confirm',
  });
  assert.equal(res.ok, false);
});

// 8. Supplier self-review rejected (and supplier cannot submit feedback about self)
test('8. Supplier owner cannot submit or review feedback about itself', () => {
  const submitRes = validateDeliveryFeedbackInput({
    pharmacyId: 'sup_a_owner',
    order: makeOrder({ pharmacyId: 'sup_a_owner' }),
    submitterId: 'sup_a_owner',
    supplierOwnerId: 'sup_a_owner',
    outcome: 'on_time',
  });
  assert.equal(submitRes.ok, false);

  const reviewRes = validateDeliveryFeedbackTransition({
    existing: makeFeedback({ submitterId: 'pharm_1', reviewStatus: 'pending' }),
    nextReviewStatus: 'rejected',
    actorUid: 'sup_a_owner',
    isAuthorizedReviewer: true,
    supplierOwnerId: 'sup_a_owner',
    reviewReason: 'Rejecting complaint about self',
  });
  assert.equal(reviewRes.ok, false);
});

// 9. Unauthorized reviewer rejected
test('9. Ordinary user cannot review feedback', () => {
  const res = validateDeliveryFeedbackTransition({
    existing: makeFeedback({ submitterId: 'pharm_1', reviewStatus: 'pending' }),
    nextReviewStatus: 'confirmed',
    actorUid: 'other_user',
    isAuthorizedReviewer: false,
    reviewReason: 'Unauthorized',
  });
  assert.equal(res.ok, false);
});

// 10. Terminal review decision locked
test('10. Terminal review decisions cannot be reversed', () => {
  for (const terminal of ['confirmed', 'rejected', 'resolved'] as const) {
    const res = validateDeliveryFeedbackTransition({
      existing: makeFeedback({ submitterId: 'pharm_1', reviewStatus: terminal }),
      nextReviewStatus: terminal === 'confirmed' ? 'rejected' : 'confirmed',
      actorUid: 'admin_uid',
      isAuthorizedReviewer: true,
      reviewReason: 'Attempt reversal',
    });
    assert.equal(res.ok, false);
  }
});

// 11. Note length limit & invalid categories enforced
test('11. Validation enforces max 300-char note and rejects invalid issue categories', () => {
  const o = makeOrder();
  const tooLong = validateDeliveryFeedbackInput({
    pharmacyId: 'pharm_1',
    order: o,
    submitterId: 'pharm_1',
    outcome: 'received_with_issues',
    issueCategories: ['other'],
    note: 'x'.repeat(301),
  });
  assert.equal(tooLong.ok, false);
  assert.equal(isValidDeliveryFeedbackRecord(makeFeedback({ note: 'x'.repeat(301) })), false);
  assert.equal(isValidDeliveryFeedbackRecord(makeFeedback({ outcome: 'on_time', issueCategories: [] })), true);
});

// 12. Supplier without confirmed feedback keeps fair Bayesian prior; new/small supplier not disadvantaged
test('12. No-feedback and new/small suppliers retain fair Bayesian smoothing', () => {
  const big = makeSupplier({ id: 'sup_big', name: 'Big Co', confirmedOrdersCount: 500, onTimeRate: 90, accuracyRate: 90, distanceKm: 5 });
  const smallNew = makeSupplier({ id: 'sup_new', name: 'Small New Co', confirmedOrdersCount: 0, onTimeRate: 0, accuracyRate: 0, isNewSmallSupplier: true, distanceKm: 5 });
  const ranked = rankSuppliersDeterministically([big, smallNew], [], []);
  const newEntry = ranked.find((r) => r.supplier.id === 'sup_new')!;
  assert.equal(newEntry.smoothedOnTimeRate, 90);
  assert.equal(newEntry.smoothedCorrectRate, 90);
  assert.equal(newEntry.deterministicScore, newEntry.baseScore);
  assert.equal(newEntry.verificationStatus, 'Verified – Good Standing');
});

// 13. Unverified or even repeated confirmed complaints NEVER auto-suspend or revoke verification
test('13. Verification status is never auto-suspended or revoked by feedback scores', () => {
  const s = makeSupplier();
  const orders = [1, 2, 3, 4].map((i) => makeOrder({ id: `ord_${i}`, status: 'disputed' }));
  const feedback = orders.map((o) =>
    makeFeedback({
      id: `pharm_1__${o.id}`,
      orderId: o.id,
      reviewStatus: 'confirmed',
      issueCategories: ['incorrect_products', 'damaged_packaging'],
    })
  );
  const ranked = rankSuppliersDeterministically([s], orders, feedback)[0];
  assert.equal(ranked.verificationStatus, 'Verified – Under Review');
  assert.notEqual(ranked.verificationStatus, 'Verification Suspended');
  assert.notEqual(ranked.verificationStatus, 'Verification Revoked');
});

// 14. Demo persistence stays at schema version 4 and accepts legacy v4 snapshots without deliveryFeedback
test('14. Demo schema stays v4 and validates legacy snapshots without deliveryFeedback', () => {
  assert.equal(PHARMACY_DEMO_SCHEMA_VERSION, 4);
  const fresh = createInitialDemoState();
  assert.equal(isValidPharmacyDemoState(fresh), true);
  assert.ok((fresh.deliveryFeedback ?? []).length >= 2);
  const { deliveryFeedback: _omit, ...legacyV4 } = fresh;
  void _omit;
  assert.equal(isValidPharmacyDemoState(legacyV4), true);
  const bad = { ...fresh, deliveryFeedback: [{ id: 'bad/id' }] };
  assert.equal(isValidPharmacyDemoState(bad), false);
});

// 15. Deterministic tie-breaking
test('15. Deterministic multi-key tie-breaking orders consistently', () => {
  const s1 = makeSupplier({ id: 'sup_z', name: 'Zeta', confirmedOrdersCount: 10, distanceKm: 5 });
  const s2 = makeSupplier({ id: 'sup_a', name: 'Alpha', confirmedOrdersCount: 10, distanceKm: 5 });
  const s3 = makeSupplier({ id: 'sup_b', name: 'Beta', confirmedOrdersCount: 25, distanceKm: 5 });
  const ranked = rankSuppliersDeterministically([s1, s2, s3], [], []);
  assert.deepEqual(
    ranked.map((r) => r.supplier.id),
    ['sup_b', 'sup_a', 'sup_z']
  );
});

// 16. Resolved feedback does not impose ongoing active penalty
test('16. Resolved feedback does not impose active penalty', () => {
  const s = makeSupplier();
  const o = makeOrder();
  const ranked = rankSuppliersDeterministically([s], [o], [
    makeFeedback({ reviewStatus: 'resolved', reviewReason: 'Replaced next day' }),
  ])[0];
  assert.equal(ranked.resolvedFeedbackCount, 1);
  assert.equal(ranked.deterministicScore, ranked.baseScore);
});

console.log(`\nALL_PHASE2_TESTS_PASSED { count: ${passed} }`);
