import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Camera,
  ChevronDown,
  ChevronUp,
  Loader2,
  Search,
  Sparkles,
  X,
} from 'lucide-react';
import { postJson } from '../../lib/apiClient';
import { findCatalogueMatches } from '../../lib/catalogue';
import { getText } from '../../lib/i18n';
import {
  classifyBatchExpiry,
  classifyMedicineStock,
  getBatchDaysUntil,
  getMedicineEarliestActiveBatch,
  type BatchExpiryClassification,
} from '../../lib/pharmacyMetrics';
import type {
  CatalogueMedicine,
  Language,
  MedicineBatch,
  MedicineIdentificationResult,
  MedicineItem,
} from '../../types/fairmeds';
import { BotanicalEmptyIllustration } from '../BotanicalGraphics';
import { VoiceCaptureButton } from '../VoiceCaptureButton';

interface MyStockPageProps {
  lang: Language;
  medicines: MedicineItem[];
  batches: MedicineBatch[];
  filterOverride?: 'all' | 'low' | 'expiring' | 'out';
  filterNonce?: number;
  searchOverride?: string;
  onEditInStockManagement: (medicineId: string) => void;
  onAutofillAddStock?: (draft: {
    brandName: string;
    composition?: string;
    strength?: string;
    dosageForm?: string;
    manufacturer?: string;
    batchNumber?: string;
    expiryDate?: string;
    mrp?: number;
  }) => void;
  onSelectContext?: (ctx: { medicineName?: string; batchNumber?: string }) => void;
}

