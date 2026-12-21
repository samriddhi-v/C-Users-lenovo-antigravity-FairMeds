import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  ArrowLeft,
  ArrowUpDown,
  Check,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  FileSearch,
  Languages,
  Loader2,
  MapPin,
  Navigation,
  Phone,
  RotateCcw,
  Search,
  ShieldAlert,
  Store,
  X,
} from 'lucide-react';
import { postJson } from '../../lib/apiClient';
import { findCatalogueMatches } from '../../lib/catalogue';
import { listingMatchesMedicineQuery } from '../../lib/medicineSearch';
import {
  DEFAULT_PATIENT_DEMO_PREFS,
  isValidPatientDemoPrefs,
  loadDemoEnvelope,
  PATIENT_DEMO_SCHEMA_VERSION,
  PATIENT_DEMO_STORAGE_KEY,
  saveDemoEnvelope,
  subscribeDemoStorageEvent,
  type PatientDemoPrefs,
} from '../../lib/demoPersistence';
import { getVerificationFreshness } from '../../lib/demoStore';
import {
  buildDirectionsUrl,
  calculateDistanceKm,
  extractPublicPhone,
  extractValidCoordinates,
  formatDistance,
  getGeolocationErrorState,
  getListingPinCode,
  groupNearbyPharmacies,
  isValidPinCode,
  matchesLocationQuery,
  normalizePinCode,
  type GeoCoordinates,
  type GeolocationStatus,
  type PharmacySortMode,
} from '../../lib/location';
import type { ThemeMode } from '../../types/account';
import type { Language, PublicAvailabilityItem } from '../../types/fairmeds';
import {
  BotanicalEmptyIllustration,
  FairMedsLogoMark,
  UploadMotifIllustration,
} from '../BotanicalGraphics';
import { ThemeSwitcher } from '../ThemeSwitcher';
import { MedicineSearchBox } from '../MedicineSearchBox';
import { PatientMitraWidget } from './PatientMitraWidget';

