import React, { useMemo } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  CalendarClock,
  CheckCircle2,
  ClipboardList,
  Clock,
  History,
  Package,
  Plus,
  RefreshCw,
  Truck,
} from 'lucide-react';
import { MitraCharacter } from '../MitraCharacter';
import type { UseClinicStoreResult } from '../../hooks/useClinicStore';
import type { ClinicSection } from '../../types/clinic';
import type { Language } from '../../types/fairmeds';
import {
  CLINIC_CATEGORY_LABELS,
  CLINIC_ORDER_STATUS_LABELS,
  CLINIC_REQ_STATUS_LABELS,
  CLINIC_STOCK_ACTION_LABELS,
  CLINIC_TYPE_LABELS,
  classifyBatchExpiry,
  daysUntilDate,
  estimateBatchValue,
  formatInr,
  formatShortTimestamp,
  isMedicineLowStock,
  isMedicineOutOfStock,
} from '../../lib/clinicUtils';
import {
  CLINIC_BTN_PRIMARY,
  CLINIC_BTN_SECONDARY,
  CLINIC_CARD,
  CLINIC_SECTION_HEADING,
  statusChipClass,
} from './clinicUi';

export type ClinicDashboardAction = 'add_inventory' | 'new_requirement' | 'stock_logs';

interface ClinicDashboardPageProps {
  lang: Language;
  clinic: UseClinicStoreResult;
  reduceMotion?: boolean;
  onNavigate: (section: ClinicSection, action?: ClinicDashboardAction) => void;
  onOpenMitra?: () => void;
}

interface AttentionItem {
  id: string;
  count: number;
  title: string;
  detail: string;
  cta: string;
  section: ClinicSection;
  tone: 'danger' | 'amber' | 'sage';
}

