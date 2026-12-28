import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  createInitialDemoClinicState,
  DEMO_CLINIC_ID,
  DEMO_CLINIC_OWNER_UID,
  type DemoClinicState,
} from '../lib/demoClinicData';
import {
  CLINIC_DEMO_SCHEMA_VERSION,
  CLINIC_DEMO_STORAGE_KEY,
  isValidClinicDemoState,
  loadDemoEnvelope,
  saveDemoEnvelope,
  subscribeDemoStorageEvent,
} from '../lib/demoPersistence';
import { calculateClinicAvailableQty } from '../lib/clinicUtils';
import { DEMO_CLINIC_STAFF, DEMO_ECOSYSTEM_ID } from '../lib/demoEcosystem';
import { addDaysIso } from '../lib/demoStore';
import type {
  ClinicBatch,
  ClinicMedicine,
  ClinicMember,
  ClinicPermission,
  ClinicProfile,
  ClinicRequirement,
  ClinicStockLog,
  ClinicSupplierOrder,
  ClinicSupplierOrderLineItem,
} from '../types/clinic';
import type { UseClinicStoreResult } from './useClinicStore';

function nowStamp(): string {
  return new Date().toISOString().slice(0, 16).replace('T', ' ');
}

function makeDemoId(prefix: string): string {
  return `${prefix}_${Date.now()}_${Math.random().toString(36).slice(2, 6)}`;
}

function applyPatch<T extends object, P extends object>(base: T, patch: P): T {
  const next = { ...base } as Record<string, unknown>;
  for (const [k, v] of Object.entries(patch)) {
    if (v === null) {
      delete next[k];
    } else if (v !== undefined) {
      next[k] = v;
    }
  }
  return next as T;
}

export interface UseClinicPreviewStoreResult extends UseClinicStoreResult {
  resetDemoData: () => void;
  demoRecoveryNotice: string | null;
  dismissDemoRecoveryNotice: () => void;
}

/**
 * Strictly isolated Clinic Demo store used ONLY in explicit Demo/Preview mode.
 *
 * - Zero Firebase Auth or Firestore calls are made anywhere in this hook.
 * - Persists browser-local changes under a dedicated versioned localStorage key
 *   only when `enabled` (preview mode) is true.
 * - Recovers cleanly from malformed/incompatible storage and syncs across tabs.
 */
