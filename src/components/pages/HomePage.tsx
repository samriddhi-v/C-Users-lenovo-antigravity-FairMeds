import React from 'react';
import {
  AlertCircle,
  ArrowRight,
  Barcode,
  Boxes,
  Clock,
  FileBarChart2,
  FileText,
  History,
  LifeBuoy,
  PackagePlus,
  PackageX,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
  Truck,
} from 'lucide-react';
import { getText } from '../../lib/i18n';
import {
  classifyBatchExpiry,
  summarizePharmacyInventory,
  summarizeProcurement,
} from '../../lib/pharmacyMetrics';
import type {
  InvoiceRecord,
  Language,
  MedicineBatch,
  MedicineItem,
  PoolRequest,
  ProcurementPoolItem,
  RescueCase,
  StockLogEntry,
  SupplierOrder,
  WorkspaceSection,
} from '../../types/fairmeds';
import { GreetingBotanicalBackdrop } from '../BotanicalGraphics';

export type StockMgmtAction = 'add' | 'invoice' | 'barcode' | 'edit' | 'rescue' | 'activity';

export interface NavigateOptions {
  myStockFilter?: 'all' | 'low' | 'expiring' | 'out';
  suppliersTab?: 'suppliers' | 'group_orders';
  medicineId?: string;
  batchId?: string;
}

