import React, { useMemo, useState } from 'react';
import { Download } from 'lucide-react';
import {
  ExpiryRescueTrendChart,
  StockHealthDonutChart,
  StockMovementBarChart,
} from '../ApothecaryCharts';
import { rankSuppliersDeterministically } from '../../lib/fairReachRanking';
import { getText } from '../../lib/i18n';
import {
  classifyBatchExpiry,
  summarizePharmacyInventory,
} from '../../lib/pharmacyMetrics';
import type {
  DeliveryFeedbackRecord,
  InvoiceRecord,
  Language,
  MedicineBatch,
  MedicineItem,
  PoolRequest,
  ProcurementPoolItem,
  RescueCase,
  StockLogEntry,
  SupplierOrder,
  SupplierProfile,
} from '../../types/fairmeds';

type DateRangePreset = 'week' | 'month' | 'quarter' | 'custom';

interface ReportsPageProps {
  lang: Language;
  medicines: MedicineItem[];
  batches: MedicineBatch[];
  invoices: InvoiceRecord[];
  stockLogs: StockLogEntry[];
  rescueCases: RescueCase[];
  suppliers: SupplierProfile[];
  supplierOrders?: SupplierOrder[];
  deliveryFeedback?: DeliveryFeedbackRecord[];
  pools: ProcurementPoolItem[];
  poolRequests: PoolRequest[];
}

function parseIsoPrefix(str?: string): string | null {
  if (!str) return null;
  const match = str.match(/\d{4}-\d{2}-\d{2}/);
  return match ? match[0] : null;
}

