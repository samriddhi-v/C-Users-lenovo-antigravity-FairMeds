import { useCallback, useEffect, useMemo, useRef, useState } from 'react';
import { onAuthStateChanged, type User } from 'firebase/auth';
import { auth } from '../lib/firebase';
import {
  addClinicMember as addClinicMemberService,
  approveClinicRequirement as approveClinicRequirementService,
  ClinicStoreError,
  createClinic as createClinicService,
  createClinicBatchAndReceive as createClinicBatchAndReceiveService,
  createClinicMedicine as createClinicMedicineService,
  createClinicRequirement as createClinicRequirementService,
  createClinicSupplierOrder as createClinicSupplierOrderService,
  deactivateClinicMember as deactivateClinicMemberService,
  deleteClinicBatchAndAdjustStock as deleteClinicBatchAndAdjustStockService,
  deleteClinicMedicine as deleteClinicMedicineService,
  deleteClinicRequirement as deleteClinicRequirementService,
  deleteDraftClinicSupplierOrder as deleteDraftClinicSupplierOrderService,
  getClinicBatches,
  getClinicMedicines,
  getClinicProfile as getClinicProfileService,
  getClinicRequirements,
  getClinicStockLogs,
  getClinicSupplierOrderLineItems,
  getClinicSupplierOrders,
  getSharedSuppliers,
  progressClinicRequirement as progressClinicRequirementService,
  receiveClinicSupplierOrderLines as receiveClinicSupplierOrderLinesService,
  recordClinicStockMovement as recordClinicStockMovementService,
  subscribeClinicMembers,
  subscribeClinicProfile,
  subscribeCurrentClinicMember,
  updateClinicBatch as updateClinicBatchService,
  updateClinicMedicine as updateClinicMedicineService,
  updateClinicMember as updateClinicMemberService,
  updateClinicProfile as updateClinicProfileService,
  updateClinicRequirement as updateClinicRequirementService,
  updateClinicSupplierOrderDispute as updateClinicSupplierOrderDisputeService,
  updateClinicSupplierOrderLinePreReceipt as updateClinicSupplierOrderLinePreReceiptService,
  updateClinicSupplierOrderPreReceipt as updateClinicSupplierOrderPreReceiptService,
  type AddClinicMemberInput,
  type ClinicBatchReadOptions,
  type ClinicListOptions,
  type ClinicRequirementReadOptions,
  type ClinicStockLogReadOptions,
  type ClinicSupplierOrderReadOptions,
  type CreateClinicBatchInput,
  type CreateClinicInput,
  type CreateClinicMedicineInput,
  type CreateClinicRequirementInput,
  type CreateClinicSupplierOrderInput,
  type ReceiveClinicOrderLineInput,
  type ReceiveClinicSupplierOrderOptions,
  type RecordClinicStockMovementInput,
  type UpdateClinicBatchInput,
  type UpdateClinicMedicineInput,
  type UpdateClinicMemberInput,
  type UpdateClinicProfileInput,
  type UpdateClinicRequirementInput,
} from '../lib/clinicStore';
import type {
  ClinicBatch,
  ClinicDisputeStatus,
  ClinicMedicine,
  ClinicMember,
  ClinicPermission,
  ClinicProfile,
  ClinicRequirement,
  ClinicStockLog,
  ClinicSupplierOrder,
  ClinicSupplierOrderLineItem,
  ClinicSupplierOrderStatus,
  ClinicSupplierReference,
  ClinicUnit,
} from '../types/clinic';

export type ClinicErrorKind =
  | 'permission_denied'
  | 'unverified_email'
  | 'validation'
  | 'conflict'
  | 'not_found'
  | 'network'
  | 'unknown';

export interface UseClinicStoreOptions {
  /** Shared user from useAuthSession (avoids duplicate onAuthStateChanged listeners). */
  user?: User | null;
  /** Shared authReady from useAuthSession. */
  authReady?: boolean;
  /** Gate Firestore Clinic subscriptions to when the Clinic workspace is active. */
  enabled?: boolean;
}

