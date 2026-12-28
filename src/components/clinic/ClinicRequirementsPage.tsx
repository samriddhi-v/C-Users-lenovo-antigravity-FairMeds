import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertCircle,
  Check,
  CheckCircle2,
  ClipboardList,
  Edit3,
  Loader2,
  Plus,
  Search,
  Send,
  Trash2,
  X,
} from 'lucide-react';
import { classifyClinicError, type UseClinicStoreResult } from '../../hooks/useClinicStore';
import type {
  ClinicRequirement,
  ClinicRequirementStatus,
  ClinicRequirementUrgency,
  ClinicUnit,
} from '../../types/clinic';
import type { Language } from '../../types/fairmeds';
import {
  CLINIC_REQ_STATUS_LABELS,
  CLINIC_REQ_URGENCY_LABELS,
  CLINIC_UNIT_LABELS,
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
  CLINIC_TABLE_TD,
  CLINIC_TABLE_TH,
  statusChipClass,
} from './clinicUi';

interface ClinicRequirementsPageProps {
  lang: Language;
  clinic: UseClinicStoreResult;
  launchCreateNonce?: number;
  onCreateOrderFromReq?: (req: ClinicRequirement) => void;
}

const UNIT_OPTIONS: ClinicUnit[] = ['strip', 'bottle', 'vial', 'ampoule', 'sachet', 'box', 'pack', 'unit'];

