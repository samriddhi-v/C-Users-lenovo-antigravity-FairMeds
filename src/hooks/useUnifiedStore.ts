import { useCallback, useEffect, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import {
  collection,
  doc,
  limit,
  onSnapshot,
  query,
  serverTimestamp,
  where,
  writeBatch,
} from 'firebase/firestore';
import {
  auth,
  db,
  handleFirestoreError,
  OperationType,
  testFirestoreConnection,
} from '../lib/firebase';
import { createInitialDemoState, type WorkspaceState } from '../lib/demoStore';
import { ensurePharmacySeeded } from '../lib/seedData';
import type {
  ExtractedInvoiceItem,
  Language,
  MedicineBatch,
  MedicineItem,
  PharmacyProfile,
  PoolRequest,
  ProcurementPoolItem,
  PublicAvailabilityItem,
  RescueCase,
  StockLogEntry,
  SupplierOrder,
  SupplierProfile,
} from '../types/fairmeds';

const DEMO_STORAGE_KEY = 'fairmeds_demo_state_v2';

function loadLocalDemoState(): WorkspaceState {
  try {
    const raw = localStorage.getItem(DEMO_STORAGE_KEY);
    if (raw) {
      return JSON.parse(raw) as WorkspaceState;
    }
  } catch {
    // ignore storage parse failure
  }
  return createInitialDemoState();
}

function nowLabels() {
  const iso = new Date().toISOString();
  return {
    date: iso.slice(0, 10),
    stamp: iso.slice(0, 16).replace('T', ' '),
  };
}

export interface UseUnifiedStoreOptions {
  /** Shared user from useAuthSession (avoids duplicate onAuthStateChanged listeners). */
  user?: User | null;
  /** Shared authReady from useAuthSession. */
  authReady?: boolean;
  /** When true, runs ensurePharmacySeeded and attaches private Pharmacy listeners. */
  enablePharmacySync?: boolean;
  /** When true, subscribes to publicAvailability listings (Patient & Pharmacy). */
  enablePublicListings?: boolean;
}

export function useUnifiedStore(options: UseUnifiedStoreOptions = {}) {
  const usesExternalAuth = options.authReady !== undefined || options.user !== undefined;
  const enablePharmacySync = options.enablePharmacySync ?? true;
  const enablePublicListings = options.enablePublicListings ?? true;

  const [internalUser, setInternalUser] = useState<User | null>(null);
  const [internalAuthReady, setInternalAuthReady] = useState(false);
  const user = usesExternalAuth ? (options.user ?? null) : internalUser;
  const authReady = usesExternalAuth ? Boolean(options.authReady) : internalAuthReady;

  const [demoState, setDemoState] = useState<WorkspaceState>(() => loadLocalDemoState());

  // Firestore-backed slices when signed in
  const [cloudPharmacy, setCloudPharmacy] = useState<PharmacyProfile | null>(null);
  const [cloudMedicines, setCloudMedicines] = useState<MedicineItem[]>([]);
  const [cloudBatches, setCloudBatches] = useState<MedicineBatch[]>([]);
  const [cloudLogs, setCloudLogs] = useState<StockLogEntry[]>([]);
  const [cloudInvoices, setCloudInvoices] = useState<WorkspaceState['invoices']>([]);
  const [cloudRescues, setCloudRescues] = useState<RescueCase[]>([]);
  const [cloudOrders, setCloudOrders] = useState<SupplierOrder[]>([]);
  const [cloudPoolReqs, setCloudPoolReqs] = useState<PoolRequest[]>([]);
  const [cloudSuppliers, setCloudSuppliers] = useState<SupplierProfile[]>([]);
  const [cloudPools, setCloudPools] = useState<ProcurementPoolItem[]>([]);
  const [cloudPublicAvail, setCloudPublicAvail] = useState<PublicAvailabilityItem[]>([]);

  useEffect(() => {
    if (usesExternalAuth) return;
    testFirestoreConnection().catch(() => {});
    return onAuthStateChanged(auth, (u) => {
      setInternalUser(u);
      setInternalAuthReady(true);
    });
  }, [usesExternalAuth]);

  // Clear private cloud slices when signed out so stale data never persists across accounts.
  useEffect(() => {
    if (!authReady || user) return;
    setCloudPharmacy(null);
    setCloudMedicines([]);
    setCloudBatches([]);
    setCloudLogs([]);
    setCloudInvoices([]);
    setCloudRescues([]);
    setCloudOrders([]);
    setCloudPoolReqs([]);
    setCloudSuppliers([]);
    setCloudPools([]);
  }, [authReady, user]);

  // Persist demo state cleanly in localStorage
  useEffect(() => {
    if (!user) {
      try {
        localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(demoState));
      } catch {
        // ignore quota errors
      }
    }
  }, [demoState, user]);

  // Public availability subscription (readable without sign-in per firestore.rules)
  const [publicCloudLoaded, setPublicCloudLoaded] = useState(false);

  useEffect(() => {
    if (!enablePublicListings) return;
    const unsub = onSnapshot(
      query(collection(db, 'publicAvailability'), where('isPublic', '==', true), limit(120)),
      (snap) => {
        setCloudPublicAvail(
          snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<PublicAvailabilityItem, 'id'>) }))
        );
        setPublicCloudLoaded(true);
      },
      () => {
        setPublicCloudLoaded(true);
      }
    );
    return () => unsub();
  }, [enablePublicListings]);

  // Seed & subscribe to Pharmacy private data strictly inside the Pharmacy workspace
  useEffect(() => {
    if (!enablePharmacySync || !authReady || !user) return;
    const uid = user.uid;
    let active = true;
    const unsubs: Array<() => void> = [];

    const startSubscriptions = async () => {
      try {
        await ensurePharmacySeeded(user);
      } catch (err) {
        console.error('Seed check error:', err);
      }
      if (!active) return;

      unsubs.push(
        onSnapshot(
          doc(db, 'pharmacies', uid),
          (snap) => {
            if (snap.exists()) {
              setCloudPharmacy({ id: snap.id, ...(snap.data() as Omit<PharmacyProfile, 'id'>) });
            }
          },
          (err) => handleFirestoreError(err, OperationType.GET, `pharmacies/${uid}`)
        )
      );

      const formatFsStamp = (val: unknown, dateOnly = false): string | undefined => {
        if (!val || typeof val !== 'object') return undefined;
        const maybeTs = val as { toDate?: () => Date };
        if (typeof maybeTs.toDate === 'function') {
          const iso = maybeTs.toDate().toISOString();
          return dateOnly ? iso.slice(0, 10) : iso.slice(0, 16).replace('T', ' ');
        }
        return undefined;
      };

      const watchSub = <T extends { id: string }>(
        sub: string,
        setter: React.Dispatch<React.SetStateAction<T[]>>,
        max = 150
      ) => {
        const path = `pharmacies/${uid}/${sub}`;
        unsubs.push(
          onSnapshot(
            query(collection(db, path), where('ownerId', '==', uid), limit(max)),
            (snap) =>
              setter(
                snap.docs.map((d) => {
                  const raw = d.data() as Record<string, unknown>;
                  const extra: Record<string, unknown> = {};
                  if (sub === 'stockLogs' && !raw.timestampLabel) {
                    extra.timestampLabel = formatFsStamp(raw.createdAt) || 'Just now';
                  }
                  if (sub === 'batches' && !raw.lastUpdated) {
                    extra.lastUpdated = formatFsStamp(raw.updatedAt, true) || nowLabels().date;
                  }
                  if (sub === 'medicines' && !raw.updatedAtLabel) {
                    extra.updatedAtLabel = formatFsStamp(raw.updatedAt, true);
                  }
                  return { id: d.id, ...(raw as Omit<T, 'id'>), ...extra } as T;
                })
              ),
            (err) => handleFirestoreError(err, OperationType.LIST, path)
          )
        );
      };

      watchSub<MedicineItem>('medicines', setCloudMedicines);
      watchSub<MedicineBatch>('batches', setCloudBatches);
      watchSub<StockLogEntry>('stockLogs', setCloudLogs);
      watchSub<WorkspaceState['invoices'][number]>('invoices', setCloudInvoices);
      watchSub<RescueCase>('rescueCases', setCloudRescues);
      watchSub<SupplierOrder>('supplierOrders', setCloudOrders);
      watchSub<PoolRequest>('poolRequests', setCloudPoolReqs);

      unsubs.push(
        onSnapshot(
          query(collection(db, 'suppliers'), where('isPublic', '==', true), limit(50)),
          (snap) =>
            setCloudSuppliers(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<SupplierProfile, 'id'>) }))
            ),
          (err) => handleFirestoreError(err, OperationType.LIST, 'suppliers')
        )
      );
      unsubs.push(
        onSnapshot(
          query(collection(db, 'procurementPools'), where('isPublic', '==', true), limit(40)),
          (snap) =>
            setCloudPools(
              snap.docs.map((d) => ({ id: d.id, ...(d.data() as Omit<ProcurementPoolItem, 'id'>) }))
            ),
          (err) => handleFirestoreError(err, OperationType.LIST, 'procurementPools')
        )
      );
    };

    startSubscriptions();

    return () => {
      active = false;
      unsubs.forEach((f) => f());
    };
  }, [enablePharmacySync, authReady, user]);

  const isCloud = Boolean(user);
  const pharmacy = isCloud ? cloudPharmacy || demoState.pharmacy : demoState.pharmacy;
  const medicines = isCloud ? cloudMedicines : demoState.medicines;
  const batches = isCloud ? cloudBatches : demoState.batches;
  const stockLogs = isCloud ? cloudLogs : demoState.stockLogs;
  const invoices = isCloud ? cloudInvoices : demoState.invoices;
  const rescueCases = isCloud ? cloudRescues : demoState.rescueCases;
  const supplierOrders = isCloud ? cloudOrders : demoState.supplierOrders;
  const poolRequests = isCloud ? cloudPoolReqs : demoState.poolRequests;
  const suppliers = isCloud ? cloudSuppliers : demoState.suppliers;
  const pools = isCloud ? cloudPools : demoState.pools;
  const publicAvailability = isCloud ? cloudPublicAvail : demoState.publicAvailability;
  const verifiedPublicListings = cloudPublicAvail;

  const performerName = user?.displayName || 'Pharmacist';

  // Single-source-of-truth mutations (supports both Demo Store and Cloud Firestore!)
  const addNewStock = useCallback(
    async (input: {
      brandName: string;
      composition: string;
      strength: string;
      dosageForm: string;
      manufacturer: string;
      batchNumber: string;
      quantity: number;
      purchasePrice: number;
      mrp: number;
      expiryDate: string;
      supplierName: string;
      sourceLabel?: string;
    }) => {
      const { date, stamp } = nowLabels();
      if (!user) {
        setDemoState((prev) => {
          const existing = prev.medicines.find(
            (m) => m.brandName.toLowerCase() === input.brandName.trim().toLowerCase()
          );
          const medId = existing ? existing.id : `med_${Date.now()}`;
          const nextMedicines = existing
            ? prev.medicines.map((m) =>
                m.id === existing.id
                  ? {
                      ...m,
                      totalQty: m.totalQty + input.quantity,
                      mrp: input.mrp,
                      lastVerifiedAt: stamp,
                      updatedAtLabel: date,
                    }
                  : m
              )
            : [
                {
                  id: medId,
                  pharmacyId: prev.pharmacy.id,
                  ownerId: prev.pharmacy.id,
                  brandName: input.brandName.trim(),
                  composition: input.composition.trim() || 'Standard formulation',
                  strength: input.strength.trim() || 'Regular',
                  dosageForm: input.dosageForm.trim() || 'Tablet',
                  manufacturer: input.manufacturer.trim() || 'Standard Pharma',
                  mrp: input.mrp,
                  reorderThreshold: prev.pharmacy.lowStockDefault,
                  totalQty: input.quantity,
                  patientVisible: true,
                  fastSlowClass: 'moderate' as const,
                  lastVerifiedAt: stamp,
                  updatedAtLabel: date,
                },
                ...prev.medicines,
              ];

          const newBatch: MedicineBatch = {
            id: `bat_${Date.now()}`,
            pharmacyId: prev.pharmacy.id,
            ownerId: prev.pharmacy.id,
            medicineId: medId,
            brandName: input.brandName.trim(),
            batchNumber: input.batchNumber.trim(),
            expiryDate: input.expiryDate,
            quantity: input.quantity,
            purchasePrice: input.purchasePrice,
            mrp: input.mrp,
            supplierName: input.supplierName.trim() || 'Direct Supplier',
            status: 'active',
            lastUpdated: date,
          };

          const newLog: StockLogEntry = {
            id: `log_${Date.now()}`,
            pharmacyId: prev.pharmacy.id,
            ownerId: prev.pharmacy.id,
            medicineId: medId,
            brandName: input.brandName.trim(),
            batchNumber: input.batchNumber.trim(),
            actionType: 'add',
            deltaQty: input.quantity,
            reason: input.sourceLabel || `Added from ${input.supplierName}`,
            performedBy: performerName,
            timestampLabel: stamp,
          };

          const pubIdx = prev.publicAvailability.findIndex(
            (p) => p.pharmacyId === prev.pharmacy.id && p.brandName.toLowerCase() === input.brandName.trim().toLowerCase()
          );
          const nextPub = [...prev.publicAvailability];
          if (pubIdx >= 0) {
            nextPub[pubIdx] = { ...nextPub[pubIdx], inStock: true, mrp: input.mrp, lastVerifiedAt: stamp };
          } else {
            nextPub.unshift({
              id: `pub_${Date.now()}`,
              pharmacyId: prev.pharmacy.id,
              ownerId: prev.pharmacy.id,
              storeName: prev.pharmacy.name,
              locality: prev.pharmacy.address,
              city: prev.pharmacy.city,
              timings: '8:30 AM – 10:30 PM',
              contactPhone: prev.pharmacy.phone,
              brandName: input.brandName.trim(),
              composition: input.composition.trim() || 'Standard formulation',
              strength: input.strength.trim() || 'Regular',
              dosageForm: input.dosageForm.trim() || 'Tablet',
              mrp: input.mrp,
              inStock: true,
              alternatives: [],
              lastVerifiedAt: stamp,
              isPublic: true,
            });
          }

          return {
            ...prev,
            medicines: nextMedicines,
            batches: [newBatch, ...prev.batches],
            stockLogs: [newLog, ...prev.stockLogs],
            publicAvailability: nextPub,
          };
        });
        return;
      }

      // Cloud Firestore path
      const uid = user.uid;
      const bw = writeBatch(db);
      const existing = cloudMedicines.find(
        (m) => m.brandName.toLowerCase() === input.brandName.trim().toLowerCase()
      );
      const medRef = existing
        ? doc(db, `pharmacies/${uid}/medicines`, existing.id)
        : doc(collection(db, `pharmacies/${uid}/medicines`));

      if (existing) {
        bw.update(medRef, {
          totalQty: existing.totalQty + input.quantity,
          mrp: input.mrp,
          lastVerifiedAt: stamp,
          updatedAt: serverTimestamp(),
        });
      } else {
        bw.set(medRef, {
          pharmacyId: uid,
          ownerId: uid,
          brandName: input.brandName.trim(),
          composition: input.composition.trim() || 'Standard formulation',
          strength: input.strength.trim() || 'Regular',
          dosageForm: input.dosageForm.trim() || 'Tablet',
          manufacturer: input.manufacturer.trim() || 'Standard Pharma',
          mrp: input.mrp,
          reorderThreshold: 15,
          totalQty: input.quantity,
          patientVisible: true,
          fastSlowClass: 'moderate',
          lastVerifiedAt: stamp,
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
      }

      bw.set(doc(collection(db, `pharmacies/${uid}/batches`)), {
        pharmacyId: uid,
        ownerId: uid,
        medicineId: medRef.id,
        brandName: input.brandName.trim(),
        batchNumber: input.batchNumber.trim(),
        expiryDate: input.expiryDate,
        quantity: input.quantity,
        purchasePrice: input.purchasePrice,
        mrp: input.mrp,
        supplierName: input.supplierName.trim() || 'Direct Supplier',
        status: 'active',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });

      bw.set(doc(collection(db, `pharmacies/${uid}/stockLogs`)), {
        pharmacyId: uid,
        ownerId: uid,
        medicineId: medRef.id,
        brandName: input.brandName.trim(),
        batchNumber: input.batchNumber.trim(),
        actionType: 'add',
        deltaQty: input.quantity,
        reason: input.sourceLabel || `Added from ${input.supplierName}`,
        performedBy: performerName,
        createdAt: serverTimestamp(),
      });

      const pubDocId = `${uid.slice(0, 12)}_${medRef.id}`;
      const pubRef = doc(db, 'publicAvailability', pubDocId);
      const pubExists = cloudPublicAvail.some((p) => p.id === pubDocId);
      if (pubExists) {
        bw.update(pubRef, {
          inStock: true,
          mrp: input.mrp,
          lastVerifiedAt: stamp,
          isPublic: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        bw.set(pubRef, {
          pharmacyId: uid,
          ownerId: uid,
          storeName: pharmacy.name,
          locality: pharmacy.address.slice(0, 60),
          city: pharmacy.city,
          timings: '8:30 AM – 10:30 PM',
          brandName: input.brandName.trim(),
          composition: existing?.composition || input.composition || 'Standard formulation',
          strength: existing?.strength || input.strength || 'Regular',
          dosageForm: existing?.dosageForm || input.dosageForm || 'Tablet',
          mrp: input.mrp,
          inStock: true,
          alternatives: [],
          lastVerifiedAt: stamp,
          isPublic: true,
          updatedAt: serverTimestamp(),
        });
      }

      await bw.commit();
    },
    [user, cloudMedicines, cloudPublicAvail, pharmacy, performerName]
  );

  const approveInvoiceItems = useCallback(
    async (payload: {
      invoiceNumber: string;
      supplierName: string;
      invoiceDate: string;
      totalAmount: number;
      sourceType: 'image' | 'pdf' | 'spreadsheet' | 'manual';
      items: ExtractedInvoiceItem[];
    }) => {
      for (const item of payload.items) {
        await addNewStock({
          brandName: item.brandName,
          composition: item.composition,
          strength: item.strength,
          dosageForm: item.dosageForm,
          manufacturer: item.manufacturer,
          batchNumber: item.batchNumber,
          quantity: item.quantity,
          purchasePrice: item.purchasePrice,
          mrp: item.mrp,
          expiryDate: item.expiryDate,
          supplierName: payload.supplierName,
          sourceLabel: `Invoice #${payload.invoiceNumber} approved`,
        });
      }

      if (!user) {
        setDemoState((prev) => ({
          ...prev,
          invoices: [
            {
              id: `inv_${Date.now()}`,
              pharmacyId: prev.pharmacy.id,
              ownerId: prev.pharmacy.id,
              invoiceNumber: payload.invoiceNumber,
              supplierName: payload.supplierName,
              invoiceDate: payload.invoiceDate,
              totalAmount: payload.totalAmount,
              status: 'approved',
              sourceType: payload.sourceType,
              itemCount: payload.items.length,
              notes: 'Verified & approved by pharmacist.',
            },
            ...prev.invoices,
          ],
        }));
      } else {
        const uid = user.uid;
        const bw = writeBatch(db);
        bw.set(doc(collection(db, `pharmacies/${uid}/invoices`)), {
          pharmacyId: uid,
          ownerId: uid,
          invoiceNumber: payload.invoiceNumber,
          supplierName: payload.supplierName,
          invoiceDate: payload.invoiceDate,
          totalAmount: payload.totalAmount,
          status: 'approved',
          sourceType: payload.sourceType,
          itemCount: payload.items.length,
          notes: 'Verified & approved by pharmacist.',
          createdAt: serverTimestamp(),
          updatedAt: serverTimestamp(),
        });
        await bw.commit();
      }
    },
    [addNewStock, user]
  );

  const approvePendingInvoice = useCallback(
    async (invoiceId: string) => {
      if (!user) {
        setDemoState((prev) => ({
          ...prev,
          invoices: prev.invoices.map((i) =>
            i.id === invoiceId ? { ...i, status: 'approved' } : i
          ),
        }));
        return;
      }
      const bw = writeBatch(db);
      bw.update(doc(db, `pharmacies/${user.uid}/invoices`, invoiceId), {
        status: 'approved',
        updatedAt: serverTimestamp(),
      });
      await bw.commit();
    },
    [user]
  );

  const updateBatchAndStock = useCallback(
    async (input: {
      batchId: string;
      medicineId: string;
      newQuantity: number;
      newBatchNumber: string;
      newExpiryDate: string;
      newPurchasePrice: number;
      newMrp: number;
      actionType: 'sale' | 'return' | 'damage' | 'correction' | 'edit';
      reason: string;
    }) => {
      const { date, stamp } = nowLabels();
      const targetBatch = batches.find((b) => b.id === input.batchId);
      if (!targetBatch) return;
      const deltaQty = input.newQuantity - targetBatch.quantity;

      if (!user) {
        setDemoState((prev) => {
          const nextBatches = prev.batches.map((b) =>
            b.id === input.batchId
              ? {
                  ...b,
                  quantity: Math.max(0, input.newQuantity),
                  batchNumber: input.newBatchNumber,
                  expiryDate: input.newExpiryDate,
                  purchasePrice: input.newPurchasePrice,
                  mrp: input.newMrp,
                  lastUpdated: date,
                }
              : b
          );

          const medTotal = nextBatches
            .filter((b) => b.medicineId === input.medicineId)
            .reduce((acc, b) => acc + b.quantity, 0);

          const nextMedicines = prev.medicines.map((m) =>
            m.id === input.medicineId
              ? { ...m, totalQty: medTotal, mrp: input.newMrp, lastVerifiedAt: stamp, updatedAtLabel: date }
              : m
          );

          const nextPub = prev.publicAvailability.map((p) =>
            p.pharmacyId === prev.pharmacy.id && p.brandName === targetBatch.brandName
              ? { ...p, inStock: medTotal > 0, mrp: input.newMrp, lastVerifiedAt: stamp }
              : p
          );

          const log: StockLogEntry = {
            id: `log_${Date.now()}`,
            pharmacyId: prev.pharmacy.id,
            ownerId: prev.pharmacy.id,
            medicineId: input.medicineId,
            brandName: targetBatch.brandName,
            batchNumber: input.newBatchNumber,
            actionType: input.actionType,
            deltaQty,
            reason: input.reason || `Batch updated (${input.actionType})`,
            performedBy: performerName,
            timestampLabel: stamp,
          };

          return {
            ...prev,
            batches: nextBatches,
            medicines: nextMedicines,
            publicAvailability: nextPub,
            stockLogs: [log, ...prev.stockLogs],
          };
        });
        return;
      }

      const uid = user.uid;
      const bw = writeBatch(db);
      bw.update(doc(db, `pharmacies/${uid}/batches`, input.batchId), {
        quantity: Math.max(0, input.newQuantity),
        expiryDate: input.newExpiryDate,
        purchasePrice: input.newPurchasePrice,
        mrp: input.newMrp,
        updatedAt: serverTimestamp(),
      });

      const otherQty = cloudBatches
        .filter((b) => b.medicineId === input.medicineId && b.id !== input.batchId)
        .reduce((acc, b) => acc + b.quantity, 0);
      const nextTotal = otherQty + Math.max(0, input.newQuantity);

      bw.update(doc(db, `pharmacies/${uid}/medicines`, input.medicineId), {
        totalQty: nextTotal,
        mrp: input.newMrp,
        lastVerifiedAt: stamp,
        updatedAt: serverTimestamp(),
      });

      const pubDocId = `${uid.slice(0, 12)}_${input.medicineId}`;
      if (cloudPublicAvail.some((p) => p.id === pubDocId)) {
        bw.update(doc(db, 'publicAvailability', pubDocId), {
          inStock: nextTotal > 0,
          mrp: input.newMrp,
          lastVerifiedAt: stamp,
          updatedAt: serverTimestamp(),
        });
      }

      bw.set(doc(collection(db, `pharmacies/${uid}/stockLogs`)), {
        pharmacyId: uid,
        ownerId: uid,
        medicineId: input.medicineId,
        brandName: targetBatch.brandName,
        batchNumber: input.newBatchNumber,
        actionType: input.actionType === 'edit' ? 'correction' : input.actionType,
        deltaQty,
        reason: input.reason || `Batch updated`,
        performedBy: performerName,
        createdAt: serverTimestamp(),
      });
      await bw.commit();
    },
    [batches, cloudBatches, cloudPublicAvail, performerName, user]
  );

  const verifyAvailabilityToday = useCallback(
    async (medicineId: string) => {
      const { stamp } = nowLabels();
      const target = medicines.find((m) => m.id === medicineId);
      if (!target) return;
      if (!user) {
        setDemoState((prev) => ({
          ...prev,
          medicines: prev.medicines.map((m) =>
            m.id === medicineId ? { ...m, lastVerifiedAt: stamp } : m
          ),
          publicAvailability: prev.publicAvailability.map((p) =>
            p.pharmacyId === prev.pharmacy.id && p.brandName === target.brandName
              ? { ...p, lastVerifiedAt: stamp, inStock: target.totalQty > 0 }
              : p
          ),
        }));
        return;
      }
      const uid = user.uid;
      const bw = writeBatch(db);
      bw.update(doc(db, `pharmacies/${uid}/medicines`, medicineId), {
        lastVerifiedAt: stamp,
        updatedAt: serverTimestamp(),
      });
      const pubDocId = `${uid.slice(0, 12)}_${medicineId}`;
      const pubRef = doc(db, 'publicAvailability', pubDocId);
      const pubExists = cloudPublicAvail.some((p) => p.id === pubDocId);
      if (pubExists) {
        bw.update(pubRef, {
          inStock: target.totalQty > 0,
          mrp: target.mrp,
          lastVerifiedAt: stamp,
          isPublic: target.patientVisible,
          updatedAt: serverTimestamp(),
        });
      } else {
        bw.set(pubRef, {
          pharmacyId: uid,
          ownerId: uid,
          storeName: pharmacy.name,
          locality: pharmacy.address.slice(0, 60),
          city: pharmacy.city,
          timings: '8:30 AM – 10:30 PM',
          brandName: target.brandName,
          composition: target.composition,
          strength: target.strength,
          dosageForm: target.dosageForm,
          mrp: target.mrp,
          inStock: target.totalQty > 0,
          alternatives: [],
          lastVerifiedAt: stamp,
          isPublic: target.patientVisible,
          updatedAt: serverTimestamp(),
        });
      }
      await bw.commit();
    },
    [cloudPublicAvail, medicines, pharmacy, user]
  );

  const recordRescue = useCallback(
    async (batch: MedicineBatch, actionType: RescueCase['actionType'], recoveredAmount: number) => {
      const { date } = nowLabels();
      if (!user) {
        setDemoState((prev) => ({
          ...prev,
          batches: prev.batches.map((b) =>
            b.id === batch.id ? { ...b, status: 'rescued', lastUpdated: date } : b
          ),
          rescueCases: [
            {
              id: `rc_${Date.now()}`,
              pharmacyId: prev.pharmacy.id,
              ownerId: prev.pharmacy.id,
              batchId: batch.id,
              medicineId: batch.medicineId,
              brandName: batch.brandName,
              batchNumber: batch.batchNumber,
              expiryDate: batch.expiryDate,
              quantity: batch.quantity,
              valueAtRisk: Math.round(batch.purchasePrice * batch.quantity),
              recoveredAmount,
              actionType,
              status: 'resolved',
              notes: `Action: ${actionType.replace(/_/g, ' ')}`,
            },
            ...prev.rescueCases,
          ],
        }));
        return;
      }
      const uid = user.uid;
      const bw = writeBatch(db);
      bw.update(doc(db, `pharmacies/${uid}/batches`, batch.id), {
        status: 'rescued',
        updatedAt: serverTimestamp(),
      });
      bw.set(doc(collection(db, `pharmacies/${uid}/rescueCases`)), {
        pharmacyId: uid,
        ownerId: uid,
        batchId: batch.id,
        medicineId: batch.medicineId,
        brandName: batch.brandName,
        batchNumber: batch.batchNumber,
        expiryDate: batch.expiryDate,
        quantity: batch.quantity,
        valueAtRisk: Math.round(batch.purchasePrice * batch.quantity),
        recoveredAmount,
        actionType,
        status: 'resolved',
        notes: `Action: ${actionType.replace(/_/g, ' ')}`,
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await bw.commit();
    },
    [user]
  );

  const placeSupplierOrder = useCallback(
    async (supplier: SupplierProfile, itemsSummary: string, totalAmount: number) => {
      const { date } = nowLabels();
      if (!user) {
        setDemoState((prev) => ({
          ...prev,
          supplierOrders: [
            {
              id: `so_${Date.now()}`,
              pharmacyId: prev.pharmacy.id,
              ownerId: prev.pharmacy.id,
              supplierId: supplier.id,
              supplierName: supplier.name,
              itemsSummary,
              totalAmount,
              status: 'ordered',
              disputeReason: '',
              dateLabel: date,
            },
            ...prev.supplierOrders,
          ],
        }));
        return;
      }
      const uid = user.uid;
      const bw = writeBatch(db);
      bw.set(doc(collection(db, `pharmacies/${uid}/supplierOrders`)), {
        pharmacyId: uid,
        ownerId: uid,
        supplierId: supplier.id,
        supplierName: supplier.name,
        itemsSummary,
        totalAmount,
        status: 'ordered',
        disputeReason: '',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await bw.commit();
    },
    [user]
  );

  const confirmOrderDelivery = useCallback(
    async (order: SupplierOrder, onTimeAndAccurate: boolean, note?: string) => {
      if (!user) {
        setDemoState((prev) => ({
          ...prev,
          supplierOrders: prev.supplierOrders.map((o) =>
            o.id === order.id
              ? {
                  ...o,
                  status: onTimeAndAccurate ? 'delivered' : 'disputed',
                  disputeReason: note || '',
                }
              : o
          ),
          suppliers: prev.suppliers.map((s) =>
            s.id === order.supplierId
              ? {
                  ...s,
                  confirmedOrdersCount: s.confirmedOrdersCount + 1,
                  onTimeRate: onTimeAndAccurate
                    ? Math.min(100, Math.round((s.onTimeRate * s.confirmedOrdersCount + 100) / (s.confirmedOrdersCount + 1)))
                    : Math.max(50, Math.round((s.onTimeRate * s.confirmedOrdersCount + 50) / (s.confirmedOrdersCount + 1))),
                }
              : s
          ),
        }));
        return;
      }
      const uid = user.uid;
      const bw = writeBatch(db);
      bw.update(doc(db, `pharmacies/${uid}/supplierOrders`, order.id), {
        status: onTimeAndAccurate ? 'delivered' : 'disputed',
        disputeReason: note || '',
        updatedAt: serverTimestamp(),
      });
      await bw.commit();
    },
    [user]
  );

  const joinPoolRequirement = useCallback(
    async (poolId: string, quantity: number, maxUnitPrice: number) => {
      const targetPool = pools.find((p) => p.id === poolId);
      if (!targetPool) return;

      if (!user) {
        setDemoState((prev) => {
          const nextCount = targetPool.participatingCount + 1;
          const unlocked = nextCount >= targetPool.thresholdCount;
          return {
            ...prev,
            pools: prev.pools.map((p) =>
              p.id === poolId
                ? {
                    ...p,
                    participatingCount: nextCount,
                    totalAggregatedQty: unlocked ? p.totalAggregatedQty + quantity : 0,
                    status: unlocked && p.status === 'collecting' ? 'rfq_open' : p.status,
                  }
                : p
            ),
            poolRequests: [
              {
                id: `pr_${Date.now()}`,
                pharmacyId: prev.pharmacy.id,
                ownerId: prev.pharmacy.id,
                poolId,
                medicineName: targetPool.medicineName,
                composition: targetPool.composition,
                quantity,
                maxUnitPrice,
                status: unlocked ? 'aggregated_rfq' : 'queued_private',
              },
              ...prev.poolRequests,
            ],
          };
        });
        return;
      }

      const uid = user.uid;
      const nextCount = targetPool.participatingCount + 1;
      const unlocked = nextCount >= targetPool.thresholdCount;
      const bw = writeBatch(db);
      bw.set(doc(collection(db, `pharmacies/${uid}/poolRequests`)), {
        pharmacyId: uid,
        ownerId: uid,
        poolId,
        medicineName: targetPool.medicineName,
        composition: targetPool.composition,
        quantity,
        maxUnitPrice,
        status: unlocked ? 'aggregated_rfq' : 'queued_private',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      bw.update(doc(db, 'procurementPools', poolId), {
        participatingCount: nextCount,
        totalAggregatedQty: unlocked ? targetPool.totalAggregatedQty + quantity : targetPool.totalAggregatedQty,
        status: unlocked && targetPool.status === 'collecting' ? 'rfq_open' : targetPool.status,
        updatedAt: serverTimestamp(),
      });
      await bw.commit();
    },
    [pools, user]
  );

  const approvePoolRfq = useCallback(
    async (poolId: string, rfqDraftText: string) => {
      const targetPool = pools.find((p) => p.id === poolId);
      if (!targetPool) return;

      if (!user) {
        setDemoState((prev) => ({
          ...prev,
          pools: prev.pools.map((p) =>
            p.id === poolId
              ? {
                  ...p,
                  status: 'quotes_ready',
                  rfqDraftText,
                  bestQuotePrice: Math.round(p.baselineUnitPrice * 0.88 * 100) / 100,
                  bestSupplierName: 'Kaveri Pharma Distributors (Demo)',
                  quotesSummary: [
                    `Kaveri Pharma Distributors (Demo) · ₹${(p.baselineUnitPrice * 0.88).toFixed(2)}/unit · 24h`,
                    `Bharati Micro Distributors (Demo) · ₹${(p.baselineUnitPrice * 0.9).toFixed(2)}/unit · 48h`,
                  ],
                }
              : p
          ),
        }));
        return;
      }
      const bw = writeBatch(db);
      bw.update(doc(db, 'procurementPools', poolId), {
        status: 'quotes_ready',
        bestQuotePrice: Math.round(targetPool.baselineUnitPrice * 0.88 * 100) / 100,
        bestSupplierName: 'Kaveri Pharma Distributors',
        quotesSummary: [
          `Kaveri Pharma Distributors · ₹${(targetPool.baselineUnitPrice * 0.88).toFixed(2)}/unit · 24h`,
          `Bharati Micro Distributors · ₹${(targetPool.baselineUnitPrice * 0.9).toFixed(2)}/unit · 48h`,
        ],
        updatedAt: serverTimestamp(),
      });
      await bw.commit();
    },
    [pools, user]
  );

  const updatePharmacyProfile = useCallback(
    async (patch: Partial<PharmacyProfile>) => {
      if (!user) {
        setDemoState((prev) => ({
          ...prev,
          pharmacy: { ...prev.pharmacy, ...patch },
        }));
        return;
      }
      const bw = writeBatch(db);
      bw.update(doc(db, 'pharmacies', user.uid), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
      await bw.commit();
    },
    [user]
  );

  const resetDemoData = useCallback(() => {
    const fresh = createInitialDemoState();
    setDemoState(fresh);
    localStorage.setItem(DEMO_STORAGE_KEY, JSON.stringify(fresh));
  }, []);

  return {
    user,
    authReady,
    isCloud,
    pharmacy,
    medicines,
    batches,
    stockLogs,
    invoices,
    rescueCases,
    supplierOrders,
    poolRequests,
    suppliers,
    pools,
    publicAvailability,
    verifiedPublicListings,
    publicCloudLoaded,
    addNewStock,
    approveInvoiceItems,
    approvePendingInvoice,
    updateBatchAndStock,
    verifyAvailabilityToday,
    recordRescue,
    placeSupplierOrder,
    confirmOrderDelivery,
    joinPoolRequirement,
    approvePoolRfq,
    updatePharmacyProfile,
    resetDemoData,
  };
}