export const ClinicDashboardPage: React.FC<ClinicDashboardPageProps> = ({
  lang,
  clinic,
  reduceMotion = false,
  onNavigate,
  onOpenMitra,
}) => {
  const hi = lang === 'hi';
  const profile = clinic.clinicProfile;
  const expiryDays = profile?.expiryAlertDays ?? 90;
  const lowThreshold = profile?.lowStockDefault ?? 10;

  const canManageInv = clinic.isOwner || clinic.hasPermission('manage_inventory');
  const canCreateReq = clinic.isOwner || clinic.hasPermission('manage_requirements');
  const canViewOrders =
    clinic.isOwner ||
    clinic.hasPermission('manage_orders') ||
    clinic.hasPermission('view_inventory');

  const metrics = useMemo(() => {
    const meds = clinic.medicines;
    const batches = clinic.batches;
    const reqs = clinic.requirements;
    const orders = clinic.supplierOrders;

    const totalMedicines = meds.length;
    const totalUnits = meds.reduce((sum, m) => sum + Math.max(0, m.currentQty), 0);
    const outOfStockMeds = meds.filter((m) => isMedicineOutOfStock(m));
    const lowStockMeds = meds.filter((m) => isMedicineLowStock(m, lowThreshold));
    const healthyStockCount = Math.max(
      0,
      totalMedicines - outOfStockMeds.length - lowStockMeds.length
    );

    const expiredBatches = batches.filter(
      (b) => classifyBatchExpiry(b, expiryDays) === 'expired'
    );
    const expiringSoonBatches = batches
      .filter((b) => classifyBatchExpiry(b, expiryDays) === 'expiring_soon')
      .sort((a, b) => daysUntilDate(a.expiryDate) - daysUntilDate(b.expiryDate));

    const atRiskValue = [...expiredBatches, ...expiringSoonBatches].reduce(
      (sum, b) => sum + estimateBatchValue(b),
      0
    );

    const pendingReqs = reqs.filter((r) => ['submitted', 'approved'].includes(r.status));
    const urgentReqs = pendingReqs.filter((r) => r.urgency === 'urgent');

    const activeOrders = orders.filter((o) =>
      ['ordered', 'partially_received', 'disputed'].includes(o.status)
    );
    const disputedOrders = orders.filter((o) => o.status === 'disputed');

    const activeOrderedUnits = activeOrders.reduce(
      (sum, o) => sum + Math.max(0, o.totalOrderedQty || 0),
      0
    );
    const activeReceivedUnits = activeOrders.reduce(
      (sum, o) => sum + Math.max(0, o.totalReceivedQty || 0),
      0
    );

    // Compute real top category by unit count
    const categoryTotals = new Map<string, number>();
    for (const m of meds) {
      const qty = Math.max(0, m.currentQty);
      categoryTotals.set(m.category, (categoryTotals.get(m.category) ?? 0) + qty);
    }
    let topCategoryKey: string | null = null;
    let topCategoryQty = 0;
    for (const [key, qty] of categoryTotals.entries()) {
      if (qty > topCategoryQty) {
        topCategoryKey = key;
        topCategoryQty = qty;
      }
    }

    const nearestExpiryDays =
      expiringSoonBatches.length > 0 ? daysUntilDate(expiringSoonBatches[0].expiryDate) : null;

    return {
      totalMedicines,
      totalUnits,
      outOfStockCount: outOfStockMeds.length,
      lowStockCount: lowStockMeds.length,
      healthyStockCount,
      expiredCount: expiredBatches.length,
      expiringCount: expiringSoonBatches.length,
      nearestExpiryDays,
      atRiskValue,
      pendingReqs,
      urgentReqsCount: urgentReqs.length,
      activeOrders,
      disputedOrdersCount: disputedOrders.length,
      activeOrderedUnits,
      activeReceivedUnits,
      topCategoryKey,
      topCategoryQty,
      recentLogs: clinic.stockLogs.slice(0, 5),
    };
  }, [
    clinic.medicines,
    clinic.batches,
    clinic.requirements,
    clinic.supplierOrders,
    clinic.stockLogs,
    expiryDays,
    lowThreshold,
  ]);

  const attentionItems = useMemo<AttentionItem[]>(() => {
    const items: AttentionItem[] = [];
    if (metrics.expiredCount > 0) {
      items.push({
        id: 'expired',
        count: metrics.expiredCount,
        title: hi ? 'एक्सपायर्ड बैच पृथक करें' : 'Expired batches need removal',
        detail: hi
          ? `${metrics.expiredCount} बैच समाप्ति तिथि पार कर चुके हैं`
          : `${metrics.expiredCount} batch${metrics.expiredCount === 1 ? ' is' : 'es are'} past expiry`,
        cta: hi ? 'समीक्षा करें' : 'Review',
        section: 'expiry',
        tone: 'danger',
      });
    }
    if (metrics.outOfStockCount > 0) {
      items.push({
        id: 'out',
        count: metrics.outOfStockCount,
        title: hi ? 'दवाइयाँ स्टॉक से बाहर' : 'Medicines out of stock',
        detail: hi
          ? `${metrics.outOfStockCount} दवाइयों की मात्रा शून्य है`
          : `${metrics.outOfStockCount} item${metrics.outOfStockCount === 1 ? ' has' : 's have'} zero units on hand`,
        cta: hi ? 'इन्वेंटरी खोलें' : 'View stock',
        section: 'inventory',
        tone: 'danger',
      });
    }
    if (metrics.disputedOrdersCount > 0) {
      items.push({
        id: 'disputed',
        count: metrics.disputedOrdersCount,
        title: hi ? 'विवादित आपूर्तिकर्ता ऑर्डर' : 'Disputed supplier orders',
        detail: hi
          ? `${metrics.disputedOrdersCount} ऑर्डर पर समाधान प्रतीक्षित`
          : `${metrics.disputedOrdersCount} order${metrics.disputedOrdersCount === 1 ? ' requires' : 's require'} follow-up`,
        cta: hi ? 'ऑर्डर देखें' : 'Inspect',
        section: 'orders',
        tone: 'danger',
      });
    }
    if (metrics.expiringCount > 0) {
      items.push({
        id: 'expiring',
        count: metrics.expiringCount,
        title: hi
          ? `${expiryDays} दिनों में एक्सपायर होने वाले बैच`
          : `Expiring within ${expiryDays} days`,
        detail:
          metrics.nearestExpiryDays !== null
            ? hi
              ? `निकटतम बैच ${metrics.nearestExpiryDays} दिनों में समाप्त`
              : `Earliest expires in ${metrics.nearestExpiryDays} day${metrics.nearestExpiryDays === 1 ? '' : 's'}`
            : hi
            ? 'पहले उपयोग करने के लिए समीक्षा करें'
            : 'Plan early dispensing or return',
        cta: hi ? 'बैच देखें' : 'Open expiry',
        section: 'expiry',
        tone: 'amber',
      });
    }
    if (metrics.lowStockCount > 0) {
      items.push({
        id: 'low',
        count: metrics.lowStockCount,
        title: hi ? 'कम स्टॉक वाली दवाइयाँ' : 'Low-stock medicines',
        detail: hi
          ? `${metrics.lowStockCount} दवाइयाँ पार स्तर से नीचे`
          : `${metrics.lowStockCount} item${metrics.lowStockCount === 1 ? ' is' : 's are'} below par level`,
        cta: hi ? 'पुनः स्टॉक' : 'Restock',
        section: 'inventory',
        tone: 'amber',
      });
    }
    if (metrics.urgentReqsCount > 0) {
      items.push({
        id: 'urgent_reqs',
        count: metrics.urgentReqsCount,
        title: hi ? 'तत्काल विभाग माँगें' : 'Urgent department requests',
        detail: hi
          ? `${metrics.urgentReqsCount} तत्काल माँग स्वीकृति के लिए प्रतीक्षित`
          : `${metrics.urgentReqsCount} urgent request${metrics.urgentReqsCount === 1 ? ' awaits' : 's await'} fulfillment`,
        cta: hi ? 'माँग देखें' : 'Review',
        section: 'requirements',
        tone: 'amber',
      });
    }
    return items;
  }, [metrics, expiryDays, hi]);

  const healthyPct =
    metrics.totalMedicines > 0 ? (metrics.healthyStockCount / metrics.totalMedicines) * 100 : 0;
  const lowPct =
    metrics.totalMedicines > 0 ? (metrics.lowStockCount / metrics.totalMedicines) * 100 : 0;
  const outPct =
    metrics.totalMedicines > 0 ? (metrics.outOfStockCount / metrics.totalMedicines) * 100 : 0;

  const isBrandNewClinic =
    metrics.totalMedicines === 0 &&
    metrics.pendingReqs.length === 0 &&
    metrics.activeOrders.length === 0;

  const fulfillmentPct =
    metrics.activeOrderedUnits > 0
      ? Math.min(100, Math.round((metrics.activeReceivedUnits / metrics.activeOrderedUnits) * 100))
      : null;

  const clinicTypeLabel = profile?.clinicType
    ? CLINIC_TYPE_LABELS[profile.clinicType]?.[lang] ?? profile.clinicType
    : hi
    ? 'क्लिनिक'
    : 'Clinic';

  const statusText =
    profile?.registrationStatus === 'verified'
      ? hi
        ? 'सत्यापित'
        : 'Verified'
      : profile?.registrationStatus === 'submitted'
      ? hi
        ? 'समीक्षाधीन'
        : 'Submitted for review'
      : hi
      ? 'ड्राफ्ट'
      : 'Draft';

  return (
    <div className="space-y-6">
      {/* 1. Welcome & Header Area */}
      <header className="flex flex-col sm:flex-row sm:items-end justify-between gap-4 pb-1">
        <div className="min-w-0">
          <p className="text-xs font-medium text-[var(--fm-muted)] tracking-wide">
            {clinicTypeLabel}
            {profile?.city ? ` · ${profile.city}` : ''}
            {` · ${statusText}`}
          </p>
          <h1 className={`${CLINIC_SECTION_HEADING} mt-1 break-words`}>
            {profile?.name || (hi ? 'क्लिनिक डैशबोर्ड' : 'Clinic dashboard')}
          </h1>
          <p className="text-sm text-[var(--fm-text-soft)] mt-1">
            {hi
              ? 'आज की डिस्पेंसरी स्थिति, प्राथमिकता अलर्ट और खरीद प्रवाह।'
              : 'Today’s dispensary health, priority alerts, and procurement flow.'}
          </p>
        </div>
        <button
          type="button"
          onClick={() => void clinic.loadClinicData(true)}
          disabled={clinic.dataLoading}
          className={`${CLINIC_BTN_SECONDARY} shrink-0 self-start sm:self-auto`}
        >
          <RefreshCw className={`w-4 h-4 ${clinic.dataLoading ? 'animate-spin' : ''}`} />
          <span>{hi ? 'रीफ़्रेश करें' : 'Refresh'}</span>
        </button>
      </header>

      {/* 2. Attention Required / Priority Alerts */}
      <section aria-label={hi ? 'प्राथमिकता अलर्ट' : 'Priority alerts'}>
        {attentionItems.length > 0 ? (
          <div className={`${CLINIC_CARD} p-4 sm:p-5`}>
            <div className="flex flex-wrap items-center justify-between gap-2 mb-3.5">
              <div className="flex items-center gap-2">
                <AlertTriangle className="w-4 h-4 text-[var(--fm-warn-fg)] shrink-0" />
                <h2 className="text-sm font-semibold text-[var(--fm-heading)]">
                  {hi ? 'ध्यान देने योग्य विषय' : 'Needs your attention'}
                </h2>
              </div>
              <span className="text-xs font-medium text-[var(--fm-muted)] tabular-nums">
                {hi
                  ? `${attentionItems.length} सक्रिय अलर्ट`
                  : `${attentionItems.length} active alert${attentionItems.length === 1 ? '' : 's'}`}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 xl:grid-cols-3 gap-2.5">
              {attentionItems.slice(0, 6).map((item) => {
                const isDanger = item.tone === 'danger';
                return (
                  <button
                    key={item.id}
                    type="button"
                    onClick={() => onNavigate(item.section)}
                    className={`group w-full text-left rounded-lg border bg-[var(--fm-surface-2)] hover:bg-[var(--fm-hover)] px-3.5 py-3 flex items-center gap-3 transition-colors cursor-pointer ${
                      isDanger
                        ? 'border-[var(--fm-danger-border)]'
                        : 'border-[var(--fm-warn-border)]'
                    }`}
                  >
                    <span
                      className={`w-9 h-9 rounded-lg shrink-0 flex items-center justify-center text-sm font-bold tabular-nums border ${
                        isDanger
                          ? 'border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] text-[var(--fm-danger-fg)]'
                          : 'border-[var(--fm-warn-border)] bg-[var(--fm-warn-bg)] text-[var(--fm-warn-fg)]'
                      }`}
                    >
                      {item.count}
                    </span>
                    <div className="min-w-0 flex-1">
                      <p className="text-sm font-semibold text-[var(--fm-heading)] truncate">
                        {item.title}
                      </p>
                      <p className="text-xs text-[var(--fm-text-soft)] truncate mt-0.5">
                        {item.detail}
                      </p>
                    </div>
                    <ArrowRight className="w-4 h-4 text-[var(--fm-text-soft)] group-hover:text-[var(--fm-accent)] group-hover:translate-x-0.5 transition-all shrink-0" />
                  </button>
                );
              })}
            </div>
          </div>
        ) : (
          <div className="rounded-xl border border-[var(--fm-success-border)] bg-[var(--fm-success-bg)] px-4 py-3.5 flex items-center gap-3">
            <CheckCircle2 className="w-5 h-5 text-[var(--fm-success-fg)] shrink-0" />
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--fm-success-fg)]">
                {hi ? 'डिस्पेंसरी में कोई तात्कालिक अलर्ट नहीं है' : 'All clear across the dispensary'}
              </p>
              <p className="text-xs text-[var(--fm-text-soft)] mt-0.5">
                {hi
                  ? `कोई एक्सपायर्ड बैच, स्टॉक की कमी या विवादित ऑर्डर लंबित नहीं है (${expiryDays}-दिन विंडो)।`
                  : `No expired batches, stockouts, or disputed orders inside your ${expiryDays}-day window.`}
              </p>
            </div>
          </div>
        )}
      </section>

      {/* 3. Quick Actions — Clear Visual Hierarchy */}
      <section aria-label={hi ? 'त्वरित कार्य' : 'Quick actions'} className="space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center gap-2.5">
          {/* Primary dominant CTA */}
          {canManageInv ? (
            <button
              type="button"
              onClick={() => onNavigate('inventory', 'add_inventory')}
              className={`${CLINIC_BTN_PRIMARY} px-5`}
            >
              <Plus className="w-4 h-4" />
              <span>{hi ? 'इन्वेंटरी जोड़ें' : 'Add Inventory'}</span>
            </button>
          ) : (
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className={`${CLINIC_BTN_PRIMARY} px-5`}
            >
              <Package className="w-4 h-4" />
              <span>{hi ? 'इन्वेंटरी देखें' : 'Open Inventory'}</span>
            </button>
          )}

          {/* Secondary featured actions */}
          {canCreateReq && (
            <button
              type="button"
              onClick={() => onNavigate('requirements', 'new_requirement')}
              className={CLINIC_BTN_SECONDARY}
            >
              <ClipboardList className="w-4 h-4 text-[var(--fm-accent)]" />
              <span>{hi ? 'दवा माँग उठाएँ' : 'Raise Medicine Requirement'}</span>
            </button>
          )}

          <button
            type="button"
            onClick={() => onNavigate('expiry')}
            className={CLINIC_BTN_SECONDARY}
          >
            <CalendarClock className="w-4 h-4 text-[var(--fm-warn-fg)]" />
            <span>{hi ? 'एक्सपायरी स्टॉक समीक्षा' : 'Review Expiring Stock'}</span>
          </button>
        </div>

        {/* Compact utility actions */}
        <div className="flex flex-wrap items-center gap-2 pt-0.5 text-xs">
          {canViewOrders && (
            <button
              type="button"
              onClick={() => onNavigate('orders')}
              className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded-lg border border-transparent hover:border-[var(--fm-border)] hover:bg-[var(--fm-surface-2)] font-medium text-[var(--fm-text-soft)] hover:text-[var(--fm-heading)] transition-colors cursor-pointer"
            >
              <Truck className="w-3.5 h-3.5 text-[var(--fm-accent)]" />
              <span>{hi ? 'लंबित ऑर्डर देखें' : 'View Pending Orders'}</span>
              {metrics.activeOrders.length > 0 && (
                <span className="text-[var(--fm-muted)] tabular-nums">
                  ({metrics.activeOrders.length})
                </span>
              )}
            </button>
          )}
          <button
            type="button"
            onClick={() => onNavigate('inventory', 'stock_logs')}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded-lg border border-transparent hover:border-[var(--fm-border)] hover:bg-[var(--fm-surface-2)] font-medium text-[var(--fm-text-soft)] hover:text-[var(--fm-heading)] transition-colors cursor-pointer"
          >
            <History className="w-3.5 h-3.5 text-[var(--fm-accent)]" />
            <span>{hi ? 'स्टॉक मूवमेंट दर्ज करें' : 'Record Stock Movement'}</span>
          </button>
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="inline-flex items-center gap-1.5 min-h-[36px] px-2.5 rounded-lg border border-transparent hover:border-[var(--fm-border)] hover:bg-[var(--fm-surface-2)] font-medium text-[var(--fm-text-soft)] hover:text-[var(--fm-heading)] transition-colors cursor-pointer"
          >
            <Clock className="w-3.5 h-3.5 text-[var(--fm-accent)]" />
            <span>{hi ? 'रिपोर्ट देखें' : 'Open Reports'}</span>
          </button>
        </div>
      </section>

      {/* Optional clean onboarding strip when workspace is brand new */}
      {isBrandNewClinic && (
        <section className={`${CLINIC_CARD} p-5 flex flex-col sm:flex-row sm:items-center justify-between gap-4`}>
          <div className="space-y-1">
            <h2 className="text-base font-semibold text-[var(--fm-heading)]">
              {hi ? 'अपना क्लिनिक स्टॉक शुरू करें' : 'Set up your dispensary records'}
            </h2>
            <p className="text-sm text-[var(--fm-text-soft)] max-w-xl">
              {hi
                ? 'पहली दवा और बैच जोड़ें ताकि कम स्टॉक, एक्सपायरी अलर्ट और खरीद योजना अपने आप गणना हो सकें।'
                : 'Add your first medicine and batch to unlock automated expiry alerts, par-level tracking, and department requisitions.'}
            </p>
          </div>
          {canManageInv && (
            <button
              type="button"
              onClick={() => onNavigate('inventory', 'add_inventory')}
              className={`${CLINIC_BTN_PRIMARY} shrink-0`}
            >
              <Plus className="w-4 h-4" />
              <span>{hi ? 'पहली दवा जोड़ें' : 'Add first medicine'}</span>
            </button>
          )}
        </section>
      )}

      {/* 4. Inventory & Operational Overview */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Inventory Health */}
        <div className={`${CLINIC_CARD} lg:col-span-6 p-5 flex flex-col`}>
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-[var(--fm-border)]">
            <div className="flex items-center gap-2">
              <Package className="w-4 h-4 text-[var(--fm-accent)]" />
              <h2 className="text-sm font-semibold text-[var(--fm-heading)]">
                {hi ? 'इन्वेंटरी स्वास्थ्य' : 'Inventory overview'}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inventory')}
              className="text-xs font-medium text-[var(--fm-accent)] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>{hi ? 'सभी दवाइयाँ' : 'View inventory'}</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {/* 4 hairline-divided tabular figures (crosshair on 2x2 mobile, vertical rules on sm+) */}
          <div className="grid grid-cols-2 sm:grid-cols-4 py-4">
            <div className="pb-3 pr-3 border-r border-b sm:pb-0 sm:border-b-0 sm:border-r border-[var(--fm-border)]">
              <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--fm-muted)]">
                {hi ? 'दवाइयाँ' : 'Medicines'}
              </p>
              <p className="font-display text-2xl font-semibold text-[var(--fm-heading)] tabular-nums mt-0.5">
                {metrics.totalMedicines}
              </p>
            </div>
            <div className="pb-3 pl-3 border-b sm:pb-0 sm:px-3 sm:border-b-0 sm:border-r border-[var(--fm-border)]">
              <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--fm-muted)]">
                {hi ? 'कुल यूनिट' : 'Units'}
              </p>
              <p className="font-display text-2xl font-semibold text-[var(--fm-heading)] tabular-nums mt-0.5">
                {metrics.totalUnits.toLocaleString('en-IN')}
              </p>
            </div>
            <div className="pt-3 pr-3 border-r sm:pt-0 sm:px-3 sm:border-r border-[var(--fm-border)]">
              <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--fm-muted)]">
                {hi ? 'कम / शून्य' : 'Low / Out'}
              </p>
              <p
                className={`font-display text-2xl font-semibold tabular-nums mt-0.5 ${
                  metrics.lowStockCount + metrics.outOfStockCount > 0
                    ? 'text-[var(--fm-warn-fg)]'
                    : 'text-[var(--fm-heading)]'
                }`}
              >
                {metrics.lowStockCount + metrics.outOfStockCount}
              </p>
            </div>
            <div className="pt-3 pl-3 sm:pt-0 sm:pl-3">
              <p className="text-[11px] font-medium uppercase tracking-wider text-[var(--fm-muted)]">
                {hi ? 'एक्सपायरी जोखिम' : 'Expiry risk'}
              </p>
              <p
                className={`font-display text-2xl font-semibold tabular-nums mt-0.5 ${
                  metrics.expiredCount > 0
                    ? 'text-[var(--fm-danger-fg)]'
                    : metrics.expiringCount > 0
                    ? 'text-[var(--fm-warn-fg)]'
                    : 'text-[var(--fm-heading)]'
                }`}
              >
                {metrics.expiredCount + metrics.expiringCount}
              </p>
            </div>
          </div>

          {/* Single proportional stock-health bar */}
          <div className="mt-auto pt-4 border-t border-[var(--fm-border)] space-y-2.5">
            <div className="flex items-center justify-between text-xs text-[var(--fm-text-soft)]">
              <span>{hi ? 'स्टॉक स्तर वितरण' : 'Stock health breakdown'}</span>
              <span className="tabular-nums font-medium">
                {metrics.totalMedicines > 0
                  ? `${Math.round(healthyPct)}% ${hi ? 'पर्याप्त' : 'healthy'}`
                  : hi
                  ? 'डेटा प्रतीक्षित'
                  : 'No items yet'}
              </span>
            </div>
            <div
              role="img"
              aria-label={
                metrics.totalMedicines > 0
                  ? hi
                    ? `स्टॉक स्वास्थ्य: ${metrics.healthyStockCount} पर्याप्त, ${metrics.lowStockCount} कम, ${metrics.outOfStockCount} शून्य`
                    : `Stock health: ${metrics.healthyStockCount} healthy, ${metrics.lowStockCount} low, ${metrics.outOfStockCount} out of stock`
                  : hi
                  ? 'कोई स्टॉक डेटा उपलब्ध नहीं'
                  : 'No stock data yet'
              }
              className="h-2.5 w-full rounded-full bg-[var(--fm-chart-track)] overflow-hidden flex"
            >
              {metrics.totalMedicines > 0 && (
                <>
                  {healthyPct > 0 && (
                    <div
                      className="h-full bg-[var(--fm-chart-healthy)] transition-all duration-300"
                      style={{ width: `${healthyPct}%` }}
                    />
                  )}
                  {lowPct > 0 && (
                    <div
                      className="h-full bg-[var(--fm-chart-warn)] transition-all duration-300"
                      style={{ width: `${lowPct}%` }}
                    />
                  )}
                  {outPct > 0 && (
                    <div
                      className="h-full bg-[var(--fm-chart-danger)] transition-all duration-300"
                      style={{ width: `${outPct}%` }}
                    />
                  )}
                </>
              )}
            </div>
            <div className="flex flex-wrap items-center gap-x-4 gap-y-1 text-xs text-[var(--fm-text-soft)]">
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--fm-chart-healthy)]" />
                {hi ? 'पर्याप्त' : 'Healthy'}: {metrics.healthyStockCount}
              </span>
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--fm-chart-warn)]" />
                {hi ? 'कम' : 'Low'}: {metrics.lowStockCount}
              </span>
              <span className="inline-flex items-center gap-1.5 tabular-nums">
                <span className="w-2.5 h-2.5 rounded-full bg-[var(--fm-chart-danger)]" />
                {hi ? 'शून्य' : 'Out'}: {metrics.outOfStockCount}
              </span>
              {metrics.expiredCount + metrics.expiringCount > 0 && (
                <button
                  type="button"
                  onClick={() => onNavigate('expiry')}
                  className="ml-auto text-[var(--fm-accent)] hover:underline font-medium cursor-pointer"
                >
                  {hi ? 'एक्सपायरी खोलें' : 'Review batches'}
                </button>
              )}
            </div>
          </div>
        </div>

        {/* Right: Requirements & Purchase Orders Pipeline */}
        <div className={`${CLINIC_CARD} lg:col-span-6 p-5 flex flex-col`}>
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-[var(--fm-border)]">
            <div className="flex items-center gap-2">
              <Truck className="w-4 h-4 text-[var(--fm-accent)]" />
              <h2 className="text-sm font-semibold text-[var(--fm-heading)]">
                {hi ? 'माँग व खरीद प्रवाह' : 'Requirements & purchase orders'}
              </h2>
            </div>
            <div className="flex items-center gap-3 text-xs font-medium">
              <button
                type="button"
                onClick={() => onNavigate('requirements')}
                className="text-[var(--fm-accent)] hover:underline cursor-pointer"
              >
                {hi ? 'माँगें' : 'Requisitions'}
              </button>
              <button
                type="button"
                onClick={() => onNavigate('orders')}
                className="text-[var(--fm-accent)] hover:underline cursor-pointer"
              >
                {hi ? 'ऑर्डर' : 'Orders'}
              </button>
            </div>
          </div>

          <div className="divide-y divide-[var(--fm-border)] flex-1">
            {metrics.activeOrders.length === 0 && metrics.pendingReqs.length === 0 ? (
              <div className="py-10 text-center space-y-1">
                <p className="text-sm font-medium text-[var(--fm-text)]">
                  {hi ? 'कोई लंबित खरीद गतिविधि नहीं' : 'No open requisitions or orders'}
                </p>
                <p className="text-xs text-[var(--fm-muted)]">
                  {hi
                    ? 'नई विभाग माँग उठाएँ या आपूर्तिकर्ता ऑर्डर बनाएँ।'
                    : 'Raise a department requirement or place a supplier order to track fulfillment here.'}
                </p>
              </div>
            ) : (
              <>
                {metrics.activeOrders.slice(0, 3).map((order) => {
                  const pct =
                    order.totalOrderedQty > 0
                      ? Math.min(
                          100,
                          Math.round(((order.totalReceivedQty || 0) / order.totalOrderedQty) * 100)
                        )
                      : 0;
                  const tone =
                    order.status === 'disputed'
                      ? 'danger'
                      : order.status === 'partially_received'
                      ? 'amber'
                      : 'sage';
                  return (
                    <button
                      key={order.id}
                      type="button"
                      onClick={() => onNavigate('orders')}
                      className="w-full py-3 text-left hover:bg-[var(--fm-hover)] transition-colors px-2 -mx-2 rounded-lg cursor-pointer"
                    >
                      <div className="flex items-center justify-between gap-2">
                        <p className="text-sm font-medium text-[var(--fm-heading)] truncate">
                          {order.orderNumber} · {order.supplierName}
                        </p>
                        <span
                          className={`text-[11px] font-medium px-2 py-0.5 rounded-md shrink-0 ${statusChipClass(
                            tone
                          )}`}
                        >
                          {CLINIC_ORDER_STATUS_LABELS[order.status]?.[lang] ?? order.status}
                        </span>
                      </div>
                      <div className="mt-2 flex items-center gap-3">
                        <div className="flex-1 h-1.5 rounded-full bg-[var(--fm-chart-track)] overflow-hidden">
                          <div
                            className={`h-full rounded-full ${
                              tone === 'danger' ? 'bg-[var(--fm-danger-dot)]' : 'bg-[var(--fm-chart-healthy)]'
                            }`}
                            style={{ width: `${pct}%` }}
                          />
                        </div>
                        <span className="text-xs text-[var(--fm-text-soft)] tabular-nums shrink-0">
                          {order.totalReceivedQty || 0}/{order.totalOrderedQty} {hi ? 'यूनिट' : 'units'}
                        </span>
                      </div>
                    </button>
                  );
                })}

                {metrics.pendingReqs.slice(0, 2).map((req) => {
                  const tone = req.urgency === 'urgent' ? 'danger' : 'amber';
                  return (
                    <button
                      key={req.id}
                      type="button"
                      onClick={() => onNavigate('requirements')}
                      className="w-full py-3 text-left flex items-center justify-between gap-3 hover:bg-[var(--fm-hover)] transition-colors px-2 -mx-2 rounded-lg cursor-pointer"
                    >
                      <div className="min-w-0">
                        <p className="text-sm font-medium text-[var(--fm-text)] truncate">
                          {req.medicineName}
                        </p>
                        <p className="text-xs text-[var(--fm-muted)] truncate mt-0.5">
                          {req.department} · {req.requestedQty} {req.unit}
                          {req.requiredByDate ? ` · ${req.requiredByDate}` : ''}
                        </p>
                      </div>
                      <span
                        className={`text-[11px] font-medium px-2 py-0.5 rounded-md shrink-0 ${statusChipClass(
                          tone
                        )}`}
                      >
                        {CLINIC_REQ_STATUS_LABELS[req.status]?.[lang] ?? req.status}
                      </span>
                    </button>
                  );
                })}
              </>
            )}
          </div>
        </div>
      </section>

      {/* 5. Recent Activity & Operational Insights */}
      <section className="grid grid-cols-1 lg:grid-cols-12 gap-5">
        {/* Left: Recent stockLogs */}
        <div className={`${CLINIC_CARD} lg:col-span-7 p-5 flex flex-col`}>
          <div className="flex items-center justify-between gap-2 pb-4 border-b border-[var(--fm-border)]">
            <div className="flex items-center gap-2">
              <History className="w-4 h-4 text-[var(--fm-accent)]" />
              <h2 className="text-sm font-semibold text-[var(--fm-heading)]">
                {hi ? 'हाल की इन्वेंटरी गतिविधि' : 'Recent inventory activity'}
              </h2>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('inventory', 'stock_logs')}
              className="text-xs font-medium text-[var(--fm-accent)] hover:underline inline-flex items-center gap-1 cursor-pointer"
            >
              <span>{hi ? 'सभी लॉग' : 'Full log'}</span>
              <ArrowRight className="w-3 h-3" />
            </button>
          </div>

          {metrics.recentLogs.length === 0 ? (
            <div className="py-10 text-center space-y-1">
              <p className="text-sm font-medium text-[var(--fm-text)]">
                {hi ? 'अभी कोई स्टॉक गतिविधि दर्ज नहीं' : 'No stock movements recorded yet'}
              </p>
              <p className="text-xs text-[var(--fm-muted)]">
                {hi
                  ? 'स्टॉक प्राप्ति, वितरण या समायोजन यहाँ दिखाई देंगे।'
                  : 'Receipts, dispensations, and batch adjustments will appear here automatically.'}
              </p>
            </div>
          ) : (
            <ul className="divide-y divide-[var(--fm-border)]">
              {metrics.recentLogs.map((log) => {
                const positive = log.deltaQty >= 0;
                const actionLabel =
                  CLINIC_STOCK_ACTION_LABELS[log.actionType]?.[lang] ?? log.actionType;
                return (
                  <li key={log.id} className="py-3 flex items-center justify-between gap-3">
                    <div className="min-w-0">
                      <p className="text-sm font-medium text-[var(--fm-text)] truncate">
                        {log.brandName}
                        <span className="font-normal text-[var(--fm-muted)]">
                          {' '}
                          · {actionLabel}
                        </span>
                      </p>
                      <p className="text-xs text-[var(--fm-muted)] truncate mt-0.5">
                        {log.performedByName}
                        {log.batchNumber ? ` · ${log.batchNumber}` : ''}
                        {log.createdAt ? ` · ${formatShortTimestamp(log.createdAt, lang)}` : ''}
                      </p>
                    </div>
                    <span
                      className={`text-sm font-semibold tabular-nums shrink-0 ${
                        positive ? 'text-[var(--fm-success-fg)]' : 'text-[var(--fm-danger-fg)]'
                      }`}
                    >
                      {positive ? `+${log.deltaQty}` : log.deltaQty}
                    </span>
                  </li>
                );
              })}
            </ul>
          )}
        </div>

        {/* Right: Operational Insights + Mitra Entry */}
        <div className="lg:col-span-5 flex flex-col gap-4">
          <div className={`${CLINIC_CARD} p-5 flex-1`}>
            <h2 className="text-sm font-semibold text-[var(--fm-heading)] pb-3 border-b border-[var(--fm-border)]">
              {hi ? 'परिचालन अंतर्दृष्टि' : 'Operational insights'}
            </h2>
            <dl className="divide-y divide-[var(--fm-border)] text-sm">
              <div className="py-3 flex items-center justify-between gap-3">
                <dt className="text-[var(--fm-text-soft)]">
                  {hi ? 'एक्सपायरी जोखिम मूल्य' : 'Stock value at expiry risk'}
                </dt>
                <dd
                  className={`font-semibold tabular-nums ${
                    metrics.atRiskValue > 0 ? 'text-[var(--fm-warn-fg)]' : 'text-[var(--fm-heading)]'
                  }`}
                >
                  {formatInr(metrics.atRiskValue)}
                </dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-3">
                <dt className="text-[var(--fm-text-soft)]">
                  {hi ? 'शीर्ष श्रेणी (यूनिट)' : 'Largest category by units'}
                </dt>
                <dd className="font-medium text-[var(--fm-heading)] text-right tabular-nums">
                  {metrics.topCategoryKey
                    ? `${
                        CLINIC_CATEGORY_LABELS[
                          metrics.topCategoryKey as keyof typeof CLINIC_CATEGORY_LABELS
                        ]?.[lang] ?? metrics.topCategoryKey
                      } (${metrics.topCategoryQty.toLocaleString('en-IN')})`
                    : '—'}
                </dd>
              </div>
              <div className="py-3 flex items-center justify-between gap-3">
                <dt className="text-[var(--fm-text-soft)]">
                  {hi ? 'सक्रिय PO प्राप्ति दर' : 'Active PO fulfillment'}
                </dt>
                <dd className="font-medium text-[var(--fm-heading)] tabular-nums">
                  {fulfillmentPct !== null
                    ? `${fulfillmentPct}% (${metrics.activeReceivedUnits}/${metrics.activeOrderedUnits})`
                    : '—'}
                </dd>
              </div>
            </dl>
          </div>

          {/* Calm Mitra Prompt Card opening the floating firefly companion */}
          {onOpenMitra && (
            <button
              type="button"
              onClick={onOpenMitra}
              className={`${CLINIC_CARD} p-4 text-left flex items-center gap-3.5 hover:border-[var(--fm-accent)] hover:bg-[var(--fm-surface-2)] transition-colors cursor-pointer group`}
            >
              <div className="w-11 h-11 rounded-full bg-gradient-to-br from-[#FFFDF9] via-[#F7EEFF] to-[#FFEFD4] ring-1 ring-[#E6B86C]/70 flex items-center justify-center shrink-0">
                <MitraCharacter
                  size="sm"
                  expression={attentionItems.length > 0 ? 'responding' : 'idle'}
                  reduceMotion={reduceMotion}
                />
              </div>
              <div className="min-w-0 flex-1">
                <p className="text-sm font-semibold text-[var(--fm-heading)]">
                  {hi ? 'मित्रा से सारांश पूछें' : 'Ask Mitra for a quick briefing'}
                </p>
                <p className="text-xs text-[var(--fm-text-soft)] mt-0.5 leading-relaxed">
                  {hi
                    ? 'आपके लाइव स्टॉक, एक्सपायरी बैच और माँगों का तुरंत विश्लेषण।'
                    : 'Grounded in your live stock, expiry windows, and pending requisitions.'}
                </p>
              </div>
              <ArrowRight className="w-4 h-4 text-[var(--fm-text-soft)] group-hover:text-[var(--fm-accent)] group-hover:translate-x-0.5 transition-all shrink-0" />
            </button>
          )}
        </div>
      </section>
    </div>
  );
};