interface PatientWorkspaceProps {
  lang: Language;
  themeMode: ThemeMode;
  reduceMotion?: boolean;
  isPreviewMode?: boolean;
  onExitPreview?: () => void;
  onResetDemo?: () => void;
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

type StatusFilter = 'all' | 'in_stock' | 'verified_recent' | 'stale' | 'unavailable';

function getVerificationBadgeStyle(
  tone: 'fresh' | 'aging' | 'stale' | 'unverified',
  inStock: boolean,
  label: string,
  hi: boolean
): { label: string; cls: string; dot: string } {
  if (!inStock) {
    return {
      label: hi ? 'अनुपलब्ध / स्टॉक समाप्त' : 'Unavailable (Out of stock)',
      cls: 'bg-[var(--fm-danger-bg)] border-[var(--fm-danger-border)] text-[var(--fm-danger-fg)]',
      dot: 'bg-[#C94B4B]',
    };
  }
  if (tone === 'fresh') {
    return {
      label,
      cls: 'bg-[var(--fm-success-bg)] border-[var(--fm-success-border)] text-[var(--fm-success-fg)]',
      dot: 'bg-[var(--fm-accent)]',
    };
  }
  if (tone === 'aging') {
    return {
      label,
      cls: 'bg-[var(--fm-warn-bg)] border-[var(--fm-warn-border)] text-[var(--fm-warn-fg)]',
      dot: 'bg-[#D0B17B]',
    };
  }
  if (tone === 'unverified') {
    return {
      label: hi ? 'असत्यापित — कॉल कर पुष्टि करें' : 'Unverified — Call store to confirm',
      cls: 'bg-[var(--fm-surface-alt)] border-[var(--fm-border-strong)] text-[var(--fm-muted)]',
      dot: 'bg-[var(--fm-muted)]',
    };
  }
  return {
    label: hi ? 'पुराना डेटा — कॉल कर पुष्टि करें' : 'Stale — Call store to confirm',
    cls: 'bg-[#B96F58]/16 border-[#B96F58]/40 text-[var(--fm-terracotta-fg)]',
    dot: 'bg-[#B96F58]',
  };
}

export const PatientWorkspace: React.FC<PatientWorkspaceProps> = ({
  lang,
  themeMode,
  reduceMotion = false,
  isPreviewMode = false,
  onExitPreview,
  onResetDemo,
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

  const [initialPatientPrefs] = useState(() =>
    isPreviewMode
      ? loadDemoEnvelope<PatientDemoPrefs>({
          key: PATIENT_DEMO_STORAGE_KEY,
          schemaVersion: PATIENT_DEMO_SCHEMA_VERSION,
          createDefault: () => DEFAULT_PATIENT_DEMO_PREFS,
          validate: isValidPatientDemoPrefs,
          workspaceLabel: 'Patient',
          allowWrite: true,
        })
      : { state: DEFAULT_PATIENT_DEMO_PREFS, recovered: false, migrated: false }
  );

  const [queryText, setQueryText] = useState(initialPatientPrefs.state.queryText);
  const [localityFilter, setLocalityFilter] = useState(initialPatientPrefs.state.localityFilter);
  const [statusFilter, setStatusFilter] = useState<StatusFilter>(
    initialPatientPrefs.state.statusFilter
  );
  const [sortMode, setSortMode] = useState<PharmacySortMode>(initialPatientPrefs.state.sortMode);
  const [showSamplePreview, setShowSamplePreview] = useState(false);
  const [demoRecoveryNotice, setDemoRecoveryNotice] = useState<string | null>(
    isPreviewMode ? (initialPatientPrefs.notice ?? null) : null
  );
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [resetDoneNotice, setResetDoneNotice] = useState<string | null>(null);

  // Persist non-sensitive Patient Demo search/filter preferences only in explicit Demo Preview.
  // Live GPS coordinates are NEVER persisted to localStorage, URL, or Firestore.
  useEffect(() => {
    if (!isPreviewMode) return;
    saveDemoEnvelope<PatientDemoPrefs>(PATIENT_DEMO_STORAGE_KEY, PATIENT_DEMO_SCHEMA_VERSION, {
      queryText,
      localityFilter,
      statusFilter,
      sortMode,
    });
  }, [isPreviewMode, queryText, localityFilter, statusFilter, sortMode]);

  useEffect(() => {
    if (!isPreviewMode) return;
    return subscribeDemoStorageEvent<PatientDemoPrefs>(
      PATIENT_DEMO_STORAGE_KEY,
      PATIENT_DEMO_SCHEMA_VERSION,
      isValidPatientDemoPrefs,
      (synced) => {
        setQueryText(synced.queryText);
        setLocalityFilter(synced.localityFilter);
        setStatusFilter(synced.statusFilter);
        setSortMode(synced.sortMode);
      }
    );
  }, [isPreviewMode]);

  // Ephemeral in-memory location state (never saved to localStorage, URL, or Firestore)
  const [locationState, setLocationState] = useState<{
    status: GeolocationStatus;
    coords: GeoCoordinates | null;
    message?: string;
  }>({ status: 'idle', coords: null });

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
  const activeDataset = isPreviewMode
    ? sampleListings
    : hasRealListings
    ? verifiedPublicListings
    : showSamplePreview
    ? sampleListings
    : [];

  const isUsingSampleData = isPreviewMode || (!hasRealListings && showSamplePreview);

  const locationSuggestions = useMemo(() => {
    const set = new Set<string>();
    activeDataset.forEach((item) => {
      if (item.city) set.add(item.city);
      if (item.locality) set.add(item.locality);
      const pin = getListingPinCode(item);
      if (pin) set.add(pin);
    });
    return Array.from(set);
  }, [activeDataset]);

  const anyDatasetHasCoords = useMemo(
    () =>
      activeDataset.some(
        (item) => extractValidCoordinates(item.latitude, item.longitude) !== null
      ),
    [activeDataset]
  );

  const anyDatasetHasPinCodes = useMemo(
    () => activeDataset.some((item) => getListingPinCode(item) !== null),
    [activeDataset]
  );

  const enteredPinQuery = useMemo(() => {
    const normalized = normalizePinCode(localityFilter);
    return normalized.length === 6 && isValidPinCode(normalized) ? normalized : null;
  }, [localityFilter]);

  const catalogueMatches = useMemo(() => findCatalogueMatches(queryText), [queryText]);

  const filteredResults = useMemo(() => {
    const q = queryText.trim().toLowerCase();

    return activeDataset
      .filter((item) => {
        if (q && !listingMatchesMedicineQuery(item, q)) {
          return false;
        }

        if (localityFilter.trim() && !matchesLocationQuery(item, localityFilter)) {
          return false;
        }

        const freshness = getVerificationFreshness(item.lastVerifiedAt, lang);
        if (statusFilter === 'in_stock') {
          return item.inStock;
        }
        if (statusFilter === 'verified_recent') {
          return item.inStock && freshness.tone === 'fresh';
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
        if (sortMode === 'distance' && locationState.coords) {
          const da = calculateDistanceKm(
            locationState.coords,
            extractValidCoordinates(a.latitude, a.longitude)
          );
          const db = calculateDistanceKm(
            locationState.coords,
            extractValidCoordinates(b.latitude, b.longitude)
          );
          if (da !== null && db !== null && da !== db) return da - db;
          if ((da !== null) !== (db !== null)) return da !== null ? -1 : 1;
        }

        if (sortMode === 'availability') {
          if (a.inStock !== b.inStock) return a.inStock ? -1 : 1;
        } else if (a.inStock !== b.inStock) {
          return a.inStock ? -1 : 1;
        }

        const fa = getVerificationFreshness(a.lastVerifiedAt, lang).tone;
        const fb = getVerificationFreshness(b.lastVerifiedAt, lang).tone;
        const rank = { fresh: 0, aging: 1, stale: 2 };
        return rank[fa] - rank[fb];
      });
  }, [activeDataset, queryText, localityFilter, statusFilter, sortMode, locationState.coords, lang]);

  const nearbyPharmacies = useMemo(
    () =>
      groupNearbyPharmacies(filteredResults, {
        userLocation: locationState.coords,
        lang,
        sortMode,
      }),
    [filteredResults, locationState.coords, lang, sortMode]
  );

  const anyPharmacyHasDistance = useMemo(
    () => nearbyPharmacies.some((p) => p.distanceKm !== null),
    [nearbyPharmacies]
  );

  const handleRequestLocation = () => {
    if (typeof navigator === 'undefined' || !navigator.geolocation) {
      setLocationState({
        status: 'unavailable',
        coords: null,
        message: hi
          ? 'आपके ब्राउज़र में लोकेशन सुविधा उपलब्ध नहीं है। कृपया शहर, इलाका या पिन कोड टाइप करें।'
          : 'Location is unavailable in this browser. Please enter your city, locality, or PIN code instead.',
      });
      return;
    }

    setLocationState({ status: 'requesting', coords: null });
    navigator.geolocation.getCurrentPosition(
      (pos) => {
        const coords = extractValidCoordinates(pos.coords.latitude, pos.coords.longitude);
        if (!coords) {
          setLocationState({
            status: 'unavailable',
            coords: null,
            message: hi
              ? 'मान्य निर्देशांक प्राप्त नहीं हुए। कृपया शहर, इलाका या पिन कोड से खोजें।'
              : 'Could not determine valid coordinates. Please search by city, locality, or PIN code.',
          });
          return;
        }

        setSortMode('distance');
        setLocationState({
          status: 'granted',
          coords: {
            ...coords,
            accuracyMeters: Number.isFinite(pos.coords.accuracy)
              ? pos.coords.accuracy
              : undefined,
          },
          message: hi
            ? 'लोकेशन केवल इस ब्राउज़र टैब में अस्थायी रूप से सक्रिय है और कहीं सहेजी नहीं जाती।'
            : 'Location is active in memory for this session only and is never stored.',
        });
      },
      (err) => {
        const next = getGeolocationErrorState(err, lang);
        setLocationState({
          status: next.status,
          coords: null,
          message: next.message,
        });
      },
      { enableHighAccuracy: false, timeout: 10000, maximumAge: 60000 }
    );
  };

  const handleClearLocation = () => {
    setLocationState({ status: 'idle', coords: null });
    if (sortMode === 'distance') {
      setSortMode('freshness');
    }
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

  const handleLoadSampleRx = () => {
    setRxError(null);
    setImageClearedNotice(false);
    setRxSummary(
      hi
        ? 'डेमो नमूना नुस्खा (सिमुलेटेड): 3 दवा नाम पढ़े गए — खोजने से पहले स्वयं पुष्टि करें।'
        : 'Demo Sample Prescription (Simulated): 3 medicine names extracted for availability lookup — confirm each name yourself before searching.'
    );
    setRxItems([
      {
        brandOrWrittenName: 'Dolo 650',
        likelyComposition: 'Paracetamol IP 650mg',
        strength: '650 mg',
        dosageForm: 'Tablet',
        searchKeyword: 'Dolo 650',
        legibility: 'clear',
        confirmed: false,
      },
      {
        brandOrWrittenName: 'Pan-D Capsule',
        likelyComposition: 'Pantoprazole 40mg + Domperidone 30mg',
        strength: '40mg / 30mg',
        dosageForm: 'Capsule',
        searchKeyword: 'Pan-D',
        legibility: 'clear',
        confirmed: false,
      },
      {
        brandOrWrittenName: 'Augm... 625',
        likelyComposition: 'Amoxycillin + Clavulanic Acid (verify spelling)',
        strength: '625 mg',
        dosageForm: 'Tablet',
        searchKeyword: 'Augmentin 625',
        legibility: 'uncertain',
        confirmed: false,
      },
    ]);
    setRxUncertain([
      {
        rawSnippet: 'Augm... 625',
        reason: hi
          ? 'हस्तलेख आंशिक रूप से अस्पष्ट है — कृपया अपने चिकित्सक या फ़ार्मासिस्ट से पुष्टि करें।'
          : 'Handwriting partially unclear — please confirm directly with your prescriber or pharmacist.',
      },
    ]);
    setRxNotice(
      hi
        ? 'केवल डेमो उपलब्धता खोज उदाहरण। कोई चिकित्सकीय सलाह या विकल्प सुझाव नहीं दिया जाता।'
        : 'Demonstration extraction only for medicine availability lookup. No diagnosis, medical advice, or automatic substitution is provided.'
    );
  };

  const handleResetPatientDemo = () => {
    setQueryText('');
    setLocalityFilter('');
    setStatusFilter('all');
    setSortMode('freshness');
    setRxSummary('');
    setRxItems([]);
    setRxUncertain([]);
    setRxNotice(null);
    setRxError(null);
    setDemoRecoveryNotice(null);
    saveDemoEnvelope<PatientDemoPrefs>(
      PATIENT_DEMO_STORAGE_KEY,
      PATIENT_DEMO_SCHEMA_VERSION,
      DEFAULT_PATIENT_DEMO_PREFS
    );
    if (onResetDemo) onResetDemo();
    setConfirmResetOpen(false);
    setResetDoneNotice(
      hi
        ? 'रोगी डेमो डेटा व फ़िल्टर डिफ़ॉल्ट स्थिति में रीसेट हो गए।'
        : 'Patient demo filters and sample listings reset to defaults.'
    );
    window.setTimeout(() => setResetDoneNotice(null), 4000);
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
          {isPreviewMode && (
            <span className="inline-flex items-center gap-1.5 text-[0.6875rem] font-semibold px-2.5 py-0.5 rounded-full bg-[#D0B17B]/25 border border-[#D0B17B]/60 text-[#F5DFB0]">
              <span className="w-1.5 h-1.5 rounded-full bg-[#F5DFB0]" />
              {hi ? 'डेमो प्रीव्यू' : 'Demo Preview'}
            </span>
          )}
        </div>

        <div className="flex items-center gap-2 shrink-0">
          {isPreviewMode && onExitPreview && (
            <button
              type="button"
              onClick={onExitPreview}
              className="fm-focus min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-semibold border border-[#F5DFB0]/45 bg-[#D0B17B]/20 text-[#F5DFB0] hover:bg-[#D0B17B]/30 whitespace-nowrap"
            >
              {hi ? 'प्रीव्यू बंद करें' : 'Exit preview'}
            </button>
          )}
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
        {isPreviewMode && (
          <div className="rounded-xl border border-[var(--fm-warn-border)] bg-[var(--fm-warn-bg)] px-4 py-3 text-xs text-[var(--fm-warn-fg)] space-y-2">
            <div className="flex flex-wrap items-center justify-between gap-2">
              <span>
                {hi
                  ? 'डेमो प्रीव्यू (सिमुलेटेड डेटा): यहाँ दिख रही फ़ार्मेसी सूचियाँ, पिन कोड व उपलब्धता वास्तविक नहीं हैं। आपकी खोज प्राथमिकताएँ इस ब्राउज़र में सहेजी जाती हैं।'
                  : 'Demo Preview (Simulated Data): Pharmacy listings, PIN codes, and availability shown here are simulated for demonstration only. Search preferences persist locally in this browser.'}
              </span>
              {!confirmResetOpen && (
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(true)}
                  className="min-h-[32px] px-2.5 py-1 rounded-md border border-[var(--fm-warn-border)] bg-[var(--fm-surface)] text-[var(--fm-text)] font-medium inline-flex items-center gap-1.5 hover:bg-[var(--fm-surface-alt)] shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{hi ? 'डेमो रीसेट करें' : 'Reset Demo Data'}</span>
                </button>
              )}
            </div>
            {confirmResetOpen && (
              <div className="pt-2 border-t border-[var(--fm-warn-border)] flex flex-wrap items-center justify-between gap-2">
                <span className="font-medium text-[var(--fm-danger-fg)]">
                  {hi
                    ? 'क्या आप वाकई डेमो खोज फ़िल्टर और सैंपल डेटा रीसेट करना चाहते हैं?'
                    : 'Discard saved demo search filters and restore default sample listings? Real Firebase data is never affected.'}
                </span>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmResetOpen(false)}
                    className="min-h-[30px] px-2.5 rounded-md border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] text-[var(--fm-text)] font-medium cursor-pointer"
                  >
                    {hi ? 'रद्द करें' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    onClick={handleResetPatientDemo}
                    className="min-h-[30px] px-2.5 rounded-md bg-[#B43B3B] hover:bg-[#992F2F] text-[#FFFCF6] font-semibold inline-flex items-center gap-1 cursor-pointer"
                  >
                    <RotateCcw className="w-3 h-3" />
                    <span>{hi ? 'हाँ, रीसेट करें' : 'Confirm Reset'}</span>
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
        {demoRecoveryNotice && (
          <div
            role="status"
            className="rounded-xl border border-[var(--fm-warn-border)] bg-[var(--fm-surface)] px-4 py-2.5 text-xs text-[var(--fm-muted)] flex items-center justify-between gap-3"
          >
            <span>{demoRecoveryNotice}</span>
            <button
              type="button"
              onClick={() => setDemoRecoveryNotice(null)}
              className="font-semibold underline shrink-0 cursor-pointer"
            >
              {hi ? 'बंद करें' : 'Dismiss'}
            </button>
          </div>
        )}
        {resetDoneNotice && (
          <div
            role="status"
            className="rounded-xl border border-[var(--fm-success-border)] bg-[var(--fm-success-bg)] px-4 py-2.5 text-xs text-[var(--fm-success-fg)]"
          >
            {resetDoneNotice}
          </div>
        )}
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

            <div className="flex flex-wrap items-center gap-2 self-start shrink-0">
              <button
                type="button"
                onClick={handleRequestLocation}
                disabled={locationState.status === 'requesting'}
                className="fm-focus min-h-[40px] px-3.5 py-2 rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] hover:bg-[var(--fm-surface-alt)] text-xs font-medium text-[var(--fm-text)] inline-flex items-center gap-2"
              >
                {locationState.status === 'requesting' ? (
                  <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--fm-forest)]" />
                ) : (
                  <Navigation className="w-3.5 h-3.5 text-[var(--fm-forest)]" />
                )}
                <span>
                  {locationState.status === 'requesting'
                    ? hi
                      ? 'लोकेशन ली जा रही है...'
                      : 'Requesting location...'
                    : locationState.status === 'granted'
                    ? hi
                      ? 'लोकेशन अपडेट करें'
                      : 'Refresh Location'
                    : hi
                    ? 'मेरी लोकेशन उपयोग करें'
                    : 'Use My Location'}
                </span>
              </button>

              {locationState.status === 'granted' && (
                <button
                  type="button"
                  onClick={handleClearLocation}
                  className="fm-focus min-h-[40px] px-3 py-2 rounded-xl border border-[var(--fm-border)] bg-[var(--fm-surface-alt)] hover:opacity-90 text-xs font-medium text-[var(--fm-muted)] hover:text-[var(--fm-text)] inline-flex items-center gap-1.5"
                >
                  <X className="w-3.5 h-3.5" />
                  <span>{hi ? 'लोकेशन हटाएँ' : 'Clear'}</span>
                </button>
              )}
            </div>
          </div>

          {locationState.status === 'granted' && locationState.coords ? (
            <div className="rounded-xl border border-[var(--fm-success-border)] bg-[var(--fm-success-bg)] px-3.5 py-2.5 text-xs text-[var(--fm-success-fg)] flex flex-wrap items-start justify-between gap-2">
              <p className="flex items-start gap-2">
                <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  <span className="font-semibold">
                    {hi ? 'अनुमानित लोकेशन सक्रिय' : 'Approximate location active'} (
                    {locationState.coords.latitude.toFixed(2)},{' '}
                    {locationState.coords.longitude.toFixed(2)})
                  </span>
                  {' — '}
                  {locationState.message}
                  {activeDataset.length > 0 && !anyDatasetHasCoords && (
                    <>
                      {' '}
                      {hi
                        ? 'फिलहाल सूचीबद्ध फ़ार्मेसियों ने निर्देशांक (latitude/longitude) प्रकाशित नहीं किए हैं, इसलिए दूरी नहीं दिखाई जा सकती।'
                        : 'Distance cannot be computed yet because listed pharmacies have not published map coordinates.'}
                    </>
                  )}
                </span>
              </p>
            </div>
          ) : locationState.message ? (
            <div className="rounded-xl border border-[var(--fm-warn-border)] bg-[var(--fm-warn-bg)] px-3.5 py-2.5 text-xs text-[var(--fm-warn-fg)] flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{locationState.message}</span>
            </div>
          ) : (
            <p className="text-xs text-[var(--fm-muted)] flex items-center gap-1.5">
              <MapPin className="w-3.5 h-3.5 text-[var(--fm-forest)] shrink-0" />
              <span>
                {hi
                  ? 'लोकेशन वैकल्पिक है और अनुमति केवल आपके क्लिक पर माँगी जाती है। बिना अनुमति दिए आप शहर, इलाका या पिन कोड से खोज सकते हैं।'
                  : 'Location is optional and only requested when you click. Coordinates stay in memory only and are never saved.'}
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

            <div className="md:col-span-6">
              <MedicineSearchBox
                value={queryText}
                onChange={setQueryText}
                listings={activeDataset}
                listingsLoaded={isPreviewMode || publicCloudLoaded}
                lang={lang}
                placeholder={
                  hi
                    ? 'दवा का नाम लिखें (जैसे Dolo 650, Telma 40)...'
                    : 'Search medicine name (e.g. Dolo 650, Augmentin, Telma 40)...'
                }
                ariaLabel="Search medicine name"
              />
            </div>

            <div className="md:col-span-4 relative">
              <MapPin className="w-4 h-4 text-[var(--fm-muted)] absolute left-3.5 top-1/2 -translate-y-1/2" />
              <input
                type="text"
                value={localityFilter}
                onChange={(e) => setLocalityFilter(e.target.value)}
                list="fairmeds-city-suggestions"
                placeholder={
                  hi
                    ? 'शहर, इलाका या पिन कोड (जैसे 560038)'
                    : 'City, locality, or PIN code (e.g. Indiranagar)'
                }
                aria-label="Filter by city, locality, or PIN code"
                className="w-full min-h-[48px] pl-10 pr-8 bg-[var(--fm-surface)] border border-[var(--fm-border-strong)] rounded-xl text-sm text-[var(--fm-text)] focus:outline-none focus:ring-2 focus:ring-[var(--fm-forest)]"
              />
              {localityFilter && (
                <button
                  type="button"
                  onClick={() => setLocalityFilter('')}
                  aria-label={hi ? 'स्थान फ़िल्टर साफ करें' : 'Clear location filter'}
                  className="absolute right-2.5 top-1/2 -translate-y-1/2 p-1 text-[var(--fm-muted)] hover:text-[var(--fm-text)]"
                >
                  <X className="w-3.5 h-3.5" />
                </button>
              )}
              <datalist id="fairmeds-city-suggestions">
                {locationSuggestions.map((entry) => (
                  <option key={entry} value={entry} />
                ))}
              </datalist>
            </div>
          </div>

          {enteredPinQuery && activeDataset.length > 0 && !anyDatasetHasPinCodes && (
            <p className="text-xs text-[var(--fm-warn-fg)] bg-[var(--fm-warn-bg)] border border-[var(--fm-warn-border)] px-3 py-2 rounded-lg">
              {hi
                ? `पिन कोड ${enteredPinQuery} से खोज की जा रही है, लेकिन अभी प्रकाशित फार्मेसी सूचियों में पिन कोड फ़ील्ड उपलब्ध नहीं है। कृपया शहर या इलाका लिखकर प्रयास करें।`
                : `Searching by PIN code ${enteredPinQuery}, but currently published pharmacy listings do not include structured PIN codes yet. Try searching by city or locality name.`}
            </p>
          )}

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

              <button
                type="button"
                onClick={handleLoadSampleRx}
                disabled={rxScanning}
                className="min-h-[40px] px-3.5 py-2 border border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)] hover:bg-[var(--fm-hover)] text-[var(--fm-text)] text-xs font-medium rounded-lg inline-flex items-center gap-1.5 cursor-pointer"
              >
                <FileSearch className="w-3.5 h-3.5 text-[var(--fm-forest)]" />
                <span>{hi ? 'डेमो नमूना नुस्खा लोड करें' : 'Load Sample Prescription (Demo)'}</span>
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

        {/* Status Filter, Sort Controls & Results */}
        <section className="space-y-5">
          <div className="flex flex-col lg:flex-row lg:items-center justify-between gap-3">
            <div className="inline-flex flex-wrap items-center gap-1 p-1 bg-[var(--fm-surface-alt)] rounded-xl self-start">
              {(
                [
                  ['all', hi ? 'सभी परिणाम' : 'All Listings'],
                  ['in_stock', hi ? 'स्टॉक में' : 'In Stock'],
                  ['verified_recent', hi ? 'आज सत्यापित' : 'Verified Today'],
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

            <div className="flex flex-wrap items-center gap-2">
              {isUsingSampleData && (
                <div className="inline-flex items-center gap-2 text-xs px-3 py-1.5 rounded-full bg-[#D0B17B]/20 border border-[#D0B17B] text-[var(--fm-text)]">
                  <span>
                    {hi
                      ? 'नमूना दुकानें दिखाई जा रही हैं (असली स्टॉक नहीं)'
                      : 'Previewing labeled sample stores (not live store stock)'}
                  </span>
                  {isPreviewMode && onExitPreview ? (
                    <button
                      type="button"
                      onClick={onExitPreview}
                      className="underline font-semibold"
                    >
                      {hi ? 'प्रीव्यू बंद करें' : 'Exit preview'}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={() => setShowSamplePreview(false)}
                      className="underline font-semibold"
                    >
                      {hi ? 'बंद करें' : 'Hide'}
                    </button>
                  )}
                </div>
              )}

              <label className="inline-flex items-center gap-2 text-xs text-[var(--fm-muted)] bg-[var(--fm-surface)] border border-[var(--fm-border-strong)] rounded-xl px-3 min-h-[38px]">
                <ArrowUpDown className="w-3.5 h-3.5 text-[var(--fm-forest)] shrink-0" />
                <span className="whitespace-nowrap">{hi ? 'क्रम:' : 'Sort:'}</span>
                <select
                  value={sortMode}
                  onChange={(e) => setSortMode(e.target.value as PharmacySortMode)}
                  aria-label={hi ? 'फ़ार्मेसी क्रम चुनें' : 'Sort pharmacies'}
                  className="bg-transparent text-xs font-medium text-[var(--fm-text)] focus:outline-none cursor-pointer"
                >
                  <option value="distance">{hi ? 'दूरी के अनुसार' : 'Nearest First'}</option>
                  <option value="freshness">{hi ? 'नवीनतम सत्यापन' : 'Most Recently Verified'}</option>
                  <option value="availability">{hi ? 'अधिक उपलब्ध स्टॉक' : 'Most In-Stock Items'}</option>
                </select>
              </label>
            </div>
          </div>

          {/* Loading State */}
          {!isPreviewMode && !publicCloudLoaded ? (
            <div className="fm-card rounded-2xl p-10 text-center space-y-2 text-sm text-[var(--fm-muted)]">
              <Loader2 className="w-6 h-6 animate-spin mx-auto text-[var(--fm-forest)]" />
              <p>{hi ? 'सत्यापित फार्मेसी सूचियाँ लोड हो रही हैं...' : 'Checking verified public pharmacy listings...'}</p>
            </div>
          ) : !isPreviewMode && !hasRealListings && !showSamplePreview ? (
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
                  ? `"${queryText || localityFilter || statusFilter}" के लिए कोई मिलान करने वाली फार्मेसी सूची नहीं मिली।`
                  : `No pharmacy listings matched "${queryText || localityFilter || statusFilter}".`}
              </p>
              {(queryText || localityFilter || statusFilter !== 'all') && (
                <button
                  type="button"
                  onClick={() => {
                    setQueryText('');
                    setLocalityFilter('');
                    setStatusFilter('all');
                  }}
                  className="min-h-[38px] px-4 py-1.5 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)] text-xs font-medium text-[var(--fm-text)]"
                >
                  {hi ? 'सभी फ़िल्टर हटाएँ' : 'Reset filters'}
                </button>
              )}
            </div>
          ) : (
            <div className="space-y-6">
              {/* Nearby Pharmacies Directory */}
              <div className="space-y-3">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h2 className="text-base sm:text-lg font-semibold font-display text-[var(--fm-heading)]">
                      {hi ? 'आस-पास की फार्मेसियाँ' : 'Nearby Pharmacies'}{' '}
                      <span className="text-xs font-normal text-[var(--fm-muted)] font-sans">
                        ({nearbyPharmacies.length})
                      </span>
                    </h2>
                    <p className="text-xs text-[var(--fm-muted)]">
                      {sortMode === 'distance' && !anyPharmacyHasDistance
                        ? hi
                          ? 'फ़ार्मेसी निर्देशांक उपलब्ध न होने के कारण दूरी नहीं गणना की जा सकी; नवीनतम सत्यापन के अनुसार क्रमबद्ध किया गया है।'
                          : 'Sorted by verification freshness because published listings do not yet include map coordinates for distance calculation.'
                        : hi
                        ? 'स्टोर द्वारा सार्वजनिक रूप से साझा किए गए पते, समय और अंतिम सत्यापन स्थिति पर आधारित।'
                        : 'Grouped by pharmacy using publicly shared address, hours, and last-verified shelf status.'}
                    </p>
                  </div>
                </div>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {nearbyPharmacies.map((pharmacy) => {
                    const badge = getVerificationBadgeStyle(
                      pharmacy.verificationBucket === 'verified_recent'
                        ? 'fresh'
                        : pharmacy.verificationBucket === 'aging'
                        ? 'aging'
                        : pharmacy.verificationBucket === 'unverified'
                        ? 'unverified'
                        : 'stale',
                      pharmacy.inStockCount > 0,
                      pharmacy.freshnessLabel,
                      hi
                    );
                    const primaryListing = pharmacy.matchedListings[0];
                    const addressParts = [
                      pharmacy.address,
                      pharmacy.locality,
                      pharmacy.city,
                      pharmacy.pinCode,
                    ].filter(Boolean);

                    return (
                      <article
                        key={pharmacy.storeKey}
                        className="fm-card fm-card-interactive rounded-2xl p-5 flex flex-col justify-between gap-4"
                      >
                        <div className="space-y-3">
                          <div className="flex items-start justify-between gap-3">
                            <div className="min-w-0">
                              <div className="flex flex-wrap items-center gap-2">
                                <Store className="w-4 h-4 text-[var(--fm-forest)] shrink-0" />
                                <h3 className="text-base font-semibold text-[var(--fm-heading)] truncate">
                                  {pharmacy.storeName}
                                </h3>
                                {isUsingSampleData && (
                                  <span className="text-[0.625rem] font-mono px-2 py-0.5 rounded-full bg-[var(--fm-surface-alt)] border border-[var(--fm-border)] text-[var(--fm-muted)]">
                                    SAMPLE
                                  </span>
                                )}
                              </div>
                              <p className="text-xs text-[var(--fm-muted)] mt-1 flex items-start gap-1.5">
                                <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                                <span>
                                  {addressParts.join(', ')}
                                  {pharmacy.timings ? ` · ${pharmacy.timings}` : ''}
                                </span>
                              </p>
                            </div>

                            <div className="text-right shrink-0">
                              <span
                                className={`text-xs font-mono font-semibold ${
                                  pharmacy.distanceKm !== null
                                    ? 'text-[var(--fm-heading)]'
                                    : 'text-[var(--fm-muted)]'
                                }`}
                              >
                                {formatDistance(pharmacy.distanceKm, lang)}
                              </span>
                              {pharmacy.distanceKm === null && (
                                <p className="text-[0.625rem] text-[var(--fm-muted)] mt-0.5">
                                  {hi ? 'निर्देशांक नहीं' : 'No coordinates'}
                                </p>
                              )}
                            </div>
                          </div>

                          <div className="flex flex-wrap items-center gap-1.5">
                            <span
                              className={`inline-flex items-center gap-1.5 px-2.5 py-0.5 rounded-full border text-xs font-medium ${badge.cls}`}
                            >
                              <span className={`w-1.5 h-1.5 rounded-full ${badge.dot}`} />
                              <span>{badge.label}</span>
                            </span>
                            <span className="text-xs text-[var(--fm-muted)] px-2 py-0.5 rounded-full bg-[var(--fm-surface-alt)] border border-[var(--fm-border)]">
                              {hi
                                ? `${pharmacy.inStockCount}/${pharmacy.totalListings} उपलब्ध`
                                : `${pharmacy.inStockCount}/${pharmacy.totalListings} in stock`}
                            </span>
                            {pharmacy.contactPhone ? (
                              <span className="text-xs text-[var(--fm-text)] font-mono inline-flex items-center gap-1 px-2 py-0.5 rounded-full bg-[var(--fm-bg)] border border-[var(--fm-border)]">
                                <Phone className="w-3 h-3 text-[var(--fm-forest)]" />
                                <span>{pharmacy.contactPhone}</span>
                              </span>
                            ) : (
                              <span className="text-[0.6875rem] text-[var(--fm-muted)] px-2 py-0.5 rounded-full bg-[var(--fm-bg)] border border-[var(--fm-border)]">
                                {hi ? 'सार्वजनिक फोन नहीं' : 'No public phone'}
                              </span>
                            )}
                          </div>

                          <div className="pt-2 border-t border-[var(--fm-border)] space-y-1">
                            <p className="text-[0.6875rem] text-[var(--fm-muted)] font-medium">
                              {hi ? 'मिलान करने वाली दवाइयाँ:' : 'Matched medicines:'}
                            </p>
                            <div className="flex flex-wrap gap-1.5">
                              {pharmacy.matchedListings.slice(0, 4).map((med) => (
                                <span
                                  key={med.id}
                                  className="text-[0.6875rem] px-2 py-0.5 rounded-md border border-[var(--fm-border)] bg-[var(--fm-bg)] text-[var(--fm-text)]"
                                >
                                  {med.brandName}
                                  {!med.inStock ? (hi ? ' (समाप्त)' : ' (out)') : ''}
                                </span>
                              ))}
                              {pharmacy.matchedListings.length > 4 && (
                                <span className="text-[0.6875rem] px-2 py-0.5 rounded-md text-[var(--fm-muted)]">
                                  +{pharmacy.matchedListings.length - 4}{' '}
                                  {hi ? 'अन्य' : 'more'}
                                </span>
                              )}
                            </div>
                          </div>
                        </div>

                        <div className="pt-3 border-t border-[var(--fm-border)] flex flex-wrap items-center justify-between gap-2 text-xs">
                          <p className="text-[0.6875rem] font-mono text-[var(--fm-muted)] flex items-center gap-1">
                            <Clock className="w-3 h-3" />
                            <span>
                              {hi ? 'अंतिम पुष्टि:' : 'Last verified:'} {pharmacy.latestVerifiedAt}
                            </span>
                          </p>

                          <div className="flex flex-wrap items-center gap-2">
                            {pharmacy.directionsUrl && (
                              <a
                                href={pharmacy.directionsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                className="min-h-[36px] px-3 py-1.5 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] hover:bg-[var(--fm-surface-alt)] text-[var(--fm-text)] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
                              >
                                <ExternalLink className="w-3.5 h-3.5 text-[var(--fm-forest)]" />
                                <span>{hi ? 'रास्ता देखें' : 'Directions'}</span>
                              </a>
                            )}

                            <button
                              type="button"
                              onClick={() => {
                                setCopiedContact(false);
                                setContactTarget(primaryListing);
                              }}
                              className="min-h-[36px] px-3 py-1.5 rounded-lg bg-[var(--brand-forest)] hover:bg-[var(--brand-forest-hover)] text-white text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap"
                            >
                              <Phone className="w-3.5 h-3.5" />
                              <span>{hi ? 'संपर्क करें' : 'Contact'}</span>
                            </button>
                          </div>
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>

              {/* Individual Medicine Listings */}
              <div className="space-y-3">
                <h2 className="text-base sm:text-lg font-semibold font-display text-[var(--fm-heading)]">
                  {hi ? 'दवा उपलब्धता सूचियाँ' : 'Medicine Availability Listings'}{' '}
                  <span className="text-xs font-normal text-[var(--fm-muted)] font-sans">
                    ({filteredResults.length})
                  </span>
                </h2>

                <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
                  {filteredResults.map((item) => {
                    const freshness = getVerificationFreshness(item.lastVerifiedAt, lang);
                    const itemCoords = extractValidCoordinates(item.latitude, item.longitude);
                    const itemDistanceKm = calculateDistanceKm(locationState.coords, itemCoords);
                    const itemDirectionsUrl = buildDirectionsUrl({
                      destinationName: item.storeName,
                      address: item.address,
                      locality: item.locality,
                      city: item.city,
                      pinCode: getListingPinCode(item),
                      latitude: itemCoords?.latitude ?? null,
                      longitude: itemCoords?.longitude ?? null,
                      origin: locationState.coords,
                    });
                    const badge = getVerificationBadgeStyle(
                      freshness.tone,
                      item.inStock,
                      freshness.label,
                      hi
                    );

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
                            <div className="flex items-center justify-between gap-2">
                              <p className="font-semibold text-[var(--fm-text)] flex items-center gap-1.5 min-w-0">
                                <Store className="w-3.5 h-3.5 text-[var(--fm-forest)] shrink-0" />
                                <span className="truncate">{item.storeName}</span>
                              </p>
                              {itemDistanceKm !== null && (
                                <span className="font-mono text-[0.6875rem] font-semibold text-[var(--fm-heading)] shrink-0">
                                  {formatDistance(itemDistanceKm, lang)}
                                </span>
                              )}
                            </div>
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

                          <div className="flex items-center gap-2">
                            {itemDirectionsUrl && (
                              <a
                                href={itemDirectionsUrl}
                                target="_blank"
                                rel="noopener noreferrer"
                                aria-label={
                                  hi
                                    ? `${item.storeName} का रास्ता देखें`
                                    : `Directions to ${item.storeName}`
                                }
                                className="min-h-[38px] px-2.5 py-1.5 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] hover:bg-[var(--fm-surface-alt)] text-[var(--fm-text)] text-xs font-medium inline-flex items-center gap-1"
                              >
                                <ExternalLink className="w-3.5 h-3.5 text-[var(--fm-forest)]" />
                                <span className="hidden sm:inline">
                                  {hi ? 'रास्ता' : 'Map'}
                                </span>
                              </a>
                            )}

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
                        </div>
                      </article>
                    );
                  })}
                </div>
              </div>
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
              const phone = extractPublicPhone(contactTarget);
              const contactCoords = extractValidCoordinates(
                contactTarget.latitude,
                contactTarget.longitude
              );
              const contactDirectionsUrl = buildDirectionsUrl({
                destinationName: contactTarget.storeName,
                address: contactTarget.address,
                locality: contactTarget.locality,
                city: contactTarget.city,
                pinCode: getListingPinCode(contactTarget),
                latitude: contactCoords?.latitude ?? null,
                longitude: contactCoords?.longitude ?? null,
                origin: locationState.coords,
              });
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

                  {contactDirectionsUrl && (
                    <a
                      href={contactDirectionsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="w-full min-h-[40px] px-4 py-2 rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] hover:bg-[var(--fm-surface-alt)] text-[var(--fm-text)] text-xs font-medium inline-flex items-center justify-center gap-2"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-[var(--fm-forest)]" />
                      <span>
                        {hi ? 'Google Maps में रास्ता देखें' : 'Open Directions in Google Maps'}
                      </span>
                    </a>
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

      <PatientMitraWidget
        lang={lang}
        listings={activeDataset}
        isSampleData={isUsingSampleData}
        reduceMotion={reduceMotion}
        onApplySearch={(medicineName) => {
          setQueryText(medicineName);
          window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
        }}
      />
    </div>
  );
};
