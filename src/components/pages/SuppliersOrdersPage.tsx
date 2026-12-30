import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Lock,
  MapPin,
  Search,
  ShieldAlert,
  ShieldCheck,
  Sparkles,
  Unlock,
} from 'lucide-react';
import { postJson } from '../../lib/apiClient';
import { findCatalogueMatches } from '../../lib/catalogue';
import { rankSuppliersDeterministically } from '../../lib/fairReachRanking';
import { getText } from '../../lib/i18n';
import {
  DELIVERY_FEEDBACK_ISSUE_CATEGORIES,
  formatFeedbackOutcomeLabel,
  formatIssueCategoryLabel,
  formatReviewStatusLabel,
} from '../../lib/deliveryFeedback';
import {
  DELIVERY_ISSUE_SUGGESTIONS,
  DELIVERY_STATUS_OPTIONS,
  encodeOrderDeliveryUpdate,
  parseOrderDelivery,
  type DeliveryUpdateStatus,
} from '../../lib/orderDeliveryStatus';
import {
  DELIVERY_FEEDBACK_NOTE_MAX_LENGTH,
  DELIVERY_FEEDBACK_REVIEW_REASON_MAX_LENGTH,
  type DeliveryFeedbackIssueCategory,
  type DeliveryFeedbackOutcome,
  type DeliveryFeedbackRecord,
  type DeliveryFeedbackReviewStatus,
  type Language,
  type MedicineItem,
  type PoolRequest,
  type ProcurementPoolItem,
  type SupplierOrder,
  type SupplierProfile,
} from '../../types/fairmeds';
import { VoiceCaptureButton } from '../VoiceCaptureButton';
import { PoolProgressRing } from '../ApothecaryCharts';

export interface PoolPrefillDraft {
  medicineName: string;
  composition?: string;
  strength?: string;
  dosageForm?: string;
  packSize?: string;
  quantity: number;
  maxUnitPrice?: number;
  requiredByDate?: string;
}

interface SuppliersOrdersPageProps {
  lang: Language;
  medicines: MedicineItem[];
  suppliers: SupplierProfile[];
  supplierOrders: SupplierOrder[];
  deliveryFeedback?: DeliveryFeedbackRecord[];
  isPreviewMode?: boolean;
  isAdminReviewer?: boolean;
  pools: ProcurementPoolItem[];
  poolRequests: PoolRequest[];
  tabOverride?: 'suppliers' | 'group_orders';
  tabNonce?: number;
  prefilledPoolDraft?: PoolPrefillDraft | null;
  onClearPoolPrefill?: () => void;
  onPlaceOrder: (supplier: SupplierProfile, itemsSummary: string, totalAmount: number) => Promise<void>;
  onConfirmDelivery: (
    order: SupplierOrder,
    ok: boolean,
    note?: string,
    statusOverride?: SupplierOrder['status']
  ) => Promise<void>;
  onSubmitFeedback?: (
    order: SupplierOrder,
    input: {
      outcome: DeliveryFeedbackOutcome;
      issueCategories?: DeliveryFeedbackIssueCategory[];
      note?: string;
    }
  ) => Promise<DeliveryFeedbackRecord>;
  onReviewFeedback?: (
    feedbackId: string,
    decision: Exclude<DeliveryFeedbackReviewStatus, 'pending'>,
    reviewReason: string
  ) => Promise<void>;
  onJoinPool: (poolId: string, quantity: number, maxUnitPrice: number) => Promise<void>;
  onApproveRfq: (poolId: string, rfqDraftText: string) => Promise<void>;
}