export const ClinicRequirementsPage: React.FC<ClinicRequirementsPageProps> = ({
  lang,
  clinic,
  launchCreateNonce,
  onCreateOrderFromReq,
}) => {
  const hi = lang === 'hi';
  const uid = clinic.user?.uid ?? '';
  const canCreate = clinic.isOwner || clinic.hasPermission('manage_requirements');
  const canApprove = clinic.isOwner || clinic.hasPermission('approve_requirements');
  const canManageOrders = clinic.isOwner || clinic.hasPermission('manage_orders');

  const [statusFilter, setStatusFilter] = useState<'all' | ClinicRequirementStatus>('all');
  const [search, setSearch] = useState('');
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);
  const [busyId, setBusyId] = useState<string | null>(null);

  // Create / edit modal state
  const [formOpen, setFormOpen] = useState(false);
  const [editing, setEditing] = useState<ClinicRequirement | null>(null);
  const [medicineId, setMedicineId] = useState('');
  const [medicineName, setMedicineName] = useState('');
  const [composition, setComposition] = useState('');
  const [strength, setStrength] = useState('');
  const [unit, setUnit] = useState<ClinicUnit>('strip');
  const [department, setDepartment] = useState('General OPD');
  const [requestedQty, setRequestedQty] = useState('20');
  const [urgency, setUrgency] = useState<ClinicRequirementUrgency>('routine');
  const [requiredByDate, setRequiredByDate] = useState('');
  const [notes, setNotes] = useState('');
  const [saving, setSaving] = useState(false);

  // Approve modal state
  const [approveTarget, setApproveTarget] = useState<ClinicRequirement | null>(null);
  const [approvedQty, setApprovedQty] = useState('');
  const [approveNotes, setApproveNotes] = useState('');

  // Confirm delete draft modal
  const [deleteTarget, setDeleteTarget] = useState<ClinicRequirement | null>(null);

  // Inline modal errors (never hidden behind modal backdrop)
  const [formError, setFormError] = useState<string | null>(null);
  const [approveError, setApproveError] = useState<string | null>(null);
  const [deleteError, setDeleteError] = useState<string | null>(null);

  // Focus restoration & initial modal focus refs
  const lastFocusRef = useRef<HTMLElement | null>(null);
  const formFirstFieldRef = useRef<HTMLInputElement | null>(null);
  const approveInputRef = useRef<HTMLInputElement | null>(null);
  const deleteCancelRef = useRef<HTMLButtonElement | null>(null);

  const anyModalOpen = formOpen || Boolean(approveTarget) || Boolean(deleteTarget);

  useEffect(() => {
    if (!anyModalOpen) return;
    lastFocusRef.current = document.activeElement as HTMLElement | null;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key !== 'Escape') return;
      if (deleteTarget && busyId !== deleteTarget.id) {
        setDeleteTarget(null);
        setDeleteError(null);
      } else if (approveTarget && busyId !== approveTarget.id) {
        setApproveTarget(null);
        setApproveError(null);
      } else if (formOpen && !saving) {
        setFormOpen(false);
        setFormError(null);
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      lastFocusRef.current?.focus();
    };
  }, [anyModalOpen, formOpen, approveTarget, deleteTarget, saving, busyId]);

  useEffect(() => {
    if (formOpen) {
      window.setTimeout(() => formFirstFieldRef.current?.focus(), 0);
    }
  }, [formOpen]);

  useEffect(() => {
    if (approveTarget) {
      window.setTimeout(() => approveInputRef.current?.focus(), 0);
    }
  }, [approveTarget]);

  useEffect(() => {
    if (deleteTarget) {
      window.setTimeout(() => deleteCancelRef.current?.focus(), 0);
    }
  }, [deleteTarget]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return clinic.requirements.filter((r) => {
      if (statusFilter !== 'all' && r.status !== statusFilter) return false;
      if (!q) return true;
      return (
        r.medicineName.toLowerCase().includes(q) ||
        r.department.toLowerCase().includes(q) ||
        (r.requestedByName || '').toLowerCase().includes(q)
      );
    });
  }, [clinic.requirements, statusFilter, search]);

  const openCreate = () => {
    setEditing(null);
    setMedicineId('');
    setMedicineName('');
    setComposition('');
    setStrength('');
    setUnit('strip');
    setDepartment('General OPD');
    setRequestedQty('20');
    setUrgency('routine');
    setRequiredByDate('');
    setNotes('');
    setFormError(null);
    setFeedback(null);
    setFormOpen(true);
  };

  useEffect(() => {
    if (launchCreateNonce && launchCreateNonce > 0 && canCreate) {
      openCreate();
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [launchCreateNonce]);

  const openEdit = (req: ClinicRequirement) => {
    setEditing(req);
    setMedicineId(req.medicineId || '');
    setMedicineName(req.medicineName);
    setComposition(req.composition || '');
    setStrength(req.strength || '');
    setUnit(req.unit);
    setDepartment(req.department);
    setRequestedQty(String(req.requestedQty));
    setUrgency(req.urgency);
    setRequiredByDate(req.requiredByDate || '');
    setNotes(req.notes || '');
    setFormError(null);
    setFeedback(null);
    setFormOpen(true);
  };

  const handleSelectMedicine = (medId: string) => {
    setMedicineId(medId);
    const med = clinic.medicines.find((m) => m.id === medId);
    if (med) {
      setMedicineName(med.brandName);
      setComposition(med.composition);
      setStrength(med.strength);
      setUnit(med.unit);
    }
  };

  const saveRequirement = async (targetStatus: 'draft' | 'submitted') => {
    if (saving) return;
    const qty = Number(requestedQty);
    if (!medicineName.trim() || department.trim().length < 2 || !Number.isFinite(qty) || qty < 1) {
      setFormError(
        hi
          ? 'दवा का नाम, विभाग और कम से कम 1 मात्रा दर्ज करें।'
          : 'Enter medicine name, department, and a quantity of at least 1.'
      );
      return;
    }

    setSaving(true);
    setFormError(null);
    setFeedback(null);
    try {
      const actorName =
        clinic.currentMember?.name || clinic.user?.displayName || clinic.user?.email || 'Clinic User';
      if (editing) {
        await clinic.updateRequirement(editing.id, {
          medicineName: medicineName.trim(),
          composition: composition.trim() || null,
          strength: strength.trim() || null,
          unit,
          department: department.trim(),
          requestedQty: qty,
          urgency,
          requiredByDate: requiredByDate.trim() || null,
          status: targetStatus,
          notes: notes.trim() || null,
        });
        setFeedback({
          type: 'ok',
          msg: hi ? 'आवश्यकता अद्यतन हो गई।' : 'Requirement updated.',
        });
      } else {
        await clinic.createRequirement({
          medicineId: medicineId || undefined,
          medicineName: medicineName.trim(),
          composition: composition.trim() || undefined,
          strength: strength.trim() || undefined,
          unit,
          department: department.trim(),
          requestedQty: qty,
          urgency,
          requiredByDate: requiredByDate.trim() || undefined,
          status: targetStatus,
          requestedByName: actorName,
          notes: notes.trim() || undefined,
        });
        setFeedback({
          type: 'ok',
          msg:
            targetStatus === 'submitted'
              ? hi
                ? 'माँग स्वीकृति के लिए प्रस्तुत कर दी गई।'
                : 'Requirement submitted for approval.'
              : hi
              ? 'माँग ड्राफ्ट के रूप में सहेजी गई।'
              : 'Requirement saved as draft.',
        });
      }
      setFormError(null);
      setFormOpen(false);
    } catch (err) {
      setFormError(classifyClinicError(err).message);
    } finally {
      setSaving(false);
    }
  };

  const handleSubmitDraft = async (req: ClinicRequirement) => {
    setBusyId(req.id);
    setFeedback(null);
    try {
      await clinic.updateRequirement(req.id, { status: 'submitted' });
      setFeedback({ type: 'ok', msg: hi ? 'माँग प्रस्तुत की गई।' : 'Requirement submitted.' });
    } catch (err) {
      setFeedback({ type: 'err', msg: classifyClinicError(err).message });
    } finally {
      setBusyId(null);
    }
  };

  const handleApproveSubmit = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!approveTarget) return;
    const qty = Number(approvedQty);
    if (!Number.isFinite(qty) || qty < 0) {
      setApproveError(hi ? 'वैध स्वीकृत मात्रा दर्ज करें।' : 'Enter a valid approved quantity.');
      return;
    }
    setBusyId(approveTarget.id);
    setApproveError(null);
    try {
      await clinic.approveRequirement(approveTarget.id, qty, approveNotes.trim() || undefined);
      setFeedback({ type: 'ok', msg: hi ? 'माँग स्वीकृत हो गई।' : 'Requirement approved.' });
      setApproveTarget(null);
    } catch (err) {
      setApproveError(classifyClinicError(err).message);
    } finally {
      setBusyId(null);
    }
  };

  const handleMarkFulfilled = async (req: ClinicRequirement) => {
    setBusyId(req.id);
    setFeedback(null);
    try {
      await clinic.progressRequirement(req.id, {
        status: 'fulfilled',
        fulfilledQty: req.approvedQty ?? req.requestedQty,
      });
      setFeedback({ type: 'ok', msg: hi ? 'माँग पूर्ण चिह्नित की गई।' : 'Requirement marked fulfilled.' });
    } catch (err) {
      setFeedback({ type: 'err', msg: classifyClinicError(err).message });
    } finally {
      setBusyId(null);
    }
  };

  const handleCancel = async (req: ClinicRequirement) => {
    setBusyId(req.id);
    setFeedback(null);
    try {
      if (req.status === 'approved' || req.status === 'ordered') {
        await clinic.progressRequirement(req.id, { status: 'cancelled' });
      } else {
        await clinic.updateRequirement(req.id, { status: 'cancelled' });
      }
      setFeedback({ type: 'ok', msg: hi ? 'माँग रद्द कर दी गई।' : 'Requirement cancelled.' });
    } catch (err) {
      setFeedback({ type: 'err', msg: classifyClinicError(err).message });
    } finally {
      setBusyId(null);
    }
  };

  const handleDeleteConfirm = async () => {
    if (!deleteTarget) return;
    setBusyId(deleteTarget.id);
    setDeleteError(null);
    try {
      await clinic.deleteRequirement(deleteTarget.id);
      setFeedback({ type: 'ok', msg: hi ? 'ड्राफ्ट माँग हटाई गई।' : 'Draft requirement deleted.' });
      setDeleteTarget(null);
    } catch (err) {
      setDeleteError(classifyClinicError(err).message);
    } finally {
      setBusyId(null);
    }
  };

  const statusTone = (status: ClinicRequirementStatus) => {
    if (status === 'fulfilled' || status === 'approved') return 'sage';
    if (status === 'ordered') return 'gold';
    if (status === 'submitted') return 'amber';
    if (status === 'cancelled') return 'danger';
    return 'neutral';
  };

  const counts = useMemo(() => {
    const map = { draft: 0, submitted: 0, approved: 0, ordered: 0, fulfilled: 0, cancelled: 0 };
    for (const r of clinic.requirements) map[r.status] += 1;
    return map;
  }, [clinic.requirements]);

  return (
    <div className="space-y-6 fm-enter">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className={CLINIC_SECTION_HEADING}>
            {hi ? 'दवा आवश्यकताएँ (माँग)' : 'Medicine requirements'}
          </h1>
          <p className="text-sm text-[var(--fm-muted)] mt-1">
            {hi
              ? 'विभागीय माँग बनाएँ, स्वीकृति करें, और आपूर्तिकर्ता ऑर्डर से जोड़ें।'
              : 'Raise department requisitions, review approvals, and link approved items to supplier orders.'}
          </p>
        </div>
        {canCreate && (
          <button type="button" onClick={openCreate} className={CLINIC_BTN_PRIMARY}>
            <Plus className="w-4 h-4" />
            {hi ? 'नई माँग बनाएँ' : 'New requirement'}
          </button>
        )}
      </div>

      {feedback && (
        <div
          role={feedback.type === 'err' ? 'alert' : 'status'}
          className={`rounded-xl border px-4 py-3 flex items-center gap-2.5 text-sm ${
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
            aria-label={hi ? 'सूचना बंद करें' : 'Dismiss message'}
            className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-lg hover:bg-[var(--fm-hover)] cursor-pointer shrink-0"
          >
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Status progress summary — 2 columns on 360px mobile to prevent cramped/truncated cards */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {(['draft', 'submitted', 'approved', 'ordered', 'fulfilled', 'cancelled'] as const).map((st) => {
          const active = statusFilter === st;
          return (
            <button
              key={st}
              type="button"
              aria-pressed={active}
              onClick={() => setStatusFilter(active ? 'all' : st)}
              className={`${CLINIC_CARD} min-h-[68px] px-3.5 py-3 text-left transition-colors cursor-pointer ${
                active
                  ? 'border-[var(--fm-accent)] bg-[var(--fm-surface-2)] ring-1 ring-[var(--fm-accent)]/35'
                  : 'hover:bg-[var(--fm-surface-2)]'
              }`}
            >
              <p className="text-xs font-medium text-[var(--fm-text-soft)] leading-snug break-words">
                {CLINIC_REQ_STATUS_LABELS[st][lang]}
              </p>
              <p className="font-display text-xl font-semibold tabular-nums text-[var(--fm-heading)] mt-1">
                {counts[st]}
              </p>
            </button>
          );
        })}
      </div>

      {/* Filter bar */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="flex flex-wrap gap-1.5" role="group" aria-label={hi ? 'स्थिति फ़िल्टर' : 'Filter by status'}>
          {(['all', 'draft', 'submitted', 'approved', 'ordered', 'fulfilled', 'cancelled'] as const).map((st) => {
            const active = statusFilter === st;
            return (
              <button
                key={st}
                type="button"
                aria-pressed={active}
                onClick={() => setStatusFilter(st)}
                className={`min-h-[36px] px-3 rounded-lg text-xs font-semibold transition-colors cursor-pointer ${
                  active
                    ? 'bg-[var(--fm-primary-bg)] hover:bg-[var(--fm-primary-hover)] text-[var(--fm-primary-fg)] border border-transparent'
                    : 'border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] text-[var(--fm-text)] hover:bg-[var(--fm-hover)]'
                }`}
              >
                {st === 'all' ? (hi ? 'सभी' : 'All') : CLINIC_REQ_STATUS_LABELS[st][lang]}
              </button>
            );
          })}
        </div>

        <div className="relative sm:w-64">
          <Search className="w-4 h-4 text-[var(--fm-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
          <input
            type="search"
            aria-label={hi ? 'दवा या विभाग खोजें' : 'Search medicine or department'}
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={hi ? 'दवा या विभाग खोजें…' : 'Search medicine or dept…'}
            className={`${CLINIC_INPUT} pl-9`}
          />
        </div>
      </div>

      {/* Requirements table */}
      <div className={`${CLINIC_CARD} overflow-hidden`}>
        {filtered.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-2">
            <ClipboardList className="w-8 h-8 text-[var(--fm-muted)] mx-auto" />
            <p className="text-sm font-medium text-[var(--fm-text)]">
              {hi ? 'कोई आवश्यकता रिकॉर्ड नहीं मिला' : 'No medicine requirements yet'}
            </p>
            <p className="text-xs text-[var(--fm-muted)]">
              {hi
                ? 'विभागीय दवा अनुरोध जोड़ने के लिए "नई माँग बनाएँ" चुनें।'
                : 'Click "New requirement" to record a department replenishment request.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-[var(--fm-surface-alt)]">
                  <th className={CLINIC_TABLE_TH}>{hi ? 'दवा व विभाग' : 'Medicine & dept'}</th>
                  <th className={CLINIC_TABLE_TH}>{hi ? 'मात्रा' : 'Quantities'}</th>
                  <th className={CLINIC_TABLE_TH}>{hi ? 'तात्कालिकता' : 'Urgency'}</th>
                  <th className={CLINIC_TABLE_TH}>{hi ? 'स्थिति' : 'Status'}</th>
                  <th className={CLINIC_TABLE_TH}>{hi ? 'अनुरोधकर्ता' : 'Requested by'}</th>
                  <th className={`${CLINIC_TABLE_TH} text-right`}>{hi ? 'कार्रवाई' : 'Actions'}</th>
                </tr>
              </thead>
              <tbody>
                {filtered.map((req) => {
                  const isRequester = req.requestedByUid === uid;
                  const canEditThis =
                    (clinic.isOwner || (canCreate && isRequester)) &&
                    (req.status === 'draft' || req.status === 'submitted');
                  const isBusy = busyId === req.id;

                  return (
                    <tr key={req.id} className="hover:bg-[var(--fm-surface-2)] transition-colors">
                      <td className={CLINIC_TABLE_TD}>
                        <p className="font-medium text-[var(--fm-text)]">
                          {req.medicineName}{' '}
                          {req.strength && (
                            <span className="text-[var(--fm-muted)] font-normal text-xs">{req.strength}</span>
                          )}
                        </p>
                        <p className="text-xs text-[var(--fm-muted)]">
                          {req.department}
                          {req.requiredByDate ? ` · Need by ${req.requiredByDate}` : ''}
                        </p>
                      </td>
                      <td className={`${CLINIC_TABLE_TD} tabular-nums text-xs`}>
                        <p className="font-medium text-[var(--fm-text)] text-sm">
                          {req.requestedQty} {CLINIC_UNIT_LABELS[req.unit][lang]}
                        </p>
                        {req.approvedQty !== undefined && (
                          <p className="text-[var(--fm-muted)]">
                            {hi ? 'स्वीकृत' : 'Appr'}: {req.approvedQty}
                            {req.fulfilledQty !== undefined ? ` · ${hi ? 'पूर्ण' : 'Ful'}: ${req.fulfilledQty}` : ''}
                          </p>
                        )}
                      </td>
                      <td className={CLINIC_TABLE_TD}>
                        <span className={`inline-flex px-2 py-0.5 rounded-md text-xs font-medium ${statusChipClass(req.urgency === 'urgent' ? 'danger' : req.urgency === 'priority' ? 'amber' : 'neutral')}`}>
                          {CLINIC_REQ_URGENCY_LABELS[req.urgency][lang]}
                        </span>
                      </td>
                      <td className={CLINIC_TABLE_TD}>
                        <span className={`inline-flex px-2 py-0.5 rounded-md text-xs font-medium ${statusChipClass(statusTone(req.status))}`}>
                          {CLINIC_REQ_STATUS_LABELS[req.status][lang]}
                        </span>
                      </td>
                      <td className={CLINIC_TABLE_TD}>
                        <p className="text-xs text-[var(--fm-text)]">{req.requestedByName}</p>
                        <p className="text-[11px] text-[var(--fm-muted)]">
                          {formatShortTimestamp(req.createdAt, lang)}
                        </p>
                      </td>
                      <td className={`${CLINIC_TABLE_TD} text-right whitespace-nowrap`}>
                        <div className="inline-flex items-center gap-1.5">
                          {canEditThis && (
                            <button
                              type="button"
                              onClick={() => openEdit(req)}
                              aria-label={hi ? `${req.medicineName} संपादित करें` : `Edit ${req.medicineName}`}
                              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] text-[var(--fm-text)] hover:bg-[var(--fm-hover)] cursor-pointer transition-colors"
                              title={hi ? 'संपादित करें' : 'Edit'}
                            >
                              <Edit3 className="w-4 h-4" />
                            </button>
                          )}
                          {canEditThis && req.status === 'draft' && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleSubmitDraft(req)}
                              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-[var(--fm-primary-bg)] hover:bg-[var(--fm-primary-hover)] text-[var(--fm-primary-fg)] text-xs font-semibold cursor-pointer disabled:opacity-55 transition-colors"
                            >
                              <Send className="w-3.5 h-3.5" />
                              {hi ? 'प्रस्तुत' : 'Submit'}
                            </button>
                          )}
                          {canApprove && req.status === 'submitted' && (
                            <button
                              type="button"
                              onClick={() => {
                                setApproveTarget(req);
                                setApprovedQty(String(req.requestedQty));
                                setApproveNotes('');
                                setApproveError(null);
                              }}
                              className="inline-flex items-center gap-1.5 min-h-[36px] px-3 rounded-lg bg-[var(--fm-primary-bg)] hover:bg-[var(--fm-primary-hover)] text-[var(--fm-primary-fg)] text-xs font-semibold cursor-pointer transition-colors"
                            >
                              <Check className="w-3.5 h-3.5" />
                              {hi ? 'स्वीकृत' : 'Approve'}
                            </button>
                          )}
                          {canManageOrders && req.status === 'approved' && onCreateOrderFromReq && (
                            <button
                              type="button"
                              onClick={() => onCreateOrderFromReq(req)}
                              className="inline-flex items-center gap-1 min-h-[36px] px-3 rounded-lg border border-[var(--fm-cyan-border)] bg-[var(--fm-cyan-bg)] text-[var(--fm-accent)] text-xs font-semibold hover:brightness-95 dark:hover:brightness-110 cursor-pointer transition-all"
                            >
                              {hi ? 'ऑर्डर बनाएँ' : 'Order'}
                            </button>
                          )}
                          {canManageOrders && (req.status === 'approved' || req.status === 'ordered') && (
                            <button
                              type="button"
                              disabled={isBusy}
                              onClick={() => void handleMarkFulfilled(req)}
                              className="inline-flex items-center gap-1 min-h-[36px] px-3 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] text-[var(--fm-text)] hover:bg-[var(--fm-hover)] text-xs font-medium cursor-pointer disabled:opacity-55 transition-colors"
                            >
                              {hi ? 'पूर्ण' : 'Fulfil'}
                            </button>
                          )}
                          {(canEditThis || canApprove) &&
                            ['draft', 'submitted', 'approved', 'ordered'].includes(req.status) && (
                              <button
                                type="button"
                                disabled={isBusy}
                                onClick={() => void handleCancel(req)}
                                className="min-h-[36px] px-2.5 rounded-lg text-xs font-medium text-[var(--fm-danger-fg)] hover:bg-[var(--fm-danger-bg)] cursor-pointer disabled:opacity-55 transition-colors"
                              >
                                {hi ? 'रद्द' : 'Cancel'}
                              </button>
                            )}
                          {clinic.isOwner && req.status === 'draft' && (
                            <button
                              type="button"
                              onClick={() => {
                                setDeleteError(null);
                                setDeleteTarget(req);
                              }}
                              aria-label={hi ? `${req.medicineName} ड्राफ्ट हटाएँ` : `Delete draft ${req.medicineName}`}
                              className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-[var(--fm-danger-fg)] hover:bg-[var(--fm-danger-bg)] cursor-pointer transition-colors"
                              title={hi ? 'ड्राफ्ट हटाएँ' : 'Delete draft'}
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          )}
                        </div>
                      </td>
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Create/Edit Requirement Modal */}
      {formOpen && (
        <div
          className="fixed inset-0 z-[60] bg-[var(--fm-overlay)] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="req-form-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && !saving) {
              setFormOpen(false);
              setFormError(null);
            }
          }}
        >
          <div className={`${CLINIC_CARD} fm-modal-in w-full max-w-lg max-h-[90vh] overflow-y-auto p-5 sm:p-6 space-y-4 bg-[var(--fm-surface-elevated)]`}>
            <div className="flex items-center justify-between gap-2">
              <h2 id="req-form-modal-title" className="text-lg font-semibold text-[var(--fm-heading)]">
                {editing
                  ? hi
                    ? 'माँग संपादित करें'
                    : 'Edit requirement'
                  : hi
                  ? 'नई दवा माँग बनाएँ'
                  : 'New medicine requirement'}
              </h2>
              <button
                type="button"
                disabled={saving}
                aria-label={hi ? 'मोडल बंद करें' : 'Close dialog'}
                onClick={() => {
                  setFormOpen(false);
                  setFormError(null);
                }}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-[var(--fm-text-soft)] hover:bg-[var(--fm-hover)] cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {formError && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] px-3.5 py-2.5 flex items-start gap-2 text-sm text-[var(--fm-danger-fg)]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="flex-1">{formError}</span>
              </div>
            )}

            {!editing && clinic.medicines.length > 0 && (
              <div>
                <label htmlFor="req-medicine-select" className={CLINIC_LABEL}>
                  {hi ? 'मौजूदा दवा से चुनें (वैकल्पिक)' : 'Link existing medicine (optional)'}
                </label>
                <select
                  id="req-medicine-select"
                  value={medicineId}
                  onChange={(e) => handleSelectMedicine(e.target.value)}
                  className={CLINIC_INPUT}
                >
                  <option value="">{hi ? '— कस्टम दवा प्रविष्टि —' : '— Custom entry —'}</option>
                  {clinic.medicines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.brandName} ({m.strength}) — {m.currentQty} {m.unit}
                    </option>
                  ))}
                </select>
              </div>
            )}

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
              <div className="sm:col-span-2">
                <label htmlFor="req-medicine-name" className={CLINIC_LABEL}>
                  {hi ? 'दवा का नाम *' : 'Medicine name *'}
                </label>
                <input
                  ref={formFirstFieldRef}
                  id="req-medicine-name"
                  type="text"
                  value={medicineName}
                  onChange={(e) => {
                    setMedicineName(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="Paracetamol 650mg"
                  className={CLINIC_INPUT}
                />
              </div>
              <div>
                <label htmlFor="req-composition" className={CLINIC_LABEL}>
                  {hi ? 'सॉल्ट / कंपोज़िशन' : 'Composition'}
                </label>
                <input
                  id="req-composition"
                  type="text"
                  value={composition}
                  onChange={(e) => setComposition(e.target.value)}
                  className={CLINIC_INPUT}
                />
              </div>
              <div>
                <label htmlFor="req-strength" className={CLINIC_LABEL}>
                  {hi ? 'स्ट्रेंथ' : 'Strength'}
                </label>
                <input
                  id="req-strength"
                  type="text"
                  value={strength}
                  onChange={(e) => setStrength(e.target.value)}
                  placeholder="650 mg"
                  className={CLINIC_INPUT}
                />
              </div>
              <div>
                <label htmlFor="req-department" className={CLINIC_LABEL}>
                  {hi ? 'विभाग *' : 'Department *'}
                </label>
                <input
                  id="req-department"
                  type="text"
                  value={department}
                  onChange={(e) => {
                    setDepartment(e.target.value);
                    if (formError) setFormError(null);
                  }}
                  placeholder="General OPD"
                  className={CLINIC_INPUT}
                />
              </div>
              <div className="grid grid-cols-2 gap-2">
                <div>
                  <label htmlFor="req-quantity" className={CLINIC_LABEL}>
                    {hi ? 'मात्रा *' : 'Quantity *'}
                  </label>
                  <input
                    id="req-quantity"
                    type="number"
                    min={1}
                    value={requestedQty}
                    onChange={(e) => {
                      setRequestedQty(e.target.value);
                      if (formError) setFormError(null);
                    }}
                    className={`${CLINIC_INPUT} tabular-nums`}
                  />
                </div>
                <div>
                  <label htmlFor="req-unit" className={CLINIC_LABEL}>
                    {hi ? 'इकाई' : 'Unit'}
                  </label>
                  <select
                    id="req-unit"
                    value={unit}
                    onChange={(e) => setUnit(e.target.value as ClinicUnit)}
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
              <div>
                <label htmlFor="req-urgency" className={CLINIC_LABEL}>
                  {hi ? 'तात्कालिकता' : 'Urgency'}
                </label>
                <select
                  id="req-urgency"
                  value={urgency}
                  onChange={(e) => setUrgency(e.target.value as ClinicRequirementUrgency)}
                  className={CLINIC_INPUT}
                >
                  {(['routine', 'priority', 'urgent'] as const).map((u) => (
                    <option key={u} value={u}>
                      {CLINIC_REQ_URGENCY_LABELS[u][lang]}
                    </option>
                  ))}
                </select>
              </div>
              <div>
                <label htmlFor="req-needed-by" className={CLINIC_LABEL}>
                  {hi ? 'आवश्यक तिथि' : 'Required by'}
                </label>
                <input
                  id="req-needed-by"
                  type="date"
                  value={requiredByDate}
                  onChange={(e) => setRequiredByDate(e.target.value)}
                  className={CLINIC_INPUT}
                />
              </div>
              <div className="sm:col-span-2">
                <label htmlFor="req-notes" className={CLINIC_LABEL}>
                  {hi ? 'टिप्पणी' : 'Notes'}
                </label>
                <textarea
                  id="req-notes"
                  rows={2}
                  maxLength={300}
                  value={notes}
                  onChange={(e) => setNotes(e.target.value)}
                  className={CLINIC_INPUT}
                />
              </div>
            </div>

            <div className="flex flex-wrap justify-end gap-2 pt-2">
              <button
                type="button"
                disabled={saving}
                onClick={() => {
                  setFormOpen(false);
                  setFormError(null);
                }}
                className={CLINIC_BTN_SECONDARY}
              >
                {hi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveRequirement('draft')}
                className={CLINIC_BTN_SECONDARY}
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                {hi ? 'ड्राफ्ट सहेजें' : 'Save draft'}
              </button>
              <button
                type="button"
                disabled={saving}
                onClick={() => void saveRequirement('submitted')}
                className={CLINIC_BTN_PRIMARY}
              >
                {saving && <Loader2 className="w-4 h-4 animate-spin" />}
                {hi ? 'प्रस्तुत करें' : 'Submit'}
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Approve Modal */}
      {approveTarget && (
        <div
          className="fixed inset-0 z-[60] bg-[var(--fm-overlay)] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="req-approve-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && busyId !== approveTarget.id) {
              setApproveTarget(null);
              setApproveError(null);
            }
          }}
        >
          <form
            onSubmit={handleApproveSubmit}
            className={`${CLINIC_CARD} fm-modal-in w-full max-w-md p-5 sm:p-6 space-y-4 bg-[var(--fm-surface-elevated)]`}
          >
            <div className="flex items-center justify-between gap-2">
              <h2 id="req-approve-modal-title" className="text-lg font-semibold text-[var(--fm-heading)]">
                {hi ? 'माँग स्वीकृत करें' : 'Approve requirement'}
              </h2>
              <button
                type="button"
                disabled={busyId === approveTarget.id}
                aria-label={hi ? 'मोडल बंद करें' : 'Close dialog'}
                onClick={() => {
                  setApproveTarget(null);
                  setApproveError(null);
                }}
                className="min-h-[36px] min-w-[36px] inline-flex items-center justify-center rounded-lg text-[var(--fm-text-soft)] hover:bg-[var(--fm-hover)] cursor-pointer disabled:opacity-50"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {approveError && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] px-3.5 py-2.5 flex items-start gap-2 text-sm text-[var(--fm-danger-fg)]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="flex-1">{approveError}</span>
              </div>
            )}

            <p className="text-sm text-[var(--fm-text-soft)]">
              {approveTarget.medicineName} · {approveTarget.department} ({approveTarget.requestedQty}{' '}
              {CLINIC_UNIT_LABELS[approveTarget.unit][lang]} {hi ? 'माँगी गई' : 'requested'})
            </p>
            <div>
              <label htmlFor="req-approved-qty" className={CLINIC_LABEL}>
                {hi ? 'स्वीकृत मात्रा' : 'Approved quantity'}
              </label>
              <input
                ref={approveInputRef}
                id="req-approved-qty"
                type="number"
                min={0}
                required
                value={approvedQty}
                onChange={(e) => {
                  setApprovedQty(e.target.value);
                  if (approveError) setApproveError(null);
                }}
                className={`${CLINIC_INPUT} tabular-nums`}
              />
            </div>
            <div>
              <label htmlFor="req-approve-notes" className={CLINIC_LABEL}>
                {hi ? 'टिप्पणी (वैकल्पिक)' : 'Approval notes (optional)'}
              </label>
              <textarea
                id="req-approve-notes"
                rows={2}
                maxLength={300}
                value={approveNotes}
                onChange={(e) => setApproveNotes(e.target.value)}
                className={CLINIC_INPUT}
              />
            </div>
            <div className="flex flex-wrap justify-end gap-2">
              <button
                type="button"
                disabled={busyId === approveTarget.id}
                onClick={() => {
                  setApproveTarget(null);
                  setApproveError(null);
                }}
                className={CLINIC_BTN_SECONDARY}
              >
                {hi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button type="submit" disabled={busyId === approveTarget.id} className={CLINIC_BTN_PRIMARY}>
                {busyId === approveTarget.id && <Loader2 className="w-4 h-4 animate-spin" />}
                {hi ? 'स्वीकृत करें' : 'Confirm approval'}
              </button>
            </div>
          </form>
        </div>
      )}

      {/* Confirm delete draft */}
      {deleteTarget && (
        <div
          className="fixed inset-0 z-[60] bg-[var(--fm-overlay)] flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
          aria-labelledby="req-delete-modal-title"
          onClick={(e) => {
            if (e.target === e.currentTarget && busyId !== deleteTarget.id) {
              setDeleteTarget(null);
              setDeleteError(null);
            }
          }}
        >
          <div className={`${CLINIC_CARD} fm-modal-in w-full max-w-sm p-5 sm:p-6 space-y-4 bg-[var(--fm-surface-elevated)]`}>
            <h2 id="req-delete-modal-title" className="text-lg font-semibold text-[var(--fm-heading)]">
              {hi ? 'ड्राफ्ट हटाएँ?' : 'Delete draft requirement?'}
            </h2>
            {deleteError && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] px-3.5 py-2.5 flex items-start gap-2 text-sm text-[var(--fm-danger-fg)]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span className="flex-1">{deleteError}</span>
              </div>
            )}
            <p className="text-sm text-[var(--fm-text-soft)]">
              {deleteTarget.medicineName} ({deleteTarget.department})
            </p>
            <div className="flex justify-end gap-2">
              <button
                ref={deleteCancelRef}
                type="button"
                disabled={busyId === deleteTarget.id}
                onClick={() => {
                  setDeleteTarget(null);
                  setDeleteError(null);
                }}
                className={CLINIC_BTN_SECONDARY}
              >
                {hi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="button"
                onClick={() => void handleDeleteConfirm()}
                disabled={busyId === deleteTarget.id}
                className={CLINIC_BTN_DANGER}
              >
                {busyId === deleteTarget.id && <Loader2 className="w-4 h-4 animate-spin" />}
                {hi ? 'हटाएँ' : 'Delete'}
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
