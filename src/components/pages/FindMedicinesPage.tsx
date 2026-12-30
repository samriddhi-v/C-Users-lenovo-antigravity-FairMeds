import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  FileSearch,
  Loader2,
  MapPin,
  ShieldAlert,
  Store,
} from 'lucide-react';
import { postJson } from '../../lib/apiClient';
import { CENTRAL_MEDICINE_CATALOGUE, findCatalogueMatches } from '../../lib/catalogue';
import { listingMatchesMedicineQuery } from '../../lib/medicineSearch';
import { getVerificationFreshness } from '../../lib/demoStore';
import {
  applyDemoPharmacyLocations,
  DEFAULT_DEMO_SEARCH_LOCALITY_ID,
  DEMO_BENGALURU_LOCALITIES,
  getDemoLocalityById,
  resolveDemoLocality,
} from '../../lib/demoEcosystem';
import {
  calculateDistanceKm,
  DISTANCE_DISCLAIMER,
  extractValidCoordinates,
  formatDistance,
  matchesMaxDistanceKm,
} from '../../lib/location';
import {
  formatIntervalsLabel,
  formatTransitionLabel,
} from '../../lib/operatingHours';
import type { EvaluatedOperatingStatus } from '../../types/operatingHours';
import { getText } from '../../lib/i18n';
import type { Language, MedicineItem, PublicAvailabilityItem } from '../../types/fairmeds';
import { UploadMotifIllustration } from '../BotanicalGraphics';
import { MedicineSearchBox } from '../MedicineSearchBox';

interface FindMedicinesPageProps {
  lang: Language;
  medicines: MedicineItem[];
  publicAvailability: PublicAvailabilityItem[];
  isPreviewMode?: boolean;
  getOperatingStatus?: (pharmacyId: string) => EvaluatedOperatingStatus;
  onVerifyToday: (medicineId: string) => Promise<void>;
  onOpenPatientPortal?: () => void;
}

interface ScannedMedicineEntry {
  brandOrWrittenName: string;
  likelyComposition: string;
  strength?: string;
  dosageForm?: string;
  searchKeyword: string;
  legibility: 'clear' | 'uncertain';
}

interface UncertainRxEntry {
  rawSnippet: string;
  reason: string;
}