export const SuppliersOrdersPage: React.FC<SuppliersOrdersPageProps> = ({
  lang,
  medicines,
  suppliers,
  supplierOrders,
  deliveryFeedback = [],
  isPreviewMode = false,
  isAdminReviewer = false,
  pools,
  poolRequests,
  tabOverride,
  tabNonce,
  prefilledPoolDraft,
  onClearPoolPrefill,
  onPlaceOrder,
  onConfirmDelivery,
  onSubmitFeedback,
  onReviewFeedback,
  onJoinPool,
  onApproveRfq,
}) => {
  const txt = getText(lang);
  const [tab, setTab] = useState<'suppliers' | 'group_orders'>(tabOverride || 'suppliers');
  const [search, setSearch] = useState('');
  const [rankMode, setRankMode] = useState<'fair' | 'distance' | 'orders'>('fair');
  const [onlyNewSmall, setOnlyNewSmall] = useState(false);

  // Order confirmation modal state
  const [orderingSupplier, setOrderingSupplier] = useState<SupplierProfile | null>(null);
  const [orderItems, setOrderItems] = useState('Dolo 650 (20 strips), Pan-D (10 strips)');
  const [orderAmount, setOrderAmount] = useState(1950);

  // Group Order requirement state
  const [joinPoolId, setJoinPoolId] = useState(
    pools.find((p) => p.status === 'collecting')?.id || pools[0]?.id || ''
  );
  const [demandMedicineName, setDemandMedicineName] = useState('Telma 40 Tablet');
  const [demandStrength, setDemandStrength] = useState('40 mg');
  const [demandForm, setDemandForm] = useState('Tablet');
  const [demandPackSize, setDemandPackSize] = useState('15 Tablets / Strip');
  const [joinQty, setJoinQty] = useState(50);
  const [joinMaxPrice, setJoinMaxPrice] = useState(138);
  const [requiredByDate, setRequiredByDate] = useState('');
  const [demandNlText, setDemandNlText] = useState('');
  const [interpretingDemand, setInterpretingDemand] = useState(false);
  const [demandError, setDemandError] = useState<string | null>(null);
  const [confirmJoin, setConfirmJoin] = useState(false);

  // RFQ Review modal state
  const [rfqReviewPool, setRfqReviewPool] = useState<ProcurementPoolItem | null>(null);
  const [rfqText, setRfqText] = useState('');
  const [notice, setNotice] = useState<string | null>(null);

  // Recent Orders & Delivery Updates state
  const [orderFilter, setOrderFilter] = useState<'all' | 'pending' | 'received' | 'issues'>('all');
  const [editingOrderId, setEditingOrderId] = useState<string | null>(null);
  const [editDeliveryStatus, setEditDeliveryStatus] =
    useState<DeliveryUpdateStatus>('received_on_time');
  const [editDeliveryNote, setEditDeliveryNote] = useState('');
  const [savingOrderId, setSavingOrderId] = useState<string | null>(null);
  const [orderError, setOrderError] = useState<string | null>(null);

  // Structured Delivery Feedback state (decoupled from order workflow status)
  const [feedbackOrderId, setFeedbackOrderId] = useState<string | null>(null);
  const [fbOutcome, setFbOutcome] = useState<DeliveryFeedbackOutcome>('on_time');
  const [fbIssues, setFbIssues] = useState<DeliveryFeedbackIssueCategory[]>([]);
  const [fbNote, setFbNote] = useState('');
  const [submittingFbOrderId, setSubmittingFbOrderId] = useState<string | null>(null);
  const [fbError, setFbError] = useState<string | null>(null);

  // Reviewer controls state (Demo Only in preview mode; verified admin only in live mode)
  const [reviewingFeedbackId, setReviewingFeedbackId] = useState<string | null>(null);
  const [reviewReasonDraft, setReviewReasonDraft] = useState('');
  const [savingReviewId, setSavingReviewId] = useState<string | null>(null);
  const [reviewError, setReviewError] = useState<string | null>(null);

  const feedbackByOrderId = useMemo(() => {
    const map = new Map<string, DeliveryFeedbackRecord>();
    for (const fb of deliveryFeedback) {
      if (!map.has(fb.orderId)) {
        map.set(fb.orderId, fb);
      }
    }
    return map;
  }, [deliveryFeedback]);

  const selectedPool = useMemo(
    () => pools.find((p) => p.id === joinPoolId) || pools[0] || null,
    [pools, joinPoolId]
  );

  useEffect(() => {
    if (tabOverride) {
      setTab(tabOverride);
    }
  }, [tabOverride, tabNonce]);

  useEffect(() => {
    if (prefilledPoolDraft) {
      setTab('group_orders');
      setDemandMedicineName(prefilledPoolDraft.medicineName);
      if (prefilledPoolDraft.strength) setDemandStrength(prefilledPoolDraft.strength);
      if (prefilledPoolDraft.dosageForm) setDemandForm(prefilledPoolDraft.dosageForm);
      if (prefilledPoolDraft.packSize) setDemandPackSize(prefilledPoolDraft.packSize);
      if (prefilledPoolDraft.quantity > 0) setJoinQty(prefilledPoolDraft.quantity);
      if (prefilledPoolDraft.maxUnitPrice) setJoinMaxPrice(prefilledPoolDraft.maxUnitPrice);
      if (prefilledPoolDraft.requiredByDate) setRequiredByDate(prefilledPoolDraft.requiredByDate);

      const matchedPool = pools.find(
        (p) =>
          p.medicineName.toLowerCase().includes(prefilledPoolDraft.medicineName.toLowerCase()) ||
          prefilledPoolDraft.medicineName.toLowerCase().includes(p.medicineName.split(' ')[0].toLowerCase())
      );
      if (matchedPool) {
        setJoinPoolId(matchedPool.id);
        setJoinMaxPrice(matchedPool.baselineUnitPrice);
      }
      setConfirmJoin(true);
    }
  }, [prefilledPoolDraft, pools]);

  // Deterministic Bayesian Ranking (strictly consumes confirmed structured feedback only)
  const deterministicRanked = useMemo(
    () => rankSuppliersDeterministically(suppliers, supplierOrders, deliveryFeedback),
    [suppliers, supplierOrders, deliveryFeedback]
  );

  const visibleSuppliers = useMemo(() => {
    const q = search.trim().toLowerCase();
    const list = deterministicRanked.filter((item) => {
      const s = item.supplier;
      if (onlyNewSmall && !s.isNewSmallSupplier) return false;
      if (!q) return true;
      return (
        s.name.toLowerCase().includes(q) ||
        s.locality.toLowerCase().includes(q) ||
        s.specialties.some((sp) => sp.toLowerCase().includes(q)) ||
        s.catalogSummary.some((c) => c.toLowerCase().includes(q))
      );
    });

    if (rankMode === 'distance') {
      return [...list].sort((a, b) => a.supplier.distanceKm - b.supplier.distanceKm);
    }
    if (rankMode === 'orders') {
      return [...list].sort((a, b) => b.confirmedOrdersCount - a.confirmedOrdersCount);
    }
    return list;
  }, [deterministicRanked, search, rankMode, onlyNewSmall]);

  const handlePoolSelectChange = (poolId: string) => {
    setJoinPoolId(poolId);
    const pool = pools.find((p) => p.id === poolId);
    if (pool) {
      setDemandMedicineName(pool.medicineName);
      setDemandStrength(pool.strength);
      setJoinMaxPrice(pool.baselineUnitPrice);
      const cat = findCatalogueMatches(pool.medicineName)[0];
      if (cat) {
        setDemandForm(cat.dosageForm);
        setDemandPackSize(cat.packSize);
      }
    }
  };

  const handleInterpretDemand = async (rawText: string) => {
    const text = rawText.trim();
    if (!text) return;
    setDemandNlText(text);
    setInterpretingDemand(true);
    setDemandError(null);
    try {
      const data = await postJson<{
        medicineName?: string;
        strength?: string;
        dosageForm?: string;
        packSize?: string;
        quantity?: number;
        requiredByDate?: string;
        needsClarification?: boolean;
        clarificationPrompt?: string;
      }>('/api/ai/interpret-pool-demand', { text });

      if (data.needsClarification) {
        setDemandError(data.clarificationPrompt || 'Please specify medicine name and quantity.');
        return;
      }

      const medName = data.medicineName || '';
      setDemandMedicineName(medName);
      const cat = findCatalogueMatches(medName)[0];
      setDemandStrength(data.strength || cat?.strength || '');
      setDemandForm(data.dosageForm || cat?.dosageForm || 'Tablet');
      setDemandPackSize(data.packSize || cat?.packSize || 'Standard Strip');
      if (typeof data.quantity === 'number' && data.quantity > 0) setJoinQty(data.quantity);
      if (data.requiredByDate) setRequiredByDate(data.requiredByDate);

      const poolMatch = pools.find(
        (p) =>
          p.medicineName.toLowerCase().includes(medName.toLowerCase()) ||
          medName.toLowerCase().includes(p.medicineName.split(' ')[0].toLowerCase())
      );
      if (poolMatch) {
        setJoinPoolId(poolMatch.id);
        setJoinMaxPrice(poolMatch.baselineUnitPrice);
      }
      setConfirmJoin(true);
    } catch (err) {
      setDemandError(err instanceof Error ? err.message : 'Unable to parse demand text.');
    } finally {
      setInterpretingDemand(false);
    }
  };

  const catalogueSuggestions = useMemo(
    () => findCatalogueMatches(demandMedicineName),
    [demandMedicineName]
  );

  const visibleOrders = useMemo(() => {
    const parsed = supplierOrders.map((ord) => ({ ord, info: parseOrderDelivery(ord) }));
    if (orderFilter === 'pending') {
      return parsed.filter(({ info }) => info.deliveryStatus === 'not_yet_received');
    }
    if (orderFilter === 'received') {
      return parsed.filter(
        ({ info }) =>
          info.deliveryStatus === 'received_on_time' || info.deliveryStatus === 'received_late'
      );
    }
    if (orderFilter === 'issues') {
      return parsed.filter(
        ({ info }) =>
          info.deliveryStatus === 'received_with_issues' ||
          info.deliveryStatus === 'disputed' ||
          info.deliveryStatus === 'received_late'
      );
    }
    return parsed;
  }, [supplierOrders, orderFilter]);

  const openOrderEditor = (ord: SupplierOrder) => {
    const parsed = parseOrderDelivery(ord);
    setEditingOrderId(ord.id);
    setEditDeliveryStatus(parsed.deliveryStatus);
    setEditDeliveryNote(parsed.note);
  };

  const handleSaveDeliveryUpdate = async (ord: SupplierOrder) => {
    const encoded = encodeOrderDeliveryUpdate(editDeliveryStatus, editDeliveryNote);
    setSavingOrderId(ord.id);
    setOrderError(null);
    try {
      await onConfirmDelivery(
        ord,
        encoded.onTimeAndAccurate,
        encoded.disputeReason,
        encoded.status
      );
      setNotice(
        `Order workflow status updated for ${ord.supplierName}: ${encoded.label}. Submit delivery feedback separately for FairReach reliability review.`
      );
      setEditingOrderId(null);
      setEditDeliveryNote('');
    } catch (err) {
      setOrderError(err instanceof Error ? err.message : 'Unable to save order status update.');
    } finally {
      setSavingOrderId(null);
    }
  };

  const toggleFeedbackIssue = (cat: DeliveryFeedbackIssueCategory) => {
    setFbIssues((prev) =>
      prev.includes(cat) ? prev.filter((item) => item !== cat) : [...prev, cat]
    );
  };

  const openFeedbackForm = (ord: SupplierOrder) => {
    const parsed = parseOrderDelivery(ord);
    setFeedbackOrderId(ord.id);
    setFbError(null);
    if (parsed.deliveryStatus === 'received_late') {
      setFbOutcome('late');
      setFbIssues(['late_delivery']);
    } else if (
      parsed.deliveryStatus === 'received_with_issues' ||
      parsed.deliveryStatus === 'disputed'
    ) {
      setFbOutcome('received_with_issues');
      setFbIssues([]);
    } else if (parsed.deliveryStatus === 'not_yet_received') {
      setFbOutcome('not_yet_received');
      setFbIssues([]);
    } else {
      setFbOutcome('on_time');
      setFbIssues([]);
    }
    setFbNote('');
  };

  const handleSubmitFeedback = async (ord: SupplierOrder) => {
    if (!onSubmitFeedback) return;
    setSubmittingFbOrderId(ord.id);
    setFbError(null);
    try {
      await onSubmitFeedback(ord, {
        outcome: fbOutcome,
        issueCategories: fbOutcome === 'on_time' ? [] : fbIssues,
        note: fbNote,
      });
      setNotice(
        `Delivery feedback submitted for ${ord.supplierName}. It is pending review and does not change the supplier ranking until confirmed.`
      );
      setFeedbackOrderId(null);
      setFbNote('');
      setFbIssues([]);
    } catch (err) {
      setFbError(err instanceof Error ? err.message : 'Unable to submit delivery feedback.');
    } finally {
      setSubmittingFbOrderId(null);
    }
  };

  const handleReviewDecision = async (
    fb: DeliveryFeedbackRecord,
    decision: Exclude<DeliveryFeedbackReviewStatus, 'pending'>
  ) => {
    if (!onReviewFeedback) return;
    setSavingReviewId(fb.id);
    setReviewError(null);
    try {
      await onReviewFeedback(fb.id, decision, reviewReasonDraft);
      setNotice(
        isPreviewMode
          ? `Demo review saved (${formatReviewStatusLabel(decision)}). Not real supplier verification.`
          : `Delivery feedback marked ${formatReviewStatusLabel(decision)}.`
      );
      setReviewingFeedbackId(null);
      setReviewReasonDraft('');
    } catch (err) {
      setReviewError(err instanceof Error ? err.message : 'Unable to record review decision.');
    } finally {
      setSavingReviewId(null);
    }
  };

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-[var(--fm-border)]">
        <h1 className="text-2xl font-semibold text-[var(--fm-heading)] font-display">
          {txt.supTitle}
        </h1>
        <p className="text-sm text-[var(--fm-text-soft)] mt-1">{txt.supDesc}</p>
      </div>

      {/* Clearly Separated Two Areas */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[var(--fm-surface-alt)] border border-[var(--fm-border)] rounded-lg">
        <button
          type="button"
          onClick={() => setTab('suppliers')}
          className={`min-h-[40px] px-4 py-2 text-sm font-semibold rounded-md whitespace-nowrap transition-colors cursor-pointer ${
            tab === 'suppliers'
              ? 'bg-[var(--fm-surface)] text-[var(--fm-heading)] shadow-sm'
              : 'text-[var(--fm-muted)] hover:text-[var(--fm-heading)]'
          }`}
        >
          {txt.tabSuppliers}
        </button>
        <button
          type="button"
          onClick={() => setTab('group_orders')}
          className={`min-h-[40px] px-4 py-2 text-sm font-semibold rounded-md whitespace-nowrap transition-colors cursor-pointer ${
            tab === 'group_orders'
              ? 'bg-[var(--fm-surface)] text-[var(--fm-heading)] shadow-sm'
              : 'text-[var(--fm-muted)] hover:text-[var(--fm-heading)]'
          }`}
        >
          {txt.tabGroupOrders}
        </button>
      </div>

      {notice && (
        <div className="bg-[var(--fm-success-bg)] border border-[var(--fm-success-border)] text-[var(--fm-success-fg)] px-4 py-3 rounded-xl text-sm flex items-center justify-between gap-2">
          <span className="font-medium">{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-xs underline shrink-0 cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* AREA 1: FIND SUPPLIERS (FAIRREACH — DETERMINISTIC BAYESIAN RANKING) */}
      {tab === 'suppliers' && (
        <div className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[var(--fm-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search supplier name, location, or product..."
                className="w-full min-h-[44px] pl-10 pr-4 border border-[var(--fm-border-strong)] rounded-lg text-sm"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <label className="inline-flex items-center gap-2 text-xs font-semibold text-[var(--fm-text)] bg-[var(--fm-surface)] border border-[var(--fm-border)] px-3 min-h-[42px] rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyNewSmall}
                  onChange={(e) => setOnlyNewSmall(e.target.checked)}
                  className="rounded border-[var(--fm-border-strong)]"
                />
                <span>New Small Suppliers</span>
              </label>

              <select
                value={rankMode}
                onChange={(e) => setRankMode(e.target.value as typeof rankMode)}
                className="min-h-[42px] px-3 border border-[var(--fm-border-strong)] rounded-lg text-xs font-semibold"
              >
                <option value="fair">Sort: Deterministic Bayesian Fair Rank</option>
                <option value="distance">Sort: Nearest Location</option>
                <option value="orders">Sort: Most Confirmed Orders</option>
              </select>
            </div>
          </div>

          <div className="bg-[var(--fm-info-bg)]/65 border border-[var(--fm-info-border)] rounded-xl px-4 py-3 text-xs text-[var(--fm-info-fg)]">
            <strong className="text-[var(--fm-heading)]">How FairReach Ranks Suppliers (Deterministic Formula — No AI Bias):</strong>{' '}
            Uses Bayesian smoothing <span className="font-mono font-semibold">Smoothed = (s + 10 × p) / (n + 10)</span> on verified on-time & correct deliveries, Drug Licence & GST status, and distance. Smaller and newer suppliers remain eligible without any minimum delivery cutoff, and rankings cannot be bought.
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {visibleSuppliers.map((ranked, idx) => {
              const s = ranked.supplier;
              const dlVerified = s.drugLicenceStatus === 'verified';
              const gstVerified = s.gstStatus === 'verified';
              return (
                <article
                  key={s.id}
                  className="fm-card fm-card-interactive rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div className="min-w-0">
                        <div className="flex flex-wrap items-center gap-1.5">
                          <span className="inline-flex items-center gap-1.5 text-[0.6875rem] font-mono font-semibold px-2.5 py-0.5 rounded-md bg-[var(--fm-info-bg)] border border-[var(--fm-info-border)] text-[var(--fm-info-fg)] tabular-nums">
                            #{idx + 1} · Score {ranked.deterministicScore.toFixed(1)}
                          </span>
                          <span
                            className={`inline-flex items-center text-[0.6875rem] font-mono font-bold px-2 py-0.5 rounded-md border ${
                              ranked.grade === 'A'
                                ? 'bg-[var(--fm-success-bg)] border-[var(--fm-success-border)] text-[var(--fm-success-fg)]'
                                : ranked.grade === 'B'
                                ? 'bg-[var(--fm-info-bg)] border-[var(--fm-info-border)] text-[var(--fm-info-fg)]'
                                : ranked.grade === 'C'
                                ? 'bg-[var(--fm-warn-bg)] border-[var(--fm-warn-border)] text-[var(--fm-warn-fg)]'
                                : 'bg-[var(--fm-danger-bg)] border-[var(--fm-danger-border)] text-[var(--fm-danger-fg)]'
                            }`}
                          >
                            Grade {ranked.grade}
                          </span>
                        </div>
                        <h3 className="text-base font-semibold text-[var(--fm-heading)] mt-2">
                          {s.name}
                        </h3>
                        <p className="text-xs text-[var(--fm-muted)] mt-0.5 flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {s.locality}, {s.city} ({s.distanceKm} km)
                          </span>
                        </p>
                      </div>
                      {s.isNewSmallSupplier && (
                        <span className="text-[0.6875rem] font-semibold px-2 py-0.5 rounded-md border border-[var(--fm-cyan-border)] bg-[var(--fm-cyan-bg)] text-[var(--fm-accent)] shrink-0">
                          New Supplier
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-x-4 gap-y-1.5 text-xs">
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          dlVerified ? 'text-[var(--fm-success-fg)]' : 'text-[var(--fm-warn-fg)]'
                        }`}
                      >
                        {dlVerified ? (
                          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>Drug Licence: {s.drugLicenceStatus}</span>
                      </span>
                      <span
                        className={`inline-flex items-center gap-1 font-semibold ${
                          gstVerified ? 'text-[var(--fm-success-fg)]' : 'text-[var(--fm-warn-fg)]'
                        }`}
                      >
                        {gstVerified ? (
                          <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
                        ) : (
                          <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
                        )}
                        <span>GST: {s.gstStatus}</span>
                      </span>
                    </div>

                    {/* Transparent Trust Passport */}
                    <div className="border border-[var(--fm-info-border)] bg-[var(--fm-surface-2)] rounded-xl p-3.5 text-xs space-y-2.5">
                      <div className="flex flex-wrap items-center justify-between gap-2">
                        <div className="flex flex-wrap items-center gap-2">
                          <span className="font-semibold text-[var(--fm-heading)]">Trust Passport</span>
                          <span
                            className={`inline-flex items-center text-[0.6875rem] font-semibold px-2 py-0.5 rounded-md border ${
                              ranked.verificationTone === 'success'
                                ? 'bg-[var(--fm-success-bg)] border-[var(--fm-success-border)] text-[var(--fm-success-fg)]'
                                : ranked.verificationTone === 'warn'
                                ? 'bg-[var(--fm-warn-bg)] border-[var(--fm-warn-border)] text-[var(--fm-warn-fg)]'
                                : 'bg-[var(--fm-danger-bg)] border-[var(--fm-danger-border)] text-[var(--fm-danger-fg)]'
                            }`}
                          >
                            {ranked.verificationStatus}
                          </span>
                        </div>
                        <span className="font-mono text-[var(--fm-text-soft)] tabular-nums">
                          {ranked.confirmedOrdersCount} confirmed
                          {ranked.faultBreakdown.lateCount > 0 ? ` · ${ranked.faultBreakdown.lateCount} late` : ''}
                          {ranked.disputedOrdersCount > 0 ? ` · ${ranked.disputedOrdersCount} disputed` : ''}
                          {ranked.unconfirmedOrdersCount > 0
                            ? ` · ${ranked.unconfirmedOrdersCount} pending`
                            : ''}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-3">
                        <div>
                          <div className="flex justify-between font-mono text-[0.6875rem] text-[var(--fm-text)] tabular-nums">
                            <span>On-Time</span>
                            <strong className="text-[var(--fm-success-fg)]">
                              {ranked.smoothedOnTimeRate}%
                            </strong>
                          </div>
                          <div className="mt-1 h-1.5 rounded-full bg-[var(--fm-chart-track)] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[var(--fm-chart-healthy)]"
                              style={{ width: `${Math.min(100, ranked.smoothedOnTimeRate)}%` }}
                            />
                          </div>
                        </div>
                        <div>
                          <div className="flex justify-between font-mono text-[0.6875rem] text-[var(--fm-text)] tabular-nums">
                            <span>Accuracy</span>
                            <strong className="text-[var(--fm-info-fg)]">
                              {ranked.smoothedCorrectRate}%
                            </strong>
                          </div>
                          <div className="mt-1 h-1.5 rounded-full bg-[var(--fm-chart-track)] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[var(--fm-chart-secondary)]"
                              style={{ width: `${Math.min(100, ranked.smoothedCorrectRate)}%` }}
                            />
                          </div>
                        </div>
                      </div>
                      <p className="text-[0.6875rem] text-[var(--fm-muted)]">{ranked.explanation}</p>
                      <details className="pt-1 border-t border-[var(--fm-border-soft)]">
                        <summary className="text-[0.6875rem] font-semibold text-[var(--fm-accent)] cursor-pointer select-none">
                          Score reasons & audit trail ({ranked.auditTrail.length})
                        </summary>
                        <div className="mt-2 space-y-1.5 text-[0.6875rem]">
                          <p className="text-[var(--fm-text-soft)]">
                            <strong className="text-[var(--fm-heading)]">Verification:</strong>{' '}
                            {ranked.verificationReason}
                          </p>
                          {ranked.faultBreakdown.fulfillmentReliabilityPercent !== null && (
                            <p className="text-[var(--fm-muted)] font-mono tabular-nums">
                              Recent fulfillment reliability:{' '}
                              {ranked.faultBreakdown.fulfillmentReliabilityPercent}% · Score
                              adjustment: +{ranked.faultBreakdown.timelyBonus} / -
                              {ranked.faultBreakdown.totalPenalty}
                            </p>
                          )}
                          {ranked.auditTrail.length > 0 ? (
                            <ul className="space-y-1 pt-1">
                              {ranked.auditTrail.map((entry, entryIdx) => (
                                <li
                                  key={`${entry.orderId || 'agg'}-${entryIdx}`}
                                  className="flex items-start justify-between gap-2 bg-[var(--fm-surface)] border border-[var(--fm-border)] rounded-lg px-2.5 py-1.5"
                                >
                                  <div className="min-w-0">
                                    <p className="font-medium text-[var(--fm-heading)]">
                                      {entry.event}{' '}
                                      {entry.dateLabel && (
                                        <span className="font-mono font-normal text-[var(--fm-muted)]">
                                          ({entry.dateLabel})
                                        </span>
                                      )}
                                    </p>
                                    <p className="text-[var(--fm-muted)] break-words">
                                      {entry.detail}
                                    </p>
                                  </div>
                                  <span
                                    className={`font-mono font-semibold tabular-nums shrink-0 ${
                                      entry.impact > 0
                                        ? 'text-[var(--fm-success-fg)]'
                                        : entry.severity === 'serious'
                                        ? 'text-[var(--fm-danger-fg)]'
                                        : 'text-[var(--fm-warn-fg)]'
                                    }`}
                                  >
                                    {entry.impact > 0 ? `+${entry.impact}` : entry.impact}
                                  </span>
                                </li>
                              ))}
                            </ul>
                          ) : (
                            <p className="text-[var(--fm-muted)]">
                              No confirmed feedback events recorded yet.
                            </p>
                          )}
                          {ranked.pendingFeedbackCount > 0 && (
                            <p className="text-[0.6875rem] text-[var(--fm-warn-fg)] pt-1">
                              {ranked.pendingFeedbackCount} feedback report
                              {ranked.pendingFeedbackCount === 1 ? ' is' : 's are'} pending review and excluded from this score.
                            </p>
                          )}
                        </div>
                      </details>
                    </div>

                    <p className="text-xs text-[var(--fm-text-soft)]">
                      <strong className="text-[var(--fm-heading)]">Products:</strong>{' '}
                      {s.catalogSummary.join(' · ')}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[var(--fm-border-soft)] flex flex-wrap items-center justify-between gap-2">
                    <span className="text-xs font-mono text-[var(--fm-muted)]">{s.businessContact}</span>
                    <button
                      type="button"
                      onClick={() => setOrderingSupplier(s)}
                      className="min-h-[40px] px-4 py-1.5 fm-btn-primary text-xs font-semibold rounded-lg whitespace-nowrap cursor-pointer"
                    >
                      Place Order
                    </button>
                  </div>
                </article>
              );
            })}

            {visibleSuppliers.length === 0 && (
              <div className="col-span-full fm-card rounded-2xl p-8 text-center text-sm text-[var(--fm-muted)]">
                No suppliers match your current search or filter.
              </div>
            )}
          </div>

          <section className="fm-card rounded-2xl p-5 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h3 className="text-base font-semibold text-[var(--fm-heading)]">
                  Recent Orders & Delivery Feedback
                </h3>
                <p className="text-xs text-[var(--fm-muted)] mt-0.5">
                  Order delivery status is tracked separately from delivery feedback. Only confirmed feedback affects FairReach reliability scores.
                </p>
              </div>
              {orderError && (
                <p className="text-xs font-medium text-[var(--fm-danger-fg)] bg-[var(--fm-danger-bg)] border border-[var(--fm-danger-border)] rounded-lg px-3 py-2">
                  {orderError}
                </p>
              )}
              {supplierOrders.length > 0 && (
                <div className="flex flex-wrap gap-1.5" role="tablist" aria-label="Filter recent orders">
                  {(
                    [
                      { id: 'all', label: `All (${supplierOrders.length})` },
                      { id: 'pending', label: 'Not Yet Received' },
                      { id: 'received', label: 'Received' },
                      { id: 'issues', label: 'Issues / Late' },
                    ] as const
                  ).map((f) => (
                    <button
                      key={f.id}
                      type="button"
                      role="tab"
                      aria-selected={orderFilter === f.id}
                      onClick={() => setOrderFilter(f.id)}
                      className={`px-2.5 py-1 rounded-md text-xs font-medium border transition-colors cursor-pointer whitespace-nowrap ${
                        orderFilter === f.id
                          ? 'bg-[var(--fm-primary-bg)] text-[var(--fm-primary-fg)] border-transparent'
                          : 'bg-[var(--fm-surface-2)] text-[var(--fm-text-soft)] border-[var(--fm-border)] hover:border-[var(--fm-accent)]'
                      }`}
                    >
                      {f.label}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="divide-y divide-[var(--fm-border-soft)] text-sm">
              {visibleOrders.map(({ ord, info }) => {
                const isEditing = editingOrderId === ord.id;
                const badgeClass =
                  info.meta.tone === 'success'
                    ? 'bg-[var(--fm-success-bg)] border-[var(--fm-success-border)] text-[var(--fm-success-fg)]'
                    : info.meta.tone === 'warn'
                    ? 'bg-[var(--fm-warn-bg)] border-[var(--fm-warn-border)] text-[var(--fm-warn-fg)]'
                    : info.meta.tone === 'danger'
                    ? 'bg-[var(--fm-danger-bg)] border-[var(--fm-danger-border)] text-[var(--fm-danger-fg)]'
                    : 'bg-[var(--fm-info-bg)] border-[var(--fm-info-border)] text-[var(--fm-info-fg)]';

                return (
                  <div key={ord.id} className="py-3.5 space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
                      <div className="min-w-0 space-y-1">
                        <div className="flex flex-wrap items-center gap-2">
                          <p className="font-semibold text-[var(--fm-heading)]">{ord.supplierName}</p>
                          <span
                            className={`inline-flex items-center text-[0.6875rem] font-semibold px-2 py-0.5 rounded-md border ${badgeClass}`}
                          >
                            {info.meta.label}
                          </span>
                          {ord.dateLabel && (
                            <span className="text-[0.6875rem] font-mono text-[var(--fm-muted)] tabular-nums">
                              {ord.dateLabel}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[var(--fm-muted)] font-mono tabular-nums break-words">
                          {ord.itemsSummary} · ₹{ord.totalAmount.toLocaleString('en-IN')}
                        </p>
                        {info.note && (
                          <p className="text-xs text-[var(--fm-text-soft)] bg-[var(--fm-surface-2)] border border-[var(--fm-border)] rounded-lg px-2.5 py-1.5 inline-block max-w-full break-words">
                            <strong className="text-[var(--fm-heading)] font-medium">Note:</strong>{' '}
                            {info.note}
                          </p>
                        )}
                      </div>

                      <div className="flex flex-wrap gap-2 shrink-0">
                        {ord.status === 'ordered' && !isEditing && (
                          <button
                            type="button"
                            onClick={async () => {
                              setOrderError(null);
                              try {
                                const encoded = encodeOrderDeliveryUpdate('received_on_time');
                                await onConfirmDelivery(ord, true, encoded.disputeReason, encoded.status);
                                setNotice(
                                  `Order status marked Delivered for ${ord.supplierName}. Submit delivery feedback separately for FairReach reliability review.`
                                );
                              } catch (err) {
                                setOrderError(
                                  err instanceof Error ? err.message : 'Unable to mark order delivered.'
                                );
                              }
                            }}
                            className="min-h-[36px] px-3 py-1.5 fm-btn-primary text-xs font-semibold rounded-lg cursor-pointer"
                          >
                            Mark Delivered
                          </button>
                        )}
                        <button
                          type="button"
                          onClick={() => {
                            if (isEditing) {
                              setEditingOrderId(null);
                            } else {
                              openOrderEditor(ord);
                            }
                          }}
                          className="min-h-[36px] px-3 py-1.5 fm-btn-secondary text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          {isEditing ? 'Close' : 'Update Delivery'}
                        </button>
                      </div>
                    </div>

                    {isEditing && (
                      <div className="bg-[var(--fm-surface-2)] border border-[var(--fm-border-strong)] rounded-xl p-3.5 space-y-3">
                        <div className="grid grid-cols-1 sm:grid-cols-2 gap-3">
                          <label className="block text-xs">
                            <span className="font-semibold text-[var(--fm-heading)]">
                              Order Delivery Status
                            </span>
                            <select
                              value={editDeliveryStatus}
                              onChange={(e) =>
                                setEditDeliveryStatus(e.target.value as DeliveryUpdateStatus)
                              }
                              className="mt-1 w-full min-h-[40px] px-3 bg-[var(--fm-surface)] border border-[var(--fm-border-strong)] rounded-lg text-xs font-medium text-[var(--fm-text)]"
                            >
                              {DELIVERY_STATUS_OPTIONS.map((opt) => (
                                <option key={opt.value} value={opt.value}>
                                  {opt.label}
                                </option>
                              ))}
                            </select>
                          </label>

                          <div className="text-xs">
                            <span className="font-semibold text-[var(--fm-heading)] block">
                              Quick order notes
                            </span>
                            <div className="mt-1.5 flex flex-wrap gap-1.5">
                              {DELIVERY_ISSUE_SUGGESTIONS.map((tag) => (
                                <button
                                  key={tag}
                                  type="button"
                                  onClick={() =>
                                    setEditDeliveryNote((prev) =>
                                      prev.toLowerCase().includes(tag.toLowerCase())
                                        ? prev
                                        : prev.trim()
                                        ? `${prev.trim()}, ${tag}`
                                        : tag
                                    )
                                  }
                                  className="px-2 py-1 rounded-md border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] hover:border-[var(--fm-accent)] text-[0.6875rem] font-medium text-[var(--fm-text-soft)] cursor-pointer"
                                >
                                  + {tag}
                                </button>
                              ))}
                            </div>
                          </div>
                        </div>

                        <label className="block text-xs">
                          <span className="font-semibold text-[var(--fm-heading)]">
                            Order Status Note <span className="font-normal text-[var(--fm-muted)]">(optional)</span>
                          </span>
                          <textarea
                            rows={2}
                            maxLength={250}
                            value={editDeliveryNote}
                            onChange={(e) => setEditDeliveryNote(e.target.value)}
                            placeholder="Record order arrival status or logistics note..."
                            className="mt-1 w-full p-2.5 bg-[var(--fm-surface)] border border-[var(--fm-border-strong)] rounded-lg text-xs text-[var(--fm-text)] placeholder:text-[var(--fm-muted)]"
                          />
                        </label>

                        <p className="text-[0.6875rem] text-[var(--fm-muted)]">
                          Updating order delivery status does not change supplier reliability directly. Use Delivery Feedback below for structured review.
                        </p>

                        <div className="flex flex-wrap items-center justify-end gap-2">
                          <button
                            type="button"
                            onClick={() => setEditingOrderId(null)}
                            className="min-h-[36px] px-3.5 py-1.5 fm-btn-secondary text-xs font-medium rounded-lg cursor-pointer"
                          >
                            Cancel
                          </button>
                          <button
                            type="button"
                            disabled={savingOrderId === ord.id}
                            onClick={() => void handleSaveDeliveryUpdate(ord)}
                            className="min-h-[36px] px-4 py-1.5 fm-btn-primary text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                          >
                            {savingOrderId === ord.id && (
                              <Loader2 className="w-3.5 h-3.5 animate-spin" />
                            )}
                            <span>Save Order Status</span>
                          </button>
                        </div>
                      </div>
                    )}

                    {/* Separated Delivery Feedback & Review Status */}
                    {(() => {
                      const fb = feedbackByOrderId.get(ord.id);
                      const isOpeningFb = feedbackOrderId === ord.id;
                      const canShowReviewerControls =
                        Boolean(onReviewFeedback) &&
                        fb?.reviewStatus === 'pending' &&
                        (isPreviewMode || isAdminReviewer);

                      if (fb) {
                        const reviewTone =
                          fb.reviewStatus === 'confirmed'
                            ? 'bg-[var(--fm-success-bg)] border-[var(--fm-success-border)] text-[var(--fm-success-fg)]'
                            : fb.reviewStatus === 'rejected'
                            ? 'bg-[var(--fm-danger-bg)] border-[var(--fm-danger-border)] text-[var(--fm-danger-fg)]'
                            : fb.reviewStatus === 'resolved'
                            ? 'bg-[var(--fm-info-bg)] border-[var(--fm-info-border)] text-[var(--fm-info-fg)]'
                            : 'bg-[var(--fm-warn-bg)] border-[var(--fm-warn-border)] text-[var(--fm-warn-fg)]';

                        const impactText =
                          fb.reviewStatus === 'confirmed'
                            ? 'Counted in FairReach reliability score.'
                            : fb.reviewStatus === 'pending'
                            ? 'Pending review — excluded from FairReach score until confirmed.'
                            : fb.reviewStatus === 'rejected'
                            ? 'Rejected during review — excluded from FairReach score.'
                            : 'Resolved — closed historically without active penalty.';

                        return (
                          <div className="bg-[var(--fm-surface-2)] border border-[var(--fm-border)] rounded-xl p-3 space-y-2 text-xs">
                            <div className="flex flex-wrap items-center justify-between gap-2">
                              <div className="flex flex-wrap items-center gap-2">
                                <span className="font-semibold text-[var(--fm-heading)]">
                                  Delivery Feedback: {formatFeedbackOutcomeLabel(fb.outcome)}
                                </span>
                                <span
                                  className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[0.6875rem] font-semibold ${reviewTone}`}
                                >
                                  {formatReviewStatusLabel(fb.reviewStatus)}
                                </span>
                                {fb.isDemo && (
                                  <span className="text-[0.6875rem] text-[var(--fm-muted)]">
                                    Demo Only
                                  </span>
                                )}
                              </div>
                              <span className="text-[0.6875rem] font-mono text-[var(--fm-muted)]">
                                {fb.submittedAt}
                              </span>
                            </div>

                            {fb.issueCategories.length > 0 && (
                              <p className="text-[var(--fm-text-soft)]">
                                <strong className="text-[var(--fm-heading)]">Issues:</strong>{' '}
                                {fb.issueCategories.map(formatIssueCategoryLabel).join(', ')}
                              </p>
                            )}
                            {fb.note && (
                              <p className="text-[var(--fm-text-soft)] break-words">
                                <strong className="text-[var(--fm-heading)]">Details:</strong>{' '}
                                {fb.note}
                              </p>
                            )}
                            {fb.reviewReason && (
                              <p className="text-[var(--fm-text-soft)] break-words">
                                <strong className="text-[var(--fm-heading)]">Review note:</strong>{' '}
                                {fb.reviewReason}
                              </p>
                            )}
                            <p className="text-[0.6875rem] font-medium text-[var(--fm-muted)]">
                              {impactText}
                            </p>

                            {canShowReviewerControls && (
                              <div className="pt-2 border-t border-[var(--fm-border-soft)] space-y-2">
                                <div className="flex flex-wrap items-center justify-between gap-2">
                                  <span className="text-[0.6875rem] font-semibold text-[var(--fm-heading)]">
                                    {isPreviewMode
                                      ? 'Demo Review Controls (Demonstration Only — Not real verification)'
                                      : 'Reviewer Action'}
                                  </span>
                                  {reviewingFeedbackId !== fb.id && (
                                    <button
                                      type="button"
                                      onClick={() => {
                                        setReviewingFeedbackId(fb.id);
                                        setReviewReasonDraft('');
                                        setReviewError(null);
                                      }}
                                      className="px-2.5 py-1 fm-btn-secondary text-[0.6875rem] font-semibold rounded-md cursor-pointer"
                                    >
                                      Review Feedback
                                    </button>
                                  )}
                                </div>

                                {reviewingFeedbackId === fb.id && (
                                  <div className="space-y-2">
                                    <input
                                      type="text"
                                      maxLength={DELIVERY_FEEDBACK_REVIEW_REASON_MAX_LENGTH}
                                      value={reviewReasonDraft}
                                      onChange={(e) => setReviewReasonDraft(e.target.value)}
                                      placeholder="Brief review reason (required for Reject / Resolve)..."
                                      className="w-full min-h-[36px] px-2.5 bg-[var(--fm-surface)] border border-[var(--fm-border-strong)] rounded-lg text-xs"
                                    />
                                    {reviewError && (
                                      <p className="text-[0.6875rem] text-[var(--fm-danger-fg)] font-medium">
                                        {reviewError}
                                      </p>
                                    )}
                                    <div className="flex flex-wrap gap-2">
                                      <button
                                        type="button"
                                        disabled={savingReviewId === fb.id}
                                        onClick={() => void handleReviewDecision(fb, 'confirmed')}
                                        className="px-3 py-1.5 fm-btn-primary text-[0.6875rem] font-semibold rounded-md disabled:opacity-60 cursor-pointer"
                                      >
                                        Confirm Feedback
                                      </button>
                                      <button
                                        type="button"
                                        disabled={savingReviewId === fb.id}
                                        onClick={() => void handleReviewDecision(fb, 'rejected')}
                                        className="px-3 py-1.5 bg-[var(--fm-danger-bg)] border border-[var(--fm-danger-border)] text-[var(--fm-danger-fg)] text-[0.6875rem] font-semibold rounded-md disabled:opacity-60 cursor-pointer"
                                      >
                                        Reject
                                      </button>
                                      <button
                                        type="button"
                                        disabled={savingReviewId === fb.id}
                                        onClick={() => void handleReviewDecision(fb, 'resolved')}
                                        className="px-3 py-1.5 fm-btn-secondary text-[0.6875rem] font-semibold rounded-md disabled:opacity-60 cursor-pointer"
                                      >
                                        Mark Resolved
                                      </button>
                                      <button
                                        type="button"
                                        onClick={() => {
                                          setReviewingFeedbackId(null);
                                          setReviewError(null);
                                        }}
                                        className="px-2.5 py-1.5 text-[0.6875rem] text-[var(--fm-muted)] hover:text-[var(--fm-text)] cursor-pointer"
                                      >
                                        Cancel
                                      </button>
                                    </div>
                                  </div>
                                )}
                              </div>
                            )}
                          </div>
                        );
                      }

                      if (!onSubmitFeedback) return null;

                      if (!isOpeningFb) {
                        return (
                          <div className="flex flex-wrap items-center justify-between gap-2 text-xs text-[var(--fm-muted)]">
                            <span>No delivery feedback submitted yet for this order.</span>
                            <button
                              type="button"
                              onClick={() => openFeedbackForm(ord)}
                              className="px-2.5 py-1 fm-btn-secondary text-[0.6875rem] font-semibold rounded-md cursor-pointer"
                            >
                              Submit Delivery Feedback
                            </button>
                          </div>
                        );
                      }

                      return (
                        <div className="bg-[var(--fm-surface-2)] border border-[var(--fm-border-strong)] rounded-xl p-3.5 space-y-3 text-xs">
                          <div className="flex items-center justify-between gap-2">
                            <span className="font-semibold text-[var(--fm-heading)]">
                              Submit Delivery Feedback (one per order)
                            </span>
                            <span className="text-[0.6875rem] text-[var(--fm-muted)]">
                              Reviewed before affecting ranking
                            </span>
                          </div>

                          <label className="block">
                            <span className="font-semibold text-[var(--fm-heading)]">
                              Delivery Outcome
                            </span>
                            <select
                              value={fbOutcome}
                              onChange={(e) => {
                                const next = e.target.value as DeliveryFeedbackOutcome;
                                setFbOutcome(next);
                                if (next === 'on_time') setFbIssues([]);
                                else if (next === 'late' && !fbIssues.includes('late_delivery')) {
                                  setFbIssues((prev) => [...prev, 'late_delivery']);
                                }
                              }}
                              className="mt-1 w-full sm:max-w-xs min-h-[38px] px-2.5 bg-[var(--fm-surface)] border border-[var(--fm-border-strong)] rounded-lg text-xs"
                            >
                              <option value="on_time">On Time & Accurate</option>
                              <option value="late">Received Late</option>
                              <option value="received_with_issues">Received with Issues</option>
                              <option value="not_yet_received">Not Yet Received</option>
                            </select>
                          </label>

                          {fbOutcome !== 'on_time' && (
                            <div className="space-y-1.5">
                              <span className="font-semibold text-[var(--fm-heading)] block">
                                Issue Categories
                              </span>
                              <div className="flex flex-wrap gap-2">
                                {DELIVERY_FEEDBACK_ISSUE_CATEGORIES.map((cat) => {
                                  const selected = fbIssues.includes(cat);
                                  return (
                                    <label
                                      key={cat}
                                      className={`inline-flex items-center gap-1.5 px-2.5 py-1 rounded-md border text-[0.6875rem] font-medium cursor-pointer ${
                                        selected
                                          ? 'bg-[var(--fm-accent-soft)] border-[var(--fm-accent)] text-[var(--fm-heading)]'
                                          : 'bg-[var(--fm-surface)] border-[var(--fm-border)] text-[var(--fm-text-soft)]'
                                      }`}
                                    >
                                      <input
                                        type="checkbox"
                                        checked={selected}
                                        onChange={() => toggleFeedbackIssue(cat)}
                                        className="accent-[var(--fm-accent)]"
                                      />
                                      <span>{formatIssueCategoryLabel(cat)}</span>
                                    </label>
                                  );
                                })}
                              </div>
                            </div>
                          )}

                          <label className="block">
                            <span className="font-semibold text-[var(--fm-heading)]">
                              Optional Note{' '}
                              <span className="font-normal text-[var(--fm-muted)]">
                                ({fbNote.length}/{DELIVERY_FEEDBACK_NOTE_MAX_LENGTH})
                              </span>
                            </span>
                            <textarea
                              rows={2}
                              maxLength={DELIVERY_FEEDBACK_NOTE_MAX_LENGTH}
                              value={fbNote}
                              onChange={(e) => setFbNote(e.target.value)}
                              placeholder="Optional context to help review this delivery..."
                              className="mt-1 w-full p-2.5 bg-[var(--fm-surface)] border border-[var(--fm-border-strong)] rounded-lg text-xs"
                            />
                          </label>

                          {fbError && (
                            <p className="text-[0.6875rem] font-medium text-[var(--fm-danger-fg)]">
                              {fbError}
                            </p>
                          )}

                          <div className="flex flex-wrap items-center justify-end gap-2">
                            <button
                              type="button"
                              onClick={() => {
                                setFeedbackOrderId(null);
                                setFbError(null);
                              }}
                              className="min-h-[34px] px-3 py-1.5 fm-btn-secondary text-xs font-medium rounded-lg cursor-pointer"
                            >
                              Cancel
                            </button>
                            <button
                              type="button"
                              disabled={submittingFbOrderId === ord.id}
                              onClick={() => void handleSubmitFeedback(ord)}
                              className="min-h-[34px] px-3.5 py-1.5 fm-btn-primary text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 disabled:opacity-60 cursor-pointer"
                            >
                              {submittingFbOrderId === ord.id && (
                                <Loader2 className="w-3.5 h-3.5 animate-spin" />
                              )}
                              <span>Submit Feedback</span>
                            </button>
                          </div>
                        </div>
                      );
                    })()}
                  </div>
                );
              })}

              {supplierOrders.length === 0 && (
                <p className="py-4 text-xs text-[var(--fm-muted)]">No supplier orders placed yet.</p>
              )}
              {supplierOrders.length > 0 && visibleOrders.length === 0 && (
                <p className="py-4 text-xs text-[var(--fm-muted)]">
                  No orders match this delivery filter.
                </p>
              )}
            </div>
          </section>
        </div>
      )}

      {/* AREA 2: GROUP ORDERS (POOL) */}
      {tab === 'group_orders' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-5 fm-card rounded-2xl p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[var(--fm-heading)]">
                Add Your Requirement to a Group Order
              </h2>
              <p className="text-xs text-[var(--fm-text-soft)] mt-0.5">
                Speak, pick from My Stock, repeat a past order, or choose a pool. Individual requests stay private until{' '}
                <strong>{selectedPool ? `${selectedPool.thresholdCount} pharmacies` : 'the pool threshold'}</strong>{' '}
                {selectedPool && selectedPool.thresholdCount === 1 ? 'joins' : 'join'}.
              </p>
            </div>

            {/* Natural Language / Voice Demand Input */}
            <div className="bg-[var(--fm-info-bg)]/50 border border-[var(--fm-info-border)] rounded-xl p-3.5 space-y-2.5">
              <div className="flex flex-wrap items-center justify-between gap-2">
                <span className="text-xs font-semibold text-[var(--fm-info-fg)]">
                  Quick Voice / Text Demand Entry
                </span>
                <VoiceCaptureButton
                  compact
                  label="Speak Demand"
                  onTranscript={handleInterpretDemand}
                  onError={(m) => setDemandError(m)}
                />
              </div>
              <div className="flex gap-2">
                <input
                  type="text"
                  value={demandNlText}
                  onChange={(e) => setDemandNlText(e.target.value)}
                  placeholder='e.g. "Need 40 strips Telma 40 by Friday"'
                  className="flex-1 min-h-[38px] px-2.5 border border-[var(--fm-border-strong)] rounded-lg text-xs"
                />
                <button
                  type="button"
                  disabled={interpretingDemand || !demandNlText.trim()}
                  onClick={() => handleInterpretDemand(demandNlText)}
                  className="min-h-[38px] px-3 fm-btn-primary text-xs font-semibold rounded-lg inline-flex items-center gap-1 disabled:opacity-50 cursor-pointer shrink-0"
                >
                  {interpretingDemand ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>Fill</span>
                </button>
              </div>
              {demandError && (
                <p className="text-[0.6875rem] font-medium text-[var(--fm-danger-fg)]">{demandError}</p>
              )}
            </div>

            {/* Quick Select from My Stock & Repeat Previous */}
            <div className="space-y-2">
              <p className="text-xs font-semibold text-[var(--fm-text-soft)]">
                Quick Pick from My Stock / Repeat:
              </p>
              <div className="flex flex-wrap gap-1.5">
                {medicines
                  .filter((m) => m.totalQty <= m.reorderThreshold)
                  .slice(0, 3)
                  .map((m) => (
                    <button
                      key={m.id}
                      type="button"
                      onClick={() => {
                        setDemandMedicineName(m.brandName);
                        setDemandStrength(m.strength);
                        setDemandForm(m.dosageForm);
                        const match = pools.find((p) =>
                          p.medicineName.toLowerCase().includes(m.brandName.split(' ')[0].toLowerCase())
                        );
                        if (match) {
                          setJoinPoolId(match.id);
                          setJoinMaxPrice(match.baselineUnitPrice);
                        }
                      }}
                      className="px-2.5 py-1 bg-[var(--fm-warn-bg)] border border-[var(--fm-warn-border)] text-[var(--fm-warn-fg)] rounded-md text-[0.6875rem] font-semibold cursor-pointer"
                    >
                      Low: {m.brandName}
                    </button>
                  ))}
                {poolRequests.slice(0, 2).map((req) => (
                  <button
                    key={req.id}
                    type="button"
                    onClick={() => {
                      setJoinPoolId(req.poolId);
                      setDemandMedicineName(req.medicineName);
                      setJoinQty(req.quantity);
                      setJoinMaxPrice(req.maxUnitPrice);
                    }}
                    className="px-2.5 py-1 bg-[var(--fm-surface-alt)] border border-[var(--fm-border)] text-[var(--fm-text)] rounded-md text-[0.6875rem] font-medium cursor-pointer hover:bg-[var(--fm-hover)]"
                  >
                    Repeat: {req.medicineName} ({req.quantity})
                  </button>
                ))}
              </div>
            </div>

            <label className="block text-sm">
              <span className="text-xs font-semibold text-[var(--fm-text)]">Select Medicine Pool</span>
              <select
                value={joinPoolId}
                onChange={(e) => handlePoolSelectChange(e.target.value)}
                className="mt-1 w-full min-h-[44px] px-3 border border-[var(--fm-border-strong)] rounded-lg"
              >
                {pools.map((p) => (
                  <option key={p.id} value={p.id}>
                    {p.medicineName} ({p.participatingCount}/{p.thresholdCount} pharmacies)
                  </option>
                ))}
              </select>
            </label>

            <div className="space-y-2">
              <label className="block text-xs">
                <span className="font-semibold text-[var(--fm-text)]">Medicine Name (or search catalogue)</span>
                <input
                  value={demandMedicineName}
                  onChange={(e) => setDemandMedicineName(e.target.value)}
                  className="mt-1 w-full min-h-[40px] px-3 border border-[var(--fm-border-strong)] rounded-lg text-sm"
                />
              </label>
              {catalogueSuggestions.length > 0 && (
                <div className="flex flex-wrap gap-1.5">
                  {catalogueSuggestions.slice(0, 3).map((cat) => (
                    <button
                      key={cat.barcode}
                      type="button"
                      onClick={() => {
                        setDemandMedicineName(cat.brandName);
                        setDemandStrength(cat.strength);
                        setDemandForm(cat.dosageForm);
                        setDemandPackSize(cat.packSize);
                      }}
                      className="px-2 py-1 bg-[var(--fm-surface-2)] hover:bg-[var(--fm-hover)] border border-[var(--fm-border)] rounded-md text-[0.6875rem] text-[var(--fm-text)] cursor-pointer"
                    >
                      {cat.brandName} · {cat.packSize}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-xs">
              <label className="block">
                <span className="font-semibold text-[var(--fm-text)]">Strength</span>
                <input
                  value={demandStrength}
                  onChange={(e) => setDemandStrength(e.target.value)}
                  className="mt-1 w-full min-h-[38px] px-2.5 border border-[var(--fm-border-strong)] rounded-lg"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-[var(--fm-text)]">Form</span>
                <input
                  value={demandForm}
                  onChange={(e) => setDemandForm(e.target.value)}
                  className="mt-1 w-full min-h-[38px] px-2.5 border border-[var(--fm-border-strong)] rounded-lg"
                />
              </label>
              <label className="block">
                <span className="font-semibold text-[var(--fm-text)]">Pack Size</span>
                <input
                  value={demandPackSize}
                  onChange={(e) => setDemandPackSize(e.target.value)}
                  className="mt-1 w-full min-h-[38px] px-2.5 border border-[var(--fm-border-strong)] rounded-lg"
                />
              </label>
            </div>

            <div className="grid grid-cols-1 sm:grid-cols-3 gap-2.5 text-sm">
              <label className="block">
                <span className="text-xs font-semibold text-[var(--fm-text)]">Quantity *</span>
                <input
                  type="number"
                  min={1}
                  value={joinQty}
                  onChange={(e) => setJoinQty(Number(e.target.value))}
                  className="mt-1 w-full min-h-[42px] px-3 border border-[var(--fm-border-strong)] rounded-lg font-mono tabular-nums"
                />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-[var(--fm-text)]">Max Price (₹)</span>
                <input
                  type="number"
                  step="0.5"
                  value={joinMaxPrice}
                  onChange={(e) => setJoinMaxPrice(Number(e.target.value))}
                  className="mt-1 w-full min-h-[42px] px-3 border border-[var(--fm-border-strong)] rounded-lg font-mono tabular-nums"
                />
              </label>
              <label className="block">
                <span className="text-xs font-semibold text-[var(--fm-text)]">Required By</span>
                <input
                  type="date"
                  value={requiredByDate}
                  onChange={(e) => setRequiredByDate(e.target.value)}
                  className="mt-1 w-full min-h-[42px] px-2 border border-[var(--fm-border-strong)] rounded-lg text-xs font-mono"
                />
              </label>
            </div>

            {!confirmJoin ? (
              <button
                type="button"
                onClick={() => setConfirmJoin(true)}
                className="w-full min-h-[46px] px-4 py-2 fm-btn-primary text-sm font-semibold rounded-lg cursor-pointer"
              >
                Preview & Join Group Order
              </button>
            ) : (
              <div className="bg-[var(--fm-warn-bg)] border border-[var(--fm-warn-border)] rounded-xl p-3.5 space-y-2.5">
                <p className="text-xs font-semibold text-[var(--fm-heading)]">
                  Review Your Requirement Before Submitting:
                </p>
                <p className="text-xs text-[var(--fm-text)]">
                  {demandMedicineName} ({demandStrength} · {demandForm} · {demandPackSize}) —{' '}
                  <strong className="font-mono">{joinQty} units</strong> at max ₹{joinMaxPrice}
                  {requiredByDate ? ` · Needed by ${requiredByDate}` : ''}
                </p>
                <div className="flex flex-wrap gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await onJoinPool(joinPoolId, joinQty, joinMaxPrice);
                      setConfirmJoin(false);
                      onClearPoolPrefill?.();
                      setNotice('Your requirement was added to the group order pool.');
                    }}
                    className="min-h-[38px] px-4 py-1.5 fm-btn-primary text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Confirm & Submit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmJoin(false);
                      onClearPoolPrefill?.();
                    }}
                    className="min-h-[38px] px-3.5 py-1.5 fm-btn-secondary text-xs font-semibold rounded-lg cursor-pointer"
                  >
                    Edit
                  </button>
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-[var(--fm-border-soft)] space-y-2">
              <p className="text-xs font-semibold text-[var(--fm-heading)]">Your Active Requests</p>
              {poolRequests.map((r) => (
                <p key={r.id} className="text-xs text-[var(--fm-text-soft)] font-mono">
                  {r.medicineName} · {r.quantity} strips · {r.status.replace(/_/g, ' ')}
                </p>
              ))}
              {poolRequests.length === 0 && (
                <p className="text-xs text-[var(--fm-muted)]">No active pool requests yet.</p>
              )}
            </div>
          </section>

          <section className="lg:col-span-7 space-y-4">
            {pools.map((pool) => {
              const unlocked = pool.participatingCount >= pool.thresholdCount;
              const remaining = Math.max(0, pool.thresholdCount - pool.participatingCount);
              return (
                <article
                  key={pool.id}
                  className={`fm-card rounded-2xl p-5 space-y-3.5 border-l-4 ${
                    unlocked
                      ? 'border-l-[var(--fm-accent)]'
                      : 'border-l-[var(--fm-warn-border)]'
                  }`}
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold text-[var(--fm-heading)]">
                        {pool.medicineName} ({pool.strength})
                      </h3>
                      <p className="text-xs text-[var(--fm-muted)] mt-0.5">{pool.composition}</p>
                      <span
                        className={`inline-flex items-center gap-1 text-[0.6875rem] font-semibold mt-2 px-2.5 py-0.5 rounded-md border ${
                          unlocked
                            ? 'bg-[var(--fm-success-bg)] border-[var(--fm-success-border)] text-[var(--fm-success-fg)]'
                            : 'bg-[var(--fm-warn-bg)] border-[var(--fm-warn-border)] text-[var(--fm-warn-fg)]'
                        }`}
                      >
                        {unlocked ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                        <span>
                          {unlocked
                            ? `${pool.thresholdCount}-Pharmacy Pool Unlocked`
                            : `${pool.participatingCount}/${pool.thresholdCount} pharmacies joined`}
                        </span>
                      </span>
                    </div>
                    <PoolProgressRing
                      participating={pool.participatingCount}
                      threshold={pool.thresholdCount}
                      unlocked={unlocked}
                    />
                  </div>

                  {!unlocked ? (
                    <p className="text-xs text-[var(--fm-warn-fg)] bg-[var(--fm-warn-bg)] border border-[var(--fm-warn-border)] px-3.5 py-2.5 rounded-lg">
                      Aggregated quantity and quotations remain hidden until {remaining} more{' '}
                      {remaining === 1 ? 'pharmacy joins' : 'pharmacies join'} ({pool.thresholdCount}-pharmacy minimum).
                    </p>
                  ) : (
                    <div className="space-y-3">
                      <div className="grid grid-cols-3 gap-2.5 bg-[var(--fm-surface-2)] border border-[var(--fm-border)] p-3 rounded-xl text-xs">
                        <div>
                          <span className="text-[var(--fm-muted)]">Combined Qty</span>
                          <p className="font-mono font-semibold text-[var(--fm-heading)] tabular-nums mt-0.5">
                            {pool.totalAggregatedQty} strips
                          </p>
                        </div>
                        <div>
                          <span className="text-[var(--fm-muted)]">Baseline Price</span>
                          <p className="font-mono text-[var(--fm-text-soft)] tabular-nums mt-0.5">
                            ₹{pool.baselineUnitPrice.toFixed(2)}
                          </p>
                        </div>
                        <div>
                          <span className="text-[var(--fm-success-fg)] font-medium">Best Quote</span>
                          <p className="font-mono font-semibold text-[var(--fm-success-fg)] tabular-nums mt-0.5">
                            ₹{pool.bestQuotePrice.toFixed(2)}
                          </p>
                        </div>
                      </div>

                      {pool.quotesSummary.length > 0 && (
                        <div className="text-xs text-[var(--fm-text)] space-y-1">
                          <p className="font-semibold text-[var(--fm-heading)]">Supplier Quotations:</p>
                          {pool.quotesSummary.map((q, i) => (
                            <p key={i} className="text-[var(--fm-text-soft)]">
                              {q}
                            </p>
                          ))}
                        </div>
                      )}

                      {pool.status === 'rfq_open' && (
                        <button
                          type="button"
                          onClick={() => {
                            setRfqReviewPool(pool);
                            setRfqText(
                              `Request for Quotation: ${pool.medicineName} (${pool.strength}), Combined Quantity: ${pool.totalAggregatedQty} strips across ${pool.participatingCount} verified pharmacies. Delivery required within 48 hours with batch expiry >= 18 months.`
                            );
                          }}
                          className="min-h-[40px] px-4 py-1.5 fm-btn-primary text-xs font-semibold rounded-lg cursor-pointer"
                        >
                          Prepare & Review RFQ
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
            {pools.length === 0 && (
              <div className="fm-card rounded-2xl p-8 text-center text-sm text-[var(--fm-muted)]">
                No active group procurement pools available yet.
              </div>
            )}
          </section>
        </div>
      )}

      {/* Order Confirmation Modal */}
      {orderingSupplier && (
        <div className="fixed inset-0 z-[var(--fm-z-modal)] bg-[var(--fm-overlay)] backdrop-blur-[2px] flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await onPlaceOrder(orderingSupplier, orderItems, Number(orderAmount));
              setNotice(`Order confirmed and sent to ${orderingSupplier.name}.`);
              setOrderingSupplier(null);
            }}
            className="fm-modal-in bg-[var(--fm-surface-elevated)] border border-[var(--fm-border-strong)] shadow-[var(--fm-shadow-modal)] rounded-2xl max-w-md w-full p-6 space-y-4"
          >
            <h3 className="text-lg font-semibold text-[var(--fm-heading)]">
              Confirm Order: {orderingSupplier.name}
            </h3>
            <label className="block text-sm">
              <span className="text-xs font-semibold text-[var(--fm-text)]">Medicines & Quantities</span>
              <textarea
                rows={3}
                required
                value={orderItems}
                onChange={(e) => setOrderItems(e.target.value)}
                className="mt-1 w-full p-2.5 border border-[var(--fm-border-strong)] rounded-lg text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="text-xs font-semibold text-[var(--fm-text)]">Estimated Total (₹)</span>
              <input
                type="number"
                min={1}
                required
                value={orderAmount}
                onChange={(e) => setOrderAmount(Number(e.target.value))}
                className="mt-1 w-full min-h-[42px] px-3 border border-[var(--fm-border-strong)] rounded-lg font-mono tabular-nums"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOrderingSupplier(null)}
                className="min-h-[42px] px-4 py-2 fm-btn-secondary rounded-lg text-sm font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[42px] px-5 py-2 fm-btn-primary rounded-lg text-sm font-semibold cursor-pointer"
              >
                Confirm Order
              </button>
            </div>
          </form>
        </div>
      )}

      {/* RFQ Review & Approval Modal */}
      {rfqReviewPool && (
        <div className="fixed inset-0 z-[var(--fm-z-modal)] bg-[var(--fm-overlay)] backdrop-blur-[2px] flex items-center justify-center p-4">
          <div className="fm-modal-in bg-[var(--fm-surface-elevated)] border border-[var(--fm-border-strong)] shadow-[var(--fm-shadow-modal)] rounded-2xl max-w-lg w-full p-6 space-y-4">
            <h3 className="text-lg font-semibold text-[var(--fm-heading)]">
              Review Request for Quotation (RFQ)
            </h3>
            <p className="text-xs text-[var(--fm-text-soft)]">
              Please review and edit the prepared quotation request below before approving it to send to verified suppliers.
            </p>
            <textarea
              rows={4}
              value={rfqText}
              onChange={(e) => setRfqText(e.target.value)}
              className="w-full p-3 border border-[var(--fm-border-strong)] rounded-lg text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRfqReviewPool(null)}
                className="min-h-[42px] px-4 py-2 fm-btn-secondary rounded-lg text-sm font-medium cursor-pointer"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={async () => {
                  await onApproveRfq(rfqReviewPool.id, rfqText);
                  setNotice(`RFQ approved and quotations unlocked for ${rfqReviewPool.medicineName}.`);
                  setRfqReviewPool(null);
                }}
                className="min-h-[42px] px-5 py-2 fm-btn-primary rounded-lg text-sm font-semibold inline-flex items-center gap-1.5 cursor-pointer"
              >
                <CheckCircle2 className="w-4 h-4" />
                <span>Approve & Send RFQ</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
