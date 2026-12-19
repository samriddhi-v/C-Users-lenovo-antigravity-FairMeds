import React from 'react';
import {
  AlertCircle,
  ArrowRight,
  Boxes,
  Clock,
  FileText,
  PackagePlus,
  Search,
  ShieldCheck,
  SlidersHorizontal,
  Sparkles,
} from 'lucide-react';
import { daysUntil } from '../../lib/demoStore';
import { getText } from '../../lib/i18n';
import type {
  InvoiceRecord,
  Language,
  MedicineBatch,
  MedicineItem,
  ProcurementPoolItem,
  RescueCase,
  WorkspaceSection,
} from '../../types/fairmeds';
import { GreetingBotanicalBackdrop } from '../BotanicalGraphics';

export type StockMgmtAction = 'add' | 'invoice' | 'barcode' | 'edit' | 'activity';

interface HomePageProps {
  lang: Language;
  pharmacyName: string;
  medicines: MedicineItem[];
  batches: MedicineBatch[];
  invoices: InvoiceRecord[];
  rescueCases: RescueCase[];
  pools: ProcurementPoolItem[];
  onNavigate: (section: WorkspaceSection, subAction?: StockMgmtAction) => void;
}

export const HomePage: React.FC<HomePageProps> = ({
  lang,
  pharmacyName,
  medicines,
  batches,
  invoices,
  rescueCases,
  pools,
  onNavigate,
}) => {
  const txt = getText(lang);

  const todayFormatted = new Intl.DateTimeFormat(lang === 'hi' ? 'hi-IN' : 'en-IN', {
    weekday: 'long',
    day: 'numeric',
    month: 'long',
    year: 'numeric',
  }).format(new Date());

  const lowStockItems = medicines.filter((m) => m.totalQty <= m.reorderThreshold);
  const expiringBatches = batches
    .filter((b) => {
      const d = daysUntil(b.expiryDate);
      return b.quantity > 0 && b.status !== 'rescued' && b.status !== 'returned' && d <= 90;
    })
    .sort((a, b) => daysUntil(a.expiryDate) - daysUntil(b.expiryDate));
  const pendingInvoices = invoices.filter((i) => i.status === 'pending_verification');
  const readyPools = pools.filter(
    (p) => p.participatingCount >= p.thresholdCount && p.status === 'quotes_ready'
  );

  const actualSavedValue = rescueCases
    .filter((r) => r.status === 'resolved')
    .reduce((acc, r) => acc + r.recoveredAmount, 0);

  const inStockCount = medicines.filter((m) => m.totalQty > 0).length;
  const totalTracked = Math.max(medicines.length, 1);
  const healthyRatio = Math.round((inStockCount / totalTracked) * 100);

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

      {/* Store Snapshot */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-[#244536]">{txt.overviewHeading}</h2>
        <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
          <button
            type="button"
            onClick={() => onNavigate('my_stock')}
            className="text-left fm-card fm-card-interactive hover:border-[#315B4B] rounded-2xl p-4 space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-[#5A6056]">{txt.totalMedicines}</p>
              <span className="w-7 h-7 rounded-lg bg-[#A7B5A0]/25 flex items-center justify-center">
                <Boxes className="w-3.5 h-3.5 text-[#315B4B]" />
              </span>
            </div>
            <p className="text-2xl font-semibold text-[#244536] tabular-nums">
              {inStockCount}
            </p>
            <div className="h-1.5 rounded-full bg-[#EAE3D7] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#315B4B]"
                style={{ width: `${healthyRatio}%` }}
              />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('my_stock')}
            className="text-left fm-card fm-card-interactive hover:border-[#B96F58] rounded-2xl p-4 space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-[#5A6056]">{txt.lowStockItems}</p>
              <span className="w-7 h-7 rounded-lg bg-[#B96F58]/16 flex items-center justify-center">
                <AlertCircle className="w-3.5 h-3.5 text-[#B96F58]" />
              </span>
            </div>
            <p className="text-2xl font-semibold text-[#854532] tabular-nums">
              {lowStockItems.length}
            </p>
            <div className="h-1.5 rounded-full bg-[#EAE3D7] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#B96F58]"
                style={{ width: `${Math.min(100, Math.round((lowStockItems.length / totalTracked) * 100))}%` }}
              />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('stock_management', 'edit')}
            className="text-left fm-card fm-card-interactive hover:border-[#B96F58] rounded-2xl p-4 space-y-2.5"
          >
            <div className="flex items-center justify-between">
              <p className="text-xs font-medium text-[#5A6056]">{txt.expiring90Days}</p>
              <span className="w-7 h-7 rounded-lg bg-[#D0B17B]/25 flex items-center justify-center">
                <Clock className="w-3.5 h-3.5 text-[#854532]" />
              </span>
            </div>
            <p className="text-2xl font-semibold text-[#854532] tabular-nums">
              {expiringBatches.length}
            </p>
            <div className="h-1.5 rounded-full bg-[#EAE3D7] overflow-hidden">
              <div
                className="h-full rounded-full bg-[#D0B17B]"
                style={{
                  width: `${Math.min(100, Math.round((expiringBatches.length / Math.max(batches.length, 1)) * 100))}%`,
                }}
              />
            </div>
          </button>

          <button
            type="button"
            onClick={() => onNavigate('reports')}
            className="text-left border border-[var(--fm-success-border)] hover:border-[var(--fm-accent)] rounded-2xl p-4 space-y-2.5 shadow-[var(--fm-shadow)] transition-all hover:-translate-y-0.5"
            style={{
              background:
                'linear-gradient(150deg, var(--fm-success-bg) 0%, var(--fm-warn-bg) 100%)',
            }}
          >
            <div className="flex items-center justify-between">
              <p className="text-xs text-[var(--fm-heading)] font-semibold">{txt.valueSaved}</p>
              <span className="w-7 h-7 rounded-lg bg-[var(--fm-surface)] border border-[var(--fm-border)] flex items-center justify-center">
                <Sparkles className="w-3.5 h-3.5 text-[var(--fm-accent)]" />
              </span>
            </div>
            <p className="text-2xl font-semibold text-[var(--fm-heading)] tabular-nums">
              ₹{Math.round(actualSavedValue).toLocaleString('en-IN')}
            </p>
            <p className="text-[0.6875rem] text-[var(--fm-accent)] font-medium flex items-center gap-1">
              <ShieldCheck className="w-3 h-3" />
              <span>{lang === 'hi' ? 'एक्सपायरी से बचाया मूल्य' : 'Rescued shelf value'}</span>
            </p>
          </button>
        </div>
      </section>

      {/* Important Alerts Only */}
      <section className="fm-card rounded-2xl divide-y divide-[#EAE3D7] overflow-hidden">
        <div className="px-5 py-4 bg-[var(--fm-surface-alt)] flex items-center justify-between">
          <h2 className="text-base font-semibold text-[var(--fm-heading)]">{txt.importantAlerts}</h2>
          <span className="text-xs font-mono font-medium px-2.5 py-0.5 rounded-full bg-[var(--fm-surface)] border border-[var(--fm-border)] text-[var(--fm-text)] tabular-nums">
            {expiringBatches.length + lowStockItems.length + pendingInvoices.length + readyPools.length}{' '}
            {lang === 'hi' ? 'अलर्ट' : 'items'}
          </span>
        </div>

        {expiringBatches.slice(0, 3).map((b) => {
          const days = daysUntil(b.expiryDate);
          const isUrgent = days <= 15;
          return (
            <div key={b.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
              <div className="min-w-0">
                <p className="text-sm font-medium text-[#30342F] flex items-center gap-2">
                  <Clock
                    className={`w-4 h-4 shrink-0 ${
                      isUrgent ? 'text-[#9E2A2B]' : 'text-[#B96F58]'
                    }`}
                  />
                  <span className="truncate">{b.brandName}</span>
                </p>
                <p className="text-xs text-[#5A6056] mt-0.5 font-mono tabular-nums">
                  Batch {b.batchNumber} · {b.quantity} units ·{' '}
                  {days <= 0 ? 'Expired' : `Expires in ${days} days`} ({b.expiryDate})
                </p>
              </div>
              <button
                type="button"
                onClick={() => onNavigate('stock_management', 'edit')}
                className="min-h-[40px] px-3.5 py-2 text-xs font-medium text-[#315B4B] bg-[#A7B5A0]/25 hover:bg-[#A7B5A0]/40 rounded-md inline-flex items-center gap-1 whitespace-nowrap shrink-0"
              >
                <span>{lang === 'hi' ? 'कार्रवाई करें' : 'Handle Batch'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          );
        })}

        {lowStockItems.slice(0, 2).map((m) => (
          <div key={m.id} className="px-5 py-3.5 flex items-center justify-between gap-4">
            <div className="min-w-0">
              <p className="text-sm font-medium text-[#30342F] flex items-center gap-2">
                <AlertCircle
                  className={`w-4 h-4 shrink-0 ${
                    m.totalQty === 0 ? 'text-[#9E2A2B]' : 'text-[#B96F58]'
                  }`}
                />
                <span className="truncate">
                  {m.brandName} — {m.totalQty === 0 ? 'Out of Stock' : 'Low Stock'}
                </span>
              </p>
              <p className="text-xs text-[#5A6056] mt-0.5 tabular-nums">
                Available: {m.totalQty} · Minimum threshold: {m.reorderThreshold}
              </p>
            </div>
            <button
              type="button"
              onClick={() => onNavigate('stock_management', 'add')}
              className="min-h-[40px] px-3.5 py-2 text-xs font-medium text-[#30342F] border border-[#CFC6B6] hover:bg-[#F3EDE2] rounded-md whitespace-nowrap shrink-0"
            >
              {txt.qaAddStock}
            </button>
          </div>
        ))}

        {pendingInvoices.map((inv) => (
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

        {readyPools.slice(0, 1).map((p) => (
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
              onClick={() => onNavigate('suppliers_orders')}
              className="min-h-[40px] px-3.5 py-2 text-xs font-medium text-[#30342F] border border-[#CFC6B6] hover:bg-[#F3EDE2] rounded-md whitespace-nowrap shrink-0"
            >
              {lang === 'hi' ? 'कोट देखें' : 'View Quote'}
            </button>
          </div>
        ))}

        {expiringBatches.length === 0 &&
          lowStockItems.length === 0 &&
          pendingInvoices.length === 0 &&
          readyPools.length === 0 && (
            <p className="px-5 py-8 text-sm text-[#5A6056]">{txt.noAlerts}</p>
          )}
      </section>
    </div>
  );
};
