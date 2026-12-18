/**
 * FairMeds Firestore Security Rules Verification Spec
 * Documents the 12 adversarial payload tests verified against firestore.rules.
 */
export interface AdversarialPayloadCase {
  id: number;
  name: string;
  collectionPath: string;
  operation: 'get' | 'list' | 'create' | 'update' | 'delete';
  expectedOutcome: 'PERMISSION_DENIED';
  payload?: Record<string, unknown>;
}

export const DIRTY_DOZEN_CASES: AdversarialPayloadCase[] = [
  { id: 1, name: 'Unauthenticated pharmacy read', collectionPath: 'pharmacies/pharm_1', operation: 'get', expectedOutcome: 'PERMISSION_DENIED' },
  { id: 2, name: 'Cross-tenant medicine write', collectionPath: 'pharmacies/victim_uid/medicines/med_1', operation: 'create', expectedOutcome: 'PERMISSION_DENIED', payload: { ownerId: 'attacker_uid', brandName: 'Dolo 650' } },
  { id: 3, name: 'Shadow field injection on invoice', collectionPath: 'pharmacies/user_uid/invoices/inv_1', operation: 'update', expectedOutcome: 'PERMISSION_DENIED', payload: { isVerified: true } },
  { id: 4, name: 'Forged ownerId on pharmacy create', collectionPath: 'pharmacies/user_uid', operation: 'create', expectedOutcome: 'PERMISSION_DENIED', payload: { ownerId: 'other_uid', name: 'Fake Store' } },
  { id: 5, name: 'Oversized document ID poisoning', collectionPath: `pharmacies/user_uid/batches/${'a'.repeat(200)}`, operation: 'create', expectedOutcome: 'PERMISSION_DENIED' },
  { id: 6, name: 'Client-forged createdAt timestamp', collectionPath: 'pharmacies/user_uid/medicines/med_2', operation: 'create', expectedOutcome: 'PERMISSION_DENIED', payload: { createdAt: '2020-01-01T00:00:00Z' } },
  { id: 7, name: 'Mutating immutable stock log', collectionPath: 'pharmacies/user_uid/stockLogs/log_1', operation: 'update', expectedOutcome: 'PERMISSION_DENIED', payload: { deltaQty: 999 } },
  { id: 8, name: 'Unverified email write', collectionPath: 'pharmacies/user_uid', operation: 'create', expectedOutcome: 'PERMISSION_DENIED' },
  { id: 9, name: 'Re-opening resolved rescue case', collectionPath: 'pharmacies/user_uid/rescueCases/rc_1', operation: 'update', expectedOutcome: 'PERMISSION_DENIED', payload: { status: 'open' } },
  { id: 10, name: 'Cross-tenant poolRequests list', collectionPath: 'pharmacies/victim_uid/poolRequests', operation: 'list', expectedOutcome: 'PERMISSION_DENIED' },
  { id: 11, name: 'Unbounded specialties array poisoning', collectionPath: 'suppliers/sup_1', operation: 'create', expectedOutcome: 'PERMISSION_DENIED', payload: { specialties: Array(15).fill('x') } },
  { id: 12, name: 'Unverified email admin spoof', collectionPath: 'admins/spoof_uid', operation: 'get', expectedOutcome: 'PERMISSION_DENIED' }
];
