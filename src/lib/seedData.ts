import {
  collection,
  doc,
  getDoc,
  getDocs,
  limit,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import type { User } from 'firebase/auth';
import { db, handleFirestoreError, OperationType } from './firebase';

function addDaysIso(days: number): string {
  const d = new Date();
  d.setDate(d.getDate() + days);
  return d.toISOString().slice(0, 10);
}

/**
 * @deprecated NEVER call this function automatically on sign-in or workspace mount.
 * Automatic seeding silently provisioned owner records, sample inventory, public listings,
 * and shared supplier/pool documents in production Firestore for any signed-in user.
 *
 * Kept only for historical reference until Phase 3/4 removes or replaces it with
 * explicit owner application onboarding. Development previews must use `src/lib/demoStore.ts`
 * via explicit Demo/Preview mode instead.
 */
export async function ensurePharmacySeeded(user: User): Promise<void> {
  const uid = user.uid;
  const pharmacyRef = doc(db, 'pharmacies', uid);
  let pharmacyExists = false;
  try {
    const existing = await getDoc(pharmacyRef);
    pharmacyExists = existing.exists();
  } catch (err) {
    handleFirestoreError(err, OperationType.GET, `pharmacies/${uid}`);
  }

  if (!pharmacyExists) {
    const nowStr = new Date().toISOString().slice(0, 16).replace('T', ' ');
    const batch = writeBatch(db);

  // 1. Pharmacy Profile
  batch.set(pharmacyRef, {
    ownerId: uid,
    name: 'Saraswati Medico & Jan Aushadhi',
    drugLicenceNo: 'KA-BNG-20B-44912',
    gstin: '29AABCS4412K1Z5',
    address: '14, 12th Main Road, HAL 2nd Stage, Indiranagar',
    city: 'Bengaluru',
    phone: '+91 98450 22319',
    language: 'en',
    notificationsEnabled: true,
    expiryAlertDays: 90,
    lowStockDefault: 15,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 2. Staff Accounts (2 initial)
  batch.set(doc(db, `pharmacies/${uid}/staff`, 'staff_owner'), {
    pharmacyId: uid,
    ownerId: uid,
    name: user.displayName || 'Anjali Sharma',
    email: user.email || 'owner@saraswatimedico.in',
    role: 'owner',
    permissions: ['inventory', 'capture', 'expiry_rescue', 'procurement', 'settings'],
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, `pharmacies/${uid}/staff`, 'staff_pharm_1'), {
    pharmacyId: uid,
    ownerId: uid,
    name: 'Rohan Verma',
    email: 'rohan.pharma@saraswatimedico.in',
    role: 'pharmacist',
    permissions: ['inventory', 'capture', 'medicine_find'],
    active: true,
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 3. Medicines (8 core Indian pharmacy items)
  const meds = [
    {
      id: 'med_dolo650',
      brandName: 'Dolo 650 Tablet',
      composition: 'Paracetamol IP',
      strength: '650 mg',
      dosageForm: 'Tablet (15s)',
      manufacturer: 'Micro Labs Ltd',
      mrp: 33.76,
      reorderThreshold: 25,
      totalQty: 68,
      patientVisible: true,
      fastSlowClass: 'fast',
      alternatives: ['Calpol 650 Tablet', 'P-650 Tablet'],
    },
    {
      id: 'med_augmentin625',
      brandName: 'Augmentin 625 Duo',
      composition: 'Amoxycillin 500mg + Clavulanic Acid 125mg',
      strength: '625 mg',
      dosageForm: 'Tablet (10s)',
      manufacturer: 'GlaxoSmithKline',
      mrp: 201.71,
      reorderThreshold: 15,
      totalQty: 11, // Low stock!
      patientVisible: true,
      fastSlowClass: 'fast',
      alternatives: ['Moxikind-CV 625', 'Clavam 625'],
    },
    {
      id: 'med_pand',
      brandName: 'Pan-D Capsule PR',
      composition: 'Pantoprazole 40mg + Domperidone 30mg',
      strength: '40mg / 30mg',
      dosageForm: 'Capsule (15s)',
      manufacturer: 'Alkem Laboratories',
      mrp: 210.0,
      reorderThreshold: 20,
      totalQty: 42,
      patientVisible: true,
      fastSlowClass: 'fast',
      alternatives: ['Pantocid-D SR', 'Pansec-D'],
    },
    {
      id: 'med_telma40',
      brandName: 'Telma 40 Tablet',
      composition: 'Telmisartan IP',
      strength: '40 mg',
      dosageForm: 'Tablet (15s)',
      manufacturer: 'Glenmark Pharma',
      mrp: 196.5,
      reorderThreshold: 18,
      totalQty: 34,
      patientVisible: true,
      fastSlowClass: 'fast',
      alternatives: ['Telmikind 40', 'Tazloc 40'],
    },
    {
      id: 'med_glycometgp1',
      brandName: 'Glycomet-GP 1',
      composition: 'Glimepiride 1mg + Metformin 500mg SR',
      strength: '1mg / 500mg',
      dosageForm: 'Tablet (15s)',
      manufacturer: 'USV Pvt Ltd',
      mrp: 148.0,
      reorderThreshold: 15,
      totalQty: 9, // Low stock!
      patientVisible: true,
      fastSlowClass: 'moderate',
      alternatives: ['Glimisave M1', 'Amaryl M1'],
    },
    {
      id: 'med_azithral500',
      brandName: 'Azithral 500 Tablet',
      composition: 'Azithromycin IP',
      strength: '500 mg',
      dosageForm: 'Tablet (5s)',
      manufacturer: 'Alembic Pharma',
      mrp: 131.9,
      reorderThreshold: 12,
      totalQty: 26,
      patientVisible: true,
      fastSlowClass: 'moderate',
      alternatives: ['Azee 500', 'Zady 500'],
    },
    {
      id: 'med_montairlc',
      brandName: 'Montair LC Tablet',
      composition: 'Montelukast 10mg + Levocetirizine 5mg',
      strength: '10mg / 5mg',
      dosageForm: 'Tablet (15s)',
      manufacturer: 'Cipla Ltd',
      mrp: 315.0,
      reorderThreshold: 10,
      totalQty: 14,
      patientVisible: true,
      fastSlowClass: 'slow',
      alternatives: ['Montek LC', 'Telekast-L'],
    },
    {
      id: 'med_shelcal500',
      brandName: 'Shelcal 500 Tablet',
      composition: 'Elemental Calcium 500mg + Vitamin D3 250 IU',
      strength: '500 mg',
      dosageForm: 'Tablet (15s)',
      manufacturer: 'Torrent Pharma',
      mrp: 144.3,
      reorderThreshold: 15,
      totalQty: 19,
      patientVisible: false,
      fastSlowClass: 'slow',
      alternatives: ['Gemcal', 'Cipcal 500'],
    },
  ];

  for (const m of meds) {
    batch.set(doc(db, `pharmacies/${uid}/medicines`, m.id), {
      pharmacyId: uid,
      ownerId: uid,
      brandName: m.brandName,
      composition: m.composition,
      strength: m.strength,
      dosageForm: m.dosageForm,
      manufacturer: m.manufacturer,
      mrp: m.mrp,
      reorderThreshold: m.reorderThreshold,
      totalQty: m.totalQty,
      patientVisible: m.patientVisible,
      fastSlowClass: m.fastSlowClass,
      lastVerifiedAt: nowStr,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });

    if (m.patientVisible) {
      batch.set(doc(db, 'publicAvailability', `${uid.slice(0, 12)}_${m.id}`), {
        pharmacyId: uid,
        ownerId: uid,
        storeName: 'Saraswati Medico & Jan Aushadhi',
        locality: 'Indiranagar 12th Main',
        city: 'Bengaluru',
        timings: '8:30 AM – 10:30 PM',
        brandName: m.brandName,
        composition: m.composition,
        strength: m.strength,
        dosageForm: m.dosageForm,
        mrp: m.mrp,
        inStock: m.totalQty > 0,
        alternatives: m.alternatives,
        lastVerifiedAt: nowStr,
        isPublic: true,
        updatedAt: serverTimestamp(),
      });
    }
  }

  // 4. Batches (including 5-day, 21-day, 46-day, 78-day near-expiry batches + long-expiry batches)
  const batches = [
    { id: 'bat_dolo_1', medicineId: 'med_dolo650', brandName: 'Dolo 650 Tablet', batchNumber: 'DL2509A', expiryDate: addDaysIso(320), quantity: 68, purchasePrice: 24.5, mrp: 33.76, supplierName: 'Kaveri Pharma Distributors', status: 'active' },
    { id: 'bat_aug_1', medicineId: 'med_augmentin625', brandName: 'Augmentin 625 Duo', batchNumber: 'AG9921C', expiryDate: addDaysIso(6), quantity: 11, purchasePrice: 152.0, mrp: 201.71, supplierName: 'Shree Sai Medico Wholesale', status: 'near_expiry' },
    { id: 'bat_pand_1', medicineId: 'med_pand', brandName: 'Pan-D Capsule PR', batchNumber: 'PD4012B', expiryDate: addDaysIso(24), quantity: 22, purchasePrice: 148.0, mrp: 210.0, supplierName: 'Nanda Generic House', status: 'near_expiry' },
    { id: 'bat_pand_2', medicineId: 'med_pand', brandName: 'Pan-D Capsule PR', batchNumber: 'PD8840K', expiryDate: addDaysIso(410), quantity: 20, purchasePrice: 145.0, mrp: 210.0, supplierName: 'Kaveri Pharma Distributors', status: 'active' },
    { id: 'bat_telma_1', medicineId: 'med_telma40', brandName: 'Telma 40 Tablet', batchNumber: 'TL3102X', expiryDate: addDaysIso(51), quantity: 34, purchasePrice: 142.0, mrp: 196.5, supplierName: 'Nanda Generic House', status: 'near_expiry' },
    { id: 'bat_gly_1', medicineId: 'med_glycometgp1', brandName: 'Glycomet-GP 1', batchNumber: 'GL7719M', expiryDate: addDaysIso(290), quantity: 9, purchasePrice: 108.0, mrp: 148.0, supplierName: 'Kaveri Pharma Distributors', status: 'active' },
    { id: 'bat_azi_1', medicineId: 'med_azithral500', brandName: 'Azithral 500 Tablet', batchNumber: 'AZ5108R', expiryDate: addDaysIso(79), quantity: 26, purchasePrice: 92.0, mrp: 131.9, supplierName: 'Bharati Micro Distributors', status: 'near_expiry' },
    { id: 'bat_mon_1', medicineId: 'med_montairlc', brandName: 'Montair LC Tablet', batchNumber: 'ML1942D', expiryDate: addDaysIso(19), quantity: 14, purchasePrice: 228.0, mrp: 315.0, supplierName: 'Shree Sai Medico Wholesale', status: 'near_expiry' },
    { id: 'bat_she_1', medicineId: 'med_shelcal500', brandName: 'Shelcal 500 Tablet', batchNumber: 'SH6220P', expiryDate: addDaysIso(380), quantity: 19, purchasePrice: 101.0, mrp: 144.3, supplierName: 'Bharati Micro Distributors', status: 'active' },
  ];

  for (const b of batches) {
    batch.set(doc(db, `pharmacies/${uid}/batches`, b.id), {
      pharmacyId: uid,
      ownerId: uid,
      medicineId: b.medicineId,
      brandName: b.brandName,
      batchNumber: b.batchNumber,
      expiryDate: b.expiryDate,
      quantity: b.quantity,
      purchasePrice: b.purchasePrice,
      mrp: b.mrp,
      supplierName: b.supplierName,
      status: b.status,
      createdAt: serverTimestamp(),
      updatedAt: serverTimestamp(),
    });
  }

  // 5. Stock Logs (3 initial entries)
  batch.set(doc(db, `pharmacies/${uid}/stockLogs`, 'log_init_1'), {
    pharmacyId: uid,
    ownerId: uid,
    medicineId: 'med_dolo650',
    brandName: 'Dolo 650 Tablet',
    batchNumber: 'DL2509A',
    actionType: 'invoice',
    deltaQty: 40,
    reason: 'Invoice #KVR-2041 verified & stocked',
    performedBy: user.displayName || 'Anjali Sharma',
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, `pharmacies/${uid}/stockLogs`, 'log_init_2'), {
    pharmacyId: uid,
    ownerId: uid,
    medicineId: 'med_augmentin625',
    brandName: 'Augmentin 625 Duo',
    batchNumber: 'AG9921C',
    actionType: 'sale',
    deltaQty: -4,
    reason: 'Counter prescription dispensing',
    performedBy: 'Rohan Verma',
    createdAt: serverTimestamp(),
  });
  batch.set(doc(db, `pharmacies/${uid}/stockLogs`, 'log_init_3'), {
    pharmacyId: uid,
    ownerId: uid,
    medicineId: 'med_pand',
    brandName: 'Pan-D Capsule PR',
    batchNumber: 'PD4012B',
    actionType: 'rescue',
    deltaQty: 0,
    reason: 'Flagged for supplier credit return window',
    performedBy: user.displayName || 'Anjali Sharma',
    createdAt: serverTimestamp(),
  });

  // 6. Invoices (3 records including 1 pending verification)
  batch.set(doc(db, `pharmacies/${uid}/invoices`, 'inv_1'), {
    pharmacyId: uid,
    ownerId: uid,
    invoiceNumber: 'KVR-2041',
    supplierName: 'Kaveri Pharma Distributors',
    invoiceDate: addDaysIso(-2),
    totalAmount: 4820,
    status: 'approved',
    sourceType: 'image',
    itemCount: 4,
    notes: 'All batch numbers and MRP matched physical boxes.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, `pharmacies/${uid}/invoices`, 'inv_2'), {
    pharmacyId: uid,
    ownerId: uid,
    invoiceNumber: 'BMD-118',
    supplierName: 'Bharati Micro Distributors',
    invoiceDate: addDaysIso(-1),
    totalAmount: 2940,
    status: 'pending_verification',
    sourceType: 'pdf',
    itemCount: 2,
    notes: 'Awaiting pharmacist check on Shelcal 500 batch expiry.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 7. Rescue Cases (2 records: 1 open, 1 resolved)
  batch.set(doc(db, `pharmacies/${uid}/rescueCases`, 'rc_1'), {
    pharmacyId: uid,
    ownerId: uid,
    batchId: 'bat_aug_1',
    medicineId: 'med_augmentin625',
    brandName: 'Augmentin 625 Duo',
    batchNumber: 'AG9921C',
    expiryDate: addDaysIso(6),
    quantity: 11,
    valueAtRisk: 1672,
    recoveredAmount: 0,
    actionType: 'supplier_return',
    status: 'open',
    notes: 'Eligible for 90% credit note if returned to Shree Sai Medico within 48h.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });
  batch.set(doc(db, `pharmacies/${uid}/rescueCases`, 'rc_2'), {
    pharmacyId: uid,
    ownerId: uid,
    batchId: 'bat_pand_1',
    medicineId: 'med_pand',
    brandName: 'Pan-D Capsule PR',
    batchNumber: 'PD3801A',
    expiryDate: addDaysIso(-12),
    quantity: 18,
    valueAtRisk: 2664,
    recoveredAmount: 2398,
    actionType: 'supplier_return',
    status: 'resolved',
    notes: 'Credit note #CN-441 settled by Nanda Generic House.',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 8. Private Pool Request (1 initial)
  batch.set(doc(db, `pharmacies/${uid}/poolRequests`, 'pr_1'), {
    pharmacyId: uid,
    ownerId: uid,
    poolId: 'pool_dolo_650',
    medicineName: 'Dolo 650 Tablet',
    composition: 'Paracetamol IP 650mg',
    quantity: 120,
    maxUnitPrice: 23.5,
    status: 'aggregated_rfq',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

  // 9. Supplier Orders (2 initial)
  batch.set(doc(db, `pharmacies/${uid}/supplierOrders`, 'so_1'), {
    pharmacyId: uid,
    ownerId: uid,
    supplierId: 'sup_bharati',
    supplierName: 'Bharati Micro Distributors',
    itemsSummary: 'Azithral 500 (26 strips), Shelcal 500 (19 strips)',
    totalAmount: 4311,
    status: 'delivered',
    disputeReason: '',
    createdAt: serverTimestamp(),
    updatedAt: serverTimestamp(),
  });

    try {
      await batch.commit();
    } catch (err) {
      handleFirestoreError(err, OperationType.WRITE, `pharmacies/${uid}`);
    }
  }

  // 10. Public FairReach Suppliers (only seed if shared collection is currently empty)
  const suppliers = [
    {
      id: 'sup_kaveri',
      name: 'Kaveri Pharma Distributors',
      city: 'Bengaluru',
      distanceKm: 3.4,
      drugLicenceStatus: 'verified',
      gstStatus: 'verified',
      confirmedOrdersCount: 248,
      onTimeRate: 96,
      accuracyRate: 98,
      isNewSmallSupplier: false,
      specialties: ['Fever & Pain', 'Cardiac Care', 'Diabetes'],
      catalogSummary: ['Dolo 650 · ₹23.80/strip', 'Telma 40 · ₹140.50/strip', 'Glycomet-GP 1 · ₹106.00/strip'],
      businessContact: '+91 80 2528 4100',
      locality: 'Domlur Layout',
    },
    {
      id: 'sup_nanda',
      name: 'Nanda Generic House',
      city: 'Bengaluru',
      distanceKm: 5.1,
      drugLicenceStatus: 'verified',
      gstStatus: 'verified',
      confirmedOrdersCount: 112,
      onTimeRate: 94,
      accuracyRate: 96,
      isNewSmallSupplier: false,
      specialties: ['Gastro', 'Jan Aushadhi', 'Antibiotics'],
      catalogSummary: ['Pan-D PR · ₹144.00/strip', 'Augmentin 625 · ₹149.00/strip', 'Telma 40 · ₹139.00/strip'],
      businessContact: '+91 80 4120 7788',
      locality: 'Ulsoor Market',
    },
    {
      id: 'sup_bharati',
      name: 'Bharati Micro Distributors',
      city: 'Bengaluru',
      distanceKm: 2.2,
      drugLicenceStatus: 'verified',
      gstStatus: 'verified',
      confirmedOrdersCount: 4, // Deliberately low sample count!
      onTimeRate: 100,
      accuracyRate: 100,
      isNewSmallSupplier: true,
      specialties: ['Respiratory', 'Calcium & Vitamins', 'Same-Day Van'],
      catalogSummary: ['Azithral 500 · ₹89.50/strip', 'Shelcal 500 · ₹98.00/strip', 'Montair LC · ₹220.00/strip'],
      businessContact: '+91 97401 88120',
      locality: 'CV Raman Nagar',
    },
    {
      id: 'sup_shreesai',
      name: 'Shree Sai Medico Wholesale',
      city: 'Bengaluru',
      distanceKm: 6.8,
      drugLicenceStatus: 'verified',
      gstStatus: 'verified',
      confirmedOrdersCount: 186,
      onTimeRate: 91,
      accuracyRate: 94,
      isNewSmallSupplier: false,
      specialties: ['Antibiotics', 'Expiry Credit Notes', 'Cold Chain'],
      catalogSummary: ['Augmentin 625 · ₹150.50/strip', 'Montair LC · ₹225.00/strip', 'Dolo 650 · ₹24.20/strip'],
      businessContact: '+91 80 2334 9901',
      locality: 'Chickpet Pharma Hub',
    },
    {
      id: 'sup_arogya',
      name: 'Arogya Gramin Supply Co-op',
      city: 'Bengaluru',
      distanceKm: 4.5,
      drugLicenceStatus: 'verified',
      gstStatus: 'pending',
      confirmedOrdersCount: 2, // Very new small supplier!
      onTimeRate: 100,
      accuracyRate: 100,
      isNewSmallSupplier: true,
      specialties: ['Essential Generics', 'ORS & Pediatric', 'No Minimum Order'],
      catalogSummary: ['Dolo 650 · ₹23.40/strip', 'Pan-D PR · ₹143.50/strip', 'Azithral 500 · ₹88.00/strip'],
      businessContact: '+91 99002 65432',
      locality: 'KR Puram',
    },
  ];

  try {
    const existingSuppliers = await getDocs(
      query(collection(db, 'suppliers'), where('isPublic', '==', true), limit(1))
    );
    if (existingSuppliers.empty) {
      const supBatch = writeBatch(db);
      for (const s of suppliers) {
        supBatch.set(doc(db, 'suppliers', s.id), {
          name: s.name,
          city: s.city,
          distanceKm: s.distanceKm,
          drugLicenceStatus: s.drugLicenceStatus,
          gstStatus: s.gstStatus,
          confirmedOrdersCount: s.confirmedOrdersCount,
          onTimeRate: s.onTimeRate,
          accuracyRate: s.accuracyRate,
          isNewSmallSupplier: s.isNewSmallSupplier,
          specialties: s.specialties,
          catalogSummary: s.catalogSummary,
          businessContact: s.businessContact,
          locality: s.locality,
          isPublic: true,
          ownerId: uid,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }
      await supBatch.commit();
    }
  } catch (err) {
    console.warn('Public suppliers seed check skipped:', err);
  }

  // 11. Procurement Pools (one below 5-pharmacy threshold, two >= 5 unlocked!)
  const pools = [
    {
      id: 'pool_dolo_650',
      medicineName: 'Dolo 650 Tablet',
      composition: 'Paracetamol IP',
      strength: '650 mg',
      participatingCount: 7,
      thresholdCount: 5,
      totalAggregatedQty: 950,
      status: 'quotes_ready',
      baselineUnitPrice: 24.8,
      bestQuotePrice: 21.9,
      bestSupplierName: 'Nanda Generic House',
      quotesSummary: [
        'Nanda Generic House · ₹21.90/strip · 24h delivery',
        'Arogya Gramin Supply Co-op · ₹22.20/strip · 48h delivery',
        'Kaveri Pharma Distributors · ₹22.60/strip · Same day',
      ],
    },
    {
      id: 'pool_pan_d',
      medicineName: 'Pan-D Capsule PR',
      composition: 'Pantoprazole + Domperidone',
      strength: '40mg / 30mg',
      participatingCount: 5,
      thresholdCount: 5,
      totalAggregatedQty: 600,
      status: 'rfq_open',
      baselineUnitPrice: 149.0,
      bestQuotePrice: 136.5,
      bestSupplierName: 'Bharati Micro Distributors',
      quotesSummary: [
        'Bharati Micro Distributors · ₹136.50/strip · Verified DL',
        'Kaveri Pharma Distributors · ₹138.00/strip · Verified DL',
      ],
    },
    {
      id: 'pool_telma_40',
      medicineName: 'Telma 40 Tablet',
      composition: 'Telmisartan IP',
      strength: '40 mg',
      participatingCount: 3, // Below 5 threshold! Aggregated qty hidden in UI until 5!
      thresholdCount: 5,
      totalAggregatedQty: 0,
      status: 'collecting',
      baselineUnitPrice: 142.0,
      bestQuotePrice: 142.0,
      bestSupplierName: 'Pending 5-pharmacy threshold',
      quotesSummary: [],
    },
  ];

  try {
    const existingPools = await getDocs(
      query(collection(db, 'procurementPools'), where('isPublic', '==', true), limit(1))
    );
    if (existingPools.empty) {
      const poolBatch = writeBatch(db);
      for (const p of pools) {
        poolBatch.set(doc(db, 'procurementPools', p.id), {
          medicineName: p.medicineName,
          composition: p.composition,
          strength: p.strength,
          participatingCount: p.participatingCount,
          thresholdCount: p.thresholdCount,
          totalAggregatedQty: p.totalAggregatedQty,
          status: p.status,
          baselineUnitPrice: p.baselineUnitPrice,
          bestQuotePrice: p.bestQuotePrice,
          bestSupplierName: p.bestSupplierName,
          quotesSummary: p.quotesSummary,
          isPublic: true,
          ownerId: uid,
          updatedAt: serverTimestamp(),
        });
      }
      await poolBatch.commit();
    }
  } catch (err) {
    console.warn('Public procurementPools seed check skipped:', err);
  }
}
