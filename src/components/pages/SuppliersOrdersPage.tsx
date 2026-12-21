import React, { useEffect, useMemo, useState } from 'react';
import {
  CheckCircle2,
  Loader2,
  Lock,
  MapPin,
  Search,
  ShieldCheck,
  Sparkles,
  Unlock,
} from 'lucide-react';
import { postJson } from '../../lib/apiClient';
import { CENTRAL_MEDICINE_CATALOGUE, findCatalogueMatches } from '../../lib/catalogue';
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

  // Group Order requirement state (supports text, voice, My Stock quick select, repeat, catalogue)
  const [joinPoolId, setJoinPoolId] = useState(pools[2]?.id || pools[0]?.id || 'pool_telma_40');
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

      const matchedPool = pools.find((p) =>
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

  // Deterministic Bayesian Ranking (NO LLM)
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
      <div className="pb-4 border-b border-[#DDD5C7]">
        <h1 className="text-2xl font-semibold text-[#30342F]">{txt.supTitle}</h1>
        <p className="text-sm text-[#5A6056] mt-1">{txt.supDesc}</p>
      </div>

      {/* Clearly Separated Two Areas */}
      <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#EAE3D7] rounded-lg">
        <button
          type="button"
          onClick={() => setTab('suppliers')}
          className={`min-h-[42px] px-4 py-2 text-sm font-medium rounded-md whitespace-nowrap ${
            tab === 'suppliers' ? 'bg-[#FFFCF6] text-[#30342F] shadow-sm' : 'text-[#5A6056]'
          }`}
        >
          {txt.tabSuppliers}
        </button>
        <button
          type="button"
          onClick={() => setTab('group_orders')}
          className={`min-h-[42px] px-4 py-2 text-sm font-medium rounded-md whitespace-nowrap ${
            tab === 'group_orders' ? 'bg-[#FFFCF6] text-[#30342F] shadow-sm' : 'text-[#5A6056]'
          }`}
        >
          {txt.tabGroupOrders}
        </button>
      </div>

      {notice && (
        <div className="bg-[#A7B5A0]/25 border border-[#A7B5A0] text-[#315B4B] px-4 py-3 rounded-lg text-sm flex items-center justify-between">
          <span>{notice}</span>
          <button type="button" onClick={() => setNotice(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {/* AREA 1: FIND SUPPLIERS (FAIRREACH — DETERMINISTIC BAYESIAN RANKING) */}
      {tab === 'suppliers' && (
        <div className="space-y-6">
          <div className="flex flex-col md:flex-row md:items-center justify-between gap-3">
            <div className="relative flex-1 max-w-md">
              <Search className="w-4 h-4 text-[#5A6056] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={search}
                onChange={(e) => setSearch(e.target.value)}
                placeholder="Search supplier name, location, or product..."
                className="w-full min-h-[44px] pl-10 pr-4 bg-[#FFFCF6] border border-[#CFC6B6] rounded-lg text-sm"
              />
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <label className="inline-flex items-center gap-2 text-xs font-medium text-[#30342F] bg-[#FFFCF6] border border-[#CFC6B6] px-3 min-h-[42px] rounded-lg cursor-pointer">
                <input
                  type="checkbox"
                  checked={onlyNewSmall}
                  onChange={(e) => setOnlyNewSmall(e.target.checked)}
                  className="rounded border-[#CFC6B6] text-[#315B4B]"
                />
                <span>New Small Suppliers</span>
              </label>

              <select
                value={rankMode}
                onChange={(e) => setRankMode(e.target.value as typeof rankMode)}
                className="min-h-[42px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-lg text-xs font-medium text-[#30342F]"
              >
                <option value="fair">Sort: Deterministic Bayesian Fair Rank</option>
                <option value="distance">Sort: Nearest Location</option>
                <option value="orders">Sort: Most Confirmed Orders</option>
              </select>
            </div>
          </div>

          <div className="bg-[#EAE3D7] border border-[#DDD5C7] rounded-lg px-4 py-3 text-xs text-[#5A6056]">
            <strong className="text-[#30342F]">How FairReach Ranks Suppliers (Deterministic Formula — No AI Bias):</strong>{' '}
            Uses Bayesian smoothing <span className="font-mono">Smoothed = (s + 10 × p) / (n + 10)</span> on verified on-time & correct deliveries, Drug Licence & GST status, and distance. New suppliers are not penalized for fewer orders and rankings cannot be bought.
          </div>

          <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
            {visibleSuppliers.map((ranked, idx) => {
              const s = ranked.supplier;
              return (
                <article
                  key={s.id}
                  className="fm-card fm-card-interactive rounded-2xl p-5 flex flex-col justify-between gap-4"
                >
                  <div className="space-y-3">
                    <div className="flex items-start justify-between gap-3">
                      <div>
                        <span className="inline-flex items-center gap-1.5 text-[0.6875rem] font-mono font-semibold px-2 py-0.5 rounded-full bg-[#EAE3D7] text-[#244536]">
                          #{idx + 1} · Score {ranked.deterministicScore.toFixed(1)}
                        </span>
                        <h3 className="text-base font-semibold text-[#244536] mt-1.5">{s.name}</h3>
                        <p className="text-xs text-[#5A6056] mt-0.5 flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5" />
                          {s.locality}, {s.city} ({s.distanceKm} km)
                        </p>
                      </div>
                      {s.isNewSmallSupplier && (
                        <span className="text-xs font-medium text-[#6D5020] shrink-0">
                          New Supplier
                        </span>
                      )}
                    </div>

                    <div className="flex flex-wrap gap-x-4 gap-y-1 text-xs">
                      <span
                        className={`inline-flex items-center gap-1 font-medium ${
                          s.drugLicenceStatus === 'verified' ? 'text-[#315B4B]' : 'text-[#854532]'
                        }`}
                      >
                        <ShieldCheck className="w-3.5 h-3.5" />
                        Drug Licence: {s.drugLicenceStatus}
                      </span>
                      <span
                        className={`font-medium ${
                          s.gstStatus === 'verified' ? 'text-[#315B4B]' : 'text-[#854532]'
                        }`}
                      >
                        GST: {s.gstStatus}
                      </span>
                    </div>

                    {/* Transparent Trust Passport */}
                    <div
                      className="border border-[#DDD5C7] rounded-lg p-3.5 text-xs space-y-2"
                      style={{
                        background:
                          'linear-gradient(155deg, var(--fm-bg) 0%, rgba(167,181,160,0.18) 100%)',
                      }}
                    >
                      <div className="flex items-center justify-between gap-2">
                        <span className="font-semibold text-[#244536]">Trust Passport</span>
                        <span className="font-mono text-[#5A6056] tabular-nums">
                          {ranked.confirmedOrdersCount} confirmed
                          {ranked.disputedOrdersCount > 0 ? ` · ${ranked.disputedOrdersCount} disputed` : ''}
                          {ranked.unconfirmedOrdersCount > 0
                            ? ` · ${ranked.unconfirmedOrdersCount} pending`
                            : ''}
                        </span>
                      </div>
                      <div className="grid grid-cols-2 gap-3 pt-0.5">
                        <div>
                          <div className="flex justify-between font-mono text-[0.6875rem] text-[#30342F] tabular-nums">
                            <span>On-Time</span>
                            <span>{ranked.smoothedOnTimeRate}%</span>
                          </div>
                          <div className="mt-1 h-1.5 rounded-full bg-[#DDD5C7] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#315B4B]"
                              style={{ width: `${Math.min(100, ranked.smoothedOnTimeRate)}%` }}
                            />
                          </div>
                        </div>
                        <div>
                          <div className="flex justify-between font-mono text-[0.6875rem] text-[#30342F] tabular-nums">
                            <span>Accuracy</span>
                            <span>{ranked.smoothedCorrectRate}%</span>
                          </div>
                          <div className="mt-1 h-1.5 rounded-full bg-[#DDD5C7] overflow-hidden">
                            <div
                              className="h-full rounded-full bg-[#D0B17B]"
                              style={{ width: `${Math.min(100, ranked.smoothedCorrectRate)}%` }}
                            />
                          </div>
                        </div>
                      </div>
                      <p className="text-[0.6875rem] text-[#5A6056]">{ranked.explanation}</p>
                    </div>

                    <p className="text-xs text-[#5A6056]">
                      <strong className="text-[#30342F]">Products:</strong>{' '}
                      {s.catalogSummary.join(' · ')}
                    </p>
                  </div>

                  <div className="pt-3 border-t border-[#EAE3D7] flex items-center justify-between gap-2">
                    <span className="text-xs font-mono text-[#5A6056]">{s.businessContact}</span>
                    <button
                      type="button"
                      onClick={() => setOrderingSupplier(s)}
                      className="min-h-[40px] px-4 py-1.5 bg-[#315B4B] hover:bg-[#26483B] text-white text-xs font-medium rounded-md whitespace-nowrap"
                    >
                      Place Order
                    </button>
                  </div>
                </article>
              );
            })}
          </div>

          <section className="bg-[#FFFCF6] border border-[#DDD5C7] rounded-lg p-5 space-y-3">
            <h3 className="text-base font-semibold text-[#30342F]">
              Recent Orders & Delivery Confirmations
            </h3>
            <div className="divide-y divide-[#EAE3D7] text-sm">
              {supplierOrders.map((ord) => (
                <div
                  key={ord.id}
                  className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <p className="font-medium text-[#30342F]">{ord.supplierName}</p>
                    <p className="text-xs text-[#5A6056]">
                      {ord.itemsSummary} · ₹{ord.totalAmount.toLocaleString('en-IN')} · Status:{' '}
                      <strong>{ord.status}</strong>
                    </p>
                  </div>
                  {ord.status === 'ordered' && (
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={async () => {
                          await onConfirmDelivery(ord, true);
                          setNotice('Delivery confirmed as on-time & accurate. Trust Passport updated.');
                        }}
                        className="min-h-[38px] px-3 py-1.5 bg-[#315B4B] text-white text-xs font-medium rounded-md"
                      >
                        Confirm On-Time & Accurate
                      </button>
                      <button
                        type="button"
                        onClick={async () => {
                          await onConfirmDelivery(ord, false, 'Shortage or delay reported');
                          setNotice('Delivery issue recorded on order.');
                        }}
                        className="min-h-[38px] px-3 py-1.5 border border-[#CFC6B6] text-xs font-medium rounded-md"
                      >
                        Report Issue
                      </button>
                    </div>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* AREA 2: GROUP ORDERS (POOL) */}
      {tab === 'group_orders' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-5 bg-[#FFFCF6] border border-[#DDD5C7] rounded-lg p-5 space-y-4">
            <div>
              <h2 className="text-base font-semibold text-[#30342F]">
                Add Your Requirement to a Group Order
              </h2>
              <p className="text-xs text-[#5A6056] mt-0.5">
                Speak, pick from My Stock, repeat a past order, or choose a pool. Individual requests stay private until <strong>5 pharmacies</strong> join.
              </p>
            </div>

            {/* Natural Language / Voice Demand Input */}
            <div className="bg-[#F3EDE2] border border-[#DDD5C7] rounded-md p-3 space-y-2">
              <div className="flex items-center justify-between gap-2">
                <span className="text-xs font-medium text-[#30342F]">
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
                  className="flex-1 min-h-[38px] px-2.5 bg-[#FFFCF6] border border-[#CFC6B6] rounded text-xs"
                />
                <button
                  type="button"
                  disabled={interpretingDemand || !demandNlText.trim()}
                  onClick={() => handleInterpretDemand(demandNlText)}
                  className="min-h-[38px] px-3 bg-[#315B4B] text-white text-xs font-medium rounded inline-flex items-center gap-1 disabled:opacity-50"
                >
                  {interpretingDemand ? (
                    <Loader2 className="w-3.5 h-3.5 animate-spin" />
                  ) : (
                    <Sparkles className="w-3.5 h-3.5" />
                  )}
                  <span>Fill</span>
                </button>
              </div>
              {demandError && <p className="text-[0.6875rem] text-[#9E2A2B]">{demandError}</p>}
            </div>

            {/* Quick Select from My Stock & Repeat Previous */}
            <div className="space-y-2">
              <p className="text-xs font-medium text-[#5A6056]">Quick Pick from My Stock / Repeat:</p>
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
                      className="px-2.5 py-1 bg-[#D0B17B]/18 border border-[#D0B17B] text-[#6D5020] rounded text-[0.6875rem] font-medium"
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
                    className="px-2.5 py-1 bg-[#EAE3D7] border border-[#CFC6B6] text-[#30342F] rounded text-[0.6875rem]"
                  >
                    Repeat: {req.medicineName} ({req.quantity})
                  </button>
                ))}
              </div>
            </div>

            <label className="block text-sm">
              <span className="text-xs font-medium text-[#30342F]">Select Medicine Pool</span>
              <select
                value={joinPoolId}
                onChange={(e) => handlePoolSelectChange(e.target.value)}
                className="mt-1 w-full min-h-[44px] px-3 border border-[#CFC6B6] rounded-md bg-[#FFFCF6]"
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
                <span className="font-medium text-[#30342F]">Medicine Name (or search catalogue)</span>
                <input
                  value={demandMedicineName}
                  onChange={(e) => setDemandMedicineName(e.target.value)}
                  className="mt-1 w-full min-h-[40px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md text-sm"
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
                      className="px-2 py-1 bg-[#FFFCF6] hover:bg-[#A7B5A0]/20 border border-[#CFC6B6] rounded text-[0.6875rem]"
                    >
                      {cat.brandName} · {cat.packSize}
                    </button>
                  ))}
                </div>
              )}
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-xs">
              <label className="block">
                <span className="font-medium text-[#30342F]">Strength</span>
                <input
                  value={demandStrength}
                  onChange={(e) => setDemandStrength(e.target.value)}
                  className="mt-1 w-full min-h-[38px] px-2.5 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md"
                />
              </label>
              <label className="block">
                <span className="font-medium text-[#30342F]">Form</span>
                <input
                  value={demandForm}
                  onChange={(e) => setDemandForm(e.target.value)}
                  className="mt-1 w-full min-h-[38px] px-2.5 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md"
                />
              </label>
              <label className="block">
                <span className="font-medium text-[#30342F]">Pack Size</span>
                <input
                  value={demandPackSize}
                  onChange={(e) => setDemandPackSize(e.target.value)}
                  className="mt-1 w-full min-h-[38px] px-2.5 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md"
                />
              </label>
            </div>

            <div className="grid grid-cols-3 gap-2.5 text-sm">
              <label className="block">
                <span className="text-xs font-medium text-[#30342F]">Quantity *</span>
                <input
                  type="number"
                  min={1}
                  value={joinQty}
                  onChange={(e) => setJoinQty(Number(e.target.value))}
                  className="mt-1 w-full min-h-[42px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md font-mono"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-[#30342F]">Max Price (₹)</span>
                <input
                  type="number"
                  step="0.5"
                  value={joinMaxPrice}
                  onChange={(e) => setJoinMaxPrice(Number(e.target.value))}
                  className="mt-1 w-full min-h-[42px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md font-mono"
                />
              </label>
              <label className="block">
                <span className="text-xs font-medium text-[#30342F]">Required By</span>
                <input
                  type="date"
                  value={requiredByDate}
                  onChange={(e) => setRequiredByDate(e.target.value)}
                  className="mt-1 w-full min-h-[42px] px-2 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md text-xs font-mono"
                />
              </label>
            </div>

            {!confirmJoin ? (
              <button
                type="button"
                onClick={() => setConfirmJoin(true)}
                className="w-full min-h-[46px] px-4 py-2 bg-[#315B4B] hover:bg-[#26483B] text-white text-sm font-medium rounded-lg"
              >
                Preview & Join Group Order
              </button>
            ) : (
              <div className="bg-[#D0B17B]/18 border border-[#D0B17B] rounded-md p-3.5 space-y-2.5">
                <p className="text-xs font-semibold text-[#30342F]">
                  Review Your Requirement Before Submitting:
                </p>
                <p className="text-xs text-[#30342F]">
                  {demandMedicineName} ({demandStrength} · {demandForm} · {demandPackSize}) —{' '}
                  <strong className="font-mono">{joinQty} units</strong> at max ₹{joinMaxPrice}
                  {requiredByDate ? ` · Needed by ${requiredByDate}` : ''}
                </p>
                <div className="flex gap-2">
                  <button
                    type="button"
                    onClick={async () => {
                      await onJoinPool(joinPoolId, joinQty, joinMaxPrice);
                      setConfirmJoin(false);
                      onClearPoolPrefill?.();
                      setNotice('Your requirement was added to the group order pool.');
                    }}
                    className="min-h-[38px] px-4 py-1.5 bg-[#315B4B] text-white text-xs font-medium rounded"
                  >
                    Confirm & Submit
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      setConfirmJoin(false);
                      onClearPoolPrefill?.();
                    }}
                    className="min-h-[38px] px-3.5 py-1.5 bg-[#FFFCF6] border border-[#CFC6B6] text-xs rounded"
                  >
                    Edit
                  </button>
                </div>
              </div>
            )}

            <div className="pt-3 border-t border-[#EAE3D7] space-y-2">
              <p className="text-xs font-semibold text-[#30342F]">Your Active Requests</p>
              {poolRequests.map((r) => (
                <p key={r.id} className="text-xs text-[#5A6056] font-mono">
                  {r.medicineName} · {r.quantity} strips · {r.status.replace(/_/g, ' ')}
                </p>
              ))}
            </div>
          </section>

          <section className="lg:col-span-7 space-y-4">
            {pools.map((pool) => {
              const unlocked = pool.participatingCount >= pool.thresholdCount;
              return (
                <article
                  key={pool.id}
                  className="fm-card rounded-2xl p-5 space-y-3.5"
                >
                  <div className="flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <h3 className="text-base font-semibold text-[#244536]">
                        {pool.medicineName} ({pool.strength})
                      </h3>
                      <p className="text-xs text-[#5A6056] mt-0.5">{pool.composition}</p>
                      <span
                        className={`inline-flex items-center gap-1 text-[0.6875rem] font-medium mt-2 px-2.5 py-0.5 rounded-full border ${
                          unlocked
                            ? 'bg-[#A7B5A0]/25 border-[#A7B5A0] text-[#315B4B]'
                            : 'bg-[#D0B17B]/20 border-[#D0B17B] text-[#6D5020]'
                        }`}
                      >
                        {unlocked ? <Unlock className="w-3 h-3" /> : <Lock className="w-3 h-3" />}
                        {unlocked
                          ? '5-Pharmacy Pool Unlocked'
                          : `${pool.participatingCount}/${pool.thresholdCount} pharmacies joined`}
                      </span>
                    </div>
                    <PoolProgressRing
                      participating={pool.participatingCount}
                      threshold={pool.thresholdCount}
                      unlocked={unlocked}
                    />
                  </div>

                  {!unlocked ? (
                    <p className="text-xs text-[#6D5020] bg-[#D0B17B]/18 border border-[#D0B17B] px-3 py-2.5 rounded">
                      Aggregated quantity and quotations remain hidden until{' '}
                      {pool.thresholdCount - pool.participatingCount} more pharmacies join (5-pharmacy minimum).
                    </p>
                  ) : (
                    <div className="space-y-3">
                      <div className="grid grid-cols-3 gap-3 bg-[#F3EDE2] border border-[#DDD5C7] p-3 rounded text-xs">
                        <div>
                          <span className="text-[#5A6056]">Combined Qty</span>
                          <p className="font-mono font-semibold text-[#30342F] mt-0.5">
                            {pool.totalAggregatedQty} strips
                          </p>
                        </div>
                        <div>
                          <span className="text-[#5A6056]">Baseline Price</span>
                          <p className="font-mono text-[#5A6056] mt-0.5">
                            ₹{pool.baselineUnitPrice.toFixed(2)}
                          </p>
                        </div>
                        <div>
                          <span className="text-[#5A6056]">Best Quote</span>
                          <p className="font-mono font-semibold text-[#315B4B] mt-0.5">
                            ₹{pool.bestQuotePrice.toFixed(2)}
                          </p>
                        </div>
                      </div>

                      {pool.quotesSummary.length > 0 && (
                        <div className="text-xs text-[#30342F] space-y-1">
                          <p className="font-semibold">Supplier Quotations:</p>
                          {pool.quotesSummary.map((q, i) => (
                            <p key={i}>{q}</p>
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
                          className="min-h-[40px] px-4 py-1.5 bg-[#315B4B] hover:bg-[#26483B] text-white text-xs font-medium rounded-md"
                        >
                          Prepare & Review RFQ
                        </button>
                      )}
                    </div>
                  )}
                </article>
              );
            })}
          </section>
        </div>
      )}

      {/* Order Confirmation Modal */}
      {orderingSupplier && (
        <div className="fixed inset-0 z-50 bg-black/35 flex items-center justify-center p-4">
          <form
            onSubmit={async (e) => {
              e.preventDefault();
              await onPlaceOrder(orderingSupplier, orderItems, Number(orderAmount));
              setNotice(`Order confirmed and sent to ${orderingSupplier.name}.`);
              setOrderingSupplier(null);
            }}
            className="bg-[#FFFCF6] border border-[#DDD5C7] rounded-lg max-w-md w-full p-6 space-y-4"
          >
            <h3 className="text-lg font-semibold text-[#30342F]">
              Confirm Order: {orderingSupplier.name}
            </h3>
            <label className="block text-sm">
              <span className="text-xs font-medium text-[#30342F]">Medicines & Quantities</span>
              <textarea
                rows={3}
                required
                value={orderItems}
                onChange={(e) => setOrderItems(e.target.value)}
                className="mt-1 w-full p-2.5 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md text-sm"
              />
            </label>
            <label className="block text-sm">
              <span className="text-xs font-medium text-[#30342F]">Estimated Total (₹)</span>
              <input
                type="number"
                min={1}
                required
                value={orderAmount}
                onChange={(e) => setOrderAmount(Number(e.target.value))}
                className="mt-1 w-full min-h-[42px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md font-mono"
              />
            </label>
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setOrderingSupplier(null)}
                className="min-h-[42px] px-4 py-2 border border-[#CFC6B6] rounded-md text-sm"
              >
                Cancel
              </button>
              <button
                type="submit"
                className="min-h-[42px] px-5 py-2 bg-[#315B4B] text-white rounded-md text-sm font-medium"
              >
                Confirm Order
              </button>
            </div>
          </form>
        </div>
      )}

      {/* RFQ Review & Approval Modal */}
      {rfqReviewPool && (
        <div className="fixed inset-0 z-50 bg-black/35 flex items-center justify-center p-4">
          <div className="bg-[#FFFCF6] border border-[#DDD5C7] rounded-lg max-w-lg w-full p-6 space-y-4">
            <h3 className="text-lg font-semibold text-[#30342F]">
              Review Request for Quotation (RFQ)
            </h3>
            <p className="text-xs text-[#5A6056]">
              Please review and edit the prepared quotation request below before approving it to send to verified suppliers.
            </p>
            <textarea
              rows={4}
              value={rfqText}
              onChange={(e) => setRfqText(e.target.value)}
              className="w-full p-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md text-sm"
            />
            <div className="flex justify-end gap-2">
              <button
                type="button"
                onClick={() => setRfqReviewPool(null)}
                className="min-h-[42px] px-4 py-2 border border-[#CFC6B6] rounded-md text-sm"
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
                className="min-h-[42px] px-5 py-2 bg-[#315B4B] text-white rounded-md text-sm font-medium inline-flex items-center gap-1.5"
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
