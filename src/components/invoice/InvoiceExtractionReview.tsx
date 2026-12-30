import React, { useMemo } from 'react';
import {
  AlertTriangle,
  Barcode,
  CheckCircle2,
  Eye,
  EyeOff,
  FileWarning,
  ShieldCheck,
  Trash2,
} from 'lucide-react';
import type { InvoiceRecord, MedicineBatch } from '../../types/fairmeds';
import type {
  CatalogueMatchCandidate,
  ExtractionConfidenceLevel,
  InvoiceExtractionResult,
  InvoiceHeader,
  InvoiceLineItem,
} from '../../lib/extractionTypes';
import {
  checkDuplicateBatches,
  matchInvoiceItemToCatalogue,
  MAX_INVOICE_TOTAL_TOLERANCE_INR,
  MAX_INVOICE_TOTAL_TOLERANCE_PCT,
  MAX_MRP_DIFF_TOLERANCE_INR,
} from '../../lib/extractionValidation';

interface InvoiceExtractionReviewProps {
  extraction: InvoiceExtractionResult;
  invoicePreviewUrl: string | null;
  invoiceFileName: string;
  existingInvoices: InvoiceRecord[];
  existingBatches: MedicineBatch[];
  busy: boolean;
  onChange: (next: InvoiceExtractionResult) => void;
  onDiscard: () => void;
  onApprove: (includedItems: InvoiceLineItem[]) => void;
}

function confidenceStyle(level: ExtractionConfidenceLevel): string {
  switch (level) {
    case 'high':
      return 'bg-[var(--fm-success-bg)] border-[var(--fm-success-border)] text-[var(--fm-success-fg)]';
    case 'medium':
      return 'bg-[var(--fm-info-bg)] border-[var(--fm-info-border)] text-[var(--fm-info-fg)]';
    case 'low':
      return 'bg-[var(--fm-warn-bg)] border-[var(--fm-warn-border)] text-[var(--fm-warn-fg)]';
    default:
      return 'bg-[var(--fm-surface-alt)] border-[var(--fm-border)] text-[var(--fm-muted)]';
  }
}

function matchStatusLabel(status: InvoiceLineItem['catalogueMatch']['status']): string {
  switch (status) {
    case 'exact_match':
      return 'Exact match';
    case 'probable_match':
      return 'Probable match';
    case 'ambiguous':
      return 'Ambiguous — select SKU';
    case 'needs_review':
      return 'Needs review';
    case 'confirmed':
      return 'Confirmed';
    default:
      return 'Unmatched';
  }
}

function matchStatusStyle(status: InvoiceLineItem['catalogueMatch']['status']): string {
  switch (status) {
    case 'exact_match':
    case 'confirmed':
      return 'bg-[var(--fm-success-bg)] border-[var(--fm-success-border)] text-[var(--fm-success-fg)]';
    case 'probable_match':
      return 'bg-[var(--fm-info-bg)] border-[var(--fm-info-border)] text-[var(--fm-info-fg)]';
    case 'ambiguous':
    case 'needs_review':
      return 'bg-[var(--fm-danger-bg)] border-[var(--fm-danger-border)] text-[var(--fm-danger-fg)]';
    default:
      return 'bg-[var(--fm-warn-bg)] border-[var(--fm-warn-border)] text-[var(--fm-warn-fg)]';
  }
}