export const MyStockPage: React.FC<MyStockPageProps> = ({
  lang,
  medicines,
  batches,
  filterOverride,
  filterNonce,
  searchOverride,
  onEditInStockManagement,
  onAutofillAddStock,
  onSelectContext,
}) => {
  const txt = getText(lang);
  const hi = lang === 'hi';
  const [search, setSearch] = useState(searchOverride || '');
  const [statusFilter, setStatusFilter] = useState<'all' | 'low' | 'expiring' | 'out'>(
    filterOverride || 'all'
  );
  const [formFilter, setFormFilter] = useState<string>('all');
  const [expandedMedId, setExpandedMedId] = useState<string | null>(null);
  const [voiceError, setVoiceError] = useState<string | null>(null);

  // AI Medicine Identification panel
  const [identifyOpen, setIdentifyOpen] = useState(false);
  const [idQuery, setIdQuery] = useState('');
  const [idFileName, setIdFileName] = useState('');
  const [idBase64, setIdBase64] = useState<string | undefined>();
  const [idMime, setIdMime] = useState<string | undefined>();
  const [identifying, setIdentifying] = useState(false);
  const [idError, setIdError] = useState<string | null>(null);
  const [idResult, setIdResult] = useState<MedicineIdentificationResult | null>(null);
  const [selectedCatalogue, setSelectedCatalogue] = useState<CatalogueMedicine | null>(null);

  useEffect(() => {
    setStatusFilter(filterOverride || 'all');
  }, [filterOverride, filterNonce]);

  useEffect(() => {
    if (typeof searchOverride === 'string' && searchOverride.length > 0) {
      setSearch(searchOverride);
    }
  }, [searchOverride]);

  const medBatchesMap = useMemo(() => {
    const map = new Map<string, MedicineBatch[]>();
    for (const b of batches) {
      const list = map.get(b.medicineId) || [];
      list.push(b);
      map.set(b.medicineId, list);
    }
    for (const [, list] of map) {
      list.sort((a, b) => getBatchDaysUntil(a.expiryDate) - getBatchDaysUntil(b.expiryDate));
    }
    return map;
  }, [batches]);

  const filterCounts = useMemo(() => {
    let low = 0;
    let expiring = 0;
    let out = 0;
    for (const m of medicines) {
      const stockBucket = classifyMedicineStock(m);
      if (stockBucket === 'out') out += 1;
      else if (stockBucket === 'low') low += 1;
      const medBatches = medBatchesMap.get(m.id) || [];
      if (medBatches.some((b) => classifyBatchExpiry(b).isAtRisk)) {
        expiring += 1;
      }
    }
    return { all: medicines.length, low, expiring, out };
  }, [medicines, medBatchesMap]);

  const filtered = useMemo(() => {
    const q = search.trim().toLowerCase();
    return medicines.filter((m) => {
      const medBatches = medBatchesMap.get(m.id) || [];
      const hasExpiring = medBatches.some((b) => classifyBatchExpiry(b).isAtRisk);
      const stockBucket = classifyMedicineStock(m);

      if (statusFilter === 'low' && stockBucket !== 'low') return false;
      if (statusFilter === 'expiring' && !hasExpiring) return false;
      if (statusFilter === 'out' && stockBucket !== 'out') return false;
      if (formFilter !== 'all' && !m.dosageForm.toLowerCase().includes(formFilter)) return false;

      if (!q) return true;
      return (
        m.brandName.toLowerCase().includes(q) ||
        m.composition.toLowerCase().includes(q) ||
        m.manufacturer.toLowerCase().includes(q)
      );
    });
  }, [medicines, medBatchesMap, search, statusFilter, formFilter]);

  const getStatusLabel = (
    m: MedicineItem,
    earliestCls: BatchExpiryClassification | null
  ) => {
    const stockBucket = classifyMedicineStock(m);
    if (stockBucket === 'out') {
      return {
        text: hi ? 'स्टॉक समाप्त' : 'Out of Stock',
        cls: 'bg-[var(--fm-danger-bg)] border-[var(--fm-danger-border)] text-[var(--fm-danger-fg)]',
        rowAccent: 'border-l-4 border-l-[var(--fm-danger-fg)]',
        qtyCls: 'text-[var(--fm-danger-fg)] font-semibold',
      };
    }
    if (earliestCls?.bucket === 'expired') {
      return {
        text: hi ? 'एक्सपायर हो चुका' : 'Expired',
        cls: 'bg-[var(--fm-danger-bg)] border-[var(--fm-danger-border)] text-[var(--fm-danger-fg)]',
        rowAccent: 'border-l-4 border-l-[var(--fm-danger-fg)]',
        qtyCls: 'text-[var(--fm-heading)] font-semibold',
      };
    }
    if (earliestCls?.bucket === 'expiring_30') {
      return {
        text: hi
          ? `${earliestCls.daysLeft} दिन में एक्सपायरी`
          : `Expiring ≤30d (${earliestCls.daysLeft}d)`,
        cls: 'bg-[var(--fm-danger-bg)] border-[var(--fm-danger-border)] text-[var(--fm-danger-fg)]',
        rowAccent: 'border-l-4 border-l-[var(--fm-danger-dot)]',
        qtyCls: 'text-[var(--fm-heading)] font-semibold',
      };
    }
    if (earliestCls?.bucket === 'expiring_90') {
      return {
        text: hi
          ? `${earliestCls.daysLeft} दिन में एक्सपायरी`
          : `Expiring (${earliestCls.daysLeft}d)`,
        cls: 'bg-[var(--fm-warn-bg)] border-[var(--fm-warn-border)] text-[var(--fm-warn-fg)]',
        rowAccent: 'border-l-4 border-l-[var(--fm-warn-border)]',
        qtyCls: 'text-[var(--fm-heading)] font-semibold',
      };
    }
    if (stockBucket === 'low') {
      return {
        text: hi ? 'कम स्टॉक' : 'Low Stock',
        cls: 'bg-[var(--fm-warn-bg)] border-[var(--fm-warn-border)] text-[var(--fm-warn-fg)]',
        rowAccent: 'border-l-4 border-l-[var(--fm-warn-border)]',
        qtyCls: 'text-[var(--fm-warn-fg)] font-semibold',
      };
    }
    return {
      text: hi ? 'पर्याप्त स्टॉक' : 'In Stock',
      cls: 'bg-[var(--fm-success-bg)] border-[var(--fm-success-border)] text-[var(--fm-success-fg)]',
      rowAccent: 'border-l-4 border-l-transparent',
      qtyCls: 'text-[var(--fm-heading)] font-semibold',
    };
  };

  const getBatchExpiryStyle = (b: MedicineBatch) => {
    const bCls = classifyBatchExpiry(b);
    if (bCls.bucket === 'inactive') {
      return {
        textCls: 'text-[var(--fm-muted)]',
        cardCls: 'bg-[var(--fm-surface-2)] border-[var(--fm-border)]',
        label:
          b.status === 'rescued'
            ? 'Rescued'
            : b.status === 'returned'
            ? 'Returned'
            : 'Depleted',
      };
    }
    if (bCls.bucket === 'expired') {
      return {
        textCls: 'text-[var(--fm-danger-fg)] font-semibold',
        cardCls: 'bg-[var(--fm-danger-bg)]/55 border-[var(--fm-danger-border)]',
        label: `Expired (${Math.abs(bCls.daysLeft)}d ago)`,
      };
    }
    if (bCls.bucket === 'expiring_30') {
      return {
        textCls: 'text-[var(--fm-danger-fg)] font-semibold',
        cardCls: 'bg-[var(--fm-danger-bg)]/35 border-[var(--fm-danger-border)]',
        label: `${bCls.daysLeft}d left`,
      };
    }
    if (bCls.bucket === 'expiring_90') {
      return {
        textCls: 'text-[var(--fm-warn-fg)] font-semibold',
        cardCls: 'bg-[var(--fm-warn-bg)]/55 border-[var(--fm-warn-border)]',
        label: `${bCls.daysLeft}d left`,
      };
    }
    return {
      textCls: 'text-[var(--fm-text)]',
      cardCls: 'bg-[var(--fm-surface)] border-[var(--fm-border)]',
      label: `${bCls.daysLeft}d`,
    };
  };

  const handleVoiceSearch = async (transcript: string) => {
    setVoiceError(null);
    try {
      const data = await postJson<{ brandName?: string }>('/api/ai/voice-stock', {
        transcript,
        languageHint: lang,
      });
      if (data.brandName && typeof data.brandName === 'string') {
        setSearch(data.brandName);
        return;
      }
    } catch {
      // Fallback gracefully to direct transcript search filter
    }
    setSearch(transcript);
  };

  const handleIdFileChange = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setIdFileName(f.name);
    setIdMime(f.type || 'image/jpeg');
    setIdError(null);
    const reader = new FileReader();
    reader.onload = () => {
      const s = String(reader.result || '');
      setIdBase64(s.includes(',') ? s.split(',')[1] : s);
    };
    reader.readAsDataURL(f);
  };

  const handleIdentifyMedicine = async () => {
    if (!idBase64 && !idQuery.trim()) return;
    setIdentifying(true);
    setIdError(null);
    setIdResult(null);
    setSelectedCatalogue(null);

    try {
      const data = await postJson<{
        brandName?: string;
        genericComposition?: string;
        strength?: string;
        dosageForm?: string;
        packSize?: string;
        manufacturer?: string;
        batchNumber?: string;
        expiryDate?: string;
        mrp?: number;
        uncertainFields?: string[];
        authenticityNotice?: string;
      }>('/api/ai/identify-medicine', {
        fileBase64: idBase64,
        mimeType: idMime,
        queryText: idQuery.trim() || undefined,
      });

      const matchQuery = [data.brandName, data.genericComposition, idQuery].filter(Boolean).join(' ');
      const catalogueMatches = findCatalogueMatches(matchQuery);
      const result: MedicineIdentificationResult = {
        brandName: data.brandName || '',
        genericComposition: data.genericComposition || '',
        strength: data.strength || '',
        dosageForm: data.dosageForm || '',
        packSize: data.packSize || '',
        manufacturer: data.manufacturer || '',
        batchNumber: data.batchNumber || '',
        expiryDate: data.expiryDate || '',
        mrp: typeof data.mrp === 'number' && data.mrp > 0 ? data.mrp : null,
        uncertainFields: Array.isArray(data.uncertainFields) ? data.uncertainFields : [],
        authenticityNotice:
          data.authenticityNotice ||
          'Visual extraction assists inventory entry only and does not verify medicine authenticity.',
        catalogueMatches,
      };
      setIdResult(result);
      if (catalogueMatches.length === 1) {
        setSelectedCatalogue(catalogueMatches[0]);
      }
    } catch (err) {
      setIdError(
        err instanceof Error ? err.message : 'Unable to identify packaging right now.'
      );
    } finally {
      setIdentifying(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-[var(--fm-border)] flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--fm-heading)] font-display">
            {txt.myStockTitle}
          </h1>
          <p className="text-sm text-[var(--fm-text-soft)] mt-1">{txt.myStockDesc}</p>
        </div>

        <button
          type="button"
          onClick={() => setIdentifyOpen((v) => !v)}
          className={`min-h-[42px] px-4 py-2 rounded-lg border text-xs font-semibold inline-flex items-center gap-2 self-start whitespace-nowrap transition-colors cursor-pointer ${
            identifyOpen
              ? 'bg-[var(--fm-primary-bg)] text-[var(--fm-primary-fg)] border-[var(--fm-primary-bg)]'
              : 'bg-[var(--fm-info-bg)] hover:brightness-95 text-[var(--fm-info-fg)] border-[var(--fm-info-border)]'
          }`}
        >
          <Sparkles className="w-4 h-4 shrink-0" />
          <span>
            {hi ? 'फोटो / नाम से दवा पहचानें' : 'Identify Medicine (Photo / Name)'}
          </span>
        </button>
      </div>

      {/* AI Medicine Identification & Autofill Drawer */}
      {identifyOpen && (
        <section className="rounded-2xl border border-[var(--fm-info-border)] bg-[var(--fm-surface)] shadow-[var(--fm-shadow)] p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[var(--fm-heading)] flex items-center gap-2">
                <Sparkles className="w-4 h-4 text-[var(--fm-info-fg)] shrink-0" />
                <span>
                  {hi
                    ? 'पैकेट फोटो या नाम से दवा विवरण निकालें'
                    : 'AI Medicine Identification & Batch Reader'}
                </span>
              </h2>
              <p className="text-xs text-[var(--fm-text-soft)] mt-0.5">
                Upload a strip/box photo or enter medicine details to identify salt, strength, batch, and expiry, then autofill Add Stock after your confirmation.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIdentifyOpen(false)}
              className="p-1.5 rounded-md text-[var(--fm-muted)] hover:bg-[var(--fm-hover)] hover:text-[var(--fm-heading)] cursor-pointer"
              aria-label="Close identifier"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
            <label className="md:col-span-5 min-h-[46px] px-3.5 py-2 bg-[var(--fm-info-bg)]/60 hover:bg-[var(--fm-info-bg)] border border-dashed border-[var(--fm-info-border)] rounded-lg text-xs font-medium text-[var(--fm-info-fg)] cursor-pointer flex items-center gap-2 transition-colors">
              <Camera className="w-4 h-4 shrink-0" />
              <span className="truncate">
                {idFileName || 'Upload Strip / Box Photo or Label PDF'}
              </span>
              <input
                type="file"
                accept="image/*,.pdf"
                capture="environment"
                onChange={handleIdFileChange}
                className="hidden"
              />
            </label>

            <input
              type="text"
              value={idQuery}
              onChange={(e) => setIdQuery(e.target.value)}
              placeholder="Or type brand / salt (e.g. Telma 40, Azithromycin 500)..."
              className="md:col-span-5 min-h-[46px] px-3.5 border border-[var(--fm-border-strong)] rounded-lg text-sm"
            />

            <button
              type="button"
              onClick={handleIdentifyMedicine}
              disabled={identifying || (!idBase64 && !idQuery.trim())}
              className="md:col-span-2 min-h-[46px] px-4 py-2 fm-btn-primary text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {identifying ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              <span>{identifying ? 'Reading...' : 'Identify'}</span>
            </button>
          </div>

          {idError && (
            <div className="bg-[var(--fm-danger-bg)] border border-[var(--fm-danger-border)] text-[var(--fm-danger-fg)] px-3.5 py-2.5 rounded-lg text-xs">
              {idError}
            </div>
          )}

          {idResult && (
            <div className="bg-[var(--fm-surface-2)] border border-[var(--fm-border)] rounded-xl p-4 space-y-4">
              <div className="flex items-start gap-2 bg-[var(--fm-warn-bg)] border border-[var(--fm-warn-border)] text-[var(--fm-warn-fg)] px-3 py-2 rounded-lg text-xs">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{idResult.authenticityNotice}</span>
              </div>

              {/* Clearly Separate Catalogue Details vs Batch Details */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="bg-[var(--fm-info-bg)]/55 border border-[var(--fm-info-border)] rounded-lg p-3.5 space-y-1.5">
                  <p className="font-semibold text-[var(--fm-info-fg)] text-sm">
                    Medicine Catalogue Details
                  </p>
                  <p className="text-[var(--fm-text)]">
                    <span className="text-[var(--fm-muted)]">Brand:</span>{' '}
                    <strong>{idResult.brandName || 'Not clearly visible'}</strong>
                  </p>
                  <p className="text-[var(--fm-text)]">
                    <span className="text-[var(--fm-muted)]">Generic Salt:</span>{' '}
                    <strong>{idResult.genericComposition || 'Verify manually'}</strong>
                  </p>
                  <p className="text-[var(--fm-text)]">
                    <span className="text-[var(--fm-muted)]">Strength & Form:</span>{' '}
                    {[idResult.strength, idResult.dosageForm].filter(Boolean).join(' · ') || '—'}
                  </p>
                  <p className="text-[var(--fm-text)]">
                    <span className="text-[var(--fm-muted)]">Pack Size:</span>{' '}
                    {idResult.packSize || selectedCatalogue?.packSize || 'Not printed'}
                  </p>
                  <p className="text-[var(--fm-text)]">
                    <span className="text-[var(--fm-muted)]">Manufacturer:</span>{' '}
                    {idResult.manufacturer || selectedCatalogue?.manufacturer || 'Not visible'}
                  </p>
                </div>

                <div className="bg-[var(--fm-surface)] border border-[var(--fm-warn-border)] rounded-lg p-3.5 space-y-1.5">
                  <p className="font-semibold text-[var(--fm-warn-fg)] text-sm">
                    Batch & Strip Label Details
                  </p>
                  <p className="text-[var(--fm-text)]">
                    <span className="text-[var(--fm-muted)]">Batch No:</span>{' '}
                    <span className="font-mono font-semibold">
                      {idResult.batchNumber || 'Missing / illegible — enter manually'}
                    </span>
                  </p>
                  <p className="text-[var(--fm-text)]">
                    <span className="text-[var(--fm-muted)]">Expiry Date:</span>{' '}
                    <span className="font-mono font-semibold">
                      {idResult.expiryDate || 'Missing / illegible — verify on strip'}
                    </span>
                  </p>
                  <p className="text-[var(--fm-text)]">
                    <span className="text-[var(--fm-muted)]">Printed MRP:</span>{' '}
                    <span className="font-mono font-semibold tabular-nums">
                      {idResult.mrp ? `₹${idResult.mrp.toFixed(2)}` : 'Not printed / illegible'}
                    </span>
                  </p>
                  {idResult.uncertainFields.length > 0 && (
                    <p className="text-[var(--fm-danger-fg)] pt-1 font-medium">
                      Uncertain fields to verify: {idResult.uncertainFields.join(', ')}
                    </p>
                  )}
                </div>
              </div>

              {idResult.catalogueMatches.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[var(--fm-heading)]">
                    {idResult.catalogueMatches.length > 1
                      ? 'Multiple Catalogue Matches Found — Select the exact medicine:'
                      : 'Matched Catalogue Record:'}
                  </p>
                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                    {idResult.catalogueMatches.map((cat) => {
                      const picked = selectedCatalogue?.barcode === cat.barcode;
                      return (
                        <button
                          key={cat.barcode}
                          type="button"
                          onClick={() => setSelectedCatalogue(cat)}
                          className={`text-left p-3 rounded-lg border text-xs transition-colors cursor-pointer ${
                            picked
                              ? 'bg-[var(--fm-success-bg)] border-[var(--fm-success-border)] text-[var(--fm-heading)]'
                              : 'bg-[var(--fm-surface)] border-[var(--fm-border)] hover:border-[var(--fm-accent)]'
                          }`}
                        >
                          <p className="font-semibold">{cat.brandName}</p>
                          <p className="text-[var(--fm-muted)] mt-0.5 tabular-nums">
                            {cat.composition} · {cat.packSize} · MRP ₹{cat.mrp.toFixed(2)}
                          </p>
                        </button>
                      );
                    })}
                  </div>
                </div>
              )}

              {onAutofillAddStock && (
                <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
                  <p className="text-xs text-[var(--fm-muted)]">
                    Nothing is added automatically. You will review and confirm batch details on the next screen.
                  </p>
                  <button
                    type="button"
                    onClick={() =>
                      onAutofillAddStock({
                        brandName: selectedCatalogue?.brandName || idResult.brandName,
                        composition: selectedCatalogue?.composition || idResult.genericComposition,
                        strength: selectedCatalogue?.strength || idResult.strength,
                        dosageForm: selectedCatalogue?.dosageForm || idResult.dosageForm || 'Tablet',
                        manufacturer: selectedCatalogue?.manufacturer || idResult.manufacturer,
                        batchNumber: idResult.batchNumber || undefined,
                        expiryDate: idResult.expiryDate || undefined,
                        mrp: idResult.mrp ?? selectedCatalogue?.mrp,
                      })
                    }
                    className="min-h-[42px] px-4 py-2 fm-btn-primary text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <span>Autofill in Add Stock</span>
                    <ArrowRight className="w-3.5 h-3.5" />
                  </button>
                </div>
              )}
            </div>
          )}
        </section>
      )}

      {/* Search, Voice Input & Filters */}
      <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
        <div className="flex flex-wrap items-center gap-2 flex-1">
          <div className="relative flex-1 min-w-[200px] max-w-md">
            <Search className="w-4 h-4 text-[var(--fm-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={txt.searchStockPlaceholder}
              className="w-full min-h-[44px] pl-10 pr-4 border border-[var(--fm-border-strong)] rounded-lg text-sm"
            />
          </div>

          <VoiceCaptureButton
            compact
            label={hi ? 'बोलकर खोजें' : 'Voice Search'}
            onTranscript={handleVoiceSearch}
            onError={(msg) => setVoiceError(msg)}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[var(--fm-surface-alt)] border border-[var(--fm-border)] rounded-lg">
            {(
              [
                ['all', `${txt.filterAll} (${filterCounts.all})`, 'text-[var(--fm-heading)]'],
                ['low', `${txt.filterLow} (${filterCounts.low})`, 'text-[var(--fm-warn-fg)]'],
                ['expiring', `${txt.filterExpiring} (${filterCounts.expiring})`, 'text-[var(--fm-danger-fg)]'],
                ['out', `${txt.filterOut} (${filterCounts.out})`, 'text-[var(--fm-danger-fg)]'],
              ] as const
            ).map(([key, label, activeTextCls]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`min-h-[36px] px-3 py-1.5 text-xs font-semibold rounded-md transition-colors whitespace-nowrap tabular-nums cursor-pointer ${
                  statusFilter === key
                    ? `bg-[var(--fm-surface)] shadow-sm ${activeTextCls}`
                    : 'text-[var(--fm-muted)] hover:text-[var(--fm-heading)]'
                }`}
              >
                {label}
              </button>
            ))}
          </div>

          <select
            value={formFilter}
            onChange={(e) => setFormFilter(e.target.value)}
            aria-label="Filter by dosage form"
            className="min-h-[42px] px-3 border border-[var(--fm-border-strong)] rounded-lg text-xs font-medium"
          >
            <option value="all">{hi ? 'सभी प्रकार' : 'All Forms'}</option>
            <option value="tablet">Tablet</option>
            <option value="capsule">Capsule</option>
            <option value="syrup">Syrup</option>
            <option value="injection">Injection</option>
            <option value="gel">Gel / Ointment</option>
          </select>
        </div>
      </div>

      {voiceError && (
        <div className="bg-[var(--fm-warn-bg)] border border-[var(--fm-warn-border)] text-[var(--fm-warn-fg)] px-4 py-2.5 rounded-lg text-xs flex items-center justify-between gap-2">
          <span>{voiceError}</span>
          <button type="button" onClick={() => setVoiceError(null)} className="underline cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Desktop Table / Mobile Cards with Responsive Expandable Individual Batches */}
      <div className="fm-card rounded-2xl overflow-hidden">
        <div className="hidden md:grid grid-cols-12 gap-3 px-5 py-3 bg-[var(--fm-surface-alt)] border-b border-[var(--fm-border)] text-xs font-semibold text-[var(--fm-text-soft)]">
          <div className="col-span-4">{hi ? 'दवा व साल्ट' : 'Medicine & Composition'}</div>
          <div className="col-span-1 text-right">{hi ? 'मात्रा' : 'Qty'}</div>
          <div className="col-span-2">{hi ? 'निकटतम एक्सपायरी' : 'Earliest Expiry'}</div>
          <div className="col-span-2 text-right">MRP (₹)</div>
          <div className="col-span-3 text-right">{hi ? 'स्थिति' : 'Status'}</div>
        </div>

        <div className="divide-y divide-[var(--fm-border-soft)]">
          {filtered.map((med) => {
            const medBatches = medBatchesMap.get(med.id) || [];
            const { batch: activeEarliest, classification: earliestCls } =
              getMedicineEarliestActiveBatch(medBatches);
            const earliest = activeEarliest || medBatches[0];
            const status = getStatusLabel(med, earliestCls);
            const isOpen = expandedMedId === med.id;

            return (
              <div key={med.id} className={status.rowAccent}>
                <button
                  type="button"
                  onClick={() => {
                    const nextOpen = !isOpen;
                    setExpandedMedId(nextOpen ? med.id : null);
                    if (nextOpen) {
                      onSelectContext?.({
                        medicineName: med.brandName,
                        batchNumber: earliest?.batchNumber,
                      });
                    }
                  }}
                  className="w-full text-left px-4 sm:px-5 py-4 hover:bg-[var(--fm-hover)]/65 transition-colors cursor-pointer"
                >
                  {/* Desktop Row */}
                  <div className="hidden md:grid grid-cols-12 gap-3 items-center text-sm">
                    <div className="col-span-4 min-w-0">
                      <p className="font-semibold text-[var(--fm-heading)] truncate">{med.brandName}</p>
                      <p className="text-xs text-[var(--fm-muted)] truncate mt-0.5">
                        {med.composition} · {med.strength} · {med.dosageForm}
                      </p>
                    </div>
                    <div className={`col-span-1 text-right font-mono tabular-nums ${status.qtyCls}`}>
                      {med.totalQty}
                    </div>
                    <div className="col-span-2 font-mono tabular-nums text-xs text-[var(--fm-text-soft)]">
                      {earliest ? earliest.expiryDate : '—'}
                    </div>
                    <div className="col-span-2 text-right font-mono tabular-nums text-[var(--fm-text)]">
                      ₹{med.mrp.toFixed(2)}
                    </div>
                    <div className="col-span-3 flex items-center justify-end gap-2">
                      <span
                        className={`inline-flex items-center px-2.5 py-0.5 rounded-md border text-[0.6875rem] font-semibold whitespace-nowrap ${status.cls}`}
                      >
                        {status.text}
                      </span>
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 text-[var(--fm-muted)] shrink-0" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-[var(--fm-muted)] shrink-0" />
                      )}
                    </div>
                  </div>

                  {/* Mobile Card (360px safe) */}
                  <div className="md:hidden space-y-2">
                    <div className="flex items-start justify-between gap-2">
                      <div className="min-w-0">
                        <p className="font-semibold text-[var(--fm-heading)] text-base leading-snug">
                          {med.brandName}
                        </p>
                        <p className="text-xs text-[var(--fm-muted)] mt-0.5">
                          {med.composition} · {med.strength}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center px-2 py-0.5 rounded-md border text-[0.6875rem] font-semibold shrink-0 whitespace-nowrap ${status.cls}`}
                      >
                        {status.text}
                      </span>
                    </div>
                    <div className="flex flex-wrap items-center justify-between gap-x-3 gap-y-1 text-xs pt-1 font-mono tabular-nums text-[var(--fm-text-soft)]">
                      <span>
                        Qty: <strong className={status.qtyCls}>{med.totalQty}</strong>
                      </span>
                      <span>MRP: ₹{med.mrp.toFixed(2)}</span>
                      <span>Exp: {earliest ? earliest.expiryDate : '—'}</span>
                    </div>
                  </div>
                </button>

                {isOpen && (
                  <div className="px-4 sm:px-5 pb-5 pt-3 bg-[var(--fm-surface-2)] border-t border-[var(--fm-border-soft)] space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <p className="text-xs font-medium text-[var(--fm-text-soft)]">
                        {med.manufacturer} · Last updated: {med.updatedAtLabel || med.lastVerifiedAt} ·{' '}
                        <span className="font-mono">{medBatches.length}</span>{' '}
                        {hi ? 'बैच' : 'batch record(s)'}
                      </p>
                      <button
                        type="button"
                        onClick={() => onEditInStockManagement(med.id)}
                        className="min-h-[38px] px-3.5 py-1.5 fm-btn-primary text-xs font-semibold rounded-lg self-start sm:self-auto whitespace-nowrap cursor-pointer"
                      >
                        {txt.openToEdit}
                      </button>
                    </div>

                    {/* Desktop Batch Table */}
                    <div className="hidden md:block overflow-x-auto bg-[var(--fm-surface)] border border-[var(--fm-border)] rounded-xl">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-[var(--fm-border)] bg-[var(--fm-surface-alt)] text-[var(--fm-text-soft)]">
                            <th className="py-2.5 px-3 font-semibold">Batch No.</th>
                            <th className="py-2.5 px-3 font-semibold">Expiry Date</th>
                            <th className="py-2.5 px-3 font-semibold text-right">Qty</th>
                            <th className="py-2.5 px-3 font-semibold text-right">Purchase Cost</th>
                            <th className="py-2.5 px-3 font-semibold text-right">MRP</th>
                            <th className="py-2.5 px-3 font-semibold">Supplier</th>
                            <th className="py-2.5 px-3 font-semibold">Last Updated</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[var(--fm-border-soft)]">
                          {medBatches.map((b) => {
                            const expStyle = getBatchExpiryStyle(b);
                            return (
                              <tr key={b.id}>
                                <td className="py-2.5 px-3 font-mono font-semibold text-[var(--fm-heading)]">
                                  {b.batchNumber}
                                </td>
                                <td className={`py-2.5 px-3 font-mono tabular-nums ${expStyle.textCls}`}>
                                  {b.expiryDate} ({expStyle.label})
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-semibold text-[var(--fm-heading)]">
                                  {b.quantity}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--fm-text)]">
                                  ₹{b.purchasePrice.toFixed(2)}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums text-[var(--fm-text)]">
                                  ₹{b.mrp.toFixed(2)}
                                </td>
                                <td className="py-2.5 px-3 text-[var(--fm-text-soft)]">{b.supplierName}</td>
                                <td className="py-2.5 px-3 font-mono text-[var(--fm-muted)]">
                                  {b.lastUpdated}
                                </td>
                              </tr>
                            );
                          })}
                          {medBatches.length === 0 && (
                            <tr>
                              <td colSpan={7} className="py-4 px-3 text-center text-[var(--fm-muted)]">
                                No batch records yet for this medicine.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>

                    {/* Mobile Stacked Batch Cards (Zero horizontal scroll at 360px) */}
                    <div className="md:hidden space-y-2.5">
                      {medBatches.map((b) => {
                        const expStyle = getBatchExpiryStyle(b);
                        return (
                          <div
                            key={b.id}
                            className={`rounded-xl border p-3 text-xs space-y-1.5 ${expStyle.cardCls}`}
                          >
                            <div className="flex items-center justify-between gap-2">
                              <span className="font-mono font-semibold text-[var(--fm-heading)]">
                                {b.batchNumber}
                              </span>
                              <span className={`font-mono tabular-nums ${expStyle.textCls}`}>
                                {expStyle.label}
                              </span>
                            </div>
                            <div className="grid grid-cols-2 gap-1.5 font-mono tabular-nums text-[var(--fm-text-soft)]">
                              <span>Exp: {b.expiryDate}</span>
                              <span className="text-right">
                                Qty: <strong className="text-[var(--fm-heading)]">{b.quantity}</strong>
                              </span>
                              <span>Cost: ₹{b.purchasePrice.toFixed(2)}</span>
                              <span className="text-right">MRP: ₹{b.mrp.toFixed(2)}</span>
                            </div>
                            <p className="text-[0.6875rem] text-[var(--fm-muted)]">
                              {b.supplierName} · Updated {b.lastUpdated}
                            </p>
                          </div>
                        );
                      })}
                      {medBatches.length === 0 && (
                        <p className="py-3 text-center text-xs text-[var(--fm-muted)]">
                          No batch records yet for this medicine.
                        </p>
                      )}
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {filtered.length === 0 && (
            <div className="px-5 py-12 text-center space-y-3 text-sm text-[var(--fm-muted)] bg-[var(--fm-surface-2)]">
              <BotanicalEmptyIllustration />
              <p>
                {hi
                  ? 'खोज के अनुसार कोई दवा नहीं मिली।'
                  : 'No medicines match your current search or filter.'}
              </p>
            </div>
          )}
        </div>
      </div>
    </div>
  );
};