interface HomePageProps {
  lang: Language;
  pharmacyName: string;
  medicines: MedicineItem[];
  batches: MedicineBatch[];
  invoices: InvoiceRecord[];
  rescueCases: RescueCase[];
  pools: ProcurementPoolItem[];
  poolRequests?: PoolRequest[];
  supplierOrders?: SupplierOrder[];
  stockLogs?: StockLogEntry[];
  availabilityCard?: React.ReactNode;
  onNavigate: (
    section: WorkspaceSection,
    subAction?: StockMgmtAction,
    options?: NavigateOptions
  ) => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  lang,
  pharmacyName,
  medicines,
  batches,
  invoices,
  rescueCases,
  pools,
  poolRequests = [],
  supplierOrders = [],
  stockLogs = [],
  availabilityCard,
  onNavigate,
}) => {
  const txt = getText(lang);
  const hi = lang === 'hi';

  const todayFormatted = new Intl.DateTimeFormat(hi ? 'hi-IN' : 'en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const invSummary = summarizePharmacyInventory(medicines, batches);
  const procSummary = summarizeProcurement(supplierOrders, invoices, pools, poolRequests);

  const actualSavedValue = rescueCases
    .filter((r) => r.status === 'resolved')
    .reduce((acc, r) => acc + r.recoveredAmount, 0);

  const totalTracked = Math.max(medicines.length, 1);
  const totalBatches = Math.max(invSummary.activeBatchesCount, 1);
  const healthyRatio = Math.round((invSummary.inStockCount / totalTracked) * 100);
  const hasExpired = invSummary.expiredBatches.length > 0;
  const hasCriticalExpiry = hasExpired || invSummary.expiring30Batches.length > 0;
  const hasOutOfStock = invSummary.outOfStockMeds.length > 0;
  const hasLowStock = invSummary.lowStockMeds.length > 0;

  const alertCount =
    invSummary.atRiskBatches.length +
    invSummary.outOfStockMeds.length +
    invSummary.lowStockMeds.length +
    procSummary.pendingInvoices.length +
    procSummary.readyQuotePools.length;

  const recentLogs = stockLogs.slice(0, 5);

  const formatActionLabel = (actionType: StockLogEntry['actionType']) => {
    switch (actionType) {
      case 'add':
        return hi ? 'जोड़ा गया' : 'Added';
      case 'invoice':
        return hi ? 'बिल आवक' : 'Invoice';
      case 'sale':
        return hi ? 'बिक्री' : 'Sale';
      case 'return':
        return hi ? 'वापसी' : 'Return';
      case 'damage':
        return hi ? 'क्षतिग्रस्त' : 'Damage';
      case 'rescue':
        return hi ? 'बचाव' : 'Rescue';
      case 'correction':
        return hi ? 'सुधार' : 'Correction';
      default:
        return hi ? 'संपादन' : 'Edit';
    }
  };

  return (
    <div className="space-y-7">
      {/* Welcome Banner — clean typographic framing, no decorative dot pill */}
      <section
        className="relative overflow-hidden rounded-2xl border border-[var(--fm-border)] shadow-[var(--fm-shadow)] p-5 sm:p-7 flex flex-col sm:flex-row sm:items-end justify-between gap-4"
        style={{ background: 'var(--fm-gradient-hero-banner)' }}
      >
        <div className="relative z-10 max-w-2xl">
          <p className="text-xs font-semibold tracking-wide uppercase text-[var(--fm-accent)]">
            {todayFormatted}
          </p>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[var(--fm-heading)] mt-1.5 font-display">
            {txt.welcomePrefix} {pharmacyName}
          </h1>
          <p className="text-sm text-[var(--fm-text-soft)] mt-1.5">{txt.welcomeHelper}</p>
        </div>
        <div className="hidden sm:block absolute right-0 inset-y-0 pointer-events-none opacity-85">
          <GreetingBotanicalBackdrop />
        </div>
      </section>

      {availabilityCard}

      {/* Quick Actions: 4 Primary Tiles + Compact Operational Shortcuts */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-[var(--fm-heading)]">{txt.quickActions}</h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3">
          <button
            type="button"
            onClick={() => onNavigate('stock_management', 'add')}
            className="group min-h-[92px] p-4 rounded-2xl text-left text-[var(--fm-primary-fg)] flex flex-col justify-between gap-3 transition-all hover:-translate-y-0.5 active:scale-[0.99] shadow-[var(--fm-shadow-hover)] cursor-pointer"
            style={{ background: 'var(--fm-gradient-brand)' }}
          >
            <span className="w-10 h-10 rounded-xl bg-white/14 border border-white/25 flex items-center justify-center shrink-0">
              <PackagePlus className="w-5 h-5 text-[var(--fm-icon-on-brand)]" />
            </span>
            <span className="text-sm font-semibold flex items-center justify-between gap-2">
              <span className="truncate">{txt.qaAddStock}</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0 text-[var(--fm-icon-on-brand)] transition-transform group-hover:translate-x-0.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('stock_management', 'invoice')}
            className="group min-h-[92px] p-4 rounded-2xl text-left bg-[var(--fm-surface)] border border-[var(--fm-info-border)] hover:border-[var(--fm-blue)] shadow-[var(--fm-shadow)] hover:shadow-[var(--fm-shadow-hover)] flex flex-col justify-between gap-3 transition-all hover:-translate-y-0.5 cursor-pointer"
          >
            <span className="w-10 h-10 rounded-xl bg-[var(--fm-info-bg)] border border-[var(--fm-info-border)] flex items-center justify-center shrink-0">
              <FileText className="w-5 h-5 text-[var(--fm-info-fg)]" />
            </span>
            <span className="text-sm font-semibold text-[var(--fm-heading)] flex items-center justify-between gap-2">
              <span className="truncate">{txt.qaScanInvoice}</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0 text-[var(--fm-info-fg)] transition-transform group-hover:translate-x-0.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('stock_management', 'edit')}
            className="group min-h-[92px] p-4 rounded-2xl text-left bg-[var(--fm-surface)] border border-[var(--fm-warn-border)] hover:border-[var(--fm-warn-fg)] shadow-[var(--fm-shadow)] hover:shadow-[var(--fm-shadow-hover)] flex flex-col justify-between gap-3 transition-all hover:-translate-y-0.5 cursor-pointer"
          >
            <span className="w-10 h-10 rounded-xl bg-[var(--fm-warn-bg)] border border-[var(--fm-warn-border)] flex items-center justify-center shrink-0">
              <SlidersHorizontal className="w-5 h-5 text-[var(--fm-warn-fg)]" />
            </span>
            <span className="text-sm font-semibold text-[var(--fm-heading)] flex items-center justify-between gap-2">
              <span className="truncate">{txt.qaUpdateStock}</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0 text-[var(--fm-warn-fg)] transition-transform group-hover:translate-x-0.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('find_medicines')}
            className="group min-h-[92px] p-4 rounded-2xl text-left bg-[var(--fm-surface)] border border-[var(--fm-cyan-border)] hover:border-[var(--fm-accent)] shadow-[var(--fm-shadow)] hover:shadow-[var(--fm-shadow-hover)] flex flex-col justify-between gap-3 transition-all hover:-translate-y-0.5 cursor-pointer"
          >
            <span className="w-10 h-10 rounded-xl bg-[var(--fm-cyan-bg)] border border-[var(--fm-cyan-border)] flex items-center justify-center shrink-0">
              <Search className="w-5 h-5 text-[var(--fm-accent)]" />
            </span>
            <span className="text-sm font-semibold text-[var(--fm-heading)] flex items-center justify-between gap-2">
              <span className="truncate">{txt.qaFindMedicine}</span>
              <ArrowRight className="w-3.5 h-3.5 shrink-0 text-[var(--fm-accent)] transition-transform group-hover:translate-x-0.5" />
            </span>
          </button>
        </div>

        {/* Direct workflow shortcuts wired to existing routes */}
        <div className="flex flex-wrap gap-2 pt-0.5">
          {[
            {
              label: hi ? 'बारकोड स्कैन' : 'Scan Barcode',
              icon: Barcode,
              onClick: () => onNavigate('stock_management', 'barcode'),
            },
            {
              label: hi ? 'एक्सपायरी बचाव' : 'Rescue Center',
              icon: LifeBuoy,
              highlight: hasCriticalExpiry,
              onClick: () => onNavigate('stock_management', 'rescue'),
            },
            {
              label: hi ? 'इन्वेंटरी प्रबंधन' : 'Manage Inventory',
              icon: Boxes,
              onClick: () => onNavigate('my_stock', undefined, { myStockFilter: 'all' }),
            },
            {
              label: hi ? 'एक्सपायरी अलर्ट' : 'Expiry Alerts',
              icon: Clock,
              onClick: () => onNavigate('my_stock', undefined, { myStockFilter: 'expiring' }),
            },
            {
              label: hi ? 'सप्लायर देखें' : 'View Suppliers',
              icon: Truck,
              onClick: () => onNavigate('suppliers_orders', undefined, { suppliersTab: 'suppliers' }),
            },
            {
              label: hi ? 'रिपोर्ट देखें' : 'View Reports',
              icon: FileBarChart2,
              onClick: () => onNavigate('reports'),
            },
          ].map((item) => {
            const Icon = item.icon;
            return (
              <button
                key={item.label}
                type="button"
                onClick={item.onClick}
                className={`min-h-[36px] px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer ${
                  item.highlight
                    ? 'bg-[var(--fm-danger-bg)] border-[var(--fm-danger-border)] text-[var(--fm-danger-fg)] hover:brightness-95'
                    : 'bg-[var(--fm-surface-2)] border-[var(--fm-border)] text-[var(--fm-text)] hover:bg-[var(--fm-hover)] hover:border-[var(--fm-accent)]'
                }`}
              >
                <Icon className="w-3.5 h-3.5 shrink-0" />
                <span>{item.label}</span>
              </button>
            );
          })}
        </div>
      </section>

      {/* Store Snapshot — Purposeful Semantic Color Emphasis on Key Boxes & Numbers */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-[var(--fm-heading)]">{txt.overviewHeading}</h2>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3">
          {/* In Stock */}
          <button
            type="button"
            onClick={() => onNavigate('my_stock', undefined, { myStockFilter: 'all' })}
            className="text-left rounded-2xl p-4 space-y-2 border border-[var(--fm-success-border)] bg-[var(--fm-surface)] hover:bg-[var(--fm-success-bg)]/45 shadow-[var(--fm-shadow)] transition-all hover:-translate-y-0.5 cursor-pointer"
          >
            <div className="flex items-center justify-between gap-1">
              <p className="text-xs font-semibold text-[var(--fm-success-fg)]">{txt.totalMedicines}</p>
              <span className="w-7 h-7 rounded-lg bg-[var(--fm-success-bg)] border border-[var(--fm-success-border)] flex items-center justify-center shrink-0">
                <Boxes className="w-3.5 h-3.5 text-[var(--fm-success-fg)]" />
              </span>
            </div>
            <p className="text-2xl font-semibold text-[var(--fm-heading)] tabular-nums">
              {invSummary.inStockCount}
            </p>
            <div className="h-1.5 rounded-full bg-[var(--fm-chart-track)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--fm-chart-healthy)]"
                style={{ width: `${healthyRatio}%` }}
              />
            </div>
            <p className="text-[0.6875rem] text-[var(--fm-muted)] tabular-nums">
              {hi ? `${medicines.length} कुल ट्रैक दवाइयाँ` : `of ${medicines.length} tracked`}
            </p>
          </button>

          {/* Low Stock */}
          <button
            type="button"
            onClick={() => onNavigate('my_stock', undefined, { myStockFilter: 'low' })}
            className={`text-left rounded-2xl p-4 space-y-2 border shadow-[var(--fm-shadow)] transition-all hover:-translate-y-0.5 cursor-pointer ${
              hasLowStock
                ? 'bg-[var(--fm-warn-bg)] border-[var(--fm-warn-border)] hover:border-[var(--fm-warn-fg)]'
                : 'bg-[var(--fm-surface)] border-[var(--fm-border)] hover:border-[var(--fm-accent)]'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <p className={`text-xs font-semibold ${hasLowStock ? 'text-[var(--fm-warn-fg)]' : 'text-[var(--fm-muted)]'}`}>
                {txt.lowStockItems}
              </p>
              <span className="w-7 h-7 rounded-lg bg-[var(--fm-surface)] border border-[var(--fm-warn-border)] flex items-center justify-center shrink-0">
                <AlertCircle className="w-3.5 h-3.5 text-[var(--fm-warn-fg)]" />
              </span>
            </div>
            <p className={`text-2xl font-semibold tabular-nums ${hasLowStock ? 'text-[var(--fm-warn-fg)]' : 'text-[var(--fm-heading)]'}`}>
              {invSummary.lowStockMeds.length}
            </p>
            <div className="h-1.5 rounded-full bg-[var(--fm-surface)] border border-[var(--fm-border-soft)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--fm-chart-warn)]"
                style={{
                  width: `${Math.min(
                    100,
                    Math.round((invSummary.lowStockMeds.length / totalTracked) * 100)
                  )}%`,
                }}
              />
            </div>
            <p className="text-[0.6875rem] text-[var(--fm-text-soft)]">
              {hi ? 'रीऑर्डर सीमा से कम' : 'Below reorder level'}
            </p>
          </button>

          {/* Out of Stock */}
          <button
            type="button"
            onClick={() => onNavigate('my_stock', undefined, { myStockFilter: 'out' })}
            className={`text-left rounded-2xl p-4 space-y-2 border shadow-[var(--fm-shadow)] transition-all hover:-translate-y-0.5 cursor-pointer ${
              hasOutOfStock
                ? 'bg-[var(--fm-danger-bg)] border-[var(--fm-danger-border)] hover:border-[var(--fm-danger-fg)]'
                : 'bg-[var(--fm-surface)] border-[var(--fm-border)] hover:border-[var(--fm-accent)]'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <p className={`text-xs font-semibold ${hasOutOfStock ? 'text-[var(--fm-danger-fg)]' : 'text-[var(--fm-muted)]'}`}>
                {txt.filterOut}
              </p>
              <span className="w-7 h-7 rounded-lg bg-[var(--fm-surface)] border border-[var(--fm-danger-border)] flex items-center justify-center shrink-0">
                <PackageX className="w-3.5 h-3.5 text-[var(--fm-danger-fg)]" />
              </span>
            </div>
            <p
              className={`text-2xl font-semibold tabular-nums ${
                hasOutOfStock ? 'text-[var(--fm-danger-fg)]' : 'text-[var(--fm-success-fg)]'
              }`}
            >
              {invSummary.outOfStockMeds.length}
            </p>
            <div className="h-1.5 rounded-full bg-[var(--fm-surface)] border border-[var(--fm-border-soft)] overflow-hidden">
              <div
                className="h-full rounded-full bg-[var(--fm-chart-danger)]"
                style={{
                  width: `${Math.min(
                    100,
                    Math.round((invSummary.outOfStockMeds.length / totalTracked) * 100)
                  )}%`,
                }}
              />
            </div>
            <p className="text-[0.6875rem] text-[var(--fm-text-soft)]">
              {hi ? '0 मात्रा उपलब्ध' : 'Zero units on shelf'}
            </p>
          </button>

          {/* Expiring <= 90d */}
          <button
            type="button"
            onClick={() => onNavigate('stock_management', 'rescue')}
            className={`text-left rounded-2xl p-4 space-y-2 border shadow-[var(--fm-shadow)] transition-all hover:-translate-y-0.5 cursor-pointer ${
              hasCriticalExpiry
                ? 'bg-[var(--fm-danger-bg)] border-[var(--fm-danger-border)] hover:border-[var(--fm-danger-fg)]'
                : invSummary.atRiskBatches.length > 0
                ? 'bg-[var(--fm-warn-bg)] border-[var(--fm-warn-border)] hover:border-[var(--fm-warn-fg)]'
                : 'bg-[var(--fm-surface)] border-[var(--fm-border)] hover:border-[var(--fm-accent)]'
            }`}
          >
            <div className="flex items-center justify-between gap-1">
              <p
                className={`text-xs font-semibold ${
                  hasCriticalExpiry
                    ? 'text-[var(--fm-danger-fg)]'
                    : invSummary.atRiskBatches.length > 0
                    ? 'text-[var(--fm-warn-fg)]'
                    : 'text-[var(--fm-muted)]'
                }`}
              >
                {txt.expiring90Days}
              </p>
              <span
                className={`w-7 h-7 rounded-lg bg-[var(--fm-surface)] border flex items-center justify-center shrink-0 ${
                  hasCriticalExpiry ? 'border-[var(--fm-danger-border)]' : 'border-[var(--fm-warn-border)]'
                }`}
              >
                <Clock
                  className={`w-3.5 h-3.5 ${
                    hasCriticalExpiry ? 'text-[var(--fm-danger-fg)]' : 'text-[var(--fm-warn-fg)]'
                  }`}
                />
              </span>
            </div>
            <p
              className={`text-2xl font-semibold tabular-nums ${
                hasCriticalExpiry
                  ? 'text-[var(--fm-danger-fg)]'
                  : invSummary.atRiskBatches.length > 0
                  ? 'text-[var(--fm-warn-fg)]'
                  : 'text-[var(--fm-heading)]'
              }`}
            >
              {invSummary.atRiskBatches.length}
            </p>
            <div className="h-1.5 rounded-full bg-[var(--fm-surface)] border border-[var(--fm-border-soft)] overflow-hidden">
              <div
                className={`h-full rounded-full ${
                  hasCriticalExpiry ? 'bg-[var(--fm-chart-danger)]' : 'bg-[var(--fm-chart-warn)]'
                }`}
                style={{
                  width: `${Math.min(
                    100,
                    Math.round((invSummary.atRiskBatches.length / totalBatches) * 100)
                  )}%`,
                }}
              />
            </div>
            <p className="text-[0.6875rem] text-[var(--fm-text-soft)] tabular-nums">
              {hasExpired
                ? hi
                  ? `${invSummary.expiredBatches.length} एक्सपायर · ${invSummary.expiring30Batches.length} ≤30 दिन`
                  : `${invSummary.expiredBatches.length} expired · ${invSummary.expiring30Batches.length} ≤30d`
                : hi
                ? `${invSummary.expiring30Batches.length} ≤30 दिन · ${invSummary.expiring31To90Batches.length} 31–90`
                : `${invSummary.expiring30Batches.length} ≤30d · ${invSummary.expiring31To90Batches.length} 31–90d`}
            </p>
          </button>

          {/* Value Saved (Resolved Rescues) */}
          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="col-span-2 md:col-span-1 text-left border border-[var(--fm-cyan-border)] hover:border-[var(--fm-accent)] rounded-2xl p-4 space-y-2 shadow-[var(--fm-shadow)] transition-all hover:-translate-y-0.5 cursor-pointer"
            style={{ background: 'var(--fm-success-bg)' }}
          >
            <div className="flex items-center justify-between gap-1">
              <p className="text-xs text-[var(--fm-success-fg)] font-semibold">{txt.valueSaved}</p>
              <span className="w-7 h-7 rounded-lg bg-[var(--fm-surface)] border border-[var(--fm-success-border)] flex items-center justify-center shrink-0">
                <Sparkles className="w-3.5 h-3.5 text-[var(--fm-accent)]" />
              </span>
            </div>
            <p className="text-2xl font-semibold text-[var(--fm-heading)] tabular-nums">
              ₹{Math.round(actualSavedValue).toLocaleString('en-IN')}
            </p>
            <p className="text-[0.6875rem] text-[var(--fm-success-fg)] font-medium flex items-center gap-1">
              <ShieldCheck className="w-3.5 h-3.5 shrink-0" />
              <span>{hi ? 'एक्सपायरी से बचाया मूल्य' : 'Resolved rescue value'}</span>
            </p>
          </button>
        </div>
      </section>

      {/* Important Alerts — Urgency-coded rows */}
      <section className="fm-card rounded-2xl overflow-hidden">
        <div className="px-5 py-4 bg-[var(--fm-surface-alt)] border-b border-[var(--fm-border)] flex items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[var(--fm-heading)]">{txt.importantAlerts}</h2>
          <span
            className={`text-xs font-mono font-semibold px-2.5 py-0.5 rounded-md border tabular-nums ${
              alertCount > 0
                ? 'bg-[var(--fm-warn-bg)] border-[var(--fm-warn-border)] text-[var(--fm-warn-fg)]'
                : 'bg-[var(--fm-success-bg)] border-[var(--fm-success-border)] text-[var(--fm-success-fg)]'
            }`}
          >
            {alertCount} {hi ? 'अलर्ट' : 'items'}
          </span>
        </div>

        <div className="divide-y divide-[var(--fm-border-soft)]">
          {invSummary.atRiskBatches.slice(0, 3).map((b) => {
            const cls = classifyBatchExpiry(b);
            const isExpired = cls.bucket === 'expired';
            const isUrgent = isExpired || cls.bucket === 'expiring_30';
            return (
              <div
                key={b.id}
                className={`px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-l-4 ${
                  isExpired
                    ? 'border-l-[var(--fm-danger-fg)] bg-[var(--fm-danger-bg)]/45'
                    : isUrgent
                    ? 'border-l-[var(--fm-danger-dot)] bg-[var(--fm-danger-bg)]/25'
                    : 'border-l-[var(--fm-warn-border)] bg-[var(--fm-warn-bg)]/35'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--fm-heading)] flex items-center gap-2">
                    <Clock
                      className={`w-4 h-4 shrink-0 ${
                        isUrgent ? 'text-[var(--fm-danger-fg)]' : 'text-[var(--fm-warn-fg)]'
                      }`}
                    />
                    <span className="truncate">
                      {b.brandName}
                      {isExpired ? (hi ? ' — एक्सपायर' : ' — Expired') : ''}
                    </span>
                  </p>
                  <p className="text-xs text-[var(--fm-text-soft)] mt-0.5 font-mono tabular-nums break-words">
                    Batch {b.batchNumber} · {b.quantity} units ·{' '}
                    <span className={isUrgent ? 'text-[var(--fm-danger-fg)] font-semibold' : 'text-[var(--fm-warn-fg)] font-semibold'}>
                      {isExpired
                        ? `Expired (${Math.abs(cls.daysLeft)}d ago)`
                        : `Expires in ${cls.daysLeft}d`}
                    </span>{' '}
                    ({b.expiryDate})
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onNavigate('stock_management', 'rescue', {
                      medicineId: b.medicineId,
                      batchId: b.id,
                    })
                  }
                  className={`min-h-[40px] px-3.5 py-2 text-xs font-semibold rounded-lg border inline-flex items-center justify-center gap-1 whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer transition-colors ${
                    isUrgent
                      ? 'bg-[var(--fm-danger-bg)] border-[var(--fm-danger-border)] text-[var(--fm-danger-fg)] hover:brightness-95'
                      : 'bg-[var(--fm-warn-bg)] border-[var(--fm-warn-border)] text-[var(--fm-warn-fg)] hover:brightness-95'
                  }`}
                >
                  <span>{hi ? 'बचाव केंद्र खोलें' : 'Open Rescue'}</span>
                  <ArrowRight className="w-3.5 h-3.5" />
                </button>
              </div>
            );
          })}

          {[...invSummary.outOfStockMeds, ...invSummary.lowStockMeds].slice(0, 3).map((m) => {
            const isOut = m.totalQty <= 0;
            return (
              <div
                key={m.id}
                className={`px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-l-4 ${
                  isOut
                    ? 'border-l-[var(--fm-danger-fg)] bg-[var(--fm-danger-bg)]/30'
                    : 'border-l-[var(--fm-warn-border)] bg-[var(--fm-warn-bg)]/25'
                }`}
              >
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--fm-heading)] flex items-center gap-2">
                    {isOut ? (
                      <PackageX className="w-4 h-4 shrink-0 text-[var(--fm-danger-fg)]" />
                    ) : (
                      <AlertCircle className="w-4 h-4 shrink-0 text-[var(--fm-warn-fg)]" />
                    )}
                    <span className="truncate">
                      {m.brandName} —{' '}
                      <span className={isOut ? 'text-[var(--fm-danger-fg)]' : 'text-[var(--fm-warn-fg)]'}>
                        {isOut ? 'Out of Stock' : 'Low Stock'}
                      </span>
                    </span>
                  </p>
                  <p className="text-xs text-[var(--fm-text-soft)] mt-0.5 tabular-nums">
                    Available: <strong className="font-mono">{m.totalQty}</strong> · Minimum threshold:{' '}
                    <span className="font-mono">{m.reorderThreshold}</span>
                  </p>
                </div>
                <button
                  type="button"
                  onClick={() =>
                    onNavigate('my_stock', undefined, { myStockFilter: isOut ? 'out' : 'low' })
                  }
                  className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-[var(--fm-text)] bg-[var(--fm-surface)] border border-[var(--fm-border-strong)] hover:bg-[var(--fm-hover)] rounded-lg whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer transition-colors"
                >
                  {hi ? 'स्टॉक देखें' : 'View Stock'}
                </button>
              </div>
            );
          })}

          {procSummary.pendingInvoices.map((inv) => (
            <div
              key={inv.id}
              className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-l-4 border-l-[var(--fm-blue)] bg-[var(--fm-info-bg)]/35"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[var(--fm-heading)]">
                  {hi ? 'लंबित बिल अनुमोदन' : 'Pending Invoice Approval'}: #{inv.invoiceNumber}
                </p>
                <p className="text-xs text-[var(--fm-text-soft)] mt-0.5 font-mono tabular-nums">
                  {inv.supplierName} · ₹{inv.totalAmount.toLocaleString('en-IN')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('stock_management', 'invoice')}
                className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-[var(--fm-info-fg)] bg-[var(--fm-info-bg)] border border-[var(--fm-info-border)] hover:brightness-95 rounded-lg whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer transition-colors"
              >
                {hi ? 'समीक्षा करें' : 'Review Bill'}
              </button>
            </div>
          ))}

          {procSummary.readyQuotePools.slice(0, 1).map((p) => (
            <div
              key={p.id}
              className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3 border-l-4 border-l-[var(--fm-accent)] bg-[var(--fm-success-bg)]/35"
            >
              <div className="min-w-0">
                <p className="text-sm font-semibold text-[var(--fm-heading)]">
                  {hi ? 'ग्रुप ऑर्डर कोट तैयार' : 'Group Order Quote Ready'}: {p.medicineName}
                </p>
                <p className="text-xs text-[var(--fm-text-soft)] mt-0.5 font-mono tabular-nums">
                  {p.participatingCount}/{p.thresholdCount} pharmacies · Best quote ₹
                  {p.bestQuotePrice.toFixed(2)} vs ₹{p.baselineUnitPrice.toFixed(2)}
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onNavigate('suppliers_orders', undefined, { suppliersTab: 'group_orders' })
                }
                className="min-h-[40px] px-3.5 py-2 text-xs font-semibold text-[var(--fm-success-fg)] bg-[var(--fm-success-bg)] border border-[var(--fm-success-border)] hover:brightness-95 rounded-lg whitespace-nowrap shrink-0 self-start sm:self-auto cursor-pointer transition-colors"
              >
                {hi ? 'कोट देखें' : 'View Quote'}
              </button>
            </div>
          ))}

          {alertCount === 0 && (
            <p className="px-5 py-8 text-sm text-[var(--fm-muted)]">{txt.noAlerts}</p>
          )}
        </div>
      </section>

      {/* Procurement Overview & Recent Stock Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="fm-card rounded-2xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 bg-[var(--fm-surface-alt)] border-b border-[var(--fm-border)] flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[var(--fm-heading)] flex items-center gap-2">
              <Truck className="w-4 h-4 text-[var(--fm-accent)]" />
              <span>{hi ? 'खरीद सारांश' : 'Procurement Overview'}</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('suppliers_orders', undefined, { suppliersTab: 'suppliers' })}
              className="text-xs font-semibold text-[var(--fm-accent)] hover:underline whitespace-nowrap cursor-pointer"
            >
              {hi ? 'सप्लायर खोलें' : 'Open Suppliers'} →
            </button>
          </div>

          <div className="p-5 grid grid-cols-2 gap-3 flex-1">
            <button
              type="button"
              onClick={() => onNavigate('suppliers_orders', undefined, { suppliersTab: 'suppliers' })}
              className="text-left p-3.5 rounded-xl bg-[var(--fm-info-bg)]/55 border border-[var(--fm-info-border)] hover:border-[var(--fm-blue)] transition-colors cursor-pointer"
            >
              <p className="text-xs font-medium text-[var(--fm-info-fg)]">
                {hi ? 'कुल सप्लायर ऑर्डर' : 'Supplier Orders'}
              </p>
              <p className="text-xl font-semibold text-[var(--fm-heading)] tabular-nums mt-1">
                {supplierOrders.length}
              </p>
              <p className="text-[0.6875rem] text-[var(--fm-text-soft)] mt-0.5 tabular-nums">
                {procSummary.activeOrders.length} active · {procSummary.deliveredOrders.length} delivered
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('stock_management', 'invoice')}
              className={`text-left p-3.5 rounded-xl border transition-colors cursor-pointer ${
                procSummary.pendingInvoices.length > 0
                  ? 'bg-[var(--fm-warn-bg)]/70 border-[var(--fm-warn-border)] hover:border-[var(--fm-warn-fg)]'
                  : 'bg-[var(--fm-surface-2)] border-[var(--fm-border)] hover:border-[var(--fm-accent)]'
              }`}
            >
              <p
                className={`text-xs font-medium ${
                  procSummary.pendingInvoices.length > 0
                    ? 'text-[var(--fm-warn-fg)]'
                    : 'text-[var(--fm-muted)]'
                }`}
              >
                {hi ? 'लंबित बिल' : 'Pending Invoices'}
              </p>
              <p
                className={`text-xl font-semibold tabular-nums mt-1 ${
                  procSummary.pendingInvoices.length > 0
                    ? 'text-[var(--fm-warn-fg)]'
                    : 'text-[var(--fm-heading)]'
                }`}
              >
                {procSummary.pendingInvoices.length}
              </p>
              <p className="text-[0.6875rem] text-[var(--fm-text-soft)] mt-0.5 tabular-nums">
                {invoices.length} total recorded
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                onNavigate('suppliers_orders', undefined, { suppliersTab: 'group_orders' })
              }
              className="text-left p-3.5 rounded-xl bg-[var(--fm-success-bg)]/60 border border-[var(--fm-success-border)] hover:border-[var(--fm-accent)] transition-colors cursor-pointer"
            >
              <p className="text-xs font-medium text-[var(--fm-success-fg)]">
                {hi ? 'तैयार ग्रुप कोट' : 'Group Quotes Ready'}
              </p>
              <p className="text-xl font-semibold text-[var(--fm-heading)] tabular-nums mt-1">
                {procSummary.readyQuotePools.length}
              </p>
              <p className="text-[0.6875rem] text-[var(--fm-text-soft)] mt-0.5 tabular-nums">
                {procSummary.openPools.length} active pool(s)
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                onNavigate('suppliers_orders', undefined, { suppliersTab: 'group_orders' })
              }
              className="text-left p-3.5 rounded-xl bg-[var(--fm-surface-2)] border border-[var(--fm-border)] hover:border-[var(--fm-accent)] transition-colors cursor-pointer"
            >
              <p className="text-xs font-medium text-[var(--fm-muted)]">
                {hi ? 'पूल अनुरोध' : 'Your Pool Requests'}
              </p>
              <p className="text-xl font-semibold text-[var(--fm-heading)] tabular-nums mt-1">
                {procSummary.activePoolRequests.length}
              </p>
              <p className="text-[0.6875rem] text-[var(--fm-text-soft)] mt-0.5 tabular-nums">
                ₹{Math.round(procSummary.totalOrderValue).toLocaleString('en-IN')} order value
              </p>
            </button>
          </div>
        </section>

        <section className="fm-card rounded-2xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 bg-[var(--fm-surface-alt)] border-b border-[var(--fm-border)] flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[var(--fm-heading)] flex items-center gap-2">
              <History className="w-4 h-4 text-[var(--fm-accent)]" />
              <span>{hi ? 'हाल की स्टॉक गतिविधि' : 'Recent Stock Activity'}</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('stock_management', 'activity')}
              className="text-xs font-semibold text-[var(--fm-accent)] hover:underline whitespace-nowrap cursor-pointer"
            >
              {hi ? 'सभी देखें' : 'View Log'} →
            </button>
          </div>

          <div className="divide-y divide-[var(--fm-border-soft)] flex-1">
            {recentLogs.map((log) => (
              <div key={log.id} className="px-5 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[var(--fm-heading)] flex flex-wrap items-center gap-2">
                    <span className="truncate">{log.brandName}</span>
                    <span className="text-[0.6875rem] font-medium px-2 py-0.5 rounded bg-[var(--fm-surface-alt)] border border-[var(--fm-border)] text-[var(--fm-text-soft)]">
                      {formatActionLabel(log.actionType)}
                    </span>
                  </p>
                  <p className="text-xs text-[var(--fm-muted)] truncate mt-0.5 font-mono tabular-nums">
                    Batch {log.batchNumber} · {log.timestampLabel}
                    {log.reason ? ` · ${log.reason}` : ''}
                  </p>
                </div>
                <span
                  className={`text-xs font-mono font-semibold tabular-nums whitespace-nowrap shrink-0 px-2 py-0.5 rounded ${
                    log.deltaQty >= 0
                      ? 'bg-[var(--fm-success-bg)] text-[var(--fm-success-fg)]'
                      : 'bg-[var(--fm-danger-bg)] text-[var(--fm-danger-fg)]'
                  }`}
                >
                  {log.deltaQty >= 0 ? `+${log.deltaQty}` : log.deltaQty}
                </span>
              </div>
            ))}
            {recentLogs.length === 0 && (
              <p className="px-5 py-8 text-sm text-[var(--fm-muted)]">
                {hi ? 'अभी तक कोई स्टॉक गतिविधि दर्ज नहीं है।' : 'No stock activity recorded yet.'}
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