export function useClinicPreviewStore(enabled = true): UseClinicPreviewStoreResult {
  const [initialLoad] = useState(() =>
    loadDemoEnvelope<DemoClinicState>({
      key: CLINIC_DEMO_STORAGE_KEY,
      schemaVersion: CLINIC_DEMO_SCHEMA_VERSION,
      ecosystemId: DEMO_ECOSYSTEM_ID,
      createDefault: createInitialDemoClinicState,
      validate: isValidClinicDemoState,
      workspaceLabel: 'Clinic',
      allowWrite: enabled,
    })
  );
  const [state, setState] = useState<DemoClinicState>(initialLoad.state);
  const [demoRecoveryNotice, setDemoRecoveryNotice] = useState<string | null>(
    enabled ? (initialLoad.notice ?? null) : null
  );
  const dismissDemoRecoveryNotice = useCallback(() => setDemoRecoveryNotice(null), []);

  useEffect(() => {
    if (!enabled) return;
    saveDemoEnvelope(
      CLINIC_DEMO_STORAGE_KEY,
      CLINIC_DEMO_SCHEMA_VERSION,
      state,
      DEMO_ECOSYSTEM_ID
    );
  }, [enabled, state]);

  useEffect(() => {
    if (!enabled) return;
    return subscribeDemoStorageEvent<DemoClinicState>(
      CLINIC_DEMO_STORAGE_KEY,
      CLINIC_DEMO_SCHEMA_VERSION,
      isValidClinicDemoState,
      (synced) => setState(synced)
    );
  }, [enabled]);

  const currentMember = useMemo(
    () => state.members.find((m) => m.uid === DEMO_CLINIC_OWNER_UID) ?? null,
    [state.members]
  );

  const hasPermission = useCallback(
    (permission: ClinicPermission) => {
      if (!currentMember || !currentMember.active) return false;
      return currentMember.role === 'owner' || currentMember.permissions.includes(permission);
    },
    [currentMember]
  );

  const loadClinicData = useCallback(async () => {}, []);
  const clearError = useCallback(() => {}, []);
  const resetDemoData = useCallback(() => {
    const fresh = createInitialDemoClinicState();
    setState(fresh);
    setDemoRecoveryNotice(null);
    if (enabled) {
      saveDemoEnvelope(
        CLINIC_DEMO_STORAGE_KEY,
        CLINIC_DEMO_SCHEMA_VERSION,
        fresh,
        DEMO_ECOSYSTEM_ID
      );
    }
  }, [enabled]);

  const retry = useCallback(() => {
    resetDemoData();
  }, [resetDemoData]);

  const createClinic = useCallback(async () => {
    return {
      clinic: state.profile,
      ownerMember: currentMember ?? state.members[0],
    };
  }, [currentMember, state.members, state.profile]);

  const getClinicProfile = useCallback(async () => state.profile, [state.profile]);

  const updateClinicProfile = useCallback(
    async (patch: Parameters<UseClinicStoreResult['updateClinicProfile']>[0]) => {
      const next: ClinicProfile = {
        ...applyPatch(state.profile, patch),
        // Never allow client-side self-verification even in preview.
        registrationStatus: state.profile.registrationStatus,
        updatedAt: nowStamp(),
      };
      setState((prev) => ({ ...prev, profile: next }));
      return next;
    },
    [state.profile]
  );

  const addClinicMember = useCallback(
    async (input: Parameters<UseClinicStoreResult['addClinicMember']>[0]) => {
      const member: ClinicMember = {
        id: input.uid.trim() || makeDemoId('demo_member'),
        clinicId: DEMO_CLINIC_ID,
        uid: input.uid.trim() || makeDemoId('demo_member'),
        ownerId: DEMO_CLINIC_OWNER_UID,
        name: input.name.trim(),
        email: input.email.trim(),
        phone: input.phone?.trim(),
        department: input.department?.trim(),
        role: input.role,
        permissions: [...(input.permissions ?? [])],
        active: true,
        invitedByUid: DEMO_CLINIC_OWNER_UID,
        createdAt: nowStamp(),
        updatedAt: nowStamp(),
      };
      setState((prev) => ({ ...prev, members: [...prev.members, member] }));
      return member;
    },
    []
  );

  const updateClinicMember = useCallback(
    async (
      memberUid: string,
      patch: Parameters<UseClinicStoreResult['updateClinicMember']>[1]
    ) => {
      let updated: ClinicMember | null = null;
      setState((prev) => ({
        ...prev,
        members: prev.members.map((m) => {
          if (m.uid !== memberUid) return m;
          updated = { ...applyPatch(m, patch), updatedAt: nowStamp() };
          return updated;
        }),
      }));
      return updated ?? state.members[0];
    },
    [state.members]
  );

  const deactivateClinicMember = useCallback(
    async (memberUid: string) => {
      return updateClinicMember(memberUid, { active: false });
    },
    [updateClinicMember]
  );

  const refreshMedicines = useCallback(async () => state.medicines, [state.medicines]);
  const refreshBatches = useCallback(async () => state.batches, [state.batches]);
  const refreshStockLogs = useCallback(async () => state.stockLogs, [state.stockLogs]);
  const refreshRequirements = useCallback(async () => state.requirements, [state.requirements]);
  const refreshSupplierOrders = useCallback(async () => state.supplierOrders, [state.supplierOrders]);
  const refreshSuppliers = useCallback(async () => state.suppliers, [state.suppliers]);

  const getSupplierOrderLineItems = useCallback(
    async (orderId: string) => state.orderLineItems[orderId] ?? [],
    [state.orderLineItems]
  );

  const createMedicine = useCallback(
    async (input: Parameters<UseClinicStoreResult['createMedicine']>[0]) => {
      const med: ClinicMedicine = {
        id: makeDemoId('cmed'),
        clinicId: DEMO_CLINIC_ID,
        ownerId: DEMO_CLINIC_OWNER_UID,
        brandName: input.brandName.trim(),
        composition: input.composition.trim(),
        strength: input.strength.trim(),
        dosageForm: input.dosageForm.trim(),
        packSize: input.packSize?.trim(),
        manufacturer: input.manufacturer?.trim(),
        barcode: input.barcode?.trim(),
        unit: input.unit,
        category: input.category,
        formularyStatus: input.formularyStatus,
        storageCondition: input.storageCondition,
        rackLocation: input.rackLocation?.trim(),
        minParLevel: input.minParLevel,
        currentQty: input.currentQty ?? 0,
        referenceMrp: input.referenceMrp,
        lastVerifiedAt: nowStamp(),
        createdAt: nowStamp(),
        updatedAt: nowStamp(),
      };
      setState((prev) => ({ ...prev, medicines: [med, ...prev.medicines] }));
      return med;
    },
    []
  );

  const updateMedicine = useCallback(
    async (
      medicineId: string,
      patch: Parameters<UseClinicStoreResult['updateMedicine']>[1]
    ) => {
      let updated: ClinicMedicine | null = null;
      setState((prev) => ({
        ...prev,
        medicines: prev.medicines.map((m) => {
          if (m.id !== medicineId) return m;
          updated = { ...applyPatch(m, patch), updatedAt: nowStamp(), lastVerifiedAt: nowStamp() };
          return updated;
        }),
      }));
      return updated ?? state.medicines[0];
    },
    [state.medicines]
  );

  const deleteMedicine = useCallback(async (medicineId: string) => {
    setState((prev) => ({
      ...prev,
      medicines: prev.medicines.filter((m) => m.id !== medicineId),
      batches: prev.batches.filter((b) => b.medicineId !== medicineId),
    }));
  }, []);

  const createBatchAndReceive = useCallback(
    async (input: Parameters<UseClinicStoreResult['createBatchAndReceive']>[0]) => {
      const stamp = nowStamp();
      const targetMed = state.medicines.find((m) => m.id === input.medicineId) ?? state.medicines[0];
      const batch: ClinicBatch = {
        id: makeDemoId('cbat'),
        clinicId: DEMO_CLINIC_ID,
        ownerId: DEMO_CLINIC_OWNER_UID,
        medicineId: input.medicineId,
        brandName: targetMed.brandName,
        batchNumber: input.batchNumber.trim(),
        expiryDate: input.expiryDate,
        quantity: Math.max(0, input.quantity),
        unitCost: input.unitCost,
        mrp: input.mrp,
        supplierId: input.supplierId,
        supplierName: input.supplierName,
        orderId: input.orderId,
        receivedDate: input.receivedDate,
        department: input.department,
        status: input.status ?? 'active',
        notes: input.notes,
        createdAt: stamp,
        updatedAt: stamp,
      };
      const nextBatches = [batch, ...state.batches];
      const nextQty = calculateClinicAvailableQty(nextBatches, targetMed.id);
      const medicine: ClinicMedicine = {
        ...targetMed,
        currentQty: nextQty,
        lastVerifiedAt: stamp,
        updatedAt: stamp,
      };
      const log: ClinicStockLog = {
        id: makeDemoId('clog'),
        clinicId: DEMO_CLINIC_ID,
        ownerId: DEMO_CLINIC_OWNER_UID,
        medicineId: medicine.id,
        batchId: batch.id,
        brandName: medicine.brandName,
        batchNumber: batch.batchNumber,
        actionType: 'receive',
        deltaQty: batch.quantity,
        quantityAfter: nextQty,
        department: input.department,
        reason: input.notes || 'Demo batch received',
        performedByUid: DEMO_CLINIC_OWNER_UID,
        performedByName: input.performedByName || DEMO_CLINIC_STAFF[0].name,
        createdAt: stamp,
      };
      setState((prev) => {
        const updatedBatches = [batch, ...prev.batches];
        const medQty = calculateClinicAvailableQty(updatedBatches, targetMed.id);
        return {
          ...prev,
          batches: updatedBatches,
          medicines: prev.medicines.map((m) =>
            m.id === medicine.id ? { ...medicine, currentQty: medQty } : m
          ),
          stockLogs: [{ ...log, quantityAfter: medQty }, ...prev.stockLogs],
        };
      });
      return { batch, medicine, log };
    },
    [state.batches, state.medicines]
  );

  const updateBatch = useCallback(
    async (
      batchId: string,
      patch: Parameters<UseClinicStoreResult['updateBatch']>[1]
    ) => {
      let updated: ClinicBatch | null = null;
      const stamp = nowStamp();
      setState((prev) => {
        const nextBatches = prev.batches.map((b) => {
          if (b.id !== batchId) return b;
          updated = { ...applyPatch(b, patch), updatedAt: stamp };
          return updated;
        });
        const targetMedId = updated?.medicineId;
        return {
          ...prev,
          batches: nextBatches,
          medicines: targetMedId
            ? prev.medicines.map((m) =>
                m.id === targetMedId
                  ? {
                      ...m,
                      currentQty: calculateClinicAvailableQty(nextBatches, targetMedId),
                      updatedAt: stamp,
                    }
                  : m
              )
            : prev.medicines,
        };
      });
      return updated ?? state.batches[0];
    },
    [state.batches]
  );

  const deleteBatch = useCallback(async (batchId: string) => {
    const stamp = nowStamp();
    setState((prev) => {
      const target = prev.batches.find((b) => b.id === batchId);
      if (!target) return prev;
      const nextBatches = prev.batches.filter((b) => b.id !== batchId);
      return {
        ...prev,
        batches: nextBatches,
        medicines: prev.medicines.map((m) =>
          m.id === target.medicineId
            ? {
                ...m,
                currentQty: calculateClinicAvailableQty(nextBatches, target.medicineId),
                updatedAt: stamp,
              }
            : m
        ),
      };
    });
  }, []);

  const recordStockMovement = useCallback(
    async (input: Parameters<UseClinicStoreResult['recordStockMovement']>[0]) => {
      const stamp = nowStamp();
      const targetMed = state.medicines.find((m) => m.id === input.medicineId) ?? state.medicines[0];
      const targetBatch = state.batches.find((b) => b.id === input.batchId) ?? state.batches[0];
      const isOutgoing =
        input.actionType === 'dispense' ||
        input.actionType === 'transfer_out' ||
        input.actionType === 'return' ||
        input.actionType === 'damage' ||
        input.actionType === 'expiry_writeoff';
      const signedDelta = isOutgoing ? -Math.abs(input.quantity) : input.quantity;
      const nextBatchQty = Math.max(0, targetBatch.quantity + signedDelta);
      const batch: ClinicBatch = {
        ...targetBatch,
        quantity: nextBatchQty,
        status: input.nextBatchStatus ?? targetBatch.status,
        updatedAt: stamp,
      };
      const nextBatchesSnapshot = state.batches.map((b) => (b.id === batch.id ? batch : b));
      const nextMedQty = calculateClinicAvailableQty(nextBatchesSnapshot, targetMed.id);
      const medicine: ClinicMedicine = {
        ...targetMed,
        currentQty: nextMedQty,
        lastVerifiedAt: stamp,
        updatedAt: stamp,
      };
      const log: ClinicStockLog = {
        id: makeDemoId('clog'),
        clinicId: DEMO_CLINIC_ID,
        ownerId: DEMO_CLINIC_OWNER_UID,
        medicineId: medicine.id,
        batchId: batch.id,
        brandName: medicine.brandName,
        batchNumber: batch.batchNumber,
        actionType: input.actionType,
        deltaQty: signedDelta,
        quantityAfter: nextMedQty,
        department: input.department,
        referenceOrderId: input.referenceOrderId,
        referenceRequirementId: input.referenceRequirementId,
        reason: input.reason,
        performedByUid: DEMO_CLINIC_OWNER_UID,
        performedByName: input.performedByName || DEMO_CLINIC_STAFF[0].name,
        createdAt: stamp,
      };
      setState((prev) => {
        const updatedBatches = prev.batches.map((b) => (b.id === batch.id ? batch : b));
        const medQty = calculateClinicAvailableQty(updatedBatches, targetMed.id);
        return {
          ...prev,
          medicines: prev.medicines.map((m) =>
            m.id === medicine.id ? { ...medicine, currentQty: medQty } : m
          ),
          batches: updatedBatches,
          stockLogs: [{ ...log, quantityAfter: medQty }, ...prev.stockLogs],
        };
      });
      return { medicine, batch, log };
    },
    [state.batches, state.medicines]
  );

  const createRequirement = useCallback(
    async (input: Parameters<UseClinicStoreResult['createRequirement']>[0]) => {
      const stamp = nowStamp();
      const req: ClinicRequirement = {
        id: makeDemoId('creq'),
        clinicId: DEMO_CLINIC_ID,
        ownerId: DEMO_CLINIC_OWNER_UID,
        medicineId: input.medicineId,
        medicineName: input.medicineName.trim(),
        composition: input.composition?.trim(),
        strength: input.strength?.trim(),
        unit: input.unit,
        department: input.department.trim(),
        requestedQty: input.requestedQty,
        urgency: input.urgency,
        requiredByDate: input.requiredByDate,
        status: input.status ?? 'submitted',
        requestedByUid: DEMO_CLINIC_OWNER_UID,
        requestedByName: DEMO_CLINIC_STAFF[0].name,
        notes: input.notes,
        createdAt: stamp,
        updatedAt: stamp,
      };
      setState((prev) => ({ ...prev, requirements: [req, ...prev.requirements] }));
      return req;
    },
    []
  );

  const updateRequirement = useCallback(
    async (
      requirementId: string,
      patch: Parameters<UseClinicStoreResult['updateRequirement']>[1]
    ) => {
      let updated: ClinicRequirement | null = null;
      setState((prev) => ({
        ...prev,
        requirements: prev.requirements.map((r) => {
          if (r.id !== requirementId) return r;
          updated = { ...applyPatch(r, patch), updatedAt: nowStamp() };
          return updated;
        }),
      }));
      return updated ?? state.requirements[0];
    },
    [state.requirements]
  );

  const approveRequirement = useCallback(
    async (requirementId: string, approvedQty: number, notes?: string) => {
      let updated: ClinicRequirement | null = null;
      setState((prev) => ({
        ...prev,
        requirements: prev.requirements.map((r) => {
          if (r.id !== requirementId) return r;
          updated = {
            ...r,
            status: 'approved',
            approvedQty,
            approvedByUid: DEMO_CLINIC_OWNER_UID,
            notes: notes ?? r.notes,
            updatedAt: nowStamp(),
          };
          return updated;
        }),
      }));
      return updated ?? state.requirements[0];
    },
    [state.requirements]
  );

  const progressRequirement = useCallback(
    async (
      requirementId: string,
      input: Parameters<UseClinicStoreResult['progressRequirement']>[1]
    ) => {
      let updated: ClinicRequirement | null = null;
      setState((prev) => ({
        ...prev,
        requirements: prev.requirements.map((r) => {
          if (r.id !== requirementId) return r;
          updated = {
            ...r,
            status: input.status,
            fulfilledQty: input.fulfilledQty ?? r.fulfilledQty,
            linkedOrderId: input.linkedOrderId ?? r.linkedOrderId,
            notes: input.notes ?? r.notes,
            updatedAt: nowStamp(),
          };
          return updated;
        }),
      }));
      return updated ?? state.requirements[0];
    },
    [state.requirements]
  );

  const deleteRequirement = useCallback(async (requirementId: string) => {
    setState((prev) => ({
      ...prev,
      requirements: prev.requirements.filter((r) => r.id !== requirementId),
    }));
  }, []);

  const createSupplierOrder = useCallback(
    async (input: Parameters<UseClinicStoreResult['createSupplierOrder']>[0]) => {
      const stamp = nowStamp();
      const orderId = makeDemoId('cord');
      const lineItems: ClinicSupplierOrderLineItem[] = input.lineItems.map((line) => ({
        id: makeDemoId('cline'),
        clinicId: DEMO_CLINIC_ID,
        ownerId: DEMO_CLINIC_OWNER_UID,
        orderId,
        medicineId: line.medicineId,
        medicineName: line.medicineName,
        strength: line.strength,
        unit: line.unit,
        orderedQty: line.orderedQty,
        receivedQty: 0,
        unitCost: line.unitCost,
        createdAt: stamp,
        updatedAt: stamp,
      }));
      const totalOrderedQty = lineItems.reduce((sum, li) => sum + li.orderedQty, 0);
      const totalAmount = lineItems.reduce(
        (sum, li) => sum + li.orderedQty * (li.unitCost ?? 0),
        0
      );
      const order: ClinicSupplierOrder = {
        id: orderId,
        clinicId: DEMO_CLINIC_ID,
        ownerId: DEMO_CLINIC_OWNER_UID,
        supplierId: input.supplierId,
        supplierName: input.supplierName,
        orderNumber: input.orderNumber || `PO-DEMO-${Math.floor(100 + Math.random() * 899)}`,
        itemsSummary: lineItems.map((li) => `${li.medicineName} (${li.orderedQty} ${li.unit})`).join(', '),
        lineItemCount: lineItems.length,
        requirementIds: input.requirementIds ?? [],
        totalOrderedQty,
        totalReceivedQty: 0,
        totalAmount: totalAmount > 0 ? totalAmount : undefined,
        expectedDeliveryDate: input.expectedDeliveryDate,
        invoiceNumber: input.invoiceNumber,
        status: input.status ?? 'ordered',
        disputeStatus: 'none',
        createdByUid: DEMO_CLINIC_OWNER_UID,
        notes: input.notes,
        createdAt: stamp,
        updatedAt: stamp,
      };
      setState((prev) => ({
        ...prev,
        supplierOrders: [order, ...prev.supplierOrders],
        orderLineItems: { ...prev.orderLineItems, [orderId]: lineItems },
      }));
      return { order, lineItems };
    },
    []
  );

  const updateSupplierOrderPreReceipt = useCallback(
    async (
      orderId: string,
      patch: Parameters<UseClinicStoreResult['updateSupplierOrderPreReceipt']>[1]
    ) => {
      let updated: ClinicSupplierOrder | null = null;
      setState((prev) => ({
        ...prev,
        supplierOrders: prev.supplierOrders.map((o) => {
          if (o.id !== orderId) return o;
          updated = {
            ...o,
            status: patch.status ?? o.status,
            expectedDeliveryDate:
              patch.expectedDeliveryDate === null
                ? undefined
                : (patch.expectedDeliveryDate ?? o.expectedDeliveryDate),
            invoiceNumber:
              patch.invoiceNumber === null ? undefined : (patch.invoiceNumber ?? o.invoiceNumber),
            notes: patch.notes === null ? undefined : (patch.notes ?? o.notes),
            updatedAt: nowStamp(),
          };
          return updated;
        }),
      }));
      return updated ?? state.supplierOrders[0];
    },
    [state.supplierOrders]
  );

  const updateSupplierOrderDispute = useCallback(
    async (
      orderId: string,
      input: Parameters<UseClinicStoreResult['updateSupplierOrderDispute']>[1]
    ) => {
      let updated: ClinicSupplierOrder | null = null;
      setState((prev) => ({
        ...prev,
        supplierOrders: prev.supplierOrders.map((o) => {
          if (o.id !== orderId) return o;
          updated = {
            ...o,
            status: input.status,
            disputeStatus: input.disputeStatus,
            disputeReason: input.disputeReason ?? o.disputeReason,
            disputeNotes: input.disputeNotes ?? o.disputeNotes,
            notes: input.notes ?? o.notes,
            updatedAt: nowStamp(),
          };
          return updated;
        }),
      }));
      return updated ?? state.supplierOrders[0];
    },
    [state.supplierOrders]
  );

  const updateSupplierOrderLinePreReceipt = useCallback(
    async (
      orderId: string,
      lineItemId: string,
      patch: Parameters<UseClinicStoreResult['updateSupplierOrderLinePreReceipt']>[2]
    ) => {
      const existingLines = state.orderLineItems[orderId] ?? [];
      const lineItems = existingLines.map((li) =>
        li.id === lineItemId
          ? {
              ...li,
              medicineName: patch.medicineName ?? li.medicineName,
              strength: patch.strength === null ? undefined : (patch.strength ?? li.strength),
              unit: patch.unit ?? li.unit,
              orderedQty: patch.orderedQty ?? li.orderedQty,
              unitCost: patch.unitCost === null ? undefined : (patch.unitCost ?? li.unitCost),
              updatedAt: nowStamp(),
            }
          : li
      );
      const totalOrderedQty = lineItems.reduce((sum, li) => sum + li.orderedQty, 0);
      const targetOrder = state.supplierOrders.find((o) => o.id === orderId) ?? state.supplierOrders[0];
      const order: ClinicSupplierOrder = { ...targetOrder, totalOrderedQty, updatedAt: nowStamp() };
      setState((prev) => ({
        ...prev,
        supplierOrders: prev.supplierOrders.map((o) => (o.id === orderId ? order : o)),
        orderLineItems: { ...prev.orderLineItems, [orderId]: lineItems },
      }));
      return { order, lineItems };
    },
    [state.orderLineItems, state.supplierOrders]
  );

  const deleteDraftSupplierOrder = useCallback(async (orderId: string) => {
    setState((prev) => {
      const nextLines = { ...prev.orderLineItems };
      delete nextLines[orderId];
      return {
        ...prev,
        supplierOrders: prev.supplierOrders.filter((o) => o.id !== orderId),
        orderLineItems: nextLines,
      };
    });
  }, []);

  const receiveSupplierOrderLines = useCallback(
    async (
      orderId: string,
      receipts: Parameters<UseClinicStoreResult['receiveSupplierOrderLines']>[1],
      options?: Parameters<UseClinicStoreResult['receiveSupplierOrderLines']>[2]
    ) => {
      const stamp = nowStamp();
      const existingLines = state.orderLineItems[orderId] ?? [];
      const lineItems = existingLines.map((li) => {
        const match = receipts.find((r) => r.lineItemId === li.id);
        if (!match) return li;
        return {
          ...li,
          receivedQty: Math.min(li.orderedQty, li.receivedQty + match.receivedDeltaQty),
          updatedAt: stamp,
        };
      });
      const totalReceivedQty = lineItems.reduce((sum, li) => sum + li.receivedQty, 0);
      const totalOrderedQty = lineItems.reduce((sum, li) => sum + li.orderedQty, 0);
      const targetOrder = state.supplierOrders.find((o) => o.id === orderId) ?? state.supplierOrders[0];
      const order: ClinicSupplierOrder = {
        ...targetOrder,
        totalReceivedQty,
        totalOrderedQty,
        invoiceNumber: options?.invoiceNumber ?? targetOrder.invoiceNumber,
        notes: options?.notes ?? targetOrder.notes,
        receivedByUid: DEMO_CLINIC_OWNER_UID,
        status: totalReceivedQty >= totalOrderedQty ? 'delivered' : 'partially_received',
        deliveredAt: totalReceivedQty >= totalOrderedQty ? stamp : targetOrder.deliveredAt,
        updatedAt: stamp,
      };
      setState((prev) => {
        let nextMeds = [...prev.medicines];
        let nextBatches = [...prev.batches];
        const newLogs: ClinicStockLog[] = [];

        // Keep inventory, batches, and append-only audit history coherent with PO receipts.
        for (const r of receipts) {
          if (!r.receivedDeltaQty || r.receivedDeltaQty <= 0) continue;
          const li = lineItems.find((item) => item.id === r.lineItemId);
          if (!li?.medicineId) continue;
          const medIdx = nextMeds.findIndex((m) => m.id === li.medicineId);
          if (medIdx === -1) continue;
          const med = nextMeds[medIdx];
          const batchId = makeDemoId('cbat');
          const batchNumber = `RCV-${order.orderNumber.replace(/[^A-Z0-9]/gi, '').slice(-4)}-${Math.floor(10 + Math.random() * 89)}`;
          nextBatches = [
            {
              id: batchId,
              clinicId: DEMO_CLINIC_ID,
              ownerId: DEMO_CLINIC_OWNER_UID,
              medicineId: med.id,
              brandName: med.brandName,
              batchNumber,
              expiryDate: addDaysIso(365),
              quantity: r.receivedDeltaQty,
              unitCost: li.unitCost ?? Math.round((med.referenceMrp ?? 20) * 0.68 * 100) / 100,
              mrp: med.referenceMrp ?? 20,
              supplierId: order.supplierId,
              supplierName: order.supplierName,
              orderId: order.id,
              receivedDate: stamp.slice(0, 10),
              department: 'Central Dispensary',
              status: 'active',
              notes: `Received from ${order.orderNumber} (demo)`,
              createdAt: stamp,
              updatedAt: stamp,
            },
            ...nextBatches,
          ];
          const updatedQty = calculateClinicAvailableQty(nextBatches, med.id);
          nextMeds[medIdx] = {
            ...med,
            currentQty: updatedQty,
            lastVerifiedAt: stamp,
            updatedAt: stamp,
          };
          newLogs.push({
            id: makeDemoId('clog'),
            clinicId: DEMO_CLINIC_ID,
            ownerId: DEMO_CLINIC_OWNER_UID,
            medicineId: med.id,
            batchId,
            brandName: med.brandName,
            batchNumber,
            actionType: 'receive',
            deltaQty: r.receivedDeltaQty,
            quantityAfter: updatedQty,
            department: 'Central Dispensary',
            referenceOrderId: order.id,
            reason: `Received against ${order.orderNumber} (demo)`,
            performedByUid: DEMO_CLINIC_OWNER_UID,
            performedByName: DEMO_CLINIC_STAFF[0].name,
            createdAt: stamp,
          });
        }

        return {
          ...prev,
          medicines: nextMeds,
          batches: nextBatches,
          stockLogs: newLogs.length > 0 ? [...newLogs, ...prev.stockLogs] : prev.stockLogs,
          supplierOrders: prev.supplierOrders.map((o) => (o.id === orderId ? order : o)),
          orderLineItems: { ...prev.orderLineItems, [orderId]: lineItems },
        };
      });
      return { order, lineItems };
    },
    [state.orderLineItems, state.supplierOrders]
  );

  return {
    user: null,
    authReady: true,
    clinicId: DEMO_CLINIC_ID,
    clinicProfile: state.profile,
    currentMember,
    members: state.members,
    medicines: state.medicines,
    batches: state.batches,
    stockLogs: state.stockLogs,
    requirements: state.requirements,
    supplierOrders: state.supplierOrders,
    suppliers: state.suppliers,
    hasClinic: true,
    isOwner: true,
    profileLoaded: true,
    memberLoaded: true,
    membersLoaded: true,
    dataLoading: false,
    dataLoaded: true,
    dataError: null,
    loading: false,
    error: null,
    errorKind: null,
    errorMessage: null,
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
    resetDemoData,
    demoRecoveryNotice,
    dismissDemoRecoveryNotice,
  };
}
