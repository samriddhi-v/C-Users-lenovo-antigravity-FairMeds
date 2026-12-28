import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  ArrowDownCircle,
  ArrowLeft,
  ArrowUpCircle,
  CheckCircle2,
  Edit3,
  History,
  Loader2,
  Package,
  Plus,
  Search,
  Trash2,
  X,
} from 'lucide-react';
import { findCatalogueMatches } from '../../lib/clinicStore';
import { classifyClinicError, type UseClinicStoreResult } from '../../hooks/useClinicStore';
import type {
  ClinicBatch,
  ClinicFormularyStatus,
  ClinicMedicine,
  ClinicMedicineCategory,
  ClinicStockActionType,
  ClinicStorageCondition,
  ClinicUnit,
} from '../../types/clinic';
import type { Language } from '../../types/fairmeds';
import {
  CLINIC_BATCH_STATUS_LABELS,
  CLINIC_CATEGORY_LABELS,
  CLINIC_FORMULARY_LABELS,
  CLINIC_STOCK_ACTION_LABELS,
  CLINIC_STORAGE_LABELS,
  CLINIC_UNIT_LABELS,
  classifyBatchExpiry,
  formatInr,
  formatShortTimestamp,
  isMedicineLowStock,
  isMedicineOutOfStock,
  todayIsoDate,
} from '../../lib/clinicUtils';
import {
  CLINIC_BTN_DANGER,
  CLINIC_BTN_PRIMARY,
  CLINIC_BTN_SECONDARY,
  CLINIC_CARD,
  CLINIC_INPUT,
  CLINIC_LABEL,
  CLINIC_SECTION_HEADING,
  CLINIC_SURFACE_SOFT,
  CLINIC_TABLE_TD,
  CLINIC_TABLE_TH,
  statusChipClass,
} from './clinicUi';

interface ClinicInventoryPageProps {
  lang: Language;
  clinic: UseClinicStoreResult;
  launchAction?: 'add' | 'logs' | null;
  launchNonce?: number;
}

const UNIT_OPTIONS: ClinicUnit[] = ['strip', 'bottle', 'vial', 'ampoule', 'sachet', 'box', 'pack', 'unit'];
const CATEGORY_OPTIONS: ClinicMedicineCategory[] = [
  'essential',
  'opd',
  'emergency',
  'injectable',
  'consumable',
  'vaccine',
  'other',
];
const FORMULARY_OPTIONS: ClinicFormularyStatus[] = [
  'preferred',
  'restricted',
  'non_formulary',
  'discontinued',
];
const STORAGE_OPTIONS: ClinicStorageCondition[] = [
  'room_temp',
  'cool_dry',
  'refrigerated',
  'controlled',
];
const STOCK_ACTION_OPTIONS: ClinicStockActionType[] = [
  'receive',
  'dispense',
  'transfer_in',
  'transfer_out',
  'damage',
  'return',
  'expiry_writeoff',
  'correction',
];

function toIsoDatePart(value: unknown): string {
  if (!value) return '';
  if (typeof value === 'string') {
    const match = value.match(/^\d{4}-\d{2}-\d{2}/);
    if (match) return match[0];
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString().slice(0, 10);
  }
  if (typeof value === 'number') {
    const parsed = new Date(value);
    return Number.isNaN(parsed.getTime()) ? '' : parsed.toISOString().slice(0, 10);
  }
  if (typeof value === 'object') {
    const maybe = value as { toDate?: () => Date; seconds?: number };
    if (typeof maybe.toDate === 'function') {
      const d = maybe.toDate();
      return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
    }
    if (typeof maybe.seconds === 'number') {
      const d = new Date(maybe.seconds * 1000);
      return Number.isNaN(d.getTime()) ? '' : d.toISOString().slice(0, 10);
    }
  }
  return '';
}

