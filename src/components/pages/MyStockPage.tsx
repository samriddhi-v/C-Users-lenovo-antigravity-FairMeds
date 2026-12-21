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
        text: lang === 'hi' ? 'स्टॉक समाप्त' : 'Out of Stock',
        cls: 'bg-[#9E2A2B]/10 border-[#9E2A2B]/30 text-[#9E2A2B]',
        dot: 'bg-[#9E2A2B]',
      };
    }
    if (earliestCls?.bucket === 'expired') {
      return {
        text: lang === 'hi' ? 'एक्सपायर हो चुका' : 'Expired',
        cls: 'bg-[#9E2A2B]/12 border-[#9E2A2B]/40 text-[#9E2A2B]',
        dot: 'bg-[#9E2A2B]',
      };
    }
    if (earliestCls?.bucket === 'expiring_30') {
      return {
        text:
          lang === 'hi'
            ? `${earliestCls.daysLeft} दिन में एक्सपायरी`
            : `Expiring Soon (${earliestCls.daysLeft}d)`,
        cls: 'bg-[#B96F58]/16 border-[#B96F58]/45 text-[#854532]',
        dot: 'bg-[#B96F58]',
      };
    }
    if (earliestCls?.bucket === 'expiring_90') {
      return {
        text:
          lang === 'hi'
            ? `${earliestCls.daysLeft} दिन में एक्सपायरी`
            : `Expiring (${earliestCls.daysLeft}d)`,
        cls: 'bg-[#D0B17B]/24 border-[#D0B17B]/60 text-[#7A5B22]',
        dot: 'bg-[#B98B3B]',
      };
    }
    if (stockBucket === 'low') {
      return {
        text: lang === 'hi' ? 'कम स्टॉक' : 'Low Stock',
        cls: 'bg-[#D0B17B]/20 border-[#D0B17B]/50 text-[#7A5B22]',
        dot: 'bg-[#D0B17B]',
      };
    }
    return {
      text: lang === 'hi' ? 'पर्याप्त स्टॉक' : 'In Stock',
      cls: 'bg-[#A7B5A0]/25 border-[#A7B5A0] text-[#244536]',
      dot: 'bg-[#315B4B]',
    };
  };

  const handleVoiceSearch = async (transcript: string) => {
    setVoiceError(null);
    // Use structured extraction so "Dolo 650 ka stock dikhao" extracts "Dolo 650" cleanly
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
      <div className="pb-4 border-b border-[#DDD5C7] flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[#30342F]">{txt.myStockTitle}</h1>
          <p className="text-sm text-[#5A6056] mt-1">{txt.myStockDesc}</p>
        </div>

        <button
          type="button"
          onClick={() => setIdentifyOpen((v) => !v)}
          className={`min-h-[42px] px-4 py-2 rounded-lg border text-xs font-medium inline-flex items-center gap-2 self-start whitespace-nowrap transition-colors ${
            identifyOpen
              ? 'bg-[#315B4B] text-white border-[#315B4B]'
              : 'bg-[#FFFCF6] hover:bg-[#A7B5A0]/20 text-[#315B4B] border-[#CFC6B6]'
          }`}
        >
          <Sparkles className="w-4 h-4" />
          <span>
            {lang === 'hi' ? 'फोटो / नाम से दवा पहचानें' : 'Identify Medicine (Photo / Name)'}
          </span>
        </button>
      </div>

      {/* AI Medicine Identification & Autofill Drawer */}
      {identifyOpen && (
        <section className="bg-[#FFFCF6] border border-[#CFC6B6] rounded-lg p-5 space-y-4">
          <div className="flex items-start justify-between gap-3">
            <div>
              <h2 className="text-base font-semibold text-[#30342F]">
                {lang === 'hi'
                  ? 'पैकेट फोटो या नाम से दवा विवरण निकालें'
                  : 'AI Medicine Identification & Batch Reader'}
              </h2>
              <p className="text-xs text-[#5A6056] mt-0.5">
                Upload a strip/box photo or enter medicine details to identify salt, strength, batch, and expiry, then autofill Add Stock after your confirmation.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setIdentifyOpen(false)}
              className="p-1 text-[#5A6056] hover:text-[#30342F]"
              aria-label="Close identifier"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
            <label className="md:col-span-5 min-h-[46px] px-3.5 py-2 bg-[#F3EDE2] hover:bg-[#A7B5A0]/20 border border-dashed border-[#CFC6B6] rounded-lg text-xs font-medium text-[#30342F] cursor-pointer flex items-center gap-2">
              <Camera className="w-4 h-4 text-[#315B4B] shrink-0" />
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
              className="md:col-span-5 min-h-[46px] px-3.5 bg-[#FFFCF6] border border-[#CFC6B6] rounded-lg text-sm"
            />

            <button
              type="button"
              onClick={handleIdentifyMedicine}
              disabled={identifying || (!idBase64 && !idQuery.trim())}
              className="md:col-span-2 min-h-[46px] px-4 py-2 bg-[#315B4B] hover:bg-[#26483B] text-white text-xs font-medium rounded-lg inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              {identifying ? <Loader2 className="w-4 h-4 animate-spin" /> : <Sparkles className="w-4 h-4" />}
              <span>{identifying ? 'Reading...' : 'Identify'}</span>
            </button>
          </div>

          {idError && (
            <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#9E2A2B] px-3.5 py-2.5 rounded-md text-xs">
              {idError}
            </div>
          )}

          {idResult && (
            <div className="bg-[#F3EDE2] border border-[#DDD5C7] rounded-lg p-4 space-y-4">
              <div className="flex items-start gap-2 bg-[#D0B17B]/18 border border-[#D0B17B] text-[#6D5020] px-3 py-2 rounded text-xs">
                <AlertTriangle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{idResult.authenticityNotice}</span>
              </div>

              {/* Clearly Separate Catalogue Details vs Batch Details */}
              <div className="grid grid-cols-1 md:grid-cols-2 gap-4 text-xs">
                <div className="bg-[#FFFCF6] border border-[#DDD5C7] rounded-md p-3.5 space-y-1.5">
                  <p className="font-semibold text-[#30342F] text-sm">
                    Medicine Catalogue Details
                  </p>
                  <p>
                    <span className="text-[#5A6056]">Brand:</span>{' '}
                    <strong>{idResult.brandName || 'Not clearly visible'}</strong>
                  </p>
                  <p>
                    <span className="text-[#5A6056]">Generic Salt:</span>{' '}
                    <strong>{idResult.genericComposition || 'Verify manually'}</strong>
                  </p>
                  <p>
                    <span className="text-[#5A6056]">Strength & Form:</span>{' '}
                    {[idResult.strength, idResult.dosageForm].filter(Boolean).join(' · ') || '—'}
                  </p>
                  <p>
                    <span className="text-[#5A6056]">Pack Size:</span>{' '}
                    {idResult.packSize || selectedCatalogue?.packSize || 'Not printed'}
                  </p>
                  <p>
                    <span className="text-[#5A6056]">Manufacturer:</span>{' '}
                    {idResult.manufacturer || selectedCatalogue?.manufacturer || 'Not visible'}
                  </p>
                </div>

                <div className="bg-[#FFFCF6] border border-[#DDD5C7] rounded-md p-3.5 space-y-1.5">
                  <p className="font-semibold text-[#30342F] text-sm">
                    Batch & Strip Label Details
                  </p>
                  <p>
                    <span className="text-[#5A6056]">Batch No:</span>{' '}
                    <span className="font-mono font-semibold">
                      {idResult.batchNumber || 'Missing / illegible — enter manually'}
                    </span>
                  </p>
                  <p>
                    <span className="text-[#5A6056]">Expiry Date:</span>{' '}
                    <span className="font-mono font-semibold">
                      {idResult.expiryDate || 'Missing / illegible — verify on strip'}
                    </span>
                  </p>
                  <p>
                    <span className="text-[#5A6056]">Printed MRP:</span>{' '}
                    <span className="font-mono font-semibold">
                      {idResult.mrp ? `₹${idResult.mrp.toFixed(2)}` : 'Not printed / illegible'}
                    </span>
                  </p>
                  {idResult.uncertainFields.length > 0 && (
                    <p className="text-[#854532] pt-1 font-medium">
                      Uncertain fields to verify: {idResult.uncertainFields.join(', ')}
                    </p>
                  )}
                </div>
              </div>

              {/* Multiple Catalogue Matches Selection */}
              {idResult.catalogueMatches.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[#30342F]">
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
                          className={`text-left p-3 rounded-md border text-xs transition-colors ${
                            picked
                              ? 'bg-[#A7B5A0]/25 border-[#315B4B] text-[#30342F]'
                              : 'bg-[#FFFCF6] border-[#DDD5C7] hover:border-[#315B4B]'
                          }`}
                        >
                          <p className="font-semibold">{cat.brandName}</p>
                          <p className="text-[#5A6056]">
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
                  <p className="text-xs text-[#5A6056]">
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
                    className="min-h-[42px] px-4 py-2 bg-[#315B4B] hover:bg-[#26483B] text-white text-xs font-medium rounded-lg inline-flex items-center gap-1.5"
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
          <div className="relative flex-1 min-w-[220px] max-w-md">
            <Search className="w-4 h-4 text-[#5A6056] absolute left-3.5 top-1/2 -translate-y-1/2" />
            <input
              type="text"
              value={search}
              onChange={(e) => setSearch(e.target.value)}
              placeholder={txt.searchStockPlaceholder}
              className="w-full min-h-[46px] pl-10 pr-4 bg-[#FFFCF6] border border-[#CFC6B6] rounded-lg text-sm focus:outline-none focus:ring-2 focus:ring-[#315B4B]"
            />
          </div>

          <VoiceCaptureButton
            compact
            label={lang === 'hi' ? 'बोलकर खोजें' : 'Voice Search'}
            onTranscript={handleVoiceSearch}
            onError={(msg) => setVoiceError(msg)}
          />
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[#EAE3D7] rounded-lg">
            {(
              [
                ['all', `${txt.filterAll} (${filterCounts.all})`],
                ['low', `${txt.filterLow} (${filterCounts.low})`],
                ['expiring', `${txt.filterExpiring} (${filterCounts.expiring})`],
                ['out', `${txt.filterOut} (${filterCounts.out})`],
              ] as const
            ).map(([key, label]) => (
              <button
                key={key}
                type="button"
                onClick={() => setStatusFilter(key)}
                className={`min-h-[38px] px-3 py-1.5 text-xs font-medium rounded-md transition-colors whitespace-nowrap tabular-nums ${
                  statusFilter === key
                    ? 'bg-[#FFFCF6] text-[#30342F] shadow-sm'
                    : 'text-[#5A6056] hover:text-[#30342F]'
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
            className="min-h-[42px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-lg text-xs font-medium text-[#30342F]"
          >
            <option value="all">{lang === 'hi' ? 'सभी प्रकार' : 'All Forms'}</option>
            <option value="tablet">Tablet</option>
            <option value="capsule">Capsule</option>
            <option value="syrup">Syrup</option>
            <option value="injection">Injection</option>
            <option value="gel">Gel / Ointment</option>
          </select>
        </div>
      </div>

      {voiceError && (
        <div className="bg-[#D0B17B]/18 border border-[#D0B17B] text-[#6D5020] px-4 py-2.5 rounded-lg text-xs flex items-center justify-between">
          <span>{voiceError}</span>
          <button type="button" onClick={() => setVoiceError(null)} className="underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Desktop Table / Mobile Cards with Expandable Individual Batches */}
      <div className="fm-card rounded-2xl overflow-hidden">
        <div className="hidden md:grid grid-cols-12 gap-3 px-5 py-3 bg-[#EAE3D7] border-b border-[#DDD5C7] text-xs font-medium text-[#5A6056]">
          <div className="col-span-4">{lang === 'hi' ? 'दवा व साल्ट' : 'Medicine & Composition'}</div>
          <div className="col-span-1 text-right">{lang === 'hi' ? 'मात्रा' : 'Qty'}</div>
          <div className="col-span-2">{lang === 'hi' ? 'निकटतम एक्सपायरी' : 'Earliest Expiry'}</div>
          <div className="col-span-2 text-right">MRP (₹)</div>
          <div className="col-span-3 text-right">{lang === 'hi' ? 'स्थिति' : 'Status'}</div>
        </div>

        <div className="divide-y divide-[#EAE3D7]">
          {filtered.map((med) => {
            const medBatches = medBatchesMap.get(med.id) || [];
            const { batch: activeEarliest, classification: earliestCls } =
              getMedicineEarliestActiveBatch(medBatches);
            const earliest = activeEarliest || medBatches[0];
            const status = getStatusLabel(med, earliestCls);
            const isOpen = expandedMedId === med.id;

            return (
              <div key={med.id}>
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
                  className="w-full text-left px-5 py-4 hover:bg-[#F3EDE2] transition-colors"
                >
                  <div className="hidden md:grid grid-cols-12 gap-3 items-center text-sm">
                    <div className="col-span-4 min-w-0">
                      <p className="font-medium text-[#30342F] truncate">{med.brandName}</p>
                      <p className="text-xs text-[#5A6056] truncate">
                        {med.composition} · {med.strength} · {med.dosageForm}
                      </p>
                    </div>
                    <div className="col-span-1 text-right font-mono tabular-nums font-medium text-[#30342F]">
                      {med.totalQty}
                    </div>
                    <div className="col-span-2 font-mono tabular-nums text-xs text-[#5A6056]">
                      {earliest ? earliest.expiryDate : '—'}
                    </div>
                    <div className="col-span-2 text-right font-mono tabular-nums text-[#30342F]">
                      ₹{med.mrp.toFixed(2)}
                    </div>
                    <div className="col-span-3 flex items-center justify-end gap-2">
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[0.6875rem] font-medium whitespace-nowrap ${status.cls}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full shrink-0 ${status.dot}`} />
                        {status.text}
                      </span>
                      {isOpen ? (
                        <ChevronUp className="w-4 h-4 text-[#5A6056] shrink-0" />
                      ) : (
                        <ChevronDown className="w-4 h-4 text-[#5A6056] shrink-0" />
                      )}
                    </div>
                  </div>

                  <div className="md:hidden space-y-1.5">
                    <div className="flex items-start justify-between gap-2">
                      <div>
                        <p className="font-medium text-[#30342F] text-base">{med.brandName}</p>
                        <p className="text-xs text-[#5A6056]">
                          {med.composition} · {med.strength}
                        </p>
                      </div>
                      <span
                        className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-[0.6875rem] font-medium shrink-0 ${status.cls}`}
                      >
                        <span className={`w-1.5 h-1.5 rounded-full ${status.dot}`} />
                        {status.text}
                      </span>
                    </div>
                    <div className="flex items-center justify-between text-xs text-[#5A6056] pt-1 font-mono tabular-nums">
                      <span>Qty: {med.totalQty}</span>
                      <span>MRP: ₹{med.mrp.toFixed(2)}</span>
                      <span>Exp: {earliest ? earliest.expiryDate : '—'}</span>
                    </div>
                  </div>
                </button>

                {isOpen && (
                  <div className="px-5 pb-5 pt-2 bg-[#F3EDE2] border-t border-[#EAE3D7] space-y-3">
                    <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
                      <p className="text-xs font-medium text-[#5A6056]">
                        {med.manufacturer} · Last updated: {med.updatedAtLabel || med.lastVerifiedAt} ·{' '}
                        {medBatches.length} {lang === 'hi' ? 'बैच' : 'batch record(s)'}
                      </p>
                      <button
                        type="button"
                        onClick={() => onEditInStockManagement(med.id)}
                        className="min-h-[38px] px-3.5 py-1.5 bg-[#315B4B] hover:bg-[#26483B] text-white text-xs font-medium rounded-md self-start sm:self-auto whitespace-nowrap"
                      >
                        {txt.openToEdit}
                      </button>
                    </div>

                    <div className="overflow-x-auto bg-[#FFFCF6] border border-[#DDD5C7] rounded-md">
                      <table className="w-full text-left border-collapse text-xs">
                        <thead>
                          <tr className="border-b border-[#DDD5C7] bg-[#EAE3D7] text-[#5A6056]">
                            <th className="py-2.5 px-3">Batch No.</th>
                            <th className="py-2.5 px-3">Expiry Date</th>
                            <th className="py-2.5 px-3 text-right">Qty</th>
                            <th className="py-2.5 px-3 text-right">Purchase Cost</th>
                            <th className="py-2.5 px-3 text-right">MRP</th>
                            <th className="py-2.5 px-3">Supplier</th>
                            <th className="py-2.5 px-3">Last Updated</th>
                          </tr>
                        </thead>
                        <tbody className="divide-y divide-[#EAE3D7]">
                          {medBatches.map((b) => {
                            const bCls = classifyBatchExpiry(b);
                            const expiryCls =
                              bCls.bucket === 'inactive'
                                ? 'text-[#5A6056]'
                                : bCls.bucket === 'expired'
                                ? 'text-[#9E2A2B] font-semibold'
                                : bCls.bucket === 'expiring_30'
                                ? 'text-[#854532] font-semibold'
                                : bCls.bucket === 'expiring_90'
                                ? 'text-[#7A5B22] font-medium'
                                : 'text-[#30342F]';
                            const expiryLabel =
                              bCls.bucket === 'inactive'
                                ? b.status === 'rescued'
                                  ? 'Rescued'
                                  : b.status === 'returned'
                                  ? 'Returned'
                                  : 'Depleted'
                                : bCls.bucket === 'expired'
                                ? `Expired (${Math.abs(bCls.daysLeft)}d ago)`
                                : `${bCls.daysLeft}d`;
                            return (
                              <tr key={b.id}>
                                <td className="py-2.5 px-3 font-mono font-medium text-[#30342F]">
                                  {b.batchNumber}
                                </td>
                                <td className={`py-2.5 px-3 font-mono tabular-nums ${expiryCls}`}>
                                  {b.expiryDate} ({expiryLabel})
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums font-medium">
                                  {b.quantity}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                                  ₹{b.purchasePrice.toFixed(2)}
                                </td>
                                <td className="py-2.5 px-3 text-right font-mono tabular-nums">
                                  ₹{b.mrp.toFixed(2)}
                                </td>
                                <td className="py-2.5 px-3 text-[#5A6056]">{b.supplierName}</td>
                                <td className="py-2.5 px-3 font-mono text-[#5A6056]">
                                  {b.lastUpdated}
                                </td>
                              </tr>
                            );
                          })}
                          {medBatches.length === 0 && (
                            <tr>
                              <td colSpan={7} className="py-4 px-3 text-center text-[#5A6056]">
                                No batch records yet for this medicine.
                              </td>
                            </tr>
                          )}
                        </tbody>
                      </table>
                    </div>
                  </div>
                )}
              </div>
            );
          })}

          {filtered.length === 0 && (
            <div className="px-5 py-12 text-center space-y-3 text-sm text-[#5A6056] bg-[#FAF6EE]">
              <BotanicalEmptyIllustration />
              <p>
                {lang === 'hi'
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
