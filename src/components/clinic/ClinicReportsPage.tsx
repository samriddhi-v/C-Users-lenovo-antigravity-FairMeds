import React, { useMemo } from 'react';
import { BarChart3, Download } from 'lucide-react';
import type { UseClinicStoreResult } from '../../hooks/useClinicStore';
import type { Language } from '../../types/fairmeds';
import {
  CLINIC_CATEGORY_LABELS,
  CLINIC_ORDER_STATUS_LABELS,
  CLINIC_REQ_STATUS_LABELS,
  CLINIC_STOCK_ACTION_LABELS,
  classifyBatchExpiry,
  downloadCsv,
  estimateBatchValue,
  formatInr,
  isMedicineLowStock,
  isMedicineOutOfStock,
} from '../../lib/clinicUtils';
import {
  CLINIC_BTN_SECONDARY,
  CLINIC_CARD,
  CLINIC_SECTION_HEADING,
  CLINIC_TABLE_TD,
  CLINIC_TABLE_TH,
} from './clinicUi';

interface ClinicReportsPageProps {
  lang: Language;
  clinic: UseClinicStoreResult;
}

interface BarDatum {
  label: string;
  value: number;
  color: string;
}

const HorizontalBarChart: React.FC<{
  title: string;
  data: BarDatum[];
  emptyLabel: string;
}> = ({ title, data, emptyLabel }) => {
  const max = Math.max(1, ...data.map((d) => d.value));
  const total = data.reduce((s, d) => s + d.value, 0);
  if (total === 0) {
    return <p className="text-sm text-[var(--fm-muted)] py-6 text-center">{emptyLabel}</p>;
  }
  const summary = `${title}: ${data.map((d) => `${d.label} ${d.value}`).join(', ')}`;
  return (
    <div className="space-y-3" role="img" aria-label={summary}>
      {data.map((d) => {
        const pct = Math.max(0, Math.round((d.value / max) * 100));
        return (
          <div key={d.label} className="space-y-1">
            <div className="flex items-center justify-between gap-3 text-xs">
              <span className="text-[var(--fm-text-soft)] truncate min-w-0">{d.label}</span>
              <span className="font-semibold tabular-nums text-[var(--fm-text)] shrink-0">{d.value}</span>
            </div>
            <div className="h-2.5 rounded-full bg-[var(--fm-chart-track)] overflow-hidden">
              <div
                className="h-full rounded-full transition-all duration-300"
                style={{ width: `${pct}%`, backgroundColor: d.color }}
              />
            </div>
          </div>
        );
      })}
    </div>
  );
};

