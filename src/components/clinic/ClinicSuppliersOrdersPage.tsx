import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  AlertTriangle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  Edit3,
  Loader2,
  PackageCheck,
  Plus,
  Search,
  Send,
  Trash2,
  Truck,
  X,
} from 'lucide-react';
import { computeClinicOrderAggregates } from '../../lib/clinicStore';
import { classifyClinicError, type UseClinicStoreResult } from '../../hooks/useClinicStore';
import type {
  ClinicDisputeStatus,
  ClinicRequirement,
  ClinicSupplierOrder,
  ClinicSupplierOrderLineItem,
  ClinicSupplierOrderStatus,
  ClinicUnit,
} from '../../types/clinic';
import type { Language } from '../../types/fairmeds';
import {
  CLINIC_ORDER_STATUS_LABELS,
  CLINIC_UNIT_LABELS,
  formatInr,
  formatShortTimestamp,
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

interface ClinicSuppliersOrdersPageProps {
  lang: Language;
  clinic: UseClinicStoreResult;
  prefillRequirement?: ClinicRequirement | null;
  onClearPrefill?: () => void;
}

interface DraftLine {
  medicineId: string;
  medicineName: string;
  strength: string;
  unit: ClinicUnit;
  orderedQty: string;
  unitCost: string;
}

const UNIT_OPTIONS: ClinicUnit[] = ['strip', 'bottle', 'vial', 'ampoule', 'sachet', 'box', 'pack', 'unit'];

function generatePoNumber(): string {
  const now = new Date();
  const y = String(now.getFullYear()).slice(-2);
  const m = String(now.getMonth() + 1).padStart(2, '0');
  const d = String(now.getDate()).padStart(2, '0');
  const rand = String(Math.floor(100 + Math.random() * 900));
  return `CLN-${y}${m}${d}-${rand}`;
}

export const ClinicSuppliersOrdersPage: React.FC<ClinicSuppliersOrdersPageProps> = ({
  lang,
  clinic,
  prefillRequirement,
  onClearPrefill,
}) => {
  const hi = lang === 'hi';
  const canManageOrders = clinic.isOwner || clinic.hasPermission('manage_orders');

  const [tab, setTab] = useState<'orders' | 'suppliers'>('orders');
  const [statusFilter, setStatusFilter] = useState<'all' | ClinicSupplierOrderStatus>('all');
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'warn' | 'err'; msg: string } | null>(null);
  const [busy, setBusy] = useState(false);

  // Refs for mobile detail scroll & modal focus restoration
  const listTopRef = useRef<HTMLDivElement>(null);
  const detailPanelRef = useRef<HTMLElement>(null);
  const lastFocusedRef = useRef<HTMLElement | null>(null);
  const createCloseRef = useRef<HTMLButtonElement>(null);
  const receiveCloseRef = useRef<HTMLButtonElement>(null);
  const editLineCloseRef = useRef<HTMLButtonElement>(null);
  const disputeCloseRef = useRef<HTMLButtonElement>(null);
  const deleteDraftCancelRef = useRef<HTMLButtonElement>(null);

  // Selected order drawer & line items
  const [selectedOrderId, setSelectedOrderId] = useState<string | null>(null);
  const selectedOrder = useMemo(
    () => clinic.supplierOrders.find((o) => o.id === selectedOrderId) ?? null,
    [clinic.supplierOrders, selectedOrderId]
  );
  const [orderLines, setOrderLines] = useState<ClinicSupplierOrderLineItem[]>([]);
  const [linesLoading, setLinesLoading] = useState(false);

  // Create PO modal
  const [createOpen, setCreateOpen] = useState(false);
  const [createError, setCreateError] = useState<string | null>(null);
  const [poSupplierId, setPoSupplierId] = useState('');
  const [poNumber, setPoNumber] = useState(generatePoNumber());
  const [poExpectedDate, setPoExpectedDate] = useState('');
  const [poNotes, setPoNotes] = useState('');
  const [poReqIds, setPoReqIds] = useState<string[]>([]);
  const [draftLines, setDraftLines] = useState<DraftLine[]>([
    { medicineId: '', medicineName: '', strength: '', unit: 'strip', orderedQty: '10', unitCost: '' },
  ]);

  // Receive Delivery modal
  const [receiveOpen, setReceiveOpen] = useState(false);
  const [receiveError, setReceiveError] = useState<string | null>(null);
  const [receiveDeltas, setReceiveDeltas] = useState<Record<string, string>>({});
  const [receiveInvoice, setReceiveInvoice] = useState('');
  const [receiveNotes, setReceiveNotes] = useState('');

  // Edit pre-receipt line modal
  const [editLine, setEditLine] = useState<ClinicSupplierOrderLineItem | null>(null);
  const [editLineError, setEditLineError] = useState<string | null>(null);
  const [editLineQty, setEditLineQty] = useState('');
  const [editLineCost, setEditLineCost] = useState('');

  // Dispute modal
  const [disputeOpen, setDisputeOpen] = useState(false);
  const [disputeError, setDisputeError] = useState<string | null>(null);
  const [disputeStatus, setDisputeStatus] = useState<ClinicDisputeStatus>('open');
  const [disputeReason, setDisputeReason] = useState('');
  const [disputeNotes, setDisputeNotes] = useState('');

  // Delete draft confirmation
  const [deleteDraftTarget, setDeleteDraftTarget] = useState<ClinicSupplierOrder | null>(null);
  const [deleteDraftError, setDeleteDraftError] = useState<string | null>(null);

  const anyModalOpen =
    createOpen || receiveOpen || Boolean(editLine) || disputeOpen || Boolean(deleteDraftTarget);

  useEffect(() => {
    if (!anyModalOpen) {
      if (lastFocusedRef.current) {
        const el = lastFocusedRef.current;
        lastFocusedRef.current = null;
        requestAnimationFrame(() => el.focus?.());
      }
      return;
    }
    if (createOpen) requestAnimationFrame(() => createCloseRef.current?.focus());
    else if (receiveOpen) requestAnimationFrame(() => receiveCloseRef.current?.focus());
    else if (editLine) requestAnimationFrame(() => editLineCloseRef.current?.focus());
    else if (disputeOpen) requestAnimationFrame(() => disputeCloseRef.current?.focus());
    else if (deleteDraftTarget) requestAnimationFrame(() => deleteDraftCancelRef.current?.focus());
  }, [anyModalOpen, createOpen, receiveOpen, editLine, disputeOpen, deleteDraftTarget]);

  useEffect(() => {
    if (!anyModalOpen) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape' || busy) return;
      if (createOpen) setCreateOpen(false);
      else if (receiveOpen) setReceiveOpen(false);
      else if (editLine) setEditLine(null);
      else if (disputeOpen) setDisputeOpen(false);
      else if (deleteDraftTarget) setDeleteDraftTarget(null);
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [anyModalOpen, busy, createOpen, receiveOpen, editLine, disputeOpen, deleteDraftTarget]);

  const selectOrder = (orderId: string) => {
    setSelectedOrderId(orderId);
    if (typeof window !== 'undefined' && window.innerWidth < 1280) {
      requestAnimationFrame(() => {
        detailPanelRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' });
      });
    }
  };

  const rememberFocus = () => {
    lastFocusedRef.current = document.activeElement instanceof HTMLElement ? document.activeElement : null;
  };

  // Load line items when selecting an order
  useEffect(() => {
    if (!selectedOrderId) {
      setOrderLines([]);
      return;
    }
    let active = true;
    setLinesLoading(true);
    clinic
      .getSupplierOrderLineItems(selectedOrderId)
      .then((lines) => {
        if (active) setOrderLines(lines);
      })
      .catch((err) => {
        if (active) setFeedback({ type: 'err', msg: classifyClinicError(err).message });
      })
      .finally(() => {
        if (active) setLinesLoading(false);
      });
    return () => {
      active = false;
    };
  }, [selectedOrderId]); // eslint-disable-line react-hooks/exhaustive-deps

  // Handle prefill from an approved requirement
  useEffect(() => {
    if (!prefillRequirement) return;
    setTab('orders');
    setPoSupplierId(clinic.suppliers[0]?.id || '');
    setPoNumber(generatePoNumber());
    setPoExpectedDate(prefillRequirement.requiredByDate || '');
    setPoNotes(`Linked to requisition for ${prefillRequirement.department}`);
    setPoReqIds([prefillRequirement.id]);
    setDraftLines([
      {
        medicineId: prefillRequirement.medicineId || '',
        medicineName: prefillRequirement.medicineName,
        strength: prefillRequirement.strength || '',
        unit: prefillRequirement.unit,
        orderedQty: String(prefillRequirement.approvedQty ?? prefillRequirement.requestedQty),
        unitCost: '',
      },
    ]);
    setCreateOpen(true);
    onClearPrefill?.();
  }, [prefillRequirement, clinic.suppliers, onClearPrefill]);

  const approvedReqs = useMemo(
    () => clinic.requirements.filter((r) => r.status === 'approved'),
    [clinic.requirements]
  );

  const filteredOrders = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clinic.supplierOrders.filter((o) => {
      if (statusFilter !== 'all' && o.status !== statusFilter) return false;
      if (!q) return true;
      return (
        o.orderNumber.toLowerCase().includes(q) ||
        o.supplierName.toLowerCase().includes(q) ||
        o.itemsSummary.toLowerCase().includes(q)
      );
    });
  }, [clinic.supplierOrders, statusFilter, search]);

  const filteredSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clinic.suppliers.filter(
      (s) => !q || s.name.toLowerCase().includes(q) || s.city.toLowerCase().includes(q)
    );
  }, [clinic.suppliers, search]);

  const openCreatePo = (supplierId?: string) => {
    rememberFocus();
    setCreateError(null);
    setPoSupplierId(supplierId || clinic.suppliers[0]?.id || '');
    setPoNumber(generatePoNumber());
    setPoExpectedDate('');
    setPoNotes('');
    setPoReqIds([]);
    setDraftLines([
      { medicineId: '', medicineName: '', strength: '', unit: 'strip', orderedQty: '10', unitCost: '' },
    ]);
    setFeedback(null);
    setCreateOpen(true);
  };

  const handleCreatePo = async (status: 'draft' | 'ordered') => {
    const supplier = clinic.suppliers.find((s) => s.id === poSupplierId);
    if (!supplier) {
      setCreateError(
        hi
          ? 'कृपया एक सत्यापित आपूर्तिकर्ता चुनें।'
          : 'Select a verified supplier from the directory first.'
      );
      return;
    }

    const cleanedLines = draftLines
      .filter((l) => l.medicineName.trim().length > 0)
      .map((l) => ({
        ...(l.medicineId ? { medicineId: l.medicineId } : {}),
        medicineName: l.medicineName.trim(),
        ...(l.strength.trim() ? { strength: l.strength.trim() } : {}),
        unit: l.unit,
        orderedQty: Math.max(1, Number(l.orderedQty) || 0),
        ...(l.unitCost.trim() ? { unitCost: Number(l.unitCost) } : {}),
      }));

    if (cleanedLines.length === 0) {
      setCreateError(hi ? 'कम से कम एक दवा लाइन जोड़ें।' : 'Add at least one medicine line item.');
      return;
    }

    const itemsSummary = cleanedLines
      .map((l) => `${l.medicineName} ×${l.orderedQty}`)
      .join(', ')
      .slice(0, 235);

    setBusy(true);
    setCreateError(null);
    setFeedback(null);
    try {
      const created = await clinic.createSupplierOrder({
        supplierId: supplier.id,
        supplierName: supplier.name,
        orderNumber: poNumber.trim(),
        itemsSummary,
        requirementIds: poReqIds,
        expectedDeliveryDate: poExpectedDate.trim() || undefined,
        notes: poNotes.trim() || undefined,
        status,
        lineItems: cleanedLines,
      });

      // Optionally mark linked approved requirements as ordered and report partial failures honestly
      let failedLinks = 0;
      let linkedCount = 0;
      if (status === 'ordered' && poReqIds.length > 0) {
        const results = await Promise.allSettled(
          poReqIds.map((reqId) =>
            clinic.progressRequirement(reqId, {
              status: 'ordered',
              linkedOrderId: created.order.id,
            })
          )
        );
        linkedCount = results.filter((r) => r.status === 'fulfilled').length;
        failedLinks = results.length - linkedCount;
      }

      setCreateOpen(false);
      setSelectedOrderId(created.order.id);
      setOrderLines(created.lineItems);
      if (failedLinks > 0) {
        setFeedback({
          type: 'warn',
          msg: hi
            ? `पीओ ${created.order.orderNumber} जारी हुआ, लेकिन ${poReqIds.length} में से ${failedLinks} जुड़ी हुई माँगें अपडेट नहीं हो सकीं (${linkedCount} सफल)। कृपया उन्हें माँग पृष्ठ से जाँचें।`
            : `Purchase order ${created.order.orderNumber} was placed, but ${failedLinks} of ${poReqIds.length} linked requirement(s) could not be marked ordered (${linkedCount} succeeded). Check Requirements to update them manually.`,
        });
      } else {
        setFeedback({
          type: 'ok',
          msg:
            status === 'ordered'
              ? hi
                ? `पीओ ${created.order.orderNumber} जारी किया गया।`
                : `Purchase order ${created.order.orderNumber} placed.`
              : hi
              ? `ड्राफ्ट पीओ ${created.order.orderNumber} सहेजा गया।`
              : `Draft purchase order ${created.order.orderNumber} saved.`,
        });
      }
    } catch (err) {
      setCreateError(classifyClinicError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const handleSubmitDraftOrder = async (order: ClinicSupplierOrder) => {
    setBusy(true);
    setFeedback(null);
    try {
      await clinic.updateSupplierOrderPreReceipt(order.id, { status: 'ordered' });
      setFeedback({ type: 'ok', msg: hi ? 'ऑर्डर जारी कर दिया गया।' : 'Order submitted.' });
    } catch (err) {
      setFeedback({ type: 'err', msg: classifyClinicError(err).message });
    } finally {
      setBusy(false);
    }
  };

  const handleCancelOrder = async (order: ClinicSupplierOrder) => {
    setBusy(true);
    setFeedback(null);
    try {
      await clinic.updateSupplierOrderPreReceipt(order.id, { status: 'cancelled' });
      setFeedback({ type: 'ok', msg: hi ? 'ऑर्डर रद्द कर दिया गया।' : 'Order cancelled.' });
    } catch (err) {
      setFeedback({ type: 'err', msg: classifyClinicError(err).message });
    } finally {
      setBusy(false);
    }
  };

  const openReceiveModal = () => {
    rememberFocus();
    const initial: Record<string, string> = {};
    for (const l of orderLines) {
      initial[l.id] = '0';
    }
    setReceiveDeltas(initial);
    setReceiveInvoice(selectedOrder?.invoiceNumber || '');
    setReceiveNotes('');
    setReceiveError(null);
    setReceiveOpen(true);
  };

  const handleConfirmReceive = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    const receipts = orderLines
      .map((l) => ({
        lineItemId: l.id,
        receivedDeltaQty: Number(receiveDeltas[l.id] || 0),
      }))
      .filter((r) => Number.isFinite(r.receivedDeltaQty) && r.receivedDeltaQty > 0);

    if (receipts.length === 0) {
      setReceiveError(
        hi
          ? 'कम से कम एक लाइन में प्राप्त मात्रा (> 0) दर्ज करें।'
          : 'Enter a received quantity (> 0) for at least one line item.'
      );
      return;
    }

    setBusy(true);
    setReceiveError(null);
    setFeedback(null);
    try {
      const res = await clinic.receiveSupplierOrderLines(selectedOrder.id, receipts, {
        invoiceNumber: receiveInvoice.trim() || undefined,
        notes: receiveNotes.trim() || undefined,
      });
      setOrderLines(res.lineItems);
      setReceiveOpen(false);
      setFeedback({
        type: 'ok',
        msg:
          res.order.status === 'delivered'
            ? hi
              ? 'ऑर्डर पूरी तरह प्राप्त चिह्नित हो गया।'
              : 'Order fully delivered and recorded.'
            : hi
            ? 'आंशिक डिलीवरी सफलतापूर्वक दर्ज हुई।'
            : 'Partial delivery receipt recorded.',
      });
    } catch (err) {
      setReceiveError(classifyClinicError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const handleSavePreReceiptLine = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder || !editLine) return;
    setBusy(true);
    setEditLineError(null);
    setFeedback(null);
    try {
      const res = await clinic.updateSupplierOrderLinePreReceipt(selectedOrder.id, editLine.id, {
        orderedQty: Math.max(1, Number(editLineQty)),
        unitCost: editLineCost.trim() ? Number(editLineCost) : null,
      });
      setOrderLines(res.lineItems);
      setEditLine(null);
      setFeedback({ type: 'ok', msg: hi ? 'ऑर्डर लाइन अद्यतन हो गई।' : 'Order line updated.' });
    } catch (err) {
      setEditLineError(classifyClinicError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const handleSaveDispute = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!selectedOrder) return;
    setBusy(true);
    setDisputeError(null);
    setFeedback(null);
    try {
      const nextStatus: 'disputed' | 'ordered' | 'partially_received' =
        disputeStatus === 'resolved' || disputeStatus === 'none'
          ? selectedOrder.totalReceivedQty > 0
            ? 'partially_received'
            : 'ordered'
          : 'disputed';
      await clinic.updateSupplierOrderDispute(selectedOrder.id, {
        status: nextStatus,
        disputeStatus,
        disputeReason: disputeReason.trim(),
        disputeNotes: disputeNotes.trim(),
      });
      setDisputeOpen(false);
      setFeedback({ type: 'ok', msg: hi ? 'विवाद स्थिति सहेजी गई।' : 'Dispute status updated.' });
    } catch (err) {
      setDisputeError(classifyClinicError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const handleDeleteDraft = async () => {
    if (!deleteDraftTarget) return;
    setBusy(true);
    setDeleteDraftError(null);
    try {
      await clinic.deleteDraftSupplierOrder(deleteDraftTarget.id);
      if (selectedOrderId === deleteDraftTarget.id) setSelectedOrderId(null);
      setDeleteDraftTarget(null);
      setFeedback({ type: 'ok', msg: hi ? 'ड्राफ्ट ऑर्डर हटाया गया।' : 'Draft order deleted.' });
    } catch (err) {
      setDeleteDraftError(classifyClinicError(err).message);
    } finally {
      setBusy(false);
    }
  };

  const previewAggregates = useMemo(
    () =>
      computeClinicOrderAggregates(
        draftLines
          .filter((l) => l.medicineName.trim())
          .map((l) => ({
            orderedQty: Math.max(0, Number(l.orderedQty) || 0),
            receivedQty: 0,
            ...(l.unitCost.trim() && Number.isFinite(Number(l.unitCost))
              ? { unitCost: Number(l.unitCost) }
              : {}),
          }))
      ),
    [draftLines]
  );

  const orderTone = (status: ClinicSupplierOrderStatus) => {
    if (status === 'delivered') return 'sage';
    if (status === 'partially_received') return 'amber';
    if (status === 'disputed' || status === 'cancelled') return 'danger';
    if (status === 'ordered') return 'gold';
    return 'neutral';
  };

  return (
    <div className="space-y-6 fm-enter">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className={CLINIC_SECTION_HEADING}>
            {hi ? 'आपूर्तिकर्ता व ऑर्डर' : 'Suppliers & orders'}
          </h1>
          <p className="text-sm text-[var(--fm-muted)] mt-1">
            {hi
              ? 'सत्यापित सार्वजनिक आपूर्तिकर्ता देखें, खरीद ऑर्डर बनाएँ, और आंशिक/पूर्ण डिलीवरी दर्ज करें।'
              : 'Browse verified public suppliers, raise purchase orders, and record partial or full receipts.'}
          </p>
        </div>
        {canManageOrders && (
          <button type="button" onClick={() => openCreatePo()} className={CLINIC_BTN_PRIMARY}>
            <Plus className="w-4 h-4" />
            {hi ? 'नया खरीद ऑर्डर' : 'New purchase order'}
          </button>
        )}
      </div>

      {feedback && (
        <div
          role={feedback.type === 'err' ? 'alert' : 'status'}
          className={`rounded-xl border p-3.5 flex items-center gap-2.5 text-sm font-medium ${
            feedback.type === 'err'
              ? 'border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] text-[var(--fm-danger-fg)]'
              : feedback.type === 'warn'
              ? 'border-[var(--fm-warn-border)] bg-[var(--fm-warn-bg)] text-[var(--fm-warn-fg)]'
              : 'border-[var(--fm-success-border)] bg-[var(--fm-success-bg)] text-[var(--fm-success-fg)]'
          }`}
        >
          {feedback.type === 'err' ? (
            <AlertCircle className="w-4 h-4 shrink-0" />
          ) : feedback.type === 'warn' ? (
            <AlertTriangle className="w-4 h-4 shrink-0" />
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
          onClick={() => setTab('orders')}
          className={`inline-flex items-center gap-2 px-3 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
            tab === 'orders'
              ? 'border-[var(--fm-accent)] text-[var(--fm-text)]'
              : 'border-transparent text-[var(--fm-muted)] hover:text-[var(--fm-text)]'
          }`}
        >
          <Truck className="w-4 h-4" />
          {hi ? 'खरीद ऑर्डर' : 'Purchase orders'} ({clinic.supplierOrders.length})
        </button>
        <button
          type="button"
          onClick={() => setTab('suppliers')}
          className={`inline-flex items-center gap-2 px-3 py-2.5 text-sm font-medium border-b-2 transition-colors cursor-pointer ${
            tab === 'suppliers'
              ? 'border-[var(--fm-accent)] text-[var(--fm-text)]'
              : 'border-transparent text-[var(--fm-muted)] hover:text-[var(--fm-text)]'
          }`}
        >
          <Building2 className="w-4 h-4" />
          {hi ? 'सत्यापित आपूर्तिकर्ता' : 'Verified suppliers'} ({clinic.suppliers.length})
        </button>
      </div>

      {/* Search & filters */}
      <div ref={listTopRef} className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        {tab === 'orders' ? (
          <div className="flex flex-wrap gap-1.5">
            {(['all', 'draft', 'ordered', 'partially_received', 'delivered', 'disputed', 'cancelled'] as const).map((st) => (
              <button
                key={st}
                type="button"
                aria-pressed={statusFilter === st}
                onClick={() => setStatusFilter(st)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-medium cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fm-accent)] ${
                  statusFilter === st
                    ? 'bg-[var(--fm-primary-bg)] hover:bg-[var(--fm-primary-hover)] text-[var(--fm-primary-fg)]'
                    : 'border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] text-[var(--fm-text-soft)] hover:bg-[var(--fm-hover)]'
                }`}
              >
                {st === 'all' ? (hi ? 'सभी' : 'All') : CLINIC_ORDER_STATUS_LABELS[st][lang]}
              </button>
            ))}
          </div>
        ) : (
          <p className="text-xs text-[var(--fm-muted)]">
            {hi
              ? 'साझा सार्वजनिक आपूर्तिकर्ता निर्देशिका (केवल पढ़ने हेतु)'
              : 'Shared public supplier directory (read-only)'}
          </p>
        )}

        <div className="relative sm:w-64">
          <Search className="w-4 h-4 text-[var(--fm-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            aria-label={hi ? 'खोजें' : 'Search orders or suppliers'}
            placeholder={hi ? 'खोजें…' : 'Search…'}
            className={`${CLINIC_INPUT} pl-9`}
          />
        </div>
      </div>

      {tab === 'orders' && (
        <div className="grid grid-cols-1 xl:grid-cols-[1fr_420px] gap-5 items-start">
          <div className={`${CLINIC_CARD} overflow-hidden`}>
            {filteredOrders.length === 0 ? (
              <div className="py-12 px-4 text-center space-y-2">
                <Truck className="w-8 h-8 text-[var(--fm-muted)] mx-auto" />
                <p className="text-sm font-medium text-[var(--fm-text)]">
                  {hi ? 'अभी कोई खरीद ऑर्डर नहीं है' : 'No supplier orders yet'}
                </p>
                <p className="text-xs text-[var(--fm-muted)]">
                  {clinic.suppliers.length === 0
                    ? hi
                      ? 'ऑर्डर बनाने के लिए पहले सार्वजनिक आपूर्तिकर्ता निर्देशिका में सत्यापित आपूर्तिकर्ता उपलब्ध होने चाहिए।'
                      : 'Verified public suppliers must be available in the directory before placing a purchase order.'
                    : hi
                    ? 'अपना पहला पीओ बनाने के लिए "नया खरीद ऑर्डर" चुनें।'
                    : 'Click "New purchase order" to draft or place your first PO.'}
                </p>
              </div>
            ) : (
              <div className="overflow-x-auto">
                <table className="w-full border-collapse">
                  <thead>
                    <tr className="bg-[var(--fm-surface-alt)]">
                      <th className={CLINIC_TABLE_TH}>{hi ? 'पीओ / आपूर्तिकर्ता' : 'PO & supplier'}</th>
                      <th className={CLINIC_TABLE_TH}>{hi ? 'प्राप्ति प्रगति' : 'Received'}</th>
                      <th className={CLINIC_TABLE_TH}>{hi ? 'राशि' : 'Amount'}</th>
                      <th className={CLINIC_TABLE_TH}>{hi ? 'स्थिति' : 'Status'}</th>
                    </tr>
                  </thead>
                  <tbody>
                    {filteredOrders.map((o) => {
                      const selected = selectedOrderId === o.id;
                      return (
                        <tr
                          key={o.id}
                          tabIndex={0}
                          aria-selected={selected}
                          onClick={() => selectOrder(o.id)}
                          onKeyDown={(e) => {
                            if (e.key === 'Enter' || e.key === ' ') {
                              e.preventDefault();
                              selectOrder(o.id);
                            }
                          }}
                          className={`cursor-pointer transition-colors focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--fm-accent)] ${
                            selected
                              ? 'bg-[var(--fm-surface-alt)] shadow-[inset_3px_0_0_var(--fm-accent)]'
                              : 'hover:bg-[var(--fm-hover)]'
                          }`}
                        >
                          <td className={CLINIC_TABLE_TD}>
                            <p className="font-mono text-xs font-semibold text-[var(--fm-text)]">
                              {o.orderNumber}
                            </p>
                            <p className="text-sm text-[var(--fm-text)]">{o.supplierName}</p>
                            <p className="text-xs text-[var(--fm-muted)] truncate max-w-[240px]">
                              {o.itemsSummary}
                            </p>
                          </td>
                          <td className={`${CLINIC_TABLE_TD} tabular-nums whitespace-nowrap text-xs`}>
                            <p className="font-semibold text-[var(--fm-text)]">
                              {o.totalReceivedQty} / {o.totalOrderedQty}
                            </p>
                            <p className="text-[var(--fm-muted)]">
                              {o.lineItemCount} {hi ? 'लाइनें' : 'line(s)'}
                            </p>
                          </td>
                          <td className={`${CLINIC_TABLE_TD} tabular-nums text-xs`}>
                            {formatInr(o.totalAmount)}
                          </td>
                          <td className={CLINIC_TABLE_TD}>
                            <span className={`inline-flex px-2 py-0.5 rounded-md text-xs font-medium ${statusChipClass(orderTone(o.status))}`}>
                              {CLINIC_ORDER_STATUS_LABELS[o.status][lang]}
                            </span>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            )}
          </div>

          {/* Order Detail Drawer */}
          <aside ref={detailPanelRef} className={`${CLINIC_CARD} p-5 space-y-4 scroll-mt-20`}>
            {!selectedOrder ? (
              <div className="py-10 text-center space-y-1">
                <p className="text-sm font-medium text-[var(--fm-text)]">
                  {hi ? 'ऑर्डर विवरण देखने के लिए चुनें' : 'Select an order'}
                </p>
                <p className="text-xs text-[var(--fm-muted)]">
                  {hi
                    ? 'लाइन आइटम, आंशिक डिलीवरी प्राप्ति और विवाद प्रबंधन यहाँ दिखेगा।'
                    : 'Inspect line items, record partial receipts, and manage disputes here.'}
                </p>
              </div>
            ) : (
              <>
                <button
                  type="button"
                  onClick={() => {
                    setSelectedOrderId(null);
                    requestAnimationFrame(() => listTopRef.current?.scrollIntoView({ behavior: 'smooth', block: 'start' }));
                  }}
                  className="xl:hidden inline-flex items-center gap-1.5 text-xs font-medium text-[var(--fm-accent)] hover:underline min-h-[36px] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fm-accent)] rounded-md"
                >
                  <ArrowLeft className="w-3.5 h-3.5" />
                  {hi ? 'ऑर्डर सूची पर लौटें' : 'Back to orders'}
                </button>
                <div className="flex items-start justify-between gap-2 pb-3 border-b border-[var(--fm-border)]">
                  <div>
                    <p className="font-mono text-xs font-semibold text-[var(--fm-muted)]">
                      {selectedOrder.orderNumber}
                    </p>
                    <h2 className="font-display text-lg font-semibold text-[var(--fm-text)]">
                      {selectedOrder.supplierName}
                    </h2>
                    <p className="text-xs text-[var(--fm-muted)]">
                      {formatShortTimestamp(selectedOrder.createdAt, lang)}
                      {selectedOrder.invoiceNumber ? ` · Inv ${selectedOrder.invoiceNumber}` : ''}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => setSelectedOrderId(null)}
                    aria-label={hi ? 'ऑर्डर विवरण बंद करें' : 'Close order details'}
                    className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg hover:bg-[var(--fm-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fm-accent)]"
                  >
                    <X className="w-4 h-4" />
                  </button>
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  <span className={`px-2 py-0.5 rounded-md text-xs font-medium ${statusChipClass(orderTone(selectedOrder.status))}`}>
                    {CLINIC_ORDER_STATUS_LABELS[selectedOrder.status][lang]}
                  </span>
                  <span className="text-xs text-[var(--fm-muted)] tabular-nums">
                    {selectedOrder.totalReceivedQty} / {selectedOrder.totalOrderedQty} {hi ? 'प्राप्त' : 'received'}
                  </span>
                  {selectedOrder.totalAmount !== undefined && (
                    <span className="text-xs font-semibold text-[var(--fm-text)] tabular-nums ml-auto">
                      {formatInr(selectedOrder.totalAmount)}
                    </span>
                  )}
                </div>

                {selectedOrder.disputeStatus && selectedOrder.disputeStatus !== 'none' && (
                  <div className="rounded-xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] text-[var(--fm-danger-fg)] p-3 text-xs space-y-0.5">
                    <p className="font-semibold">
                      {hi ? 'विवाद स्थिति' : 'Dispute'}: {selectedOrder.disputeStatus}
                    </p>
                    {selectedOrder.disputeReason && <p>{selectedOrder.disputeReason}</p>}
                    {selectedOrder.disputeNotes && (
                      <p className="opacity-90">{selectedOrder.disputeNotes}</p>
                    )}
                  </div>
                )}

                {canManageOrders && (
                  <div className="flex flex-wrap gap-2">
                    {selectedOrder.status === 'draft' && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleSubmitDraftOrder(selectedOrder)}
                        className={`${CLINIC_BTN_PRIMARY} min-h-[36px] text-xs`}
                      >
                        <Send className="w-3.5 h-3.5" />
                        {hi ? 'ऑर्डर जारी करें' : 'Place order'}
                      </button>
                    )}
                    {['ordered', 'partially_received', 'disputed'].includes(selectedOrder.status) && (
                      <button
                        type="button"
                        onClick={openReceiveModal}
                        className={`${CLINIC_BTN_PRIMARY} min-h-[36px] text-xs`}
                      >
                        <PackageCheck className="w-3.5 h-3.5" />
                        {hi ? 'डिलीवरी प्राप्त करें' : 'Receive stock'}
                      </button>
                    )}
                    {['ordered', 'partially_received', 'disputed'].includes(selectedOrder.status) && (
                      <button
                        type="button"
                        onClick={() => {
                          rememberFocus();
                          setDisputeError(null);
                          setDisputeStatus(selectedOrder.disputeStatus === 'open' ? 'under_review' : 'open');
                          setDisputeReason(selectedOrder.disputeReason || '');
                          setDisputeNotes(selectedOrder.disputeNotes || '');
                          setDisputeOpen(true);
                        }}
                        className={`${CLINIC_BTN_SECONDARY} min-h-[36px] text-xs`}
                      >
                        <AlertTriangle className="w-3.5 h-3.5 text-[var(--fm-warn-fg)]" />
                        {hi ? 'विवाद / नोट' : 'Dispute'}
                      </button>
                    )}
                    {['draft', 'ordered'].includes(selectedOrder.status) && (
                      <button
                        type="button"
                        disabled={busy}
                        onClick={() => void handleCancelOrder(selectedOrder)}
                        className={`${CLINIC_BTN_DANGER} min-h-[36px] text-xs`}
                      >
                        {hi ? 'रद्द' : 'Cancel'}
                      </button>
                    )}
                    {clinic.isOwner && selectedOrder.status === 'draft' && (
                      <button
                        type="button"
                        onClick={() => {
                          rememberFocus();
                          setDeleteDraftError(null);
                          setDeleteDraftTarget(selectedOrder);
                        }}
                        className={`${CLINIC_BTN_DANGER} min-h-[36px] px-2.5 text-xs`}
                        aria-label={hi ? 'ड्राफ्ट ऑर्डर हटाएँ' : 'Delete draft order'}
                        title={hi ? 'ड्राफ्ट हटाएँ' : 'Delete draft'}
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                      </button>
                    )}
                  </div>
                )}

                {/* Line items */}
                <div className="space-y-2 pt-2 border-t border-[var(--fm-border)]">
                  <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--fm-muted)]">
                    {hi ? 'ऑर्डर लाइन आइटम' : 'Line items'} ({orderLines.length})
                  </h3>
                  {linesLoading ? (
                    <div className="py-6 flex justify-center">
                      <Loader2 className="w-5 h-5 animate-spin text-[var(--fm-muted)]" />
                    </div>
                  ) : orderLines.length === 0 ? (
                    <p className="text-xs text-[var(--fm-muted)] py-3">
                      {hi ? 'कोई लाइन आइटम नहीं मिला।' : 'No line items found for this order.'}
                    </p>
                  ) : (
                    <ul className="space-y-2">
                      {orderLines.map((line) => {
                        const pct = Math.min(100, Math.round((line.receivedQty / Math.max(1, line.orderedQty)) * 100));
                        const canEditPre =
                          canManageOrders &&
                          ['draft', 'ordered'].includes(selectedOrder.status) &&
                          line.receivedQty === 0;
                        return (
                          <li key={line.id} className={`${CLINIC_SURFACE_SOFT} p-3 space-y-1.5`}>
                            <div className="flex items-start justify-between gap-2">
                              <div>
                                <p className="text-sm font-medium text-[var(--fm-text)]">
                                  {line.medicineName}{' '}
                                  {line.strength && (
                                    <span className="text-xs text-[var(--fm-muted)]">{line.strength}</span>
                                  )}
                                </p>
                                <p className="text-xs text-[var(--fm-muted)] tabular-nums">
                                  {line.receivedQty}/{line.orderedQty} {CLINIC_UNIT_LABELS[line.unit][lang]}
                                  {line.unitCost !== undefined ? ` · ${formatInr(line.unitCost)}/u` : ''}
                                </p>
                              </div>
                              {canEditPre && (
                                <button
                                  type="button"
                                  onClick={() => {
                                    rememberFocus();
                                    setEditLineError(null);
                                    setEditLine(line);
                                    setEditLineQty(String(line.orderedQty));
                                    setEditLineCost(line.unitCost !== undefined ? String(line.unitCost) : '');
                                  }}
                                  className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg hover:bg-[var(--fm-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fm-accent)]"
                                  aria-label={hi ? `${line.medicineName} संपादित करें` : `Edit ${line.medicineName}`}
                                  title={hi ? 'संपादित करें' : 'Edit line'}
                                >
                                  <Edit3 className="w-3.5 h-3.5" />
                                </button>
                              )}
                            </div>
                            <div
                              className="h-2 rounded-full bg-[var(--fm-chart-track)] overflow-hidden"
                              role="progressbar"
                              aria-valuenow={pct}
                              aria-valuemin={0}
                              aria-valuemax={100}
                              aria-label={hi ? `${line.medicineName} प्राप्ति प्रगति` : `${line.medicineName} receipt progress`}
                            >
                              <div
                                className="h-full bg-[var(--fm-chart-healthy)] transition-all"
                                style={{ width: `${pct}%` }}
                              />
                            </div>
                          </li>
                        );
                      })}
                    </ul>
                  )}
                </div>
              </>
            )}
          </aside>
        </div>
      )}

      {tab === 'suppliers' && (
        <div className="grid grid-cols-1 md:grid-cols-2 lg:grid-cols-3 gap-4">
          {filteredSuppliers.length === 0 ? (
            <div className={`${CLINIC_CARD} md:col-span-2 lg:col-span-3 py-12 px-4 text-center space-y-2`}>
              <Building2 className="w-8 h-8 text-[var(--fm-muted)] mx-auto" />
              <p className="text-sm font-medium text-[var(--fm-text)]">
                {hi ? 'कोई सार्वजनिक सत्यापित आपूर्तिकर्ता उपलब्ध नहीं है' : 'No verified public suppliers found'}
              </p>
              <p className="text-xs text-[var(--fm-muted)]">
                {hi
                  ? 'यह सूची लाइव Firestore /suppliers संग्रह से आती है — यहाँ कोई काल्पनिक डेटा नहीं दिखाया जाता।'
                  : 'This directory reads live public records from /suppliers — no sample suppliers are fabricated.'}
              </p>
            </div>
          ) : (
            filteredSuppliers.map((sup) => (
              <div key={sup.id} className={`${CLINIC_CARD} p-5 space-y-3 flex flex-col`}>
                <div>
                  <h3 className="text-base font-semibold text-[var(--fm-text)]">{sup.name}</h3>
                  <p className="text-xs text-[var(--fm-muted)]">{sup.city}</p>
                </div>
                <div className="flex flex-wrap gap-1.5 text-[11px]">
                  <span className={`px-2 py-0.5 rounded-md font-medium ${statusChipClass(sup.drugLicenceStatus === 'verified' ? 'sage' : 'amber')}`}>
                    DL: {sup.drugLicenceStatus}
                  </span>
                  <span className={`px-2 py-0.5 rounded-md font-medium ${statusChipClass(sup.gstStatus === 'verified' ? 'sage' : 'amber')}`}>
                    GST: {sup.gstStatus}
                  </span>
                </div>
                <div className="grid grid-cols-2 gap-2 text-xs tabular-nums pt-1 border-t border-[var(--fm-border)]">
                  <div>
                    <p className="text-[var(--fm-muted)]">{hi ? 'समय पर डिलीवरी' : 'On-time'}</p>
                    <p className="font-semibold text-[var(--fm-text)]">{Math.round(sup.onTimeRate * 100)}%</p>
                  </div>
                  <div>
                    <p className="text-[var(--fm-muted)]">{hi ? 'सटीकता' : 'Accuracy'}</p>
                    <p className="font-semibold text-[var(--fm-text)]">{Math.round(sup.accuracyRate * 100)}%</p>
                  </div>
                </div>
                {sup.businessContact && (
                  <p className="text-xs text-[var(--fm-muted)] truncate">{sup.businessContact}</p>
                )}
                {canManageOrders && (
                  <button
                    type="button"
                    onClick={() => openCreatePo(sup.id)}
                    className={`${CLINIC_BTN_SECONDARY} mt-auto min-h-[38px] text-xs`}
                  >
                    <Plus className="w-3.5 h-3.5" />
                    {hi ? 'पीओ बनाएँ' : 'Create PO'}
                  </button>
                )}
              </div>
            ))
          )}
        </div>
      )}

      {/* Create Purchase Order Modal */}
      {createOpen && (
        <div
          className="fixed inset-0 z-[60] bg-[var(--fm-overlay)] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="po-create-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setCreateOpen(false);
          }}
        >
          <div className={`${CLINIC_CARD} fm-modal-in bg-[var(--fm-surface-elevated)] w-full max-w-2xl max-h-[92vh] overflow-y-auto p-6 space-y-4`}>
            <div className="flex items-center justify-between gap-2">
              <h2 id="po-create-title" className="font-display text-lg font-semibold text-[var(--fm-text)]">
                {hi ? 'नया खरीद ऑर्डर (PO)' : 'New purchase order'}
              </h2>
              <button
                ref={createCloseRef}
                type="button"
                disabled={busy}
                onClick={() => setCreateOpen(false)}
                aria-label={hi ? 'मोडल बंद करें' : 'Close dialog'}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg hover:bg-[var(--fm-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fm-accent)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {createError && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] text-[var(--fm-danger-fg)] p-3 flex items-start gap-2 text-sm font-medium"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{createError}</span>
              </div>
            )}

            {clinic.suppliers.length === 0 ? (
              <div className="rounded-xl border border-[var(--fm-warn-border)] bg-[var(--fm-warn-bg)] p-4 text-sm font-medium text-[var(--fm-warn-fg)]">
                {hi
                  ? 'ऑर्डर बनाने के लिए कम से कम एक सत्यापित सार्वजनिक आपूर्तिकर्ता आवश्यक है।'
                  : 'At least one verified public supplier in /suppliers is required by Firestore rules to create a purchase order.'}
              </div>
            ) : (
              <>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <div>
                    <label htmlFor="po-supplier" className={CLINIC_LABEL}>{hi ? 'आपूर्तिकर्ता *' : 'Supplier *'}</label>
                    <select id="po-supplier" value={poSupplierId} onChange={(e) => setPoSupplierId(e.target.value)} className={CLINIC_INPUT}>
                      {clinic.suppliers.map((s) => (
                        <option key={s.id} value={s.id}>
                          {s.name} ({s.city})
                        </option>
                      ))}
                    </select>
                  </div>
                  <div>
                    <label htmlFor="po-number" className={CLINIC_LABEL}>{hi ? 'पीओ नंबर *' : 'PO number *'}</label>
                    <input id="po-number" type="text" value={poNumber} onChange={(e) => setPoNumber(e.target.value)} className={`${CLINIC_INPUT} font-mono`} />
                  </div>
                  <div>
                    <label htmlFor="po-expected" className={CLINIC_LABEL}>{hi ? 'अपेक्षित डिलीवरी तिथि' : 'Expected delivery'}</label>
                    <input id="po-expected" type="date" value={poExpectedDate} onChange={(e) => setPoExpectedDate(e.target.value)} className={CLINIC_INPUT} />
                  </div>
                  <div>
                    <label htmlFor="po-notes" className={CLINIC_LABEL}>{hi ? 'टिप्पणी' : 'Notes'}</label>
                    <input id="po-notes" type="text" maxLength={300} value={poNotes} onChange={(e) => setPoNotes(e.target.value)} className={CLINIC_INPUT} />
                  </div>
                </div>

                {approvedReqs.length > 0 && (
                  <div className="space-y-1.5">
                    <span className={CLINIC_LABEL}>{hi ? 'स्वीकृत माँग जोड़ें (वैकल्पिक)' : 'Link approved requirements (optional)'}</span>
                    <div className="flex flex-wrap gap-2">
                      {approvedReqs.map((r) => {
                        const checked = poReqIds.includes(r.id);
                        return (
                          <button
                            key={r.id}
                            type="button"
                            aria-pressed={checked}
                            onClick={() =>
                              setPoReqIds((prev) =>
                                checked ? prev.filter((id) => id !== r.id) : [...prev, r.id]
                              )
                            }
                            className={`min-h-[34px] px-2.5 py-1 rounded-lg text-xs border cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fm-accent)] ${
                              checked
                                ? 'border-[var(--fm-info-border)] bg-[var(--fm-info-bg)] text-[var(--fm-info-fg)] font-semibold'
                                : 'border-[var(--fm-border-strong)] bg-[var(--fm-surface)] text-[var(--fm-text-soft)] hover:bg-[var(--fm-hover)]'
                            }`}
                          >
                            {r.medicineName} ({r.approvedQty ?? r.requestedQty})
                          </button>
                        );
                      })}
                    </div>
                  </div>
                )}

                <div className="space-y-2.5 pt-2 border-t border-[var(--fm-border)]">
                  <div className="flex items-center justify-between">
                    <h3 className="text-xs font-semibold uppercase tracking-wider text-[var(--fm-muted)]">
                      {hi ? 'लाइन आइटम' : 'Line items'}
                    </h3>
                    <button
                      type="button"
                      onClick={() =>
                        setDraftLines((prev) => [
                          ...prev,
                          { medicineId: '', medicineName: '', strength: '', unit: 'strip', orderedQty: '10', unitCost: '' },
                        ])
                      }
                      className="min-h-[34px] px-2 text-xs font-semibold text-[var(--fm-accent)] hover:underline cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fm-accent)]"
                    >
                      + {hi ? 'लाइन जोड़ें' : 'Add line'}
                    </button>
                  </div>

                  {draftLines.map((line, idx) => (
                    <div key={idx} className={`${CLINIC_SURFACE_SOFT} p-3 space-y-2.5`}>
                      <div className="grid grid-cols-1 sm:grid-cols-12 gap-2.5 items-end">
                        <div className="sm:col-span-5">
                          <label htmlFor={`po-line-med-${idx}`} className={CLINIC_LABEL}>
                            {hi ? 'दवा *' : 'Medicine *'}
                          </label>
                          <input
                            id={`po-line-med-${idx}`}
                            type="text"
                            value={line.medicineName}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDraftLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, medicineName: val } : l))
                              );
                            }}
                            placeholder={hi ? 'ब्रांड नाम' : 'Brand name'}
                            className={CLINIC_INPUT}
                          />
                        </div>
                        <div className="sm:col-span-3">
                          <label htmlFor={`po-line-strength-${idx}`} className={CLINIC_LABEL}>
                            {hi ? 'स्ट्रेंथ' : 'Strength'}
                          </label>
                          <input
                            id={`po-line-strength-${idx}`}
                            type="text"
                            value={line.strength}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDraftLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, strength: val } : l))
                              );
                            }}
                            placeholder="500 mg"
                            className={CLINIC_INPUT}
                          />
                        </div>
                        <div className="sm:col-span-4">
                          <label htmlFor={`po-line-unit-${idx}`} className={CLINIC_LABEL}>
                            {hi ? 'इकाई' : 'Unit'}
                          </label>
                          <select
                            id={`po-line-unit-${idx}`}
                            value={line.unit}
                            onChange={(e) => {
                              const val = e.target.value as ClinicUnit;
                              setDraftLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, unit: val } : l))
                              );
                            }}
                            className={CLINIC_INPUT}
                          >
                            {UNIT_OPTIONS.map((u) => (
                              <option key={u} value={u}>
                                {CLINIC_UNIT_LABELS[u][lang]}
                              </option>
                            ))}
                          </select>
                        </div>
                      </div>
                      <div className="grid grid-cols-2 sm:grid-cols-12 gap-2.5 items-end">
                        <div className="sm:col-span-4">
                          <label htmlFor={`po-line-qty-${idx}`} className={CLINIC_LABEL}>
                            {hi ? 'मात्रा *' : 'Qty *'}
                          </label>
                          <input
                            id={`po-line-qty-${idx}`}
                            type="number"
                            min={1}
                            value={line.orderedQty}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDraftLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, orderedQty: val } : l))
                              );
                            }}
                            className={`${CLINIC_INPUT} tabular-nums`}
                          />
                        </div>
                        <div className="sm:col-span-4">
                          <label htmlFor={`po-line-cost-${idx}`} className={CLINIC_LABEL}>
                            {hi ? 'मूल्य/इकाई' : 'Unit ₹'}
                          </label>
                          <input
                            id={`po-line-cost-${idx}`}
                            type="number"
                            min={0}
                            step="0.01"
                            value={line.unitCost}
                            onChange={(e) => {
                              const val = e.target.value;
                              setDraftLines((prev) =>
                                prev.map((l, i) => (i === idx ? { ...l, unitCost: val } : l))
                              );
                            }}
                            className={`${CLINIC_INPUT} tabular-nums`}
                          />
                        </div>
                        {draftLines.length > 1 && (
                          <div className="col-span-2 sm:col-span-4 flex justify-end">
                            <button
                              type="button"
                              onClick={() => setDraftLines((prev) => prev.filter((_, i) => i !== idx))}
                              className="min-h-[36px] px-3 rounded-lg text-xs font-medium text-[var(--fm-danger-fg)] hover:bg-[var(--fm-danger-bg)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fm-accent)]"
                            >
                              {hi ? 'लाइन हटाएँ' : 'Remove line'}
                            </button>
                          </div>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                <div className="flex flex-wrap items-center justify-between gap-2 pt-2 border-t border-[var(--fm-border)] text-sm tabular-nums">
                  <span className="text-[var(--fm-muted)]">
                    {previewAggregates.lineItemCount} {hi ? 'लाइनें' : 'line(s)'} · {previewAggregates.totalOrderedQty}{' '}
                    {hi ? 'कुल यूनिट' : 'total units'}
                  </span>
                  <span className="font-semibold text-[var(--fm-text)]">
                    {previewAggregates.totalAmount !== undefined
                      ? formatInr(previewAggregates.totalAmount)
                      : '—'}
                  </span>
                </div>
              </>
            )}

            <div className="flex flex-wrap justify-end gap-2">
              <button type="button" disabled={busy} onClick={() => setCreateOpen(false)} className={CLINIC_BTN_SECONDARY}>
                {hi ? 'बंद करें' : 'Close'}
              </button>
              {clinic.suppliers.length > 0 && (
                <>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleCreatePo('draft')}
                    className={CLINIC_BTN_SECONDARY}
                  >
                    {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                    {hi ? 'ड्राफ्ट सहेजें' : 'Save draft'}
                  </button>
                  <button
                    type="button"
                    disabled={busy}
                    onClick={() => void handleCreatePo('ordered')}
                    className={CLINIC_BTN_PRIMARY}
                  >
                    {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                    {hi ? 'ऑर्डर जारी करें' : 'Place order'}
                  </button>
                </>
              )}
            </div>
          </div>
        </div>
      )}

      {/* Receive Delivery Modal */}
      {receiveOpen && selectedOrder && (
        <div
          className="fixed inset-0 z-[60] bg-[var(--fm-overlay)] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="receive-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setReceiveOpen(false);
          }}
        >
          <form
            onSubmit={handleConfirmReceive}
            className={`${CLINIC_CARD} fm-modal-in bg-[var(--fm-surface-elevated)] w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4`}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="receive-modal-title" className="font-display text-lg font-semibold text-[var(--fm-text)]">
                {hi ? 'डिलीवरी प्राप्ति दर्ज करें' : 'Receive delivery'}
              </h2>
              <button
                ref={receiveCloseRef}
                type="button"
                disabled={busy}
                onClick={() => setReceiveOpen(false)}
                aria-label={hi ? 'मोडल बंद करें' : 'Close dialog'}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg hover:bg-[var(--fm-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fm-accent)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {receiveError && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] text-[var(--fm-danger-fg)] p-3 flex items-start gap-2 text-sm font-medium"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{receiveError}</span>
              </div>
            )}

            <div className="space-y-2.5">
              {orderLines.map((line) => {
                const remaining = Math.max(0, line.orderedQty - line.receivedQty);
                const inputId = `recv-line-${line.id}`;
                return (
                  <div key={line.id} className={`${CLINIC_SURFACE_SOFT} p-3 flex items-center justify-between gap-3`}>
                    <div className="min-w-0">
                      <label htmlFor={inputId} className="text-sm font-medium truncate block text-[var(--fm-text)]">
                        {line.medicineName}
                      </label>
                      <p className="text-xs text-[var(--fm-muted)] tabular-nums">
                        {hi ? 'शेष' : 'Remaining'}: {remaining} / {line.orderedQty}
                      </p>
                    </div>
                    <input
                      id={inputId}
                      type="number"
                      min={0}
                      max={remaining}
                      disabled={remaining === 0}
                      aria-label={hi ? `${line.medicineName} प्राप्त मात्रा` : `Received quantity for ${line.medicineName}`}
                      value={receiveDeltas[line.id] ?? '0'}
                      onChange={(e) =>
                        setReceiveDeltas((prev) => ({ ...prev, [line.id]: e.target.value }))
                      }
                      className={`${CLINIC_INPUT} w-24 tabular-nums`}
                    />
                  </div>
                );
              })}
            </div>
            <div>
              <label htmlFor="recv-invoice" className={CLINIC_LABEL}>{hi ? 'इनवॉइस नंबर' : 'Invoice number'}</label>
              <input id="recv-invoice" type="text" value={receiveInvoice} onChange={(e) => setReceiveInvoice(e.target.value)} className={CLINIC_INPUT} />
            </div>
            <div>
              <label htmlFor="recv-notes" className={CLINIC_LABEL}>{hi ? 'प्राप्ति टिप्पणी' : 'Receipt notes'}</label>
              <input id="recv-notes" type="text" maxLength={300} value={receiveNotes} onChange={(e) => setReceiveNotes(e.target.value)} className={CLINIC_INPUT} />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" disabled={busy} onClick={() => setReceiveOpen(false)} className={CLINIC_BTN_SECONDARY}>
                {hi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button type="submit" disabled={busy} className={CLINIC_BTN_PRIMARY}>
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                {hi ? 'प्राप्ति पुष्टि करें' : 'Record receipt'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Pre-receipt Line Edit Modal */}
      {editLine && (
        <div
          className="fixed inset-0 z-[60] bg-[var(--fm-overlay)] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="edit-line-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setEditLine(null);
          }}
        >
          <form
            onSubmit={handleSavePreReceiptLine}
            className={`${CLINIC_CARD} fm-modal-in bg-[var(--fm-surface-elevated)] w-full max-w-sm p-6 space-y-4`}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="edit-line-title" className="font-display text-lg font-semibold text-[var(--fm-text)]">
                {hi ? 'लाइन आइटम संपादित करें' : 'Edit line item'}
              </h2>
              <button
                ref={editLineCloseRef}
                type="button"
                disabled={busy}
                onClick={() => setEditLine(null)}
                aria-label={hi ? 'मोडल बंद करें' : 'Close dialog'}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg hover:bg-[var(--fm-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fm-accent)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            <p className="text-xs text-[var(--fm-muted)]">{editLine.medicineName}</p>
            {editLineError && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] text-[var(--fm-danger-fg)] p-3 flex items-start gap-2 text-sm font-medium"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{editLineError}</span>
              </div>
            )}
            <div>
              <label htmlFor="edit-line-qty" className={CLINIC_LABEL}>{hi ? 'ऑर्डर मात्रा' : 'Ordered qty'}</label>
              <input id="edit-line-qty" type="number" min={1} required value={editLineQty} onChange={(e) => setEditLineQty(e.target.value)} className={`${CLINIC_INPUT} tabular-nums`} />
            </div>
            <div>
              <label htmlFor="edit-line-cost" className={CLINIC_LABEL}>{hi ? 'यूनिट लागत (₹)' : 'Unit cost (₹)'}</label>
              <input id="edit-line-cost" type="number" min={0} step="0.01" value={editLineCost} onChange={(e) => setEditLineCost(e.target.value)} className={`${CLINIC_INPUT} tabular-nums`} />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" disabled={busy} onClick={() => setEditLine(null)} className={CLINIC_BTN_SECONDARY}>
                {hi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button type="submit" disabled={busy} className={CLINIC_BTN_PRIMARY}>
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                {hi ? 'सहेजें' : 'Save'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Dispute Modal */}
      {disputeOpen && selectedOrder && (
        <div
          className="fixed inset-0 z-[60] bg-[var(--fm-overlay)] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="dispute-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setDisputeOpen(false);
          }}
        >
          <form
            onSubmit={handleSaveDispute}
            className={`${CLINIC_CARD} fm-modal-in bg-[var(--fm-surface-elevated)] w-full max-w-md p-6 space-y-4`}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="dispute-modal-title" className="font-display text-lg font-semibold text-[var(--fm-text)]">
                {hi ? 'डिलीवरी विवाद प्रबंधन' : 'Manage delivery dispute'}
              </h2>
              <button
                ref={disputeCloseRef}
                type="button"
                disabled={busy}
                onClick={() => setDisputeOpen(false)}
                aria-label={hi ? 'मोडल बंद करें' : 'Close dialog'}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg hover:bg-[var(--fm-hover)] cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fm-accent)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
            {disputeError && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] text-[var(--fm-danger-fg)] p-3 flex items-start gap-2 text-sm font-medium"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{disputeError}</span>
              </div>
            )}
            <div>
              <label htmlFor="dispute-status" className={CLINIC_LABEL}>{hi ? 'विवाद स्थिति' : 'Dispute status'}</label>
              <select
                id="dispute-status"
                value={disputeStatus}
                onChange={(e) => setDisputeStatus(e.target.value as ClinicDisputeStatus)}
                className={CLINIC_INPUT}
              >
                <option value="open">{hi ? 'खुला (Open)' : 'Open'}</option>
                <option value="under_review">{hi ? 'समीक्षा में' : 'Under review'}</option>
                <option value="resolved">{hi ? 'समाधान हो गया' : 'Resolved'}</option>
              </select>
            </div>
            <div>
              <label htmlFor="dispute-reason" className={CLINIC_LABEL}>{hi ? 'कारण' : 'Reason'}</label>
              <input id="dispute-reason" type="text" maxLength={300} value={disputeReason} onChange={(e) => setDisputeReason(e.target.value)} className={CLINIC_INPUT} />
            </div>
            <div>
              <label htmlFor="dispute-notes" className={CLINIC_LABEL}>{hi ? 'टिप्पणी' : 'Notes'}</label>
              <textarea id="dispute-notes" rows={2} maxLength={300} value={disputeNotes} onChange={(e) => setDisputeNotes(e.target.value)} className={CLINIC_INPUT} />
            </div>
            <div className="flex justify-end gap-2">
              <button type="button" disabled={busy} onClick={() => setDisputeOpen(false)} className={CLINIC_BTN_SECONDARY}>
                {hi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button type="submit" disabled={busy} className={CLINIC_BTN_PRIMARY}>
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                {hi ? 'सहेजें' : 'Save status'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm delete draft order */}
      {deleteDraftTarget && (
        <div
          className="fixed inset-0 z-[60] bg-[var(--fm-overlay)] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="del-draft-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !busy) setDeleteDraftTarget(null);
          }}
        >
          <div className={`${CLINIC_CARD} fm-modal-in bg-[var(--fm-surface-elevated)] w-full max-w-sm p-6 space-y-4`}>
            <h2 id="del-draft-title" className="font-display text-lg font-semibold text-[var(--fm-text)]">
              {hi ? 'ड्राफ्ट ऑर्डर हटाएँ?' : 'Delete draft order?'}
            </h2>
            <p className="text-sm text-[var(--fm-muted)]">{deleteDraftTarget.orderNumber} · {deleteDraftTarget.supplierName}</p>
            {deleteDraftError && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] text-[var(--fm-danger-fg)] p-3 flex items-start gap-2 text-sm font-medium"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{deleteDraftError}</span>
              </div>
            )}
            <div className="flex justify-end gap-2">
              <button ref={deleteDraftCancelRef} type="button" disabled={busy} onClick={() => setDeleteDraftTarget(null)} className={CLINIC_BTN_SECONDARY}>
                {hi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button type="button" disabled={busy} onClick={() => void handleDeleteDraft()} className={CLINIC_BTN_DANGER}>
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
