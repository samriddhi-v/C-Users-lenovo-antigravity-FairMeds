import React, { useMemo, useState } from 'react';
import {
  AlertCircle,
  CalendarClock,
  CheckCircle2,
  Loader2,
  Search,
  ShieldAlert,
  Trash2,
  Undo2,
  X,
} from 'lucide-react';
import { classifyClinicError, type UseClinicStoreResult } from '../../hooks/useClinicStore';
import type { ClinicBatch } from '../../types/clinic';
import type { Language } from '../../types/fairmeds';
import {
  CLINIC_BATCH_STATUS_LABELS,
  classifyBatchExpiry,
  daysUntilDate,
  estimateBatchValue,
  formatInr,
  type BatchExpiryBucket,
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

interface ClinicExpiryPageProps {
  lang: Language;
  clinic: UseClinicStoreResult;
}

type ExpiryAction = 'quarantine' | 'writeoff' | 'return';

export const ClinicExpiryPage: React.FC<ClinicExpiryPageProps> = ({ lang, clinic }) => {
  const hi = lang === 'hi';
  const expiryWindow = clinic.clinicProfile?.expiryAlertDays || 90;
  const canManageInv = clinic.isOwner || clinic.hasPermission('manage_inventory');

  const [filter, setFilter] = useState<'attention' | BatchExpiryBucket>('attention');
  const [search, setSearch] = useState('');
  const [actionModal, setActionModal] = useState<{ batch: ClinicBatch; action: ExpiryAction } | null>(null);
  const [actionQty, setActionQty] = useState('');
  const [actionReason, setActionReason] = useState('');
  const [busy, setBusy] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const enriched = useMemo(
    () =>
      clinic.batches
        .map((batch) => ({
          batch,
          bucket: classifyBatchExpiry(batch, expiryWindow),
          daysLeft: daysUntilDate(batch.expiryDate),
          estValue: estimateBatchValue(batch),
        }))
        .sort((a, b) => a.batch.expiryDate.localeCompare(b.batch.expiryDate)),
    [clinic.batches, expiryWindow]
  );

  const summary = useMemo(() => {
    const expired = enriched.filter((e) => e.bucket === 'expired');
    const expiring = enriched.filter((e) => e.bucket === 'expiring_soon');
    const safe = enriched.filter((e) => e.bucket === 'safe');
    const quarantined = enriched.filter((e) => e.bucket === 'quarantined');
    const sumVal = (list: typeof enriched) => list.reduce((s, e) => s + e.estValue, 0);
    return {
      expiredCount: expired.length,
      expiredValue: sumVal(expired),
      expiringCount: expiring.length,
      expiringValue: sumVal(expiring),
      safeCount: safe.length,
      safeValue: sumVal(safe),
      quarantinedCount: quarantined.length,
    };
  }, [enriched]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return enriched.filter((entry) => {
      if (filter === 'attention') {
        if (!['expired', 'expiring_soon', 'quarantined'].includes(entry.bucket)) return false;
      } else if (entry.bucket !== filter) {
        return false;
      }
      if (!q) return true;
      return (
        entry.batch.brandName.toLowerCase().includes(q) ||
        entry.batch.batchNumber.toLowerCase().includes(q) ||
        (entry.batch.department || '').toLowerCase().includes(q)
      );
    });
  }, [enriched, filter, search]);

  const openAction = (batch: ClinicBatch, action: ExpiryAction) => {
    setFeedback(null);
    setActionModal({ batch, action });
    setActionQty(String(batch.quantity));
    if (action === 'quarantine') {
      setActionReason(hi ? 'एक्सपायरी समीक्षा के लिए पृथक किया गया' : 'Quarantined pending expiry review');
    } else if (action === 'writeoff') {
      setActionReason(hi ? 'समाप्त स्टॉक राइट-ऑफ' : 'Expired stock write-off');
    } else {
      setActionReason(hi ? 'आपूर्तिकर्ता को वापसी' : 'Returned to supplier before expiry');
    }
  };

  const confirmAction = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!actionModal) return;
    const { batch, action } = actionModal;
    if (!actionReason.trim()) {
      setFeedback({ type: 'err', msg: hi ? 'कृपया कारण लिखें।' : 'Please enter a reason.' });
      return;
    }

    setBusy(true);
    setFeedback(null);
    try {
      const actorName =
        clinic.currentMember?.name || clinic.user?.displayName || clinic.user?.email || 'Clinic User';
      if (action === 'quarantine') {
        await clinic.updateBatch(batch.id, {
          status: 'quarantined',
          notes: actionReason.trim().slice(0, 300),
        });
        setFeedback({
          type: 'ok',
          msg: hi
            ? `बैच ${batch.batchNumber} को पृथक (quarantined) कर दिया गया।`
            : `Batch ${batch.batchNumber} moved to quarantine.`,
        });
      } else {
        const qty = Number(actionQty);
        if (!Number.isFinite(qty) || qty <= 0 || qty > batch.quantity) {
          setFeedback({
            type: 'err',
            msg: hi
              ? `1 से ${batch.quantity} के बीच वैध मात्रा दर्ज करें।`
              : `Enter a quantity between 1 and ${batch.quantity}.`,
          });
          setBusy(false);
          return;
        }
        await clinic.recordStockMovement({
          medicineId: batch.medicineId,
          batchId: batch.id,
          actionType: action === 'writeoff' ? 'expiry_writeoff' : 'return',
          quantity: qty,
          reason: actionReason.trim(),
          performedByName: actorName,
          nextBatchStatus:
            qty === batch.quantity
              ? action === 'return'
                ? 'returned'
                : 'depleted'
              : batch.status,
        });
        setFeedback({
          type: 'ok',
          msg:
            action === 'writeoff'
              ? hi
                ? `बैच ${batch.batchNumber} से ${qty} यूनिट राइट-ऑफ किए गए।`
                : `Wrote off ${qty} unit(s) from batch ${batch.batchNumber}.`
              : hi
              ? `बैच ${batch.batchNumber} से ${qty} यूनिट वापसी दर्ज की गई।`
              : `Recorded return of ${qty} unit(s) from batch ${batch.batchNumber}.`,
        });
      }
      setActionModal(null);
    } catch (err) {
      setFeedback({ type: 'err', msg: classifyClinicError(err).message });
    } finally {
      setBusy(false);
    }
  };

  const bucketTone = (bucket: BatchExpiryBucket) => {
    if (bucket === 'expired') return 'danger';
    if (bucket === 'expiring_soon') return 'amber';
    if (bucket === 'quarantined') return 'gold';
    if (bucket === 'safe') return 'sage';
    return 'neutral';
  };

  return (
    <div className="space-y-6 fm-enter">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className={CLINIC_SECTION_HEADING}>
            {hi ? 'एक्सपायरी प्रबंधन' : 'Expiry management'}
          </h1>
          <p className="text-sm text-[var(--fm-muted)] mt-1">
            {hi
              ? `क्लिनिक अलर्ट विंडो: ${expiryWindow} दिन। कोई भी बैच बिना आपकी पुष्टि के हटाया या राइट-ऑफ नहीं होता।`
              : `Using your ${expiryWindow}-day alert window. Batches are never deleted or written off without explicit confirmation.`}
          </p>
        </div>
      </div>

      {feedback && (
        <div
          role={feedback.type === 'err' ? 'alert' : 'status'}
          className={`rounded-xl border p-3 flex items-center gap-2.5 text-sm ${
            feedback.type === 'err'
              ? 'border-[var(--fm-danger)]/35 bg-[var(--fm-danger)]/10 text-[var(--fm-danger)]'
              : 'border-[var(--fm-accent)]/35 bg-[var(--fm-accent)]/10 text-[var(--fm-accent)]'
          }`}
        >
          {feedback.type === 'err' ? (
            <AlertCircle className="w-4 h-4 shrink-0" />
          ) : (
            <CheckCircle2 className="w-4 h-4 shrink-0" />
          )}
          <span className="flex-1">{feedback.msg}</span>
          <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
            <X className="w-4 h-4" />
          </button>
        </div>
      )}

      {/* Summary Cards */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <button
          type="button"
          onClick={() => setFilter('expired')}
          className={`${CLINIC_CARD} p-4 text-left cursor-pointer ${filter === 'expired' ? 'border-[var(--fm-danger)]' : ''}`}
        >
          <p className="text-xs text-[var(--fm-muted)]">{hi ? 'समाप्त बैच' : 'Expired'}</p>
          <p className="text-2xl font-semibold tabular-nums text-[var(--fm-danger)] mt-1">
            {summary.expiredCount}
          </p>
          <p className="text-xs text-[var(--fm-muted)] tabular-nums mt-0.5">
            {summary.expiredValue > 0 ? formatInr(summary.expiredValue) : '—'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFilter('expiring_soon')}
          className={`${CLINIC_CARD} p-4 text-left cursor-pointer ${filter === 'expiring_soon' ? 'border-[var(--fm-warn)]' : ''}`}
        >
          <p className="text-xs text-[var(--fm-muted)]">
            {hi ? `${expiryWindow} दिन में समाप्त` : `Expiring ≤ ${expiryWindow}d`}
          </p>
          <p className="text-2xl font-semibold tabular-nums text-[var(--fm-warn)] mt-1">
            {summary.expiringCount}
          </p>
          <p className="text-xs text-[var(--fm-muted)] tabular-nums mt-0.5">
            {summary.expiringValue > 0 ? formatInr(summary.expiringValue) : '—'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFilter('quarantined')}
          className={`${CLINIC_CARD} p-4 text-left cursor-pointer ${filter === 'quarantined' ? 'border-[#D0B17B]' : ''}`}
        >
          <p className="text-xs text-[var(--fm-muted)]">{hi ? 'पृथक (Quarantined)' : 'Quarantined'}</p>
          <p className="text-2xl font-semibold tabular-nums text-[var(--fm-text)] mt-1">
            {summary.quarantinedCount}
          </p>
          <p className="text-xs text-[var(--fm-muted)] mt-0.5">
            {hi ? 'समीक्षा लंबित' : 'Awaiting action'}
          </p>
        </button>

        <button
          type="button"
          onClick={() => setFilter('safe')}
          className={`${CLINIC_CARD} p-4 text-left cursor-pointer ${filter === 'safe' ? 'border-[var(--fm-accent)]' : ''}`}
        >
          <p className="text-xs text-[var(--fm-muted)]">{hi ? 'सुरक्षित बैच' : 'Safe'}</p>
          <p className="text-2xl font-semibold tabular-nums text-[var(--fm-accent)] mt-1">
            {summary.safeCount}
          </p>
          <p className="text-xs text-[var(--fm-muted)] tabular-nums mt-0.5">
            {summary.safeValue > 0 ? formatInr(summary.safeValue) : '—'}
          </p>
        </button>
      </div>

      {/* Filters */}
      <div className="flex flex-col sm:flex-row gap-3 items-stretch sm:items-center justify-between">
        <div className="flex flex-wrap gap-1.5">
          {(
            [
              ['attention', hi ? 'ध्यान आवश्यक' : 'Needs attention'],
              ['expired', hi ? 'समाप्त' : 'Expired'],
              ['expiring_soon', hi ? 'जल्द समाप्त' : 'Expiring soon'],
              ['quarantined', hi ? 'पृथक' : 'Quarantined'],
              ['safe', hi ? 'सुरक्षित' : 'Safe'],
              ['depleted', hi ? 'खाली / पूर्ण' : 'Depleted'],
              ['returned', hi ? 'लौटाए गए' : 'Returned'],
            ] as const
          ).map(([key, label]) => (
            <button
              key={key}
              type="button"
              onClick={() => setFilter(key)}
              className={`min-h-[34px] px-3 rounded-lg text-xs font-medium transition-colors cursor-pointer ${
                filter === key
                  ? 'bg-[var(--fm-accent)] text-[#FFFCF6]'
                  : 'border border-[var(--fm-border)] bg-[var(--fm-surface)] text-[var(--fm-text-soft)] hover:bg-[var(--fm-surface-2)]'
              }`}
            >
              {label}
            </button>
          ))}
        </div>

        <div className="relative sm:w-64">
          <Search className="w-4 h-4 text-[var(--fm-muted)] absolute left-3 top-1/2 -translate-y-1/2" />
          <input
            type="search"
            value={search}
            onChange={(e) => setSearch(e.target.value)}
            placeholder={hi ? 'दवा या बैच खोजें…' : 'Search medicine or batch…'}
            className={`${CLINIC_INPUT} pl-9`}
          />
        </div>
      </div>

      {/* Table */}
      <div className={`${CLINIC_CARD} overflow-hidden`}>
        {filtered.length === 0 ? (
          <div className="py-12 px-4 text-center space-y-2">
            <CalendarClock className="w-8 h-8 text-[var(--fm-muted)] mx-auto" />
            <p className="text-sm font-medium text-[var(--fm-text)]">
              {hi ? 'इस फ़िल्टर में कोई बैच नहीं मिला' : 'No batches match this filter'}
            </p>
            <p className="text-xs text-[var(--fm-muted)]">
              {clinic.batches.length === 0
                ? hi
                  ? 'इन्वेंटरी से अपना पहला बैच जोड़ने के बाद यहाँ एक्सपायरी स्थिति दिखेगी।'
                  : 'Add batches in Inventory to track expiry dates and risk exposure here.'
                : hi
                ? 'अन्य स्थिति चुनकर सभी बैच देखें।'
                : 'Switch filter tabs to inspect other batches.'}
            </p>
          </div>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-[var(--fm-surface-2)]/60">
                  <th className={CLINIC_TABLE_TH}>{hi ? 'दवा / बैच' : 'Medicine & batch'}</th>
                  <th className={CLINIC_TABLE_TH}>{hi ? 'एक्सपायरी' : 'Expiry'}</th>
                  <th className={CLINIC_TABLE_TH}>{hi ? 'मात्रा' : 'Qty'}</th>
                  <th className={CLINIC_TABLE_TH}>{hi ? 'अनुमानित मूल्य' : 'Est. value'}</th>
                  <th className={CLINIC_TABLE_TH}>{hi ? 'स्थिति' : 'Status'}</th>
                  {canManageInv && <th className={`${CLINIC_TABLE_TH} text-right`}>{hi ? 'कार्रवाई' : 'Actions'}</th>}
                </tr>
              </thead>
              <tbody>
                {filtered.map(({ batch, bucket, daysLeft, estValue }) => {
                  const lockedByRule = batch.status === 'expired';
                  return (
                    <tr key={batch.id} className="hover:bg-[var(--fm-surface-2)]/40 transition-colors">
                      <td className={CLINIC_TABLE_TD}>
                        <p className="font-medium text-[var(--fm-text)]">{batch.brandName}</p>
                        <p className="text-xs text-[var(--fm-muted)] font-mono">
                          {batch.batchNumber}
                          {batch.department ? ` · ${batch.department}` : ''}
                        </p>
                      </td>
                      <td className={`${CLINIC_TABLE_TD} tabular-nums whitespace-nowrap`}>
                        <p>{batch.expiryDate}</p>
                        <p className="text-xs text-[var(--fm-muted)]">
                          {daysLeft < 0
                            ? hi
                              ? `${Math.abs(daysLeft)} दिन पहले समाप्त`
                              : `${Math.abs(daysLeft)}d overdue`
                            : daysLeft === 0
                            ? hi
                              ? 'आज समाप्त'
                              : 'Today'
                            : hi
                            ? `${daysLeft} दिन शेष`
                            : `${daysLeft}d left`}
                        </p>
                      </td>
                      <td className={`${CLINIC_TABLE_TD} tabular-nums font-medium`}>{batch.quantity}</td>
                      <td className={`${CLINIC_TABLE_TD} tabular-nums`}>
                        {estValue > 0 ? formatInr(estValue) : '—'}
                      </td>
                      <td className={CLINIC_TABLE_TD}>
                        <span className={`inline-flex px-2 py-0.5 rounded-md text-xs font-medium ${statusChipClass(bucketTone(bucket))}`}>
                          {bucket === 'expiring_soon'
                            ? hi
                              ? 'जल्द समाप्त'
                              : 'Expiring soon'
                            : bucket === 'expired'
                            ? hi
                              ? 'समाप्त'
                              : 'Expired'
                            : bucket === 'safe'
                            ? hi
                              ? 'सुरक्षित'
                              : 'Safe'
                            : CLINIC_BATCH_STATUS_LABELS[batch.status][lang]}
                        </span>
                      </td>
                      {canManageInv && (
                        <td className={`${CLINIC_TABLE_TD} text-right whitespace-nowrap`}>
                          {batch.quantity > 0 && !lockedByRule ? (
                            <div className="inline-flex items-center gap-1.5">
                              {batch.status !== 'quarantined' && (
                                <button
                                  type="button"
                                  onClick={() => openAction(batch, 'quarantine')}
                                  className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg border border-[var(--fm-border)] bg-[var(--fm-surface)] hover:bg-[var(--fm-surface-2)] text-xs font-medium cursor-pointer"
                                  title={hi ? 'पृथक करें' : 'Quarantine'}
                                >
                                  <ShieldAlert className="w-3.5 h-3.5 text-[var(--fm-warn)]" />
                                  {hi ? 'पृथक' : 'Quarantine'}
                                </button>
                              )}
                              <button
                                type="button"
                                onClick={() => openAction(batch, 'return')}
                                className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg border border-[var(--fm-border)] bg-[var(--fm-surface)] hover:bg-[var(--fm-surface-2)] text-xs font-medium cursor-pointer"
                                title={hi ? 'आपूर्तिकर्ता वापसी' : 'Return'}
                              >
                                <Undo2 className="w-3.5 h-3.5 text-[var(--fm-accent)]" />
                                {hi ? 'वापसी' : 'Return'}
                              </button>
                              <button
                                type="button"
                                onClick={() => openAction(batch, 'writeoff')}
                                className="inline-flex items-center gap-1 min-h-[32px] px-2.5 rounded-lg border border-[var(--fm-danger)]/35 bg-[var(--fm-danger)]/10 hover:bg-[var(--fm-danger)]/15 text-xs font-medium text-[var(--fm-danger)] cursor-pointer"
                                title={hi ? 'राइट-ऑफ' : 'Write off'}
                              >
                                <Trash2 className="w-3.5 h-3.5" />
                                {hi ? 'राइट-ऑफ' : 'Write off'}
                              </button>
                            </div>
                          ) : lockedByRule ? (
                            <span className="text-[11px] text-[var(--fm-muted)]">
                              {hi ? 'लॉक्ड (समाप्त)' : 'Locked (expired)'}
                            </span>
                          ) : (
                            <span className="text-[11px] text-[var(--fm-muted)]">—</span>
                          )}
                        </td>
                      )}
                    </tr>
                  );
                })}
              </tbody>
            </table>
          </div>
        )}
      </div>

      {/* Explicit confirmation modal */}
      {actionModal && (
        <div
          className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4"
          role="dialog"
          aria-modal="true"
        >
          <form onSubmit={confirmAction} className={`${CLINIC_CARD} w-full max-w-md p-6 space-y-4`}>
            <div className="flex items-start justify-between gap-2">
              <div>
                <h2 className="text-lg font-semibold text-[var(--fm-text)]">
                  {actionModal.action === 'quarantine'
                    ? hi
                      ? 'बैच को पृथक करने की पुष्टि करें'
                      : 'Confirm quarantine'
                    : actionModal.action === 'writeoff'
                    ? hi
                      ? 'एक्सपायरी राइट-ऑफ की पुष्टि करें'
                      : 'Confirm expiry write-off'
                    : hi
                    ? 'आपूर्तिकर्ता वापसी की पुष्टि करें'
                    : 'Confirm supplier return'}
                </h2>
                <p className="text-xs text-[var(--fm-muted)] mt-0.5">
                  {actionModal.batch.brandName} · Batch {actionModal.batch.batchNumber} ({actionModal.batch.quantity} units)
                </p>
              </div>
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className="p-1 rounded-lg hover:bg-[var(--fm-surface-2)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            {actionModal.action !== 'quarantine' && (
              <div>
                <label className={CLINIC_LABEL} htmlFor="expiry-action-qty">
                  {hi ? `मात्रा (अधिकतम ${actionModal.batch.quantity})` : `Quantity (max ${actionModal.batch.quantity})`}
                </label>
                <input
                  id="expiry-action-qty"
                  type="number"
                  min={1}
                  max={actionModal.batch.quantity}
                  required
                  value={actionQty}
                  onChange={(e) => setActionQty(e.target.value)}
                  className={`${CLINIC_INPUT} tabular-nums`}
                />
              </div>
            )}

            <div>
              <label className={CLINIC_LABEL} htmlFor="expiry-action-reason">
                {hi ? 'कारण / टिप्पणी (ऑडिट लॉग में सहेजा जाएगा)' : 'Reason / audit note'}
              </label>
              <textarea
                id="expiry-action-reason"
                rows={3}
                maxLength={240}
                required
                value={actionReason}
                onChange={(e) => setActionReason(e.target.value)}
                className={CLINIC_INPUT}
              />
            </div>

            <div className="flex items-center justify-end gap-2 pt-2">
              <button
                type="button"
                onClick={() => setActionModal(null)}
                className={CLINIC_BTN_SECONDARY}
              >
                {hi ? 'रद्द करें' : 'Cancel'}
              </button>
              <button
                type="submit"
                disabled={busy}
                className={actionModal.action === 'writeoff' ? CLINIC_BTN_DANGER : CLINIC_BTN_PRIMARY}
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                {hi ? 'पुष्टि करें' : 'Confirm action'}
              </button>
            </div>
          </form>
        </div>
      )}
    </div>
  );
};
