/**
 * Executable Firestore Security Rules Emulator Test Suite (FairMeds)
 *
 * Covers:
 * - All 12 existing Pharmacy DIRTY_DOZEN_CASES
 * - Core Clinic tenancy, atomic bootstrap, RBAC, PII isolation, immutability,
 *   append-only stockLogs, terminal-state locks, and admin-only verification
 * - C1-A2.2 PO lineItems subcollection isolation, ID matching, validation,
 *   partial/full receipt progression, and parent lifecycle delete/edit locks
 * - Strict Gregorian calendar date validation (incl. leap years) on ClinicBatch
 *
 * Prerequisite: Java (JRE 11+) installed locally.
 * Run:
 *   firebase emulators:exec --only firestore "npx tsx firestore.emulator.test.ts"
 */
import { readFileSync } from 'fs';
import {
  assertFails,
  assertSucceeds,
  initializeTestEnvironment,
  type RulesTestEnvironment,
} from '@firebase/rules-unit-testing';
import {
  collection,
  deleteDoc,
  doc,
  getDoc,
  getDocs,
  query,
  serverTimestamp,
  setDoc,
  updateDoc,
  where,
  writeBatch,
} from 'firebase/firestore';

const PROJECT_ID = 'fairmeds-rules-test';
const ADMIN_EMAIL = 'samriddhiv4@gmail.com';
const OWNER_UID = 'owner_uid';
const OTHER_OWNER_UID = 'other_owner_uid';
const NO_MEMBER_UID = 'no_member_uid';
const NON_MEMBER_UID = 'non_member_uid';
const PHARM_UID = 'pharm_uid';
const PHARM_NO_PERMS_UID = 'pharm_no_perms_uid';
const DOCTOR_UID = 'doctor_uid';
const NURSE_DISPENSE_UID = 'nurse_dispense_uid';
const NURSE_NO_DISPENSE_UID = 'nurse_no_dispense_uid';
const STAFF_UID = 'staff_uid';
const INACTIVE_UID = 'inactive_uid';
const ADMIN_UID = 'admin_uid';
const FIRST_TIME_UID = 'first_time_uid';
const DRAFT_OWNER_UID = 'draft_owner_uid';
const VERIFIED_OWNER_UID = 'verified_owner_uid';
const BOOT_INACTIVE_UID = 'boot_inactive_uid';
const BOOT_BAD_ROLE_UID = 'boot_bad_role_uid';
const BOOT_NO_MANAGE_MEMBERS_UID = 'boot_no_manage_members_uid';
const BOOT_NO_MANAGE_CLINIC_UID = 'boot_no_manage_clinic_uid';
const DOC_OVERPERM_UID = 'doc_overperm_uid';
const NURSE_OVERPERM_UID = 'nurse_overperm_uid';
const STAFF_PERM_UID = 'staff_perm_uid';

const ALL_PERMS = [
  'manage_clinic',
  'manage_members',
  'view_inventory',
  'manage_inventory',
  'dispense_stock',
  'manage_requirements',
  'approve_requirements',
  'manage_orders',
  'view_logs',
  'export_reports',
];

