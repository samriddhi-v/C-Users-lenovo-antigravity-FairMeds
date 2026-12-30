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
import {
  applyDemoPharmacyLocations,
  DEMO_ECOSYSTEM_ID,
  DEMO_PHARMACIES,
  DEMO_SUPPLIERS,
  normalizePrimaryDemoPharmacyName,
} from '../lib/demoEcosystem';
import { createInitialDemoState, type WorkspaceState } from '../lib/demoStore';
import { calculateSellableStockQty } from '../lib/pharmacyMetrics';
import {
  isValidPharmacyDemoState,
  LEGACY_PHARMACY_DEMO_STORAGE_KEY,
  loadDemoEnvelope,
  PHARMACY_DEMO_SCHEMA_VERSION,
  PHARMACY_DEMO_STORAGE_KEY,
  saveDemoEnvelope,
  subscribeDemoStorageEvent,
} from '../lib/demoPersistence';
import { resetDemoAccountExtension } from './useAccountUtilities';
import { resetDemoPharmacyOperatingHours } from '../lib/operatingHoursStore';
import {
  validateDeliveryFeedbackInput,
  validateDeliveryFeedbackTransition,
} from '../lib/deliveryFeedback';
import type {
  DeliveryFeedbackIssueCategory,
  DeliveryFeedbackOutcome,
  DeliveryFeedbackRecord,
  DeliveryFeedbackReviewStatus,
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

function migrateLegacyPharmacyDemoState(raw: unknown): WorkspaceState | null {
  if (!isValidPharmacyDemoState(raw)) return null;
  // Pre-v4 Bengaluru demo snapshots are cleanly re-seeded to Kesariyapur (Demo), Rajasthan
  // to avoid mixing legacy Bengaluru pharmacy/supplier IDs with the unified ecosystem.
  const isKesariyapur =
    raw.pharmacy.id === 'demo_pharmacy' &&
    raw.pharmacy.city.toLowerCase().includes('kesariyapur');
  if (!isKesariyapur) return null;
  const fresh = createInitialDemoState();
  return {
    pharmacy: { ...fresh.pharmacy, ...raw.pharmacy },
    medicines: raw.medicines,
    batches: raw.batches,
    stockLogs: raw.stockLogs,
    invoices: raw.invoices,
    rescueCases: raw.rescueCases,
    supplierOrders: raw.supplierOrders,
    deliveryFeedback: Array.isArray(raw.deliveryFeedback) ? raw.deliveryFeedback : [],
    poolRequests: raw.poolRequests,
    suppliers: raw.suppliers.length > 0 ? raw.suppliers : fresh.suppliers,
    pools: raw.pools.length > 0 ? raw.pools : fresh.pools,
    publicAvailability:
      raw.publicAvailability.length > 0 ? raw.publicAvailability : fresh.publicAvailability,
  };
}

function withAuthoritativeDemoLocations(state: WorkspaceState): WorkspaceState {
  const primary = DEMO_PHARMACIES[0];
  const pharmacy =
    state.pharmacy.id === primary.id
      ? {
          ...state.pharmacy,
          name: normalizePrimaryDemoPharmacyName(state.pharmacy.name),
          address: `${primary.locality}, ${primary.city}`,
          city: primary.city,
        }
      : state.pharmacy;
  return {
    ...state,
    pharmacy,
    publicAvailability: applyDemoPharmacyLocations(state.publicAvailability),
  };
}

function loadLocalDemoState(allowWrite: boolean) {
  const loaded = loadDemoEnvelope<WorkspaceState>({
    key: PHARMACY_DEMO_STORAGE_KEY,
    legacyKey: LEGACY_PHARMACY_DEMO_STORAGE_KEY,
    schemaVersion: PHARMACY_DEMO_SCHEMA_VERSION,
    ecosystemId: DEMO_ECOSYSTEM_ID,
    createDefault: createInitialDemoState,
    validate: isValidPharmacyDemoState,
    migrateLegacy: migrateLegacyPharmacyDemoState,
    workspaceLabel: 'Pharmacy',
    allowWrite,
  });
  return {
    ...loaded,
    state: withAuthoritativeDemoLocations(loaded.state),
  };
}

function nowLabels() {
  const iso = new Date().toISOString();
  return {
    date: iso.slice(0, 10),
    stamp: iso.slice(0, 16).replace('T', ' '),
  };
}

export type PharmacyErrorKind = 'none' | 'permission_denied' | 'network' | 'unknown';

export interface UseUnifiedStoreOptions {
  /** Shared user from useAuthSession (avoids duplicate onAuthStateChanged listeners). */
  user?: User | null;
  /** Shared authReady from useAuthSession. */
  authReady?: boolean;
  /**
   * When true, runs the Pharmacy workspace strictly against local isolated demoState.
   * Zero private Firestore subscriptions or writes are performed.
   */
  isPreviewMode?: boolean;
  /** When true (and not in preview mode), subscribes read-only to the signed-in user's Pharmacy doc. */
  enablePharmacySync?: boolean;
  /** When true, subscribes to publicAvailability listings (Patient & Pharmacy). */
  enablePublicListings?: boolean;
}

function classifyPharmacyError(err: unknown): { kind: PharmacyErrorKind; message: string } {
  const raw = err instanceof Error ? err.message : String(err ?? '');
  const lower = raw.toLowerCase();
  if (lower.includes('permission-denied') || lower.includes('insufficient permissions')) {
    return {
      kind: 'permission_denied',
      message: 'Access to this Pharmacy workspace is not authorised for your account.',
    };
  }
  if (lower.includes('unavailable') || lower.includes('offline') || lower.includes('network')) {
    return {
      kind: 'network',
      message: 'Unable to reach Pharmacy records right now. Check your connection and try again.',
    };
  }
  return {
    kind: 'unknown',
    message: 'Could not load Pharmacy workspace details right now. Please try again.',
  };
}

export function useUnifiedStore(options: UseUnifiedStoreOptions = {}) {
  const usesExternalAuth = options.authReady !== undefined || options.user !== undefined;
  const isPreviewMode = Boolean(options.isPreviewMode);
  const enablePharmacySync = options.enablePharmacySync ?? true;
  const enablePublicListings = options.enablePublicListings ?? true;

  const [internalUser, setInternalUser] = useState<User | null>(null);
  const [internalAuthReady, setInternalAuthReady] = useState(false);
  const user = usesExternalAuth ? (options.user ?? null) : internalUser;
  const authReady = usesExternalAuth ? Boolean(options.authReady) : internalAuthReady;

  const [initialDemoLoad] = useState(() => loadLocalDemoState(isPreviewMode));
  const [demoState, setDemoState] = useState<WorkspaceState>(initialDemoLoad.state);
  const [demoRecoveryNotice, setDemoRecoveryNotice] = useState<string | null>(
    isPreviewMode ? (initialDemoLoad.notice ?? null) : null
  );
  const dismissDemoRecoveryNotice = useCallback(() => setDemoRecoveryNotice(null), []);
  const [pharmacyRetryNonce, setPharmacyRetryNonce] = useState(0);

  // Firestore-backed slices strictly for authenticated live sessions (never mixed with demoState)
  const [cloudPharmacy, setCloudPharmacy] = useState<PharmacyProfile | null>(null);
  const [pharmacyLoaded, setPharmacyLoaded] = useState(false);
  const [pharmacyErrorKind, setPharmacyErrorKind] = useState<PharmacyErrorKind>('none');
  const [pharmacyErrorMessage, setPharmacyErrorMessage] = useState<string | null>(null);
  const [cloudMedicines, setCloudMedicines] = useState<MedicineItem[]>([]);
  const [cloudBatches, setCloudBatches] = useState<MedicineBatch[]>([]);
  const [cloudLogs, setCloudLogs] = useState<StockLogEntry[]>([]);
  const [cloudInvoices, setCloudInvoices] = useState<WorkspaceState['invoices']>([]);
  const [cloudRescues, setCloudRescues] = useState<RescueCase[]>([]);
  const [cloudOrders, setCloudOrders] = useState<SupplierOrder[]>([]);
  const [cloudDeliveryFeedback, setCloudDeliveryFeedback] = useState<DeliveryFeedbackRecord[]>([]);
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

  // Clear private cloud slices when signed out or entering preview mode.
  useEffect(() => {
    if (!authReady || (user && !isPreviewMode)) return;
    setCloudPharmacy(null);
    setPharmacyLoaded(false);
    setPharmacyErrorKind('none');
    setPharmacyErrorMessage(null);
    setCloudMedicines([]);
    setCloudBatches([]);
    setCloudLogs([]);
    setCloudInvoices([]);
    setCloudRescues([]);
    setCloudOrders([]);
    setCloudDeliveryFeedback([]);
    setCloudPoolReqs([]);
    setCloudSuppliers([]);
    setCloudPools([]);
  }, [authReady, user, isPreviewMode]);

  // Persist demo state strictly in versioned localStorage only while in explicit preview mode,
  // and keep multiple open preview tabs synchronized via the browser storage event.
  useEffect(() => {
    if (!isPreviewMode) return;
    saveDemoEnvelope(
      PHARMACY_DEMO_STORAGE_KEY,
      PHARMACY_DEMO_SCHEMA_VERSION,
      demoState,
      DEMO_ECOSYSTEM_ID
    );
  }, [demoState, isPreviewMode]);

  useEffect(() => {
    if (!isPreviewMode) return;
    return subscribeDemoStorageEvent<WorkspaceState>(
      PHARMACY_DEMO_STORAGE_KEY,
      PHARMACY_DEMO_SCHEMA_VERSION,
      isValidPharmacyDemoState,
      (synced) => setDemoState(withAuthoritativeDemoLocations(synced))
    );
  }, [isPreviewMode]);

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

  // Subscribe read-only to the signed-in user's Pharmacy profile doc.
  // NEVER auto-provisions or auto-seeds Pharmacy, staff, public listings, suppliers, or pools.
  useEffect(() => {
    if (!enablePharmacySync || isPreviewMode || !authReady || !user) return;
    const uid = user.uid;
    setPharmacyLoaded(false);
    setPharmacyErrorKind('none');
    setPharmacyErrorMessage(null);

    const unsub = onSnapshot(
      doc(db, 'pharmacies', uid),
      (snap) => {
        if (snap.exists()) {
          setCloudPharmacy({ id: snap.id, ...(snap.data() as Omit<PharmacyProfile, 'id'>) });
        } else {
          setCloudPharmacy(null);
          setCloudMedicines([]);
          setCloudBatches([]);
          setCloudLogs([]);
          setCloudInvoices([]);
          setCloudRescues([]);
          setCloudOrders([]);
          setCloudPoolReqs([]);
        }
        setPharmacyLoaded(true);
        setPharmacyErrorKind('none');
        setPharmacyErrorMessage(null);
      },
      (err) => {
        const classified = classifyPharmacyError(err);
        setCloudPharmacy(null);
        setPharmacyLoaded(true);
        setPharmacyErrorKind(classified.kind);
        setPharmacyErrorMessage(classified.message);
        if (classified.kind !== 'permission_denied') {
          console.error('Pharmacy profile load error:', err);
        }
      }
    );

    return () => unsub();
  }, [enablePharmacySync, isPreviewMode, authReady, user, pharmacyRetryNonce]);

  // Attach Pharmacy subcollection listeners ONLY when an authorised Pharmacy profile exists.
  const cloudPharmacyId = cloudPharmacy?.id ?? null;
  useEffect(() => {
    if (!enablePharmacySync || isPreviewMode || !authReady || !user || !cloudPharmacyId) return;
    const uid = user.uid;
    const unsubs: Array<() => void> = [];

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

    // UX-only admin reviewer flag; Firestore rules independently enforce isAdmin() server-side.
    const isVerifiedAdminUser =
      Boolean(user.emailVerified) && user.email === 'samriddhiv4@gmail.com';
    const feedbackQuery = isVerifiedAdminUser
      ? query(collection(db, 'deliveryFeedback'), limit(200))
      : query(collection(db, 'deliveryFeedback'), where('pharmacyId', '==', uid), limit(150));
    unsubs.push(
      onSnapshot(
        feedbackQuery,
        (snap) =>
          setCloudDeliveryFeedback(
            snap.docs.map((d) => ({
              id: d.id,
              ...(d.data() as Omit<DeliveryFeedbackRecord, 'id'>),
            }))
          ),
        () => {
          // Keep feedback empty cleanly if collection rules deny before deployment.
          setCloudDeliveryFeedback([]);
        }
      )
    );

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

    return () => {
      unsubs.forEach((f) => f());
    };
  }, [enablePharmacySync, isPreviewMode, authReady, user, cloudPharmacyId]);

  const isCloud = !isPreviewMode && Boolean(user);
  // UX-only indicator; Firestore rules independently enforce server-side admin verification.
  const isAdminReviewer =
    isCloud && Boolean(user?.emailVerified) && user?.email === 'samriddhiv4@gmail.com';
  const hasPharmacy = isPreviewMode ? true : Boolean(cloudPharmacy);
  // Strict isolation: never fall back to demoState for authenticated sessions or non-preview views.
  const pharmacy: PharmacyProfile | null = isPreviewMode ? demoState.pharmacy : cloudPharmacy;
  const medicines = isPreviewMode ? demoState.medicines : isCloud ? cloudMedicines : [];
  const batches = isPreviewMode ? demoState.batches : isCloud ? cloudBatches : [];
  const stockLogs = isPreviewMode ? demoState.stockLogs : isCloud ? cloudLogs : [];
  const invoices = isPreviewMode ? demoState.invoices : isCloud ? cloudInvoices : [];
  const rescueCases = isPreviewMode ? demoState.rescueCases : isCloud ? cloudRescues : [];
  const supplierOrders = isPreviewMode ? demoState.supplierOrders : isCloud ? cloudOrders : [];
  const deliveryFeedback: DeliveryFeedbackRecord[] = isPreviewMode
    ? demoState.deliveryFeedback ?? []
    : isCloud
    ? cloudDeliveryFeedback
    : [];
  const poolRequests = isPreviewMode ? demoState.poolRequests : isCloud ? cloudPoolReqs : [];
  const suppliers = isPreviewMode ? demoState.suppliers : isCloud ? cloudSuppliers : [];
  const pools = isPreviewMode ? demoState.pools : isCloud ? cloudPools : [];
  const publicAvailability = isPreviewMode
    ? demoState.publicAvailability
    : isCloud
    ? cloudPublicAvail
    : [];
  const verifiedPublicListings = cloudPublicAvail;
  const demoPublicAvailability = demoState.publicAvailability;

  const performerName = isPreviewMode
    ? 'Demo Pharmacist'
    : user?.displayName || 'Pharmacist';

  const retryPharmacyLoad = useCallback(() => {
    setPharmacyRetryNonce((n) => n + 1);
  }, []);

  const assertCloudPharmacyAuthorized = useCallback(() => {
    if (!user || !cloudPharmacy) {
      throw new Error('No authorised Pharmacy workspace is linked to this account.');
    }
    return user.uid;
  }, [user, cloudPharmacy]);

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
      if (isPreviewMode) {
        setDemoState((prev) => {
          const existing = prev.medicines.find(
            (m) => m.brandName.toLowerCase() === input.brandName.trim().toLowerCase()
          );
          const medId = existing ? existing.id : `med_${Date.now()}`;
          const newBatch: MedicineBatch = {
            id: `bat_${Date.now()}`,
            pharmacyId: prev.pharmacy.id,
            ownerId: prev.pharmacy.id,
            medicineId: medId,
            brandName: input.brandName.trim(),
            batchNumber: input.batchNumber.trim(),
            expiryDate: input.expiryDate,
            quantity: Math.max(0, input.quantity),
            purchasePrice: input.purchasePrice,
            mrp: input.mrp,
            supplierName: input.supplierName.trim() || 'Direct Supplier',
            status: 'active',
            lastUpdated: date,
          };

          const nextBatches = [newBatch, ...prev.batches];
          const nextTotal = calculateSellableStockQty(nextBatches, medId);

          const nextMedicines = existing
            ? prev.medicines.map((m) =>
                m.id === existing.id
                  ? {
                      ...m,
                      totalQty: nextTotal,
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
                  totalQty: nextTotal,
                  patientVisible: true,
                  fastSlowClass: 'moderate' as const,
                  lastVerifiedAt: stamp,
                  updatedAtLabel: date,
                },
                ...prev.medicines,
              ];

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
            nextPub[pubIdx] = { ...nextPub[pubIdx], inStock: nextTotal > 0, mrp: input.mrp, lastVerifiedAt: stamp };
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
              inStock: nextTotal > 0,
              alternatives: [],
              lastVerifiedAt: stamp,
              isPublic: true,
            });
          }

          return {
            ...prev,
            medicines: nextMedicines,
            batches: nextBatches,
            stockLogs: [newLog, ...prev.stockLogs],
            publicAvailability: nextPub,
          };
        });
        return;
      }

      // Cloud Firestore path (only when explicitly authorised)
      const uid = assertCloudPharmacyAuthorized();
      const activePharmacy = cloudPharmacy!;
      const bw = writeBatch(db);
      const existing = cloudMedicines.find(
        (m) => m.brandName.toLowerCase() === input.brandName.trim().toLowerCase()
      );
      const medRef = existing
        ? doc(db, `pharmacies/${uid}/medicines`, existing.id)
        : doc(collection(db, `pharmacies/${uid}/medicines`));

      const addedQty = Math.max(0, input.quantity);
      const nextCloudTotal = calculateSellableStockQty(
        [
          ...cloudBatches,
          {
            medicineId: medRef.id,
            quantity: addedQty,
            expiryDate: input.expiryDate,
            status: 'active',
          },
        ],
        medRef.id
      );

      if (existing) {
        bw.update(medRef, {
          totalQty: nextCloudTotal,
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
          totalQty: nextCloudTotal,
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
        quantity: addedQty,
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
        deltaQty: addedQty,
        reason: input.sourceLabel || `Added from ${input.supplierName}`,
        performedBy: performerName,
        createdAt: serverTimestamp(),
      });

      const pubDocId = `${uid.slice(0, 12)}_${medRef.id}`;
      const pubRef = doc(db, 'publicAvailability', pubDocId);
      const pubExists = cloudPublicAvail.some((p) => p.id === pubDocId);
      if (pubExists) {
        bw.update(pubRef, {
          inStock: nextCloudTotal > 0,
          mrp: input.mrp,
          lastVerifiedAt: stamp,
          isPublic: true,
          updatedAt: serverTimestamp(),
        });
      } else {
        bw.set(pubRef, {
          pharmacyId: uid,
          ownerId: uid,
          storeName: activePharmacy.name,
          locality: activePharmacy.address.slice(0, 60),
          city: activePharmacy.city,
          timings: '8:30 AM – 10:30 PM',
          brandName: input.brandName.trim(),
          composition: existing?.composition || input.composition || 'Standard formulation',
          strength: existing?.strength || input.strength || 'Regular',
          dosageForm: existing?.dosageForm || input.dosageForm || 'Tablet',
          mrp: input.mrp,
          inStock: nextCloudTotal > 0,
          alternatives: [],
          lastVerifiedAt: stamp,
          isPublic: true,
          updatedAt: serverTimestamp(),
        });
      }

      await bw.commit();
    },
    [isPreviewMode, assertCloudPharmacyAuthorized, cloudBatches, cloudMedicines, cloudPharmacy, cloudPublicAvail, performerName]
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

      if (isPreviewMode) {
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
        const uid = assertCloudPharmacyAuthorized();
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
    [addNewStock, isPreviewMode, assertCloudPharmacyAuthorized]
  );

  const approvePendingInvoice = useCallback(
    async (invoiceId: string) => {
      if (isPreviewMode) {
        setDemoState((prev) => ({
          ...prev,
          invoices: prev.invoices.map((i) =>
            i.id === invoiceId ? { ...i, status: 'approved' } : i
          ),
        }));
        return;
      }
      const uid = assertCloudPharmacyAuthorized();
      const bw = writeBatch(db);
      bw.update(doc(db, `pharmacies/${uid}/invoices`, invoiceId), {
        status: 'approved',
        updatedAt: serverTimestamp(),
      });
      await bw.commit();
    },
    [isPreviewMode, assertCloudPharmacyAuthorized]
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

      if (isPreviewMode) {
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

          const medTotal = calculateSellableStockQty(nextBatches, input.medicineId);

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

      const uid = assertCloudPharmacyAuthorized();
      const bw = writeBatch(db);
      bw.update(doc(db, `pharmacies/${uid}/batches`, input.batchId), {
        quantity: Math.max(0, input.newQuantity),
        expiryDate: input.newExpiryDate,
        purchasePrice: input.newPurchasePrice,
        mrp: input.newMrp,
        updatedAt: serverTimestamp(),
      });

      const nextCloudBatches = cloudBatches.map((b) =>
        b.id === input.batchId
          ? {
              ...b,
              quantity: Math.max(0, input.newQuantity),
              expiryDate: input.newExpiryDate,
              purchasePrice: input.newPurchasePrice,
              mrp: input.newMrp,
            }
          : b
      );
      const nextTotal = calculateSellableStockQty(nextCloudBatches, input.medicineId);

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
    [batches, cloudBatches, cloudPublicAvail, performerName, isPreviewMode, assertCloudPharmacyAuthorized]
  );

  const verifyAvailabilityToday = useCallback(
    async (medicineId: string) => {
      const { stamp } = nowLabels();
      const target = medicines.find((m) => m.id === medicineId);
      if (!target) return;
      if (isPreviewMode) {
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
      const uid = assertCloudPharmacyAuthorized();
      const activePharmacy = cloudPharmacy!;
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
          storeName: activePharmacy.name,
          locality: activePharmacy.address.slice(0, 60),
          city: activePharmacy.city,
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
    [cloudPharmacy, cloudPublicAvail, medicines, isPreviewMode, assertCloudPharmacyAuthorized]
  );

  const recordRescue = useCallback(
    async (batch: MedicineBatch, actionType: RescueCase['actionType'], recoveredAmount: number) => {
      const { date, stamp } = nowLabels();
      if (isPreviewMode) {
        setDemoState((prev) => {
          const nextBatches = prev.batches.map((b) =>
            b.id === batch.id ? { ...b, status: 'rescued' as const, lastUpdated: date } : b
          );
          const nextTotal = calculateSellableStockQty(nextBatches, batch.medicineId);
          return {
            ...prev,
            batches: nextBatches,
            medicines: prev.medicines.map((m) =>
              m.id === batch.medicineId
                ? { ...m, totalQty: nextTotal, lastVerifiedAt: stamp, updatedAtLabel: date }
                : m
            ),
            publicAvailability: prev.publicAvailability.map((p) =>
              p.pharmacyId === prev.pharmacy.id && p.brandName === batch.brandName
                ? { ...p, inStock: nextTotal > 0, lastVerifiedAt: stamp }
                : p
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
          };
        });
        return;
      }
      const uid = assertCloudPharmacyAuthorized();
      const bw = writeBatch(db);
      const nextCloudBatches = cloudBatches.map((b) =>
        b.id === batch.id ? { ...b, status: 'rescued' as const } : b
      );
      const nextCloudTotal = calculateSellableStockQty(nextCloudBatches, batch.medicineId);
      bw.update(doc(db, `pharmacies/${uid}/batches`, batch.id), {
        status: 'rescued',
        updatedAt: serverTimestamp(),
      });
      bw.update(doc(db, `pharmacies/${uid}/medicines`, batch.medicineId), {
        totalQty: nextCloudTotal,
        lastVerifiedAt: stamp,
        updatedAt: serverTimestamp(),
      });
      const pubDocId = `${uid.slice(0, 12)}_${batch.medicineId}`;
      if (cloudPublicAvail.some((p) => p.id === pubDocId)) {
        bw.update(doc(db, 'publicAvailability', pubDocId), {
          inStock: nextCloudTotal > 0,
          lastVerifiedAt: stamp,
          updatedAt: serverTimestamp(),
        });
      }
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
    [cloudBatches, cloudPublicAvail, isPreviewMode, assertCloudPharmacyAuthorized]
  );

  const placeSupplierOrder = useCallback(
    async (supplier: SupplierProfile, itemsSummary: string, totalAmount: number) => {
      const { date } = nowLabels();
      if (isPreviewMode) {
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
      const uid = assertCloudPharmacyAuthorized();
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
    [isPreviewMode, assertCloudPharmacyAuthorized]
  );

  /**
   * Updates strictly SupplierOrder workflow status (ordered | delivered | disputed).
   * Does NOT mutate supplier aggregate metrics — FairReach reliability uses only
   * confirmed DeliveryFeedbackRecord entries so feedback is never double-counted.
   */
  const confirmOrderDelivery = useCallback(
    async (
      order: SupplierOrder,
      onTimeAndAccurate: boolean,
      note?: string,
      statusOverride?: SupplierOrder['status']
    ) => {
      const nextStatus: SupplierOrder['status'] =
        statusOverride || (onTimeAndAccurate ? 'delivered' : 'disputed');
      const nextReason = (note || '').trim().slice(0, 300);

      if (isPreviewMode) {
        setDemoState((prev) => ({
          ...prev,
          supplierOrders: prev.supplierOrders.map((o) =>
            o.id === order.id
              ? {
                  ...o,
                  status: nextStatus,
                  disputeReason: nextReason,
                }
              : o
          ),
        }));
        return;
      }
      const uid = assertCloudPharmacyAuthorized();
      const bw = writeBatch(db);
      bw.update(doc(db, `pharmacies/${uid}/supplierOrders`, order.id), {
        status: nextStatus,
        disputeReason: nextReason,
        updatedAt: serverTimestamp(),
      });
      await bw.commit();
    },
    [isPreviewMode, assertCloudPharmacyAuthorized]
  );

  const submitDeliveryFeedback = useCallback(
    async (
      order: SupplierOrder,
      input: {
        outcome: DeliveryFeedbackOutcome;
        issueCategories?: DeliveryFeedbackIssueCategory[];
        note?: string;
      }
    ): Promise<DeliveryFeedbackRecord> => {
      const supplier = suppliers.find((s) => s.id === order.supplierId);
      const { stamp } = nowLabels();

      if (isPreviewMode) {
        const currentList = demoState.deliveryFeedback ?? [];
        const checked = validateDeliveryFeedbackInput({
          pharmacyId: demoState.pharmacy.id,
          order,
          submitterId: demoState.pharmacy.id,
          outcome: input.outcome,
          issueCategories: input.issueCategories,
          note: input.note,
          existingFeedback: currentList,
          supplierOwnerId: supplier?.ownerId && supplier.ownerId !== demoState.pharmacy.id ? supplier.ownerId : undefined,
          isDemo: true,
          submittedAtLabel: stamp,
        });
        if (!checked.ok) {
          throw new Error(checked.error);
        }
        const record = checked.value;
        setDemoState((prev) => ({
          ...prev,
          deliveryFeedback: [record, ...(prev.deliveryFeedback ?? [])],
        }));
        return record;
      }

      const uid = assertCloudPharmacyAuthorized();
      const checked = validateDeliveryFeedbackInput({
        pharmacyId: uid,
        order,
        submitterId: uid,
        outcome: input.outcome,
        issueCategories: input.issueCategories,
        note: input.note,
        existingFeedback: cloudDeliveryFeedback,
        supplierOwnerId: supplier?.ownerId,
        isDemo: false,
        submittedAtLabel: stamp,
      });
      if (!checked.ok) {
        throw new Error(checked.error);
      }
      const record = checked.value;
      const bw = writeBatch(db);
      bw.set(doc(db, 'deliveryFeedback', record.id), {
        id: record.id,
        pharmacyId: record.pharmacyId,
        supplierId: record.supplierId,
        orderId: record.orderId,
        submitterId: record.submitterId,
        submittedAt: record.submittedAt,
        outcome: record.outcome,
        issueCategories: record.issueCategories,
        ...(record.note ? { note: record.note } : {}),
        reviewStatus: 'pending',
        createdAt: serverTimestamp(),
        updatedAt: serverTimestamp(),
      });
      await bw.commit();
      return record;
    },
    [
      isPreviewMode,
      suppliers,
      demoState.deliveryFeedback,
      demoState.pharmacy.id,
      cloudDeliveryFeedback,
      assertCloudPharmacyAuthorized,
    ]
  );

  const reviewDeliveryFeedback = useCallback(
    async (
      feedbackId: string,
      decision: Exclude<DeliveryFeedbackReviewStatus, 'pending'>,
      reviewReason: string
    ): Promise<void> => {
      const { stamp } = nowLabels();

      if (isPreviewMode) {
        const currentList = demoState.deliveryFeedback ?? [];
        const existing = currentList.find((f) => f.id === feedbackId);
        const supplier = existing ? suppliers.find((s) => s.id === existing.supplierId) : undefined;
        // Distinct demo reviewer persona prevents self-review bypass in demonstration mode.
        const demoReviewerId = 'demo_reviewer';
        const checked = validateDeliveryFeedbackTransition({
          existing,
          nextReviewStatus: decision,
          actorUid: demoReviewerId,
          isAuthorizedReviewer: true,
          supplierOwnerId:
            supplier?.ownerId && supplier.ownerId !== demoState.pharmacy.id
              ? supplier.ownerId
              : undefined,
          reviewReason,
          reviewedAtLabel: stamp,
        });
        if (!checked.ok) {
          throw new Error(checked.error);
        }
        setDemoState((prev) => ({
          ...prev,
          deliveryFeedback: (prev.deliveryFeedback ?? []).map((f) =>
            f.id === feedbackId
              ? {
                  ...f,
                  reviewStatus: checked.value.reviewStatus,
                  reviewerId: checked.value.reviewerId,
                  reviewedAt: checked.value.reviewedAt,
                  ...(checked.value.reviewReason
                    ? { reviewReason: checked.value.reviewReason }
                    : {}),
                }
              : f
          ),
        }));
        return;
      }

      const uid = assertCloudPharmacyAuthorized();
      const existing = cloudDeliveryFeedback.find((f) => f.id === feedbackId);
      const supplier = existing ? suppliers.find((s) => s.id === existing.supplierId) : undefined;
      const checked = validateDeliveryFeedbackTransition({
        existing,
        nextReviewStatus: decision,
        actorUid: uid,
        isAuthorizedReviewer: isAdminReviewer,
        supplierOwnerId: supplier?.ownerId,
        reviewReason,
        reviewedAtLabel: stamp,
      });
      if (!checked.ok) {
        throw new Error(checked.error);
      }
      const bw = writeBatch(db);
      bw.update(doc(db, 'deliveryFeedback', feedbackId), {
        reviewStatus: checked.value.reviewStatus,
        reviewerId: uid,
        reviewedAt: serverTimestamp(),
        reviewReason: checked.value.reviewReason,
        updatedAt: serverTimestamp(),
      });
      await bw.commit();
    },
    [
      isPreviewMode,
      demoState.deliveryFeedback,
      demoState.pharmacy.id,
      cloudDeliveryFeedback,
      suppliers,
      isAdminReviewer,
      assertCloudPharmacyAuthorized,
    ]
  );

  const joinPoolRequirement = useCallback(
    async (poolId: string, quantity: number, maxUnitPrice: number) => {
      const targetPool = pools.find((p) => p.id === poolId);
      if (!targetPool) return;

      if (isPreviewMode) {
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

      const uid = assertCloudPharmacyAuthorized();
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
    [pools, isPreviewMode, assertCloudPharmacyAuthorized]
  );

  const approvePoolRfq = useCallback(
    async (poolId: string, rfqDraftText: string) => {
      const targetPool = pools.find((p) => p.id === poolId);
      if (!targetPool) return;

      const availableSuppliers = suppliers.length > 0 ? suppliers : [...DEMO_SUPPLIERS];
      const primarySupplier =
        availableSuppliers.find((s) => s.name === targetPool.bestSupplierName) ||
        availableSuppliers[0];
      const secondarySupplier =
        availableSuppliers.find((s) => s.id !== primarySupplier.id) || primarySupplier;

      const bestUnit = Math.round(targetPool.baselineUnitPrice * 0.88 * 100) / 100;
      const altUnit = Math.round(targetPool.baselineUnitPrice * 0.9 * 100) / 100;
      const quotesSummary =
        secondarySupplier.id !== primarySupplier.id
          ? [
              `${primarySupplier.name} · ₹${bestUnit.toFixed(2)}/unit · 24h`,
              `${secondarySupplier.name} · ₹${altUnit.toFixed(2)}/unit · 48h`,
            ]
          : [`${primarySupplier.name} · ₹${bestUnit.toFixed(2)}/unit · 24h`];

      if (isPreviewMode) {
        setDemoState((prev) => ({
          ...prev,
          pools: prev.pools.map((p) =>
            p.id === poolId
              ? {
                  ...p,
                  status: 'quotes_ready',
                  rfqDraftText,
                  bestQuotePrice: bestUnit,
                  bestSupplierName: primarySupplier.name,
                  quotesSummary,
                }
              : p
          ),
        }));
        return;
      }
      const uid = assertCloudPharmacyAuthorized();
      void uid;
      const bw = writeBatch(db);
      bw.update(doc(db, 'procurementPools', poolId), {
        status: 'quotes_ready',
        bestQuotePrice: bestUnit,
        bestSupplierName: primarySupplier.name,
        quotesSummary,
        updatedAt: serverTimestamp(),
      });
      await bw.commit();
    },
    [pools, suppliers, isPreviewMode, assertCloudPharmacyAuthorized]
  );

  const updatePharmacyProfile = useCallback(
    async (patch: Partial<PharmacyProfile>) => {
      if (isPreviewMode) {
        setDemoState((prev) => ({
          ...prev,
          pharmacy: { ...prev.pharmacy, ...patch },
        }));
        return;
      }
      const uid = assertCloudPharmacyAuthorized();
      const bw = writeBatch(db);
      bw.update(doc(db, 'pharmacies', uid), {
        ...patch,
        updatedAt: serverTimestamp(),
      });
      await bw.commit();
    },
    [isPreviewMode, assertCloudPharmacyAuthorized]
  );

  const resetDemoData = useCallback(() => {
    const fresh = createInitialDemoState();
    setDemoState(fresh);
    setDemoRecoveryNotice(null);
    saveDemoEnvelope(
      PHARMACY_DEMO_STORAGE_KEY,
      PHARMACY_DEMO_SCHEMA_VERSION,
      fresh,
      DEMO_ECOSYSTEM_ID
    );
    resetDemoAccountExtension();
    resetDemoPharmacyOperatingHours('demo_pharmacy');
  }, []);

  return {
    user,
    authReady,
    isCloud,
    isPreviewMode,
    hasPharmacy,
    pharmacyLoaded,
    pharmacyErrorKind,
    pharmacyErrorMessage,
    retryPharmacyLoad,
    pharmacy,
    medicines,
    batches,
    stockLogs,
    invoices,
    rescueCases,
    supplierOrders,
    deliveryFeedback,
    isAdminReviewer,
    poolRequests,
    suppliers,
    pools,
    publicAvailability,
    verifiedPublicListings,
    demoPublicAvailability,
    demoRecoveryNotice,
    dismissDemoRecoveryNotice,
    publicCloudLoaded,
    addNewStock,
    approveInvoiceItems,
    approvePendingInvoice,
    updateBatchAndStock,
    verifyAvailabilityToday,
    recordRescue,
    placeSupplierOrder,
    confirmOrderDelivery,
    submitDeliveryFeedback,
    reviewDeliveryFeedback,
    joinPoolRequirement,
    approvePoolRfq,
    updatePharmacyProfile,
    resetDemoData,
  };
}