export function classifyClinicError(err: unknown): { kind: ClinicErrorKind; message: string } {
  if (err instanceof ClinicStoreError) {
    switch (err.code) {
      case 'CLINIC_FORBIDDEN':
        return { kind: 'permission_denied', message: err.message };
      case 'CLINIC_EMAIL_UNVERIFIED':
        return { kind: 'unverified_email', message: err.message };
      case 'CLINIC_VALIDATION_ERROR':
        return { kind: 'validation', message: err.message };
      case 'CLINIC_CONFLICT':
        return { kind: 'conflict', message: err.message };
      case 'CLINIC_NOT_FOUND':
        return { kind: 'not_found', message: err.message };
      default:
        return { kind: 'unknown', message: err.message };
    }
  }

  let rawMessage = err instanceof Error ? err.message : String(err ?? '');
  try {
    const parsed = JSON.parse(rawMessage) as { error?: unknown };
    if (parsed && typeof parsed.error === 'string') {
      rawMessage = parsed.error;
    }
  } catch {
    // Plain error message — use directly after safe classification below.
  }

  const lower = rawMessage.toLowerCase();
  if (
    lower.includes('permission-denied') ||
    lower.includes('missing or insufficient permissions') ||
    lower.includes('insufficient permissions')
  ) {
    return {
      kind: 'permission_denied',
      message: 'Access to this Clinic record was denied by Firestore security rules.',
    };
  }
  if (lower.includes('unavailable') || lower.includes('offline') || lower.includes('network')) {
    return {
      kind: 'network',
      message: 'Unable to reach Clinic records right now. Check your connection and try again.',
    };
  }
  if (lower.includes('email') && lower.includes('verif')) {
    return {
      kind: 'unverified_email',
      message: 'Please verify your email address before accessing Clinic records.',
    };
  }
  return {
    kind: 'unknown',
    message: 'Could not load or update Clinic data right now. Please try again.',
  };
}

export interface UseClinicStoreResult {
  user: User | null;
  authReady: boolean;
  clinicId: string | null;
  clinicProfile: ClinicProfile | null;
  currentMember: ClinicMember | null;
  members: ClinicMember[];
  medicines: ClinicMedicine[];
  batches: ClinicBatch[];
  stockLogs: ClinicStockLog[];
  requirements: ClinicRequirement[];
  supplierOrders: ClinicSupplierOrder[];
  suppliers: readonly ClinicSupplierReference[];
  hasClinic: boolean;
  isOwner: boolean;
  profileLoaded: boolean;
  memberLoaded: boolean;
  membersLoaded: boolean;
  dataLoading: boolean;
  dataLoaded: boolean;
  dataError: string | null;
  loading: boolean;
  error: Error | null;
  errorKind: ClinicErrorKind | null;
  errorMessage: string | null;
  clearError: () => void;
  retry: () => void;
  hasPermission: (permission: ClinicPermission) => boolean;
  loadClinicData: (force?: boolean) => Promise<void>;
  createClinic: (input: CreateClinicInput) => Promise<{
    clinic: ClinicProfile;
    ownerMember: ClinicMember;
  }>;
  getClinicProfile: (targetClinicId?: string) => Promise<ClinicProfile | null>;
  updateClinicProfile: (patch: UpdateClinicProfileInput) => Promise<ClinicProfile>;
  addClinicMember: (input: AddClinicMemberInput) => Promise<ClinicMember>;
  updateClinicMember: (
    memberUid: string,
    patch: UpdateClinicMemberInput
  ) => Promise<ClinicMember>;
  deactivateClinicMember: (memberUid: string) => Promise<ClinicMember>;
  refreshMedicines: (options?: ClinicListOptions) => Promise<ClinicMedicine[]>;
  refreshBatches: (options?: ClinicBatchReadOptions) => Promise<ClinicBatch[]>;
  refreshStockLogs: (options?: ClinicStockLogReadOptions) => Promise<ClinicStockLog[]>;
  refreshRequirements: (
    options?: ClinicRequirementReadOptions
  ) => Promise<ClinicRequirement[]>;
  refreshSupplierOrders: (
    options?: ClinicSupplierOrderReadOptions
  ) => Promise<ClinicSupplierOrder[]>;
  getSupplierOrderLineItems: (
    orderId: string,
    options?: ClinicListOptions
  ) => Promise<ClinicSupplierOrderLineItem[]>;
  createMedicine: (input: CreateClinicMedicineInput) => Promise<ClinicMedicine>;
  updateMedicine: (medicineId: string, patch: UpdateClinicMedicineInput) => Promise<ClinicMedicine>;
  deleteMedicine: (medicineId: string) => Promise<void>;
  createBatchAndReceive: (input: CreateClinicBatchInput) => Promise<{
    batch: ClinicBatch;
    medicine: ClinicMedicine;
    log?: ClinicStockLog;
  }>;
  updateBatch: (batchId: string, patch: UpdateClinicBatchInput) => Promise<ClinicBatch>;
  deleteBatch: (batchId: string) => Promise<void>;
  recordStockMovement: (input: RecordClinicStockMovementInput) => Promise<{
    medicine: ClinicMedicine;
    batch: ClinicBatch;
    log: ClinicStockLog;
  }>;
  createRequirement: (input: CreateClinicRequirementInput) => Promise<ClinicRequirement>;
  updateRequirement: (
    requirementId: string,
    patch: UpdateClinicRequirementInput
  ) => Promise<ClinicRequirement>;
  approveRequirement: (
    requirementId: string,
    approvedQty: number,
    notes?: string
  ) => Promise<ClinicRequirement>;
  progressRequirement: (
    requirementId: string,
    input: {
      status: 'ordered' | 'fulfilled' | 'cancelled';
      fulfilledQty?: number;
      linkedOrderId?: string;
      notes?: string;
    }
  ) => Promise<ClinicRequirement>;
  deleteRequirement: (requirementId: string) => Promise<void>;
  createSupplierOrder: (input: CreateClinicSupplierOrderInput) => Promise<{
    order: ClinicSupplierOrder;
    lineItems: ClinicSupplierOrderLineItem[];
  }>;
  updateSupplierOrderPreReceipt: (
    orderId: string,
    patch: {
      status?: Extract<ClinicSupplierOrderStatus, 'draft' | 'ordered' | 'cancelled'>;
      expectedDeliveryDate?: string | null;
      invoiceNumber?: string | null;
      notes?: string | null;
    }
  ) => Promise<ClinicSupplierOrder>;
  updateSupplierOrderDispute: (
    orderId: string,
    input: {
      status: Extract<ClinicSupplierOrderStatus, 'disputed' | 'ordered' | 'partially_received' | 'cancelled'>;
      disputeStatus: ClinicDisputeStatus;
      disputeReason?: string;
      disputeNotes?: string;
      notes?: string;
    }
  ) => Promise<ClinicSupplierOrder>;
  updateSupplierOrderLinePreReceipt: (
    orderId: string,
    lineItemId: string,
    patch: {
      medicineName?: string;
      strength?: string | null;
      unit?: ClinicUnit;
      orderedQty?: number;
      unitCost?: number | null;
    }
  ) => Promise<{ order: ClinicSupplierOrder; lineItems: ClinicSupplierOrderLineItem[] }>;
  deleteDraftSupplierOrder: (orderId: string) => Promise<void>;
  receiveSupplierOrderLines: (
    orderId: string,
    receipts: ReceiveClinicOrderLineInput[],
    options?: ReceiveClinicSupplierOrderOptions
  ) => Promise<{
    order: ClinicSupplierOrder;
    lineItems: ClinicSupplierOrderLineItem[];
  }>;
  refreshSuppliers: (maxResults?: number) => Promise<ClinicSupplierReference[]>;
}