export const ClinicReportsPage: React.FC<ClinicReportsPageProps> = ({ lang, clinic }) => {
  const hi = lang === 'hi';
  const expiryWindow = clinic.clinicProfile?.expiryAlertDays || 90;
  const lowThreshold = clinic.clinicProfile?.lowStockDefault || 10;
  const canExport = clinic.isOwner || clinic.hasPermission('export_reports');

  const analytics = useMemo(() => {
    const healthy = clinic.medicines.filter(
      (m) => !isMedicineOutOfStock(m) && !isMedicineLowStock(m, lowThreshold)
    ).length;
    const low = clinic.medicines.filter((m) => isMedicineLowStock(m, lowThreshold)).length;
    const out = clinic.medicines.filter((m) => isMedicineOutOfStock(m)).length;

    const expCounts = { expired: 0, expiring_soon: 0, quarantined: 0, safe: 0 };
    const expValues = { expired: 0, expiring_soon: 0, quarantined: 0, safe: 0 };
    for (const b of clinic.batches) {
      const bucket = classifyBatchExpiry(b, expiryWindow);
      if (bucket in expCounts) {
        const k = bucket as keyof typeof expCounts;
        expCounts[k] += 1;
        expValues[k] += estimateBatchValue(b);
      }
    }

    const moveCounts = new Map<string, number>();
    for (const l of clinic.stockLogs) {
      moveCounts.set(l.actionType, (moveCounts.get(l.actionType) ?? 0) + Math.abs(l.deltaQty));
    }

    const reqCounts = new Map<string, number>();
    for (const r of clinic.requirements) {
      reqCounts.set(r.status, (reqCounts.get(r.status) ?? 0) + 1);
    }

    const totalPoSpend = clinic.supplierOrders
      .filter((o) => o.status !== 'cancelled')
      .reduce((s, o) => s + (o.totalAmount ?? 0), 0);

    const totalUnits = clinic.medicines.reduce((s, m) => s + Math.max(0, m.currentQty), 0);

    return {
      healthy,
      low,
      out,
      expCounts,
      expValues,
      moveCounts,
      reqCounts,
      totalPoSpend,
      totalUnits,
    };
  }, [clinic.medicines, clinic.batches, clinic.stockLogs, clinic.requirements, clinic.supplierOrders, expiryWindow, lowThreshold]);

  const exportInventory = () => {
    downloadCsv(
      'clinic-inventory.csv',
      ['Brand', 'Composition', 'Strength', 'Form', 'Unit', 'Category', 'Formulary', 'Qty', 'Min Par', 'Rack', 'Ref MRP'],
      clinic.medicines.map((m) => [
        m.brandName,
        m.composition,
        m.strength,
        m.dosageForm,
        m.unit,
        m.category,
        m.formularyStatus,
        m.currentQty,
        m.minParLevel,
        m.rackLocation || '',
        m.referenceMrp ?? '',
      ])
    );
  };

  const exportMovements = () => {
    downloadCsv(
      'clinic-stock-movements.csv',
      ['Date', 'Medicine', 'Batch', 'Action', 'Delta Qty', 'Qty After', 'Department', 'Performed By', 'Reason'],
      clinic.stockLogs.map((l) => [
        typeof l.createdAt === 'string' ? l.createdAt : '',
        l.brandName,
        l.batchNumber,
        l.actionType,
        l.deltaQty,
        l.quantityAfter ?? '',
        l.department || '',
        l.performedByName,
        l.reason,
      ])
    );
  };

  const exportExpiry = () => {
    downloadCsv(
      'clinic-expiry-exposure.csv',
      ['Medicine', 'Batch', 'Expiry Date', 'Qty', 'Bucket', 'Unit Cost', 'Est Value', 'Status'],
      clinic.batches.map((b) => [
        b.brandName,
        b.batchNumber,
        b.expiryDate,
        b.quantity,
        classifyBatchExpiry(b, expiryWindow),
        b.unitCost ?? '',
        estimateBatchValue(b),
        b.status,
      ])
    );
  };

  const exportOrders = () => {
    downloadCsv(
      'clinic-supplier-orders.csv',
      ['PO Number', 'Supplier', 'Status', 'Ordered Qty', 'Received Qty', 'Total Amount', 'Invoice'],
      clinic.supplierOrders.map((o) => [
        o.orderNumber,
        o.supplierName,
        o.status,
        o.totalOrderedQty,
        o.totalReceivedQty,
        o.totalAmount ?? '',
        o.invoiceNumber || '',
      ])
    );
  };

  const exportRequirements = () => {
    downloadCsv(
      'clinic-requirements.csv',
      ['Medicine', 'Department', 'Requested Qty', 'Approved Qty', 'Fulfilled Qty', 'Urgency', 'Status', 'Requested By'],
      clinic.requirements.map((r) => [
        r.medicineName,
        r.department,
        r.requestedQty,
        r.approvedQty ?? '',
        r.fulfilledQty ?? '',
        r.urgency,
        r.status,
        r.requestedByName,
      ])
    );
  };

  const stockHealthBars: BarDatum[] = [
    { label: hi ? 'पर्याप्त स्टॉक' : 'Healthy stock', value: analytics.healthy, color: 'var(--fm-chart-healthy)' },
    { label: hi ? 'कम स्टॉक' : 'Low stock', value: analytics.low, color: 'var(--fm-chart-warn)' },
    { label: hi ? 'खत्म (0)' : 'Out of stock', value: analytics.out, color: 'var(--fm-chart-danger)' },
  ];

  const expiryBars: BarDatum[] = [
    { label: hi ? 'समाप्त' : 'Expired', value: analytics.expCounts.expired, color: 'var(--fm-chart-danger)' },
    { label: hi ? `${expiryWindow} दिन में समाप्त` : `Expiring ≤ ${expiryWindow}d`, value: analytics.expCounts.expiring_soon, color: 'var(--fm-chart-warn)' },
    { label: hi ? 'पृथक' : 'Quarantined', value: analytics.expCounts.quarantined, color: 'var(--fm-chart-axis)' },
    { label: hi ? 'सुरक्षित' : 'Safe', value: analytics.expCounts.safe, color: 'var(--fm-chart-healthy)' },
  ];

  const movementBars: BarDatum[] = Array.from(analytics.moveCounts.entries()).map(([k, v]) => ({
    label: CLINIC_STOCK_ACTION_LABELS[k as keyof typeof CLINIC_STOCK_ACTION_LABELS]?.[lang] || k,
    value: v,
    color:
      k === 'receive' || k === 'transfer_in'
        ? 'var(--fm-chart-healthy)'
        : k === 'dispense'
        ? 'var(--fm-chart-secondary)'
        : 'var(--fm-chart-danger)',
  }));

  const reqBars: BarDatum[] = Array.from(analytics.reqCounts.entries()).map(([k, v]) => ({
    label: CLINIC_REQ_STATUS_LABELS[k as keyof typeof CLINIC_REQ_STATUS_LABELS]?.[lang] || k,
    value: v,
    color:
      k === 'fulfilled'
        ? 'var(--fm-chart-healthy)'
        : k === 'approved'
        ? 'var(--fm-chart-secondary)'
        : k === 'cancelled'
        ? 'var(--fm-chart-danger)'
        : 'var(--fm-chart-warn)',
  }));

  const emptyText = hi ? 'चार्ट के लिए अभी पर्याप्त डेटा नहीं है।' : 'No records recorded yet.';

  return (
    <div className="space-y-6 fm-enter">
      <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className={`${CLINIC_SECTION_HEADING} break-words`}>
            {hi ? 'क्लिनिक रिपोर्ट व निर्यात' : 'Reports & exports'}
          </h1>
          <p className="text-sm text-[var(--fm-muted)] mt-1">
            {hi
              ? 'सभी आंकड़े सीधे आपके लाइव Firestore रिकॉर्ड से गणना किए गए हैं।'
              : 'Every chart and summary is computed directly from your live Clinic records.'}
          </p>
        </div>
      </div>

      {/* KPI overview */}
      <div className="grid grid-cols-2 lg:grid-cols-4 gap-3.5">
        <div className={`${CLINIC_CARD} p-4`}>
          <p className="text-xs text-[var(--fm-muted)]">{hi ? 'कुल यूनिट स्टॉक' : 'Total stock units'}</p>
          <p className="font-display text-2xl font-semibold tabular-nums mt-1">{analytics.totalUnits}</p>
        </div>
        <div className={`${CLINIC_CARD} p-4`}>
          <p className="text-xs text-[var(--fm-muted)]">{hi ? 'एक्सपायरी जोखिम मूल्य' : 'At-risk batch value'}</p>
          <p className="font-display text-2xl font-semibold tabular-nums mt-1 break-words">
            {formatInr(analytics.expValues.expired + analytics.expValues.expiring_soon)}
          </p>
        </div>
        <div className={`${CLINIC_CARD} p-4`}>
          <p className="text-xs text-[var(--fm-muted)]">{hi ? 'कुल स्टॉक मूवमेंट' : 'Logged movements'}</p>
          <p className="font-display text-2xl font-semibold tabular-nums mt-1">{clinic.stockLogs.length}</p>
        </div>
        <div className={`${CLINIC_CARD} p-4`}>
          <p className="text-xs text-[var(--fm-muted)]">{hi ? 'कुल खरीद मूल्य' : 'PO value (active)'}</p>
          <p className="font-display text-2xl font-semibold tabular-nums mt-1 break-words">
            {analytics.totalPoSpend > 0 ? formatInr(analytics.totalPoSpend) : '—'}
          </p>
        </div>
      </div>

      {/* Export Bar */}
      {canExport && (
        <section className={`${CLINIC_CARD} p-4 space-y-2.5`}>
          <p className="text-xs font-semibold uppercase tracking-wider text-[var(--fm-muted)]">
            {hi ? 'CSV निर्यात' : 'Export CSV reports'}
          </p>
          <div className="flex flex-wrap gap-2">
            <button type="button" onClick={exportInventory} className={`${CLINIC_BTN_SECONDARY} min-h-[36px] text-xs`}>
              <Download className="w-3.5 h-3.5" /> {hi ? 'इन्वेंटरी' : 'Inventory'}
            </button>
            <button type="button" onClick={exportMovements} className={`${CLINIC_BTN_SECONDARY} min-h-[36px] text-xs`}>
              <Download className="w-3.5 h-3.5" /> {hi ? 'स्टॉक मूवमेंट' : 'Stock movements'}
            </button>
            <button type="button" onClick={exportExpiry} className={`${CLINIC_BTN_SECONDARY} min-h-[36px] text-xs`}>
              <Download className="w-3.5 h-3.5" /> {hi ? 'एक्सपायरी जोखिम' : 'Expiry exposure'}
            </button>
            <button type="button" onClick={exportOrders} className={`${CLINIC_BTN_SECONDARY} min-h-[36px] text-xs`}>
              <Download className="w-3.5 h-3.5" /> {hi ? 'ऑर्डर इतिहास' : 'Supplier orders'}
            </button>
            <button type="button" onClick={exportRequirements} className={`${CLINIC_BTN_SECONDARY} min-h-[36px] text-xs`}>
              <Download className="w-3.5 h-3.5" /> {hi ? 'माँग स्थिति' : 'Requirements'}
            </button>
          </div>
        </section>
      )}

      {/* 2x2 Visual Charts */}
      <div className="grid grid-cols-1 lg:grid-cols-2 gap-5">
        <section className={`${CLINIC_CARD} p-5 space-y-3`}>
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[var(--fm-chart-healthy)]" />
            <h2 className="font-display text-base font-semibold">{hi ? 'स्टॉक स्वास्थ्य' : 'Inventory health'}</h2>
          </div>
          <HorizontalBarChart
            title={hi ? 'स्टॉक स्वास्थ्य' : 'Inventory health'}
            data={stockHealthBars}
            emptyLabel={emptyText}
          />
        </section>

        <section className={`${CLINIC_CARD} p-5 space-y-3`}>
          <div className="flex items-center gap-2">
            <BarChart3 className="w-4 h-4 text-[var(--fm-chart-warn)]" />
            <h2 className="font-display text-base font-semibold">{hi ? 'एक्सपायरी वितरण (बैच)' : 'Expiry exposure (batches)'}</h2>
          </div>
          <HorizontalBarChart
            title={hi ? 'एक्सपायरी वितरण' : 'Expiry exposure'}
            data={expiryBars}
            emptyLabel={emptyText}
          />
        </section>

        <section className={`${CLINIC_CARD} p-5 space-y-3`}>
          <h2 className="font-display text-base font-semibold">{hi ? 'स्टॉक मूवमेंट (यूनिट)' : 'Stock movement volume (units)'}</h2>
          <HorizontalBarChart
            title={hi ? 'स्टॉक मूवमेंट' : 'Stock movement volume'}
            data={movementBars}
            emptyLabel={emptyText}
          />
        </section>

        <section className={`${CLINIC_CARD} p-5 space-y-3`}>
          <h2 className="font-display text-base font-semibold">{hi ? 'आवश्यकता पूर्ति स्थिति' : 'Requirement fulfilment'}</h2>
          <HorizontalBarChart
            title={hi ? 'आवश्यकता पूर्ति स्थिति' : 'Requirement fulfilment'}
            data={reqBars}
            emptyLabel={emptyText}
          />
        </section>
      </div>

      {/* Category summary table */}
      <section className={`${CLINIC_CARD} overflow-hidden`}>
        <div className="p-4 border-b border-[var(--fm-border)]">
          <h2 className="font-display text-base font-semibold">{hi ? 'श्रेणी अनुसार इन्वेंटरी' : 'Inventory by category'}</h2>
        </div>
        {clinic.medicines.length === 0 ? (
          <p className="text-sm text-[var(--fm-muted)] py-8 text-center">{emptyText}</p>
        ) : (
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-[var(--fm-surface-alt)]">
                  <th className={CLINIC_TABLE_TH}>{hi ? 'श्रेणी' : 'Category'}</th>
                  <th className={CLINIC_TABLE_TH}>{hi ? 'दवाइयाँ' : 'Medicines'}</th>
                  <th className={CLINIC_TABLE_TH}>{hi ? 'कुल यूनिट' : 'Units'}</th>
                </tr>
              </thead>
              <tbody>
                {Object.entries(
                  clinic.medicines.reduce<Record<string, { count: number; qty: number }>>((acc, m) => {
                    if (!acc[m.category]) acc[m.category] = { count: 0, qty: 0 };
                    acc[m.category].count += 1;
                    acc[m.category].qty += m.currentQty;
                    return acc;
                  }, {})
                ).map(([cat, stats]) => (
                  <tr key={cat} className="hover:bg-[var(--fm-hover)] transition-colors">
                    <td className={CLINIC_TABLE_TD}>
                      {CLINIC_CATEGORY_LABELS[cat as keyof typeof CLINIC_CATEGORY_LABELS]?.[lang] || cat}
                    </td>
                    <td className={`${CLINIC_TABLE_TD} tabular-nums`}>{stats.count}</td>
                    <td className={`${CLINIC_TABLE_TD} tabular-nums font-semibold`}>{stats.qty}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        )}
      </section>

      {/* Procurement order history table */}
      {clinic.supplierOrders.length > 0 && (
        <section className={`${CLINIC_CARD} overflow-hidden`}>
          <div className="p-4 border-b border-[var(--fm-border)] flex flex-wrap items-center justify-between gap-2">
            <h2 className="font-display text-base font-semibold">{hi ? 'हाल के आपूर्तिकर्ता ऑर्डर' : 'Procurement order summary'}</h2>
            <span className="text-xs text-[var(--fm-muted)] tabular-nums">
              {clinic.supplierOrders.length > 15
                ? hi
                  ? `कुल ${clinic.supplierOrders.length} में से पहले 15 ऑर्डर — सभी के लिए CSV निर्यात करें`
                  : `Showing first 15 of ${clinic.supplierOrders.length} orders — export CSV for all`
                : hi
                ? `कुल ${clinic.supplierOrders.length} ऑर्डर`
                : `${clinic.supplierOrders.length} order(s)`}
            </span>
          </div>
          <div className="overflow-x-auto">
            <table className="w-full border-collapse">
              <thead>
                <tr className="bg-[var(--fm-surface-alt)]">
                  <th className={CLINIC_TABLE_TH}>{hi ? 'पीओ नंबर' : 'PO #'}</th>
                  <th className={CLINIC_TABLE_TH}>{hi ? 'आपूर्तिकर्ता' : 'Supplier'}</th>
                  <th className={CLINIC_TABLE_TH}>{hi ? 'प्राप्त / ऑर्डर' : 'Received / Ordered'}</th>
                  <th className={CLINIC_TABLE_TH}>{hi ? 'राशि' : 'Amount'}</th>
                  <th className={CLINIC_TABLE_TH}>{hi ? 'स्थिति' : 'Status'}</th>
                </tr>
              </thead>
              <tbody>
                {clinic.supplierOrders.slice(0, 15).map((o) => (
                  <tr key={o.id} className="hover:bg-[var(--fm-hover)] transition-colors">
                    <td className={`${CLINIC_TABLE_TD} font-mono text-xs`}>{o.orderNumber}</td>
                    <td className={CLINIC_TABLE_TD}>{o.supplierName}</td>
                    <td className={`${CLINIC_TABLE_TD} tabular-nums`}>
                      {o.totalReceivedQty} / {o.totalOrderedQty}
                    </td>
                    <td className={`${CLINIC_TABLE_TD} tabular-nums`}>{formatInr(o.totalAmount)}</td>
                    <td className={CLINIC_TABLE_TD}>{CLINIC_ORDER_STATUS_LABELS[o.status][lang]}</td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
