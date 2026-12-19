import React, { useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  FileSearch,
  Languages,
  Loader2,
  MapPin,
  Navigation,
  Phone,
  Search,
  ShieldAlert,
  Store,
  X,
} from 'lucide-react';
import { postJson } from '../../lib/apiClient';
import { findCatalogueMatches } from '../../lib/catalogue';
import { getVerificationFreshness } from '../../lib/demoStore';
import type { ThemeMode } from '../../types/account';
import type { Language, PublicAvailabilityItem } from '../../types/fairmeds';
import {
  BotanicalEmptyIllustration,
  FairMedsLogoMark,
  UploadMotifIllustration,
} from '../BotanicalGraphics';
import { ThemeSwitcher } from '../ThemeSwitcher';

interface PatientWorkspaceProps {
  lang: Language;
  themeMode: ThemeMode;
  reduceMotion?: boolean;
  verifiedPublicListings: PublicAvailabilityItem[];
  sampleListings: PublicAvailabilityItem[];
  publicCloudLoaded: boolean;
  signedInLabel: string | null;
  onChangeLang: (next: Language) => void;
  onChangeTheme: (next: ThemeMode) => void;
  onBack: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

interface ScannedMedicineEntry {
  brandOrWrittenName: string;
  likelyComposition: string;
  strength?: string;
  dosageForm?: string;
  searchKeyword: string;
  legibility: 'clear' | 'uncertain';
  confirmed?: boolean;
}

interface UncertainRxEntry {
  rawSnippet: string;
  reason: string;
}

type StatusFilter = 'all' | 'verified_recent' | 'stale' | 'unavailable';

function extractPhone(item: PublicAvailabilityItem): string | null {
  if (item.contactPhone && item.contactPhone.trim()) return item.contactPhone.trim();
  const match = item.timings.match(/\+?\d[\d\s-]{7,15}/);
  return match ? match[0].trim() : null;
}

export const PatientWorkspace: React.FC<PatientWorkspaceProps> = ({
  lang,
  themeMode,
  reduceMotion = false,
  verifiedPublicListings,
  sampleListings,
  publicCloudLoaded,
  signedInLabel,
  onChangeLang,
  onChangeTheme,
  onBack,
  onSignIn,
  onSignOut,
}) => {
  const hi = lang === 'hi';

  const [queryText, setQueryText] = useState('');
  const [localityFilter, setLocalityFilter] = useState('');
  const [statusFilter, setStatusFilter] = useState<StatusFilter>('all');
  const [showSamplePreview, setShowSamplePreview] = useState(false);

  // Location permission (only requested when user explicitly clicks)
  const [locationState, setLocationState] = useState<{
    status: 'idle' | 'requesting' | 'granted' | 'denied';
    coordsLabel?: string;
    message?: string;
  }>({ status: 'idle' });

  // Prescription upload & human confirmation state
  const [rxFileName, setRxFileName] = useState('');
  const [rxBase64, setRxBase64] = useState<string | undefined>();
  const [rxMime, setRxMime] = useState<string | undefined>();
  const [rxScanning, setRxScanning] = useState(false);
  const [rxSummary, setRxSummary] = useState('');
  const [rxItems, setRxItems] = useState<ScannedMedicineEntry[]>([]);
  const [rxUncertain, setRxUncertain] = useState<UncertainRxEntry[]>([]);
  const [rxNotice, setRxNotice] = useState<string | null>(null);
  const [rxError, setRxError] = useState<string | null>(null);
  const [imageClearedNotice, setImageClearedNotice] = useState(false);

  // Contact pharmacy modal
  const [contactTarget, setContactTarget] = useState<PublicAvailabilityItem | null>(null);
  const [copiedContact, setCopiedContact] = useState(false);

  const hasRealListings = verifiedPublicListings.length > 0;
  const activeDataset = hasRealListings
    ? verifiedPublicListings
    : showSamplePreview
    ? sampleListings
    : [];

  const isUsingSampleData = !hasRealListings && showSamplePreview;

  const uniqueCities = useMemo(() => {
    const set = new Set<string>();
    activeDataset.forEach((item) => {
      if (item.city) set.add(item.city);
    });
    return Array.from(set);
  }, [activeDataset]);

  const catalogueMatches = useMemo(() => findCatalogueMatches(queryText), [queryText]);

  const filteredResults = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    const loc = localityFilter.trim().toLowerCase();

    return activeDataset
      .filter((item) => {
        if (q) {
          const matchesQuery =
            item.brandName.toLowerCase().includes(q) ||
            item.composition.toLowerCase().includes(q);
          if (!matchesQuery) return false;
        }

        if (loc) {
          const matchesLoc =
            item.locality.toLowerCase().includes(loc) ||
            item.city.toLowerCase().includes(loc) ||
            item.storeName.toLowerCase().includes(loc);
          if (!matchesLoc) return false;
        }

        const freshness = getVerificationFreshness(item.lastVerifiedAt, lang);
        if (statusFilter === 'verified_recent') {
          return item.inStock && freshness.tone !== 'stale';
        }
        if (statusFilter === 'stale') {
          return item.inStock && freshness.tone === 'stale';
        }
        if (statusFilter === 'unavailable') {
          return !item.inStock;
        }
        return true;
      })
      .sort((a, b) => {
        // Prioritize in-stock and freshest confirmations
        if (a.inStock !== b.inStock) return a.inStock ? -1 : 1;
        const fa = getVerificationFreshness(a.lastVerifiedAt, lang).tone;
        const fb = getVerificationFreshness(b.lastVerifiedAt, lang).tone;
        const rank = { fresh: 0, aging: 1, stale: 2 };
        return rank[fa] - rank[fb];
      });
  }, [activeDataset, queryText, localityFilter, statusFilter, lang]);

  const handleRequestLocation = () => {
    if (!navigator.geolocation) {
      setLocationState({
        status: 'denied',
        message: hi
          ? 'आपके ब्राउज़र में लोकेशन सुविधा उपलब्ध नहीं है। कृपया शहर या इलाका टाइप करें।'
          : 'Location is unavailable in this browser. Please type your area or city instead.',
      });
      return;
    }

    setLocationState({ status: 'requesting' });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        setLocationState({
          status: 'granted',
          coordsLabel: `${pos.coords.latitude.toFixed(3)}, ${pos.coords.longitude.toFixed(3)}`,
          message: hi
            ? 'लोकेशन अनुमति मिली। नीचे शहर/इलाके के अनुसार फ़ार्मेसियाँ फ़िल्टर कर सकते हैं।'
            : 'Location enabled. Filter by your neighborhood or city below to see nearby stores.',
        });
      },
      () => {
        setLocationState({
          status: 'denied',
          message: hi
            ? 'लोकेशन अनुमति नहीं मिली। आप सीधे इलाके या शहर से खोज सकते हैं।'
            : 'Location permission was declined. You can still search by locality or city below.',
        });
      },
      { timeout: 8000 }
    );
  };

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

  const handleScanRx = async () => {
    if (!rxBase64 && !queryText.trim()) {
      setRxError(
        hi
          ? 'कृपया नुस्खे की फोटो/PDF अपलोड करें या दवा का नाम लिखें।'
          : 'Please upload a prescription image/PDF or type a medicine name first.'
      );
      return;
    }

    setRxScanning(true);
    setRxNotice(null);
    setRxError(null);
    setRxItems([]);
    setRxUncertain([]);

    try {
      const data = await postJson<{
        detectedTextSummary?: string;
        extractedMedicines?: ScannedMedicineEntry[];
        uncertainItems?: UncertainRxEntry[];
        pharmacistReviewNote?: string;
      }>('/api/ai/scan-prescription', {
        fileBase64: rxBase64,
        mimeType: rxMime,
        textContent: !rxBase64 ? queryText.trim() : undefined,
      });

      const extracted = Array.isArray(data.extractedMedicines)
        ? data.extractedMedicines.map((item) => ({ ...item, confirmed: false }))
        : [];
      setRxSummary(data.detectedTextSummary || '');
      setRxItems(extracted);
      setRxUncertain(Array.isArray(data.uncertainItems) ? data.uncertainItems : []);
      setRxNotice(
        data.pharmacistReviewNote ||
          (hi
            ? 'केवल दवा उपलब्धता खोज के लिए। खोजने से पहले प्रत्येक पढ़ी गई दवा की स्वयं पुष्टि करें; कोई चिकित्सकीय सलाह या विकल्प नहीं दिया जाता।'
            : 'For medicine availability lookup only. Confirm each extracted name yourself before searching; no diagnosis or substitution advice is provided.')
      );
    } catch (err) {
      setRxError(
        err instanceof Error
          ? err.message
          : hi
          ? 'नुस्खा पढ़ने में समस्या आई। कृपया दवा का नाम सीधे टाइप करें।'
          : 'Could not read prescription. Please type the medicine name directly.'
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

  const handleCopyContact = async (text: string) => {
    try {
      await navigator.clipboard.writeText(text);
      setCopiedContact(true);
      window.setTimeout(() => setCopiedContact(false), 2000);
    } catch {
      // ignore clipboard errors
    }
  };

  return (
    <div
      className={`min-h-screen bg-[var(--fm-bg)] text-[var(--fm-text)] flex flex-col ${
        reduceMotion ? 'motion-reduce' : ''
      }`}
    >
      {/* Header */}
      <header className="sticky top-0 z-30 fm-glass-header text-[#FFFCF6] px-4 sm:px-6 min-h-[64px] py-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 min-w-0">
          <button
            type="button"
            onClick={onBack}
            className="fm-focus inline-flex items-center gap-2.5 text-lg sm:text-xl font-bold tracking-tight text-[#FFFCF6] font-display shrink-0"
          >
            <FairMedsLogoMark className="w-8 h-8" variant="light" />
            <span>FairMeds</span>
          </button>
          <span className="hidden sm:inline-flex items-center gap-1.5 text-[0.6875rem] font-medium px-2.5 py-0.5 rounded-full bg-[#FFFCF6]/12 border border-[#FFFCF6]/20 text-[#F5DFB0]">
            {hi ? 'मरीज़ खोज पोर्टल' : 'Patient Discovery'}
          </span>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={onBack}
            className="fm-focus min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-medium text-[#DCE6DA] hover:text-[#FFFCF6] hover:bg-[#FFFCF6]/12 inline-flex items-center gap-1 whitespace-nowrap"
          >
            <ArrowLeft className="w-3.5 h-3.5" />
            <span className="hidden sm:inline">{hi ? 'सभी कार्यस्थान' : 'Workspaces'}</span>
          </button>

          <div className="hidden sm:block">
            <ThemeSwitcher
              themeMode={themeMode}
              onChange={onChangeTheme}
              lang={lang}
              compact
              tone="dark"
            />
          </div>

          <button
            type="button"
            onClick={() => onChangeLang(hi ? 'en' : 'hi')}
            className="fm-focus min-h-[38px] px-3 py-1.5 bg-[#FFFCF6]/10 hover:bg-[#FFFCF6]/18 border border-[#FFFCF6]/20 rounded-lg text-xs font-medium text-[#FFFCF6] inline-flex items-center gap-1.5 whitespace-nowrap"
          >
            <Languages className="w-3.5 h-3.5 text-[#F5DFB0]" />
            <span>{hi ? 'English' : 'हिन्दी'}</span>
          </button>

          {signedInLabel ? (
            <button
              type="button"
              onClick={onSignOut}
              className="hidden md:inline-flex min-h-[38px] px-3 py-1.5 bg-[#FFFCF6]/10 hover:bg-[#FFFCF6]/18 border border-[#FFFCF6]/20 rounded-lg text-xs font-medium text-[#FFFCF6] whitespace-nowrap"
            >
              {hi ? 'साइन आउट' : 'Sign Out'}
            </button>
          ) : (
            <button
              type="button"
              onClick={onSignIn}
              className="hidden md:inline-flex min-h-[38px] px-3 py-1.5 bg-[#FFFCF6]/10 hover:bg-[#FFFCF6]/18 border border-[#FFFCF6]/20 rounded-lg text-xs font-medium text-[#FFFCF6] whitespace-nowrap"
            >
              {hi ? 'साइन इन (वैकल्पिक)' : 'Sign In (Optional)'}
            </button>
          )}
        </div>
      </header>

      <main className="flex-1 max-w-[1100px] w-full mx-auto px-4 sm:px-6 py-7 space-y-6 fm-enter">
        {/* Intro & Honesty Banner */}
        <section className="space-y-2">
          <div className="sm:hidden pb-1">
            <ThemeSwitcher themeMode={themeMode} onChange={onChangeTheme} lang={lang} />
          </div>
          <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
            <div>
              <h1 className="text-2xl sm:text-3xl font-semibold font-display text-[var(--fm-heading)]">
                {hi ? 'आस-पास की फार्मेसियों में दवा उपलब्धता खोजें' : 'Find Verified Medicine Availability Nearby'}
              </h1>
              <p className="text-sm text-[var(--fm-muted)] mt-1 max-w-2xl">
                {hi
                  ? 'दवा के नाम से खोजें, नुस्खे से नाम पहचानने में मदद लें, और निकलने से पहले फार्मेसी से पुष्टि करें। सूची केवल अंतिम सत्यापन समय दिखाती है।'
                  : 'Search by medicine name, confirm names read from a prescription, and contact pharmacies before visiting. Listings reflect the last time a pharmacist verified shelf stock.'}
              </p>
            </div>

            <button
              type="button"
              onClick={handleRequestLocation}
              disabled={locationState.status === 'requesting'}
              className="fm-focus min-h-[40px] px-3.5 py-2 rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] hover:bg-[var(--fm-surface-alt)] text-xs font-medium text-[var(--fm-text)] inline-flex items-center gap-2 self-start shrink-0"
            >
              {locationState.status === 'requesting' ? (
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--fm-forest)]" />
              ) : (
                <Navigation className="w-3.5 h-3.5 text-[var(--fm-forest)]" />
              )}
              <span>
                {locationState.status === 'granted'
                  ? hi
                    ? 'लोकेशन सक्रिय'
                    : 'Location Enabled'
                  : hi
                  ? 'मेरा क्षेत्र उपयोग करें'
                  : 'Use My Location'}
              </span>
            </button>
          </div>

          {locationState.message && (
            <p className="text-xs text-[var(--fm-muted)] flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[var(--fm-forest)] shrink-0" />
              <span>
                {locationState.message}
                {locationState.coordsLabel ? ` (${locationState.coordsLabel})` : ''}
              </span>
            </p>
          )}
        </section>

        {/* Search & Prescription Identification Card */}
        <section
          className="fm-card rounded-2xl p-5 sm:p-6 space-y-4"
          style={{
            background:
              'linear-gradient(150deg, var(--fm-surface) 0%, var(--fm-bg) 68%, rgba(167,181,160,0.22) 100%)',
          }}
        >
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 items-center">
            <div className="hidden md:flex md:col-span-2 justify-center">
              <UploadMotifIllustration variant="prescription" />
            </div>

            <div className="md:col-span-6 relative">
              <Search className="w-4 h-4 text-[var(--fm-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={queryText}
                onChange={(e) => setQueryText(e.target.value)}
                placeholder={
                  hi
                    ? 'दवा का नाम लिखें (जैसे Dolo 650, Telma 40)...'
                    : 'Search medicine name (e.g. Dolo 650, Augmentin, Telma 40)...'
                }
                aria-label="Search medicine name"
                className="w-full min-h-[48px] pl-10 pr-4 bg-[var(--fm-surface)] border border-[var(--fm-border-strong)] rounded-xl text-sm text-[var(--fm-text)] focus:outline-none focus:ring-2 focus:ring-[var(--fm-forest)]"
              />
            </div>

            <div className="md:col-span-4 relative">
              <MapPin className="w-4 h-4 text-[var(--fm-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={localityFilter}
                onChange={(e) => setLocalityFilter(e.target.value)}
                list="fairmeds-city-suggestions"
                placeholder={hi ? 'इलाका या शहर (जैसे Indiranagar)' : 'Area or city (e.g. Indiranagar)'}
                aria-label="Filter by locality or city"
                className="w-full min-h-[48px] pl-10 pr-4 bg-[var(--fm-surface)] border border-[var(--fm-border-strong)] rounded-xl text-sm text-[var(--fm-text)] focus:outline-none focus:ring-2 focus:ring-[var(--fm-forest)]"
              />
              <datalist id="fairmeds-city-suggestions">
                {uniqueCities.map((c) => (
                  <option key={c} value={c} />
                ))}
              </datalist>
            </div>
          </div>

          {/* Prescription Upload & Safety Guardrail */}
          <div className="flex flex-wrap items-center justify-between gap-3 pt-1">
            <div className="flex flex-wrap items-center gap-2">
              <label className="min-h-[40px] px-3.5 py-2 bg-[var(--fm-surface-alt)] hover:opacity-90 border border-[var(--fm-border-strong)] rounded-lg text-xs font-medium text-[var(--fm-text)] cursor-pointer inline-flex items-center gap-2">
                <FileSearch className="w-4 h-4 text-[var(--fm-forest)]" />
                <span>
                  {rxFileName || (hi ? 'नुस्खे की फोटो / PDF चुनें' : 'Upload Prescription Image / PDF')}
                </span>
                <input
                  type="file"
                  accept="image/*,.pdf"
                  capture="environment"
                  onChange={handleRxUpload}
                  className="hidden"
                />
              </label>

              <button
                type="button"
                onClick={handleScanRx}
                disabled={rxScanning || (!rxBase64 && !queryText.trim())}
                className="min-h-[40px] px-4 py-2 bg-[var(--fm-primary-bg)] hover:bg-[var(--fm-primary-hover)] text-[var(--fm-primary-fg)] text-xs font-semibold rounded-lg inline-flex items-center gap-1.5 disabled:opacity-50"
              >
                {rxScanning && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                <span>
                  {rxScanning
                    ? hi
                      ? 'पढ़ा जा रहा है...'
                      : 'Reading...'
                    : hi
                    ? 'नुस्खा पहचानें'
                    : 'Identify From Prescription'}
                </span>
              </button>
            </div>

            <p className="text-xs text-[var(--fm-muted)] flex items-center gap-1.5">
              <ShieldAlert className="w-3.5 h-3.5 text-[var(--fm-terracotta)] shrink-0" />
              <span>
                {hi
                  ? 'केवल स्टॉक खोज सहायता — कोई चिकित्सीय सलाह या विकल्प सुझाव नहीं।'
                  : 'Availability lookup only — no medical advice, diagnosis, or substitutions.'}
              </span>
            </p>
          </div>

          {imageClearedNotice && (
            <p className="text-[0.6875rem] text-[var(--fm-forest)] bg-[#A7B5A0]/20 border border-[#A7B5A0] px-3 py-1.5 rounded-lg">
              {hi
                ? 'गोपनीयता सूचना: पढ़ने के तुरंत बाद आपका अपलोड किया गया नुस्खा सक्रिय सत्र से हटा दिया गया।'
                : 'Privacy notice: Your uploaded prescription file was cleared from the active session immediately after reading.'}
            </p>
          )}

          {rxError && (
            <div className="bg-[var(--fm-danger-bg)] border border-[var(--fm-danger-border)] text-[var(--fm-danger-fg)] px-3.5 py-2.5 rounded-lg text-xs">
              {rxError}
            </div>
          )}

          {/* Patient Confirmation Step for Extracted Prescription Items */}
          {(rxNotice || rxItems.length > 0 || rxUncertain.length > 0) && (
            <div className="bg-[var(--fm-bg)] border border-[var(--fm-border)] rounded-xl p-4 space-y-3">
              {rxNotice && (
                <p className="text-xs font-medium text-[var(--fm-forest)] flex items-start gap-2">
                  <ShieldAlert className="w-4 h-4 shrink-0 mt-0.5" />
                  <span>{rxNotice}</span>
                </p>
              )}

              {rxSummary && (
                <p className="text-xs text-[var(--fm-muted)]">
                  <strong>{hi ? 'पढ़ा गया पाठ:' : 'Detected text:'}</strong> {rxSummary}
                </p>
              )}

              {rxItems.length > 0 && (
                <div className="space-y-2">
                  <p className="text-xs font-semibold text-[var(--fm-text)]">
                    {hi
                      ? 'कृपया नाम जांचें और पुष्टि करें, फिर उपलब्धता खोजें:'
                      : 'Review & confirm each extracted medicine name before searching:'}
                  </p>
                  <div className="space-y-2">
                    {rxItems.map((entry, idx) => (
                      <div
                        key={idx}
                        className="flex flex-col sm:flex-row sm:items-center justify-between gap-2.5 bg-[var(--fm-surface)] border border-[var(--fm-border)] p-3 rounded-lg text-xs"
                      >
                        <div className="flex-1 flex flex-wrap items-center gap-2">
                          <input
                            value={entry.searchKeyword}
                            onChange={(e) => {
                              const next = [...rxItems];
                              next[idx] = {
                                ...next[idx],
                                searchKeyword: e.target.value,
                                confirmed: false,
                              };
                              setRxItems(next);
                            }}
                            aria-label={`Extracted medicine ${idx + 1}`}
                            className="px-2.5 py-1.5 border border-[var(--fm-border-strong)] rounded-md bg-[var(--fm-surface)] font-medium text-[var(--fm-text)] w-48"
                          />
                          <span className="text-[var(--fm-muted)]">
                            {entry.strength || ''} {entry.dosageForm ? `· ${entry.dosageForm}` : ''}
                          </span>
                          {entry.legibility === 'uncertain' && (
                            <span className="text-[var(--fm-terracotta)] font-medium">
                              ({hi ? 'हस्तलेखन ध्यान से जांचें' : 'Verify handwriting'})
                            </span>
                          )}
                        </div>

                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => {
                              const next = [...rxItems];
                              next[idx] = { ...next[idx], confirmed: !entry.confirmed };
                              setRxItems(next);
                            }}
                            className={`min-h-[34px] px-3 py-1 rounded-md border font-medium inline-flex items-center gap-1.5 ${
                              entry.confirmed
                                ? 'bg-[#A7B5A0]/25 border-[#A7B5A0] text-[var(--fm-heading)]'
                                : 'bg-[var(--fm-surface-alt)] border-[var(--fm-border-strong)] text-[var(--fm-text)]'
                            }`}
                          >
                            <Check className="w-3.5 h-3.5" />
                            <span>
                              {entry.confirmed
                                ? hi
                                  ? 'पुष्ट किया गया'
                                  : 'Confirmed'
                                : hi
                                ? 'नाम पुष्टि करें'
                                : 'Confirm Name'}
                            </span>
                          </button>

                          <button
                            type="button"
                            disabled={!entry.confirmed || !entry.searchKeyword.trim()}
                            onClick={() => setQueryText(entry.searchKeyword)}
                            className="min-h-[34px] px-3 py-1 bg-[var(--brand-forest)] hover:bg-[var(--brand-forest-hover)] text-white rounded-md font-medium disabled:opacity-45"
                          >
                            {hi ? 'उपलब्धता खोजें' : 'Search Stores'}
                          </button>
                        </div>
                      </div>
                    ))}
                  </div>
                </div>
              )}

              {rxUncertain.length > 0 && (
                <div className="bg-[#D0B17B]/18 border border-[#D0B17B] rounded-lg p-3 space-y-1 text-xs">
                  <p className="font-semibold text-[var(--fm-text)] flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 text-[var(--fm-terracotta)]" />
                    <span>
                      {hi
                        ? 'अस्पष्ट प्रविष्टियाँ — अनुमान नहीं लगाया गया (सीधे फार्मासिस्ट को दिखाएँ):'
                        : 'Uncertain / Illegible Lines (Not guessed — show original prescription to pharmacist):'}
                    </span>
                  </p>
                  {rxUncertain.map((u, i) => (
                    <p key={i} className="text-[var(--fm-muted)]">
                      “{u.rawSnippet}” — {u.reason}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>

        {/* Reference Metadata Note (Non-Clinical) */}
        {catalogueMatches.length > 0 && queryText.trim().length > 0 && (
          <section className="fm-card rounded-xl px-4 py-3 text-xs flex flex-wrap items-center justify-between gap-2">
            <div>
              <span className="font-semibold text-[var(--fm-heading)]">
                {catalogueMatches[0].brandName}
              </span>{' '}
              <span className="text-[var(--fm-muted)]">
                · {catalogueMatches[0].strength} · {catalogueMatches[0].packSize} ·{' '}
                {catalogueMatches[0].manufacturer}
              </span>
            </div>
            <span className="font-mono font-semibold text-[var(--fm-text)]">
              MRP ₹{catalogueMatches[0].mrp.toFixed(2)}
            </span>
          </section>
        )}

        {/* Status Filter Bar & Integrity Notice */}
        <section className="space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[var(--fm-surface-alt)] rounded-xl self-start">
              {(
                [
                  ['all', hi ? 'सभी परिणाम' : 'All Listings'],
                  ['verified_recent', hi ? 'हाल ही में सत्यापित' : 'Recently Verified'],
                  ['stale', hi ? 'पुराना डेटा (Stale)' : 'Stale Verification'],
                  ['unavailable', hi ? 'स्टॉक समाप्त' : 'Unavailable'],
                ] as const
              ).map(([key, label]) => (
                <button
                  key={key}
                  type="button"
                  onClick={() => setStatusFilter(key)}
                  className={`min-h-[36px] px-3 py-1 text-xs font-medium rounded-lg whitespace-nowrap transition-colors ${
                    statusFilter === key
                      ? 'bg-[var(--fm-surface)] text-[var(--fm-heading)] shadow-xs'
                      : 'text-[var(--fm-muted)] hover:text-[var(--fm-text)]'
                  }`}
                >
                  {label}
                </button>
              ))}
            </div>

            {isUsingSampleData && (
              <div className="inline-flex items-center gap-2 text-xs px-3 py-1.5 rounded-full bg-[#D0B17B]/20 border border-[#D0B17B] text-[var(--fm-text)]">
                <span>
                  {hi
                    ? 'नमूना दुकानें दिखाई जा रही हैं (असली स्टॉक नहीं)'
                    : 'Previewing labeled sample stores (not live store stock)'}
                </span>
                <button
                  type="button"
                  onClick={() => setShowSamplePreview(false)}
                  className="underline font-semibold"
                >
                  {hi ? 'बंद करें' : 'Hide'}
                </button>
              </div>
            )}
          </div>

          {/* Loading State */}
          {!publicCloudLoaded ? (
            <div className="fm-card rounded-2xl p-10 text-center space-y-2 text-sm text-[var(--fm-muted)]">
              <Loader2 className="w-6 h-6 animate-spin mx-auto text-[var(--fm-forest)]" />
              <p>{hi ? 'सत्यापित फार्मेसी सूचियाँ लोड हो रही हैं...' : 'Checking verified public pharmacy listings...'}</p>
            </div>
          ) : !hasRealListings && !showSamplePreview ? (
            /* Honest Empty Public State */
            <div className="fm-card rounded-2xl p-8 sm:p-10 text-center space-y-4">
              <BotanicalEmptyIllustration />
              <div className="max-w-lg mx-auto space-y-1.5">
                <h2 className="text-lg font-semibold font-display text-[var(--fm-heading)]">
                  {hi
                    ? 'अभी कोई लाइव सत्यापित सार्वजनिक फार्मेसी सूची नहीं है'
                    : 'No live verified pharmacy listings published yet'}
                </h2>
                <p className="text-xs sm:text-sm text-[var(--fm-muted)] leading-relaxed">
                  {hi
                    ? 'FairMeds नमूना दुकानों को असली उपलब्धता के रूप में नहीं दिखाता। जब कोई फार्मेसी अपना स्टॉक सत्यापित और सार्वजनिक करेगी, वह यहाँ दिखेगी।'
                    : 'FairMeds never displays sample stores as real availability. Verified listings appear here as participating pharmacies publish and confirm shelf stock.'}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setShowSamplePreview(true)}
                className="min-h-[42px] px-4 py-2 rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)] hover:opacity-90 text-xs font-semibold text-[var(--fm-text)]"
              >
                {hi ? 'लेबल किए हुए नमूना स्टोर देखें (डेमो)' : 'Preview Labeled Sample Stores (Demo)'}
              </button>
            </div>
          ) : filteredResults.length === 0 ? (
            <div className="fm-card rounded-2xl p-8 text-center space-y-3 text-sm text-[var(--fm-muted)]">
              <BotanicalEmptyIllustration />
              <p>
                {hi
                  ? `"${queryText || localityFilter}" के लिए कोई मिलान करने वाली फार्मेसी सूची नहीं मिली।`
                  : `No pharmacy listings matched "${queryText || localityFilter}".`}
              </p>
            </div>
          ) : (
            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              {filteredResults.map((item) => {
                const freshness = getVerificationFreshness(item.lastVerifiedAt, lang);
                const phone = extractPhone(item);

                const badge = !item.inStock
                  ? {
                      label: hi ? 'अनुपलब्ध / स्टॉक समाप्त' : 'Unavailable (Out of stock)',
                      cls: 'bg-[var(--fm-danger-bg)] border-[var(--fm-danger-border)] text-[var(--fm-danger-fg)]',
                      dot: 'bg-[#C94B4B]',
                    }
                  : freshness.tone === 'fresh'
                  ? {
                      label: freshness.label,
                      cls: 'bg-[var(--fm-success-bg)] border-[var(--fm-success-border)] text-[var(--fm-success-fg)]',
                      dot: 'bg-[var(--fm-accent)]',
                    }
                  : freshness.tone === 'aging'
                  ? {
                      label: freshness.label,
                      cls: 'bg-[var(--fm-warn-bg)] border-[var(--fm-warn-border)] text-[var(--fm-warn-fg)]',
                      dot: 'bg-[#D0B17B]',
                    }
                  : {
                      label: hi ? 'पुराना डेटा — कॉल कर पुष्टि करें' : 'Stale — Call store to confirm',
                      cls: 'bg-[#B96F58]/16 border-[#B96F58]/40 text-[var(--fm-terracotta-fg)]',
                      dot: 'bg-[#B96F58]',
                    };

                return (
                  <article
                    key={item.id}
                    className="fm-card fm-card-interactive rounded-2xl p-5 flex flex-col justify-between gap-4"
                  >
                    <div className="space-y-3">
                      <div className="flex items-start justify-between gap-3">
                        <div className="min-w-0">
                          <div className="flex flex-wrap items-center gap-2">
                            <h3 className="text-base font-semibold text-[var(--fm-heading)] truncate">
                              {item.brandName}
                            </h3>
                            {isUsingSampleData && (
                              <span className="text-[0.625rem] font-mono px-2 py-0.5 rounded-full bg-[var(--fm-surface-alt)] border border-[var(--fm-border)] text-[var(--fm-muted)]">
                                SAMPLE
                              </span>
                            )}
                          </div>
                          <p className="text-xs text-[var(--fm-muted)] mt-0.5">
                            {item.composition} · {item.strength} · {item.dosageForm}
                          </p>
                        </div>
                        <span className="font-mono text-sm font-semibold text-[var(--fm-text)] shrink-0">
                          MRP ₹{item.mrp.toFixed(2)}
                        </span>
                      </div>

                      <div className="pt-2.5 border-t border-[var(--fm-border)] text-xs text-[var(--fm-muted)] space-y-1">
                        <p className="font-semibold text-[var(--fm-text)] flex items-center gap-1.5">
                          <Store className="w-3.5 h-3.5 text-[var(--fm-forest)] shrink-0" />
                          <span>{item.storeName}</span>
                        </p>
                        <p className="flex items-center gap-1.5">
                          <MapPin className="w-3.5 h-3.5 shrink-0" />
                          <span>
                            {item.locality}, {item.city} · {item.timings}
                          </span>
                        </p>
                      </div>
                    </div>

                    <div className="pt-3 border-t border-[var(--fm-border)] flex flex-wrap items-center justify-between gap-2 text-xs">
                      <div className="space-y-1">
                        <span
                          className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border font-medium ${badge.cls}`}
                        >
                          <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                          <span>{badge.label}</span>
                        </span>
                        <p className="text-[0.6875rem] font-mono text-[var(--fm-muted)] flex items-center gap-1">
                          <Clock className="w-3 h-3" />
                          <span>
                            {hi ? 'अंतिम पुष्टि:' : 'Last verified:'} {item.lastVerifiedAt}
                          </span>
                        </p>
                      </div>

                      <button
                        type="button"
                        onClick={() => {
                          setCopiedContact(false);
                          setContactTarget(item);
                        }}
                        className="min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[var(--brand-forest)] hover:bg-[var(--brand-forest-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                      >
                        <Phone className="w-3.5 h-3.5" />
                        <span>{hi ? 'फार्मेसी से संपर्क करें' : 'Contact Pharmacy'}</span>
                      </button>
                    </div>
                  </article>
                );
              })}
            </div>
          )}

          <p className="text-xs text-[var(--fm-muted)] text-center pt-1">
            {hi
              ? 'नोट: सूची स्टॉक की गारंटी नहीं है। दुकान जाने से पहले कृपया फोन पर उपलब्धता की पुष्टि कर लें।'
              : 'Note: A listing is not a guarantee of shelf stock. Please call or message the pharmacy to confirm before visiting.'}
          </p>
        </section>
      </main>

      {/* Contact Pharmacy Modal */}
      {contactTarget && (
        <div className="fixed inset-0 z-50 bg-black/45 flex items-center justify-center p-4">
          <div className="fm-card rounded-2xl max-w-md w-full p-6 space-y-4">
            <div className="flex items-start justify-between gap-3">
              <div>
                <p className="text-[0.6875rem] font-semibold uppercase tracking-wider text-[var(--fm-forest)]">
                  {hi ? 'उपलब्धता पुष्टि' : 'Confirm Availability'}
                </p>
                <h2 className="text-lg font-semibold font-display text-[var(--fm-heading)] mt-0.5">
                  {contactTarget.storeName}
                </h2>
                <p className="text-xs text-[var(--fm-muted)] mt-0.5">
                  {contactTarget.locality}, {contactTarget.city} · {contactTarget.timings}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setContactTarget(null)}
                aria-label="Close contact dialog"
                className="p-1 text-[var(--fm-muted)] hover:text-[var(--fm-text)]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-[var(--fm-bg)] border border-[var(--fm-border)] p-3.5 space-y-1.5 text-xs">
              <p className="font-semibold text-[var(--fm-text)]">
                {contactTarget.brandName} ({contactTarget.strength})
              </p>
              <p className="text-[var(--fm-muted)] font-mono">
                {hi ? 'अंतिम पुष्टि:' : 'Last verified:'} {contactTarget.lastVerifiedAt}
              </p>
            </div>

            {(() => {
              const phone = extractPhone(contactTarget);
              const inquiryMsg = hi
                ? `नमस्ते ${contactTarget.storeName}, मैंने FairMeds पर ${contactTarget.brandName} देखा। क्या यह अभी उपलब्ध है?`
                : `Namaste ${contactTarget.storeName}, I saw ${contactTarget.brandName} listed on FairMeds. Could you confirm if it is currently available?`;

              return (
                <div className="space-y-3">
                  {phone ? (
                    <div className="flex flex-wrap items-center gap-2">
                      <a
                        href={`tel:${phone.replace(/\s+/g, '')}`}
                        className="flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-[var(--brand-forest)] hover:bg-[var(--brand-forest-hover)] text-white text-xs font-semibold inline-flex items-center justify-center gap-2"
                      >
                        <Phone className="w-4 h-4" />
                        <span>
                          {hi ? 'कॉल करें:' : 'Call'} {phone}
                        </span>
                      </a>
                      <button
                        type="button"
                        onClick={() => handleCopyContact(phone)}
                        className="min-h-[42px] px-3.5 py-2 rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)] text-xs font-medium inline-flex items-center gap-1.5"
                      >
                        {copiedContact ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[var(--fm-forest)]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>{copiedContact ? (hi ? 'कॉपी हुआ' : 'Copied') : hi ? 'नंबर कॉपी' : 'Copy'}</span>
                      </button>
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--fm-muted)]">
                      {hi
                        ? 'इस स्टोर का फोन नंबर सार्वजनिक रूप से साझा नहीं किया गया है। कृपया सीधे पते पर संपर्क करें।'
                        : 'This store has not published a direct phone number. Please visit during listed store hours.'}
                    </p>
                  )}

                  <div className="space-y-1.5">
                    <p className="text-[0.6875rem] font-medium text-[var(--fm-muted)]">
                      {hi ? 'संदेश टेम्पलेट:' : 'Ready inquiry message:'}
                    </p>
                    <p className="text-xs p-2.5 rounded-lg bg-[var(--fm-bg)] border border-[var(--fm-border)] text-[var(--fm-text)]">
                      {inquiryMsg}
                    </p>
                    <button
                      type="button"
                      onClick={() => handleCopyContact(inquiryMsg)}
                      className="text-xs font-medium text-[var(--fm-forest)] hover:underline inline-flex items-center gap-1"
                    >
                      <Copy className="w-3 h-3" />
                      <span>{hi ? 'संदेश कॉपी करें' : 'Copy inquiry message'}</span>
                    </button>
                  </div>
                </div>
              );
            })()}
          </div>
        </div>
      )}
    </div>
  );
};
