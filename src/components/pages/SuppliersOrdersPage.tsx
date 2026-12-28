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
import type {
  Language,
  MedicineItem,
  PoolRequest,
  ProcurementPoolItem,
  SupplierOrder,
  SupplierProfile,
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
  pools: ProcurementPoolItem[];
  poolRequests: PoolRequest[];
  tabOverride?: 'suppliers' | 'group_orders';
  tabNonce?: number;
  prefilledPoolDraft?: PoolPrefillDraft | null;
  onClearPoolPrefill?: () => void;
  onPlaceOrder: (supplier: SupplierProfile, itemsSummary: string, totalAmount: number) => Promise<void>;
  onConfirmDelivery: (order: SupplierOrder, ok: boolean, note?: string) => Promise<void>;
  onJoinPool: (poolId: string, quantity: number, maxUnitPrice: number) => Promise<void>;
  onApproveRfq: (poolId: string, rfqDraftText: string) => Promise<void>;
}

export const SuppliersOrdersPage: React.FC<SuppliersOrdersPageProps> = ({
  lang,
  medicines,
  suppliers,
  supplierOrders,
  pools,
  poolRequests,
  tabOverride,
  tabNonce,
  prefilledPoolDraft,
  onClearPoolPrefill,
  onPlaceOrder,
  onConfirmDelivery,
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

  // Deterministic Bayesian Ranking (NO LLM, fairReachRanking.ts untouched)
  const deterministicRanked = useMemo(
    () => rankSuppliersDeterministically(suppliers, supplierOrders),
    [suppliers, supplierOrders]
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
                        <span className="inline-flex items-center gap-1.5 text-[0.6875rem] font-mono font-semibold px-2.5 py-0.5 rounded-md bg-[var(--fm-info-bg)] border border-[var(--fm-info-border)] text-[var(--fm-info-fg)] tabular-nums">
                          #{idx + 1} · Score {ranked.deterministicScore.toFixed(1)}
                        </span>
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
                        <span className="font-semibold text-[var(--fm-heading)]">Trust Passport</span>
                        <span className="font-mono text-[var(--fm-text-soft)] tabular-nums">
                          {ranked.confirmedOrdersCount} confirmed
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

          <section className="fm-card rounded-2xl p-5 space-y-3">
            <h3 className="text-base font-semibold text-[var(--fm-heading)]">
              Recent Orders & Delivery Confirmations
            </h3>
            <div className="divide-y divide-[var(--fm-border-soft)] text-sm">
              {supplierOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="font-semibold text-[var(--fm-heading)]">{ord.supplierName}</p>
                    <p className="text-xs text-[var(--fm-muted)] font-mono tabular-nums mt-0.5 break-words">
                      {ord.itemsSummary} · ₹{ord.totalAmount.toLocaleString('en-IN')} · Status:{' '}
                      <strong
                        className={
                          ord.status === 'delivered'
                            ? 'text-[var(--fm-success-fg)]'
                            : ord.status === 'disputed'
                            ? 'text-[var(--fm-danger-fg)]'
                            : 'text-[var(--fm-info-fg)]'
                        }
                      >
                        {ord.status}
                      </strong>
                    </p>
                  </div>
                  {ord.status === 'ordered' && (
                    <div className="flex flex-wrap gap-2 shrink-0">
                      <button
                        type="button"
                        onClick={async () => {
                          await onConfirmDelivery(ord, true);
                          setNotice('Delivery confirmed as on-time & accurate. Trust Passport updated.');
                        }}
                        className="min-h-[38px] px-3 py-1.5 fm-btn-primary text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Confirm On-Time & Accurate
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await onConfirmDelivery(ord, false, 'Shortage or delay reported');
                          setNotice('Delivery issue recorded on order.');
                        }}
                        className="min-h-[38px] px-3 py-1.5 border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] text-[var(--fm-danger-fg)] text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Report Issue
                      </button>
                    </div>
                  )}
                </div>
              ))}
              {supplierOrders.length === 0 && (
                <p className="py-4 text-xs text-[var(--fm-muted)]">No supplier orders placed yet.</p>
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