export const ReportsPage: React.FC<ReportsPageProps> = ({
  lang,
  medicines,
  batches,
  invoices,
  stockLogs,
  rescueCases,
  suppliers,
  supplierOrders = [],
  deliveryFeedback = [],
  pools,
  poolRequests,
}) => {
  const txt = getText(lang);
  const hi = lang === 'hi';
  const todayIso = new Date().toISOString().slice(0, 10);
  const [preset, setPreset] = useState<DateRangePreset>('quarter');
  const [customStart, setCustomStart] = useState(() => {
    const d = new Date();
    d.setDate(d.getDate() - 30);
    return d.toISOString().slice(0, 10);
  });
  const [customEnd, setCustomEnd] = useState(todayIso);

  const dateWindow = useMemo(() => {
    const end = preset === 'custom' ? customEnd : todayIso;
    if (preset === 'custom') {
      return { start: customStart, end };
    }
    const startDt = new Date();
    const lookbackDays = preset === 'week' ? 7 : preset === 'month' ? 30 : 90;
    startDt.setDate(startDt.getDate() - lookbackDays);
    return { start: startDt.toISOString().slice(0, 10), end };
  }, [preset, customStart, customEnd, todayIso]);

  const inWindow = (dateStr?: string) => {
    const iso = parseIsoPrefix(dateStr);
    if (!iso) return preset === 'quarter';
    return iso >= dateWindow.start && iso <= dateWindow.end;
  };

  // 1 & 2. Stock Overview & Expiry Risk (Shared canonical metrics)
  const invSummary = useMemo(
    () => summarizePharmacyInventory(medicines, batches),
    [medicines, batches]
  );
  const totalUnits = medicines.reduce((acc, m) => acc + m.totalQty, 0);
  const mrpValue = medicines.reduce((acc, m) => acc + m.mrp * m.totalQty, 0);
  const purchaseCostValue = batches.reduce((acc, b) => acc + b.purchasePrice * b.quantity, 0);
  const {
    lowStockMeds,
    outOfStockMeds,
    healthyMeds: healthyStockMeds,
    expiredBatches,
    expiring30Batches,
    expiring31To90Batches,
    atRiskBatches: expiringBatches,
    valueAtRisk,
  } = invSummary;

  const resolvedRescues = rescueCases.filter((r) => r.status === 'resolved');
  const expirySaved = resolvedRescues.reduce((acc, r) => acc + r.recoveredAmount, 0);
  const unitsSaved = resolvedRescues.reduce((acc, r) => acc + r.quantity, 0);

  // 3. Stock Movement within selected range
  const filteredLogs = useMemo(
    () => stockLogs.filter((l) => inWindow(l.timestampLabel)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [stockLogs, dateWindow]
  );

  const movementSummary = useMemo(() => {
    let added = 0;
    let sold = 0;
    let adjustments = 0;
    for (const log of filteredLogs) {
      if (log.actionType === 'add' || log.actionType === 'invoice') {
        added += Math.max(0, log.deltaQty);
      } else if (log.actionType === 'sale') {
        sold += Math.abs(log.deltaQty);
      } else {
        adjustments += Math.abs(log.deltaQty);
      }
    }
    return { added, sold, adjustments };
  }, [filteredLogs]);

  // 4. Purchase Analysis within selected range
  const filteredInvoices = useMemo(
    () => invoices.filter((inv) => inWindow(inv.invoiceDate)),
    // eslint-disable-next-line react-hooks/exhaustive-deps
    [invoices, dateWindow]
  );
  const totalPurchases = filteredInvoices.reduce((acc, i) => acc + i.totalAmount, 0);

  const supplierSpendList = useMemo(() => {
    const map = new Map<string, { spend: number; count: number }>();
    for (const inv of filteredInvoices) {
      const prev = map.get(inv.supplierName) || { spend: 0, count: 0 };
      map.set(inv.supplierName, {
        spend: prev.spend + inv.totalAmount,
        count: prev.count + 1,
      });
    }
    return Array.from(map.entries())
      .map(([name, info]) => ({ name, ...info }))
      .sort((a, b) => b.spend - a.spend);
  }, [filteredInvoices]);

  const groupSavings = poolRequests.reduce((acc, req) => {
    const pool = pools.find((p) => p.id === req.poolId);
    if (!pool || pool.participatingCount < pool.thresholdCount) return acc;
    return acc + Math.max(0, pool.baselineUnitPrice - pool.bestQuotePrice) * req.quantity;
  }, 0);

  // 5. Deterministic Bayesian Supplier Performance (strictly confirmed feedback only)
  const rankedSuppliers = useMemo(
    () => rankSuppliersDeterministically(suppliers, supplierOrders, deliveryFeedback),
    [suppliers, supplierOrders, deliveryFeedback]
  );

  const lastUpdatedLabel = new Date().toLocaleTimeString(hi ? 'hi-IN' : 'en-IN', {
    hour: '2-digit',
    minute: '2-digit',
  });

  const handleExportCsv = () => {
    const header =
      'Medicine,Composition,Total Qty,Reorder Threshold,MRP,Cost Value (est),Stock Value (MRP)\n';
    const rows = medicines
      .map((m) => {
        const medBatches = batches.filter((b) => b.medicineId === m.id);
        const costVal = medBatches.reduce((acc, b) => acc + b.purchasePrice * b.quantity, 0);
        return `"${m.brandName}","${m.composition}",${m.totalQty},${m.reorderThreshold},${m.mrp},${costVal.toFixed(
          2
        )},${(m.mrp * m.totalQty).toFixed(2)}`;
      })
      .join('\n');
    const blob = new Blob([header + rows], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `fairmeds_business_report_${dateWindow.start}_to_${dateWindow.end}.csv`;
    link.click();
    URL.revokeObjectURL(url);
  };

  return (
    <div className="space-y-6">
      {/* Header + Date Filter + Export */}
      <div className="pb-4 border-b border-[var(--fm-border)] flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--fm-heading)] font-display">
            {txt.repTitle}
          </h1>
          <p className="text-sm text-[var(--fm-text-soft)] mt-1">
            Business summary for <span className="font-mono">{dateWindow.start}</span> to{' '}
            <span className="font-mono">{dateWindow.end}</span> · Last updated {lastUpdatedLabel}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[var(--fm-surface-alt)] border border-[var(--fm-border)] rounded-lg">
            {(
              [
                ['week', hi ? 'इस सप्ताह' : 'This Week'],
                ['month', hi ? 'इस माह' : 'This Month'],
                ['quarter', hi ? '3 माह' : 'Last 3 Months'],
                ['custom', hi ? 'कस्टम' : 'Custom'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPreset(key)}
                className={`min-h-[36px] px-3 py-1 text-xs font-semibold rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                  preset === key
                    ? 'bg-[var(--fm-surface)] text-[var(--fm-heading)] shadow-sm'
                    : 'text-[var(--fm-muted)] hover:text-[var(--fm-heading)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[40px] px-4 py-2 fm-btn-secondary text-xs font-semibold rounded-lg inline-flex items-center gap-2 whitespace-nowrap cursor-pointer"
          >
            <Download className="w-4 h-4 text-[var(--fm-accent)] shrink-0" />
            <span>Download CSV</span>
          </button>
        </div>
      </div>

      {preset === 'custom' && (
        <div className="fm-card rounded-xl p-3.5 flex flex-wrap items-center gap-3 text-xs">
          <label className="flex items-center gap-2">
            <span className="text-[var(--fm-text-soft)] font-semibold">From:</span>
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="px-2.5 py-1.5 border border-[var(--fm-border-strong)] rounded-lg font-mono"
            />
          </label>
          <label className="flex items-center gap-2">
            <span className="text-[var(--fm-text-soft)] font-semibold">To:</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="px-2.5 py-1.5 border border-[var(--fm-border-strong)] rounded-lg font-mono"
            />
          </label>
        </div>
      )}

      {/* 1. STOCK OVERVIEW */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-[var(--fm-heading)]">1. Stock Overview</h2>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="rounded-2xl p-4 border border-[var(--fm-info-border)] bg-[var(--fm-info-bg)]/45 shadow-[var(--fm-shadow)]">
              <p className="text-xs font-semibold text-[var(--fm-info-fg)]">Stock Value (Purchase Cost)</p>
              <p className="text-2xl font-semibold text-[var(--fm-heading)] tabular-nums mt-1.5">
                ₹{Math.round(purchaseCostValue).toLocaleString('en-IN')}
              </p>
              <p className="text-xs text-[var(--fm-text-soft)] font-mono mt-1 tabular-nums">
                Retail MRP value: ₹{Math.round(mrpValue).toLocaleString('en-IN')}
              </p>
            </div>

            <div className="fm-card rounded-2xl p-4">
              <p className="text-xs font-semibold text-[var(--fm-accent)]">Total Stock on Shelf</p>
              <p className="text-2xl font-semibold text-[var(--fm-heading)] tabular-nums mt-1.5">
                {totalUnits.toLocaleString('en-IN')} units
              </p>
              <p className="text-xs text-[var(--fm-muted)] mt-1 tabular-nums">
                Across {medicines.length} medicines · {invSummary.activeBatchesCount} active batches
              </p>
            </div>

            <div
              className={`rounded-2xl p-4 border shadow-[var(--fm-shadow)] ${
                lowStockMeds.length > 0
                  ? 'bg-[var(--fm-warn-bg)]/70 border-[var(--fm-warn-border)]'
                  : 'bg-[var(--fm-surface)] border-[var(--fm-border)]'
              }`}
            >
              <p className={`text-xs font-semibold ${lowStockMeds.length > 0 ? 'text-[var(--fm-warn-fg)]' : 'text-[var(--fm-muted)]'}`}>
                Low Stock Items
              </p>
              <p className={`text-2xl font-semibold tabular-nums mt-1.5 ${lowStockMeds.length > 0 ? 'text-[var(--fm-warn-fg)]' : 'text-[var(--fm-heading)]'}`}>
                {lowStockMeds.length}
              </p>
              <p className="text-xs text-[var(--fm-text-soft)] truncate mt-1">
                {lowStockMeds.length > 0
                  ? lowStockMeds.map((m) => m.brandName).join(', ')
                  : 'None below reorder level'}
              </p>
            </div>

            <div
              className={`rounded-2xl p-4 border shadow-[var(--fm-shadow)] ${
                outOfStockMeds.length > 0
                  ? 'bg-[var(--fm-danger-bg)]/70 border-[var(--fm-danger-border)]'
                  : 'bg-[var(--fm-surface)] border-[var(--fm-success-border)]'
              }`}
            >
              <p className={`text-xs font-semibold ${outOfStockMeds.length > 0 ? 'text-[var(--fm-danger-fg)]' : 'text-[var(--fm-success-fg)]'}`}>
                Out of Stock Items
              </p>
              <p
                className={`text-2xl font-semibold tabular-nums mt-1.5 ${
                  outOfStockMeds.length > 0 ? 'text-[var(--fm-danger-fg)]' : 'text-[var(--fm-success-fg)]'
                }`}
              >
                {outOfStockMeds.length}
              </p>
              <p className="text-xs text-[var(--fm-text-soft)] truncate mt-1">
                {outOfStockMeds.length > 0
                  ? outOfStockMeds.map((m) => m.brandName).join(', ')
                  : 'All tracked medicines available'}
              </p>
            </div>
          </div>

          <div className="lg:col-span-4 fm-card rounded-2xl p-4 flex flex-col justify-between">
            <p className="text-xs font-semibold text-[var(--fm-heading)] mb-2">Shelf Health Composition</p>
            <StockHealthDonutChart
              healthyCount={healthyStockMeds.length}
              lowCount={lowStockMeds.length}
              outCount={outOfStockMeds.length}
            />
          </div>
        </div>
      </section>

      {/* 2. EXPIRY RISK VS STOCK ACTUALLY SAVED */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-[var(--fm-heading)]">
          2. Expiry Risk & Value Actually Saved
        </h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Stock at Risk */}
          <div className="bg-[var(--fm-danger-bg)]/60 border border-[var(--fm-danger-border)] rounded-2xl p-5 space-y-3 shadow-[var(--fm-shadow)]">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-[var(--fm-danger-fg)]">
                  Stock Currently at Risk (≤ 90 days)
                </p>
                <p className="text-2xl font-semibold text-[var(--fm-danger-fg)] tabular-nums mt-1">
                  ₹{Math.round(valueAtRisk).toLocaleString('en-IN')}
                </p>
              </div>
              <span className="text-xs font-mono text-[var(--fm-danger-fg)] sm:text-right tabular-nums">
                {expiringBatches.length} active at risk
                {expiredBatches.length > 0 ? ` · ${expiredBatches.length} expired` : ''} ·{' '}
                {expiring30Batches.length} ≤30d · {expiring31To90Batches.length} 31–90d
              </span>
            </div>

            <div className="divide-y divide-[var(--fm-danger-border)]/50 text-xs">
              {expiringBatches.slice(0, 4).map((b) => {
                const cls = classifyBatchExpiry(b);
                return (
                  <div key={b.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                    <span className="text-[var(--fm-heading)] font-semibold">
                      {b.brandName} · Batch {b.batchNumber}
                    </span>
                    <span
                      className={`font-mono tabular-nums font-semibold ${
                        cls.bucket === 'expired' ? 'text-[var(--fm-danger-fg)]' : 'text-[var(--fm-warn-fg)]'
                      }`}
                    >
                      {b.quantity} qty · ₹{Math.round(b.purchasePrice * b.quantity)} ·{' '}
                      {cls.bucket === 'expired'
                        ? `Expired (${Math.abs(cls.daysLeft)}d ago)`
                        : `${cls.daysLeft}d`}
                    </span>
                  </div>
                );
              })}
              {expiringBatches.length === 0 && (
                <p className="py-2 text-[var(--fm-text-soft)]">No active batches within 90-day expiry window.</p>
              )}
            </div>
          </div>

          {/* Stock Actually Saved */}
          <div
            className="border border-[var(--fm-success-border)] rounded-2xl p-5 space-y-3 shadow-[var(--fm-shadow)]"
            style={{ background: 'var(--fm-gradient-card-tinted)' }}
          >
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-[var(--fm-success-fg)]">
                  Money & Stock Actually Saved (Resolved Rescues)
                </p>
                <p className="text-2xl font-semibold text-[var(--fm-heading)] tabular-nums mt-1">
                  ₹{Math.round(expirySaved).toLocaleString('en-IN')}
                </p>
              </div>
              <span className="text-xs font-mono text-[var(--fm-success-fg)] tabular-nums">
                {unitsSaved} units rescued · {resolvedRescues.length} case(s)
              </span>
            </div>

            <ExpiryRescueTrendChart
              savedValues={resolvedRescues.map((rc) => rc.recoveredAmount)}
              riskTotal={valueAtRisk}
              savedTotal={expirySaved}
            />

            <div className="divide-y divide-[var(--fm-border-soft)] text-xs">
              {resolvedRescues.slice(0, 4).map((rc) => (
                <div key={rc.id} className="py-2 flex flex-wrap items-center justify-between gap-2">
                  <span className="text-[var(--fm-heading)] font-semibold">
                    {rc.brandName} ({rc.actionType.replace(/_/g, ' ')})
                  </span>
                  <span className="font-mono text-[var(--fm-success-fg)] font-semibold tabular-nums">
                    +₹{rc.recoveredAmount.toLocaleString('en-IN')} ({rc.quantity} qty)
                  </span>
                </div>
              ))}
              {resolvedRescues.length === 0 && (
                <p className="py-2 text-[var(--fm-muted)]">
                  No completed rescues recorded yet. Record rescues in Stock Management → Rescue.
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 3. STOCK MOVEMENT & 4. PURCHASE ANALYSIS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="fm-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between gap-2">
            <h2 className="text-base font-semibold text-[var(--fm-heading)]">3. Stock Movement</h2>
            <span className="text-xs text-[var(--fm-muted)] font-mono tabular-nums">
              {filteredLogs.length} log entries
            </span>
          </div>

          <StockMovementBarChart
            added={movementSummary.added}
            sold={movementSummary.sold}
            adjustments={movementSummary.adjustments}
          />

          <div className="divide-y divide-[var(--fm-border-soft)] text-xs">
            {filteredLogs.slice(0, 5).map((l) => (
              <div key={l.id} className="py-2 flex items-center justify-between gap-2">
                <span className="text-[var(--fm-text)] truncate">
                  {l.brandName} · <span className="text-[var(--fm-muted)] uppercase">{l.actionType}</span>
                </span>
                <span
                  className={`font-mono font-semibold tabular-nums shrink-0 ${
                    l.deltaQty >= 0 ? 'text-[var(--fm-success-fg)]' : 'text-[var(--fm-danger-fg)]'
                  }`}
                >
                  {l.deltaQty >= 0 ? `+${l.deltaQty}` : l.deltaQty} units
                </span>
              </div>
            ))}
            {filteredLogs.length === 0 && (
              <p className="py-3 text-[var(--fm-muted)]">No stock movements recorded in this date window.</p>
            )}
          </div>
        </section>

        <section className="fm-card rounded-2xl p-5 space-y-4">
          <h2 className="text-base font-semibold text-[var(--fm-heading)]">4. Purchase Analysis</h2>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="bg-[var(--fm-surface-2)] border border-[var(--fm-border)] rounded-xl p-3.5">
              <p className="text-[var(--fm-muted)] font-medium">Purchases in Period</p>
              <p className="text-xl font-semibold text-[var(--fm-heading)] tabular-nums mt-1">
                ₹{Math.round(totalPurchases).toLocaleString('en-IN')}
              </p>
              <p className="text-[var(--fm-muted)] mt-0.5 tabular-nums">
                {filteredInvoices.length} invoice(s)
              </p>
            </div>
            <div className="bg-[var(--fm-success-bg)]/80 border border-[var(--fm-success-border)] rounded-xl p-3.5">
              <p className="text-[var(--fm-success-fg)] font-semibold">Group Order Savings</p>
              <p className="text-xl font-semibold text-[var(--fm-heading)] tabular-nums mt-1">
                ₹{Math.round(groupSavings).toLocaleString('en-IN')}
              </p>
              <p className="text-[var(--fm-success-fg)] mt-0.5">Pooled quote advantage</p>
            </div>
          </div>

          <div className="space-y-2.5 text-xs">
            <p className="font-semibold text-[var(--fm-heading)]">Supplier-Wise Purchase Spend</p>
            <div className="space-y-2.5">
              {supplierSpendList.map((row) => {
                const maxSpend = Math.max(supplierSpendList[0]?.spend || 1, 1);
                const pct = Math.round((row.spend / maxSpend) * 100);
                return (
                  <div key={row.name} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[var(--fm-text)] font-medium truncate">
                        {row.name} ({row.count} invoice{row.count > 1 ? 's' : ''})
                      </span>
                      <span className="font-mono font-semibold text-[var(--fm-heading)] tabular-nums shrink-0">
                        ₹{Math.round(row.spend).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[var(--fm-chart-track)] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${pct}%`,
                          background: 'var(--fm-gradient-progress)',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
              {supplierSpendList.length === 0 && (
                <p className="py-2 text-[var(--fm-muted)]">No invoices recorded in selected date window.</p>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* 5. SUPPLIER PERFORMANCE (BAYESIAN SMOOTHED + SAMPLE SIZE) */}
      <section className="fm-card rounded-2xl p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[var(--fm-heading)]">
            5. Supplier Delivery Performance (FairReach Evidence)
          </h2>
          <span className="text-xs text-[var(--fm-muted)]">
            Rates use Bayesian smoothing alongside confirmed order count
          </span>
        </div>

        {/* Desktop Table */}
        <div className="hidden md:block overflow-x-auto border border-[var(--fm-border)] rounded-xl">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[var(--fm-border)] bg-[var(--fm-surface-alt)] text-[var(--fm-text-soft)]">
                <th className="py-2.5 px-3 font-semibold">Supplier</th>
                <th className="py-2.5 px-3 font-semibold">Verification & Grade</th>
                <th className="py-2.5 px-3 font-semibold text-right">Confirmed Orders</th>
                <th className="py-2.5 px-3 font-semibold text-right">Smoothed On-Time</th>
                <th className="py-2.5 px-3 font-semibold text-right">Smoothed Correct</th>
                <th className="py-2.5 px-3 font-semibold text-right">Faults / Disputed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[var(--fm-border-soft)]">
              {rankedSuppliers.map((r) => (
                <tr key={r.supplier.id}>
                  <td className="py-2.5 px-3 font-semibold text-[var(--fm-heading)]">
                    {r.supplier.name}
                    {r.hasLimitedEvidence && (
                      <span className="ml-1.5 text-[var(--fm-accent)] font-medium">(New)</span>
                    )}
                    <div className="font-mono text-[0.6875rem] font-normal text-[var(--fm-muted)]">
                      Score {r.deterministicScore.toFixed(1)} · Grade {r.grade}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-[var(--fm-text-soft)]">
                    <span
                      className={`inline-block font-semibold ${
                        r.verificationTone === 'success'
                          ? 'text-[var(--fm-success-fg)]'
                          : r.verificationTone === 'warn'
                          ? 'text-[var(--fm-warn-fg)]'
                          : 'text-[var(--fm-danger-fg)]'
                      }`}
                    >
                      {r.verificationStatus}
                    </span>
                    <div className="text-[0.6875rem] text-[var(--fm-muted)]">
                      DL: {r.supplier.drugLicenceStatus} · GST: {r.supplier.gstStatus}
                    </div>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--fm-text)]">
                    {r.confirmedOrdersCount} orders
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--fm-success-fg)] font-semibold">
                    {r.smoothedOnTimeRate}%{' '}
                    <span className="text-[var(--fm-muted)] font-normal">({r.rawOnTimePercent}%)</span>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--fm-info-fg)] font-semibold">
                    {r.smoothedCorrectRate}%{' '}
                    <span className="text-[var(--fm-muted)] font-normal">({r.rawCorrectPercent}%)</span>
                  </td>
                  <td
                    className={`py-2.5 px-3 text-right font-mono tabular-nums font-semibold ${
                      r.faultBreakdown.faultyOrdersCount > 0
                        ? 'text-[var(--fm-danger-fg)]'
                        : 'text-[var(--fm-muted)]'
                    }`}
                  >
                    {r.faultBreakdown.faultyOrdersCount} / {r.disputedOrdersCount}
                    {r.pendingFeedbackCount > 0 && (
                      <span className="block text-[0.65rem] font-normal text-[var(--fm-warn-fg)]">
                        {r.pendingFeedbackCount} pending
                      </span>
                    )}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>

        {/* Mobile Supplier Performance Cards (Zero horizontal scroll at 360px) */}
        <div className="md:hidden space-y-2.5">
          {rankedSuppliers.map((r) => (
            <div
              key={r.supplier.id}
              className="rounded-xl border border-[var(--fm-border)] bg-[var(--fm-surface-2)] p-3.5 text-xs space-y-1.5"
            >
              <div className="flex items-start justify-between gap-2">
                <p className="font-semibold text-[var(--fm-heading)]">
                  {r.supplier.name}
                  {r.hasLimitedEvidence && (
                    <span className="ml-1.5 text-[var(--fm-accent)] font-medium">(New)</span>
                  )}
                </p>
                <span className="font-mono tabular-nums text-[var(--fm-heading)] font-semibold shrink-0">
                  Grade {r.grade} · {r.deterministicScore.toFixed(1)}
                </span>
              </div>
              <p
                className={`font-semibold ${
                  r.verificationTone === 'success'
                    ? 'text-[var(--fm-success-fg)]'
                    : r.verificationTone === 'warn'
                    ? 'text-[var(--fm-warn-fg)]'
                    : 'text-[var(--fm-danger-fg)]'
                }`}
              >
                {r.verificationStatus}
              </p>
              <p className="text-[var(--fm-text-soft)]">
                DL: {r.supplier.drugLicenceStatus} · GST: {r.supplier.gstStatus} · {r.confirmedOrdersCount} orders
              </p>
              <div className="flex flex-wrap gap-x-4 gap-y-1 font-mono tabular-nums pt-0.5">
                <span className="text-[var(--fm-success-fg)] font-semibold">
                  On-Time: {r.smoothedOnTimeRate}% ({r.rawOnTimePercent}%)
                </span>
                <span className="text-[var(--fm-info-fg)] font-semibold">
                  Correct: {r.smoothedCorrectRate}% ({r.rawCorrectPercent}%)
                </span>
                <span
                  className={
                    r.faultBreakdown.faultyOrdersCount > 0
                      ? 'text-[var(--fm-danger-fg)] font-semibold'
                      : 'text-[var(--fm-muted)]'
                  }
                >
                  Confirmed faults: {r.faultBreakdown.faultyOrdersCount} · Disputed: {r.disputedOrdersCount}
                  {r.pendingFeedbackCount > 0 ? ` · ${r.pendingFeedbackCount} pending` : ''}
                </span>
              </div>
            </div>
          ))}
        </div>
      </section>
    </div>
  );
};