/**
 * Isolated Clinic state & Firestore persistence hook.
 *
 * Strictly independent from Pharmacy's useUnifiedStore:
 * - Never creates a Clinic document automatically on sign-in.
 * - Never creates or modifies Pharmacy data.
 * - Subscribes to /clinics/{clinicId} and the current user's own member doc.
 * - Subscribes to the full /members list only when the signed-in user is the Clinic owner
 *   (honoring PII isolation in firestore.rules).
 */
export function useClinicStore(
  requestedClinicId?: string | null,
  options: UseClinicStoreOptions = {}
): UseClinicStoreResult {
  const usesExternalAuth = options.authReady !== undefined || options.user !== undefined;
  const enabled = options.enabled ?? true;

  const [internalUser, setInternalUser] = useState<User | null>(null);
  const [internalAuthReady, setInternalAuthReady] = useState(false);
  const user = usesExternalAuth ? (options.user ?? null) : internalUser;
  const authReady = usesExternalAuth ? Boolean(options.authReady) : internalAuthReady;

  const [clinicProfile, setClinicProfile] = useState<ClinicProfile | null>(null);
  const [currentMember, setCurrentMember] = useState<ClinicMember | null>(null);
  const [members, setMembers] = useState<ClinicMember[]>([]);

  const [medicines, setMedicines] = useState<ClinicMedicine[]>([]);
  const [batches, setBatches] = useState<ClinicBatch[]>([]);
  const [stockLogs, setStockLogs] = useState<ClinicStockLog[]>([]);
  const [requirements, setRequirements] = useState<ClinicRequirement[]>([]);
  const [supplierOrders, setSupplierOrders] = useState<ClinicSupplierOrder[]>([]);
  const [suppliers, setSuppliers] = useState<ClinicSupplierReference[]>([]);

  const [profileLoaded, setProfileLoaded] = useState(false);
  const [memberLoaded, setMemberLoaded] = useState(false);
  const [membersLoaded, setMembersLoaded] = useState(false);
  const [dataLoading, setDataLoading] = useState(false);
  const [dataLoaded, setDataLoaded] = useState(false);
  const [dataError, setDataError] = useState<string | null>(null);
  const [error, setError] = useState<Error | null>(null);
  const [errorKind, setErrorKind] = useState<ClinicErrorKind | null>(null);
  const [errorMessage, setErrorMessage] = useState<string | null>(null);
  const [retryNonce, setRetryNonce] = useState(0);
  const loadedForClinicRef = useRef<string | null>(null);

  const mountedRef = useRef(true);
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
    };
  }, []);

  // Standalone auth listener only when shared auth state is not supplied by the parent.
  useEffect(() => {
    if (usesExternalAuth) return;
    return onAuthStateChanged(auth, (nextUser) => {
      setInternalUser(nextUser);
      setInternalAuthReady(true);
    });
  }, [usesExternalAuth]);

  const uid = user?.uid ?? null;
  const activeClinicId = useMemo(() => {
    if (!uid) return null;
    if (requestedClinicId === null) return null;
    const trimmed = requestedClinicId?.trim();
    return trimmed && trimmed.length > 0 ? trimmed : uid;
  }, [uid, requestedClinicId]);

  const setClassifiedError = useCallback((err: unknown) => {
    const normalized = err instanceof Error ? err : new Error(String(err));
    const classified = classifyClinicError(err);
    setError(normalized);
    setErrorKind(classified.kind);
    setErrorMessage(classified.message);
  }, []);

  const resetLoadedData = useCallback(() => {
    setClinicProfile(null);
    setCurrentMember(null);
    setMembers([]);
    setMedicines([]);
    setBatches([]);
    setStockLogs([]);
    setRequirements([]);
    setSupplierOrders([]);
    setProfileLoaded(false);
    setMemberLoaded(false);
    setMembersLoaded(false);
    setDataLoading(false);
    setDataLoaded(false);
    setDataError(null);
    loadedForClinicRef.current = null;
    setError(null);
    setErrorKind(null);
    setErrorMessage(null);
  }, []);

  // Live subscription to Clinic profile + current user's own member document.
  useEffect(() => {
    if (!enabled) return;
    if (!authReady) return;
    if (!uid || !activeClinicId) {
      resetLoadedData();
      return;
    }

    resetLoadedData();

    const handleSubError = (err: Error) => {
      if (!mountedRef.current) return;
      setClassifiedError(err);
      setProfileLoaded(true);
      setMemberLoaded(true);
    };

    const unsubProfile = subscribeClinicProfile(
      activeClinicId,
      (profile) => {
        if (!mountedRef.current) return;
        setClinicProfile(profile);
        setProfileLoaded(true);
      },
      handleSubError
    );

    const unsubSelfMember = subscribeCurrentClinicMember(
      activeClinicId,
      uid,
      (member) => {
        if (!mountedRef.current) return;
        setCurrentMember(member);
        setMemberLoaded(true);
      },
      handleSubError
    );

    return () => {
      unsubProfile();
      unsubSelfMember();
    };
  }, [enabled, authReady, uid, activeClinicId, retryNonce, resetLoadedData, setClassifiedError]);

  const isOwner = Boolean(uid && clinicProfile && clinicProfile.ownerId === uid);

  // Live subscription to the full Clinic member list strictly for the Clinic owner.
  useEffect(() => {
    if (!enabled || !authReady || !uid || !activeClinicId || !isOwner) {
      setMembers([]);
      setMembersLoaded(false);
      return;
    }

    const unsubMembers = subscribeClinicMembers(
      activeClinicId,
      (list) => {
        if (!mountedRef.current) return;
        setMembers(list);
        setMembersLoaded(true);
      },
      (err) => {
        if (!mountedRef.current) return;
        setClassifiedError(err);
        setMembersLoaded(true);
      }
    );

    return () => {
      unsubMembers();
    };
  }, [enabled, authReady, uid, activeClinicId, isOwner, retryNonce, setClassifiedError]);

  const clearError = useCallback(() => {
    setError(null);
    setErrorKind(null);
    setErrorMessage(null);
  }, []);

  const retry = useCallback(() => {
    setRetryNonce((n) => n + 1);
  }, []);

  const hasPermission = useCallback(
    (permission: ClinicPermission): boolean => {
      if (isOwner) return true;
      if (!currentMember || !currentMember.active) return false;
      return currentMember.permissions.includes(permission);
    },
    [isOwner, currentMember]
  );

  const runAction = useCallback(async <T,>(fn: () => Promise<T>): Promise<T> => {
    setError(null);
    setErrorKind(null);
    setErrorMessage(null);
    try {
      return await fn();
    } catch (err) {
      const normalized = err instanceof Error ? err : new Error(String(err));
      if (mountedRef.current) setClassifiedError(err);
      throw normalized;
    }
  }, [setClassifiedError]);

  const createClinic = useCallback(
    (input: CreateClinicInput) =>
      runAction(async () => {
        const created = await createClinicService(input);
        if (mountedRef.current) {
          setClinicProfile(created.clinic);
          setCurrentMember(created.ownerMember);
          setProfileLoaded(true);
          setMemberLoaded(true);
        }
        return created;
      }),
    [runAction]
  );

  const getClinicProfile = useCallback(
    (targetClinicId?: string) =>
      runAction(() => getClinicProfileService(targetClinicId ?? activeClinicId ?? undefined)),
    [runAction, activeClinicId]
  );

  const updateClinicProfile = useCallback(
    (patch: UpdateClinicProfileInput) =>
      runAction(async () => {
        if (!activeClinicId) {
          throw new Error('No active Clinic selected.');
        }
        const updated = await updateClinicProfileService(activeClinicId, patch);
        if (mountedRef.current) setClinicProfile(updated);
        return updated;
      }),
    [runAction, activeClinicId]
  );

  const addClinicMember = useCallback(
    (input: AddClinicMemberInput) =>
      runAction(async () => {
        if (!activeClinicId) {
          throw new Error('No active Clinic selected.');
        }
        return addClinicMemberService(activeClinicId, input);
      }),
    [runAction, activeClinicId]
  );

  const updateClinicMember = useCallback(
    (memberUid: string, patch: UpdateClinicMemberInput) =>
      runAction(async () => {
        if (!activeClinicId) {
          throw new Error('No active Clinic selected.');
        }
        return updateClinicMemberService(activeClinicId, memberUid, patch);
      }),
    [runAction, activeClinicId]
  );

  const deactivateClinicMember = useCallback(
    (memberUid: string) =>
      runAction(async () => {
        if (!activeClinicId) {
          throw new Error('No active Clinic selected.');
        }
        return deactivateClinicMemberService(activeClinicId, memberUid);
      }),
    [runAction, activeClinicId]
  );

  const refreshMedicines = useCallback(
    (options?: ClinicListOptions) =>
      runAction(async () => {
        if (!activeClinicId) return [];
        const items = await getClinicMedicines(activeClinicId, options);
        if (mountedRef.current) setMedicines(items);
        return items;
      }),
    [runAction, activeClinicId]
  );

  const refreshBatches = useCallback(
    (options?: ClinicBatchReadOptions) =>
      runAction(async () => {
        if (!activeClinicId) return [];
        const items = await getClinicBatches(activeClinicId, options);
        if (mountedRef.current) setBatches(items);
        return items;
      }),
    [runAction, activeClinicId]
  );

  const refreshStockLogs = useCallback(
    (options?: ClinicStockLogReadOptions) =>
      runAction(async () => {
        if (!activeClinicId) return [];
        const items = await getClinicStockLogs(activeClinicId, options);
        if (mountedRef.current) setStockLogs(items);
        return items;
      }),
    [runAction, activeClinicId]
  );

  const refreshRequirements = useCallback(
    (options?: ClinicRequirementReadOptions) =>
      runAction(async () => {
        if (!activeClinicId) return [];
        const items = await getClinicRequirements(activeClinicId, options);
        if (mountedRef.current) setRequirements(items);
        return items;
      }),
    [runAction, activeClinicId]
  );

  const refreshSupplierOrders = useCallback(
    (options?: ClinicSupplierOrderReadOptions) =>
      runAction(async () => {
        if (!activeClinicId) return [];
        const items = await getClinicSupplierOrders(activeClinicId, options);
        if (mountedRef.current) setSupplierOrders(items);
        return items;
      }),
    [runAction, activeClinicId]
  );

  const getSupplierOrderLineItems = useCallback(
    (orderId: string, options?: ClinicListOptions) =>
      runAction(async () => {
        if (!activeClinicId) return [];
        return getClinicSupplierOrderLineItems(activeClinicId, orderId, options);
      }),
    [runAction, activeClinicId]
  );

  const createSupplierOrder = useCallback(
    (input: CreateClinicSupplierOrderInput) =>
      runAction(async () => {
        if (!activeClinicId) {
          throw new Error('No active Clinic selected.');
        }
        const created = await createClinicSupplierOrderService(activeClinicId, input);
        if (mountedRef.current) {
          setSupplierOrders((prev) => [created.order, ...prev]);
        }
        return created;
      }),
    [runAction, activeClinicId]
  );

  const receiveSupplierOrderLines = useCallback(
    (
      orderId: string,
      receipts: ReceiveClinicOrderLineInput[],
      options?: ReceiveClinicSupplierOrderOptions
    ) =>
      runAction(async () => {
        if (!activeClinicId) {
          throw new Error('No active Clinic selected.');
        }
        const result = await receiveClinicSupplierOrderLinesService(
          activeClinicId,
          orderId,
          receipts,
          options
        );
        if (mountedRef.current) {
          setSupplierOrders((prev) =>
            prev.map((o) => (o.id === result.order.id ? result.order : o))
          );
        }
        return result;
      }),
    [runAction, activeClinicId]
  );

  const refreshSuppliers = useCallback(
    (maxResults?: number) =>
      runAction(async () => {
        const items = await getSharedSuppliers(maxResults);
        if (mountedRef.current) setSuppliers(items);
        return items;
      }),
    [runAction]
  );

  // Permission-aware parallel loader for all operational Clinic collections.
  const loadClinicData = useCallback(
    async (force = false) => {
      if (!activeClinicId || !clinicProfile) return;
      const isMemberActive = isOwner || Boolean(currentMember && currentMember.active);
      if (!isMemberActive) return;
      if (!force && loadedForClinicRef.current === activeClinicId && dataLoaded) return;

      const canReadInv =
        isOwner ||
        hasPermission('view_inventory') ||
        hasPermission('manage_inventory') ||
        hasPermission('dispense_stock');
      const canReadLogs =
        isOwner || hasPermission('view_logs') || hasPermission('manage_inventory');
      const canReadAllReqs =
        isOwner ||
        hasPermission('manage_requirements') ||
        hasPermission('approve_requirements') ||
        hasPermission('view_inventory');
      const canReadOrders =
        isOwner || hasPermission('manage_orders') || hasPermission('view_inventory');

      setDataLoading(true);
      setDataError(null);

      try {
        const tasks: Array<Promise<void>> = [];
        const errors: string[] = [];

        if (canReadInv) {
          tasks.push(
            getClinicMedicines(activeClinicId)
              .then((res) => {
                if (mountedRef.current) setMedicines(res);
              })
              .catch((err) => {
                errors.push(classifyClinicError(err).message);
              })
          );
          tasks.push(
            getClinicBatches(activeClinicId)
              .then((res) => {
                if (mountedRef.current) setBatches(res);
              })
              .catch((err) => {
                errors.push(classifyClinicError(err).message);
              })
          );
        }
        if (canReadLogs) {
          tasks.push(
            getClinicStockLogs(activeClinicId)
              .then((res) => {
                if (mountedRef.current) setStockLogs(res);
              })
              .catch((err) => {
                errors.push(classifyClinicError(err).message);
              })
          );
        }
        tasks.push(
          getClinicRequirements(activeClinicId, canReadAllReqs ? undefined : { onlyMine: true })
            .then((res) => {
              if (mountedRef.current) setRequirements(res);
            })
            .catch((err) => {
              errors.push(classifyClinicError(err).message);
            })
        );
        if (canReadOrders) {
          tasks.push(
            getClinicSupplierOrders(activeClinicId)
              .then((res) => {
                if (mountedRef.current) setSupplierOrders(res);
              })
              .catch((err) => {
                errors.push(classifyClinicError(err).message);
              })
          );
        }
        tasks.push(
          getSharedSuppliers()
            .then((res) => {
              if (mountedRef.current) setSuppliers(res);
            })
            .catch(() => {
              // Public supplier list is optional; leave empty if unavailable.
            })
        );

        await Promise.all(tasks);
        if (!mountedRef.current) return;
        loadedForClinicRef.current = activeClinicId;
        setDataLoaded(true);
        if (errors.length > 0) {
          setDataError(errors[0]);
        }
      } finally {
        if (mountedRef.current) setDataLoading(false);
      }
    },
    [activeClinicId, clinicProfile, isOwner, currentMember, dataLoaded, hasPermission]
  );

  const createMedicine = useCallback(
    (input: CreateClinicMedicineInput) =>
      runAction(async () => {
        if (!activeClinicId) throw new Error('No active Clinic selected.');
        const created = await createClinicMedicineService(activeClinicId, input);
        if (mountedRef.current) {
          setMedicines((prev) =>
            [created, ...prev].sort((a, b) => a.brandName.localeCompare(b.brandName))
          );
        }
        return created;
      }),
    [runAction, activeClinicId]
  );

  const updateMedicine = useCallback(
    (medicineId: string, patch: UpdateClinicMedicineInput) =>
      runAction(async () => {
        if (!activeClinicId) throw new Error('No active Clinic selected.');
        const updated = await updateClinicMedicineService(activeClinicId, medicineId, patch);
        if (mountedRef.current) {
          setMedicines((prev) =>
            prev
              .map((m) => (m.id === updated.id ? updated : m))
              .sort((a, b) => a.brandName.localeCompare(b.brandName))
          );
        }
        return updated;
      }),
    [runAction, activeClinicId]
  );

  const deleteMedicine = useCallback(
    (medicineId: string) =>
      runAction(async () => {
        if (!activeClinicId) throw new Error('No active Clinic selected.');
        await deleteClinicMedicineService(activeClinicId, medicineId);
        if (mountedRef.current) {
          setMedicines((prev) => prev.filter((m) => m.id !== medicineId));
        }
      }),
    [runAction, activeClinicId]
  );

  const createBatchAndReceive = useCallback(
    (input: CreateClinicBatchInput) =>
      runAction(async () => {
        if (!activeClinicId) throw new Error('No active Clinic selected.');
        const result = await createClinicBatchAndReceiveService(activeClinicId, input);
        if (mountedRef.current) {
          setBatches((prev) =>
            [result.batch, ...prev].sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))
          );
          setMedicines((prev) =>
            prev.map((m) => (m.id === result.medicine.id ? result.medicine : m))
          );
          if (result.log) {
            setStockLogs((prev) => [result.log!, ...prev]);
          }
        }
        return result;
      }),
    [runAction, activeClinicId]
  );

  const updateBatch = useCallback(
    (batchId: string, patch: UpdateClinicBatchInput) =>
      runAction(async () => {
        if (!activeClinicId) throw new Error('No active Clinic selected.');
        const updated = await updateClinicBatchService(activeClinicId, batchId, patch);
        if (mountedRef.current) {
          setBatches((prev) =>
            prev
              .map((b) => (b.id === updated.id ? updated : b))
              .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))
          );
        }
        return updated;
      }),
    [runAction, activeClinicId]
  );

  const deleteBatch = useCallback(
    (batchId: string) =>
      runAction(async () => {
        if (!activeClinicId) throw new Error('No active Clinic selected.');
        const { medicine } = await deleteClinicBatchAndAdjustStockService(activeClinicId, batchId);
        if (mountedRef.current) {
          setBatches((prev) => prev.filter((b) => b.id !== batchId));
          if (medicine) {
            setMedicines((prev) => prev.map((m) => (m.id === medicine.id ? medicine : m)));
          }
        }
      }),
    [runAction, activeClinicId]
  );

  const recordStockMovement = useCallback(
    (input: RecordClinicStockMovementInput) =>
      runAction(async () => {
        if (!activeClinicId) throw new Error('No active Clinic selected.');
        const result = await recordClinicStockMovementService(activeClinicId, input);
        if (mountedRef.current) {
          setMedicines((prev) =>
            prev.map((m) => (m.id === result.medicine.id ? result.medicine : m))
          );
          setBatches((prev) =>
            prev.map((b) => (b.id === result.batch.id ? result.batch : b))
          );
          setStockLogs((prev) => [result.log, ...prev]);
        }
        return result;
      }),
    [runAction, activeClinicId]
  );

  const createRequirement = useCallback(
    (input: CreateClinicRequirementInput) =>
      runAction(async () => {
        if (!activeClinicId) throw new Error('No active Clinic selected.');
        const created = await createClinicRequirementService(activeClinicId, input);
        if (mountedRef.current) {
          setRequirements((prev) => [created, ...prev]);
        }
        return created;
      }),
    [runAction, activeClinicId]
  );

  const updateRequirement = useCallback(
    (requirementId: string, patch: UpdateClinicRequirementInput) =>
      runAction(async () => {
        if (!activeClinicId) throw new Error('No active Clinic selected.');
        const updated = await updateClinicRequirementService(activeClinicId, requirementId, patch);
        if (mountedRef.current) {
          setRequirements((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
        }
        return updated;
      }),
    [runAction, activeClinicId]
  );

  const approveRequirement = useCallback(
    (requirementId: string, approvedQty: number, notes?: string) =>
      runAction(async () => {
        if (!activeClinicId) throw new Error('No active Clinic selected.');
        const updated = await approveClinicRequirementService(
          activeClinicId,
          requirementId,
          approvedQty,
          notes
        );
        if (mountedRef.current) {
          setRequirements((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
        }
        return updated;
      }),
    [runAction, activeClinicId]
  );

  const progressRequirement = useCallback(
    (
      requirementId: string,
      input: {
        status: 'ordered' | 'fulfilled' | 'cancelled';
        fulfilledQty?: number;
        linkedOrderId?: string;
        notes?: string;
      }
    ) =>
      runAction(async () => {
        if (!activeClinicId) throw new Error('No active Clinic selected.');
        const updated = await progressClinicRequirementService(
          activeClinicId,
          requirementId,
          input
        );
        if (mountedRef.current) {
          setRequirements((prev) => prev.map((r) => (r.id === updated.id ? updated : r)));
        }
        return updated;
      }),
    [runAction, activeClinicId]
  );

  const deleteRequirement = useCallback(
    (requirementId: string) =>
      runAction(async () => {
        if (!activeClinicId) throw new Error('No active Clinic selected.');
        await deleteClinicRequirementService(activeClinicId, requirementId);
        if (mountedRef.current) {
          setRequirements((prev) => prev.filter((r) => r.id !== requirementId));
        }
      }),
    [runAction, activeClinicId]
  );

  const updateSupplierOrderPreReceipt = useCallback(
    (
      orderId: string,
      patch: {
        status?: Extract<ClinicSupplierOrderStatus, 'draft' | 'ordered' | 'cancelled'>;
        expectedDeliveryDate?: string | null;
        invoiceNumber?: string | null;
        notes?: string | null;
      }
    ) =>
      runAction(async () => {
        if (!activeClinicId) throw new Error('No active Clinic selected.');
        const updated = await updateClinicSupplierOrderPreReceiptService(
          activeClinicId,
          orderId,
          patch
        );
        if (mountedRef.current) {
          setSupplierOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
        }
        return updated;
      }),
    [runAction, activeClinicId]
  );

  const updateSupplierOrderDispute = useCallback(
    (
      orderId: string,
      input: {
        status: Extract<ClinicSupplierOrderStatus, 'disputed' | 'ordered' | 'partially_received' | 'cancelled'>;
        disputeStatus: ClinicDisputeStatus;
        disputeReason?: string;
        disputeNotes?: string;
        notes?: string;
      }
    ) =>
      runAction(async () => {
        if (!activeClinicId) throw new Error('No active Clinic selected.');
        const updated = await updateClinicSupplierOrderDisputeService(
          activeClinicId,
          orderId,
          input
        );
        if (mountedRef.current) {
          setSupplierOrders((prev) => prev.map((o) => (o.id === updated.id ? updated : o)));
        }
        return updated;
      }),
    [runAction, activeClinicId]
  );

  const updateSupplierOrderLinePreReceipt = useCallback(
    (
      orderId: string,
      lineItemId: string,
      patch: {
        medicineName?: string;
        strength?: string | null;
        unit?: ClinicUnit;
        orderedQty?: number;
        unitCost?: number | null;
      }
    ) =>
      runAction(async () => {
        if (!activeClinicId) throw new Error('No active Clinic selected.');
        const result = await updateClinicSupplierOrderLinePreReceiptService(
          activeClinicId,
          orderId,
          lineItemId,
          patch
        );
        if (mountedRef.current) {
          setSupplierOrders((prev) =>
            prev.map((o) => (o.id === result.order.id ? result.order : o))
          );
        }
        return result;
      }),
    [runAction, activeClinicId]
  );

  const deleteDraftSupplierOrder = useCallback(
    (orderId: string) =>
      runAction(async () => {
        if (!activeClinicId) throw new Error('No active Clinic selected.');
        await deleteDraftClinicSupplierOrderService(activeClinicId, orderId);
        if (mountedRef.current) {
          setSupplierOrders((prev) => prev.filter((o) => o.id !== orderId));
        }
      }),
    [runAction, activeClinicId]
  );

  const loading =
    !authReady ||
    (enabled && Boolean(uid && activeClinicId) && (!profileLoaded || !memberLoaded));

  return {
    user,
    authReady,
    clinicId: activeClinicId,
    clinicProfile,
    currentMember,
    members,
    medicines,
    batches,
    stockLogs,
    requirements,
    supplierOrders,
    suppliers,
    hasClinic: clinicProfile !== null,
    isOwner,
    profileLoaded,
    memberLoaded,
    membersLoaded,
    dataLoading,
    dataLoaded,
    dataError,
    loading,
    error,
    errorKind,
    errorMessage,
    clearError,
    retry,
    hasPermission,
    loadClinicData,
    createClinic,
    getClinicProfile,
    updateClinicProfile,
    addClinicMember,
    updateClinicMember,
    deactivateClinicMember,
    refreshMedicines,
    refreshBatches,
    refreshStockLogs,
    refreshRequirements,
    refreshSupplierOrders,
    getSupplierOrderLineItems,
    createMedicine,
    updateMedicine,
    deleteMedicine,
    createBatchAndReceive,
    updateBatch,
    deleteBatch,
    recordStockMovement,
    createRequirement,
    updateRequirement,
    approveRequirement,
    progressRequirement,
    deleteRequirement,
    createSupplierOrder,
    updateSupplierOrderPreReceipt,
    updateSupplierOrderDispute,
    updateSupplierOrderLinePreReceipt,
    deleteDraftSupplierOrder,
    receiveSupplierOrderLines,
    refreshSuppliers,
  };
}