export const InvoiceExtractionReview: React.FC<InvoiceExtractionReviewProps> = ({
  extraction,
  invoicePreviewUrl,
  invoiceFileName,
  existingInvoices,
  existingBatches,
  busy,
  onChange,
  onDiscard,
  onApprove,
}) => {
  const [showImagePreview, setShowImagePreview] = React.useState(true);

  const updateHeader = (patch: Partial<InvoiceHeader>) => {
    onChange({
      ...extraction,
      header: { ...extraction.header, ...patch },
    });
  };

  const updateItem = (idx: number, patch: Partial<InvoiceLineItem>, rerunMatch = false) => {
    const nextItems = [...extraction.items];
    const merged: InvoiceLineItem = { ...nextItems[idx], ...patch };
    if (rerunMatch) {
      merged.catalogueMatch = matchInvoiceItemToCatalogue({
        brandName: merged.brandName,
        composition: merged.genericComposition,
        strength: merged.strength,
        dosageForm: merged.dosageForm,
        printedBarcode: merged.printedBarcode,
      });
      merged.status = merged.catalogueMatch.status;
    }
    nextItems[idx] = merged;
    onChange({ ...extraction, items: nextItems });
  };

  const applyCandidate = (idx: number, candidate: CatalogueMatchCandidate) => {
    const current = extraction.items[idx];
    const nextItems = [...extraction.items];
    nextItems[idx] = {
      ...current,
      brandName: candidate.brandName,
      genericComposition: candidate.composition,
      strength: candidate.strength,
      dosageForm: candidate.dosageForm,
      packSize: current.packSize || candidate.packSize,
      manufacturer: candidate.manufacturer,
      mrp: current.mrp !== null && current.mrp > 0 ? current.mrp : candidate.mrp,
      catalogueMatch: {
        ...current.catalogueMatch,
        status: 'confirmed',
        method: 'manual',
        catalogueId: candidate.catalogueId,
        matchedEntry: candidate,
        barcodeAiConflict: false,
        releaseProfileMismatch: false,
        note: `Confirmed by pharmacist against reference catalogue (${candidate.catalogueId}).`,
      },
      status: 'confirmed',
    };
    onChange({ ...extraction, items: nextItems });
  };

  const removeItem = (idx: number) => {
    onChange({
      ...extraction,
      items: extraction.items.filter((_, i) => i !== idx),
    });
  };

  const analysis = useMemo(() => {
    const invNo = (extraction.header.invoiceNumber || '').trim().toLowerCase();
    const isDuplicateInvoice =
      invNo.length > 0 &&
      existingInvoices.some((i) => i.invoiceNumber.trim().toLowerCase() === invNo);

    const batchConflicts = checkDuplicateBatches(extraction.items, existingBatches);

    const rowChecks = extraction.items.map((it, idx) => {
      const missing: string[] = [];
      if (!it.excluded) {
        if (!it.brandName.trim()) missing.push('brandName');
        if (!it.batchNumber || !it.batchNumber.trim()) missing.push('batchNumber');
        if (!it.expiryDate || !it.expiryDate.trim()) missing.push('expiryDate');
        if (it.quantity === null || it.quantity <= 0) missing.push('quantity');
        if (it.purchasePrice === null || it.purchasePrice <= 0) missing.push('purchasePrice');
      }
      const conflicts = batchConflicts.filter((c) => c.lineIndex === idx);
      const mrpMismatch =
        it.catalogueMatch.matchedEntry &&
        it.mrp !== null &&
        it.mrp > 0 &&
        Math.abs(it.catalogueMatch.matchedEntry.mrp - it.mrp) > MAX_MRP_DIFF_TOLERANCE_INR;
      const rateExceedsMrp =
        it.mrp !== null && it.purchasePrice !== null && it.mrp > 0 && it.purchasePrice > it.mrp;
      const unresolvedBarcodeConflict = !it.excluded && it.catalogueMatch.barcodeAiConflict;
      const uncertain = new Set(it.uncertainFields || []);
      return {
        missing,
        conflicts,
        mrpMismatch,
        rateExceedsMrp,
        unresolvedBarcodeConflict,
        uncertain,
      };
    });

    const includedItems = extraction.items.filter((it) => !it.excluded);

    let computedSum = 0;
    let hasComputedSum = false;
    for (const it of includedItems) {
      if (it.lineTotal !== null && it.lineTotal >= 0) {
        computedSum += it.lineTotal;
        hasComputedSum = true;
      } else if (it.quantity !== null && it.purchasePrice !== null && it.quantity > 0 && it.purchasePrice > 0) {
        computedSum += it.quantity * it.purchasePrice;
        hasComputedSum = true;
      }
    }
    const taxParts = [extraction.header.cgst, extraction.header.sgst, extraction.header.igst].filter(
      (v): v is number => v !== null && v >= 0
    );
    const taxSum = taxParts.length > 0 ? taxParts.reduce((a, b) => a + b, 0) : 0;
    const headerTotal = extraction.header.totalAmount;

    let totalMismatchDiff: number | null = null;
    if (hasComputedSum && headerTotal !== null && headerTotal > 0) {
      const compare =
        taxSum > 0 && Math.abs(computedSum + taxSum - headerTotal) < Math.abs(computedSum - headerTotal)
          ? computedSum + taxSum
          : computedSum;
      const diff = Math.abs(compare - headerTotal);
      const tol = Math.max(MAX_INVOICE_TOTAL_TOLERANCE_INR, headerTotal * MAX_INVOICE_TOTAL_TOLERANCE_PCT);
      if (diff > tol) totalMismatchDiff = Number(diff.toFixed(2));
    }

    const hasBlockingMissing = rowChecks.some((r) => r.missing.length > 0);
    const hasBarcodeConflict = rowChecks.some((r) => r.unresolvedBarcodeConflict);
    const canApprove =
      includedItems.length > 0 && !hasBlockingMissing && !hasBarcodeConflict;

    return {
      isDuplicateInvoice,
      rowChecks,
      includedItems,
      computedSum: hasComputedSum ? Number(computedSum.toFixed(2)) : null,
      taxSum: taxParts.length > 0 ? Number(taxSum.toFixed(2)) : null,
      totalMismatchDiff,
      hasBlockingMissing,
      hasBarcodeConflict,
      canApprove,
    };
  }, [extraction, existingInvoices, existingBatches]);

  const warnInput = (active: boolean) =>
    active
      ? 'border-[var(--fm-warn-border)] bg-[var(--fm-warn-bg)] text-[var(--fm-heading)]'
      : 'border-[var(--fm-border-strong)] bg-[var(--fm-input-bg)] text-[var(--fm-heading)]';

  return (
    <section className="rounded-2xl border-2 border-[var(--fm-info-border)] bg-[var(--fm-surface)] shadow-[var(--fm-shadow)] p-4 sm:p-6 space-y-5">
      {/* Header & Action Bar */}
      <div className="flex flex-col lg:flex-row lg:items-start justify-between gap-3 pb-4 border-b border-[var(--fm-border)]">
        <div className="space-y-1.5">
          <div className="flex flex-wrap items-center gap-2">
            <h3 className="text-base font-semibold text-[var(--fm-heading)]">
              Review & Correct Extracted Invoice
            </h3>
            <span
              className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${
                extraction.isDemoExtraction
                  ? 'bg-[var(--fm-warn-bg)] border-[var(--fm-warn-border)] text-[var(--fm-warn-fg)]'
                  : 'bg-[var(--fm-success-bg)] border-[var(--fm-success-border)] text-[var(--fm-success-fg)]'
              }`}
            >
              {extraction.isDemoExtraction
                ? 'Demo Sample (not live AI)'
                : `Live AI Extraction${extraction.modelUsed ? ` · ${extraction.modelUsed}` : ''}`}
            </span>
            <span
              className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${confidenceStyle(
                extraction.confidence.level
              )}`}
            >
              Confidence: {extraction.confidence.level}
              {extraction.confidence.score !== null
                ? ` (${Math.round(extraction.confidence.score * 100)}%)`
                : ''}
            </span>
          </div>
          <p className="text-xs text-[var(--fm-text-soft)]">
            No stock is created until you click <strong>Approve &amp; Update Stock</strong>.
            Confidence labels are advisory — verify every batch, expiry, unit/pack, and rate directly against the bill.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2 shrink-0">
          {invoicePreviewUrl && (
            <button
              type="button"
              onClick={() => setShowImagePreview((p) => !p)}
              className="fm-focus min-h-[40px] px-3 py-1.5 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)] hover:bg-[var(--fm-hover)] text-xs font-semibold text-[var(--fm-heading)] inline-flex items-center gap-1.5 cursor-pointer"
            >
              {showImagePreview ? <EyeOff className="w-3.5 h-3.5" /> : <Eye className="w-3.5 h-3.5" />}
              <span>{showImagePreview ? 'Hide bill' : 'View bill'}</span>
            </button>
          )}
          <button
            type="button"
            onClick={onDiscard}
            disabled={busy}
            className="fm-focus min-h-[40px] px-3 py-1.5 rounded-lg border border-[var(--fm-border)] bg-[var(--fm-surface-alt)] hover:bg-[var(--fm-hover)] text-xs font-medium text-[var(--fm-text)] cursor-pointer disabled:opacity-50"
          >
            Discard Draft
          </button>
          <button
            type="button"
            disabled={busy || !analysis.canApprove}
            onClick={() => onApprove(analysis.includedItems)}
            className="fm-focus min-h-[42px] px-5 py-2 fm-btn-primary text-xs sm:text-sm font-semibold rounded-lg whitespace-nowrap disabled:opacity-50 cursor-pointer inline-flex items-center gap-1.5"
          >
            <ShieldCheck className="w-4 h-4" />
            <span>
              {busy
                ? 'Saving...'
                : `Approve & Update Stock (${analysis.includedItems.length})`}
            </span>
          </button>
        </div>
      </div>

      {/* Optional Original Invoice Image Preview (Session memory only) */}
      {invoicePreviewUrl && showImagePreview && (
        <div className="rounded-xl border border-[var(--fm-border)] bg-[var(--fm-surface-2)] p-3 flex flex-col sm:flex-row items-center gap-3">
          <img
            src={invoicePreviewUrl}
            alt="Original invoice reference preview"
            className="max-h-44 w-auto rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] object-contain"
          />
          <div className="text-xs text-[var(--fm-text-soft)] space-y-1">
            <p className="font-semibold text-[var(--fm-heading)]">
              Original invoice reference: {invoiceFileName || 'Captured photo'}
            </p>
            <p>Kept in session memory only for side-by-side verification — never saved to browser storage.</p>
          </div>
        </div>
      )}

      {/* Document-Level Alerts */}
      <div className="space-y-2">
        {analysis.isDuplicateInvoice && (
          <div className="bg-[var(--fm-danger-bg)] border border-[var(--fm-danger-border)] text-[var(--fm-danger-fg)] px-3.5 py-2.5 rounded-lg text-xs flex items-center gap-2 font-semibold">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Duplicate Invoice Warning: Invoice #{extraction.header.invoiceNumber} is already recorded in your invoice history.
            </span>
          </div>
        )}
        {analysis.hasBarcodeConflict && (
          <div className="bg-[var(--fm-danger-bg)] border border-[var(--fm-danger-border)] text-[var(--fm-danger-fg)] px-3.5 py-2.5 rounded-lg text-xs flex items-center gap-2 font-semibold">
            <Barcode className="w-4 h-4 shrink-0" />
            <span>
              Barcode vs AI Conflict detected on one or more lines. Select the verified SKU or exclude that line before approving.
            </span>
          </div>
        )}
        {analysis.totalMismatchDiff !== null && (
          <div className="bg-[var(--fm-warn-bg)] border border-[var(--fm-warn-border)] text-[var(--fm-warn-fg)] px-3.5 py-2.5 rounded-lg text-xs flex items-center gap-2 font-medium">
            <FileWarning className="w-4 h-4 shrink-0" />
            <span>
              Invoice Total Mismatch: Header total ₹{(extraction.header.totalAmount ?? 0).toFixed(2)} differs from line sum ₹
              {(analysis.computedSum ?? 0).toFixed(2)}
              {analysis.taxSum !== null ? ` (+ ₹${analysis.taxSum.toFixed(2)} tax)` : ''} by ₹{analysis.totalMismatchDiff.toFixed(2)}.
            </span>
          </div>
        )}
        {analysis.hasBlockingMissing && (
          <div className="bg-[var(--fm-warn-bg)] border border-[var(--fm-warn-border)] text-[var(--fm-warn-fg)] px-3.5 py-2.5 rounded-lg text-xs flex items-center gap-2 font-medium">
            <AlertTriangle className="w-4 h-4 shrink-0" />
            <span>
              Some included lines are missing required fields (Brand, Batch No, Expiry Date, Qty, or Purchase Rate). Complete them or exclude those lines to approve valid lines.
            </span>
          </div>
        )}
        {!analysis.isDuplicateInvoice &&
          !analysis.hasBarcodeConflict &&
          !analysis.hasBlockingMissing &&
          analysis.totalMismatchDiff === null &&
          analysis.includedItems.length > 0 && (
            <div className="bg-[var(--fm-success-bg)] border border-[var(--fm-success-border)] text-[var(--fm-success-fg)] px-3.5 py-2.5 rounded-lg text-xs flex items-center gap-2 font-medium">
              <CheckCircle2 className="w-4 h-4 shrink-0" />
              <span>All included lines pass required field checks. Confirm pack/units and approve to update stock.</span>
            </div>
          )}
      </div>

      {/* Editable Invoice Header */}
      <div className="rounded-xl border border-[var(--fm-border)] bg-[var(--fm-surface-2)] p-4 space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--fm-text-soft)]">
            Invoice Header &amp; Tax Totals (Editable)
          </h4>
          {extraction.notes && (
            <span className="text-[11px] text-[var(--fm-muted)] truncate max-w-[60%]">
              {extraction.notes}
            </span>
          )}
        </div>
        <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-4 gap-3 text-xs">
          <label className="block">
            <span className="font-medium text-[var(--fm-text-soft)]">Supplier Name</span>
            <input
              value={extraction.header.supplierName || ''}
              onChange={(e) => updateHeader({ supplierName: e.target.value || null })}
              placeholder="Not readable"
              className={`mt-1 w-full min-h-[36px] px-2.5 border rounded-lg ${warnInput(!extraction.header.supplierName)}`}
            />
          </label>
          <label className="block">
            <span className="font-medium text-[var(--fm-text-soft)]">Invoice No.</span>
            <input
              value={extraction.header.invoiceNumber || ''}
              onChange={(e) => updateHeader({ invoiceNumber: e.target.value || null })}
              placeholder="Not readable"
              className={`mt-1 w-full min-h-[36px] px-2.5 border rounded-lg font-mono ${warnInput(!extraction.header.invoiceNumber)}`}
            />
          </label>
          <label className="block">
            <span className="font-medium text-[var(--fm-text-soft)]">Invoice Date</span>
            <input
              value={extraction.header.invoiceDate || ''}
              onChange={(e) => updateHeader({ invoiceDate: e.target.value || null })}
              placeholder="YYYY-MM-DD"
              className="mt-1 w-full min-h-[36px] px-2.5 border border-[var(--fm-border-strong)] bg-[var(--fm-input-bg)] rounded-lg font-mono"
            />
          </label>
          <label className="block">
            <span className="font-medium text-[var(--fm-text-soft)]">PO / Ref No.</span>
            <input
              value={extraction.header.poReference || ''}
              onChange={(e) => updateHeader({ poReference: e.target.value || null })}
              placeholder="Optional"
              className="mt-1 w-full min-h-[36px] px-2.5 border border-[var(--fm-border-strong)] bg-[var(--fm-input-bg)] rounded-lg font-mono"
            />
          </label>
          <label className="block">
            <span className="font-medium text-[var(--fm-text-soft)]">Supplier GSTIN</span>
            <input
              value={extraction.header.supplierGstin || ''}
              onChange={(e) => updateHeader({ supplierGstin: e.target.value || null })}
              placeholder="Absent / unreadable"
              className="mt-1 w-full min-h-[36px] px-2.5 border border-[var(--fm-border-strong)] bg-[var(--fm-input-bg)] rounded-lg font-mono"
            />
          </label>
          <label className="block">
            <span className="font-medium text-[var(--fm-text-soft)]">Drug Licence No.</span>
            <input
              value={extraction.header.supplierDrugLicence || ''}
              onChange={(e) => updateHeader({ supplierDrugLicence: e.target.value || null })}
              placeholder="Absent / unreadable"
              className="mt-1 w-full min-h-[36px] px-2.5 border border-[var(--fm-border-strong)] bg-[var(--fm-input-bg)] rounded-lg font-mono"
            />
          </label>
          <label className="block">
            <span className="font-medium text-[var(--fm-text-soft)]">Tax (CGST / SGST / IGST ₹)</span>
            <div className="mt-1 grid grid-cols-3 gap-1.5">
              <input
                type="number"
                step="0.01"
                value={extraction.header.cgst ?? ''}
                onChange={(e) =>
                  updateHeader({ cgst: e.target.value === '' ? null : Number(e.target.value) })
                }
                placeholder="CGST"
                className="w-full min-h-[36px] px-2 border border-[var(--fm-border-strong)] bg-[var(--fm-input-bg)] rounded-lg font-mono tabular-nums"
              />
              <input
                type="number"
                step="0.01"
                value={extraction.header.sgst ?? ''}
                onChange={(e) =>
                  updateHeader({ sgst: e.target.value === '' ? null : Number(e.target.value) })
                }
                placeholder="SGST"
                className="w-full min-h-[36px] px-2 border border-[var(--fm-border-strong)] bg-[var(--fm-input-bg)] rounded-lg font-mono tabular-nums"
              />
              <input
                type="number"
                step="0.01"
                value={extraction.header.igst ?? ''}
                onChange={(e) =>
                  updateHeader({ igst: e.target.value === '' ? null : Number(e.target.value) })
                }
                placeholder="IGST"
                className="w-full min-h-[36px] px-2 border border-[var(--fm-border-strong)] bg-[var(--fm-input-bg)] rounded-lg font-mono tabular-nums"
              />
            </div>
          </label>
          <label className="block">
            <span className="font-medium text-[var(--fm-text-soft)]">
              Header Total (₹)
              {analysis.computedSum !== null && (
                <span className="ml-1 text-[10px] text-[var(--fm-muted)]">
                  · Lines: ₹{analysis.computedSum.toFixed(2)}
                </span>
              )}
            </span>
            <input
              type="number"
              step="0.01"
              value={extraction.header.totalAmount ?? ''}
              onChange={(e) =>
                updateHeader({ totalAmount: e.target.value === '' ? null : Number(e.target.value) })
              }
              placeholder="0.00"
              className={`mt-1 w-full min-h-[36px] px-2.5 border rounded-lg font-mono tabular-nums ${warnInput(
                analysis.totalMismatchDiff !== null
              )}`}
            />
          </label>
        </div>
      </div>

      {/* Line Items */}
      <div className="space-y-3">
        <div className="flex items-center justify-between gap-2">
          <h4 className="text-xs font-bold uppercase tracking-wider text-[var(--fm-text-soft)]">
            Extracted Line Items ({extraction.items.length} total · {analysis.includedItems.length} included)
          </h4>
          <span className="text-[11px] text-[var(--fm-muted)]">
            Quantities preserve billed pack/unit — never assumed to be tablets.
          </span>
        </div>

        {extraction.items.length === 0 ? (
          <div className="rounded-xl border border-dashed border-[var(--fm-border-strong)] p-6 text-center text-xs text-[var(--fm-muted)]">
            No line items remaining in this draft.
          </div>
        ) : (
          extraction.items.map((it, idx) => {
            const check = analysis.rowChecks[idx];
            return (
              <article
                key={it.lineId}
                className={`rounded-xl border p-4 space-y-3 transition-opacity ${
                  it.excluded
                    ? 'opacity-55 bg-[var(--fm-surface-alt)] border-[var(--fm-border)]'
                    : check.unresolvedBarcodeConflict || check.conflicts.some((c) => c.severity === 'error')
                    ? 'bg-[var(--fm-danger-bg)]/25 border-[var(--fm-danger-border)]'
                    : check.missing.length > 0
                    ? 'bg-[var(--fm-warn-bg)]/25 border-[var(--fm-warn-border)]'
                    : 'bg-[var(--fm-surface-2)] border-[var(--fm-border)]'
                }`}
              >
                {/* Row Header */}
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap items-center gap-2">
                    <label className="inline-flex items-center gap-1.5 text-xs font-semibold text-[var(--fm-heading)] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={!it.excluded}
                        onChange={(e) => updateItem(idx, { excluded: !e.target.checked })}
                        className="rounded accent-[var(--fm-accent)]"
                      />
                      <span>Line {idx + 1}</span>
                    </label>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${matchStatusStyle(
                        it.catalogueMatch.status
                      )}`}
                    >
                      {matchStatusLabel(it.catalogueMatch.status)}
                    </span>
                    <span
                      className={`px-2 py-0.5 rounded-md border text-[11px] font-medium ${confidenceStyle(
                        it.confidence.level
                      )}`}
                    >
                      {it.confidence.level} conf.
                    </span>
                    {it.catalogueMatch.catalogueId && (
                      <span className="font-mono text-[11px] text-[var(--fm-muted)]">
                        Cat ID: {it.catalogueMatch.catalogueId}
                      </span>
                    )}
                  </div>
                  <button
                    type="button"
                    onClick={() => removeItem(idx)}
                    aria-label={`Remove line ${idx + 1}`}
                    className="p-1.5 rounded-lg text-[var(--fm-danger-fg)] hover:bg-[var(--fm-danger-bg)] cursor-pointer"
                  >
                    <Trash2 className="w-4 h-4" />
                  </button>
                </div>

                {/* Raw Printed Name vs Normalized Editable Fields */}
                {it.rawPrintedName && it.rawPrintedName !== it.brandName && (
                  <p className="text-[11px] text-[var(--fm-muted)]">
                    Raw printed text: <span className="font-mono text-[var(--fm-text)]">{it.rawPrintedName}</span>
                  </p>
                )}

                <div className="grid grid-cols-1 sm:grid-cols-2 lg:grid-cols-6 gap-2.5 text-xs">
                  <label className="block lg:col-span-2">
                    <span className="font-medium text-[var(--fm-text-soft)]">Medicine Name *</span>
                    <input
                      value={it.brandName}
                      onChange={(e) => updateItem(idx, { brandName: e.target.value }, true)}
                      className={`mt-1 w-full min-h-[36px] px-2.5 border rounded-lg ${warnInput(
                        check.missing.includes('brandName') || check.uncertain.has('brandName')
                      )}`}
                    />
                  </label>
                  <label className="block lg:col-span-2">
                    <span className="font-medium text-[var(--fm-text-soft)]">Composition</span>
                    <input
                      value={it.genericComposition || ''}
                      onChange={(e) =>
                        updateItem(idx, { genericComposition: e.target.value || null }, true)
                      }
                      placeholder="Generic salt"
                      className="mt-1 w-full min-h-[36px] px-2.5 border border-[var(--fm-border-strong)] bg-[var(--fm-input-bg)] rounded-lg"
                    />
                  </label>
                  <label className="block">
                    <span className="font-medium text-[var(--fm-text-soft)]">Strength / Form</span>
                    <input
                      value={it.strength || ''}
                      onChange={(e) => updateItem(idx, { strength: e.target.value || null }, true)}
                      placeholder="e.g. 650 mg"
                      className="mt-1 w-full min-h-[36px] px-2.5 border border-[var(--fm-border-strong)] bg-[var(--fm-input-bg)] rounded-lg"
                    />
                  </label>
                  <label className="block">
                    <span className="font-medium text-[var(--fm-text-soft)]">Pack / Unit</span>
                    <input
                      value={it.unit || it.packSize || ''}
                      onChange={(e) =>
                        updateItem(idx, { unit: e.target.value || null, packSize: e.target.value || null })
                      }
                      placeholder="Strip / Box / Bottle"
                      className="mt-1 w-full min-h-[36px] px-2.5 border border-[var(--fm-border-strong)] bg-[var(--fm-input-bg)] rounded-lg"
                    />
                  </label>

                  <label className="block">
                    <span className="font-medium text-[var(--fm-text-soft)]">Printed Barcode</span>
                    <input
                      value={it.printedBarcode || ''}
                      onChange={(e) =>
                        updateItem(idx, { printedBarcode: e.target.value || null }, true)
                      }
                      placeholder="Optional"
                      className={`mt-1 w-full min-h-[36px] px-2.5 border rounded-lg font-mono ${warnInput(
                        check.unresolvedBarcodeConflict
                      )}`}
                    />
                  </label>
                  <label className="block">
                    <span className="font-medium text-[var(--fm-text-soft)]">Batch No. *</span>
                    <input
                      value={it.batchNumber || ''}
                      onChange={(e) => updateItem(idx, { batchNumber: e.target.value || null })}
                      placeholder="Required"
                      className={`mt-1 w-full min-h-[36px] px-2.5 border rounded-lg font-mono ${warnInput(
                        check.missing.includes('batchNumber') || check.uncertain.has('batchNumber')
                      )}`}
                    />
                  </label>
                  <label className="block">
                    <span className="font-medium text-[var(--fm-text-soft)]">Expiry *</span>
                    <input
                      value={it.expiryDate || ''}
                      onChange={(e) => updateItem(idx, { expiryDate: e.target.value || null })}
                      placeholder="YYYY-MM-DD"
                      className={`mt-1 w-full min-h-[36px] px-2.5 border rounded-lg font-mono ${warnInput(
                        check.missing.includes('expiryDate') || check.uncertain.has('expiryDate')
                      )}`}
                    />
                  </label>
                  <label className="block">
                    <span className="font-medium text-[var(--fm-text-soft)]">Qty * / Free</span>
                    <div className="mt-1 grid grid-cols-2 gap-1.5">
                      <input
                        type="number"
                        value={it.quantity ?? ''}
                        onChange={(e) =>
                          updateItem(idx, {
                            quantity: e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                        placeholder="Qty"
                        className={`w-full min-h-[36px] px-2 border rounded-lg font-mono tabular-nums ${warnInput(
                          check.missing.includes('quantity') || check.uncertain.has('quantity')
                        )}`}
                      />
                      <input
                        type="number"
                        value={it.freeQuantity ?? ''}
                        onChange={(e) =>
                          updateItem(idx, {
                            freeQuantity: e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                        placeholder="Free"
                        className="w-full min-h-[36px] px-2 border border-[var(--fm-border-strong)] bg-[var(--fm-input-bg)] rounded-lg font-mono tabular-nums"
                      />
                    </div>
                  </label>
                  <label className="block">
                    <span className="font-medium text-[var(--fm-text-soft)]">Cost (₹) * / MRP</span>
                    <div className="mt-1 grid grid-cols-2 gap-1.5">
                      <input
                        type="number"
                        step="0.01"
                        value={it.purchasePrice ?? ''}
                        onChange={(e) =>
                          updateItem(idx, {
                            purchasePrice: e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                        placeholder="PTR"
                        className={`w-full min-h-[36px] px-2 border rounded-lg font-mono tabular-nums ${warnInput(
                          check.missing.includes('purchasePrice') ||
                            check.uncertain.has('purchasePrice') ||
                            check.rateExceedsMrp
                        )}`}
                      />
                      <input
                        type="number"
                        step="0.01"
                        value={it.mrp ?? ''}
                        onChange={(e) =>
                          updateItem(idx, {
                            mrp: e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                        placeholder="MRP"
                        className={`w-full min-h-[36px] px-2 border rounded-lg font-mono tabular-nums ${warnInput(
                          Boolean(check.mrpMismatch) || check.uncertain.has('mrp')
                        )}`}
                      />
                    </div>
                  </label>
                  <label className="block">
                    <span className="font-medium text-[var(--fm-text-soft)]">Disc% / GST% / Total</span>
                    <div className="mt-1 grid grid-cols-3 gap-1">
                      <input
                        type="number"
                        step="0.1"
                        value={it.discountPercent ?? ''}
                        onChange={(e) =>
                          updateItem(idx, {
                            discountPercent: e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                        placeholder="Disc"
                        className="w-full min-h-[36px] px-1.5 border border-[var(--fm-border-strong)] bg-[var(--fm-input-bg)] rounded-lg font-mono tabular-nums"
                      />
                      <input
                        type="number"
                        step="0.1"
                        value={it.gstPercent ?? ''}
                        onChange={(e) =>
                          updateItem(idx, {
                            gstPercent: e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                        placeholder="GST"
                        className="w-full min-h-[36px] px-1.5 border border-[var(--fm-border-strong)] bg-[var(--fm-input-bg)] rounded-lg font-mono tabular-nums"
                      />
                      <input
                        type="number"
                        step="0.01"
                        value={it.lineTotal ?? ''}
                        onChange={(e) =>
                          updateItem(idx, {
                            lineTotal: e.target.value === '' ? null : Number(e.target.value),
                          })
                        }
                        placeholder="Total"
                        className="w-full min-h-[36px] px-1.5 border border-[var(--fm-border-strong)] bg-[var(--fm-input-bg)] rounded-lg font-mono tabular-nums"
                      />
                    </div>
                  </label>
                </div>

                {/* Inline Warnings & Conflicts */}
                {(it.catalogueMatch.barcodeAiConflict ||
                  check.conflicts.length > 0 ||
                  check.mrpMismatch ||
                  check.rateExceedsMrp ||
                  it.catalogueMatch.barcodeValidation?.checksumStatus === 'demo_catalogue_format' ||
                  it.warnings.some((w) => w.code === 'expired_batch' || w.code === 'near_expiry_batch')) && (
                  <div className="space-y-1 text-[11px]">
                    {it.catalogueMatch.barcodeAiConflict && (
                      <p className="font-semibold text-[var(--fm-danger-fg)]">
                        ⚠ {it.catalogueMatch.note}
                      </p>
                    )}
                    {check.conflicts.map((c, ci) => (
                      <p
                        key={ci}
                        className={
                          c.severity === 'error'
                            ? 'font-semibold text-[var(--fm-danger-fg)]'
                            : 'font-medium text-[var(--fm-warn-fg)]'
                        }
                      >
                        {c.message}
                      </p>
                    ))}
                    {check.rateExceedsMrp && (
                      <p className="font-medium text-[var(--fm-warn-fg)]">
                        Purchase rate (₹{it.purchasePrice}) exceeds MRP (₹{it.mrp}).
                      </p>
                    )}
                    {check.mrpMismatch && it.catalogueMatch.matchedEntry && (
                      <p className="font-medium text-[var(--fm-warn-fg)]">
                        Reference catalogue MRP is ₹{it.catalogueMatch.matchedEntry.mrp.toFixed(2)} (extracted ₹{it.mrp?.toFixed(2)}).
                      </p>
                    )}
                    {it.catalogueMatch.barcodeValidation?.checksumStatus === 'demo_catalogue_format' && (
                      <p className="text-[var(--fm-muted)]">
                        Barcode matched using demo_catalogue_format placeholder ID (not a live GS1 check).
                      </p>
                    )}
                  </div>
                )}

                {/* Catalogue Candidate Selection (Pharmacist Confirmation) */}
                {!it.excluded &&
                  it.catalogueMatch.candidates.length > 0 &&
                  it.catalogueMatch.status !== 'exact_match' &&
                  it.catalogueMatch.status !== 'confirmed' && (
                    <div className="pt-1 flex flex-wrap items-center gap-1.5 text-[11px]">
                      <span className="font-semibold text-[var(--fm-text-soft)]">
                        Select verified catalogue SKU:
                      </span>
                      {it.catalogueMatch.candidates.map((cand) => (
                        <button
                          key={cand.catalogueId}
                          type="button"
                          onClick={() => applyCandidate(idx, cand)}
                          className="fm-focus px-2.5 py-1 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] hover:bg-[var(--fm-hover)] text-[var(--fm-heading)] font-medium cursor-pointer"
                        >
                          {cand.brandName} ({cand.catalogueId} · ₹{cand.mrp.toFixed(2)})
                        </button>
                      ))}
                    </div>
                  )}
              </article>
            );
          })
        )}
      </div>
    </section>
  );
};