export const FindMedicinesPage: React.FC<FindMedicinesPageProps> = ({
  lang,
  medicines,
  publicAvailability,
  isPreviewMode = false,
  getOperatingStatus,
  onVerifyToday,
  onOpenPatientPortal,
}) => {
  const txt = getText(lang);
  const hi = lang === 'hi';
  const [mode, setMode] = useState<'search' | 'manage'>('search');
  const [queryText, setQueryText] = useState('');
  const [selectedLocalityId, setSelectedLocalityId] = useState<string>(
    DEFAULT_DEMO_SEARCH_LOCALITY_ID
  );
  const [localityInput, setLocalityInput] = useState('');
  const [localityError, setLocalityError] = useState<string | null>(null);
  const [maxDistanceKm, setMaxDistanceKm] = useState<number | null>(null);
  const [sortByDistance, setSortByDistance] = useState(true);
  const [rxFileName, setRxFileName] = useState('');
  const [rxBase64, setRxBase64] = useState<string | undefined>();
  const [rxMime, setRxMime] = useState<string | undefined>();
  const [rxScanning, setRxScanning] = useState(false);
  const [rxSummary, setRxSummary] = useState('');
  const [rxClearItems, setRxClearItems] = useState<ScannedMedicineEntry[]>([]);
  const [rxUncertainItems, setRxUncertainItems] = useState<UncertainRxEntry[]>([]);
  const [rxNotice, setRxNotice] = useState<string | null>(null);
  const [rxError, setRxError] = useState<string | null>(null);
  const [imageClearedNotice, setImageClearedNotice] = useState(false);
  const [verifyingId, setVerifyingId] = useState<string | null>(null);

  const selectedLocality = useMemo(
    () => (isPreviewMode ? getDemoLocalityById(selectedLocalityId) : null),
    [isPreviewMode, selectedLocalityId]
  );

  const originCoords = useMemo(
    () =>
      selectedLocality
        ? { latitude: selectedLocality.latitude, longitude: selectedLocality.longitude }
        : null,
    [selectedLocality]
  );

  const normalizedAvailability = useMemo(
    () => (isPreviewMode ? applyDemoPharmacyLocations(publicAvailability) : publicAvailability),
    [isPreviewMode, publicAvailability]
  );

  const catalogueMatches = useMemo(() => findCatalogueMatches(queryText), [queryText]);
  const catalogueMatch = catalogueMatches[0] || null;

  const matchingStoreInventory = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return [];
    return medicines.filter(
      (m) => m.brandName.toLowerCase().includes(q) || m.composition.toLowerCase().includes(q)
    );
  }, [medicines, queryText]);

  const filteredAvailability = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (isPreviewMode && localityError) return [];
    return normalizedAvailability
      .map((item) => ({
        item,
        distanceKm: calculateDistanceKm(
          originCoords,
          extractValidCoordinates(item.latitude, item.longitude)
        ),
        opStatus: getOperatingStatus ? getOperatingStatus(item.pharmacyId) : null,
      }))
      .filter(({ item, distanceKm, opStatus }) => {
        if (opStatus && !opStatus.isOpen) return false;
        if (q) {
          const matchesQuery =
            listingMatchesMedicineQuery(item, q) || item.locality.toLowerCase().includes(q);
          if (!matchesQuery) return false;
          if (!item.inStock) return false;
        }
        if (maxDistanceKm !== null && originCoords && !matchesMaxDistanceKm(distanceKm, maxDistanceKm)) {
          return false;
        }
        return true;
      })
      .sort((a, b) => {
        if (sortByDistance && originCoords) {
          if (a.distanceKm !== null && b.distanceKm !== null && a.distanceKm !== b.distanceKm) {
            return a.distanceKm - b.distanceKm;
          }
          if ((a.distanceKm !== null) !== (b.distanceKm !== null)) {
            return a.distanceKm !== null ? -1 : 1;
          }
        }
        if (a.item.inStock !== b.item.inStock) return a.item.inStock ? -1 : 1;
        return a.item.storeName.localeCompare(b.item.storeName);
      });
  }, [
    normalizedAvailability,
    queryText,
    originCoords,
    getOperatingStatus,
    isPreviewMode,
    localityError,
    maxDistanceKm,
    sortByDistance,
  ]);

  const handleRxUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setRxFileName(f.name);
    setRxMime(f.type || 'image/jpeg');
    setRxError(null);
    setImageClearedNotice(false);
    const r = new FileReader();
    r.onload = () => {
      const s = String(r.result || '');
      setRxBase64(s.includes(',') ? s.split(',')[1] : s);
    };
    r.readAsDataURL(f);
  };

  const handleScanRx = async (overrideText?: string) => {
    const textInput = overrideText ?? (!rxBase64 ? queryText.trim() : '');
    if (!rxBase64 && !textInput) {
      setRxError('Please upload a prescription image/PDF or type prescription text in the search bar.');
      return;
    }

    setRxScanning(true);
    setRxNotice(null);
    setRxError(null);
    setRxClearItems([]);
    setRxUncertainItems([]);

    try {
      const data = await postJson<{
        detectedTextSummary?: string;
        extractedMedicines?: ScannedMedicineEntry[];
        uncertainItems?: UncertainRxEntry[];
        pharmacistReviewNote?: string;
      }>('/api/ai/scan-prescription', {
        fileBase64: rxBase64,
        mimeType: rxMime,
        textContent: textInput || undefined,
      });
      if (!Array.isArray(data.extractedMedicines)) {
        throw new Error('Could not extract readable items from prescription.');
      }

      const items = data.extractedMedicines as ScannedMedicineEntry[];
      setRxSummary(data.detectedTextSummary || '');
      setRxClearItems(items);
      setRxUncertainItems(Array.isArray(data.uncertainItems) ? data.uncertainItems : []);
      setRxNotice(
        data.pharmacistReviewNote ||
          'For medicine availability only. Pharmacist verification is required before dispensing; no medical advice or clinical substitution is provided.'
      );
      if (items[0]?.searchKeyword) {
        setQueryText(items[0].searchKeyword);
      }
    } catch (err) {
      setRxError(
        err instanceof Error ? err.message : 'Prescription reading failed. Please type medicine names directly.'
      );
    } finally {
      if (rxBase64) {
        setRxBase64(undefined);
        setRxMime(undefined);
        setRxFileName('');
        setImageClearedNotice(true);
      }
      setRxScanning(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-[var(--fm-border)] flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--fm-heading)] font-display">
            {txt.findTitle}
          </h1>
          <p className="text-sm text-[var(--fm-text-soft)] mt-1">{txt.findDesc}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <div className="inline-flex items-center gap-1 p-1 bg-[var(--fm-surface-alt)] border border-[var(--fm-border)] rounded-lg">
            <button
              type="button"
              onClick={() => setMode('search')}
              className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                mode === 'search'
                  ? 'bg-[var(--fm-surface)] text-[var(--fm-heading)] shadow-sm'
                  : 'text-[var(--fm-muted)] hover:text-[var(--fm-heading)]'
              }`}
            >
              {txt.patientViewBtn}
            </button>
            <button
              type="button"
              onClick={() => setMode('manage')}
              className={`min-h-[38px] px-3.5 py-1.5 text-xs font-semibold rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                mode === 'manage'
                  ? 'bg-[var(--fm-surface)] text-[var(--fm-heading)] shadow-sm'
                  : 'text-[var(--fm-muted)] hover:text-[var(--fm-heading)]'
              }`}
            >
              {txt.pharmacistViewBtn}
            </button>
          </div>

          {onOpenPatientPortal && (
            <button
              type="button"
              onClick={onOpenPatientPortal}
              className="min-h-[42px] px-3.5 py-1.5 text-xs font-semibold text-[var(--fm-accent)] bg-[var(--fm-surface)] hover:bg-[var(--fm-hover)] border border-[var(--fm-cyan-border)] rounded-lg whitespace-nowrap cursor-pointer transition-colors"
            >
              {hi ? 'मरीज़ पोर्टल (/patient) →' : 'Open Patient Portal (/patient) →'}
            </button>
          )}
        </div>
      </div>

      {mode === 'search' ? (
        <div className="space-y-6">
          {/* Search & Prescription Scan */}
          <section
            className="fm-card rounded-2xl p-5 sm:p-6 space-y-4 border-[var(--fm-cyan-border)]"
            style={{ background: 'var(--fm-gradient-card-tinted)' }}
          >
            <div className="flex items-center gap-4">
              <div className="hidden sm:block shrink-0">
                <UploadMotifIllustration variant="prescription" />
              </div>
              <div className="flex-1 min-w-0 space-y-2.5">
                <MedicineSearchBox
                  value={queryText}
                  onChange={setQueryText}
                  listings={filteredAvailability.map((entry) => entry.item)}
                  listingsLoaded
                  lang={lang}
                  placeholder="Search by medicine name, brand, composition, or paste prescription line..."
                  ariaLabel="Search medicine name"
                  inputClassName="w-full min-h-[48px] pl-10 pr-10 bg-[var(--fm-input-bg)] border border-[var(--fm-border-strong)] rounded-xl text-sm text-[var(--fm-text)]"
                />

                {isPreviewMode && (
                  <div className="flex flex-wrap items-center gap-2 text-xs">
                    <label className="inline-flex items-center gap-1.5 bg-[var(--fm-surface)] border border-[var(--fm-border-strong)] rounded-lg px-2.5 min-h-[38px]">
                      <MapPin className="w-3.5 h-3.5 text-[var(--fm-accent)] shrink-0" />
                      <select
                        value={selectedLocalityId}
                        onChange={(e) => {
                          const loc = getDemoLocalityById(e.target.value);
                          if (!loc) return;
                          setSelectedLocalityId(loc.id);
                          setLocalityInput(loc.name);
                          setLocalityError(null);
                        }}
                        aria-label={hi ? 'बेंगलुरु का इलाका चुनें' : 'Select Bengaluru locality'}
                        className="bg-transparent font-medium text-[var(--fm-text)] focus:outline-none cursor-pointer"
                      >
                        {DEMO_BENGALURU_LOCALITIES.map((loc) => (
                          <option key={loc.id} value={loc.id}>
                            {loc.name}, Bengaluru
                          </option>
                        ))}
                      </select>
                    </label>

                    <input
                      type="text"
                      value={localityInput}
                      list="find-meds-localities"
                      onChange={(e) => {
                        const raw = e.target.value;
                        setLocalityInput(raw);
                        if (!raw.trim()) {
                          setLocalityError(null);
                          return;
                        }
                        const match = resolveDemoLocality(raw);
                        if (match) {
                          setSelectedLocalityId(match.id);
                          setLocalityError(null);
                        } else {
                          setLocalityError(
                            hi
                              ? `"${raw.trim()}" समर्थित बेंगलुरु इलाका नहीं है। कृपया सूची से चुनें।`
                              : `"${raw.trim()}" is not a supported Bengaluru demo locality. Please select one from the list.`
                          );
                        }
                      }}
                      placeholder={hi ? 'इलाका टाइप करें…' : 'Type locality…'}
                      aria-label={hi ? 'इलाका खोजें' : 'Type a Bengaluru locality'}
                      className="min-h-[38px] px-3 bg-[var(--fm-input-bg)] border border-[var(--fm-border-strong)] rounded-lg text-[var(--fm-text)] placeholder:text-[var(--fm-muted)] w-44"
                    />
                    <datalist id="find-meds-localities">
                      {DEMO_BENGALURU_LOCALITIES.map((loc) => (
                        <option key={loc.id} value={loc.name} />
                      ))}
                    </datalist>

                    <select
                      value={maxDistanceKm === null ? '' : String(maxDistanceKm)}
                      onChange={(e) => setMaxDistanceKm(e.target.value ? Number(e.target.value) : null)}
                      aria-label={hi ? 'अधिकतम दूरी' : 'Maximum approximate distance'}
                      className="min-h-[38px] px-2.5 bg-[var(--fm-surface)] border border-[var(--fm-border-strong)] rounded-lg font-medium text-[var(--fm-text)] cursor-pointer"
                    >
                      <option value="">{hi ? 'कोई भी दूरी' : 'Any distance'}</option>
                      <option value="5">{hi ? '5 किमी तक' : 'Within 5 km'}</option>
                      <option value="8">{hi ? '8 किमी तक' : 'Within 8 km'}</option>
                      <option value="10">{hi ? '10 किमी तक' : 'Within 10 km'}</option>
                      <option value="15">{hi ? '15 किमी तक' : 'Within 15 km'}</option>
                    </select>

                    <button
                      type="button"
                      onClick={() => setSortByDistance((v) => !v)}
                      className={`min-h-[38px] px-2.5 rounded-lg border font-medium cursor-pointer ${
                        sortByDistance
                          ? 'bg-[var(--fm-primary-bg)] border-[var(--fm-primary-bg)] text-[var(--fm-primary-fg)]'
                          : 'bg-[var(--fm-surface)] border-[var(--fm-border-strong)] text-[var(--fm-text)]'
                      }`}
                    >
                      {hi ? 'दूरी क्रम' : 'Nearest First'}
                    </button>
                  </div>
                )}

                {isPreviewMode && localityError && (
                  <p role="alert" className="text-xs text-[var(--fm-warn-fg)] flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>{localityError}</span>
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <label className="min-h-[40px] px-3.5 py-2 bg-[var(--fm-surface-alt)] hover:bg-[var(--fm-hover)] border border-[var(--fm-border-strong)] rounded-lg text-xs font-semibold text-[var(--fm-text)] cursor-pointer inline-flex items-center gap-2 transition-colors">
                  <FileSearch className="w-4 h-4 text-[var(--fm-accent)] shrink-0" />
                  <span className="truncate max-w-[200px]">
                    {rxFileName || 'Upload Prescription Image / PDF'}
                  </span>
                  <input type="file" accept="image/*,.pdf" onChange={handleRxUpload} className="hidden" />
                </label>
                <button
                  type="button"
                  onClick={() => handleScanRx()}
                  disabled={rxScanning || (!rxBase64 && !queryText.trim())}
                  className="min-h-[40px] px-4 py-2 fm-btn-primary text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50 cursor-pointer"
                >
                  {rxScanning && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                  <span>{rxScanning ? 'Reading...' : 'Read Prescription'}</span>
                </button>
                <button
                  type="button"
                  onClick={() => {
                    const sample = 'Tab Dolo 650, Cap Pan-D, Tab Telma 40';
                    setQueryText(sample);
                    handleScanRx(sample);
                  }}
                  className="min-h-[40px] px-3 py-2 fm-btn-secondary text-xs font-medium rounded-lg cursor-pointer"
                >
                  Sample Rx Text
                </button>
              </div>
              <p className="text-xs text-[var(--fm-text-soft)] flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-[var(--fm-terracotta-fg)] shrink-0" />
                <span>Availability lookup only — no diagnosis, advice, or substitution.</span>
              </p>
            </div>

            {imageClearedNotice && (
              <p className="text-[0.6875rem] font-medium text-[var(--fm-success-fg)] bg-[var(--fm-success-bg)] border border-[var(--fm-success-border)] px-3 py-2 rounded-lg">
                Privacy notice: Uploaded prescription file was cleared from active session immediately after reading.
              </p>
            )}

            {rxError && (
              <div className="bg-[var(--fm-danger-bg)] border border-[var(--fm-danger-border)] text-[var(--fm-danger-fg)] px-3.5 py-2.5 rounded-lg text-xs">
                {rxError}
              </div>
            )}

            {(rxNotice || rxClearItems.length > 0 || rxUncertainItems.length > 0) && (
              <div className="bg-[var(--fm-surface)] border border-[var(--fm-border)] rounded-xl p-4 space-y-3">
                {rxNotice && (
                  <p className="text-xs font-medium text-[var(--fm-info-fg)] bg-[var(--fm-info-bg)]/60 border border-[var(--fm-info-border)] rounded-lg px-3 py-2 flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{rxNotice}</span>
                  </p>
                )}

                {rxSummary && (
                  <p className="text-xs text-[var(--fm-text-soft)]">
                    <strong className="text-[var(--fm-heading)]">Detected text:</strong> {rxSummary}
                  </p>
                )}

                {rxClearItems.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-[var(--fm-heading)]">
                      Detected Medicines (edit search text if needed, then click Check Availability):
                    </p>
                    <div className="space-y-2">
                      {rxClearItems.map((entry, idx) => (
                        <div
                          key={idx}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[var(--fm-surface-2)] border border-[var(--fm-border)] p-3 rounded-lg text-xs"
                        >
                          <div className="flex-1 flex flex-wrap items-center gap-2">
                            <input
                              value={entry.searchKeyword}
                              onChange={(e) => {
                                const next = [...rxClearItems];
                                next[idx] = { ...next[idx], searchKeyword: e.target.value };
                                setRxClearItems(next);
                              }}
                              className="px-2.5 py-1.5 border border-[var(--fm-border-strong)] rounded-lg font-semibold w-full sm:w-44"
                            />
                            <span className="text-[var(--fm-muted)]">
                              {entry.likelyComposition} {entry.strength ? `· ${entry.strength}` : ''}{' '}
                              {entry.dosageForm ? `· ${entry.dosageForm}` : ''}
                            </span>
                            {entry.legibility === 'uncertain' && (
                              <span className="text-[var(--fm-warn-fg)] font-semibold">
                                (Check handwriting)
                              </span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setQueryText(entry.searchKeyword)}
                            className="min-h-[36px] px-3.5 py-1.5 fm-btn-primary rounded-lg font-semibold self-start sm:self-auto whitespace-nowrap cursor-pointer"
                          >
                            Check Availability
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {rxUncertainItems.length > 0 && (
                  <div className="bg-[var(--fm-warn-bg)] border border-[var(--fm-warn-border)] rounded-lg p-3 space-y-1.5 text-xs">
                    <p className="font-semibold text-[var(--fm-warn-fg)] flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                      <span>Uncertain / Illegible Lines (Requires Pharmacist Visual Check):</span>
                    </p>
                    {rxUncertainItems.map((u, i) => (
                      <p key={i} className="text-[var(--fm-warn-fg)]">
                        “{u.rawSnippet}” — {u.reason}
                      </p>
                    ))}
                  </div>
                )}
              </div>
            )}
          </section>

          {/* Store's Own Verified Stock Match */}
          {matchingStoreInventory.length > 0 && (
            <section className="bg-[var(--fm-success-bg)]/65 border border-[var(--fm-success-border)] rounded-2xl p-4 sm:p-5 space-y-3">
              <p className="text-xs font-semibold text-[var(--fm-success-fg)]">
                Your Pharmacy Stock Match ({matchingStoreInventory.length})
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {matchingStoreInventory.map((med) => {
                  const freshness = getVerificationFreshness(med.lastVerifiedAt, lang);
                  return (
                    <div
                      key={med.id}
                      className="bg-[var(--fm-surface)] border border-[var(--fm-success-border)] rounded-xl p-3.5 text-xs flex items-center justify-between gap-2"
                    >
                      <div className="min-w-0">
                        <p className="font-semibold text-[var(--fm-heading)] truncate">{med.brandName}</p>
                        <p className="text-[var(--fm-muted)] truncate mt-0.5">
                          {med.composition} · {freshness.label}
                        </p>
                      </div>
                      <span
                        className={`font-mono font-semibold tabular-nums shrink-0 px-2 py-0.5 rounded ${
                          med.totalQty > 0
                            ? 'bg-[var(--fm-success-bg)] text-[var(--fm-success-fg)]'
                            : 'bg-[var(--fm-danger-bg)] text-[var(--fm-danger-fg)]'
                        }`}
                      >
                        {med.totalQty > 0 ? `${med.totalQty} left` : 'Out'}
                      </span>
                    </div>
                  );
                })}
              </div>
            </section>
          )}

          {/* Central Catalogue Information */}
          {(catalogueMatch || queryText.trim() === '') && (
            <section className="bg-[var(--fm-info-bg)]/50 border border-[var(--fm-info-border)] rounded-2xl p-5 space-y-2.5">
              <p className="text-xs font-semibold text-[var(--fm-info-fg)]">
                Central Medicine Catalogue Reference (Standard Metadata)
              </p>
              {catalogueMatch ? (
                <div className="space-y-1.5">
                  <div className="flex flex-wrap items-baseline justify-between gap-2">
                    <h2 className="text-base font-semibold text-[var(--fm-heading)]">
                      {catalogueMatch.brandName} ({catalogueMatch.strength})
                    </h2>
                    <span className="font-mono text-sm font-semibold text-[var(--fm-info-fg)] tabular-nums">
                      MRP ₹{catalogueMatch.mrp.toFixed(2)}
                    </span>
                  </div>
                  <p className="text-xs text-[var(--fm-text-soft)]">
                    Composition: {catalogueMatch.composition} · Form: {catalogueMatch.dosageForm} ·{' '}
                    {catalogueMatch.packSize} · {catalogueMatch.manufacturer}
                  </p>
                </div>
              ) : (
                <div className="flex flex-wrap gap-2 pt-1">
                  {CENTRAL_MEDICINE_CATALOGUE.slice(0, 5).map((c) => (
                    <button
                      key={c.barcode}
                      type="button"
                      onClick={() => setQueryText(c.brandName.split(' ')[0])}
                      className="px-3 py-1.5 bg-[var(--fm-surface)] hover:bg-[var(--fm-hover)] border border-[var(--fm-info-border)] rounded-lg text-xs font-medium text-[var(--fm-heading)] cursor-pointer transition-colors"
                    >
                      {c.brandName}
                    </button>
                  ))}
                </div>
              )}
            </section>
          )}

          {/* Nearby Pharmacy Availability with Freshness Status */}
          <section className="space-y-3">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-1">
              <h2 className="text-sm font-semibold text-[var(--fm-heading)]">
                Nearby Pharmacy Availability ({filteredAvailability.length})
              </h2>
              <span className="text-xs text-[var(--fm-muted)]">
                {isPreviewMode
                  ? hi
                    ? DISTANCE_DISCLAIMER.hi
                    : DISTANCE_DISCLAIMER.en
                  : 'Verified timestamps shown — older records are marked uncertain'}
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredAvailability.map(({ item, distanceKm, opStatus }) => {
                const freshness = getVerificationFreshness(item.lastVerifiedAt, lang);
                const freshCls =
                  freshness.tone === 'fresh'
                    ? 'text-[var(--fm-success-fg)]'
                    : freshness.tone === 'aging'
                    ? 'text-[var(--fm-warn-fg)]'
                    : 'text-[var(--fm-muted)]';
                const hoursText = opStatus
                  ? formatTransitionLabel(opStatus.nextScheduledTransition, lang) ||
                    formatIntervalsLabel(opStatus.todayIntervals, opStatus.todayClosed, lang)
                  : item.timings;

                return (
                  <article
                    key={item.id}
                    className="fm-card fm-card-interactive rounded-2xl p-4 sm:p-5 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div className="min-w-0">
                          <h3 className="text-base font-semibold text-[var(--fm-heading)]">
                            {item.brandName}
                          </h3>
                          <p className="text-xs text-[var(--fm-muted)] mt-0.5">
                            {item.composition} · {item.strength} · {item.dosageForm}
                          </p>
                        </div>
                        <span className="font-mono text-sm font-semibold text-[var(--fm-heading)] tabular-nums shrink-0">
                          ₹{item.mrp.toFixed(2)}
                        </span>
                      </div>

                      <div className="mt-3 pt-2.5 border-t border-[var(--fm-border-soft)] text-xs text-[var(--fm-muted)] space-y-1">
                        <div className="flex items-center justify-between gap-2">
                          <p className="font-semibold text-[var(--fm-text)] flex items-center gap-1.5 min-w-0">
                            <Store className="w-3.5 h-3.5 text-[var(--fm-accent)] shrink-0" />
                            <span className="truncate">{item.storeName}</span>
                          </p>
                          {distanceKm !== null && (
                            <span className="font-mono text-[11px] font-semibold text-[var(--fm-heading)] tabular-nums shrink-0">
                              {formatDistance(distanceKm, lang)}
                            </span>
                          )}
                        </div>
                        <p className="flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-[var(--fm-muted)] shrink-0" />
                          <span>
                            {item.locality}, {item.city}
                            {opStatus
                              ? ` · ${
                                  opStatus.statusSource === 'manual_override'
                                    ? hi
                                      ? 'अस्थायी रूप से खुला'
                                      : 'Open (temporary)'
                                    : hi
                                    ? 'अभी खुला'
                                    : 'Open now'
                                }`
                              : ''}
                            {hoursText ? ` · ${hoursText}` : ''}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="pt-2.5 border-t border-[var(--fm-border-soft)] flex flex-wrap items-center justify-between gap-2 text-xs">
                      <span
                        className={`font-semibold px-2 py-0.5 rounded border ${
                          item.inStock
                            ? 'bg-[var(--fm-success-bg)] border-[var(--fm-success-border)] text-[var(--fm-success-fg)]'
                            : 'bg-[var(--fm-danger-bg)] border-[var(--fm-danger-border)] text-[var(--fm-danger-fg)]'
                        }`}
                      >
                        {item.inStock ? 'Reported In Stock' : 'Out of Stock'}
                      </span>
                      <span className={`inline-flex items-center gap-1 font-medium ${freshCls}`}>
                        <Clock className="w-3.5 h-3.5 shrink-0" />
                        <span>{freshness.label}</span>
                      </span>
                    </div>
                  </article>
                );
              })}

              {filteredAvailability.length === 0 && (
                <div className="col-span-full fm-card rounded-2xl p-8 text-center text-sm text-[var(--fm-muted)]">
                  {localityError
                    ? localityError
                    : `No currently open nearby pharmacy listings matched “${queryText}”.`}
                </div>
              )}
            </div>
          </section>
        </div>
      ) : (
        /* Pharmacist Availability Verification Manager */
        <section className="fm-card rounded-2xl overflow-hidden">
          <div className="px-5 py-4 bg-[var(--fm-surface-alt)] border-b border-[var(--fm-border)]">
            <h2 className="text-base font-semibold text-[var(--fm-heading)]">
              Verify Your Store’s Live Availability
            </h2>
            <p className="text-xs text-[var(--fm-text-soft)] mt-0.5">
              Patients see when your store last confirmed availability. Click Verify Today for items on your shelf.
            </p>
          </div>
          <div className="divide-y divide-[var(--fm-border-soft)]">
            {medicines.map((med) => {
              const freshness = getVerificationFreshness(med.lastVerifiedAt, lang);
              const freshCls =
                freshness.tone === 'fresh'
                  ? 'text-[var(--fm-success-fg)]'
                  : freshness.tone === 'aging'
                  ? 'text-[var(--fm-warn-fg)]'
                  : 'text-[var(--fm-muted)]';
              return (
                <div
                  key={med.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--fm-heading)]">{med.brandName}</p>
                    <p className="text-xs text-[var(--fm-muted)] mt-0.5 tabular-nums">
                      Qty: <strong className="font-mono text-[var(--fm-text)]">{med.totalQty}</strong> ·{' '}
                      <span className={`font-medium ${freshCls}`}>{freshness.label}</span> ({med.lastVerifiedAt})
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={verifyingId === med.id}
                    onClick={async () => {
                      setVerifyingId(med.id);
                      await onVerifyToday(med.id);
                      setVerifyingId(null);
                    }}
                    className="min-h-[38px] px-4 py-1.5 fm-btn-primary text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap disabled:opacity-60 cursor-pointer"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
                    <span>{verifyingId === med.id ? 'Updating...' : 'Verify Today'}</span>
                  </button>
                </div>
              );
            })}
            {medicines.length === 0 && (
              <p className="px-5 py-8 text-center text-sm text-[var(--fm-muted)]">
                No medicines available to verify yet.
              </p>
            )}
          </div>
        </section>
      )}
    </div>
  );
};
