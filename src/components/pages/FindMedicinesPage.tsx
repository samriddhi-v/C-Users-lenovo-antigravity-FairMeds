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
import { getText } from '../../lib/i18n';
import type { Language, MedicineItem, PublicAvailabilityItem } from '../../types/fairmeds';
import { UploadMotifIllustration } from '../BotanicalGraphics';
import { MedicineSearchBox } from '../MedicineSearchBox';

interface FindMedicinesPageProps {
  lang: Language;
  medicines: MedicineItem[];
  publicAvailability: PublicAvailabilityItem[];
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
  onVerifyToday,
  onOpenPatientPortal,
}) => {
  const txt = getText(lang);
  const [mode, setMode] = useState<'search' | 'manage'>('search');
  const [queryText, setQueryText] = useState('');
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
    return publicAvailability.filter((item) => {
      if (!q) return true;
      return (
        listingMatchesMedicineQuery(item, q) ||
        item.locality.toLowerCase().includes(q)
      );
    });
  }, [publicAvailability, queryText]);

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
      // Immediately clear uploaded prescription image data from active state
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
      <div className="pb-4 border-b border-[#DDD5C7] flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[#30342F]">{txt.findTitle}</h1>
          <p className="text-sm text-[#5A6056] mt-1">{txt.findDesc}</p>
        </div>

        <div className="flex flex-wrap items-center gap-2 self-start">
          <div className="inline-flex items-center gap-1 p-1 bg-[#EAE3D7] rounded-lg">
            <button
              type="button"
              onClick={() => setMode('search')}
              className={`min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                mode === 'search' ? 'bg-[#FFFCF6] text-[#30342F] shadow-sm' : 'text-[#5A6056]'
              }`}
            >
              {txt.patientViewBtn}
            </button>
            <button
              type="button"
              onClick={() => setMode('manage')}
              className={`min-h-[38px] px-3.5 py-1.5 text-xs font-medium rounded-md whitespace-nowrap ${
                mode === 'manage' ? 'bg-[#FFFCF6] text-[#30342F] shadow-sm' : 'text-[#5A6056]'
              }`}
            >
              {txt.pharmacistViewBtn}
            </button>
          </div>

          {onOpenPatientPortal && (
            <button
              type="button"
              onClick={onOpenPatientPortal}
              className="min-h-[42px] px-3 py-1.5 text-xs font-medium text-[#315B4B] bg-[#FFFCF6] hover:bg-[#F3EDE2] border border-[#CFC6B6] rounded-lg whitespace-nowrap"
            >
              {lang === 'hi' ? 'मरीज़ पोर्टल (/patient) →' : 'Open Patient Portal (/patient) →'}
            </button>
          )}
        </div>
      </div>

      {mode === 'search' ? (
        <div className="space-y-6">
          {/* Search & Prescription Scan */}
          <section
            className="fm-card rounded-2xl p-5 sm:p-6 space-y-4"
            style={{
              background:
                'linear-gradient(150deg, var(--fm-surface) 0%, var(--fm-bg) 65%, rgba(167,181,160,0.22) 100%)',
            }}
          >
            <div className="flex items-center gap-4">
              <div className="hidden sm:block shrink-0">
                <UploadMotifIllustration variant="prescription" />
              </div>
              <div className="flex-1">
                <MedicineSearchBox
                  value={queryText}
                  onChange={setQueryText}
                  listings={publicAvailability}
                  listingsLoaded
                  lang={lang}
                  placeholder="Search by medicine name, brand, composition, or paste prescription line..."
                  ariaLabel="Search medicine name"
                  inputClassName="w-full min-h-[48px] pl-10 pr-10 bg-[#FFFCF6] border border-[#CFC6B6] rounded-xl text-sm text-[#30342F] focus:outline-none focus:ring-2 focus:ring-[#315B4B]"
                />
              </div>
            </div>

            <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
              <div className="flex flex-wrap items-center gap-2">
                <label className="min-h-[40px] px-3.5 py-2 bg-[#EAE3D7] hover:bg-[#DDD5C7] border border-[#CFC6B6] rounded-md text-xs font-medium text-[#30342F] cursor-pointer inline-flex items-center gap-2 transition-colors">
                  <FileSearch className="w-4 h-4 text-[#315B4B]" />
                  <span>{rxFileName || 'Upload Prescription Image / PDF'}</span>
                  <input type="file" accept="image/*,.pdf" onChange={handleRxUpload} className="hidden" />
                </label>
                <button
                  type="button"
                  onClick={() => handleScanRx()}
                  disabled={rxScanning || (!rxBase64 && !queryText.trim())}
                  className="min-h-[40px] px-4 py-2 bg-[#315B4B] hover:bg-[#26483B] text-white text-xs font-medium rounded-md inline-flex items-center gap-1.5 disabled:opacity-50"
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
                  className="min-h-[40px] px-3 py-2 bg-[#FFFCF6] hover:bg-[#EAE3D7] border border-[#CFC6B6] text-xs text-[#5A6056] rounded-md"
                >
                  Sample Rx Text
                </button>
              </div>
              <p className="text-xs text-[#5A6056] flex items-center gap-1.5">
                <ShieldAlert className="w-3.5 h-3.5 text-[#854532]" />
                <span>Availability lookup only — no diagnosis, advice, or substitution.</span>
              </p>
            </div>

            {imageClearedNotice && (
              <p className="text-[0.6875rem] text-[#315B4B] bg-[#A7B5A0]/22 border border-[#A7B5A0] px-3 py-1.5 rounded">
                Privacy notice: Uploaded prescription file was cleared from active session immediately after reading.
              </p>
            )}

            {rxError && (
              <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#9E2A2B] px-3.5 py-2.5 rounded-md text-xs">
                {rxError}
              </div>
            )}

            {(rxNotice || rxClearItems.length > 0 || rxUncertainItems.length > 0) && (
              <div className="bg-[#F3EDE2] border border-[#DDD5C7] rounded-lg p-4 space-y-3">
                {rxNotice && (
                  <p className="text-xs font-medium text-[#315B4B] flex items-start gap-2">
                    <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                    <span>{rxNotice}</span>
                  </p>
                )}

                {rxSummary && (
                  <p className="text-xs text-[#5A6056]">
                    <strong>Detected text:</strong> {rxSummary}
                  </p>
                )}

                {rxClearItems.length > 0 && (
                  <div className="space-y-2">
                    <p className="text-xs font-semibold text-[#30342F]">
                      Detected Medicines (edit search text if needed, then click Check Stock):
                    </p>
                    <div className="space-y-2">
                      {rxClearItems.map((entry, idx) => (
                        <div
                          key={idx}
                          className="flex flex-col sm:flex-row sm:items-center justify-between gap-2 bg-[#FFFCF6] border border-[#DDD5C7] p-2.5 rounded-md text-xs"
                        >
                          <div className="flex-1 flex flex-wrap items-center gap-2">
                            <input
                              value={entry.searchKeyword}
                              onChange={(e) => {
                                const next = [...rxClearItems];
                                next[idx] = { ...next[idx], searchKeyword: e.target.value };
                                setRxClearItems(next);
                              }}
                              className="px-2.5 py-1 border border-[#CFC6B6] rounded bg-[#FFFCF6] font-medium text-[#30342F] w-44"
                            />
                            <span className="text-[#5A6056]">
                              {entry.likelyComposition} {entry.strength ? `· ${entry.strength}` : ''}{' '}
                              {entry.dosageForm ? `· ${entry.dosageForm}` : ''}
                            </span>
                            {entry.legibility === 'uncertain' && (
                              <span className="text-[#854532] font-medium">(Check handwriting)</span>
                            )}
                          </div>
                          <button
                            type="button"
                            onClick={() => setQueryText(entry.searchKeyword)}
                            className="min-h-[34px] px-3 py-1 bg-[#315B4B] text-white rounded font-medium self-start sm:self-auto"
                          >
                            Check Availability
                          </button>
                        </div>
                      ))}
                    </div>
                  </div>
                )}

                {rxUncertainItems.length > 0 && (
                  <div className="bg-[#D0B17B]/18 border border-[#D0B17B] rounded-md p-3 space-y-1.5 text-xs">
                    <p className="font-semibold text-[#6D5020] flex items-center gap-1.5">
                      <AlertTriangle className="w-3.5 h-3.5" />
                      <span>Uncertain / Illegible Lines (Requires Pharmacist Visual Check):</span>
                    </p>
                    {rxUncertainItems.map((u, i) => (
                      <p key={i} className="text-[#6D5020]">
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
            <section className="bg-[#A7B5A0]/22 border border-[#A7B5A0] rounded-lg p-4 space-y-2">
              <p className="text-xs font-semibold text-[#315B4B]">
                Your Pharmacy Stock Match ({matchingStoreInventory.length})
              </p>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5">
                {matchingStoreInventory.map((med) => {
                  const freshness = getVerificationFreshness(med.lastVerifiedAt, lang);
                  return (
                    <div
                      key={med.id}
                      className="bg-[#FFFCF6] border border-[#A7B5A0] rounded-md p-3 text-xs flex items-center justify-between gap-2"
                    >
                      <div>
                        <p className="font-semibold text-[#30342F]">{med.brandName}</p>
                        <p className="text-[#5A6056]">
                          {med.composition} · {freshness.label}
                        </p>
                      </div>
                      <span
                        className={`font-mono font-semibold ${
                          med.totalQty > 0 ? 'text-[#315B4B]' : 'text-[#9E2A2B]'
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
            <section className="bg-[#FFFCF6] border border-[#DDD5C7] rounded-lg p-5 space-y-2">
              <p className="text-xs font-medium text-[#5A6056]">
                Central Medicine Catalogue Reference (Standard Metadata)
              </p>
              {catalogueMatch ? (
                <div className="space-y-1.5">
                  <div className="flex items-baseline justify-between gap-2">
                    <h2 className="text-base font-semibold text-[#30342F]">
                      {catalogueMatch.brandName} ({catalogueMatch.strength})
                    </h2>
                    <span className="font-mono text-sm font-medium text-[#30342F]">
                      MRP ₹{catalogueMatch.mrp.toFixed(2)}
                    </span>
                  </div>
                  <p className="text-xs text-[#5A6056]">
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
                      className="px-3 py-1.5 bg-[#EAE3D7] hover:bg-[#EAE3D7] border border-[#CFC6B6] rounded text-xs text-[#30342F]"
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
            <div className="flex items-center justify-between">
              <h2 className="text-sm font-semibold text-[#30342F]">
                Nearby Pharmacy Availability
              </h2>
              <span className="text-xs text-[#5A6056]">
                Verified timestamps shown — older records are marked uncertain
              </span>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-3.5">
              {filteredAvailability.map((item) => {
                const freshness = getVerificationFreshness(item.lastVerifiedAt, lang);
                const freshCls =
                  freshness.tone === 'fresh'
                    ? 'text-[#315B4B]'
                    : freshness.tone === 'aging'
                    ? 'text-[#854532]'
                    : 'text-[#5A6056]';

                return (
                  <article
                    key={item.id}
                    className="fm-card fm-card-interactive rounded-2xl p-4 flex flex-col justify-between gap-3"
                  >
                    <div>
                      <div className="flex items-start justify-between gap-2">
                        <div>
                          <h3 className="text-base font-semibold text-[#30342F]">
                            {item.brandName}
                          </h3>
                          <p className="text-xs text-[#5A6056]">
                            {item.composition} · {item.strength} · {item.dosageForm}
                          </p>
                        </div>
                        <span className="font-mono text-sm font-semibold text-[#30342F] shrink-0">
                          ₹{item.mrp.toFixed(2)}
                        </span>
                      </div>

                      <div className="mt-3 pt-2.5 border-t border-[#EAE3D7] text-xs text-[#5A6056] space-y-1">
                        <p className="font-medium text-[#30342F] flex items-center gap-1.5">
                          <Store className="w-3.5 h-3.5 text-[#315B4B]" />
                          {item.storeName}
                        </p>
                        <p className="flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 text-[#5A6056]" />
                          {item.locality}, {item.city} · {item.timings}
                        </p>
                      </div>
                    </div>

                    <div className="pt-2 border-t border-[#EAE3D7] flex items-center justify-between text-xs">
                      <span
                        className={`font-medium ${
                          item.inStock ? 'text-[#315B4B]' : 'text-[#9E2A2B]'
                        }`}
                      >
                        {item.inStock ? 'Reported In Stock' : 'Out of Stock'}
                      </span>
                      <span className={`inline-flex items-center gap-1 font-medium ${freshCls}`}>
                        <Clock className="w-3.5 h-3.5" />
                        {freshness.label}
                      </span>
                    </div>
                  </article>
                );
              })}

              {filteredAvailability.length === 0 && (
                <div className="col-span-full bg-[#FFFCF6] border border-[#DDD5C7] rounded-lg p-8 text-center text-sm text-[#5A6056]">
                  No nearby pharmacy listings matched "{queryText}".
                </div>
              )}
            </div>
          </section>
        </div>
      ) : (
        /* Pharmacist Availability Verification Manager */
        <section className="bg-[#FFFCF6] border border-[#DDD5C7] rounded-lg overflow-hidden">
          <div className="px-5 py-4 border-b border-[#DDD5C7]">
            <h2 className="text-base font-semibold text-[#30342F]">
              Verify Your Store’s Live Availability
            </h2>
            <p className="text-xs text-[#5A6056] mt-0.5">
              Patients see when your store last confirmed availability. Click Verify Today for items on your shelf.
            </p>
          </div>
          <div className="divide-y divide-[#EAE3D7]">
            {medicines.map((med) => {
              const freshness = getVerificationFreshness(med.lastVerifiedAt, lang);
              return (
                <div
                  key={med.id}
                  className="px-5 py-3.5 flex flex-col sm:flex-row sm:items-center justify-between gap-3"
                >
                  <div>
                    <p className="text-sm font-medium text-[#30342F]">{med.brandName}</p>
                    <p className="text-xs text-[#5A6056]">
                      Qty: <strong className="font-mono">{med.totalQty}</strong> · {freshness.label} (
                      {med.lastVerifiedAt})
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
                    className="min-h-[38px] px-4 py-1.5 bg-[#315B4B] hover:bg-[#26483B] text-white text-xs font-medium rounded-md inline-flex items-center gap-1.5 self-start sm:self-auto whitespace-nowrap"
                  >
                    <CheckCircle2 className="w-3.5 h-3.5" />
                    <span>{verifyingId === med.id ? 'Updating...' : 'Verify Today'}</span>
                  </button>
                </div>
              );
            })}
          </div>
        </section>
      )}
    </div>
  );
};