function clinicPayload(ownerId: string, overrides: Record<string, unknown> = {}) {
  return {
    ownerId,
    name: 'FairMeds Care Clinic',
    clinicType: 'polyclinic',
    registrationNo: 'CLN-REG-2026-01',
    gstExempt: true,
    address: '12 MG Road',
    city: 'Pune',
    phone: '9876543210',
    language: 'en',
    notificationsEnabled: true,
    expiryAlertDays: 90,
    lowStockDefault: 10,
    registrationStatus: 'draft',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function memberPayload(
  clinicId: string,
  uid: string,
  role: string,
  permissions: string[],
  overrides: Record<string, unknown> = {}
) {
  return {
    clinicId,
    uid,
    ownerId: clinicId,
    name: 'Clinic Member',
    email: `${uid}@clinic.in`,
    role,
    permissions,
    active: true,
    invitedByUid: clinicId,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function orderPayload(
  clinicId: string,
  createdByUid: string,
  overrides: Record<string, unknown> = {}
) {
  return {
    clinicId,
    ownerId: clinicId,
    supplierId: 'sup_1',
    supplierName: 'Apex Pharma Distributors',
    orderNumber: 'CLN-PO-2026-0001',
    itemsSummary: 'Dolo 650, Azithral 500',
    lineItemCount: 2,
    requirementIds: ['req_1', 'req_2'],
    totalOrderedQty: 30,
    totalReceivedQty: 0,
    totalAmount: 1200,
    expectedDeliveryDate: '2026-12-31',
    status: 'draft',
    disputeStatus: 'none',
    createdByUid,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function lineItemPayload(
  clinicId: string,
  orderId: string,
  id: string,
  overrides: Record<string, unknown> = {}
) {
  return {
    id,
    clinicId,
    ownerId: clinicId,
    orderId,
    medicineId: 'med_1',
    medicineName: 'Dolo 650',
    strength: '650 mg',
    unit: 'strip',
    orderedQty: 15,
    receivedQty: 0,
    unitCost: 40,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

function batchPayload(clinicId: string, overrides: Record<string, unknown> = {}) {
  return {
    clinicId,
    ownerId: clinicId,
    medicineId: 'med_1',
    brandName: 'Dolo 650',
    batchNumber: 'B-2026-01',
    expiryDate: '2027-06-30',
    quantity: 50,
    unitCost: 25,
    status: 'active',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
    ...overrides,
  };
}

let passed = 0;
let failed = 0;

async function check(name: string, fn: () => Promise<void>) {
  try {
    await fn();
    passed++;
    console.log(`  PASS  ${name}`);
  } catch (err) {
    failed++;
    console.error(`  FAIL  ${name}:`, err instanceof Error ? err.message : String(err));
  }
}

async function seedClinicFixtures(testEnv: RulesTestEnvironment) {
  await testEnv.withSecurityRulesDisabled(async (ctx) => {
    const db = ctx.firestore();
    await setDoc(doc(db, 'suppliers/sup_1'), {
      name: 'Apex Pharma Distributors',
      city: 'Pune',
      distanceKm: 5,
      drugLicenceStatus: 'verified',
      gstStatus: 'verified',
      confirmedOrdersCount: 25,
      onTimeRate: 97,
      accuracyRate: 99,
      isNewSmallSupplier: false,
      specialties: ['opd'],
      catalogSummary: ['Paracetamol'],
      businessContact: '9999900000',
      locality: 'Kothrud',
      isPublic: true,
      ownerId: 'sup_owner',
    });

    await setDoc(doc(db, `pharmacies/victim_uid`), {
      ownerId: 'victim_uid',
      name: 'Victim Pharmacy',
      drugLicenceNo: 'DL-123',
      gstin: '27AAAAA0000A1Z5',
      address: '1 Main St',
      city: 'Pune',
      phone: '9999999999',
      language: 'en',
      notificationsEnabled: true,
      expiryAlertDays: 90,
      lowStockDefault: 10,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, `pharmacies/${OWNER_UID}/invoices/inv_1`), {
      pharmacyId: OWNER_UID,
      ownerId: OWNER_UID,
      invoiceNumber: 'INV-1',
      supplierName: 'Apex',
      invoiceDate: '2026-01-01',
      totalAmount: 100,
      status: 'pending_verification',
      sourceType: 'manual',
      itemCount: 1,
      notes: '',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, `pharmacies/${OWNER_UID}/stockLogs/log_1`), {
      pharmacyId: OWNER_UID,
      ownerId: OWNER_UID,
      medicineId: 'm1',
      brandName: 'Dolo',
      batchNumber: 'B1',
      actionType: 'add',
      deltaQty: 5,
      reason: 'init',
      performedBy: 'Owner',
      createdAt: serverTimestamp(),
    });
    await setDoc(doc(db, `pharmacies/${OWNER_UID}/rescueCases/rc_1`), {
      pharmacyId: OWNER_UID,
      ownerId: OWNER_UID,
      batchId: 'b1',
      medicineId: 'm1',
      brandName: 'Dolo',
      batchNumber: 'B1',
      expiryDate: '2026-06-01',
      quantity: 5,
      valueAtRisk: 100,
      recoveredAmount: 80,
      actionType: 'discount_clearance',
      status: 'resolved',
      notes: 'done',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(doc(db, `clinics/${OWNER_UID}`), clinicPayload(OWNER_UID));
    await setDoc(
      doc(db, `clinics/${OWNER_UID}/members/${OWNER_UID}`),
      memberPayload(OWNER_UID, OWNER_UID, 'owner', ALL_PERMS)
    );
    await setDoc(
      doc(db, `clinics/${OWNER_UID}/members/${PHARM_UID}`),
      memberPayload(OWNER_UID, PHARM_UID, 'pharmacist', [
        'view_inventory',
        'manage_inventory',
        'manage_orders',
        'view_logs',
      ])
    );
    await setDoc(
      doc(db, `clinics/${OWNER_UID}/members/${PHARM_NO_PERMS_UID}`),
      memberPayload(OWNER_UID, PHARM_NO_PERMS_UID, 'pharmacist', ['view_inventory'])
    );
    await setDoc(
      doc(db, `clinics/${OWNER_UID}/members/${DOCTOR_UID}`),
      memberPayload(OWNER_UID, DOCTOR_UID, 'doctor', [
        'view_inventory',
        'manage_requirements',
      ])
    );
    await setDoc(
      doc(db, `clinics/${OWNER_UID}/members/${NURSE_DISPENSE_UID}`),
      memberPayload(OWNER_UID, NURSE_DISPENSE_UID, 'nurse', [
        'view_inventory',
        'dispense_stock',
      ])
    );
    await setDoc(
      doc(db, `clinics/${OWNER_UID}/members/${NURSE_NO_DISPENSE_UID}`),
      memberPayload(OWNER_UID, NURSE_NO_DISPENSE_UID, 'nurse', ['view_inventory'])
    );
    await setDoc(
      doc(db, `clinics/${OWNER_UID}/members/${STAFF_UID}`),
      memberPayload(OWNER_UID, STAFF_UID, 'staff', [])
    );
    await setDoc(
      doc(db, `clinics/${OWNER_UID}/members/${INACTIVE_UID}`),
      memberPayload(OWNER_UID, INACTIVE_UID, 'pharmacist', ['manage_inventory', 'manage_orders'], {
        active: false,
      })
    );
    await setDoc(doc(db, `clinics/${OWNER_UID}/medicines/med_1`), {
      clinicId: OWNER_UID,
      ownerId: OWNER_UID,
      brandName: 'Dolo 650',
      composition: 'Paracetamol',
      strength: '650 mg',
      dosageForm: 'Tablet',
      unit: 'strip',
      category: 'essential',
      formularyStatus: 'preferred',
      minParLevel: 10,
      currentQty: 50,
      lastVerifiedAt: '2026-12-01 10:00',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, `clinics/${OWNER_UID}/requirements/req_draft`), {
      clinicId: OWNER_UID,
      ownerId: OWNER_UID,
      medicineName: 'Dolo 650',
      unit: 'strip',
      department: 'OPD',
      requestedQty: 10,
      urgency: 'routine',
      status: 'draft',
      requestedByUid: DOCTOR_UID,
      requestedByName: 'Dr. Test',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, `clinics/${OWNER_UID}/batches/b_1`), batchPayload(OWNER_UID));
    await setDoc(doc(db, `clinics/${OWNER_UID}/requirements/req_submitted`), {
      clinicId: OWNER_UID,
      ownerId: OWNER_UID,
      medicineName: 'Dolo 650',
      unit: 'strip',
      department: 'OPD',
      requestedQty: 10,
      urgency: 'priority',
      status: 'submitted',
      requestedByUid: DOCTOR_UID,
      requestedByName: 'Dr. Test',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, `clinics/${OWNER_UID}/requirements/req_fulfilled`), {
      clinicId: OWNER_UID,
      ownerId: OWNER_UID,
      medicineName: 'Dolo 650',
      unit: 'strip',
      department: 'OPD',
      requestedQty: 10,
      urgency: 'routine',
      status: 'fulfilled',
      requestedByUid: DOCTOR_UID,
      requestedByName: 'Dr. Test',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, `clinics/${OWNER_UID}/requirements/req_cancelled`), {
      clinicId: OWNER_UID,
      ownerId: OWNER_UID,
      medicineName: 'Dolo 650',
      unit: 'strip',
      department: 'OPD',
      requestedQty: 10,
      urgency: 'routine',
      status: 'cancelled',
      requestedByUid: DOCTOR_UID,
      requestedByName: 'Dr. Test',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    await setDoc(
      doc(db, `clinics/${OWNER_UID}/supplierOrders/po_draft`),
      orderPayload(OWNER_UID, OWNER_UID, { status: 'draft' })
    );
    await setDoc(
      doc(db, `clinics/${OWNER_UID}/supplierOrders/po_draft/lineItems/line_1`),
      lineItemPayload(OWNER_UID, 'po_draft', 'line_1')
    );

    await setDoc(
      doc(db, `clinics/${OWNER_UID}/supplierOrders/po_ordered`),
      orderPayload(OWNER_UID, OWNER_UID, { status: 'ordered' })
    );
    await setDoc(
      doc(db, `clinics/${OWNER_UID}/supplierOrders/po_ordered/lineItems/line_1`),
      lineItemPayload(OWNER_UID, 'po_ordered', 'line_1', { orderedQty: 15, receivedQty: 0 })
    );
    await setDoc(
      doc(db, `clinics/${OWNER_UID}/supplierOrders/po_ordered/lineItems/line_2`),
      lineItemPayload(OWNER_UID, 'po_ordered', 'line_2', {
        medicineName: 'Azithral 500',
        orderedQty: 15,
        receivedQty: 0,
      })
    );

    await setDoc(
      doc(db, `clinics/${OWNER_UID}/supplierOrders/po_delivered`),
      orderPayload(OWNER_UID, OWNER_UID, {
        status: 'delivered',
        totalReceivedQty: 30,
        deliveredAt: serverTimestamp(),
      })
    );
    await setDoc(
      doc(db, `clinics/${OWNER_UID}/supplierOrders/po_delivered/lineItems/line_1`),
      lineItemPayload(OWNER_UID, 'po_delivered', 'line_1', { orderedQty: 30, receivedQty: 30 })
    );
    await setDoc(
      doc(db, `clinics/${OWNER_UID}/supplierOrders/po_cancelled`),
      orderPayload(OWNER_UID, OWNER_UID, { status: 'cancelled' })
    );

    await setDoc(doc(db, `clinics/${OWNER_UID}/stockLogs/log_1`), {
      clinicId: OWNER_UID,
      ownerId: OWNER_UID,
      medicineId: 'med_1',
      brandName: 'Dolo 650',
      batchNumber: 'B1',
      actionType: 'receive',
      deltaQty: 50,
      reason: 'Opening stock',
      performedByUid: OWNER_UID,
      performedByName: 'Owner',
      createdAt: serverTimestamp(),
    });

    // Dedicated fixtures for Phase C1 high-priority security validation
    await setDoc(
      doc(db, `clinics/${DRAFT_OWNER_UID}`),
      clinicPayload(DRAFT_OWNER_UID, { registrationStatus: 'draft' })
    );
    await setDoc(
      doc(db, `clinics/${DRAFT_OWNER_UID}/members/${DRAFT_OWNER_UID}`),
      memberPayload(DRAFT_OWNER_UID, DRAFT_OWNER_UID, 'owner', ALL_PERMS)
    );
    await setDoc(
      doc(db, `clinics/${VERIFIED_OWNER_UID}`),
      clinicPayload(VERIFIED_OWNER_UID, { registrationStatus: 'verified' })
    );
    await setDoc(
      doc(db, `clinics/${VERIFIED_OWNER_UID}/members/${VERIFIED_OWNER_UID}`),
      memberPayload(VERIFIED_OWNER_UID, VERIFIED_OWNER_UID, 'owner', ALL_PERMS)
    );
    await setDoc(
      doc(db, `clinics/${OWNER_UID}/members/${DOC_OVERPERM_UID}`),
      memberPayload(OWNER_UID, DOC_OVERPERM_UID, 'doctor', [
        'view_inventory',
        'manage_inventory',
        'manage_orders',
      ])
    );
    await setDoc(
      doc(db, `clinics/${OWNER_UID}/members/${NURSE_OVERPERM_UID}`),
      memberPayload(OWNER_UID, NURSE_OVERPERM_UID, 'nurse', [
        'view_inventory',
        'manage_inventory',
        'manage_orders',
        'dispense_stock',
      ])
    );
    await setDoc(
      doc(db, `clinics/${OWNER_UID}/members/${STAFF_PERM_UID}`),
      memberPayload(OWNER_UID, STAFF_PERM_UID, 'staff', [
        'view_inventory',
        'manage_inventory',
        'manage_orders',
      ])
    );
    await setDoc(doc(db, `clinics/${OWNER_UID}/requirements/req_by_inactive`), {
      clinicId: OWNER_UID,
      ownerId: OWNER_UID,
      medicineName: 'Pantop 40',
      unit: 'strip',
      department: 'OPD',
      requestedQty: 5,
      urgency: 'routine',
      status: 'submitted',
      requestedByUid: INACTIVE_UID,
      requestedByName: 'Former Staff',
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(doc(db, `clinics/${OWNER_UID}/requirements/req_approved`), {
      clinicId: OWNER_UID,
      ownerId: OWNER_UID,
      medicineName: 'Cetirizine 10',
      unit: 'strip',
      department: 'OPD',
      requestedQty: 15,
      approvedQty: 15,
      urgency: 'routine',
      status: 'approved',
      requestedByUid: DOCTOR_UID,
      requestedByName: 'Dr. Test',
      approvedByUid: OWNER_UID,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
    await setDoc(
      doc(db, `clinics/${OWNER_UID}/supplierOrders/po_partial`),
      orderPayload(OWNER_UID, OWNER_UID, {
        status: 'partially_received',
        totalOrderedQty: 20,
        totalReceivedQty: 5,
        receivedByUid: PHARM_UID,
      })
    );
    await setDoc(
      doc(db, `clinics/${OWNER_UID}/supplierOrders/po_partial/lineItems/line_1`),
      lineItemPayload(OWNER_UID, 'po_partial', 'line_1', { orderedQty: 20, receivedQty: 5 })
    );
    await setDoc(
      doc(db, `clinics/${OWNER_UID}/supplierOrders/po_cancelled/lineItems/line_1`),
      lineItemPayload(OWNER_UID, 'po_cancelled', 'line_1', { orderedQty: 10, receivedQty: 0 })
    );
    await setDoc(
      doc(db, `clinics/${OWNER_UID}/supplierOrders/po_edit_draft`),
      orderPayload(OWNER_UID, OWNER_UID, { status: 'draft', totalOrderedQty: 10, lineItemCount: 1 })
    );
    await setDoc(
      doc(db, `clinics/${OWNER_UID}/supplierOrders/po_edit_draft/lineItems/line_1`),
      lineItemPayload(OWNER_UID, 'po_edit_draft', 'line_1', { orderedQty: 10, receivedQty: 0 })
    );
  });
}

async function run() {
  const testEnv = await initializeTestEnvironment({
    projectId: PROJECT_ID,
    firestore: {
      rules: readFileSync('firestore.rules', 'utf8'),
    },
  });

  try {
    await seedClinicFixtures(testEnv);

    const unauth = testEnv.unauthenticatedContext().firestore();
    const unverified = testEnv
      .authenticatedContext('unverified_uid', { email: 'u@example.com', email_verified: false })
      .firestore();
    const spoofAdmin = testEnv
      .authenticatedContext('spoof_uid', { email: ADMIN_EMAIL, email_verified: false })
      .firestore();
    const owner = testEnv
      .authenticatedContext(OWNER_UID, { email: 'owner@clinic.in', email_verified: true })
      .firestore();
    const otherOwner = testEnv
      .authenticatedContext(OTHER_OWNER_UID, { email: 'other@clinic.in', email_verified: true })
      .firestore();
    const noMember = testEnv
      .authenticatedContext(NO_MEMBER_UID, { email: 'nomember@clinic.in', email_verified: true })
      .firestore();
    const nonMember = testEnv
      .authenticatedContext(NON_MEMBER_UID, { email: 'outsider@clinic.in', email_verified: true })
      .firestore();
    const pharm = testEnv
      .authenticatedContext(PHARM_UID, { email: 'pharm@clinic.in', email_verified: true })
      .firestore();
    const pharmNoPerms = testEnv
      .authenticatedContext(PHARM_NO_PERMS_UID, { email: 'pharm2@clinic.in', email_verified: true })
      .firestore();
    const doctor = testEnv
      .authenticatedContext(DOCTOR_UID, { email: 'doc@clinic.in', email_verified: true })
      .firestore();
    const nurseDisp = testEnv
      .authenticatedContext(NURSE_DISPENSE_UID, { email: 'nurse@clinic.in', email_verified: true })
      .firestore();
    const nurseNoDisp = testEnv
      .authenticatedContext(NURSE_NO_DISPENSE_UID, { email: 'nurse2@clinic.in', email_verified: true })
      .firestore();
    const staff = testEnv
      .authenticatedContext(STAFF_UID, { email: 'staff@clinic.in', email_verified: true })
      .firestore();
    const inactive = testEnv
      .authenticatedContext(INACTIVE_UID, { email: 'old@clinic.in', email_verified: true })
      .firestore();
    const admin = testEnv
      .authenticatedContext(ADMIN_UID, { email: ADMIN_EMAIL, email_verified: true })
      .firestore();
    const firstTime = testEnv
      .authenticatedContext(FIRST_TIME_UID, { email: 'first@clinic.in', email_verified: true })
      .firestore();
    const draftOwner = testEnv
      .authenticatedContext(DRAFT_OWNER_UID, { email: 'downer@clinic.in', email_verified: true })
      .firestore();
    const verifiedOwner = testEnv
      .authenticatedContext(VERIFIED_OWNER_UID, { email: 'vowner@clinic.in', email_verified: true })
      .firestore();
    const bootInactive = testEnv
      .authenticatedContext(BOOT_INACTIVE_UID, { email: 'b1@clinic.in', email_verified: true })
      .firestore();
    const bootBadRole = testEnv
      .authenticatedContext(BOOT_BAD_ROLE_UID, { email: 'b2@clinic.in', email_verified: true })
      .firestore();
    const bootNoManageMembers = testEnv
      .authenticatedContext(BOOT_NO_MANAGE_MEMBERS_UID, { email: 'b3@clinic.in', email_verified: true })
      .firestore();
    const bootNoManageClinic = testEnv
      .authenticatedContext(BOOT_NO_MANAGE_CLINIC_UID, { email: 'b4@clinic.in', email_verified: true })
      .firestore();
    const docOverperm = testEnv
      .authenticatedContext(DOC_OVERPERM_UID, { email: 'docop@clinic.in', email_verified: true })
      .firestore();
    const nurseOverperm = testEnv
      .authenticatedContext(NURSE_OVERPERM_UID, { email: 'nurseop@clinic.in', email_verified: true })
      .firestore();
    const staffPerm = testEnv
      .authenticatedContext(STAFF_PERM_UID, { email: 'staffp@clinic.in', email_verified: true })
      .firestore();

    console.log('\n--- Pharmacy DIRTY_DOZEN_CASES ---');
    await check('DD-01 Unauthenticated pharmacy read denied', () =>
      assertFails(getDoc(doc(unauth, 'pharmacies/victim_uid')))
    );
    await check('DD-02 Cross-tenant pharmacy medicine write denied', () =>
      assertFails(
        setDoc(doc(owner, 'pharmacies/victim_uid/medicines/med_1'), {
          pharmacyId: 'victim_uid',
          ownerId: OWNER_UID,
          brandName: 'Dolo',
        })
      )
    );
    await check('DD-03 Shadow field injection on invoice denied', () =>
      assertFails(updateDoc(doc(owner, `pharmacies/${OWNER_UID}/invoices/inv_1`), { isVerified: true }))
    );
    await check('DD-04 Forged ownerId on pharmacy create denied', () =>
      assertFails(
        setDoc(doc(owner, `pharmacies/${OWNER_UID}`), { ownerId: 'other_uid', name: 'Fake' })
      )
    );
    await check('DD-05 Oversized pharmacy batch doc ID denied', () =>
      assertFails(setDoc(doc(owner, `pharmacies/${OWNER_UID}/batches/${'a'.repeat(200)}`), {}))
    );
    await check('DD-06 Client-forged createdAt on pharmacy medicine denied', () =>
      assertFails(
        setDoc(doc(owner, `pharmacies/${OWNER_UID}/medicines/med_2`), {
          pharmacyId: OWNER_UID,
          ownerId: OWNER_UID,
          createdAt: '2020-01-01T00:00:00Z',
        })
      )
    );
    await check('DD-07 Mutating immutable pharmacy stockLog denied', () =>
      assertFails(
        updateDoc(doc(owner, `pharmacies/${OWNER_UID}/stockLogs/log_1`), { deltaQty: 999 })
      )
    );
    await check('DD-08 Unverified email pharmacy create denied', () =>
      assertFails(setDoc(doc(unverified, 'pharmacies/unverified_uid'), { ownerId: 'unverified_uid' }))
    );
    await check('DD-09 Re-opening resolved rescueCase denied', () =>
      assertFails(
        updateDoc(doc(owner, `pharmacies/${OWNER_UID}/rescueCases/rc_1`), { status: 'open' })
      )
    );
    await check('DD-10 Cross-tenant poolRequests list denied', () =>
      assertFails(getDocs(query(collection(owner, 'pharmacies/victim_uid/poolRequests'))))
    );
    await check('DD-11 Unbounded supplier specialties array denied', () =>
      assertFails(
        setDoc(doc(owner, 'suppliers/sup_poison'), { specialties: Array(15).fill('x') })
      )
    );
    await check('DD-12 Unverified email admin spoof denied', () =>
      assertFails(getDoc(doc(spoofAdmin, 'admins/spoof_uid')))
    );

    console.log('\n--- Clinic Core & Hardening Cases ---');
    await check('C-01 Owner atomic clinic + member bootstrap allowed', async () => {
      const b = writeBatch(otherOwner);
      b.set(doc(otherOwner, `clinics/${OTHER_OWNER_UID}`), clinicPayload(OTHER_OWNER_UID));
      b.set(
        doc(otherOwner, `clinics/${OTHER_OWNER_UID}/members/${OTHER_OWNER_UID}`),
        memberPayload(OTHER_OWNER_UID, OTHER_OWNER_UID, 'owner', ALL_PERMS)
      );
      await assertSucceeds(b.commit());
    });
    await check('C-04 Authenticated owner clinic creation without atomic member doc denied', () =>
      assertFails(setDoc(doc(noMember, `clinics/${NO_MEMBER_UID}`), clinicPayload(NO_MEMBER_UID)))
    );
    await check('C-05 Creating clinic where clinicId != auth.uid denied', async () => {
      const b = writeBatch(owner);
      b.set(doc(owner, 'clinics/mismatch_uid'), clinicPayload('mismatch_uid'));
      b.set(
        doc(owner, 'clinics/mismatch_uid/members/mismatch_uid'),
        memberPayload('mismatch_uid', 'mismatch_uid', 'owner', ALL_PERMS)
      );
      await assertFails(b.commit());
    });
    await check('C-06 Unverified email owner cannot create clinic', async () => {
      const b = writeBatch(unverified);
      b.set(doc(unverified, 'clinics/unverified_uid'), clinicPayload('unverified_uid'));
      b.set(
        doc(unverified, 'clinics/unverified_uid/members/unverified_uid'),
        memberPayload('unverified_uid', 'unverified_uid', 'owner', ALL_PERMS)
      );
      await assertFails(b.commit());
    });
    await check('C-07/08/09 Non-member and cross-clinic access denied', async () => {
      await assertFails(getDoc(doc(nonMember, `clinics/${OWNER_UID}`)));
      await assertFails(getDoc(doc(nonMember, `clinics/${OWNER_UID}/medicines/med_1`)));
      await assertFails(
        getDocs(query(collection(otherOwner, `clinics/${OWNER_UID}/medicines`), where('clinicId', '==', OWNER_UID)))
      );
      await assertFails(setDoc(doc(otherOwner, `clinics/${OWNER_UID}/batches/b_cross`), batchPayload(OWNER_UID)));
    });
    await check('C-45 Duplicate permissions on ClinicMember denied', () =>
      assertFails(
        setDoc(
          doc(owner, `clinics/${OWNER_UID}/members/dup_uid`),
          memberPayload(OWNER_UID, 'dup_uid', 'staff', ['view_inventory', 'view_inventory'])
        )
      )
    );
    await check('C-51 Spoofed invitedByUid on ClinicMember create denied', () =>
      assertFails(
        setDoc(
          doc(owner, `clinics/${OWNER_UID}/members/spoof_inv`),
          memberPayload(OWNER_UID, 'spoof_inv', 'staff', ['view_inventory'], {
            invitedByUid: 'someone_else',
          })
        )
      )
    );
    await check('C-10 Deactivated member cannot read medicines, orders, or stockLogs', async () => {
      await assertFails(getDoc(doc(inactive, `clinics/${OWNER_UID}/medicines/med_1`)));
      await assertFails(getDoc(doc(inactive, `clinics/${OWNER_UID}/supplierOrders/po_ordered`)));
      await assertFails(getDoc(doc(inactive, `clinics/${OWNER_UID}/stockLogs/log_1`)));
    });
    await check('C-12/13/14/16/17/18/19 Role and permission matrix enforced', async () => {
      await assertFails(getDoc(doc(staff, `clinics/${OWNER_UID}/medicines/med_1`)));
      await assertFails(setDoc(doc(pharmNoPerms, `clinics/${OWNER_UID}/batches/b_no_perm`), batchPayload(OWNER_UID)));
      await assertSucceeds(setDoc(doc(pharm, `clinics/${OWNER_UID}/batches/b_pharm_ok`), batchPayload(OWNER_UID)));
      await assertSucceeds(
        setDoc(doc(doctor, `clinics/${OWNER_UID}/requirements/req_doc_new`), {
          clinicId: OWNER_UID,
          ownerId: OWNER_UID,
          medicineName: 'Azithral 500',
          unit: 'strip',
          department: 'OPD',
          requestedQty: 5,
          urgency: 'routine',
          status: 'submitted',
          requestedByUid: DOCTOR_UID,
          requestedByName: 'Dr. Test',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(doctor, `clinics/${OWNER_UID}/batches/b_1`), { quantity: 5, updatedAt: serverTimestamp() })
      );
      await assertFails(
        setDoc(doc(doctor, `clinics/${OWNER_UID}/supplierOrders/po_doc_bad`), orderPayload(OWNER_UID, DOCTOR_UID))
      );
      await assertFails(
        setDoc(doc(nurseNoDisp, `clinics/${OWNER_UID}/stockLogs/log_nurse_denied`), {
          clinicId: OWNER_UID,
          ownerId: OWNER_UID,
          medicineId: 'med_1',
          brandName: 'Dolo 650',
          batchNumber: 'B1',
          actionType: 'dispense',
          deltaQty: -1,
          reason: 'Denied dispense',
          performedByUid: NURSE_NO_DISPENSE_UID,
          performedByName: 'Nurse',
          createdAt: serverTimestamp(),
        })
      );
    });
    await check('C-21/22/23/24/25/26 Role escalation, lockout, and PII guards', async () => {
      await assertFails(
        updateDoc(doc(staff, `clinics/${OWNER_UID}/members/${STAFF_UID}`), {
          role: 'owner',
          permissions: ['manage_clinic', 'manage_members'],
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(owner, `clinics/${OWNER_UID}/members/${STAFF_UID}`), {
          role: 'owner',
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(owner, `clinics/${OWNER_UID}/members/${OWNER_UID}`), {
          active: false,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(deleteDoc(doc(owner, `clinics/${OWNER_UID}/members/${OWNER_UID}`)));
      await assertFails(getDocs(query(collection(doctor, `clinics/${OWNER_UID}/members`))));
      await assertFails(
        setDoc(
          doc(owner, `clinics/${OWNER_UID}/members/doc_key_mismatch`),
          memberPayload(OWNER_UID, 'different_uid', 'staff', [])
        )
      );
    });
    await check('C-27/28/30/32/34/35 Validation & immutability guards', async () => {
      await assertFails(
        setDoc(doc(owner, `clinics/${OWNER_UID}/medicines/med_shadow`), {
          clinicId: OWNER_UID,
          ownerId: OWNER_UID,
          brandName: 'Dolo 650',
          composition: 'Paracetamol',
          strength: '650 mg',
          dosageForm: 'Tablet',
          unit: 'strip',
          category: 'essential',
          formularyStatus: 'preferred',
          minParLevel: 10,
          currentQty: 5,
          patientVisible: true,
          lastVerifiedAt: '2026-12-01 10:00',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        setDoc(doc(owner, `clinics/${OWNER_UID}/batches/b_bad_fmt`), batchPayload(OWNER_UID, { expiryDate: '2026/13/99' }))
      );
      await assertFails(
        setDoc(doc(owner, `clinics/${OWNER_UID}/stockLogs/log_sale`), {
          clinicId: OWNER_UID,
          ownerId: OWNER_UID,
          medicineId: 'med_1',
          brandName: 'Dolo 650',
          batchNumber: 'B1',
          actionType: 'sale',
          deltaQty: -1,
          reason: 'retail action',
          performedByUid: OWNER_UID,
          performedByName: 'Owner',
          createdAt: serverTimestamp(),
        })
      );
      await assertFails(
        setDoc(doc(nurseDisp, `clinics/${OWNER_UID}/stockLogs/log_pos_disp`), {
          clinicId: OWNER_UID,
          ownerId: OWNER_UID,
          medicineId: 'med_1',
          brandName: 'Dolo 650',
          batchNumber: 'B1',
          actionType: 'dispense',
          deltaQty: 5,
          reason: 'invalid direction',
          performedByUid: NURSE_DISPENSE_UID,
          performedByName: 'Nurse',
          createdAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(owner, `clinics/${OWNER_UID}/batches/b_1`), {
          medicineId: 'other_med',
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(owner, `clinics/${OWNER_UID}/requirements/req_draft`), {
          requestedByUid: 'spoof_uid',
          updatedAt: serverTimestamp(),
        })
      );
    });
    await check('C-38/39/40/41 Terminal states & PO createdByUid immutability', async () => {
      await assertFails(
        updateDoc(doc(owner, `clinics/${OWNER_UID}/requirements/req_fulfilled`), {
          status: 'submitted',
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(owner, `clinics/${OWNER_UID}/requirements/req_cancelled`), {
          status: 'draft',
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_delivered`), {
          status: 'disputed',
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_cancelled`), {
          status: 'ordered',
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_ordered`), {
          createdByUid: 'spoof_uid',
          updatedAt: serverTimestamp(),
        })
      );
    });
    await check('C-36/37 Clinic stockLog update and delete denied', async () => {
      await assertFails(
        updateDoc(doc(owner, `clinics/${OWNER_UID}/stockLogs/log_1`), { deltaQty: 1 })
      );
      await assertFails(deleteDoc(doc(owner, `clinics/${OWNER_UID}/stockLogs/log_1`)));
    });
    await check('C-52 Positive deltaQty on damage stockLog denied', () =>
      assertFails(
        setDoc(doc(owner, `clinics/${OWNER_UID}/stockLogs/log_bad_dmg`), {
          clinicId: OWNER_UID,
          ownerId: OWNER_UID,
          medicineId: 'med_1',
          brandName: 'Dolo 650',
          batchNumber: 'B1',
          actionType: 'damage',
          deltaQty: 5,
          reason: 'bad',
          performedByUid: OWNER_UID,
          performedByName: 'Owner',
          createdAt: serverTimestamp(),
        })
      )
    );
    await check('C-53 Orphan stockLog referencing missing medicineId denied', () =>
      assertFails(
        setDoc(doc(owner, `clinics/${OWNER_UID}/stockLogs/log_orphan`), {
          clinicId: OWNER_UID,
          ownerId: OWNER_UID,
          medicineId: 'nonexistent_med',
          brandName: 'Ghost',
          batchNumber: 'B1',
          actionType: 'receive',
          deltaQty: 5,
          reason: 'bad',
          performedByUid: OWNER_UID,
          performedByName: 'Owner',
          createdAt: serverTimestamp(),
        })
      )
    );
    await check('C-54 Approving draft requirement denied', () =>
      assertFails(
        updateDoc(doc(owner, `clinics/${OWNER_UID}/requirements/req_draft`), {
          status: 'approved',
          approvedByUid: OWNER_UID,
          updatedAt: serverTimestamp(),
        })
      )
    );
    await check('C-55 Approving submitted requirement without approvedByUid denied', () =>
      assertFails(
        updateDoc(doc(owner, `clinics/${OWNER_UID}/requirements/req_submitted`), {
          status: 'approved',
          updatedAt: serverTimestamp(),
        })
      )
    );
    await check('C-42 Owner self-verify on create denied; C-43/44 update verify checks', async () => {
      const b = writeBatch(noMember);
      b.set(doc(noMember, `clinics/${NO_MEMBER_UID}`), clinicPayload(NO_MEMBER_UID, { registrationStatus: 'verified' }));
      b.set(
        doc(noMember, `clinics/${NO_MEMBER_UID}/members/${NO_MEMBER_UID}`),
        memberPayload(NO_MEMBER_UID, NO_MEMBER_UID, 'owner', ALL_PERMS)
      );
      await assertFails(b.commit());
      await assertFails(
        updateDoc(doc(owner, `clinics/${OWNER_UID}`), {
          registrationStatus: 'verified',
          updatedAt: serverTimestamp(),
        })
      );
      await assertSucceeds(
        updateDoc(doc(admin, `clinics/${OWNER_UID}`), {
          registrationStatus: 'verified',
          updatedAt: serverTimestamp(),
        })
      );
    });
    await check('Nurse with dispense_stock can log negative dispense', () =>
      assertSucceeds(
        setDoc(doc(nurseDisp, `clinics/${OWNER_UID}/stockLogs/log_nurse_disp`), {
          clinicId: OWNER_UID,
          ownerId: OWNER_UID,
          medicineId: 'med_1',
          brandName: 'Dolo 650',
          batchNumber: 'B1',
          actionType: 'dispense',
          deltaQty: -2,
          reason: 'OPD dispense',
          performedByUid: NURSE_DISPENSE_UID,
          performedByName: 'Nurse',
          createdAt: serverTimestamp(),
        })
      )
    );

    console.log('\n--- C1-A2.2 Line Items Subcollection & Calendar Date Cases ---');
    await check('C-31 Legacy embedded lineItems rejected on parent order', () =>
      assertFails(
        setDoc(doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_legacy`), {
          ...orderPayload(OWNER_UID, OWNER_UID),
          lineItems: [{ medicineName: 'Dolo', unit: 'strip', orderedQty: 1, receivedQty: 0 }],
        })
      )
    );
    await check('C-46/47 Invalid/duplicate requirementIds rejected', async () => {
      await assertFails(
        setDoc(
          doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_bad_req`),
          orderPayload(OWNER_UID, OWNER_UID, { requirementIds: ['req_1', 'bad/id'] })
        )
      );
      await assertFails(
        setDoc(
          doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_dup_req`),
          orderPayload(OWNER_UID, OWNER_UID, { requirementIds: ['req_1', 'req_1'] })
        )
      );
    });
    await check('C-48/56 Ordered PO with 0 items and initial disputeStatus open rejected', async () => {
      await assertFails(
        setDoc(
          doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_empty_ordered`),
          orderPayload(OWNER_UID, OWNER_UID, { status: 'ordered', lineItemCount: 0, totalOrderedQty: 0 })
        )
      );
      await assertFails(
        setDoc(
          doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_bad_dispute`),
          orderPayload(OWNER_UID, OWNER_UID, { status: 'draft', disputeStatus: 'open' })
        )
      );
    });
    await check('C-57 Atomic order + multi-line subcollection create allowed (no 5-item cap)', async () => {
      const b = writeBatch(owner);
      b.set(
        doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_multi`),
        orderPayload(OWNER_UID, OWNER_UID, { status: 'ordered', lineItemCount: 7, totalOrderedQty: 70 })
      );
      for (let i = 1; i <= 7; i++) {
        b.set(
          doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_multi/lineItems/line_${i}`),
          lineItemPayload(OWNER_UID, 'po_multi', `line_${i}`, { orderedQty: 10 })
        );
      }
      await assertSucceeds(b.commit());
    });
    await check('C-49/50 Line item id/orderId mismatch rejected', async () => {
      await assertFails(
        setDoc(
          doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_draft/lineItems/line_bad_id`),
          lineItemPayload(OWNER_UID, 'po_draft', 'wrong_id')
        )
      );
      await assertFails(
        setDoc(
          doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_draft/lineItems/line_bad_po`),
          lineItemPayload(OWNER_UID, 'wrong_order', 'line_bad_po')
        )
      );
    });
    await check('C-58/59 Non-zero receivedQty or negative orderedQty on create rejected', async () => {
      await assertFails(
        setDoc(
          doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_draft/lineItems/line_nz`),
          lineItemPayload(OWNER_UID, 'po_draft', 'line_nz', { receivedQty: 2 })
        )
      );
      await assertFails(
        setDoc(
          doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_draft/lineItems/line_neg`),
          lineItemPayload(OWNER_UID, 'po_draft', 'line_neg', { orderedQty: -1 })
        )
      );
    });
    await check('Partial receipt across line items + parent update allowed for pharmacist', async () => {
      const b = writeBatch(pharm);
      b.update(doc(pharm, `clinics/${OWNER_UID}/supplierOrders/po_ordered/lineItems/line_1`), {
        receivedQty: 10,
        updatedAt: serverTimestamp(),
      });
      b.update(doc(pharm, `clinics/${OWNER_UID}/supplierOrders/po_ordered`), {
        status: 'partially_received',
        totalReceivedQty: 10,
        receivedByUid: PHARM_UID,
        updatedAt: serverTimestamp(),
      });
      await assertSucceeds(b.commit());
    });
    await check('C-60/61 receivedQty > orderedQty or decreasing receivedQty rejected', async () => {
      await assertFails(
        updateDoc(doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_ordered/lineItems/line_1`), {
          receivedQty: 99,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_ordered/lineItems/line_1`), {
          receivedQty: 2,
          updatedAt: serverTimestamp(),
        })
      );
    });
    await check('C-62 Doctor without manage_orders cannot modify lineItems', () =>
      assertFails(
        updateDoc(doc(doctor, `clinics/${OWNER_UID}/supplierOrders/po_ordered/lineItems/line_2`), {
          receivedQty: 5,
          updatedAt: serverTimestamp(),
        })
      )
    );
    await check('C-63 Cross-clinic owner cannot list lineItems', () =>
      assertFails(
        getDocs(
          query(
            collection(otherOwner, `clinics/${OWNER_UID}/supplierOrders/po_ordered/lineItems`),
            where('clinicId', '==', OWNER_UID),
            where('orderId', '==', 'po_ordered')
          )
        )
      )
    );
    await check('C-64 Modifying lineItem on delivered parent order denied', () =>
      assertFails(
        updateDoc(doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_delivered/lineItems/line_1`), {
          receivedQty: 30,
          updatedAt: serverTimestamp(),
        })
      )
    );
    await check('C-65/66 Delete lineItem allowed on draft, denied on ordered', async () => {
      await assertFails(
        deleteDoc(doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_ordered/lineItems/line_2`))
      );
      await assertSucceeds(
        deleteDoc(doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_draft/lineItems/line_1`))
      );
    });
    await check('C-67 Marking order delivered with partial receivedQty denied', () =>
      assertFails(
        updateDoc(doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_ordered`), {
          status: 'delivered',
          totalReceivedQty: 10,
          deliveredAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      )
    );
    await check('C-68/69/70 Strict Gregorian calendar date checks on ClinicBatch', async () => {
      await assertFails(
        setDoc(doc(owner, `clinics/${OWNER_UID}/batches/b_feb31`), batchPayload(OWNER_UID, { expiryDate: '2026-02-31' }))
      );
      await assertFails(
        setDoc(doc(owner, `clinics/${OWNER_UID}/batches/b_2025_leap`), batchPayload(OWNER_UID, { expiryDate: '2025-02-29' }))
      );
      await assertFails(
        setDoc(doc(owner, `clinics/${OWNER_UID}/batches/b_1900_leap`), batchPayload(OWNER_UID, { expiryDate: '1900-02-29' }))
      );
      await assertFails(
        setDoc(
          doc(owner, `clinics/${OWNER_UID}/batches/b_before_recv`),
          batchPayload(OWNER_UID, { receivedDate: '2026-05-10', expiryDate: '2026-05-01' })
        )
      );
      await assertSucceeds(
        setDoc(doc(owner, `clinics/${OWNER_UID}/batches/b_2024_leap`), batchPayload(OWNER_UID, { expiryDate: '2024-02-29' }))
      );
      await assertSucceeds(
        setDoc(doc(owner, `clinics/${OWNER_UID}/batches/b_2000_leap`), batchPayload(OWNER_UID, { expiryDate: '2000-02-29' }))
      );
    });

    console.log('\n--- Phase C1 High-Priority Security Validation Cases ---');
    await check('HP-01 First-time owner can read nonexistent own clinic profile and member doc', async () => {
      await assertSucceeds(getDoc(doc(firstTime, `clinics/${FIRST_TIME_UID}`)));
      await assertSucceeds(getDoc(doc(firstTime, `clinics/${FIRST_TIME_UID}/members/${FIRST_TIME_UID}`)));
      await assertFails(getDoc(doc(firstTime, `clinics/${OWNER_UID}`)));
    });
    await check('HP-02 Valid Clinic owner profile update allowed (draft -> submitted)', () =>
      assertSucceeds(
        updateDoc(doc(draftOwner, `clinics/${DRAFT_OWNER_UID}`), {
          name: 'FairMeds Care Clinic Updated',
          city: 'Mumbai',
          registrationStatus: 'submitted',
          updatedAt: serverTimestamp(),
        })
      )
    );
    await check('HP-03 Clinic owner cannot downgrade a verified profile', async () => {
      await assertFails(
        updateDoc(doc(verifiedOwner, `clinics/${VERIFIED_OWNER_UID}`), {
          registrationStatus: 'submitted',
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(verifiedOwner, `clinics/${VERIFIED_OWNER_UID}`), {
          registrationStatus: 'draft',
          updatedAt: serverTimestamp(),
        })
      );
      await assertSucceeds(
        updateDoc(doc(verifiedOwner, `clinics/${VERIFIED_OWNER_UID}`), {
          phone: '9123456789',
          updatedAt: serverTimestamp(),
        })
      );
    });
    await check('HP-04 Atomic owner bootstrap rejects inactive, wrong role, or missing required perms', async () => {
      const inactiveBatch = writeBatch(bootInactive);
      inactiveBatch.set(doc(bootInactive, `clinics/${BOOT_INACTIVE_UID}`), clinicPayload(BOOT_INACTIVE_UID));
      inactiveBatch.set(
        doc(bootInactive, `clinics/${BOOT_INACTIVE_UID}/members/${BOOT_INACTIVE_UID}`),
        memberPayload(BOOT_INACTIVE_UID, BOOT_INACTIVE_UID, 'owner', ALL_PERMS, { active: false })
      );
      await assertFails(inactiveBatch.commit());

      const badRoleBatch = writeBatch(bootBadRole);
      badRoleBatch.set(doc(bootBadRole, `clinics/${BOOT_BAD_ROLE_UID}`), clinicPayload(BOOT_BAD_ROLE_UID));
      badRoleBatch.set(
        doc(bootBadRole, `clinics/${BOOT_BAD_ROLE_UID}/members/${BOOT_BAD_ROLE_UID}`),
        memberPayload(BOOT_BAD_ROLE_UID, BOOT_BAD_ROLE_UID, 'pharmacist', ALL_PERMS)
      );
      await assertFails(badRoleBatch.commit());

      const noManageMembersBatch = writeBatch(bootNoManageMembers);
      noManageMembersBatch.set(
        doc(bootNoManageMembers, `clinics/${BOOT_NO_MANAGE_MEMBERS_UID}`),
        clinicPayload(BOOT_NO_MANAGE_MEMBERS_UID)
      );
      noManageMembersBatch.set(
        doc(bootNoManageMembers, `clinics/${BOOT_NO_MANAGE_MEMBERS_UID}/members/${BOOT_NO_MANAGE_MEMBERS_UID}`),
        memberPayload(
          BOOT_NO_MANAGE_MEMBERS_UID,
          BOOT_NO_MANAGE_MEMBERS_UID,
          'owner',
          ALL_PERMS.filter((p) => p !== 'manage_members')
        )
      );
      await assertFails(noManageMembersBatch.commit());

      const noManageClinicBatch = writeBatch(bootNoManageClinic);
      noManageClinicBatch.set(
        doc(bootNoManageClinic, `clinics/${BOOT_NO_MANAGE_CLINIC_UID}`),
        clinicPayload(BOOT_NO_MANAGE_CLINIC_UID)
      );
      noManageClinicBatch.set(
        doc(bootNoManageClinic, `clinics/${BOOT_NO_MANAGE_CLINIC_UID}/members/${BOOT_NO_MANAGE_CLINIC_UID}`),
        memberPayload(
          BOOT_NO_MANAGE_CLINIC_UID,
          BOOT_NO_MANAGE_CLINIC_UID,
          'owner',
          ALL_PERMS.filter((p) => p !== 'manage_clinic')
        )
      );
      await assertFails(noManageClinicBatch.commit());
    });
    await check('HP-05 Cross-clinic access denied for members, requirements, stockLogs, and supplierOrders', async () => {
      await assertFails(getDoc(doc(otherOwner, `clinics/${OWNER_UID}/members/${OWNER_UID}`)));
      await assertFails(getDocs(query(collection(otherOwner, `clinics/${OWNER_UID}/members`))));
      await assertFails(
        setDoc(
          doc(otherOwner, `clinics/${OWNER_UID}/members/injected_uid`),
          memberPayload(OWNER_UID, 'injected_uid', 'staff', ['view_inventory'])
        )
      );

      await assertFails(getDoc(doc(otherOwner, `clinics/${OWNER_UID}/requirements/req_draft`)));
      await assertFails(
        getDocs(query(collection(otherOwner, `clinics/${OWNER_UID}/requirements`), where('clinicId', '==', OWNER_UID)))
      );
      await assertFails(
        setDoc(doc(otherOwner, `clinics/${OWNER_UID}/requirements/req_cross`), {
          clinicId: OWNER_UID,
          ownerId: OWNER_UID,
          medicineName: 'Dolo 650',
          unit: 'strip',
          department: 'OPD',
          requestedQty: 5,
          urgency: 'routine',
          status: 'draft',
          requestedByUid: OTHER_OWNER_UID,
          requestedByName: 'Outsider',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        })
      );

      await assertFails(getDoc(doc(otherOwner, `clinics/${OWNER_UID}/stockLogs/log_1`)));
      await assertFails(
        getDocs(query(collection(otherOwner, `clinics/${OWNER_UID}/stockLogs`), where('clinicId', '==', OWNER_UID)))
      );
      await assertFails(
        setDoc(doc(otherOwner, `clinics/${OWNER_UID}/stockLogs/log_cross`), {
          clinicId: OWNER_UID,
          ownerId: OWNER_UID,
          medicineId: 'med_1',
          brandName: 'Dolo 650',
          batchNumber: 'B1',
          actionType: 'receive',
          deltaQty: 5,
          reason: 'cross-clinic',
          performedByUid: OTHER_OWNER_UID,
          performedByName: 'Outsider',
          createdAt: serverTimestamp(),
        })
      );

      await assertFails(getDoc(doc(otherOwner, `clinics/${OWNER_UID}/supplierOrders/po_ordered`)));
      await assertFails(
        getDocs(
          query(collection(otherOwner, `clinics/${OWNER_UID}/supplierOrders`), where('clinicId', '==', OWNER_UID))
        )
      );
      await assertFails(
        setDoc(doc(otherOwner, `clinics/${OWNER_UID}/supplierOrders/po_cross`), orderPayload(OWNER_UID, OTHER_OWNER_UID))
      );
    });
    await check('HP-06 Deactivated members cannot access Clinic profile or requirements', async () => {
      await assertFails(getDoc(doc(inactive, `clinics/${OWNER_UID}`)));
      await assertFails(getDoc(doc(inactive, `clinics/${OWNER_UID}/requirements/req_draft`)));
      await assertFails(getDoc(doc(inactive, `clinics/${OWNER_UID}/requirements/req_by_inactive`)));
      await assertFails(
        getDocs(
          query(
            collection(inactive, `clinics/${OWNER_UID}/requirements`),
            where('clinicId', '==', OWNER_UID),
            where('requestedByUid', '==', INACTIVE_UID)
          )
        )
      );
    });
    await check('HP-07 Doctors and nurses cannot manage inventory/orders even with assigned permissions', async () => {
      for (const [label, ctx] of [
        ['doctor', docOverperm],
        ['nurse', nurseOverperm],
      ] as const) {
        await assertFails(
          setDoc(doc(ctx, `clinics/${OWNER_UID}/batches/b_${label}_denied`), batchPayload(OWNER_UID))
        );
        await assertFails(
          updateDoc(doc(ctx, `clinics/${OWNER_UID}/batches/b_1`), {
            supplierName: 'Unauthorized Edit',
            updatedAt: serverTimestamp(),
          })
        );
        await assertFails(
          setDoc(doc(ctx, `clinics/${OWNER_UID}/stockLogs/log_${label}_recv`), {
            clinicId: OWNER_UID,
            ownerId: OWNER_UID,
            medicineId: 'med_1',
            brandName: 'Dolo 650',
            batchNumber: 'B1',
            actionType: 'receive',
            deltaQty: 5,
            reason: `${label} receive denied`,
            performedByUid: label === 'doctor' ? DOC_OVERPERM_UID : NURSE_OVERPERM_UID,
            performedByName: label,
            createdAt: serverTimestamp(),
          })
        );
        await assertFails(
          setDoc(
            doc(ctx, `clinics/${OWNER_UID}/supplierOrders/po_${label}_denied`),
            orderPayload(OWNER_UID, label === 'doctor' ? DOC_OVERPERM_UID : NURSE_OVERPERM_UID)
          )
        );
        await assertFails(
          updateDoc(doc(ctx, `clinics/${OWNER_UID}/supplierOrders/po_ordered/lineItems/line_2`), {
            receivedQty: 5,
            updatedAt: serverTimestamp(),
          })
        );
      }
      // Nurse with dispense_stock may still log negative dispense
      await assertSucceeds(
        setDoc(doc(nurseOverperm, `clinics/${OWNER_UID}/stockLogs/log_nurse_op_disp`), {
          clinicId: OWNER_UID,
          ownerId: OWNER_UID,
          medicineId: 'med_1',
          brandName: 'Dolo 650',
          batchNumber: 'B1',
          actionType: 'dispense',
          deltaQty: -1,
          reason: 'OPD dispense',
          performedByUid: NURSE_OVERPERM_UID,
          performedByName: 'Nurse OP',
          createdAt: serverTimestamp(),
        })
      );
    });
    await check('HP-08 Staff with explicit manage_inventory and manage_orders follows role policy', async () => {
      await assertSucceeds(
        setDoc(doc(staffPerm, `clinics/${OWNER_UID}/batches/b_staff_ok`), batchPayload(OWNER_UID))
      );
      await assertSucceeds(
        setDoc(doc(staffPerm, `clinics/${OWNER_UID}/stockLogs/log_staff_ok`), {
          clinicId: OWNER_UID,
          ownerId: OWNER_UID,
          medicineId: 'med_1',
          brandName: 'Dolo 650',
          batchNumber: 'B1',
          actionType: 'receive',
          deltaQty: 5,
          reason: 'Authorized staff receive',
          performedByUid: STAFF_PERM_UID,
          performedByName: 'Staff Manager',
          createdAt: serverTimestamp(),
        })
      );
      const poBatch = writeBatch(staffPerm);
      poBatch.set(
        doc(staffPerm, `clinics/${OWNER_UID}/supplierOrders/po_staff_ok`),
        orderPayload(OWNER_UID, STAFF_PERM_UID, { status: 'draft', lineItemCount: 1, totalOrderedQty: 10 })
      );
      poBatch.set(
        doc(staffPerm, `clinics/${OWNER_UID}/supplierOrders/po_staff_ok/lineItems/line_1`),
        lineItemPayload(OWNER_UID, 'po_staff_ok', 'line_1', { orderedQty: 10 })
      );
      await assertSucceeds(poBatch.commit());
      // Staff without manage_inventory / manage_orders remains denied
      await assertFails(
        setDoc(doc(staff, `clinics/${OWNER_UID}/batches/b_staff_denied`), batchPayload(OWNER_UID))
      );
      await assertFails(
        setDoc(doc(staff, `clinics/${OWNER_UID}/supplierOrders/po_staff_denied`), orderPayload(OWNER_UID, STAFF_UID))
      );
    });
    await check('HP-09 Stock logs reject invalid delta signs, zero qty, and forged performedByUid', async () => {
      const baseLog = {
        clinicId: OWNER_UID,
        ownerId: OWNER_UID,
        medicineId: 'med_1',
        brandName: 'Dolo 650',
        batchNumber: 'B1',
        reason: 'validation test',
        performedByUid: OWNER_UID,
        performedByName: 'Owner',
        createdAt: serverTimestamp(),
      };
      await assertFails(
        setDoc(doc(owner, `clinics/${OWNER_UID}/stockLogs/log_recv_neg`), {
          ...baseLog,
          actionType: 'receive',
          deltaQty: -5,
        })
      );
      await assertFails(
        setDoc(doc(owner, `clinics/${OWNER_UID}/stockLogs/log_tin_neg`), {
          ...baseLog,
          actionType: 'transfer_in',
          deltaQty: -2,
        })
      );
      await assertFails(
        setDoc(doc(owner, `clinics/${OWNER_UID}/stockLogs/log_tout_pos`), {
          ...baseLog,
          actionType: 'transfer_out',
          deltaQty: 2,
        })
      );
      await assertFails(
        setDoc(doc(owner, `clinics/${OWNER_UID}/stockLogs/log_exp_pos`), {
          ...baseLog,
          actionType: 'expiry_writeoff',
          deltaQty: 1,
        })
      );
      await assertFails(
        setDoc(doc(owner, `clinics/${OWNER_UID}/stockLogs/log_zero`), {
          ...baseLog,
          actionType: 'correction',
          deltaQty: 0,
        })
      );
      await assertFails(
        setDoc(doc(owner, `clinics/${OWNER_UID}/stockLogs/log_forged_uid`), {
          ...baseLog,
          actionType: 'receive',
          deltaQty: 5,
          performedByUid: PHARM_UID,
        })
      );
    });
    await check('HP-10 Requirements reject forged approval fields and invalid state transitions', async () => {
      const baseReq = {
        clinicId: OWNER_UID,
        ownerId: OWNER_UID,
        medicineName: 'Amox 500',
        unit: 'strip',
        department: 'OPD',
        requestedQty: 10,
        urgency: 'routine',
        requestedByUid: DOCTOR_UID,
        requestedByName: 'Dr. Test',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      };
      // Create with pre-approved status or forged approval/fulfilment/order fields
      await assertFails(
        setDoc(doc(doctor, `clinics/${OWNER_UID}/requirements/req_create_approved`), {
          ...baseReq,
          status: 'approved',
          approvedByUid: DOCTOR_UID,
        })
      );
      await assertFails(
        setDoc(doc(doctor, `clinics/${OWNER_UID}/requirements/req_forged_app_uid`), {
          ...baseReq,
          status: 'submitted',
          approvedByUid: OWNER_UID,
        })
      );
      await assertFails(
        setDoc(doc(doctor, `clinics/${OWNER_UID}/requirements/req_forged_app_qty`), {
          ...baseReq,
          status: 'submitted',
          approvedQty: 10,
        })
      );
      await assertFails(
        setDoc(doc(doctor, `clinics/${OWNER_UID}/requirements/req_forged_fulfill`), {
          ...baseReq,
          status: 'submitted',
          fulfilledQty: 10,
        })
      );
      await assertFails(
        setDoc(doc(doctor, `clinics/${OWNER_UID}/requirements/req_forged_po`), {
          ...baseReq,
          status: 'submitted',
          linkedOrderId: 'po_ordered',
        })
      );
      // Invalid transitions on existing requirements
      await assertFails(
        updateDoc(doc(owner, `clinics/${OWNER_UID}/requirements/req_submitted`), {
          status: 'approved',
          approvedByUid: PHARM_UID,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(doctor, `clinics/${OWNER_UID}/requirements/req_submitted`), {
          status: 'approved',
          approvedByUid: DOCTOR_UID,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(pharm, `clinics/${OWNER_UID}/requirements/req_submitted`), {
          status: 'ordered',
          linkedOrderId: 'po_ordered',
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(owner, `clinics/${OWNER_UID}/requirements/req_approved`), {
          status: 'draft',
          updatedAt: serverTimestamp(),
        })
      );
      // Valid transition: approved -> ordered by pharmacist with manage_orders
      await assertSucceeds(
        updateDoc(doc(pharm, `clinics/${OWNER_UID}/requirements/req_approved`), {
          status: 'ordered',
          linkedOrderId: 'po_ordered',
          updatedAt: serverTimestamp(),
        })
      );
    });
    await check('HP-11 Supplier orders reject nonexistent suppliers and invalid initial receipt data', async () => {
      await assertFails(
        setDoc(
          doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_bad_supplier`),
          orderPayload(OWNER_UID, OWNER_UID, { supplierId: 'missing_supplier' })
        )
      );
      await assertFails(
        setDoc(
          doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_init_recv_qty`),
          orderPayload(OWNER_UID, OWNER_UID, { totalReceivedQty: 5 })
        )
      );
      await assertFails(
        setDoc(
          doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_init_delivered_at`),
          orderPayload(OWNER_UID, OWNER_UID, { deliveredAt: serverTimestamp() })
        )
      );
      await assertFails(
        setDoc(
          doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_init_received_by`),
          orderPayload(OWNER_UID, OWNER_UID, { receivedByUid: OWNER_UID })
        )
      );
      await assertFails(
        setDoc(
          doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_init_status_deliv`),
          orderPayload(OWNER_UID, OWNER_UID, { status: 'delivered', totalReceivedQty: 30, deliveredAt: serverTimestamp() })
        )
      );
      await assertFails(
        setDoc(
          doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_init_status_part`),
          orderPayload(OWNER_UID, OWNER_UID, { status: 'partially_received', totalReceivedQty: 5 })
        )
      );
      await assertFails(
        setDoc(
          doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_forged_creator`),
          orderPayload(OWNER_UID, PHARM_UID)
        )
      );
    });
    await check('HP-12 Line items enforce parent order status, medicine references, and receipt edit restrictions', async () => {
      // Nonexistent / terminal parent orders block line item creation
      await assertFails(
        setDoc(
          doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_delivered/lineItems/line_new`),
          lineItemPayload(OWNER_UID, 'po_delivered', 'line_new')
        )
      );
      await assertFails(
        setDoc(
          doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_cancelled/lineItems/line_new`),
          lineItemPayload(OWNER_UID, 'po_cancelled', 'line_new')
        )
      );
      await assertFails(
        setDoc(
          doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_partial/lineItems/line_new`),
          lineItemPayload(OWNER_UID, 'po_partial', 'line_new')
        )
      );
      // Optional medicineId: omitted is valid; nonexistent medicineId is rejected
      await assertFails(
        setDoc(
          doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_edit_draft/lineItems/line_bad_med`),
          lineItemPayload(OWNER_UID, 'po_edit_draft', 'line_bad_med', { medicineId: 'ghost_med' })
        )
      );
      const { medicineId: _omitted, ...withoutMedId } = lineItemPayload(
        OWNER_UID,
        'po_edit_draft',
        'line_no_med'
      );
      await assertSucceeds(
        setDoc(
          doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_edit_draft/lineItems/line_no_med`),
          withoutMedId
        )
      );
      // Pre-receipt detail edit allowed on draft with receivedQty == 0; bad medicineId rejected
      await assertSucceeds(
        updateDoc(doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_edit_draft/lineItems/line_1`), {
          orderedQty: 12,
          unitCost: 42,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_edit_draft/lineItems/line_1`), {
          medicineId: 'ghost_med',
          updatedAt: serverTimestamp(),
        })
      );
      // Receipt edit restrictions: cannot edit details after partial receipt, nor mix receivedQty + orderedQty
      await assertFails(
        updateDoc(doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_partial/lineItems/line_1`), {
          orderedQty: 25,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        updateDoc(doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_partial/lineItems/line_1`), {
          receivedQty: 10,
          orderedQty: 25,
          updatedAt: serverTimestamp(),
        })
      );
      // Cannot update or delete line items on cancelled/partially_received orders
      await assertFails(
        updateDoc(doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_cancelled/lineItems/line_1`), {
          orderedQty: 5,
          updatedAt: serverTimestamp(),
        })
      );
      await assertFails(
        deleteDoc(doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_partial/lineItems/line_1`))
      );
      await assertFails(
        deleteDoc(doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_cancelled/lineItems/line_1`))
      );
      await assertFails(
        deleteDoc(doc(owner, `clinics/${OWNER_UID}/supplierOrders/po_delivered/lineItems/line_1`))
      );
    });
  } finally {
    await testEnv.cleanup();
  }

  console.log(`\nEmulator Rules Test Summary: ${passed} passed, ${failed} failed`);
  if (failed > 0) process.exit(1);
}

run().catch((err) => {
  console.error('Fatal emulator test error:', err);
  process.exit(1);
});
