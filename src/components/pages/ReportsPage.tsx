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
  pools,
  poolRequests,
}) => {
  const txt = getText(lang);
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

  // 5. Deterministic Bayesian Supplier Performance
  const rankedSuppliers = useMemo(
    () => rankSuppliersDeterministically(suppliers, supplierOrders),
    [suppliers, supplierOrders]
  );

  const lastUpdatedLabel = new Date().toLocaleTimeString(lang === 'hi' ? 'hi-IN' : 'en-IN', {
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
      <div className="pb-4 border-b border-[#DDD5C7] flex flex-col lg:flex-row lg:items-end justify-between gap-4">
        <div>
          <h1 className="text-2xl font-semibold text-[#30342F]">{txt.repTitle}</h1>
          <p className="text-sm text-[#5A6056] mt-1">
            Business summary for {dateWindow.start} to {dateWindow.end} · Last updated {lastUpdatedLabel}
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2.5">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#EAE3D7] rounded-lg">
            {(
              [
                ['week', lang === 'hi' ? 'इस सप्ताह' : 'This Week'],
                ['month', lang === 'hi' ? 'इस माह' : 'This Month'],
                ['quarter', lang === 'hi' ? '3 माह' : 'Last 3 Months'],
                ['custom', lang === 'hi' ? 'कस्टम' : 'Custom'],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setPreset(key)}
                className={`min-h-[36px] px-3 py-1 text-xs font-medium rounded-md whitespace-nowrap ${
                  preset === key ? 'bg-[#FFFCF6] text-[#30342F] shadow-sm' : 'text-[#5A6056]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <button
            type="button"
            onClick={handleExportCsv}
            className="min-h-[40px] px-4 py-2 bg-[#FFFCF6] border border-[#CFC6B6] hover:bg-[#EAE3D7] text-xs font-medium text-[#30342F] rounded-lg inline-flex items-center gap-2 whitespace-nowrap"
          >
            <Download className="w-4 h-4 text-[#315B4B]" />
            <span>Download CSV</span>
          </button>
        </div>
      </div>

      {preset === 'custom' && (
        <div className="bg-[#FFFCF6] border border-[#DDD5C7] rounded-lg p-3.5 flex flex-wrap items-center gap-3 text-xs">
          <label className="flex items-center gap-2">
            <span className="text-[#5A6056] font-medium">From:</span>
            <input
              type="date"
              value={customStart}
              onChange={(e) => setCustomStart(e.target.value)}
              className="px-2.5 py-1.5 bg-[#FFFCF6] border border-[#CFC6B6] rounded font-mono"
            />
          </label>
          <label className="flex items-center gap-2">
            <span className="text-[#5A6056] font-medium">To:</span>
            <input
              type="date"
              value={customEnd}
              onChange={(e) => setCustomEnd(e.target.value)}
              className="px-2.5 py-1.5 bg-[#FFFCF6] border border-[#CFC6B6] rounded font-mono"
            />
          </label>
        </div>
      )}

      {/* 1. STOCK OVERVIEW */}
      <section className="space-y-3">
        <h2 className="text-sm font-semibold text-[#244536]">1. Stock Overview</h2>
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-4 items-stretch">
          <div className="lg:col-span-8 grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div className="fm-card rounded-2xl p-4">
              <p className="text-xs font-medium text-[#5A6056]">Stock Value (Purchase Cost)</p>
              <p className="text-2xl font-semibold text-[#244536] tabular-nums mt-1.5">
                ₹{Math.round(purchaseCostValue).toLocaleString('en-IN')}
              </p>
              <p className="text-xs text-[#5A6056] font-mono mt-1">
                Retail MRP value: ₹{Math.round(mrpValue).toLocaleString('en-IN')}
              </p>
            </div>

            <div className="fm-card rounded-2xl p-4">
              <p className="text-xs font-medium text-[#5A6056]">Total Stock on Shelf</p>
              <p className="text-2xl font-semibold text-[#244536] tabular-nums mt-1.5">
                {totalUnits.toLocaleString('en-IN')} units
              </p>
              <p className="text-xs text-[#5A6056] mt-1">
                Across {medicines.length} medicines · {invSummary.activeBatchesCount} active batches
              </p>
            </div>

            <div className="fm-card rounded-2xl p-4">
              <p className="text-xs font-medium text-[#5A6056]">Low Stock Items</p>
              <p className="text-2xl font-semibold text-[#854532] tabular-nums mt-1.5">
                {lowStockMeds.length}
              </p>
              <p className="text-xs text-[#5A6056] truncate mt-1">
                {lowStockMeds.length > 0
                  ? lowStockMeds.map((m) => m.brandName).join(', ')
                  : 'None below reorder level'}
              </p>
            </div>

            <div className="fm-card rounded-2xl p-4">
              <p className="text-xs font-medium text-[#5A6056]">Out of Stock Items</p>
              <p
                className={`text-2xl font-semibold tabular-nums mt-1.5 ${
                  outOfStockMeds.length > 0 ? 'text-[#9E2A2B]' : 'text-[#315B4B]'
                }`}
              >
                {outOfStockMeds.length}
              </p>
              <p className="text-xs text-[#5A6056] truncate mt-1">
                {outOfStockMeds.length > 0
                  ? outOfStockMeds.map((m) => m.brandName).join(', ')
                  : 'All tracked medicines available'}
              </p>
            </div>
          </div>

          <div className="lg:col-span-4 fm-card rounded-2xl p-4 flex flex-col justify-between">
            <p className="text-xs font-semibold text-[#244536] mb-2">Shelf Health Composition</p>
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
        <h2 className="text-sm font-semibold text-[#30342F]">
          2. Expiry Risk & Value Actually Saved
        </h2>
        <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
          {/* Stock at Risk */}
          <div className="bg-[#B96F58]/10 border border-[#B96F58] rounded-lg p-5 space-y-3">
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-[#854532]">Stock Currently at Risk (≤ 90 days)</p>
                <p className="text-2xl font-semibold text-[#854532] tabular-nums mt-1">
                  ₹{Math.round(valueAtRisk).toLocaleString('en-IN')}
                </p>
              </div>
              <span className="text-xs font-mono text-[#854532] text-right">
                {expiringBatches.length} active at risk
                {expiredBatches.length > 0 ? ` · ${expiredBatches.length} expired` : ''} ·{' '}
                {expiring30Batches.length} ≤30d · {expiring31To90Batches.length} 31–90d
              </span>
            </div>

            <div className="divide-y divide-[#B96F58]/30 text-xs">
              {expiringBatches.slice(0, 4).map((b) => {
                const cls = classifyBatchExpiry(b);
                return (
                  <div key={b.id} className="py-2 flex items-center justify-between gap-2">
                    <span className="text-[#30342F] font-medium">
                      {b.brandName} · Batch {b.batchNumber}
                    </span>
                    <span
                      className={`font-mono ${
                        cls.bucket === 'expired' ? 'text-[#9E2A2B] font-semibold' : 'text-[#854532]'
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
                <p className="py-2 text-[#5A6056]">No active batches within 90-day expiry window.</p>
              )}
            </div>
          </div>

          {/* Stock Actually Saved */}
          <div
            className="border border-[#A7B5A0] rounded-2xl p-5 space-y-3 shadow-[0_6px_22px_-12px_rgba(36,69,54,0.18)]"
            style={{
              background:
                'linear-gradient(150deg, rgba(167,181,160,0.28) 0%, rgba(208,177,123,0.18) 100%)',
            }}
          >
            <div className="flex items-start justify-between gap-2">
              <div>
                <p className="text-xs font-semibold text-[#244536]">
                  Money & Stock Actually Saved (Resolved Rescues)
                </p>
                <p className="text-2xl font-semibold text-[#244536] tabular-nums mt-1">
                  ₹{Math.round(expirySaved).toLocaleString('en-IN')}
                </p>
              </div>
              <span className="text-xs font-mono text-[#315B4B]">
                {unitsSaved} units rescued · {resolvedRescues.length} case(s)
              </span>
            </div>

            <ExpiryRescueTrendChart
              savedValues={resolvedRescues.map((rc) => rc.recoveredAmount)}
              riskTotal={valueAtRisk}
              savedTotal={expirySaved}
            />

            <div className="divide-y divide-[#A7B5A0]/45 text-xs">
              {resolvedRescues.slice(0, 4).map((rc) => (
                <div key={rc.id} className="py-2 flex items-center justify-between gap-2">
                  <span className="text-[#30342F] font-medium">
                    {rc.brandName} ({rc.actionType.replace(/_/g, ' ')})
                  </span>
                  <span className="font-mono text-[#315B4B] font-semibold">
                    +₹{rc.recoveredAmount.toLocaleString('en-IN')} ({rc.quantity} qty)
                  </span>
                </div>
              ))}
              {resolvedRescues.length === 0 && (
                <p className="py-2 text-[#5A6056]">
                  No completed rescues recorded yet. Log supplier credit returns under Stock Management.
                </p>
              )}
            </div>
          </div>
        </div>
      </section>

      {/* 3. STOCK MOVEMENT & 4. PURCHASE ANALYSIS */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-6">
        <section className="fm-card rounded-2xl p-5 space-y-4">
          <div className="flex items-center justify-between">
            <h2 className="text-base font-semibold text-[#244536]">3. Stock Movement</h2>
            <span className="text-xs text-[#5A6056] font-mono">
              {filteredLogs.length} log entries
            </span>
          </div>

          <StockMovementBarChart
            added={movementSummary.added}
            sold={movementSummary.sold}
            adjustments={movementSummary.adjustments}
          />

          <div className="divide-y divide-[#EAE3D7] text-xs">
            {filteredLogs.slice(0, 5).map((l) => (
              <div key={l.id} className="py-2 flex items-center justify-between gap-2">
                <span className="text-[#30342F] truncate">
                  {l.brandName} · {l.actionType}
                </span>
                <span
                  className={`font-mono font-semibold ${
                    l.deltaQty >= 0 ? 'text-[#315B4B]' : 'text-[#854532]'
                  }`}
                >
                  {l.deltaQty >= 0 ? `+${l.deltaQty}` : l.deltaQty} units
                </span>
              </div>
            ))}
            {filteredLogs.length === 0 && (
              <p className="py-3 text-[#5A6056]">No stock movements recorded in this date window.</p>
            )}
          </div>
        </section>

        <section className="fm-card rounded-2xl p-5 space-y-4">
          <h2 className="text-base font-semibold text-[#244536]">4. Purchase Analysis</h2>

          <div className="grid grid-cols-2 gap-3 text-xs">
            <div className="bg-[#F3EDE2] border border-[#DDD5C7] rounded-xl p-3">
              <p className="text-[#5A6056]">Purchases in Period</p>
              <p className="text-xl font-semibold text-[#244536] tabular-nums mt-1">
                ₹{Math.round(totalPurchases).toLocaleString('en-IN')}
              </p>
              <p className="text-[#5A6056] mt-0.5">{filteredInvoices.length} invoice(s)</p>
            </div>
            <div className="bg-[#A7B5A0]/22 border border-[#A7B5A0] rounded-xl p-3">
              <p className="text-[#315B4B] font-medium">Group Order Savings</p>
              <p className="text-xl font-semibold text-[#244536] tabular-nums mt-1">
                ₹{Math.round(groupSavings).toLocaleString('en-IN')}
              </p>
              <p className="text-[#315B4B] mt-0.5">Pooled quote advantage</p>
            </div>
          </div>

          <div className="space-y-2.5 text-xs">
            <p className="font-semibold text-[#30342F]">Supplier-Wise Purchase Spend</p>
            <div className="space-y-2.5">
              {supplierSpendList.map((row) => {
                const maxSpend = Math.max(supplierSpendList[0]?.spend || 1, 1);
                const pct = Math.round((row.spend / maxSpend) * 100);
                return (
                  <div key={row.name} className="space-y-1">
                    <div className="flex items-center justify-between gap-2">
                      <span className="text-[#30342F] font-medium truncate">
                        {row.name} ({row.count} invoice{row.count > 1 ? 's' : ''})
                      </span>
                      <span className="font-mono font-semibold text-[#244536] shrink-0">
                        ₹{Math.round(row.spend).toLocaleString('en-IN')}
                      </span>
                    </div>
                    <div className="h-2 rounded-full bg-[#EAE3D7] overflow-hidden">
                      <div
                        className="h-full rounded-full"
                        style={{
                          width: `${pct}%`,
                          background: 'linear-gradient(90deg, #315B4B 0%, #7C967A 100%)',
                        }}
                      />
                    </div>
                  </div>
                );
              })}
              {supplierSpendList.length === 0 && (
                <p className="py-2 text-[#5A6056]">No invoices recorded in selected date window.</p>
              )}
            </div>
          </div>
        </section>
      </div>

      {/* 5. SUPPLIER PERFORMANCE (BAYESIAN SMOOTHED + SAMPLE SIZE) */}
      <section className="fm-card rounded-2xl p-5 space-y-3">
        <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
          <h2 className="text-base font-semibold text-[#244536]">
            5. Supplier Delivery Performance (FairReach Evidence)
          </h2>
          <span className="text-xs text-[#5A6056]">
            Rates use Bayesian smoothing alongside confirmed order count
          </span>
        </div>

        <div className="overflow-x-auto">
          <table className="w-full text-left border-collapse text-xs">
            <thead>
              <tr className="border-b border-[#DDD5C7] bg-[#EAE3D7] text-[#5A6056]">
                <th className="py-2.5 px-3">Supplier</th>
                <th className="py-2.5 px-3">Verification</th>
                <th className="py-2.5 px-3 text-right">Confirmed Orders</th>
                <th className="py-2.5 px-3 text-right">Smoothed On-Time</th>
                <th className="py-2.5 px-3 text-right">Smoothed Correct</th>
                <th className="py-2.5 px-3 text-right">Disputed</th>
              </tr>
            </thead>
            <tbody className="divide-y divide-[#EAE3D7]">
              {rankedSuppliers.map((r) => (
                <tr key={r.supplier.id}>
                  <td className="py-2.5 px-3 font-medium text-[#30342F]">
                    {r.supplier.name}
                    {r.hasLimitedEvidence && (
                      <span className="ml-1.5 text-[#854532] font-normal">(New)</span>
                    )}
                  </td>
                  <td className="py-2.5 px-3 text-[#5A6056]">
                    DL: {r.supplier.drugLicenceStatus} · GST: {r.supplier.gstStatus}
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {r.confirmedOrdersCount} orders
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#315B4B] font-medium">
                    {r.smoothedOnTimeRate}%{' '}
                    <span className="text-[#5A6056] font-normal">({r.rawOnTimePercent}%)</span>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[#315B4B] font-medium">
                    {r.smoothedCorrectRate}%{' '}
                    <span className="text-[#5A6056] font-normal">({r.rawCorrectPercent}%)</span>
                  </td>
                  <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                    {r.disputedOrdersCount}
                  </td>
                </tr>
              ))}
            </tbody>
          </table>
        </div>
      </section>
    </div>
  );
};