export const ClinicInventoryPage: React.FC<ClinicInventoryPageProps> = ({
  lang,
  clinic,
  launchAction,
  launchNonce,
}) => {
  const hi = lang === 'hi';
  const lowThreshold = clinic.clinicProfile?.lowStockDefault || 10;
  const expiryWindow = clinic.clinicProfile?.expiryAlertDays || 90;
  const canManageInv = clinic.isOwner || clinic.hasPermission('manage_inventory');
  const canDispense = clinic.isOwner || clinic.hasPermission('dispense_stock');

  const [tab, setTab] = useState<'medicines' | 'logs'>('medicines');
  const [search, setSearch] = useState('');
  const [categoryFilter, setCategoryFilter] = useState<'all' | ClinicMedicineCategory>('all');
  const [stockFilter, setStockFilter] = useState<'all' | 'low' | 'out' | 'ok'>('all');
  const [logSearch, setLogSearch] = useState('');
  const [logActionFilter, setLogActionFilter] = useState<'all' | ClinicStockActionType>('all');
  const [logDateFrom, setLogDateFrom] = useState('');
  const [logDateTo, setLogDateTo] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Refs for mobile detail scroll & modal focus restoration
  const listTopRef = useRef<HTMLDivElement>(null);
  const detailPanelRef = useRef<HTMLElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);
  const medModalCloseRef = useRef<HTMLButtonElement>(null);
  const batchModalCloseRef = useRef<HTMLButtonElement>(null);
  const moveModalCloseRef = useRef<HTMLButtonElement>(null);
  const deleteMedCancelRef = useRef<HTMLButtonElement>(null);
  const deleteBatchCancelRef = useRef<HTMLButtonElement>(null);

  // Selected medicine detail drawer
  const [selectedMedId, setSelectedMedId] = useState<string | null>(null);
  const selectedMed = useMemo(
    () => clinic.medicines.find((m) => m.id === selectedMedId) ?? null,
    [clinic.medicines, selectedMedId]
  );

  // Add/Edit Medicine modal
  const [medModalOpen, setMedModalOpen] = useState(false);
  const [medError, setMedError] = useState<string | null>(null);
  const [editingMed, setEditingMed] = useState<ClinicMedicine | null>(null);
  const [brandName, setBrandName] = useState('');
  const [composition, setComposition] = useState('');
  const [strength, setStrength] = useState('');
  const [dosageForm, setDosageForm] = useState('Tablet');
  const [packSize, setPackSize] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [barcode, setBarcode] = useState('');
  const [unit, setUnit] = useState<ClinicUnit>('strip');
  const [category, setCategory] = useState<ClinicMedicineCategory>('opd');
  const [formularyStatus, setFormularyStatus] = useState<ClinicFormularyStatus>('preferred');
  const [storageCondition, setStorageCondition] = useState<ClinicStorageCondition>('room_temp');
  const [rackLocation, setRackLocation] = useState('');
  const [minParLevel, setMinParLevel] = useState(String(lowThreshold));
  const [referenceMrp, setReferenceMrp] = useState('');
  const [catalogueQuery, setCatalogueQuery] = useState('');

  // Add/Receive Batch modal
  const [batchModalMed, setBatchModalMed] = useState<ClinicMedicine | null>(null);
  const [batchError, setBatchError] = useState<string | null>(null);
  const [batchNumber, setBatchNumber] = useState('');
  const [expiryDate, setExpiryDate] = useState('');
  const [batchQty, setBatchQty] = useState('10');
  const [unitCost, setUnitCost] = useState('');
  const [batchMrp, setBatchMrp] = useState('');
  const [batchSupplierId, setBatchSupplierId] = useState('');
  const [batchDepartment, setBatchDepartment] = useState('');
  const [receivedDate, setReceivedDate] = useState(todayIsoDate());
  const [batchNotes, setBatchNotes] = useState('');

  // Stock Movement modal (Dispense / In / Out / Damage / Transfer / Correction)
  const [moveModal, setMoveModal] = useState<{
    med: ClinicMedicine;
    batch: ClinicBatch;
    mode: 'in' | 'out';
  } | null>(null);
  const [moveError, setMoveError] = useState<string | null>(null);
  const [moveAction, setMoveAction] = useState<ClinicStockActionType>('dispense');
  const [moveQty, setMoveQty] = useState('1');
  const [moveReason, setMoveReason] = useState('');
  const [moveDepartment, setMoveDepartment] = useState('');

  // Delete confirmation modals
  const [deleteMedTarget, setDeleteMedTarget] = useState<ClinicMedicine | null>(null);
  const [deleteMedError, setDeleteMedError] = useState<string | null>(null);
  const [deleteBatchTarget, setDeleteBatchTarget] = useState<ClinicBatch | null>(null);
  const [deleteBatchError, setDeleteBatchError] = useState<string | null>(null);

  const anyModalOpen =
    medModalOpen ||
    Boolean(batchModalMed) ||
    Boolean(moveModal) ||
    Boolean(deleteMedTarget) ||
    Boolean(deleteBatchTarget);

  useEffect(() => {
    if (!anyModalOpen) {
      if (lastFocusedRef.current) {
        const el = lastFocusedRef.current;
        lastFocusedRef.current = null;
        requestAnimationFrame(() => el.focus?.());
      }
      return;
    }
    if (medModalOpen) requestAnimationFrame(() => medModalCloseRef.current?.focus());
    else if (batchModalMed) requestAnimationFrame(() => batchModalCloseRef.current?.focus());
    else if (moveModal) requestAnimationFrame(() => moveModalCloseRef.current?.focus());
    else if (deleteMedTarget) requestAnimationFrame(() => deleteMedCancelRef.current?.focus());
    else if (deleteBatchTarget) requestAnimationFrame(() => deleteBatchCancelRef.current?.focus());
  }, [anyModalOpen, medModalOpen, batchModalMed, moveModal, deleteMedTarget, deleteBatchTarget]);

  useEffect(() => {
    if (!anyModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || busy) return;
      if (medModalOpen) setMedModalOpen(false);
      else if (batchModalMed) setBatchModalMed(null);
      else if (moveModal) setMoveModal(null);
      else if (deleteMedTarget) setDeleteMedTarget(null);
      else if (deleteBatchTarget) setDeleteBatchTarget(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [anyModalOpen, busy, medModalOpen, batchModalMed, moveModal, deleteMedTarget, deleteBatchTarget]);

  const selectMedicine = (medId: string) => {
    setSelectedMedId(medId);
    if (typeof window !== 'undefined' && window.innerWidth < 1280) {
      requestAnimationFrame(() => {
        detailPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  };

  const rememberFocus = () => {
    lastFocusedRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  };

  const catalogueSuggestions = useMemo(() => {
    const q = catalogueQuery.trim();
    if (q.length < 2) return [];
    return findCatalogueMatches(q);
  }, [catalogueQuery]);

  const filteredMeds = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clinic.medicines.filter((m) => {
      if (categoryFilter !== 'all' && m.category !== categoryFilter) return false;
      if (stockFilter === 'out' && !isMedicineOutOfStock(m)) return false;
      if (stockFilter === 'low' && !isMedicineLowStock(m, lowThreshold)) return false;
      if (stockFilter === 'ok' && (isMedicineOutOfStock(m) || isMedicineLowStock(m, lowThreshold))) {
        return false;
      }
      if (!q) return true;
      return (
        m.brandName.toLowerCase().includes(q) ||
        m.composition.toLowerCase().includes(q) ||
        m.strength.toLowerCase().includes(q) ||
        (m.rackLocation || '').toLowerCase().includes(q)
      );
    });
  }, [clinic.medicines, search, categoryFilter, stockFilter, lowThreshold]);

  const selectedMedBatches = useMemo(
    () =>
      selectedMed
        ? clinic.batches
            .filter((b) => b.medicineId === selectedMed.id)
            .sort((a, b) => a.expiryDate.localeCompare(b.expiryDate))
        : [],
    [clinic.batches, selectedMed]
  );

  const selectedMedLogs = useMemo(
    () =>
      selectedMed ? clinic.stockLogs.filter((l) => l.medicineId === selectedMed.id).slice(0, 20) : [],
    [clinic.stockLogs, selectedMed]
  );

  const filteredLogs = useMemo(() => {
    const q = logSearch.trim().toLowerCase();
    return clinic.stockLogs.filter((log) => {
      if (logActionFilter !== 'all' && log.actionType !== logActionFilter) return false;
      if (logDateFrom || logDateTo) {
        const day = toIsoDatePart(log.createdAt);
        if (logDateFrom && (!day || day < logDateFrom)) return false;
        if (logDateTo && (!day || day > logDateTo)) return false;
      }
      if (!q) return true;
      return (
        log.brandName.toLowerCase().includes(q) ||
        log.batchNumber.toLowerCase().includes(q) ||
        (log.reason || '').toLowerCase().includes(q) ||
        (log.performedByName || '').toLowerCase().includes(q)
      );
    });
  }, [clinic.stockLogs, logSearch, logActionFilter, logDateFrom, logDateTo]);

  const hasLogFilters = Boolean(logSearch.trim() || logActionFilter !== 'all' || logDateFrom || logDateTo);

  const openAddMedicine = () => {
    rememberFocus();
    setEditingMed(null);
    setMedError(null);
    setBrandName('');
    setComposition('');
    setStrength('');
    setDosageForm('Tablet');
    setPackSize('');
    setManufacturer('');
    setBarcode('');
    setUnit('strip');
    setCategory('opd');
    setFormularyStatus('preferred');
    setStorageCondition('room_temp');
    setRackLocation('');
    setMinParLevel(String(lowThreshold));
    setReferenceMrp('');
    setCatalogueQuery('');
    setFeedback(null);
    setMedModalOpen(true);
  };

  useEffect(() => {
    if (!launchNonce || !launchAction) return;
    if (launchAction === 'add' && canManageInv) {
      setTab('medicines');
      openAddMedicine();
    } else if (launchAction === 'logs') {
      setTab('logs');
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [launchNonce, launchAction]);

  const openEditMedicine = (med: ClinicMedicine) => {
    rememberFocus();
    setEditingMed(med);
    setMedError(null);
    setBrandName(med.brandName);
    setComposition(med.composition);
    setStrength(med.strength);
    setDosageForm(med.dosageForm);
    setPackSize(med.packSize || '');
    setManufacturer(med.manufacturer || '');
    setBarcode(med.barcode || '');
    setUnit(med.unit);
    setCategory(med.category);
    setFormularyStatus(med.formularyStatus);
    setStorageCondition(med.storageCondition || 'room_temp');
    setRackLocation(med.rackLocation || '');
    setMinParLevel(String(med.minParLevel));
    setReferenceMrp(med.referenceMrp !== undefined ? String(med.referenceMrp) : '');
    setCatalogueQuery('');
    setFeedback(null);
    setMedModalOpen(true);
  };

  const applyCatalogueSuggestion = (entry: ReturnType<typeof findCatalogueMatches>[number]) => {
    setBrandName(entry.brandName);
    setComposition(entry.composition);
    setStrength(entry.strength);
    setDosageForm(entry.dosageForm);
    setPackSize(entry.packSize || '');
    setManufacturer(entry.manufacturer || '');
    setBarcode(entry.barcode || '');
    if (entry.mrp) setReferenceMrp(String(entry.mrp));
    setCatalogueQuery('');
  };

  const handleSaveMedicine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!brandName.trim() || !composition.trim() || !strength.trim() || !dosageForm.trim()) {
      setMedError(
        hi
          ? 'कृपया ब्रांड नाम, कंपोज़िशन, स्ट्रेंथ और डोज़ेज फॉर्म दर्ज करें।'
          : 'Brand name, composition, strength, and dosage form are required.'
      );
      return;
    }
    const par = Number(minParLevel);
    const mrpVal = referenceMrp.trim() ? Number(referenceMrp) : undefined;
    if (!Number.isFinite(par) || par < 0) {
      setMedError(hi ? 'वैध न्यूनतम स्तर दर्ज करें।' : 'Enter a valid par level.');
      return;
    }
    setBusy(true);
    setMedError(null);
    setFeedback(null);
    try {
      if (editingMed) {
        await clinic.updateMedicine(editingMed.id, {
          brandName: brandName.trim(),
          composition: composition.trim(),
          strength: strength.trim(),
          dosageForm: dosageForm.trim(),
          packSize: packSize.trim() || null,
          manufacturer: manufacturer.trim() || null,
          barcode: barcode.trim() || null,
          unit,
          category,
          formularyStatus,
          storageCondition,
          rackLocation: rackLocation.trim() || null,
          minParLevel: par,
          referenceMrp: mrpVal !== undefined ? mrpVal : null,
        });
        setFeedback({ type: 'ok', msg: hi ? 'दवा अद्यतन हो गई।' : 'Medicine updated.' });
      } else {
        const created = await clinic.createMedicine({
          brandName: brandName.trim(),
          composition: composition.trim(),
          strength: strength.trim(),
          dosageForm: dosageForm.trim(),
          packSize: packSize.trim() || undefined,
          manufacturer: manufacturer.trim() || undefined,
          barcode: barcode.trim() || undefined,
          unit,
          category,
          formularyStatus,
          storageCondition,
          rackLocation: rackLocation.trim() || undefined,
          minParLevel: par,
          currentQty: 0,
          referenceMrp: mrpVal,
        });
        setSelectedMedId(created.id);
        setFeedback({
          type: 'ok',
          msg: hi
            ? 'दवा जोड़ी गई। अब स्टॉक जोड़ने के लिए बैच दर्ज करें।'
            : 'Medicine added. Add a batch to record on-hand stock.',
        });
      }
      setMedModalOpen(false);
    } catch (err) {
      setMedError(classifyClinicError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const openAddBatch = (med: ClinicMedicine) => {
    rememberFocus();
    setBatchModalMed(med);
    setBatchError(null);
    setBatchNumber('');
    setExpiryDate('');
    setBatchQty('10');
    setUnitCost('');
    setBatchMrp(med.referenceMrp !== undefined ? String(med.referenceMrp) : '');
    setBatchSupplierId('');
    setBatchDepartment('');
    setReceivedDate(todayIsoDate());
    setBatchNotes('');
    setFeedback(null);
  };

  const handleSaveBatch = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!batchModalMed) return;
    const qty = Number(batchQty);
    if (!batchNumber.trim() || !expiryDate || !Number.isFinite(qty) || qty < 0) {
      setBatchError(
        hi
          ? 'बैच नंबर, एक्सपायरी तिथि और वैध मात्रा दर्ज करें।'
          : 'Enter batch number, expiry date, and valid quantity.'
      );
      return;
    }
    setBusy(true);
    setBatchError(null);
    setFeedback(null);
    try {
      const sup = clinic.suppliers.find((s) => s.id === batchSupplierId);
      const actorName =
        clinic.currentMember?.name || clinic.user?.displayName || clinic.user?.email || 'Clinic User';
      await clinic.createBatchAndReceive({
        medicineId: batchModalMed.id,
        batchNumber: batchNumber.trim(),
        expiryDate,
        quantity: qty,
        unitCost: unitCost.trim() ? Number(unitCost) : undefined,
        mrp: batchMrp.trim() ? Number(batchMrp) : undefined,
        supplierId: sup?.id,
        supplierName: sup?.name,
        receivedDate: receivedDate || undefined,
        department: batchDepartment.trim() || undefined,
        notes: batchNotes.trim() || undefined,
        performedByName: actorName,
      });
      setFeedback({
        type: 'ok',
        msg: hi
          ? `बैच ${batchNumber.trim()} (${qty}) दर्ज किया गया।`
          : `Batch ${batchNumber.trim()} (${qty}) received.`,
      });
      setBatchModalMed(null);
    } catch (err) {
      setBatchError(classifyClinicError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const openMovement = (med: ClinicMedicine, batch: ClinicBatch, mode: 'in' | 'out') => {
    rememberFocus();
    setMoveModal({ med, batch, mode });
    setMoveError(null);
    setMoveAction(mode === 'in' ? 'receive' : 'dispense');
    setMoveQty('1');
    setMoveReason(mode === 'in' ? 'Stock received' : 'Patient OPD dispense');
    setMoveDepartment(batch.department || '');
    setFeedback(null);
  };

  const handleSaveMovement = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!moveModal) return;
    const qty = Number(moveQty);
    if (!Number.isFinite(qty) || qty === 0 || !moveReason.trim()) {
      setMoveError(hi ? 'वैध मात्रा और कारण दर्ज करें।' : 'Enter a valid non-zero quantity and reason.');
      return;
    }
    setBusy(true);
    setMoveError(null);
    setFeedback(null);
    try {
      const actorName =
        clinic.currentMember?.name || clinic.user?.displayName || clinic.user?.email || 'Clinic User';
      await clinic.recordStockMovement({
        medicineId: moveModal.med.id,
        batchId: moveModal.batch.id,
        actionType: moveAction,
        quantity: moveAction === 'correction' ? qty : Math.abs(qty),
        reason: moveReason.trim(),
        department: moveDepartment.trim() || undefined,
        performedByName: actorName,
      });
      setFeedback({
        type: 'ok',
        msg: hi ? 'स्टॉक मूवमेंट ऑडिट लॉग में दर्ज किया गया।' : 'Stock movement recorded in audit log.',
      });
      setMoveModal(null);
    } catch (err) {
      setMoveError(classifyClinicError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteMedicine = async () => {
    if (!deleteMedTarget) return;
    setBusy(true);
    setDeleteMedError(null);
    try {
      await clinic.deleteMedicine(deleteMedTarget.id);
      if (selectedMedId === deleteMedTarget.id) setSelectedMedId(null);
      setFeedback({ type: 'ok', msg: hi ? 'दवा रिकॉर्ड हटाया गया।' : 'Medicine deleted.' });
      setDeleteMedTarget(null);
    } catch (err) {
      setDeleteMedError(classifyClinicError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteBatch = async () => {
    if (!deleteBatchTarget) return;
    setBusy(true);
    setDeleteBatchError(null);
    try {
      await clinic.deleteBatch(deleteBatchTarget.id);
      setFeedback({ type: 'ok', msg: hi ? 'बैच हटाया गया और स्टॉक समायोजित किया गया।' : 'Batch deleted and stock adjusted.' });
      setDeleteBatchTarget(null);
    } catch (err) {
      setDeleteBatchError(classifyClinicError(err).message);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6 fm-enter">
      {/* Header */}
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className={CLINIC_SECTION_HEADING}>
            {hi ? 'डिस्पेंसरी इन्वेंटरी' : 'Inventory'}
          </h1>
          <p className="text-sm text-[var(--fm-muted)] mt-1">
            {hi
              ? 'निजी क्लिनिक दवा सूची, बैच स्तर स्टॉक और अपरिवर्तनीय स्टॉक ऑडिट लॉग।'
              : 'Private clinic medicine master, batch-level quantities, and append-only movement history.'}
          </p>
        </div>
        {canManageInv && (
          <button type="button" onClick={openAddMedicine} className={CLINIC_BTN_PRIMARY}>
            <Plus className="w-4 h-4" />
            {hi ? 'दवा जोड़ें' : 'Add medicine'}
          </button>
        )}
      </div>

      {feedback && (
        <div
          role={feedback.type === 'err' ? 'alert' : 'status'}
          className={`rounded-xl border p-3.5 flex items-center gap-2.5 text-sm font-medium ${
            feedback.type === 'err'
              ? 'border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] text-[var(--fm-danger-fg)]'
              : 'border-[var(--fm-success-border)] bg-[var(--fm-success-bg)] text-[var(--fm-success-fg)]'
          }`}
        >
          {feedback.type === 'err' ? (
            <AlertCircle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          )}
          <span className="flex-1">{feedback.msg}</span>
          <button
            type="button"
            onClick={() => setFeedback(null)}
            aria-label={hi ? 'संदेश बंद करें' : 'Dismiss message'}
            className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg hover:bg-[var(--fm-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fm-accent)]"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Tabs */}
      <div className="flex items-center gap-2 border-b border-[var(--fm-border)]">
        <button
          type="button"
          onClick={() => setTab('medicines')}
          className={`inline-flex items-center gap-2 px-3 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
            tab === 'medicines'
              ? 'border-[var(--fm-accent)] text-[var(--fm-text)]'
              : 'border-transparent text-[var(--fm-muted)] hover:text-[var(--fm-text)]'
          }`}
        >
          <Package className="w-4 h-4" />
          {hi ? 'दवाइयाँ व बैच' : 'Medicines & batches'} ({clinic.medicines.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('logs')}
          className={`inline-flex items-center gap-2 px-3 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
            tab === 'logs'
              ? 'border-[var(--fm-accent)] text-[var(--fm-text)]'
              : 'border-transparent text-[var(--fm-muted)] hover:text-[var(--fm-text)]'
          }`}
        >
          <History className="w-4 h-4" />
          {hi ? 'मूवमेंट इतिहास' : 'Stock movements'} ({clinic.stockLogs.length})
        </button>
      </div>

      {tab === 'medicines' && (
        <>
          {/* Filters */}
          <div ref={listTopRef} className="flex flex-col md:flex-row gap-3">
            <div className="relative flex-1">
              <Search className="w-4 h-4 text-[var(--fm-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
              <input
                type="search"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                aria-label={hi ? 'दवा खोजें' : 'Search medicines'}
                placeholder={hi ? 'ब्रांड, सॉल्ट, स्ट्रेंथ या रैक खोजें…' : 'Search brand, composition, strength, or rack…'}
                className={`${CLINIC_INPUT} pl-9`}
              />
            </div>
            <select
              value={categoryFilter}
              onChange={(e) => setCategoryFilter(e.target.value as 'all' | ClinicMedicineCategory)}
              className={`${CLINIC_INPUT} md:w-44`}
              aria-label={hi ? 'श्रेणी फ़िल्टर' : 'Filter by category'}
            >
              <option value="all">{hi ? 'सभी श्रेणियाँ' : 'All categories'}</option>
              {CATEGORY_OPTIONS.map((c) => (
                <option key={c} value={c}>
                  {CLINIC_CATEGORY_LABELS[c][lang]}
                </option>
              ))}
            </select>
            <select
              value={stockFilter}
              onChange={(e) => setStockFilter(e.target.value as 'all' | 'low' | 'out' | 'ok')}
              className={`${CLINIC_INPUT} md:w-44`}
              aria-label={hi ? 'स्टॉक स्तर फ़िल्टर' : 'Filter by stock level'}
            >
              <option value="all">{hi ? 'सभी स्टॉक स्तर' : 'All stock levels'}</option>
              <option value="out">{hi ? 'खत्म (0)' : 'Out of stock'}</option>
              <option value="low">{hi ? 'कम स्टॉक' : 'Low stock'}</option>
              <option value="ok">{hi ? 'पर्याप्त स्टॉक' : 'Healthy stock'}</option>
            </select>
          </div>

          <div className="grid grid-cols-1 xl:grid-cols-[1fr_380px] gap-5 items-start">
            {/* Medicines table */}
            <div className={`${CLINIC_CARD} overflow-hidden`}>
              {filteredMeds.length === 0 ? (
                <div className="py-12 px-4 text-center space-y-2">
                  <Package className="w-8 h-8 text-[var(--fm-muted)] mx-auto" />
                  <p className="text-sm font-medium text-[var(--fm-text)]">
                    {clinic.medicines.length === 0
                      ? hi
                        ? 'अभी कोई दवा दर्ज नहीं है'
                        : 'No medicines in your Clinic dispensary yet'
                      : hi
                      ? 'खोज के अनुसार कोई दवा नहीं मिली'
                      : 'No medicines match your filters'}
                  </p>
                  {clinic.medicines.length === 0 && canManageInv && (
                    <button type="button" onClick={openAddMedicine} className={`${CLINIC_BTN_PRIMARY} mt-2`}>
                      <Plus className="w-4 h-4" />
                      {hi ? 'पहली दवा जोड़ें' : 'Add first medicine'}
                    </button>
                  )}
                </div>
              ) : (
                <div className="overflow-x-auto">
                  <table className="w-full border-collapse">
                    <thead>
                      <tr className="bg-[var(--fm-surface-alt)]">
                        <th className={CLINIC_TABLE_TH}>{hi ? 'दवा' : 'Medicine'}</th>
                        <th className={CLINIC_TABLE_TH}>{hi ? 'श्रेणी' : 'Category'}</th>
                        <th className={CLINIC_TABLE_TH}>{hi ? 'स्टॉक' : 'On hand'}</th>
                        <th className={CLINIC_TABLE_TH}>{hi ? 'न्यूनतम' : 'Par'}</th>
                        <th className={CLINIC_TABLE_TH}>{hi ? 'रैक' : 'Rack'}</th>
                      </tr>
                    </thead>
                    <tbody>
                      {filteredMeds.map((med) => {
                        const isOut = isMedicineOutOfStock(med);
                        const isLow = isMedicineLowStock(med, lowThreshold);
                        const selected = selectedMedId === med.id;
                        return (
                          <tr
                            key={med.id}
                            tabIndex={0}
                            aria-selected={selected}
                            onClick={() => selectMedicine(med.id)}
                            onKeyDown={(e) => {
                              if (e.key === 'Enter' || e.key === ' ') {
                                e.preventDefault();
                                selectMedicine(med.id);
                              }
                            }}
                            className={`cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--fm-accent)] ${
                              selected
                                ? 'bg-[var(--fm-surface-alt)] shadow-[inset_3px_0_0_var(--fm-accent)]'
                                : 'hover:bg-[var(--fm-hover)]'
                            }`}
                          >
                            <td className={CLINIC_TABLE_TD}>
                              <p className="font-medium text-[var(--fm-text)]">
                                {med.brandName}{' '}
                                <span className="text-xs font-normal text-[var(--fm-muted)]">{med.strength}</span>
                              </p>
                              <p className="text-xs text-[var(--fm-muted)] truncate max-w-[260px]">
                                {med.composition}
                              </p>
                            </td>
                            <td className={CLINIC_TABLE_TD}>
                              <span className="text-xs text-[var(--fm-text-soft)]">
                                {CLINIC_CATEGORY_LABELS[med.category][lang]}
                              </span>
                            </td>
                            <td className={CLINIC_TABLE_TD}>
                              <span
                                className={`inline-flex px-2 py-0.5 rounded-md text-xs font-semibold tabular-nums ${statusChipClass(
                                  isOut ? 'danger' : isLow ? 'amber' : 'sage'
                                )}`}
                              >
                                {med.currentQty} {CLINIC_UNIT_LABELS[med.unit][lang]}
                              </span>
                            </td>
                            <td className={`${CLINIC_TABLE_TD} tabular-nums text-xs text-[var(--fm-muted)]`}>
                              {med.minParLevel}
                            </td>
                            <td className={`${CLINIC_TABLE_TD} text-xs text-[var(--fm-muted)]`}>
                              {med.rackLocation || '—'}
                            </td>
                          </tr>
                        );
                      })}
                    </tbody>
                  </table>
                </div>
              )}
            </div>

            {/* Detail Drawer Panel */}
            <aside ref={detailPanelRef} className={`${CLINIC_CARD} p-5 space-y-4 scroll-mt-20`}>
              {!selectedMed ? (
                <div className="py-10 text-center space-y-1">
                  <p className="text-sm font-medium text-[var(--fm-text)]">
                    {hi ? 'विवरण देखने के लिए दवा चुनें' : 'Select a medicine'}
                  </p>
                  <p className="text-xs text-[var(--fm-muted)]">
                    {hi
                      ? 'बैच, एक्सपायरी, स्टॉक-इन/आउट और इतिहास यहाँ दिखेगा।'
                      : 'View batches, expiry status, and dispense or receive stock here.'}
                  </p>
                </div>
              ) : (
                <>
                  <button
                    type="button"
                    onClick={() => {
                      setSelectedMedId(null);
                      requestAnimationFrame(() => listTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
                    }}
                    className="xl:hidden inline-flex items-center gap-1.5 text-xs font-medium text-[var(--fm-accent)] hover:underline min-h-[36px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fm-accent)] rounded-md"
                  >
                    <ArrowLeft className="w-3.5 h-3.5" />
                    {hi ? 'दवा सूची पर लौटें' : 'Back to medicines'}
                  </button>
                  <div className="flex items-start justify-between gap-2 pb-3 border-b border-[var(--fm-border)]">
                    <div className="min-w-0">
                      <h2 className="font-display text-lg font-semibold text-[var(--fm-text)] truncate">
                        {selectedMed.brandName}
                      </h2>
                      <p className="text-xs text-[var(--fm-muted)]">
                        {selectedMed.composition} · {selectedMed.strength} · {selectedMed.dosageForm}
                      </p>
                    </div>
                    <button
                      type="button"
                      onClick={() => setSelectedMedId(null)}
                      aria-label={hi ? 'विवरण बंद करें' : 'Close medicine details'}
                      className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg hover:bg-[var(--fm-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fm-accent)]"
                    >
                      <X className="w-4 h-4" />
                    </button>
                  </div>

                  <div className="grid grid-cols-2 gap-2.5 text-xs">
                    <div className={`${CLINIC_SURFACE_SOFT} p-2.5`}>
                      <p className="text-[var(--fm-muted)]">{hi ? 'उपलब्ध स्टॉक' : 'On hand'}</p>
                      <p className="text-base font-semibold tabular-nums mt-0.5">
                        {selectedMed.currentQty} {CLINIC_UNIT_LABELS[selectedMed.unit][lang]}
                      </p>
                    </div>
                    <div className={`${CLINIC_SURFACE_SOFT} p-2.5`}>
                      <p className="text-[var(--fm-muted)]">{hi ? 'फॉर्मुलरी' : 'Formulary'}</p>
                      <p className="font-medium mt-0.5">
                        {CLINIC_FORMULARY_LABELS[selectedMed.formularyStatus][lang]}
                      </p>
                    </div>
                    <div className={`${CLINIC_SURFACE_SOFT} p-2.5`}>
                      <p className="text-[var(--fm-muted)]">{hi ? 'भंडारण' : 'Storage'}</p>
                      <p className="font-medium mt-0.5">
                        {selectedMed.storageCondition
                          ? CLINIC_STORAGE_LABELS[selectedMed.storageCondition][lang]
                          : '—'}
                      </p>
                    </div>
                    <div className={`${CLINIC_SURFACE_SOFT} p-2.5`}>
                      <p className="text-[var(--fm-muted)]">{hi ? 'संदर्भ MRP' : 'Ref. MRP'}</p>
                      <p className="font-medium tabular-nums mt-0.5">
                        {formatInr(selectedMed.referenceMrp)}
                      </p>
                    </div>
                  </div>

                  {canManageInv && (
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => openAddBatch(selectedMed)}
                        className={`${CLINIC_BTN_PRIMARY} flex-1 min-h-[38px] text-xs`}
                      >
                        <Plus className="w-3.5 h-3.5" />
                        {hi ? 'बैच / स्टॉक जोड़ें' : 'Receive batch'}
                      </button>
                      <button
                        type="button"
                        onClick={() => openEditMedicine(selectedMed)}
                        className={`${CLINIC_BTN_SECONDARY} min-h-[38px] px-3 text-xs`}
                      >
                        <Edit3 className="w-3.5 h-3.5" />
                        {hi ? 'संपादित' : 'Edit'}
                      </button>
                      {clinic.isOwner && (
                        <button
                          type="button"
                          onClick={() => {
                            rememberFocus();
                            setDeleteMedError(null);
                            setDeleteMedTarget(selectedMed);
                          }}
                          className={`${CLINIC_BTN_DANGER} min-h-[38px] px-3 text-xs`}
                          aria-label={hi ? 'दवा हटाएँ' : 'Delete medicine'}
                          title={hi ? 'दवा हटाएँ' : 'Delete medicine'}
                        >
                          <Trash2 className="w-3.5 h-3.5" />
                        </button>
                      )}
                    </div>
                  )}

                  {/* Batches */}
                  <div className="space-y-2 pt-2 border-t border-[var(--fm-border)]">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--fm-muted)]">
                      {hi ? 'बैच सूची' : 'Batches'} ({selectedMedBatches.length})
                    </h3>
                    {selectedMedBatches.length === 0 ? (
                      <p className="text-xs text-[var(--fm-muted)] py-3">
                        {hi ? 'इस दवा के लिए अभी कोई बैच नहीं है।' : 'No batches added for this medicine yet.'}
                      </p>
                    ) : (
                      <ul className="space-y-2">
                        {selectedMedBatches.map((batch) => {
                          const bucket = classifyBatchExpiry(batch, expiryWindow);
                          const tone =
                            bucket === 'expired'
                              ? 'danger'
                              : bucket === 'expiring_soon'
                              ? 'amber'
                              : bucket === 'safe'
                              ? 'sage'
                              : 'neutral';
                          const locked = batch.status === 'expired';
                          return (
                            <li key={batch.id} className={`${CLINIC_SURFACE_SOFT} p-3 space-y-2`}>
                              <div className="flex items-start justify-between gap-2">
                                <div>
                                  <p className="text-xs font-mono font-semibold text-[var(--fm-text)]">
                                    {batch.batchNumber}
                                  </p>
                                  <p className="text-[11px] text-[var(--fm-muted)] tabular-nums">
                                    Exp: {batch.expiryDate} · Qty: <strong>{batch.quantity}</strong>
                                  </p>
                                </div>
                                <span className={`px-1.5 py-0.5 rounded text-[10px] font-medium ${statusChipClass(tone)}`}>
                                  {CLINIC_BATCH_STATUS_LABELS[batch.status][lang]}
                                </span>
                              </div>
                              {!locked && (
                                <div className="flex flex-wrap gap-1.5">
                                  {(canDispense || canManageInv) && batch.quantity > 0 && (
                                    <button
                                      type="button"
                                      onClick={() => openMovement(selectedMed, batch, 'out')}
                                      className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] hover:bg-[var(--fm-hover)] text-xs font-medium text-[var(--fm-text)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fm-accent)]"
                                    >
                                      <ArrowUpCircle className="w-3.5 h-3.5 text-[var(--fm-danger)]" />
                                      {hi ? 'वितरण / घटाएँ' : 'Dispense / Out'}
                                    </button>
                                  )}
                                  {canManageInv && (
                                    <button
                                      type="button"
                                      onClick={() => openMovement(selectedMed, batch, 'in')}
                                      className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] hover:bg-[var(--fm-hover)] text-xs font-medium text-[var(--fm-text)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fm-accent)]"
                                    >
                                      <ArrowDownCircle className="w-3.5 h-3.5 text-[var(--fm-accent)]" />
                                      {hi ? 'जोड़ें / संशोधन' : 'Add / Adjust'}
                                    </button>
                                  )}
                                  {clinic.isOwner && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        rememberFocus();
                                        setDeleteBatchError(null);
                                        setDeleteBatchTarget(batch);
                                      }}
                                      aria-label={hi ? `बैच ${batch.batchNumber} हटाएँ` : `Delete batch ${batch.batchNumber}`}
                                      className="inline-flex items-center justify-center min-h-[36px] min-w-[36px] px-2 rounded-lg text-xs text-[var(--fm-danger-fg)] hover:bg-[var(--fm-danger-bg)] cursor-pointer ml-auto focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fm-accent)]"
                                    >
                                      <Trash2 className="w-3.5 h-3.5" />
                                    </button>
                                  )}
                                </div>
                              )}
                            </li>
                          );
                        })}
                      </ul>
                    )}
                  </div>

                  {/* Mini movement history */}
                  {selectedMedLogs.length > 0 && (
                    <div className="space-y-2 pt-2 border-t border-[var(--fm-border)]">
                      <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--fm-muted)]">
                        {hi ? 'हाल के मूवमेंट' : 'Recent movements'}
                      </h3>
                      <ul className="space-y-1.5 text-xs">
                        {selectedMedLogs.slice(0, 5).map((log) => (
                          <li key={log.id} className="flex items-center justify-between gap-2">
                            <span className="truncate text-[var(--fm-text-soft)]">
                              {CLINIC_STOCK_ACTION_LABELS[log.actionType][lang]} · {log.batchNumber}
                            </span>
                            <span
                              className={`tabular-nums font-semibold shrink-0 ${
                                log.deltaQty >= 0 ? 'text-[var(--fm-accent)]' : 'text-[var(--fm-danger)]'
                              }`}
                            >
                              {log.deltaQty >= 0 ? `+${log.deltaQty}` : log.deltaQty}
                            </span>
                          </li>
                        ))}
                      </ul>
                    </div>
                  )}
                </>
              )}
            </aside>
          </div>
        </>
      )}

      {tab === 'logs' && (
        <div className="space-y-3">
          {/* Stock Movement Filters */}
          <div className="flex flex-col lg:flex-row gap-3 lg:items-end">
            <div className="relative flex-1">
              <label htmlFor="inv-log-search" className={CLINIC_LABEL}>
                {hi ? 'खोजें' : 'Search movements'}
              </label>
              <div className="relative">
                <Search className="w-4 h-4 text-[var(--fm-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
                <input
                  id="inv-log-search"
                  type="search"
                  value={logSearch}
                  onChange={(e) => setLogSearch(e.target.value)}
                  placeholder={hi ? 'दवा, बैच, कारण या कर्ता…' : 'Medicine, batch, reason, or user…'}
                  className={`${CLINIC_INPUT} pl-9`}
                />
              </div>
            </div>
            <div className="w-full sm:w-auto lg:w-48">
              <label htmlFor="inv-log-action" className={CLINIC_LABEL}>
                {hi ? 'गतिविधि प्रकार' : 'Action type'}
              </label>
              <select
                id="inv-log-action"
                value={logActionFilter}
                onChange={(e) => setLogActionFilter(e.target.value as 'all' | ClinicStockActionType)}
                className={CLINIC_INPUT}
              >
                <option value="all">{hi ? 'सभी प्रकार' : 'All actions'}</option>
                {STOCK_ACTION_OPTIONS.map((a) => (
                  <option key={a} value={a}>
                    {CLINIC_STOCK_ACTION_LABELS[a][lang]}
                  </option>
                ))}
              </select>
            </div>
            <div className="grid grid-cols-2 gap-2.5 lg:w-72">
              <div>
                <label htmlFor="inv-log-from" className={CLINIC_LABEL}>
                  {hi ? 'से' : 'From'}
                </label>
                <input
                  id="inv-log-from"
                  type="date"
                  value={logDateFrom}
                  onChange={(e) => setLogDateFrom(e.target.value)}
                  className={CLINIC_INPUT}
                />
              </div>
              <div>
                <label htmlFor="inv-log-to" className={CLINIC_LABEL}>
                  {hi ? 'तक' : 'To'}
                </label>
                <input
                  id="inv-log-to"
                  type="date"
                  value={logDateTo}
                  onChange={(e) => setLogDateTo(e.target.value)}
                  className={CLINIC_INPUT}
                />
              </div>
            </div>
          </div>

          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--fm-muted)]">
            <span className="tabular-nums">
              {hi
                ? `${clinic.stockLogs.length} में से ${filteredLogs.length} प्रविष्टियाँ`
                : `Showing ${filteredLogs.length} of ${clinic.stockLogs.length} movement(s)`}
            </span>
            {hasLogFilters && (
              <button
                type="button"
                onClick={() => {
                  setLogSearch('');
                  setLogActionFilter('all');
                  setLogDateFrom('');
                  setLogDateTo('');
                }}
                className="font-medium text-[var(--fm-accent)] hover:underline cursor-pointer min-h-[32px] px-1 rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fm-accent)]"
              >
                {hi ? 'फ़िल्टर साफ करें' : 'Clear filters'}
              </button>
            )}
          </div>

          <div className={`${CLINIC_CARD} overflow-hidden`}>
            {filteredLogs.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-2">
                <History className="w-8 h-8 text-[var(--fm-muted)] mx-auto" />
                <p className="text-sm font-medium text-[var(--fm-text)]">
                  {clinic.stockLogs.length === 0
                    ? hi
                      ? 'अभी कोई स्टॉक मूवमेंट दर्ज नहीं है'
                      : 'No stock movements recorded yet'
                    : hi
                    ? 'चयनित फ़िल्टर से कोई मूवमेंट मेल नहीं खाया'
                    : 'No stock movements match your filters'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="bg-[var(--fm-surface-alt)]">
                      <th className={CLINIC_TABLE_TH}>{hi ? 'तिथि' : 'Date'}</th>
                      <th className={CLINIC_TABLE_TH}>{hi ? 'दवा / बैच' : 'Medicine & batch'}</th>
                      <th className={CLINIC_TABLE_TH}>{hi ? 'प्रकार' : 'Action'}</th>
                      <th className={CLINIC_TABLE_TH}>{hi ? 'बदलाव' : 'Delta'}</th>
                      <th className={CLINIC_TABLE_TH}>{hi ? 'कारण व कर्ता' : 'Reason & by'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredLogs.map((log) => (
                      <tr key={log.id} className="hover:bg-[var(--fm-hover)] transition-colors">
                        <td className={`${CLINIC_TABLE_TD} whitespace-nowrap text-xs text-[var(--fm-muted)]`}>
                          {formatShortTimestamp(log.createdAt, lang)}
                        </td>
                        <td className={CLINIC_TABLE_TD}>
                          <p className="font-medium">{log.brandName}</p>
                          <p className="text-xs font-mono text-[var(--fm-muted)]">{log.batchNumber}</p>
                        </td>
                        <td className={CLINIC_TABLE_TD}>
                          <span className="text-xs">{CLINIC_STOCK_ACTION_LABELS[log.actionType][lang]}</span>
                        </td>
                        <td className={`${CLINIC_TABLE_TD} tabular-nums font-semibold`}>
                          <span className={log.deltaQty >= 0 ? 'text-[var(--fm-accent)]' : 'text-[var(--fm-danger-fg)]'}>
                            {log.deltaQty >= 0 ? `+${log.deltaQty}` : log.deltaQty}
                          </span>
                          {log.quantityAfter !== undefined && (
                            <span className="text-xs font-normal text-[var(--fm-muted)] ml-1.5">
                              → {log.quantityAfter}
                            </span>
                          )}
                        </td>
                        <td className={CLINIC_TABLE_TD}>
                          <p className="text-xs text-[var(--fm-text)]">{log.reason}</p>
                          <p className="text-[11px] text-[var(--fm-muted)]">{log.performedByName}</p>
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>
            )}
          </div>
        </div>
      )}

      {/* Add / Edit Medicine Modal */}
      {medModalOpen && (
        <div
          className="fixed inset-0 z-[60] bg-[var(--fm-overlay)] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="med-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setMedModalOpen(false);
          }}
        >
          <form
            onSubmit={handleSaveMedicine}
            className={`${CLINIC_CARD} fm-modal-in bg-[var(--fm-surface-elevated)] w-full max-w-2xl max-h-[90vh] overflow-y-auto p-6 space-y-4`}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="med-modal-title" className="font-display text-lg font-semibold text-[var(--fm-text)]">
                {editingMed ? (hi ? 'दवा संपादित करें' : 'Edit medicine') : hi ? 'नई दवा जोड़ें' : 'Add medicine'}
              </h2>
              <button
                ref={medModalCloseRef}
                type="button"
                disabled={busy}
                onClick={() => setMedModalOpen(false)}
                aria-label={hi ? 'मोडल बंद करें' : 'Close dialog'}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg hover:bg-[var(--fm-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fm-accent)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {medError && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] text-[var(--fm-danger-fg)] p-3 flex items-start gap-2 text-sm font-medium"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{medError}</span>
              </div>
            )}

            {!editingMed && (
              <div className="relative">
                <label htmlFor="med-catalogue" className={CLINIC_LABEL}>
                  {hi ? 'सेंट्रल कैटलॉग से खोजें (वैकल्पिक ऑटो-फिल)' : 'Lookup central catalogue (optional autofill)'}
                </label>
                <input
                  id="med-catalogue"
                  type="text"
                  value={catalogueQuery}
                  onChange={(e) => setCatalogueQuery(e.target.value)}
                  placeholder={hi ? 'जैसे Dolo 650, Augmentin...' : 'e.g. Dolo 650, Augmentin...'}
                  className={CLINIC_INPUT}
                />
                {catalogueSuggestions.length > 0 && (
                  <ul className="mt-1 rounded-xl border border-[var(--fm-border)] bg-[var(--fm-surface)] shadow-lg divide-y divide-[var(--fm-border)]">
                    {catalogueSuggestions.map((entry) => (
                      <li key={entry.barcode}>
                        <button
                          type="button"
                          onClick={() => applyCatalogueSuggestion(entry)}
                          className="w-full px-3 py-2 text-left text-xs hover:bg-[var(--fm-hover)] cursor-pointer"
                        >
                          <p className="font-semibold text-[var(--fm-text)]">
                            {entry.brandName} · {entry.strength}
                          </p>
                          <p className="text-[var(--fm-muted)]">{entry.composition}</p>
                        </button>
                      </li>
                    ))}
                  </ul>
                )}
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="med-brand" className={CLINIC_LABEL}>{hi ? 'ब्रांड नाम *' : 'Brand name *'}</label>
                <input id="med-brand" type="text" required value={brandName} onChange={(e) => setBrandName(e.target.value)} className={CLINIC_INPUT} />
              </div>
              <div>
                <label htmlFor="med-strength" className={CLINIC_LABEL}>{hi ? 'स्ट्रेंथ *' : 'Strength *'}</label>
                <input id="med-strength" type="text" required value={strength} onChange={(e) => setStrength(e.target.value)} placeholder="500 mg" className={CLINIC_INPUT} />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="med-composition" className={CLINIC_LABEL}>{hi ? 'सॉल्ट / कंपोज़िशन *' : 'Composition *'}</label>
                <input id="med-composition" type="text" required value={composition} onChange={(e) => setComposition(e.target.value)} className={CLINIC_INPUT} />
              </div>
              <div>
                <label htmlFor="med-dosage" className={CLINIC_LABEL}>{hi ? 'डोज़ेज फॉर्म *' : 'Dosage form *'}</label>
                <input id="med-dosage" type="text" required value={dosageForm} onChange={(e) => setDosageForm(e.target.value)} placeholder="Tablet" className={CLINIC_INPUT} />
              </div>
              <div>
                <label htmlFor="med-pack" className={CLINIC_LABEL}>{hi ? 'पैक आकार' : 'Pack size'}</label>
                <input id="med-pack" type="text" value={packSize} onChange={(e) => setPackSize(e.target.value)} placeholder="10 tablets / strip" className={CLINIC_INPUT} />
              </div>
              <div>
                <label htmlFor="med-unit" className={CLINIC_LABEL}>{hi ? 'इकाई' : 'Unit'}</label>
                <select id="med-unit" value={unit} onChange={(e) => setUnit(e.target.value as ClinicUnit)} className={CLINIC_INPUT}>
                  {UNIT_OPTIONS.map((u) => (
                    <option key={u} value={u}>
                      {CLINIC_UNIT_LABELS[u][lang]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="med-category" className={CLINIC_LABEL}>{hi ? 'श्रेणी' : 'Category'}</label>
                <select id="med-category" value={category} onChange={(e) => setCategory(e.target.value as ClinicMedicineCategory)} className={CLINIC_INPUT}>
                  {CATEGORY_OPTIONS.map((c) => (
                    <option key={c} value={c}>
                      {CLINIC_CATEGORY_LABELS[c][lang]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="med-formulary" className={CLINIC_LABEL}>{hi ? 'फॉर्मुलरी स्थिति' : 'Formulary status'}</label>
                <select id="med-formulary" value={formularyStatus} onChange={(e) => setFormularyStatus(e.target.value as ClinicFormularyStatus)} className={CLINIC_INPUT}>
                  {FORMULARY_OPTIONS.map((f) => (
                    <option key={f} value={f}>
                      {CLINIC_FORMULARY_LABELS[f][lang]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="med-storage" className={CLINIC_LABEL}>{hi ? 'भंडारण' : 'Storage'}</label>
                <select id="med-storage" value={storageCondition} onChange={(e) => setStorageCondition(e.target.value as ClinicStorageCondition)} className={CLINIC_INPUT}>
                  {STORAGE_OPTIONS.map((s) => (
                    <option key={s} value={s}>
                      {CLINIC_STORAGE_LABELS[s][lang]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="med-par" className={CLINIC_LABEL}>{hi ? 'न्यूनतम स्टॉक स्तर (Par) *' : 'Min par level *'}</label>
                <input id="med-par" type="number" min={0} required value={minParLevel} onChange={(e) => setMinParLevel(e.target.value)} className={`${CLINIC_INPUT} tabular-nums`} />
              </div>
              <div>
                <label htmlFor="med-rack" className={CLINIC_LABEL}>{hi ? 'रैक / शेल्फ लोकेशन' : 'Rack location'}</label>
                <input id="med-rack" type="text" value={rackLocation} onChange={(e) => setRackLocation(e.target.value)} placeholder="A-02" className={CLINIC_INPUT} />
              </div>
              <div>
                <label htmlFor="med-mfg" className={CLINIC_LABEL}>{hi ? 'निर्माता' : 'Manufacturer'}</label>
                <input id="med-mfg" type="text" value={manufacturer} onChange={(e) => setManufacturer(e.target.value)} className={CLINIC_INPUT} />
              </div>
              <div>
                <label htmlFor="med-mrp" className={CLINIC_LABEL}>{hi ? 'संदर्भ MRP (₹)' : 'Reference MRP (₹)'}</label>
                <input id="med-mrp" type="number" min={0} step="0.01" value={referenceMrp} onChange={(e) => setReferenceMrp(e.target.value)} className={`${CLINIC_INPUT} tabular-nums`} />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" disabled={busy} onClick={() => setMedModalOpen(false)} className={CLINIC_BTN_SECONDARY}>
                {hi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button type="submit" disabled={busy} className={CLINIC_BTN_PRIMARY}>
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                {editingMed ? (hi ? 'अद्यतन करें' : 'Save changes') : hi ? 'दवा सहेजें' : 'Save medicine'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Receive Batch Modal */}
      {batchModalMed && (
        <div
          className="fixed inset-0 z-[60] bg-[var(--fm-overlay)] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="batch-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setBatchModalMed(null);
          }}
        >
          <form
            onSubmit={handleSaveBatch}
            className={`${CLINIC_CARD} fm-modal-in bg-[var(--fm-surface-elevated)] w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4`}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 id="batch-modal-title" className="font-display text-lg font-semibold text-[var(--fm-text)]">
                  {hi ? 'नया बैच प्राप्त करें' : 'Receive batch'}
                </h2>
                <p className="text-xs text-[var(--fm-muted)]">{batchModalMed.brandName} ({batchModalMed.strength})</p>
              </div>
              <button
                ref={batchModalCloseRef}
                type="button"
                disabled={busy}
                onClick={() => setBatchModalMed(null)}
                aria-label={hi ? 'मोडल बंद करें' : 'Close dialog'}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg hover:bg-[var(--fm-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fm-accent)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {batchError && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] text-[var(--fm-danger-fg)] p-3 flex items-start gap-2 text-sm font-medium"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{batchError}</span>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div>
                <label htmlFor="batch-number" className={CLINIC_LABEL}>{hi ? 'बैच नंबर *' : 'Batch number *'}</label>
                <input id="batch-number" type="text" required value={batchNumber} onChange={(e) => setBatchNumber(e.target.value)} className={`${CLINIC_INPUT} font-mono`} />
              </div>
              <div>
                <label htmlFor="batch-qty" className={CLINIC_LABEL}>{hi ? 'मात्रा *' : 'Quantity *'}</label>
                <input id="batch-qty" type="number" min={0} required value={batchQty} onChange={(e) => setBatchQty(e.target.value)} className={`${CLINIC_INPUT} tabular-nums`} />
              </div>
              <div>
                <label htmlFor="batch-expiry" className={CLINIC_LABEL}>{hi ? 'एक्सपायरी तिथि *' : 'Expiry date *'}</label>
                <input id="batch-expiry" type="date" required value={expiryDate} onChange={(e) => setExpiryDate(e.target.value)} className={CLINIC_INPUT} />
              </div>
              <div>
                <label htmlFor="batch-received" className={CLINIC_LABEL}>{hi ? 'प्राप्ति तिथि' : 'Received date'}</label>
                <input id="batch-received" type="date" value={receivedDate} onChange={(e) => setReceivedDate(e.target.value)} className={CLINIC_INPUT} />
              </div>
              <div>
                <label htmlFor="batch-cost" className={CLINIC_LABEL}>{hi ? 'यूनिट खरीद लागत (₹)' : 'Unit cost (₹)'}</label>
                <input id="batch-cost" type="number" min={0} step="0.01" value={unitCost} onChange={(e) => setUnitCost(e.target.value)} className={`${CLINIC_INPUT} tabular-nums`} />
              </div>
              <div>
                <label htmlFor="batch-mrp" className={CLINIC_LABEL}>{hi ? 'MRP (₹)' : 'MRP (₹)'}</label>
                <input id="batch-mrp" type="number" min={0} step="0.01" value={batchMrp} onChange={(e) => setBatchMrp(e.target.value)} className={`${CLINIC_INPUT} tabular-nums`} />
              </div>
              {clinic.suppliers.length > 0 && (
                <div className="sm:col-span-2">
                  <label htmlFor="batch-supplier" className={CLINIC_LABEL}>{hi ? 'सत्यापित आपूर्तिकर्ता (वैकल्पिक)' : 'Verified supplier (optional)'}</label>
                  <select id="batch-supplier" value={batchSupplierId} onChange={(e) => setBatchSupplierId(e.target.value)} className={CLINIC_INPUT}>
                    <option value="">{hi ? '— कोई नहीं —' : '— None —'}</option>
                    {clinic.suppliers.map((s) => (
                      <option key={s.id} value={s.id}>
                        {s.name} ({s.city})
                      </option>
                    ))}
                  </select>
                </div>
              )}
              <div>
                <label htmlFor="batch-dept" className={CLINIC_LABEL}>{hi ? 'विभाग' : 'Department'}</label>
                <input id="batch-dept" type="text" value={batchDepartment} onChange={(e) => setBatchDepartment(e.target.value)} placeholder="Main Dispensary" className={CLINIC_INPUT} />
              </div>
              <div>
                <label htmlFor="batch-notes" className={CLINIC_LABEL}>{hi ? 'टिप्पणी' : 'Notes'}</label>
                <input id="batch-notes" type="text" maxLength={300} value={batchNotes} onChange={(e) => setBatchNotes(e.target.value)} className={CLINIC_INPUT} />
              </div>
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" disabled={busy} onClick={() => setBatchModalMed(null)} className={CLINIC_BTN_SECONDARY}>
                {hi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button type="submit" disabled={busy} className={CLINIC_BTN_PRIMARY}>
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                {hi ? 'बैच सहेजें' : 'Save batch'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Atomic Stock Movement Modal */}
      {moveModal && (
        <div
          className="fixed inset-0 z-[60] bg-[var(--fm-overlay)] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="move-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setMoveModal(null);
          }}
        >
          <form
            onSubmit={handleSaveMovement}
            className={`${CLINIC_CARD} fm-modal-in bg-[var(--fm-surface-elevated)] w-full max-w-md p-6 space-y-4`}
          >
            <div className="flex items-center justify-between gap-2">
              <div>
                <h2 id="move-modal-title" className="font-display text-lg font-semibold text-[var(--fm-text)]">
                  {moveModal.mode === 'in'
                    ? hi
                      ? 'स्टॉक जोड़ें / समायोजन'
                      : 'Stock in / adjustment'
                    : hi
                    ? 'स्टॉक वितरण / घटाएँ'
                    : 'Dispense / stock out'}
                </h2>
                <p className="text-xs text-[var(--fm-muted)]">
                  {moveModal.med.brandName} · Batch {moveModal.batch.batchNumber} ({moveModal.batch.quantity} available)
                </p>
              </div>
              <button
                ref={moveModalCloseRef}
                type="button"
                disabled={busy}
                onClick={() => setMoveModal(null)}
                aria-label={hi ? 'मोडल बंद करें' : 'Close dialog'}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg hover:bg-[var(--fm-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fm-accent)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {moveError && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] text-[var(--fm-danger-fg)] p-3 flex items-start gap-2 text-sm font-medium"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{moveError}</span>
              </div>
            )}

            <div>
              <label htmlFor="move-action" className={CLINIC_LABEL}>{hi ? 'गतिविधि प्रकार' : 'Movement type'}</label>
              <select
                id="move-action"
                value={moveAction}
                onChange={(e) => setMoveAction(e.target.value as ClinicStockActionType)}
                className={CLINIC_INPUT}
              >
                {moveModal.mode === 'out' ? (
                  <>
                    <option value="dispense">{CLINIC_STOCK_ACTION_LABELS.dispense[lang]}</option>
                    {canManageInv && (
                      <>
                        <option value="transfer_out">{CLINIC_STOCK_ACTION_LABELS.transfer_out[lang]}</option>
                        <option value="damage">{CLINIC_STOCK_ACTION_LABELS.damage[lang]}</option>
                        <option value="return">{CLINIC_STOCK_ACTION_LABELS.return[lang]}</option>
                        <option value="expiry_writeoff">{CLINIC_STOCK_ACTION_LABELS.expiry_writeoff[lang]}</option>
                      </>
                    )}
                  </>
                ) : (
                  <>
                    <option value="receive">{CLINIC_STOCK_ACTION_LABELS.receive[lang]}</option>
                    <option value="transfer_in">{CLINIC_STOCK_ACTION_LABELS.transfer_in[lang]}</option>
                    <option value="correction">{CLINIC_STOCK_ACTION_LABELS.correction[lang]} (+/-)</option>
                  </>
                )}
              </select>
            </div>

            <div>
              <label htmlFor="move-qty" className={CLINIC_LABEL}>
                {moveAction === 'correction'
                  ? hi
                    ? 'परिवर्तन (+/- गैर-शून्य संख्या)'
                    : 'Signed delta (+ or - non-zero)'
                  : moveModal.mode === 'out'
                  ? hi
                    ? `मात्रा (अधिकतम ${moveModal.batch.quantity})`
                    : `Quantity (max ${moveModal.batch.quantity})`
                  : hi
                  ? 'मात्रा'
                  : 'Quantity'}
              </label>
              <input
                id="move-qty"
                type="number"
                required
                min={moveAction === 'correction' ? undefined : 1}
                max={moveModal.mode === 'out' ? moveModal.batch.quantity : undefined}
                value={moveQty}
                onChange={(e) => setMoveQty(e.target.value)}
                className={`${CLINIC_INPUT} tabular-nums`}
              />
            </div>

            <div>
              <label htmlFor="move-dept" className={CLINIC_LABEL}>{hi ? 'विभाग (वैकल्पिक)' : 'Department (optional)'}</label>
              <input id="move-dept" type="text" value={moveDepartment} onChange={(e) => setMoveDepartment(e.target.value)} placeholder="OPD" className={CLINIC_INPUT} />
            </div>

            <div>
              <label htmlFor="move-reason" className={CLINIC_LABEL}>{hi ? 'कारण / ऑडिट नोट *' : 'Reason / audit note *'}</label>
              <input id="move-reason" type="text" required maxLength={240} value={moveReason} onChange={(e) => setMoveReason(e.target.value)} className={CLINIC_INPUT} />
            </div>

            <div className="flex justify-end gap-2 pt-2">
              <button type="button" disabled={busy} onClick={() => setMoveModal(null)} className={CLINIC_BTN_SECONDARY}>
                {hi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button type="submit" disabled={busy} className={CLINIC_BTN_PRIMARY}>
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                {hi ? 'दर्ज करें' : 'Record movement'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm delete medicine */}
      {deleteMedTarget && (
        <div
          className="fixed inset-0 z-[60] bg-[var(--fm-overlay)] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="del-med-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setDeleteMedTarget(null);
          }}
        >
          <div className={`${CLINIC_CARD} fm-modal-in bg-[var(--fm-surface-elevated)] w-full max-w-sm p-6 space-y-4`}>
            <h2 id="del-med-title" className="font-display text-lg font-semibold text-[var(--fm-text)]">
              {hi ? 'दवा रिकॉर्ड हटाएँ?' : 'Delete medicine record?'}
            </h2>
            <p className="text-sm text-[var(--fm-muted)]">
              {deleteMedTarget.brandName} ({deleteMedTarget.strength}) — {hi ? 'यह क्रिया पूर्ववत नहीं हो सकती।' : 'This cannot be undone.'}
            </p>
            {deleteMedError && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] text-[var(--fm-danger-fg)] p-3 flex items-start gap-2 text-sm font-medium"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{deleteMedError}</span>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button ref={deleteMedCancelRef} type="button" disabled={busy} onClick={() => setDeleteMedTarget(null)} className={CLINIC_BTN_SECONDARY}>
                {hi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button type="button" disabled={busy} onClick={() => void handleDeleteMedicine()} className={CLINIC_BTN_DANGER}>
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                {hi ? 'हटाएँ' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Confirm delete batch */}
      {deleteBatchTarget && (
        <div
          className="fixed inset-0 z-[60] bg-[var(--fm-overlay)] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="del-batch-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setDeleteBatchTarget(null);
          }}
        >
          <div className={`${CLINIC_CARD} fm-modal-in bg-[var(--fm-surface-elevated)] w-full max-w-sm p-6 space-y-4`}>
            <h2 id="del-batch-title" className="font-display text-lg font-semibold text-[var(--fm-text)]">
              {hi ? 'बैच हटाएँ?' : 'Delete batch?'}
            </h2>
            <p className="text-sm text-[var(--fm-muted)]">
              Batch {deleteBatchTarget.batchNumber} ({deleteBatchTarget.quantity} units) — {hi ? 'दवा का कुल स्टॉक तदनुसार घट जाएगा।' : 'Medicine total quantity will be adjusted automatically.'}
            </p>
            {deleteBatchError && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] text-[var(--fm-danger-fg)] p-3 flex items-start gap-2 text-sm font-medium"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{deleteBatchError}</span>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button ref={deleteBatchCancelRef} type="button" disabled={busy} onClick={() => setDeleteBatchTarget(null)} className={CLINIC_BTN_SECONDARY}>
                {hi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button type="button" disabled={busy} onClick={() => void handleDeleteBatch()} className={CLINIC_BTN_DANGER}>
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                {hi ? 'हटाएँ' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
