import React from 'react';
import {
  AlertCircle,
  ArrowRight,
  Boxes,
  Clock,
  FileText,
  History,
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

export type StockMgmtAction = 'add' | 'invoice' | 'barcode' | 'edit' | 'activity';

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
  onNavigate,
}) => {
  const txt = getText(lang);

  const todayFormatted = new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', {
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
        return lang === 'hi' ? 'जोड़ा गया' : 'Added';
      case 'invoice':
        return lang === 'hi' ? 'बिल आवक' : 'Invoice';
      case 'sale':
        return lang === 'hi' ? 'बिक्री' : 'Sale';
      case 'return':
        return lang === 'hi' ? 'वापसी' : 'Return';
      case 'damage':
        return lang === 'hi' ? 'क्षतिग्रस्त' : 'Damage';
      case 'rescue':
        return lang === 'hi' ? 'बचाव' : 'Rescue';
      case 'correction':
        return lang === 'hi' ? 'सुधार' : 'Correction';
      default:
        return lang === 'hi' ? 'संपादन' : 'Edit';
    }
  };

  return (
    <div className="space-y-8">
      {/* Warm Botanical Welcome Banner */}
      <section
        className="relative overflow-hidden rounded-2xl border border-[#DDD5C7] shadow-[0_4px_20px_-8px_rgba(36,69,54,0.12)] p-6 sm:p-8 flex flex-col sm:flex-row sm:items-end justify-between gap-4"
        style={{
          background:
            'linear-gradient(135deg, var(--fm-surface) 0%, var(--fm-bg) 54%, rgba(167,181,160,0.28) 100%)',
        }}
      >
        <div className="relative z-10 max-w-xl">
          <span className="inline-flex items-center gap-1.5 text-[0.6875rem] font-medium text-[#315B4B] bg-[#FFFCF6]/80 border border-[#DDD5C7] px-2.5 py-0.5 rounded-full">
            <span className="w-1.5 h-1.5 rounded-full bg-[#315B4B]" />
            <span>{todayFormatted}</span>
          </span>
          <h1 className="text-2xl sm:text-3xl font-semibold text-[#244536] mt-2.5 font-display">
            {txt.welcomePrefix} {pharmacyName}
          </h1>
          <p className="text-sm text-[#5A6056] mt-1">{txt.welcomeHelper}</p>
        </div>
        <div className="hidden sm:block absolute right-0 inset-y-0 pointer-events-none">
          <GreetingBotanicalBackdrop />
        </div>
      </section>

      {/* Quick Actions: Tactile Apothecary Tiles */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-[#244536]">{txt.quickActions}</h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <button
            type="button"
            onClick={() => onNavigate('stock_management', 'add')}
            className="group min-h-[96px] p-4 rounded-2xl text-left text-[#FFFCF6] flex flex-col justify-between gap-3 transition-all hover:-translate-y-0.5 active:scale-[0.99] shadow-[0_10px_24px_-10px_rgba(36,69,54,0.55)]"
            style={{
              background: 'linear-gradient(135deg, #213F31 0%, #315B4B 100%)',
            }}
          >
            <span className="w-10 h-10 rounded-xl bg-[#FFFCF6]/14 border border-[#F5DFB0]/30 flex items-center justify-center">
              <PackagePlus className="w-5 h-5 text-[#F5DFB0]" />
            </span>
            <span className="text-sm font-semibold flex items-center justify-between gap-2">
              <span>{txt.qaAddStock}</span>
              <ArrowRight className="w-3.5 h-3.5 text-[#D0B17B] transition-transform group-hover:translate-x-0.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('stock_management', 'invoice')}
            className="group min-h-[96px] p-4 rounded-2xl text-left fm-card fm-card-interactive flex flex-col justify-between gap-3 hover:border-[#315B4B]/50"
          >
            <span className="w-10 h-10 rounded-xl bg-[#A7B5A0]/25 border border-[#A7B5A0]/45 flex items-center justify-center">
              <FileText className="w-5 h-5 text-[#244536]" />
            </span>
            <span className="text-sm font-semibold text-[#30342F] flex items-center justify-between gap-2">
              <span>{txt.qaScanInvoice}</span>
              <ArrowRight className="w-3.5 h-3.5 text-[#5A6056] transition-transform group-hover:translate-x-0.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('stock_management', 'edit')}
            className="group min-h-[96px] p-4 rounded-2xl text-left fm-card fm-card-interactive flex flex-col justify-between gap-3 hover:border-[#315B4B]/50"
          >
            <span className="w-10 h-10 rounded-xl bg-[#D0B17B]/24 border border-[#D0B17B]/45 flex items-center justify-center">
              <SlidersHorizontal className="w-5 h-5 text-[#6D5020]" />
            </span>
            <span className="text-sm font-semibold text-[#30342F] flex items-center justify-between gap-2">
              <span>{txt.qaUpdateStock}</span>
              <ArrowRight className="w-3.5 h-3.5 text-[#5A6056] transition-transform group-hover:translate-x-0.5" />
            </span>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('find_medicines')}
            className="group min-h-[96px] p-4 rounded-2xl text-left fm-card fm-card-interactive flex flex-col justify-between gap-3 hover:border-[#315B4B]/50"
          >
            <span className="w-10 h-10 rounded-xl bg-[#EAE3D7] border border-[#CFC6B6] flex items-center justify-center">
              <Search className="w-5 h-5 text-[#315B4B]" />
            </span>
            <span className="text-sm font-semibold text-[#30342F] flex items-center justify-between gap-2">
              <span>{txt.qaFindMedicine}</span>
              <ArrowRight className="w-3.5 h-3.5 text-[#5A6056] transition-transform group-hover:translate-x-0.5" />
            </span>
          </button>
        </div>
      </section>

      {/* Store Snapshot — Separate In Stock, Low Stock, Out of Stock, Expiring <=90d, Value Saved */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-[#244536]">{txt.overviewHeading}</h2>
        <div className="grid grid-cols-2 md:grid-cols-3 lg:grid-cols-5 gap-3.5">
          <button
            type="button"
            onClick={() => onNavigate('my_stock', undefined, { myStockFilter: 'all' })}
            className="text-left fm-card fm-card-interactive hover:border-[#315B4B] rounded-2xl p-4 space-y-2"
          >
            <div className="flex items-center justify-between gap-1">
              <p className="text-xs font-medium text-[#5A6056]">{txt.totalMedicines}</p>
              <span className="w-7 h-7 rounded-lg bg-[#A7B5A0]/25 flex items-center justify-center shrink-0">
                <Boxes className="w-3.5 h-3.5 text-[#315B4B]" />
              </span>
            </div>
            <p className="text-2xl font-semibold text-[#244536] tabular-nums">
              {invSummary.inStockCount}
            </p>
            <div className="h-1.5 rounded-full bg-[#EAE3D7] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#315B4B]"
                style={{ width: `${healthyRatio}%` }}
              />
            </div>
            <p className="text-[0.6875rem] text-[#5A6056] tabular-nums">
              {lang === 'hi'
                ? `${medicines.length} कुल ट्रैक दवाइयाँ`
                : `of ${medicines.length} tracked`}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('my_stock', undefined, { myStockFilter: 'low' })}
            className="text-left fm-card fm-card-interactive hover:border-[#D0B17B] rounded-2xl p-4 space-y-2"
          >
            <div className="flex items-center justify-between gap-1">
              <p className="text-xs font-medium text-[#5A6056]">{txt.lowStockItems}</p>
              <span className="w-7 h-7 rounded-lg bg-[#D0B17B]/24 flex items-center justify-center shrink-0">
                <AlertCircle className="w-3.5 h-3.5 text-[#7A5B22]" />
              </span>
            </div>
            <p className="text-2xl font-semibold text-[#7A5B22] tabular-nums">
              {invSummary.lowStockMeds.length}
            </p>
            <div className="h-1.5 rounded-full bg-[#EAE3D7] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#D0B17B]"
                style={{
                  width: `${Math.min(
                    100,
                    Math.round((invSummary.lowStockMeds.length / totalTracked) * 100)
                  )}%`,
                }}
              />
            </div>
            <p className="text-[0.6875rem] text-[#5A6056]">
              {lang === 'hi' ? 'रीऑर्डर सीमा से कम' : 'Below reorder level'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('my_stock', undefined, { myStockFilter: 'out' })}
            className="text-left fm-card fm-card-interactive hover:border-[#9E2A2B] rounded-2xl p-4 space-y-2"
          >
            <div className="flex items-center justify-between gap-1">
              <p className="text-xs font-medium text-[#5A6056]">{txt.filterOut}</p>
              <span className="w-7 h-7 rounded-lg bg-[#9E2A2B]/12 flex items-center justify-center shrink-0">
                <PackageX className="w-3.5 h-3.5 text-[#9E2A2B]" />
              </span>
            </div>
            <p
              className={`text-2xl font-semibold tabular-nums ${
                invSummary.outOfStockMeds.length > 0 ? 'text-[#9E2A2B]' : 'text-[#244536]'
              }`}
            >
              {invSummary.outOfStockMeds.length}
            </p>
            <div className="h-1.5 rounded-full bg-[#EAE3D7] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#9E2A2B]"
                style={{
                  width: `${Math.min(
                    100,
                    Math.round((invSummary.outOfStockMeds.length / totalTracked) * 100)
                  )}%`,
                }}
              />
            </div>
            <p className="text-[0.6875rem] text-[#5A6056]">
              {lang === 'hi' ? '0 मात्रा उपलब्ध' : 'Zero units on shelf'}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('my_stock', undefined, { myStockFilter: 'expiring' })}
            className="text-left fm-card fm-card-interactive hover:border-[#B96F58] rounded-2xl p-4 space-y-2"
          >
            <div className="flex items-center justify-between gap-1">
              <p className="text-xs font-medium text-[#5A6056]">{txt.expiring90Days}</p>
              <span className="w-7 h-7 rounded-lg bg-[#B96F58]/16 flex items-center justify-center shrink-0">
                <Clock className="w-3.5 h-3.5 text-[#854532]" />
              </span>
            </div>
            <p className="text-2xl font-semibold text-[#854532] tabular-nums">
              {invSummary.atRiskBatches.length}
            </p>
            <div className="h-1.5 rounded-full bg-[#EAE3D7] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#B96F58]"
                style={{
                  width: `${Math.min(
                    100,
                    Math.round((invSummary.atRiskBatches.length / totalBatches) * 100)
                  )}%`,
                }}
              />
            </div>
            <p className="text-[0.6875rem] text-[#5A6056] tabular-nums">
              {invSummary.expiredBatches.length > 0
                ? lang === 'hi'
                  ? `${invSummary.expiredBatches.length} एक्सपायर · ${invSummary.expiring30Batches.length} ≤30 दिन`
                  : `${invSummary.expiredBatches.length} expired · ${invSummary.expiring30Batches.length} ≤30d`
                : lang === 'hi'
                ? `${invSummary.expiring30Batches.length} बैच ≤30 दिन`
                : `${invSummary.expiring30Batches.length} ≤30d · ${invSummary.expiring31To90Batches.length} 31–90d`}
            </p>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="col-span-2 md:col-span-1 text-left border border-[var(--fm-success-border)] hover:border-[var(--fm-accent)] rounded-2xl p-4 space-y-2 shadow-[var(--fm-shadow)] transition-all hover:-translate-y-0.5"
            style={{
              background:
                'linear-gradient(150deg, var(--fm-success-bg) 0%, var(--fm-warn-bg) 100%)',
            }}
          >
            <div className="flex items-center justify-between gap-1">
              <p className="text-xs text-[var(--fm-heading)] font-semibold">{txt.valueSaved}</p>
              <span className="w-7 h-7 rounded-lg bg-[var(--fm-surface)] border border-[var(--fm-border)] flex items-center justify-center shrink-0">
                <Sparkles className="w-3.5 h-3.5 text-[var(--fm-accent)]" />
              </span>
            </div>
            <p className="text-2xl font-semibold text-[var(--fm-heading)] tabular-nums">
              ₹{Math.round(actualSavedValue).toLocaleString('en-IN')}
            </p>
            <p className="text-[0.6875rem] text-[var(--fm-accent)] font-medium flex items-center gap-1">
              <ShieldCheck className="w-3 h-3 shrink-0" />
              <span>{lang === 'hi' ? 'एक्सपायरी से बचाया मूल्य' : 'Resolved rescue value'}</span>
            </p>
          </button>
        </div>
      </section>

      {/* Important Alerts Only */}
      <section className="fm-card rounded-2xl divide-y divide-[#EAE3D7] overflow-hidden">
        <div className="px-5 py-4 bg-[var(--fm-surface-alt)] flex items-center justify-between">
          <h2 className="text-base font-semibold text-[var(--fm-heading)]">{txt.importantAlerts}</h2>
          <span className="text-xs font-mono font-medium px-2.5 py-0.5 rounded-full bg-[var(--fm-surface)] border border-[var(--fm-border)] text-[var(--fm-text)] tabular-nums">
            {alertCount} {lang === 'hi' ? 'अलर्ट' : 'items'}
          </span>
        </div>

        {invSummary.atRiskBatches.slice(0, 3).map((b) => {
          const cls = classifyBatchExpiry(b);
          const isUrgent = cls.bucket === 'expired' || cls.daysLeft <= 15;
          return (
            <div key={b.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#30342F] flex items-center gap-2">
                  <Clock
                    className={`w-4 h-4 shrink-0 ${
                      isUrgent ? 'text-[#9E2A2B]' : 'text-[#B96F58]'
                    }`}
                  />
                  <span className="truncate">
                    {b.brandName}
                    {cls.bucket === 'expired' ? (lang === 'hi' ? ' — एक्सपायर' : ' — Expired') : ''}
                  </span>
                </p>
                <p className="text-xs text-[#5A6056] mt-0.5 font-mono tabular-nums">
                  Batch {b.batchNumber} · {b.quantity} units ·{' '}
                  {cls.bucket === 'expired'
                    ? `Expired (${Math.abs(cls.daysLeft)}d ago)`
                    : `Expires in ${cls.daysLeft} days`}{' '}
                  ({b.expiryDate})
                </p>
              </div>
              <button
                type="button"
                onClick={() =>
                  onNavigate('stock_management', 'edit', {
                    medicineId: b.medicineId,
                    batchId: b.id,
                  })
                }
                className="min-h-[40px] px-3.5 py-2 text-xs font-medium text-[#315B4B] bg-[#A7B5A0]/25 hover:bg-[#A7B5A0]/40 rounded-md inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <span>{lang === 'hi' ? 'कार्रवाई करें' : 'Handle Batch'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}

        {[...invSummary.outOfStockMeds, ...invSummary.lowStockMeds].slice(0, 3).map((m) => {
          const isOut = m.totalQty <= 0;
          return (
            <div key={m.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#30342F] flex items-center gap-2">
                  {isOut ? (
                    <PackageX className="w-4 h-4 shrink-0 text-[#9E2A2B]" />
                  ) : (
                    <AlertCircle className="w-4 h-4 shrink-0 text-[#7A5B22]" />
                  )}
                  <span className="truncate">
                    {m.brandName} — {isOut ? 'Out of Stock' : 'Low Stock'}
                  </span>
                </p>
                <p className="text-xs text-[#5A6056] mt-0.5 tabular-nums">
                  Available: {m.totalQty} · Minimum threshold: {m.reorderThreshold}
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('my_stock', undefined, { myStockFilter: isOut ? 'out' : 'low' })}
                className="min-h-[40px] px-3.5 py-2 text-xs font-medium text-[#30342F] border border-[#CFC6B6] hover:bg-[#F3EDE2] rounded-md whitespace-nowrap shrink-0"
              >
                {lang === 'hi' ? 'स्टॉक देखें' : 'View Stock'}
              </button>
            </div>
          );
        })}

        {procSummary.pendingInvoices.map((inv) => (
          <div key={inv.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-medium text-[#30342F]">
                {lang === 'hi' ? 'लंबित बिल अनुमोदन' : 'Pending Invoice Approval'}: #{inv.invoiceNumber}
              </p>
              <p className="text-xs text-[#5A6056] mt-0.5">
                {inv.supplierName} · ₹{inv.totalAmount.toLocaleString('en-IN')}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('stock_management', 'invoice')}
              className="min-h-[40px] px-3.5 py-2 text-xs font-medium text-[#315B4B] bg-[#A7B5A0]/25 hover:bg-[#A7B5A0]/40 rounded-md whitespace-nowrap shrink-0"
            >
              {lang === 'hi' ? 'समीक्षा करें' : 'Review Bill'}
            </button>
          </div>
        ))}

        {procSummary.readyQuotePools.slice(0, 1).map((p) => (
          <div key={p.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-medium text-[#30342F]">
                {lang === 'hi' ? 'ग्रुप ऑर्डर कोट तैयार' : 'Group Order Quote Ready'}: {p.medicineName}
              </p>
              <p className="text-xs text-[#5A6056] mt-0.5">
                {p.participatingCount} pharmacies · Best quote ₹{p.bestQuotePrice.toFixed(2)} vs ₹
                {p.baselineUnitPrice.toFixed(2)}
              </p>
            </div>
            <button
              type="button"
              onClick={() =>
                onNavigate('suppliers_orders', undefined, { suppliersTab: 'group_orders' })
              }
              className="min-h-[40px] px-3.5 py-2 text-xs font-medium text-[#30342F] border border-[#CFC6B6] hover:bg-[#F3EDE2] rounded-md whitespace-nowrap shrink-0"
            >
              {lang === 'hi' ? 'कोट देखें' : 'View Quote'}
            </button>
          </div>
        ))}

        {alertCount === 0 && <p className="px-5 py-8 text-sm text-[#5A6056]">{txt.noAlerts}</p>}
      </section>

      {/* Procurement Overview & Recent Stock Activity */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className="fm-card rounded-2xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 bg-[var(--fm-surface-alt)] border-b border-[#EAE3D7] flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[var(--fm-heading)] flex items-center gap-2">
              <Truck className="w-4 h-4 text-[#315B4B]" />
              <span>{lang === 'hi' ? 'खरीद सारांश' : 'Procurement Overview'}</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('suppliers_orders', undefined, { suppliersTab: 'suppliers' })}
              className="text-xs font-medium text-[#315B4B] hover:underline whitespace-nowrap"
            >
              {lang === 'hi' ? 'सप्लायर खोलें' : 'Open Suppliers'} →
            </button>
          </div>

          <div className="p-5 grid grid-cols-2 gap-3 flex-1">
            <button
              type="button"
              onClick={() => onNavigate('suppliers_orders', undefined, { suppliersTab: 'suppliers' })}
              className="text-left p-3.5 rounded-xl bg-[#FAF6EE] border border-[#EAE3D7] hover:border-[#315B4B] transition-colors"
            >
              <p className="text-xs text-[#5A6056]">
                {lang === 'hi' ? 'कुल सप्लायर ऑर्डर' : 'Supplier Orders'}
              </p>
              <p className="text-xl font-semibold text-[#244536] tabular-nums mt-1">
                {supplierOrders.length}
              </p>
              <p className="text-[0.6875rem] text-[#5A6056] mt-0.5 tabular-nums">
                {procSummary.activeOrders.length} active · {procSummary.deliveredOrders.length} delivered
              </p>
            </button>

            <button
              type="button"
              onClick={() => onNavigate('stock_management', 'invoice')}
              className="text-left p-3.5 rounded-xl bg-[#FAF6EE] border border-[#EAE3D7] hover:border-[#315B4B] transition-colors"
            >
              <p className="text-xs text-[#5A6056]">
                {lang === 'hi' ? 'लंबित बिल' : 'Pending Invoices'}
              </p>
              <p
                className={`text-xl font-semibold tabular-nums mt-1 ${
                  procSummary.pendingInvoices.length > 0 ? 'text-[#854532]' : 'text-[#244536]'
                }`}
              >
                {procSummary.pendingInvoices.length}
              </p>
              <p className="text-[0.6875rem] text-[#5A6056] mt-0.5 tabular-nums">
                {invoices.length} total recorded
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                onNavigate('suppliers_orders', undefined, { suppliersTab: 'group_orders' })
              }
              className="text-left p-3.5 rounded-xl bg-[#FAF6EE] border border-[#EAE3D7] hover:border-[#315B4B] transition-colors"
            >
              <p className="text-xs text-[#5A6056]">
                {lang === 'hi' ? 'तैयार ग्रुप कोट' : 'Group Quotes Ready'}
              </p>
              <p className="text-xl font-semibold text-[#315B4B] tabular-nums mt-1">
                {procSummary.readyQuotePools.length}
              </p>
              <p className="text-[0.6875rem] text-[#5A6056] mt-0.5 tabular-nums">
                {procSummary.openPools.length} active pool(s)
              </p>
            </button>

            <button
              type="button"
              onClick={() =>
                onNavigate('suppliers_orders', undefined, { suppliersTab: 'group_orders' })
              }
              className="text-left p-3.5 rounded-xl bg-[#FAF6EE] border border-[#EAE3D7] hover:border-[#315B4B] transition-colors"
            >
              <p className="text-xs text-[#5A6056]">
                {lang === 'hi' ? 'पूल अनुरोध' : 'Your Pool Requests'}
              </p>
              <p className="text-xl font-semibold text-[#244536] tabular-nums mt-1">
                {procSummary.activePoolRequests.length}
              </p>
              <p className="text-[0.6875rem] text-[#5A6056] mt-0.5 tabular-nums">
                ₹{Math.round(procSummary.totalOrderValue).toLocaleString('en-IN')} order value
              </p>
            </button>
          </div>
        </section>

        <section className="fm-card rounded-2xl overflow-hidden flex flex-col">
          <div className="px-5 py-4 bg-[var(--fm-surface-alt)] border-b border-[#EAE3D7] flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[var(--fm-heading)] flex items-center gap-2">
              <History className="w-4 h-4 text-[#315B4B]" />
              <span>{lang === 'hi' ? 'हाल की स्टॉक गतिविधि' : 'Recent Stock Activity'}</span>
            </h2>
            <button
              type="button"
              onClick={() => onNavigate('stock_management', 'activity')}
              className="text-xs font-medium text-[#315B4B] hover:underline whitespace-nowrap"
            >
              {lang === 'hi' ? 'सभी देखें' : 'View Log'} →
            </button>
          </div>

          <div className="divide-y divide-[#EAE3D7] flex-1">
            {recentLogs.map((log) => (
              <div key={log.id} className="px-5 py-3 flex items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-medium text-[#30342F] truncate">
                    {log.brandName}
                    <span className="ml-2 text-[0.6875rem] font-normal px-2 py-0.5 rounded bg-[#EAE3D7] text-[#5A6056]">
                      {formatActionLabel(log.actionType)}
                    </span>
                  </p>
                  <p className="text-xs text-[#5A6056] truncate mt-0.5 font-mono tabular-nums">
                    Batch {log.batchNumber} · {log.timestampLabel}
                    {log.reason ? ` · ${log.reason}` : ''}
                  </p>
                </div>
                <span
                  className={`text-xs font-mono font-semibold tabular-nums whitespace-nowrap ${
                    log.deltaQty >= 0 ? 'text-[#315B4B]' : 'text-[#854532]'
                  }`}
                >
                  {log.deltaQty >= 0 ? `+${log.deltaQty}` : log.deltaQty}
                </span>
              </div>
            ))}
            {recentLogs.length === 0 && (
              <p className="px-5 py-8 text-sm text-[#5A6056]">
                {lang === 'hi' ? 'अभी तक कोई स्टॉक गतिविधि दर्ज नहीं है।' : 'No stock activity recorded yet.'}
              </p>
            )}
          </div>
        </section>
      </div>
    </div>
  );
};
