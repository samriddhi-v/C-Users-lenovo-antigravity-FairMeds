import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowUpDown,
  Camera,
  Check,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Clock,
  Copy,
  ExternalLink,
  FileSearch,
  FileText,
  HelpCircle,
  Info,
  Layers,
  Loader2,
  MapPin,
  Navigation,
  Phone,
  RotateCcw,
  ShieldAlert,
  Trash2,
  Upload,
  X,
  XCircle,
} from 'lucide-react';
import { postJson } from '../../lib/apiClient';
import type { CapturedPhotoResult } from '../../hooks/useCameraStream';
import { CameraCapturePanel } from '../camera/CameraCapturePanel';
import { findCatalogueMatches } from '../../lib/catalogue';
import type {
  CatalogueMatchResult,
  ExtractionConfidence,
  ExtractionWarning,
  PrescriptionExtractionResult,
} from '../../lib/extractionTypes';
import {
  PRESCRIPTION_SAFETY_DISCLAIMER,
  validateAndNormalizePrescriptionResult,
} from '../../lib/extractionValidation';
import {
  applyDemoPharmacyLocations,
  DEFAULT_DEMO_SEARCH_LOCALITY_ID,
  DEMO_BENGALURU_LOCALITIES,
  DEMO_CONTACT_NOTICE,
  DEMO_ECOSYSTEM_ID,
  getDemoLocalityById,
  isSyntheticDemoPhone,
  resolveDemoLocality,
} from '../../lib/demoEcosystem';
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
import {
  buildDirectionsUrl,
  calculateDistanceKm,
  DISTANCE_DISCLAIMER,
  extractPublicPhone,
  extractValidCoordinates,
  getGeolocationErrorState,
  getListingPinCode,
  isValidPinCode,
  matchesLocationQuery,
  matchesMaxDistanceKm,
  normalizePinCode,
  type GeoCoordinates,
  type GeolocationStatus,
  type PharmacySortMode,
} from '../../lib/location';
import {
  buildAlternativeMedicineGroups,
  getListingFreshness,
  groupListingsByMedicine,
} from '../../lib/patientResultGroups';
import type { FontScale, SettingsCategory, ThemeMode } from '../../types/account';
import type { Language, PublicAvailabilityItem } from '../../types/fairmeds';
import { BotanicalEmptyIllustration } from '../BotanicalGraphics';
import { SharedTopBar } from '../SharedTopBar';
import { MedicineSearchBox } from '../MedicineSearchBox';
import type { EvaluatedOperatingStatus } from '../../types/operatingHours';
import { MedicineResultGroupCard } from './MedicineResultGroupCard';
import { PatientAccountMenu } from './PatientAccountMenu';
import { PatientMitraWidget } from './PatientMitraWidget';
import { PatientSettingsModal } from './PatientSettingsModal';

interface PatientWorkspaceProps {
  lang: Language;
  themeMode: ThemeMode;
  resolvedTheme?: 'light' | 'dark';
  fontScale?: FontScale;
  reduceMotion?: boolean;
  isPreviewMode?: boolean;
  onExitPreview?: () => void;
  onResetDemo?: () => void;
  verifiedPublicListings: PublicAvailabilityItem[];
  sampleListings: PublicAvailabilityItem[];
  publicCloudLoaded: boolean;
  /** Read-only operating-status lookup shared with the Pharmacy workspace (fails safely as closed if omitted). */
  getOperatingStatus?: (pharmacyId: string) => EvaluatedOperatingStatus;
  signedInLabel: string | null;
  onChangeLang: (next: Language) => void;
  onChangeTheme: (next: ThemeMode) => void;
  onChangeFontScale?: (next: FontScale) => void;
  onChangeReduceMotion?: (next: boolean) => void;
  onBack: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

interface ScannedMedicineEntry {
  lineId?: string;
  rawText?: string;
  brandOrWrittenName: string;
  likelyComposition: string;
  strength?: string;
  dosageForm?: string;
  releaseProfile?: string | null;
  dosageInstructions?: string | null;
  frequency?: string | null;
  duration?: string | null;
  otherInstructions?: string | null;
  confidence?: ExtractionConfidence;
  catalogueMatch?: CatalogueMatchResult;
  warnings?: ExtractionWarning[];
  status?: string;
  searchKeyword: string;
  legibility: 'clear' | 'uncertain';
  confirmed?: boolean;
}

interface UncertainRxEntry {
  rawSnippet: string;
  reason: string;
}

type AvailabilityFilter = 'in_stock' | 'verified_recent' | 'stale';

function normalizeInitialFilter(
  raw: PatientDemoPrefs['statusFilter']
): AvailabilityFilter {
  if (raw === 'verified_recent' || raw === 'stale') return raw;
  return 'in_stock';
}

function isDialablePhone(phone: string | null | undefined): phone is string {
  if (!phone) return false;
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

function buildPharmacyEnquiryMessage(
  item: Pick<PublicAvailabilityItem, 'brandName' | 'strength' | 'dosageForm'>,
  hi: boolean
): string {
  const name = (item.brandName || '').trim();
  const lowerName = name.toLowerCase();
  const strength = (item.strength || '').trim();
  const dosageForm = (item.dosageForm || '').trim();

  const parts: string[] = [name];
  if (strength && !lowerName.includes(strength.toLowerCase().replace(/\s+/g, '')) && !lowerName.includes(strength.toLowerCase())) {
    parts.push(strength);
  }
  if (dosageForm && !lowerName.includes(dosageForm.toLowerCase())) {
    parts.push(dosageForm.toLowerCase());
  }
  const medicineLabel = parts.filter(Boolean).join(' ');

  if (hi) {
    return `नमस्ते, मुझे ${medicineLabel} की आवश्यकता है। क्या कृपया बता सकते हैं कि यह दवा अभी आपकी फ़ार्मेसी में उपलब्ध है?`;
  }
  return `Hello, I am looking for ${medicineLabel}. Could you please confirm whether this medicine is currently available at your pharmacy?`;
}

export const PatientWorkspace: React.FC<PatientWorkspaceProps> = ({
  lang,
  themeMode,
  resolvedTheme,
  fontScale = 'md',
  reduceMotion = false,
  isPreviewMode = false,
  onExitPreview,
  onResetDemo,
  verifiedPublicListings,
  sampleListings,
  publicCloudLoaded,
  getOperatingStatus,
  signedInLabel,
  onChangeLang,
  onChangeTheme,
  onChangeFontScale,
  onChangeReduceMotion,
  onBack,
  onSignIn,
  onSignOut,
}) => {
  const hi = lang === 'hi';
  const rxFileInputRef = useRef<HTMLInputElement | null>(null);

  const [settingsOpen, setSettingsOpen] = useState(false);
  const [settingsTab, setSettingsTab] = useState<SettingsCategory>('appearance');

  const [initialPatientPrefs] = useState(() =>
    isPreviewMode
      ? loadDemoEnvelope<PatientDemoPrefs>({
          key: PATIENT_DEMO_STORAGE_KEY,
          schemaVersion: PATIENT_DEMO_SCHEMA_VERSION,
          ecosystemId: DEMO_ECOSYSTEM_ID,
          createDefault: () => DEFAULT_PATIENT_DEMO_PREFS,
          validate: isValidPatientDemoPrefs,
          workspaceLabel: 'Patient',
          allowWrite: true,
        })
      : { state: DEFAULT_PATIENT_DEMO_PREFS, recovered: false, migrated: false }
  );

  const [queryText, setQueryText] = useState(initialPatientPrefs.state.queryText);
  const [localityFilter, setLocalityFilter] = useState(initialPatientPrefs.state.localityFilter);
  const [selectedLocalityId, setSelectedLocalityId] = useState<string>(() => {
    const saved = getDemoLocalityById(initialPatientPrefs.state.selectedLocalityId);
    return saved ? saved.id : DEFAULT_DEMO_SEARCH_LOCALITY_ID;
  });
  const [localityInputError, setLocalityInputError] = useState<string | null>(null);
  const [maxDistanceKm, setMaxDistanceKm] = useState<number | null>(
    typeof initialPatientPrefs.state.maxDistanceKm === 'number' &&
      Number.isFinite(initialPatientPrefs.state.maxDistanceKm) &&
      initialPatientPrefs.state.maxDistanceKm > 0
      ? initialPatientPrefs.state.maxDistanceKm
      : null
  );
  const [statusFilter, setStatusFilter] = useState<AvailabilityFilter>(() =>
    normalizeInitialFilter(initialPatientPrefs.state.statusFilter)
  );
  const [showUnavailable, setShowUnavailable] = useState(false);
  const [rxPanelOpen, setRxPanelOpen] = useState(false);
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
    saveDemoEnvelope<PatientDemoPrefs>(
      PATIENT_DEMO_STORAGE_KEY,
      PATIENT_DEMO_SCHEMA_VERSION,
      {
        queryText,
        localityFilter,
        statusFilter,
        sortMode,
        selectedLocalityId,
        maxDistanceKm,
      },
      DEMO_ECOSYSTEM_ID
    );
  }, [isPreviewMode, queryText, localityFilter, statusFilter, sortMode, selectedLocalityId, maxDistanceKm]);

  useEffect(() => {
    if (!isPreviewMode) return;
    return subscribeDemoStorageEvent<PatientDemoPrefs>(
      PATIENT_DEMO_STORAGE_KEY,
      PATIENT_DEMO_SCHEMA_VERSION,
      isValidPatientDemoPrefs,
      (synced) => {
        setQueryText(synced.queryText);
        setLocalityFilter(synced.localityFilter);
        setStatusFilter(normalizeInitialFilter(synced.statusFilter));
        setSortMode(synced.sortMode);
        const syncedLoc = getDemoLocalityById(synced.selectedLocalityId);
        if (syncedLoc) setSelectedLocalityId(syncedLoc.id);
        setMaxDistanceKm(
          typeof synced.maxDistanceKm === 'number' &&
            Number.isFinite(synced.maxDistanceKm) &&
            synced.maxDistanceKm > 0
            ? synced.maxDistanceKm
            : null
        );
      }
    );
  }, [isPreviewMode]);

  // Ephemeral in-memory location state for live mode only (never used or persisted in Demo mode)
  const [locationState, setLocationState] = useState<{
    status: GeolocationStatus;
    coords: GeoCoordinates | null;
    message?: string;
  }>({ status: 'idle', coords: null });

  const activeDemoLocality = useMemo(
    () => (isPreviewMode ? getDemoLocalityById(selectedLocalityId) : null),
    [isPreviewMode, selectedLocalityId]
  );

  // Unified search origin coordinates:
  // - Demo Preview mode: strictly derived from the selected Bengaluru demo locality (NO GPS).
  // - Live mode: strictly from in-memory session geolocation when granted by the user.
  const searchOriginCoords: GeoCoordinates | null = useMemo(() => {
    if (isPreviewMode) {
      return activeDemoLocality
        ? { latitude: activeDemoLocality.latitude, longitude: activeDemoLocality.longitude }
        : null;
    }
    return locationState.coords;
  }, [isPreviewMode, activeDemoLocality, locationState.coords]);

  // Prescription upload, live camera capture, local preview & human confirmation state
  // (images stay strictly in React memory and are never written to localStorage).
  const [rxCameraOpen, setRxCameraOpen] = useState(false);
  const [rxCapturedFromCamera, setRxCapturedFromCamera] = useState(false);
  const [rxFileName, setRxFileName] = useState('');
  const [rxBase64, setRxBase64] = useState<string | undefined>();
  const [rxMime, setRxMime] = useState<string | undefined>();
  const [rxPreviewUrl, setRxPreviewUrl] = useState<string | null>(null);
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
  const [copiedMessage, setCopiedMessage] = useState(false);

  // Contextual inline alternatives disclosure (collapsed by default, resets when query changes)
  const [alternativesExpanded, setAlternativesExpanded] = useState(false);

  useEffect(() => {
    setAlternativesExpanded(false);
    setShowUnavailable(false);
  }, [queryText]);

  useEffect(() => {
    if (!contactTarget) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setContactTarget(null);
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [contactTarget]);

  const hasRealListings = verifiedPublicListings.length > 0;
  const resolvedSampleListings = useMemo(
    () => applyDemoPharmacyLocations(sampleListings),
    [sampleListings]
  );
  const activeDataset = isPreviewMode
    ? resolvedSampleListings
    : hasRealListings
    ? verifiedPublicListings
    : showSamplePreview
    ? resolvedSampleListings
    : [];

  const isUsingSampleData = isPreviewMode || (!hasRealListings && showSamplePreview);

  // Operating-status gate: only currently OPEN pharmacies enter the Patient default dataset.
  // Fails safely as unavailable (`false`) if a schedule is missing, invalid, or lookup is absent.
  const openDataset = useMemo(
    () =>
      activeDataset.filter((item) => {
        if (!getOperatingStatus) return false;
        return getOperatingStatus(item.pharmacyId).isOpen;
      }),
    [activeDataset, getOperatingStatus]
  );

  const hasActiveSearch = queryText.trim().length > 0;

  const locationSuggestions = useMemo(() => {
    const set = new Set<string>();
    openDataset.forEach((item) => {
      if (item.city) set.add(item.city);
      if (item.locality) set.add(item.locality);
      const pin = getListingPinCode(item);
      if (pin) set.add(pin);
    });
    return Array.from(set);
  }, [openDataset]);

  const anyDatasetHasCoords = useMemo(
    () =>
      openDataset.some(
        (item) => extractValidCoordinates(item.latitude, item.longitude) !== null
      ),
    [openDataset]
  );

  const anyDatasetHasPinCodes = useMemo(
    () => openDataset.some((item) => getListingPinCode(item) !== null),
    [openDataset]
  );

  const enteredPinQuery = useMemo(() => {
    const normalized = normalizePinCode(localityFilter);
    return normalized.length === 6 && isValidPinCode(normalized) ? normalized : null;
  }, [localityFilter]);

  const catalogueMatches = useMemo(() => findCatalogueMatches(queryText), [queryText]);

  // Match all open-pharmacy listings relevant to the active search query & locality/distance rules
  // (before separating available vs unavailable and applying freshness filter).
  const queryMatchedOpenListings = useMemo(() => {
    const q = queryText.trim();
    if (!q) return [];
    if (isPreviewMode && localityInputError) return [];

    return openDataset.filter((item) => {
      if (!listingMatchesMedicineQuery(item, q)) return false;
      if (!isPreviewMode && localityFilter.trim() && !matchesLocationQuery(item, localityFilter)) {
        return false;
      }
      if (maxDistanceKm !== null && searchOriginCoords) {
        const itemDistance = calculateDistanceKm(
          searchOriginCoords,
          extractValidCoordinates(item.latitude, item.longitude)
        );
        if (!matchesMaxDistanceKm(itemDistance, maxDistanceKm)) {
          return false;
        }
      }
      return true;
    });
  }, [
    openDataset,
    queryText,
    isPreviewMode,
    localityInputError,
    localityFilter,
    maxDistanceKm,
    searchOriginCoords,
  ]);

  // Apply availability & freshness filter to available listings (default strictly = valid sellable stock)
  const filteredAvailableListings = useMemo(
    () =>
      queryMatchedOpenListings.filter((item) => {
        if (!item.inStock) return false;
        const freshness = getListingFreshness(item.lastVerifiedAt, lang);
        if (statusFilter === 'verified_recent') {
          return freshness.tone === 'fresh';
        }
        if (statusFilter === 'stale') {
          return freshness.tone === 'stale' || freshness.tone === 'unverified';
        }
        return true;
      }),
    [queryMatchedOpenListings, statusFilter, lang]
  );

  // Unified medicine groups: exact medicine heading -> matching open pharmacies underneath
  const medicineGroups = useMemo(() => {
    const q = queryText.trim();
    if (!q) return [];
    const unavailableListings = queryMatchedOpenListings.filter((item) => !item.inStock);
    return groupListingsByMedicine(
      [...filteredAvailableListings, ...unavailableListings],
      {
        query: q,
        userLocation: searchOriginCoords,
        lang,
        sortMode,
        includeDirections: !isPreviewMode,
      }
    );
  }, [
    queryText,
    filteredAvailableListings,
    queryMatchedOpenListings,
    searchOriginCoords,
    lang,
    sortMode,
    isPreviewMode,
  ]);

  const availableMedicineGroups = useMemo(
    () => medicineGroups.filter((g) => g.availablePharmacies.length > 0),
    [medicineGroups]
  );

  const unavailableOnlyGroups = useMemo(
    () => medicineGroups.filter((g) => g.availablePharmacies.length === 0 && g.unavailablePharmacies.length > 0),
    [medicineGroups]
  );

  const totalUnavailableCount = useMemo(
    () => medicineGroups.reduce((sum, g) => sum + g.unavailablePharmacies.length, 0),
    [medicineGroups]
  );

  const totalMatchingAvailablePharmacies = useMemo(
    () => availableMedicineGroups.reduce((sum, g) => sum + g.availablePharmacies.length, 0),
    [availableMedicineGroups]
  );

  const anyPharmacyHasDistance = useMemo(
    () =>
      medicineGroups.some(
        (g) =>
          g.availablePharmacies.some((p) => p.distanceKm !== null) ||
          g.unavailablePharmacies.some((p) => p.distanceKm !== null)
      ),
    [medicineGroups]
  );

  // Count matching closed-pharmacy listings purely internally to explain empty results honestly
  // without ever exposing closed pharmacies in default results.
  const closedMatchingCount = useMemo(() => {
    const q = queryText.trim().toLowerCase();
    if (!q) return 0;
    return activeDataset.filter((item) => {
      const isOpen = getOperatingStatus ? getOperatingStatus(item.pharmacyId).isOpen : false;
      if (isOpen) return false;
      if (!listingMatchesMedicineQuery(item, q)) return false;
      if (!isPreviewMode && localityFilter.trim() && !matchesLocationQuery(item, localityFilter)) {
        return false;
      }
      if (maxDistanceKm !== null && searchOriginCoords) {
        const d = calculateDistanceKm(
          searchOriginCoords,
          extractValidCoordinates(item.latitude, item.longitude)
        );
        if (!matchesMaxDistanceKm(d, maxDistanceKm)) return false;
      }
      return item.inStock;
    }).length;
  }, [
    activeDataset,
    getOperatingStatus,
    queryText,
    localityFilter,
    isPreviewMode,
    maxDistanceKm,
    searchOriginCoords,
  ]);

  // Contextual same-composition alternatives — rendered as separate MedicineResultGroupCard entries
  // strictly matching composition, strength, dosage form, and release profile against open in-stock listings.
  const compositionAlternatives = useMemo(() => {
    const q = queryText.trim();
    if (!q || activeDataset.length === 0) return null;

    const openQueryMatches = openDataset.filter((item) => listingMatchesMedicineQuery(item, q));
    const hasInStockMatch = openQueryMatches.some((item) => item.inStock);
    const queryMatches = activeDataset.filter((item) => listingMatchesMedicineQuery(item, q));

    const primaryMatch = openQueryMatches[0] || queryMatches[0];
    const primaryRef = catalogueMatches[0];

    if (queryMatches.length === 0 && !primaryRef) return null;

    const rawComposition = primaryMatch?.composition || primaryRef?.composition || '';
    const rawStrength = primaryMatch?.strength || primaryRef?.strength || '';
    const rawDosageForm = primaryMatch?.dosageForm || primaryRef?.dosageForm || '';
    const sourceBrand = primaryMatch?.brandName || primaryRef?.brandName || q;

    const filteredOpenInStock = openDataset.filter((item) => {
      if (!item.inStock) return false;
      if (isPreviewMode && localityInputError) return false;
      if (!isPreviewMode && localityFilter.trim() && !matchesLocationQuery(item, localityFilter)) {
        return false;
      }
      if (maxDistanceKm !== null && searchOriginCoords) {
        const d = calculateDistanceKm(
          searchOriginCoords,
          extractValidCoordinates(item.latitude, item.longitude)
        );
        if (!matchesMaxDistanceKm(d, maxDistanceKm)) return false;
      }
      return true;
    });

    const alternativeGroups = buildAlternativeMedicineGroups({
      targetBrandName: sourceBrand,
      targetComposition: rawComposition,
      targetStrength: rawStrength,
      targetDosageForm: rawDosageForm,
      targetCatalogueEntry: primaryRef ?? null,
      openInStockListings: filteredOpenInStock,
      userLocation: searchOriginCoords,
      lang,
      sortMode,
      includeDirections: !isPreviewMode,
    });

    // When the searched medicine IS available at open pharmacies, only expose the optional
    // collapsed "View similar alternatives" trigger when comparable in-stock alternatives exist.
    if (hasInStockMatch && alternativeGroups.length === 0) {
      return null;
    }

    return {
      sourceBrand,
      compositionLabel: rawComposition,
      strengthLabel: rawStrength,
      isListedOutOfStock: !hasInStockMatch && queryMatches.length > 0,
      isAvailableAtOpenPharmacy: hasInStockMatch,
      alternativeGroups,
    };
  }, [
    queryText,
    catalogueMatches,
    activeDataset,
    openDataset,
    isPreviewMode,
    localityInputError,
    localityFilter,
    maxDistanceKm,
    searchOriginCoords,
    lang,
    sortMode,
  ]);

  // Derived 5-step prescription progress state
  const rxStep = useMemo(() => {
    const anyConfirmed = rxItems.some((item) => item.confirmed);
    const searchedConfirmed =
      anyConfirmed &&
      rxItems.some(
        (item) =>
          item.confirmed &&
          item.searchKeyword.trim().length > 0 &&
          queryText.trim().toLowerCase() === item.searchKeyword.trim().toLowerCase()
      );
    if (searchedConfirmed) return 5;
    if (anyConfirmed) return 4;
    if (rxItems.length > 0 || rxUncertain.length > 0) return 3;
    if (rxScanning) return 2;
    if (rxBase64 || rxFileName) return 1;
    return 0;
  }, [rxItems, rxUncertain.length, rxScanning, rxBase64, rxFileName, queryText]);

  const handleSelectDemoLocality = (localityId: string) => {
    const match = getDemoLocalityById(localityId);
    if (!match) return;
    setSelectedLocalityId(match.id);
    setLocalityFilter(match.name);
    setLocalityInputError(null);
  };

  const handleDemoLocalityInputChange = (rawValue: string) => {
    setLocalityFilter(rawValue);
    const trimmed = rawValue.trim();
    if (!trimmed) {
      setLocalityInputError(null);
      return;
    }
    const resolved = resolveDemoLocality(trimmed);
    if (resolved) {
      setSelectedLocalityId(resolved.id);
      setLocalityInputError(null);
    } else {
      setLocalityInputError(
        hi
          ? `"${trimmed}" समर्थित डेमो इलाकों की सूची में नहीं है। कृपया सूची से बेंगलुरु का कोई समर्थित इलाका चुनें।`
          : `"${trimmed}" is not in the supported Bengaluru demo locality list. Please choose a supported locality from the dropdown.`
      );
    }
  };

  const handleRequestLocation = () => {
    // Demo Preview mode strictly avoids navigator.geolocation / GPS permission prompts.
    if (isPreviewMode) return;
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

  const handleClearRxFile = () => {
    setRxBase64(undefined);
    setRxMime(undefined);
    setRxFileName('');
    setRxPreviewUrl(null);
    setRxCapturedFromCamera(false);
    if (rxFileInputRef.current) {
      rxFileInputRef.current.value = '';
    }
  };

  useEffect(() => {
    return () => {
      // Ensure prescription photo/base64 never linger across workspace unmount.
      setRxBase64(undefined);
      setRxPreviewUrl(null);
    };
  }, []);

  const handleRxPhotoConfirmed = (photo: CapturedPhotoResult) => {
    setRxCameraOpen(false);
    setRxFileName(photo.fileName);
    setRxMime(photo.mimeType);
    setRxBase64(photo.base64);
    setRxPreviewUrl(photo.dataUrl);
    setRxCapturedFromCamera(true);
    setRxError(null);
    setImageClearedNotice(false);
    setRxPanelOpen(true);
  };

  const handleRxUpload = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    const mime = f.type || 'image/jpeg';
    setRxFileName(f.name);
    setRxMime(mime);
    setRxCapturedFromCamera(false);
    setRxError(null);
    setImageClearedNotice(false);
    setRxPanelOpen(true);
    const reader = new FileReader();
    reader.onload = () => {
      const dataUrl = String(reader.result || '');
      setRxBase64(dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl);
      setRxPreviewUrl(mime.startsWith('image/') ? dataUrl : null);
    };
    reader.readAsDataURL(f);
  };

  const mapExtractionToRxEntries = (result: PrescriptionExtractionResult): ScannedMedicineEntry[] =>
    result.medicines.map((m) => ({
      lineId: m.lineId,
      rawText: m.rawText,
      brandOrWrittenName: m.brandName,
      likelyComposition: m.genericComposition || '',
      strength: m.strength || undefined,
      dosageForm: m.dosageForm || undefined,
      releaseProfile: m.releaseProfile,
      dosageInstructions: m.dosageInstructions,
      frequency: m.frequency,
      duration: m.duration,
      otherInstructions: m.otherInstructions,
      confidence: m.confidence,
      catalogueMatch: m.catalogueMatch,
      warnings: m.warnings,
      status: m.status,
      searchKeyword: m.searchKeyword,
      legibility: m.status === 'needs_review' || m.confidence.level === 'low' ? 'uncertain' : 'clear',
      confirmed: false,
    }));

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
    setImageClearedNotice(false);

    try {
      const data = await postJson<PrescriptionExtractionResult>('/api/ai/scan-prescription', {
        fileBase64: rxBase64,
        mimeType: rxMime,
        textContent: !rxBase64 ? queryText.trim() : undefined,
        filename: rxFileName || undefined,
      });

      const extracted = Array.isArray(data.medicines)
        ? mapExtractionToRxEntries(data)
        : [];
      setRxSummary(
        `${data.detectedTextSummary || ''}${data.modelUsed ? ` (Live AI · ${data.modelUsed})` : ''}`.trim()
      );
      setRxItems(extracted);
      setRxUncertain(
        Array.isArray(data.uncertainItems)
          ? data.uncertainItems.map((u) => ({ rawSnippet: u.rawSnippet, reason: u.reason }))
          : []
      );
      setRxNotice(data.safetyDisclaimer || PRESCRIPTION_SAFETY_DISCLAIMER);
    } catch (err) {
      setRxError(
        err instanceof Error
          ? err.message
          : hi
          ? 'नुस्खा पढ़ने में समस्या आई। कृपया दवा का नाम सीधे टाइप करें।'
          : 'Could not read prescription. Please type the medicine name directly.'
      );
    } finally {
      // Drop raw upload base64 immediately after transmission; keep rxPreviewUrl in React memory
      // strictly for side-by-side comparison during review until the user clears it or unmounts.
      if (rxBase64) {
        setRxBase64(undefined);
        setRxMime(undefined);
      }
      setRxScanning(false);
    }
  };

  const handleLoadSampleRx = () => {
    handleClearRxFile();
    setRxPanelOpen(true);
    setRxError(null);
    setImageClearedNotice(false);
    const demoResult = validateAndNormalizePrescriptionResult(
      {
        detectedTextSummary: hi
          ? 'डेमो नमूना नुस्खा (सिमुलेटेड): 3 दवा नाम पढ़े गए — खोजने से पहले स्वयं पुष्टि करें।'
          : 'Demo Sample Prescription (Simulated — not live AI): 3 medicine names extracted for availability lookup.',
        medicines: [
          {
            rawText: 'Tab Dolo 650',
            brandName: 'Dolo 650 Tablet',
            genericComposition: 'Paracetamol IP',
            strength: '650 mg',
            dosageForm: 'Tablet',
            releaseProfile: 'immediate',
            dosageInstructions: null,
            frequency: null,
            duration: null,
            searchKeyword: 'Dolo 650',
            isIllegible: false,
            uncertainFields: [],
            confidence: { level: 'high', score: 0.94 },
          },
          {
            rawText: 'Cap Pan-D PR',
            brandName: 'Pan-D Capsule PR',
            genericComposition: 'Pantoprazole 40mg + Domperidone 30mg',
            strength: '40mg / 30mg',
            dosageForm: 'Capsule',
            releaseProfile: 'dual_ec_pr',
            dosageInstructions: null,
            frequency: null,
            duration: null,
            searchKeyword: 'Pan-D',
            isIllegible: false,
            uncertainFields: [],
            confidence: { level: 'high', score: 0.91 },
          },
          {
            rawText: 'Tab Augm... 625',
            brandName: 'Augmentin 625 Duo',
            genericComposition: 'Amoxycillin 500mg + Clavulanic Acid 125mg',
            strength: '625 mg',
            dosageForm: 'Tablet',
            releaseProfile: 'immediate',
            dosageInstructions: null,
            frequency: null,
            duration: null,
            searchKeyword: 'Augmentin 625',
            isIllegible: false,
            uncertainFields: ['brandName'],
            confidence: { level: 'low', score: 0.42 },
          },
        ],
        uncertainItems: [
          {
            rawSnippet: 'Augm... 625',
            reason: hi
              ? 'हस्तलेख आंशिक रूप से अस्पष्ट है — कृपया अपने चिकित्सक या फ़ार्मासिस्ट से पुष्टि करें।'
              : 'Handwriting partially unclear — please confirm directly with your prescriber or pharmacist.',
          },
        ],
        confidence: { level: 'low', score: null },
      },
      { sourceKind: 'demo', isDemoExtraction: true, modelUsed: null }
    );
    setRxSummary(demoResult.detectedTextSummary);
    setRxItems(mapExtractionToRxEntries(demoResult));
    setRxUncertain(demoResult.uncertainItems.map((u) => ({ rawSnippet: u.rawSnippet, reason: u.reason })));
    setRxNotice(PRESCRIPTION_SAFETY_DISCLAIMER);
  };

  const handleLoadChronicSampleRx = () => {
    handleClearRxFile();
    setRxPanelOpen(true);
    setRxError(null);
    setImageClearedNotice(false);
    const demoResult = validateAndNormalizePrescriptionResult(
      {
        detectedTextSummary: hi
          ? 'डेमो नमूना नुस्खा #2 (सिमुलेटेड · क्रॉनिक रिफ़िल): 4 दवा नाम पढ़े गए।'
          : 'Demo Sample Prescription #2 (Simulated Chronic Refill — not live AI): 4 medicine names for availability lookup.',
        medicines: [
          {
            rawText: 'Tab Telma 40',
            brandName: 'Telma 40 Tablet',
            genericComposition: 'Telmisartan IP',
            strength: '40 mg',
            dosageForm: 'Tablet',
            releaseProfile: 'immediate',
            dosageInstructions: null,
            frequency: null,
            duration: null,
            searchKeyword: 'Telma 40',
            isIllegible: false,
            uncertainFields: [],
            confidence: { level: 'high', score: 0.93 },
          },
          {
            rawText: 'Tab Glycomet-GP 1',
            brandName: 'Glycomet-GP 1',
            genericComposition: 'Glimepiride 1mg + Metformin 500mg SR',
            strength: '1mg / 500mg',
            dosageForm: 'Tablet',
            releaseProfile: 'sustained_release',
            dosageInstructions: null,
            frequency: null,
            duration: null,
            searchKeyword: 'Glycomet-GP 1',
            isIllegible: false,
            uncertainFields: [],
            confidence: { level: 'high', score: 0.9 },
          },
          {
            rawText: 'Tab Atorva 10',
            brandName: 'Atorva 10 Tablet',
            genericComposition: 'Atorvastatin IP',
            strength: '10 mg',
            dosageForm: 'Tablet',
            releaseProfile: 'immediate',
            dosageInstructions: null,
            frequency: null,
            duration: null,
            searchKeyword: 'Atorva 10',
            isIllegible: false,
            uncertainFields: [],
            confidence: { level: 'medium', score: 0.72 },
          },
          {
            rawText: 'Rosuv... 10?',
            brandName: 'Rosuvas 10 Tablet',
            genericComposition: 'Rosuvastatin IP',
            strength: '10 mg',
            dosageForm: 'Tablet',
            releaseProfile: 'immediate',
            dosageInstructions: null,
            frequency: null,
            duration: null,
            searchKeyword: 'Rosuvas 10',
            isIllegible: false,
            uncertainFields: ['brandName', 'strength'],
            confidence: { level: 'low', score: 0.38 },
          },
        ],
        uncertainItems: [
          {
            rawSnippet: 'Rosuv... 10?',
            reason: hi
              ? 'ब्रांड नाम व शक्ति धुँधली है — कृपया अपने चिकित्सक या फ़ार्मासिस्ट से पुष्टि करें।'
              : 'Brand spelling and strength are blurred — please confirm directly with your prescriber or pharmacist.',
          },
        ],
        confidence: { level: 'low', score: null },
      },
      { sourceKind: 'demo', isDemoExtraction: true, modelUsed: null }
    );
    setRxSummary(demoResult.detectedTextSummary);
    setRxItems(mapExtractionToRxEntries(demoResult));
    setRxUncertain(demoResult.uncertainItems.map((u) => ({ rawSnippet: u.rawSnippet, reason: u.reason })));
    setRxNotice(PRESCRIPTION_SAFETY_DISCLAIMER);
  };

  const handleResetPatientDemo = () => {
    setQueryText('');
    setLocalityFilter('');
    setSelectedLocalityId(DEFAULT_DEMO_SEARCH_LOCALITY_ID);
    setLocalityInputError(null);
    setMaxDistanceKm(null);
    setStatusFilter('in_stock');
    setShowUnavailable(false);
    setRxPanelOpen(false);
    setSortMode('distance');
    handleClearRxFile();
    setRxSummary('');
    setRxItems([]);
    setRxUncertain([]);
    setRxNotice(null);
    setRxError(null);
    setImageClearedNotice(false);
    setDemoRecoveryNotice(null);
    saveDemoEnvelope<PatientDemoPrefs>(
      PATIENT_DEMO_STORAGE_KEY,
      PATIENT_DEMO_SCHEMA_VERSION,
      DEFAULT_PATIENT_DEMO_PREFS,
      DEMO_ECOSYSTEM_ID
    );
    // Intentionally decoupled: Patient reset NEVER calls Pharmacy's onResetDemo()
    // so Pharmacy inventory, logs, invoices, pools, and Clinic demo state remain untouched.
    void onResetDemo;
    setConfirmResetOpen(false);
    setResetDoneNotice(
      hi
        ? 'रोगी डेमो खोज फ़िल्टर और नुस्खा सत्र रीसेट हो गए। फ़ार्मेसी और क्लिनिक डेटा सुरक्षित हैं।'
        : 'Patient demo filters and prescription session reset. Pharmacy and Clinic demo data are unchanged.'
    );
    window.setTimeout(() => setResetDoneNotice(null), 4000);
  };

  const handleCopyContact = async (text: string, target: 'phone' | 'message' = 'phone') => {
    try {
      await navigator.clipboard.writeText(text);
      if (target === 'message') {
        setCopiedMessage(true);
        window.setTimeout(() => setCopiedMessage(false), 2000);
      } else {
        setCopiedContact(true);
        window.setTimeout(() => setCopiedContact(false), 2000);
      }
    } catch {
      // ignore clipboard errors
    }
  };

  const rxSteps = hi
    ? ['अपलोड करें', 'AI पढ़ेगा', 'जाँचें व सुधारें', 'पुष्टि करें', 'खोजें']
    : ['Upload', 'AI reads', 'Review & edit', 'Confirm', 'Search'];

  const handleOpenContact = (item: PublicAvailabilityItem) => {
    setCopiedContact(false);
    setCopiedMessage(false);
    setContactTarget(item);
  };

  return (
    <div
      className={`min-h-screen bg-[var(--fm-bg)] text-[var(--fm-text)] flex flex-col ${
        reduceMotion ? 'motion-reduce' : ''
      }`}
    >
      <SharedTopBar
        workspace="patient"
        lang={lang}
        themeMode={themeMode}
        resolvedTheme={resolvedTheme}
        isPreviewMode={isPreviewMode}
        onBrandClick={onBack}
        onBackToWorkspaces={onBack}
        onExitPreview={onExitPreview}
        onChangeTheme={onChangeTheme}
        onOpenSettings={() => {
          setSettingsTab('appearance');
          setSettingsOpen(true);
        }}
        accountSlot={
          <PatientAccountMenu
            lang={lang}
            signedInLabel={signedInLabel}
            isPreviewMode={isPreviewMode}
            onExitPreview={onExitPreview}
            onBackToWorkspaces={onBack}
            onOpenSettings={(tab) => {
              setSettingsTab(tab || 'appearance');
              setSettingsOpen(true);
            }}
            onSignIn={onSignIn}
            onSignOut={onSignOut}
          />
        }
      />

      <main className="flex-1 max-w-[1120px] w-full mx-auto px-4 sm:px-6 py-6 sm:py-8 space-y-6 fm-enter">
        {/* Demo Preview Banner */}
        {isPreviewMode && (
          <div className="rounded-xl border border-[var(--fm-warn-border)] bg-[var(--fm-warn-bg)] px-4 py-3 text-xs text-[var(--fm-warn-fg)] space-y-2.5">
            <div className="flex flex-wrap items-center justify-between gap-2.5">
              <span className="leading-relaxed">
                {hi
                  ? 'डेमो प्रीव्यू (सिमुलेटेड डेटा): यहाँ दिख रही फ़ार्मेसी सूचियाँ, पिन कोड व उपलब्धता वास्तविक नहीं हैं। आपकी खोज प्राथमिकताएँ केवल इस ब्राउज़र में सहेजी जाती हैं।'
                  : 'Demo Preview (Simulated Data): Pharmacy listings, PIN codes, and availability shown here are simulated for demonstration only. Search preferences persist locally in this browser.'}
              </span>
              {!confirmResetOpen && (
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(true)}
                  className="fm-focus min-h-[36px] px-3 py-1.5 rounded-lg border border-[var(--fm-warn-border)] bg-[var(--fm-surface)] text-[var(--fm-text)] font-medium inline-flex items-center gap-1.5 hover:bg-[var(--fm-surface-alt)] whitespace-nowrap shrink-0 cursor-pointer"
                >
                  <RotateCcw className="w-3.5 h-3.5" />
                  <span>{hi ? 'डेमो रीसेट करें' : 'Reset demo'}</span>
                </button>
              )}
            </div>
            {confirmResetOpen && (
              <div className="pt-2.5 border-t border-[var(--fm-warn-border)] flex flex-wrap items-center justify-between gap-2.5">
                <span className="font-medium text-[var(--fm-danger-fg)]">
                  {hi
                    ? 'क्या आप वाकई डेमो खोज फ़िल्टर और सैंपल डेटा रीसेट करना चाहते हैं?'
                    : 'Discard saved demo search filters and restore default sample listings? Real Firebase data is never affected.'}
                </span>
                <div className="flex items-center gap-2 shrink-0">
                  <button
                    type="button"
                    onClick={() => setConfirmResetOpen(false)}
                    className="fm-focus min-h-[36px] px-3 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] text-[var(--fm-text)] font-medium whitespace-nowrap cursor-pointer"
                  >
                    {hi ? 'रद्द करें' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    onClick={handleResetPatientDemo}
                    className="fm-focus min-h-[36px] px-3 rounded-lg bg-[var(--fm-danger-fg)] hover:opacity-90 text-[var(--fm-surface-elevated)] font-semibold inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{hi ? 'हाँ, रीसेट करें' : 'Confirm reset'}</span>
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

        {/* Stage B: Welcoming Discovery Hero & Search Anchor */}
        <section
          className="rounded-2xl border border-[var(--fm-border)] p-5 sm:p-7 space-y-5"
          style={{
            background: 'var(--fm-gradient-hero-banner)',
            boxShadow: 'var(--fm-shadow)',
          }}
        >
          <div className="flex flex-col lg:flex-row lg:items-end justify-between gap-4">
            <div className="space-y-1.5 max-w-2xl">
              <p className="text-xs font-medium text-[var(--fm-accent)]">
                {hi ? 'मरीज़ खोज पोर्टल' : 'Patient medicine discovery'}
              </p>
              <h1
                className="text-2xl sm:text-3xl lg:text-[2.125rem] font-semibold font-display text-[var(--fm-heading)] leading-tight"
                style={{ textWrap: 'balance' }}
              >
                {hi
                  ? 'आस-पास की फार्मेसियों में दवा उपलब्धता खोजें'
                  : 'Find verified medicine availability nearby'}
              </h1>
              <p className="text-sm text-[var(--fm-text-soft)] leading-relaxed">
                {hi
                  ? 'दवा का नाम खोजें या अपने नुस्खे से नाम पढ़कर स्वयं पुष्टि करें। दुकान जाने से पहले अंतिम सत्यापन समय देखें और फ़ोन पर पुष्टि करें।'
                  : 'Search by medicine name or confirm names read from your prescription. Check when each store last verified stock, then call before visiting.'}
              </p>
            </div>

            {!isPreviewMode ? (
              <div className="flex flex-wrap items-center gap-2 self-start shrink-0">
                <button
                  type="button"
                  onClick={handleRequestLocation}
                  disabled={locationState.status === 'requesting'}
                  className="fm-focus min-h-[42px] px-4 py-2 rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] hover:bg-[var(--fm-hover)] text-xs font-medium text-[var(--fm-text)] inline-flex items-center gap-2 whitespace-nowrap transition-colors cursor-pointer disabled:opacity-60"
                >
                  {locationState.status === 'requesting' ? (
                    <Loader2 className="w-4 h-4 animate-spin text-[var(--fm-accent)]" />
                  ) : (
                    <Navigation className="w-4 h-4 text-[var(--fm-accent)]" />
                  )}
                  <span>
                    {locationState.status === 'requesting'
                      ? hi
                        ? 'लोकेशन ली जा रही है…'
                        : 'Requesting location…'
                      : locationState.status === 'granted'
                      ? hi
                        ? 'लोकेशन अपडेट करें'
                        : 'Refresh location'
                      : hi
                      ? 'मेरी लोकेशन उपयोग करें'
                      : 'Use my location'}
                  </span>
                </button>

                {locationState.status === 'granted' && (
                  <button
                    type="button"
                    onClick={handleClearLocation}
                    className="fm-focus min-h-[42px] px-3 py-2 rounded-xl border border-[var(--fm-border)] bg-[var(--fm-surface-alt)] hover:bg-[var(--fm-hover)] text-xs font-medium text-[var(--fm-muted)] hover:text-[var(--fm-text)] inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                  >
                    <X className="w-3.5 h-3.5" />
                    <span>{hi ? 'हटाएँ' : 'Clear'}</span>
                  </button>
                )}
              </div>
            ) : (
              <div className="flex items-center gap-2 self-start shrink-0 rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] px-3.5 min-h-[42px] text-xs">
                <MapPin className="w-3.5 h-3.5 text-[var(--fm-accent)] shrink-0" />
                <span className="text-[var(--fm-muted)] whitespace-nowrap">
                  {hi ? 'खोज स्थान:' : 'Searching from:'}
                </span>
                <span className="font-semibold text-[var(--fm-heading)] whitespace-nowrap">
                  {activeDemoLocality
                    ? `${activeDemoLocality.name}, Bengaluru`
                    : hi
                    ? 'समर्थित इलाका चुनें'
                    : 'Choose locality'}
                </span>
              </div>
            )}
          </div>

          {/* Primary Search Inputs */}
          <div className="grid grid-cols-1 md:grid-cols-12 gap-3 pt-1">
            <div className="md:col-span-6">
              <MedicineSearchBox
                value={queryText}
                onChange={setQueryText}
                listings={openDataset}
                listingsLoaded={isPreviewMode || publicCloudLoaded}
                lang={lang}
                placeholder={
                  hi
                    ? 'दवा का नाम लिखें (जैसे Dolo 650, Telma 40)…'
                    : 'Search medicine name (e.g. Dolo 650, Augmentin, Telma 40)…'
                }
                ariaLabel={hi ? 'दवा का नाम खोजें' : 'Search medicine name'}
              />
            </div>

            {isPreviewMode ? (
              <>
                <div className="md:col-span-3 relative">
                  <MapPin className="w-4 h-4 text-[var(--fm-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                  <select
                    value={selectedLocalityId}
                    onChange={(e) => handleSelectDemoLocality(e.target.value)}
                    aria-label={hi ? 'बेंगलुरु का इलाका चुनें' : 'Select Bengaluru search locality'}
                    className="w-full min-h-[48px] pl-9 pr-3 bg-[var(--fm-input-bg)] border border-[var(--fm-border-strong)] rounded-xl text-sm font-medium text-[var(--fm-text)] focus:outline-none focus:ring-2 focus:ring-[var(--fm-focus-ring)] cursor-pointer"
                  >
                    {DEMO_BENGALURU_LOCALITIES.map((loc) => (
                      <option key={loc.id} value={loc.id}>
                        {loc.name}
                      </option>
                    ))}
                  </select>
                </div>

                <div className="md:col-span-3 relative">
                  <input
                    type="text"
                    value={localityFilter}
                    onChange={(e) => handleDemoLocalityInputChange(e.target.value)}
                    list="fairmeds-city-suggestions"
                    placeholder={
                      hi
                        ? 'इलाका टाइप करें (जैसे Indiranagar)'
                        : 'Type locality (e.g. Indiranagar)'
                    }
                    aria-label={hi ? 'बेंगलुरु इलाका खोजें' : 'Type a supported Bengaluru locality'}
                    className={`w-full min-h-[48px] px-3.5 pr-9 bg-[var(--fm-input-bg)] border rounded-xl text-sm text-[var(--fm-text)] placeholder:text-[var(--fm-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--fm-focus-ring)] transition-colors ${
                      localityInputError
                        ? 'border-[var(--fm-danger-border)]'
                        : 'border-[var(--fm-border-strong)]'
                    }`}
                  />
                  {localityFilter && (
                    <button
                      type="button"
                      onClick={() => {
                        setLocalityFilter('');
                        setLocalityInputError(null);
                      }}
                      aria-label={hi ? 'स्थान पाठ साफ करें' : 'Clear locality text'}
                      className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] flex items-center justify-center rounded-md text-[var(--fm-muted)] hover:text-[var(--fm-text)] hover:bg-[var(--fm-surface-2)] cursor-pointer"
                    >
                      <X className="w-3.5 h-3.5" />
                    </button>
                  )}
                  <datalist id="fairmeds-city-suggestions">
                    {DEMO_BENGALURU_LOCALITIES.map((loc) => (
                      <option key={loc.id} value={loc.name} />
                    ))}
                  </datalist>
                </div>
              </>
            ) : (
              <div className="md:col-span-6 relative">
                <MapPin className="w-4 h-4 text-[var(--fm-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  type="text"
                  value={localityFilter}
                  onChange={(e) => setLocalityFilter(e.target.value)}
                  list="fairmeds-city-suggestions"
                  placeholder={
                    hi
                      ? 'शहर, इलाका या पिन कोड'
                      : 'City, locality, or PIN code'
                  }
                  aria-label={
                    hi
                      ? 'शहर, इलाका या पिन कोड से फ़िल्टर करें'
                      : 'Filter by city, locality, or PIN code'
                  }
                  className="w-full min-h-[48px] pl-10 pr-10 bg-[var(--fm-input-bg)] border border-[var(--fm-border-strong)] rounded-xl text-sm text-[var(--fm-text)] placeholder:text-[var(--fm-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--fm-focus-ring)] focus:border-[var(--fm-focus-ring)] transition-colors"
                />
                {localityFilter && (
                  <button
                    type="button"
                    onClick={() => setLocalityFilter('')}
                    aria-label={hi ? 'स्थान फ़िल्टर साफ करें' : 'Clear location filter'}
                    className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] flex items-center justify-center rounded-md text-[var(--fm-muted)] hover:text-[var(--fm-text)] hover:bg-[var(--fm-surface-2)] cursor-pointer"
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
            )}
          </div>

          {/* Secondary Compact Controls Row: Guidance + Collapsible Prescription Entry */}
          <div className="flex flex-wrap items-center justify-between gap-2.5 pt-0.5">
            {!hasActiveSearch ? (
              <p className="text-xs text-[var(--fm-muted)] leading-relaxed">
                {hi
                  ? 'दवा का ब्रांड नाम या संरचना टाइप करें — टाइप शुरू करने पर सुझाव दिखाई देंगे।'
                  : 'Type a brand name or composition to see matching suggestions and nearby open pharmacies.'}
              </p>
            ) : (
              <span className="text-xs text-[var(--fm-muted)]">
                {hi ? 'नुस्खे से दवा जोड़ना चाहते हैं?' : 'Have a prescription?'}
              </span>
            )}

            <button
              type="button"
              aria-expanded={rxPanelOpen}
              aria-controls="patient-prescription-panel"
              onClick={() => setRxPanelOpen((prev) => !prev)}
              className="fm-focus min-h-[38px] px-3.5 py-1.5 rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] hover:bg-[var(--fm-hover)] text-xs font-medium text-[var(--fm-text)] inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors shrink-0"
            >
              <FileSearch className="w-3.5 h-3.5 text-[var(--fm-accent)] shrink-0" />
              <span>
                {rxItems.length > 0
                  ? hi
                    ? `नुस्खा सूची (${rxItems.length})`
                    : `Prescription items (${rxItems.length})`
                  : hi
                  ? 'नुस्खे से खोजें'
                  : 'Upload prescription'}
              </span>
              {rxPanelOpen ? (
                <ChevronUp className="w-3.5 h-3.5 text-[var(--fm-muted)] shrink-0" />
              ) : (
                <ChevronDown className="w-3.5 h-3.5 text-[var(--fm-muted)] shrink-0" />
              )}
            </button>
          </div>

          {/* Location Privacy / Unsupported Locality / Approximate Distance Notice */}
          {isPreviewMode ? (
            localityInputError ? (
              <div
                role="alert"
                className="rounded-xl border border-[var(--fm-warn-border)] bg-[var(--fm-warn-bg)] px-3.5 py-2.5 text-xs text-[var(--fm-warn-fg)] flex items-start gap-2"
              >
                <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>{localityInputError}</span>
              </div>
            ) : (
              <p className="text-xs text-[var(--fm-muted)] flex items-start gap-1.5">
                <Info className="w-3.5 h-3.5 shrink-0 mt-0.5" />
                <span>
                  {hi ? DISTANCE_DISCLAIMER.hi : DISTANCE_DISCLAIMER.en}{' '}
                  {hi
                    ? 'डेमो मोड में कोई GPS अनुमति या वास्तविक लोकेशन नहीं ली जाती।'
                    : 'Demo mode never requests GPS permission or reads your actual device location.'}
                </span>
              </p>
            )
          ) : locationState.status === 'granted' && locationState.coords ? (
            <div className="pt-3 border-t border-[var(--fm-border)] text-xs text-[var(--fm-success-fg)] flex items-start gap-2">
              <MapPin className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <p className="leading-relaxed">
                <span className="font-semibold">
                  {hi ? 'अनुमानित लोकेशन सक्रिय' : 'Approximate location active'}
                </span>{' '}
                <span className="font-mono tabular-nums">
                  ({locationState.coords.latitude.toFixed(2)},{' '}
                  {locationState.coords.longitude.toFixed(2)})
                </span>
                {' · '}
                {locationState.message}
                {activeDataset.length > 0 && !anyDatasetHasCoords && (
                  <>
                    {' '}
                    {hi
                      ? 'अभी सूचीबद्ध फ़ार्मेसियों ने निर्देशांक प्रकाशित नहीं किए हैं, इसलिए दूरी नहीं दिखाई जा सकती।'
                      : 'Distance cannot be computed yet because listed pharmacies have not published map coordinates.'}
                  </>
                )}
              </p>
            </div>
          ) : locationState.message ? (
            <div className="pt-3 border-t border-[var(--fm-border)] text-xs text-[var(--fm-warn-fg)] flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>{locationState.message}</span>
            </div>
          ) : (
            <p className="text-xs text-[var(--fm-muted)] flex items-center gap-1.5">
              <Info className="w-3.5 h-3.5 shrink-0" />
              <span>
                {hi
                  ? 'लोकेशन वैकल्पिक है — केवल क्लिक करने पर माँगी जाती है और कहीं सहेजी नहीं जाती।'
                  : 'Location is optional, only requested when you click, and stays in memory for this session only.'}
              </span>
            </p>
          )}

          {!isPreviewMode && enteredPinQuery && activeDataset.length > 0 && !anyDatasetHasPinCodes && (
            <div className="rounded-xl border border-[var(--fm-warn-border)] bg-[var(--fm-warn-bg)] px-3.5 py-2.5 text-xs text-[var(--fm-warn-fg)] flex items-start gap-2">
              <AlertTriangle className="w-3.5 h-3.5 shrink-0 mt-0.5" />
              <span>
                {hi
                  ? `पिन कोड ${enteredPinQuery} से खोज की जा रही है, लेकिन अभी प्रकाशित फार्मेसी सूचियों में पिन कोड फ़ील्ड उपलब्ध नहीं है। कृपया शहर या इलाका लिखकर प्रयास करें।`
                  : `Searching by PIN code ${enteredPinQuery}, but currently published pharmacy listings do not include structured PIN codes yet. Try searching by city or locality name.`}
              </span>
            </div>
          )}
        </section>

        {/* Stage C: Collapsible Prescription Reading Panel (keeps normal search uncluttered) */}
        {rxPanelOpen && (
        <section
          id="patient-prescription-panel"
          className="fm-card rounded-2xl p-5 sm:p-6 space-y-4"
        >
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div className="space-y-1">
              <h2 className="text-base sm:text-lg font-semibold font-display text-[var(--fm-heading)]">
                {hi ? 'नुस्खे से दवा नाम पहचानें' : 'Read medicine names from a prescription'}
              </h2>
              <p className="text-xs sm:text-sm text-[var(--fm-muted)] max-w-2xl">
                {hi
                  ? 'फोटो या PDF अपलोड करें — AI केवल नाम पढ़ने में मदद करेगा, और खोजने से पहले प्रत्येक नाम की पुष्टि करना ज़रूरी है।'
                  : 'Upload a photo or PDF to extract medicine names for stock lookup. You must review and confirm each name before searching.'}
              </p>
            </div>

            <p className="text-xs text-[var(--fm-terracotta-fg)] flex items-center gap-1.5 shrink-0">
              <ShieldAlert className="w-3.5 h-3.5 shrink-0" />
              <span>
                {hi
                  ? 'AI से त्रुटि हो सकती है — मूल नुस्खा हमेशा जाँचें'
                  : 'AI may be inaccurate — always check original'}
              </span>
            </p>
          </div>

          {/* 5-Step Progress Indicator */}
          <ol
            aria-label={hi ? 'नुस्खा खोज चरण' : 'Prescription workflow steps'}
            className="grid grid-cols-5 gap-1.5 sm:gap-2 pt-1"
          >
            {rxSteps.map((stepLabel, index) => {
              const stepNum = index + 1;
              const isCompleted = rxStep > stepNum;
              const isCurrent = rxStep === stepNum;
              return (
                <li key={stepLabel} className="min-w-0 space-y-1.5">
                  <div
                    className={`h-1 rounded-full transition-colors ${
                      isCompleted || isCurrent
                        ? 'bg-[var(--fm-accent)]'
                        : 'bg-[var(--fm-border)]'
                    }`}
                  />
                  <p
                    className={`text-[11px] leading-tight truncate ${
                      isCurrent
                        ? 'font-semibold text-[var(--fm-heading)]'
                        : isCompleted
                        ? 'font-medium text-[var(--fm-accent)]'
                        : 'text-[var(--fm-muted)]'
                    }`}
                  >
                    <span className="tabular-nums mr-1">{stepNum}.</span>
                    <span className="hidden sm:inline">{stepLabel}</span>
                    <span className="sm:hidden">{stepLabel.split(' ')[0]}</span>
                  </p>
                </li>
              );
            })}
          </ol>

          {/* Local File Preview before scanning */}
          {(rxPreviewUrl || rxFileName) && (
            <div className="flex flex-col sm:flex-row sm:items-center gap-3.5 rounded-xl bg-[var(--fm-surface-2)] border border-[var(--fm-border)] p-3.5">
              {rxPreviewUrl ? (
                <img
                  src={rxPreviewUrl}
                  alt={hi ? 'अपलोड किए गए नुस्खे का पूर्वावलोकन' : 'Uploaded prescription preview'}
                  referrerPolicy="no-referrer"
                  className="w-20 h-20 rounded-lg object-cover border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] shrink-0"
                />
              ) : (
                <div className="w-16 h-16 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] flex items-center justify-center shrink-0">
                  <FileText className="w-6 h-6 text-[var(--fm-accent)]" />
                </div>
              )}

              <div className="min-w-0 flex-1 space-y-1">
                <p className="text-sm font-medium text-[var(--fm-heading)] truncate">
                  {rxFileName}
                </p>
                <p className="text-xs text-[var(--fm-muted)]">
                  {rxCapturedFromCamera
                    ? hi
                      ? 'फ़ोटो अस्थायी रूप से सत्र में रखी गई है — डिवाइस स्टोरेज में सहेजी नहीं गई और अभी पढ़ी नहीं गई है।'
                      : 'Captured locally in memory only — not saved to device storage and not yet analyzed.'
                    : hi
                    ? 'केवल पढ़ने के लिए अस्थायी स्थानीय पूर्वावलोकन — स्कैन होते ही हटा दिया जाएगा।'
                    : 'Temporary local preview for reading only — cleared from this session immediately after scanning.'}
                </p>
              </div>

              <div className="flex flex-wrap items-center gap-2 self-start sm:self-center shrink-0">
                {rxCapturedFromCamera && (
                  <button
                    type="button"
                    onClick={() => setRxCameraOpen(true)}
                    disabled={rxScanning}
                    className="fm-focus min-h-[38px] px-3 py-1.5 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] hover:bg-[var(--fm-hover)] text-xs font-medium text-[var(--fm-text)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                  >
                    <RotateCcw className="w-3.5 h-3.5 text-[var(--fm-accent)]" />
                    <span>{hi ? 'दोबारा लें' : 'Retake'}</span>
                  </button>
                )}
                <button
                  type="button"
                  onClick={handleClearRxFile}
                  disabled={rxScanning}
                  className="fm-focus min-h-[38px] px-3 py-1.5 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] hover:bg-[var(--fm-hover)] text-xs font-medium text-[var(--fm-text)] inline-flex items-center gap-1.5 cursor-pointer disabled:opacity-50"
                >
                  <Trash2 className="w-3.5 h-3.5" />
                  <span>{hi ? 'हटाएँ' : 'Remove'}</span>
                </button>
              </div>
            </div>
          )}

          {/* Upload / Camera / Action Controls */}
          <div className="flex flex-wrap items-center gap-2.5">
            <button
              type="button"
              onClick={() => setRxCameraOpen(true)}
              disabled={rxScanning}
              className="fm-focus fm-btn-primary min-h-[42px] px-4 py-2 text-xs font-semibold rounded-xl inline-flex items-center gap-2 whitespace-nowrap cursor-pointer disabled:opacity-45"
            >
              <Camera className="w-4 h-4" />
              <span>{hi ? 'कैमरा से फ़ोटो लें' : 'Take Photo'}</span>
            </button>

            <label className="fm-focus min-h-[42px] px-4 py-2 bg-[var(--fm-surface-alt)] hover:bg-[var(--fm-hover)] border border-[var(--fm-border-strong)] rounded-xl text-xs font-medium text-[var(--fm-text)] cursor-pointer inline-flex items-center gap-2 whitespace-nowrap transition-colors">
              <Upload className="w-4 h-4 text-[var(--fm-accent)]" />
              <span>
                {rxFileName
                  ? hi
                    ? 'फ़ाइल बदलें'
                    : 'Change file'
                  : hi
                  ? 'फ़ोटो / PDF अपलोड करें'
                  : 'Upload prescription'}
              </span>
              <input
                ref={rxFileInputRef}
                type="file"
                accept="image/*,.pdf"
                onChange={handleRxUpload}
                className="sr-only"
              />
            </label>

            <CameraCapturePanel
              isOpen={rxCameraOpen}
              title={hi ? 'नुस्खे की फ़ोटो लें' : 'Capture prescription photo'}
              subtitle={
                hi
                  ? 'पूरे नुस्खे को अच्छी रोशनी में रखें। पढ़ने से पहले आप फ़ोटो जाँच या दोबारा ले सकते हैं।'
                  : 'Keep the full prescription in clear lighting. You can preview, retake, or confirm before anything is read.'
              }
              filePrefix="fairmeds-prescription"
              uploadFallbackLabel={hi ? 'फ़ोटो / PDF चुनें' : 'Upload image / PDF'}
              privacyNote={
                hi
                  ? 'गोपनीयता: यह फ़ोटो ब्राउज़र स्टोरेज में सहेजी नहीं जाती और बिना आपकी पुष्टि के कोई दवा नाम खोजा नहीं जाएगा।'
                  : 'Privacy: Captured photos stay strictly in session memory (never saved to localStorage). Nothing is analyzed or searched until you confirm.'
              }
              lang={lang}
              onConfirmPhoto={handleRxPhotoConfirmed}
              onClose={() => setRxCameraOpen(false)}
              onUploadFallback={() => rxFileInputRef.current?.click()}
            />

            <button
              type="button"
              onClick={handleScanRx}
              disabled={rxScanning || (!rxBase64 && !queryText.trim())}
              className="fm-focus min-h-[42px] px-4 py-2 bg-[var(--fm-primary-bg)] hover:bg-[var(--fm-primary-hover)] text-[var(--fm-primary-fg)] text-xs font-semibold rounded-xl inline-flex items-center gap-2 whitespace-nowrap transition-colors disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
            >
              {rxScanning ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <FileSearch className="w-4 h-4" />
              )}
              <span>
                {rxScanning
                  ? hi
                    ? 'नुस्खा पढ़ा जा रहा है…'
                    : 'Reading prescription…'
                  : hi
                  ? 'नुस्खा पहचानें'
                  : 'Identify from prescription'}
              </span>
            </button>

            <button
              type="button"
              onClick={handleLoadSampleRx}
              disabled={rxScanning}
              className="fm-focus fm-btn-secondary min-h-[42px] px-3.5 py-2 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <span>{hi ? 'नमूना नुस्खा 1 (डेमो)' : 'Sample Rx 1: Acute (Demo)'}</span>
            </button>

            <button
              type="button"
              onClick={handleLoadChronicSampleRx}
              disabled={rxScanning}
              className="fm-focus fm-btn-secondary min-h-[42px] px-3.5 py-2 text-xs font-semibold rounded-xl inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
            >
              <span>{hi ? 'नमूना नुस्खा 2 (डेमो)' : 'Sample Rx 2: Refill (Demo)'}</span>
            </button>
          </div>

          {imageClearedNotice && (
            <p className="text-xs text-[var(--fm-success-fg)] flex items-center gap-1.5">
              <CheckCircle2 className="w-3.5 h-3.5 shrink-0" />
              <span>
                {hi
                  ? 'गोपनीयता सूचना: आपका अपलोड किया गया नुस्खा व पूर्वावलोकन सत्र से हटा दिया गया।'
                  : 'Privacy notice: Your uploaded prescription preview has been cleared from this session.'}
              </span>
            </p>
          )}

          {rxError && (
            <div className="bg-[var(--fm-danger-bg)] border border-[var(--fm-danger-border)] text-[var(--fm-danger-fg)] px-3.5 py-2.5 rounded-xl text-xs">
              {rxError}
            </div>
          )}

          {/* Review, Edit & Explicit Confirmation Step */}
          {(rxNotice || rxItems.length > 0 || rxUncertain.length > 0) && (
            <div className="pt-4 border-t border-[var(--fm-border)] space-y-4">
              {rxNotice && (
                <p className="text-xs font-medium text-[var(--fm-text-soft)] flex items-start gap-2 leading-relaxed">
                  <ShieldAlert className="w-4 h-4 text-[var(--fm-accent)] shrink-0 mt-0.5" />
                  <span>{rxNotice}</span>
                </p>
              )}

              {/* Side-by-side original preview kept strictly in React memory during review */}
              {rxPreviewUrl && (
                <div className="rounded-xl border border-[var(--fm-border)] bg-[var(--fm-surface-2)] p-3 flex flex-col sm:flex-row sm:items-center gap-3">
                  <img
                    src={rxPreviewUrl}
                    alt={hi ? 'मूल नुस्खा पूर्वावलोकन' : 'Original prescription preview for comparison'}
                    className="max-h-48 w-auto rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] object-contain"
                  />
                  <div className="space-y-2 text-xs">
                    <p className="font-semibold text-[var(--fm-heading)]">
                      {hi
                        ? 'समीक्षा के लिए मूल नुस्खा पूर्वावलोकन'
                        : 'Original prescription preview (compare each line)'}
                    </p>
                    <p className="text-[var(--fm-text-soft)]">
                      {hi
                        ? 'यह फ़ोटो केवल अस्थायी सत्र मेमोरी में रखी गई है — ब्राउज़र स्टोरेज में कभी सहेजी नहीं जाती।'
                        : 'Held in session memory only — never saved to localStorage. Raw upload payload was already cleared.'}
                    </p>
                    <button
                      type="button"
                      onClick={() => {
                        handleClearRxFile();
                        setImageClearedNotice(true);
                      }}
                      className="fm-focus min-h-[34px] px-3 py-1 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] hover:bg-[var(--fm-hover)] text-xs font-semibold text-[var(--fm-heading)] cursor-pointer"
                    >
                      {hi ? 'पूर्वावलोकन अभी हटाएँ' : 'Clear preview now'}
                    </button>
                  </div>
                </div>
              )}

              {rxSummary && (
                <p className="text-xs text-[var(--fm-muted)] leading-relaxed">
                  <strong className="text-[var(--fm-text)]">
                    {hi ? 'पढ़ा गया पाठ:' : 'Detected summary:'}
                  </strong>{' '}
                  {rxSummary}
                </p>
              )}

              {rxItems.length > 0 && (
                <div className="space-y-2.5">
                  <p className="text-xs font-semibold text-[var(--fm-heading)]">
                    {hi
                      ? 'प्रत्येक नाम जाँचें या सुधारें, फिर पुष्टि करके स्टोर खोजें (कोई स्वतः विकल्प नहीं):'
                      : 'Review or edit each medicine name, confirm it, then search stores (no auto-substitution):'}
                  </p>

                  <div className="divide-y divide-[var(--fm-border)] border border-[var(--fm-border)] rounded-xl overflow-hidden bg-[var(--fm-surface)]">
                    {rxItems.map((entry, idx) => {
                      const matchStatus = entry.catalogueMatch?.status;
                      const matchBadge =
                        matchStatus === 'exact_match'
                          ? { label: 'Exact match', cls: 'bg-[var(--fm-success-bg)] border-[var(--fm-success-border)] text-[var(--fm-success-fg)]' }
                          : matchStatus === 'probable_match'
                          ? { label: 'Probable match', cls: 'bg-[var(--fm-info-bg)] border-[var(--fm-info-border)] text-[var(--fm-info-fg)]' }
                          : matchStatus === 'ambiguous'
                          ? { label: 'Ambiguous', cls: 'bg-[var(--fm-warn-bg)] border-[var(--fm-warn-border)] text-[var(--fm-warn-fg)]' }
                          : matchStatus === 'needs_review'
                          ? { label: 'Needs review', cls: 'bg-[var(--fm-danger-bg)] border-[var(--fm-danger-border)] text-[var(--fm-danger-fg)]' }
                          : matchStatus === 'unmatched'
                          ? { label: 'Not in demo catalogue', cls: 'bg-[var(--fm-surface-alt)] border-[var(--fm-border)] text-[var(--fm-muted)]' }
                          : null;

                      return (
                        <div
                          key={entry.lineId || idx}
                          className="flex flex-col md:flex-row md:items-start justify-between gap-3 p-3.5 text-xs"
                        >
                          <div className="flex-1 min-w-0 space-y-2">
                            <div className="flex flex-wrap items-center gap-2">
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
                                aria-label={
                                  hi
                                    ? `पढ़ी गई दवा ${idx + 1}`
                                    : `Extracted medicine ${idx + 1}`
                                }
                                className="w-full sm:w-56 min-h-[38px] px-3 py-1.5 border border-[var(--fm-border-strong)] rounded-lg bg-[var(--fm-input-bg)] font-medium text-[var(--fm-text)] focus:outline-none focus:ring-2 focus:ring-[var(--fm-focus-ring)]"
                              />
                              {matchBadge && (
                                <span className={`px-2 py-0.5 rounded-md border text-[11px] font-semibold ${matchBadge.cls}`}>
                                  {matchBadge.label}
                                </span>
                              )}
                              {entry.releaseProfile && (
                                <span className="px-2 py-0.5 rounded-md border border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)] text-[11px] font-mono text-[var(--fm-text)]">
                                  Release: {entry.releaseProfile.replace(/_/g, ' ')}
                                </span>
                              )}
                              {entry.confidence && (
                                <span className="text-[11px] text-[var(--fm-muted)]">
                                  Conf: {entry.confidence.level}
                                </span>
                              )}
                            </div>

                            <div className="flex flex-wrap items-center gap-x-3 gap-y-1 text-[11px] text-[var(--fm-muted)]">
                              {entry.rawText && entry.rawText !== entry.searchKeyword && (
                                <span>
                                  Raw: <strong className="font-mono text-[var(--fm-text)]">{entry.rawText}</strong>
                                </span>
                              )}
                              {[entry.strength, entry.dosageForm].filter(Boolean).length > 0 && (
                                <span>{[entry.strength, entry.dosageForm].filter(Boolean).join(' · ')}</span>
                              )}
                              {entry.likelyComposition && <span>{entry.likelyComposition}</span>}
                            </div>

                            {/* Legible dosage instructions — explicitly NEVER inferred */}
                            <div className="text-[11px] text-[var(--fm-text-soft)] bg-[var(--fm-surface-2)] rounded-lg px-2.5 py-1.5 border border-[var(--fm-border-soft)]">
                              {entry.dosageInstructions || entry.frequency || entry.duration ? (
                                <div className="flex flex-wrap gap-x-3 gap-y-0.5">
                                  {entry.dosageInstructions && (
                                    <span><strong>Directions:</strong> {entry.dosageInstructions}</span>
                                  )}
                                  {entry.frequency && (
                                    <span><strong>Frequency:</strong> {entry.frequency}</span>
                                  )}
                                  {entry.duration && (
                                    <span><strong>Duration:</strong> {entry.duration}</span>
                                  )}
                                  {entry.otherInstructions && (
                                    <span><strong>Other:</strong> {entry.otherInstructions}</span>
                                  )}
                                </div>
                              ) : (
                                <span className="text-[var(--fm-muted)]">
                                  {hi
                                    ? 'खुराक निर्देश स्पष्ट नहीं थे — जानबूझकर खाली छोड़े गए (कोई अनुमान नहीं)।'
                                    : 'Dosage instructions: Not clearly readable — intentionally left blank (never inferred).'}
                                </span>
                              )}
                            </div>

                            {(entry.legibility === 'uncertain' ||
                              entry.catalogueMatch?.releaseProfileMismatch ||
                              (entry.warnings || []).some((w) => w.severity === 'warning')) && (
                              <div className="space-y-0.5 text-[11px] text-[var(--fm-terracotta-fg)] font-medium">
                                {entry.legibility === 'uncertain' && (
                                  <p className="inline-flex items-center gap-1">
                                    <AlertTriangle className="w-3 h-3 shrink-0" />
                                    {hi ? 'हस्तलेखन ध्यान से जाँचें' : 'Verify handwriting carefully against the original prescription'}
                                  </p>
                                )}
                                {entry.catalogueMatch?.releaseProfileMismatch && (
                                  <p>
                                    ⚠ Release profile mismatch — do not treat IR, PR, SR, EC, or fast-release as equivalent.
                                  </p>
                                )}
                              </div>
                            )}

                            {/* Informational candidates only (never auto-substituted) */}
                            {entry.catalogueMatch &&
                              entry.catalogueMatch.candidates.length > 0 &&
                              (entry.catalogueMatch.status === 'ambiguous' ||
                                entry.catalogueMatch.status === 'needs_review') && (
                                <p className="text-[11px] text-[var(--fm-muted)]">
                                  Reference entries to verify with pharmacist:{' '}
                                  {entry.catalogueMatch.candidates.map((c) => c.brandName).join(', ')}.
                                </p>
                              )}
                          </div>

                          <div className="flex flex-wrap items-center gap-2 shrink-0">
                            <button
                              type="button"
                              onClick={() => {
                                const next = [...rxItems];
                                next[idx] = { ...next[idx], confirmed: !entry.confirmed };
                                setRxItems(next);
                              }}
                              className={`fm-focus min-h-[38px] px-3.5 py-1.5 rounded-lg border font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer transition-colors ${
                                entry.confirmed
                                  ? 'bg-[var(--fm-success-bg)] border-[var(--fm-success-border)] text-[var(--fm-success-fg)]'
                                  : 'bg-[var(--fm-surface-alt)] border-[var(--fm-border-strong)] text-[var(--fm-text)] hover:bg-[var(--fm-hover)]'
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
                                  : 'Confirm name'}
                              </span>
                            </button>

                            <button
                              type="button"
                              disabled={!entry.confirmed || !entry.searchKeyword.trim()}
                              onClick={() => setQueryText(entry.searchKeyword)}
                              className="fm-focus min-h-[38px] px-3.5 py-1.5 bg-[var(--fm-primary-bg)] hover:bg-[var(--fm-primary-hover)] text-[var(--fm-primary-fg)] rounded-lg font-semibold whitespace-nowrap disabled:opacity-40 cursor-pointer disabled:cursor-not-allowed transition-colors"
                            >
                              {hi ? 'स्टोर खोजें' : 'Search stores'}
                            </button>
                          </div>
                        </div>
                      );
                    })}
                  </div>
                </div>
              )}

              {rxUncertain.length > 0 && (
                <div className="bg-[var(--fm-warn-bg)] border border-[var(--fm-warn-border)] rounded-xl p-3.5 space-y-1.5 text-xs">
                  <p className="font-semibold text-[var(--fm-warn-fg)] flex items-center gap-1.5">
                    <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                    <span>
                      {hi
                        ? 'अस्पष्ट प्रविष्टियाँ — अनुमान नहीं लगाया गया (सीधे फार्मासिस्ट को दिखाएँ):'
                        : 'Uncertain / illegible lines (not guessed — show original prescription to pharmacist):'}
                    </span>
                  </p>
                  {rxUncertain.map((u, i) => (
                    <p key={i} className="text-[var(--fm-text-soft)]">
                      “{u.rawSnippet}” — {u.reason}
                    </p>
                  ))}
                </div>
              )}
            </div>
          )}
        </section>
        )}

        {/* Stage D: Unified Search-First Results (ONE MEDICINE → MATCHING PHARMACIES) */}
        <section className="space-y-4">
          {hasActiveSearch && (
            <div className="space-y-2.5">
              {/* Compact Availability Filter Row */}
              <div className="flex flex-wrap items-center justify-between gap-2.5">
                <div className="flex flex-wrap items-center gap-2">
                  <div className="inline-flex items-center gap-0.5 p-0.5 bg-[var(--fm-surface-alt)] rounded-lg border border-[var(--fm-border)]">
                    {(
                      [
                        ['in_stock', hi ? 'स्टॉक में' : 'In Stock'],
                        ['verified_recent', hi ? 'आज सत्यापित' : 'Verified Today'],
                        ['stale', hi ? 'पुराना / असत्यापित' : 'Stale'],
                      ] as const
                    ).map(([key, label]) => (
                      <button
                        key={key}
                        type="button"
                        onClick={() => setStatusFilter(key)}
                        className={`fm-focus min-h-[34px] px-3 py-1 text-xs rounded-md whitespace-nowrap transition-colors cursor-pointer ${
                          statusFilter === key
                            ? 'bg-[var(--fm-primary-bg)] text-[var(--fm-primary-fg)] font-semibold shadow-sm'
                            : 'text-[var(--fm-text-soft)] font-medium hover:bg-[var(--fm-hover)] hover:text-[var(--fm-heading)]'
                        }`}
                      >
                        {label}
                      </button>
                    ))}
                  </div>

                  {totalUnavailableCount > 0 && (
                    <button
                      type="button"
                      aria-pressed={showUnavailable}
                      onClick={() => setShowUnavailable((prev) => !prev)}
                      className={`fm-focus min-h-[36px] px-3 py-1 text-xs rounded-lg border whitespace-nowrap transition-colors cursor-pointer tabular-nums ${
                        showUnavailable
                          ? 'border-[var(--fm-border-strong)] bg-[var(--fm-surface-2)] text-[var(--fm-heading)] font-semibold'
                          : 'border-[var(--fm-border)] bg-transparent text-[var(--fm-muted)] hover:bg-[var(--fm-hover)] hover:text-[var(--fm-text)]'
                      }`}
                    >
                      {showUnavailable
                        ? hi
                          ? `अनुपलब्ध छुपाएँ (${totalUnavailableCount})`
                          : `Hide unavailable (${totalUnavailableCount})`
                        : hi
                        ? `अनुपलब्ध देखें (${totalUnavailableCount})`
                        : `Show unavailable (${totalUnavailableCount})`}
                    </button>
                  )}
                </div>

                <div className="flex flex-wrap items-center gap-2">
                  {searchOriginCoords && (
                    <label className="inline-flex items-center gap-1.5 text-xs text-[var(--fm-muted)] bg-[var(--fm-surface)] border border-[var(--fm-border-strong)] rounded-lg px-2.5 min-h-[36px]">
                      <MapPin className="w-3.5 h-3.5 text-[var(--fm-accent)] shrink-0" />
                      <select
                        value={maxDistanceKm === null ? '' : String(maxDistanceKm)}
                        onChange={(e) => {
                          const val = e.target.value;
                          setMaxDistanceKm(val ? Number(val) : null);
                        }}
                        aria-label={hi ? 'अधिकतम अनुमानित दूरी चुनें' : 'Filter by approximate distance'}
                        className="bg-transparent text-xs font-medium text-[var(--fm-text)] focus:outline-none cursor-pointer"
                      >
                        <option value="">{hi ? 'कोई भी दूरी' : 'Any distance'}</option>
                        <option value="5">{hi ? '5 किमी तक' : 'Within 5 km'}</option>
                        <option value="8">{hi ? '8 किमी तक' : 'Within 8 km'}</option>
                        <option value="10">{hi ? '10 किमी तक' : 'Within 10 km'}</option>
                        <option value="15">{hi ? '15 किमी तक' : 'Within 15 km'}</option>
                        <option value="25">{hi ? '25 किमी तक' : 'Within 25 km'}</option>
                      </select>
                    </label>
                  )}

                  <label className="inline-flex items-center gap-1.5 text-xs text-[var(--fm-muted)] bg-[var(--fm-surface)] border border-[var(--fm-border-strong)] rounded-lg px-2.5 min-h-[36px]">
                    <ArrowUpDown className="w-3.5 h-3.5 text-[var(--fm-accent)] shrink-0" />
                    <select
                      value={sortMode}
                      onChange={(e) => setSortMode(e.target.value as PharmacySortMode)}
                      aria-label={hi ? 'फ़ार्मेसी क्रम चुनें' : 'Sort pharmacies'}
                      className="bg-transparent text-xs font-medium text-[var(--fm-text)] focus:outline-none cursor-pointer"
                    >
                      <option value="distance">{hi ? 'नज़दीक पहले (अनुमानित)' : 'Nearest first (approx.)'}</option>
                      <option value="freshness">{hi ? 'नवीनतम सत्यापन' : 'Recently verified'}</option>
                      <option value="availability">{hi ? 'ताज़ा व उपलब्ध' : 'Freshness & stock'}</option>
                    </select>
                  </label>
                </div>
              </div>

              {/* Compact Summary & Freshness Key */}
              <div className="flex flex-wrap items-center justify-between gap-x-4 gap-y-1.5 text-[11px] text-[var(--fm-muted)]">
                <div className="flex flex-wrap items-center gap-x-2 gap-y-1 tabular-nums">
                  <span className="font-medium text-[var(--fm-text-soft)]">
                    {availableMedicineGroups.length > 0
                      ? hi
                        ? `${availableMedicineGroups.length} दवा · ${totalMatchingAvailablePharmacies} खुली फ़ार्मेसियाँ`
                        : `${availableMedicineGroups.length} ${availableMedicineGroups.length === 1 ? 'medicine' : 'medicines'} · ${totalMatchingAvailablePharmacies} open ${totalMatchingAvailablePharmacies === 1 ? 'pharmacy' : 'pharmacies'} in stock`
                      : hi
                      ? 'अभी स्टॉक में कोई खुली फ़ार्मेसी नहीं मिली'
                      : 'No open pharmacy currently shows this in stock'}
                  </span>
                  {sortMode === 'distance' && medicineGroups.length > 0 && !anyPharmacyHasDistance && (
                    <span>
                      · {hi ? 'निर्देशांक नहीं होने से नवीनतम सत्यापन के अनुसार क्रमबद्ध' : 'Sorted by freshness (no coordinates available)'}
                    </span>
                  )}
                  {isUsingSampleData && (
                    <span className="text-[var(--fm-warn-fg)] inline-flex items-center gap-1.5">
                      · {hi ? 'डेमो डेटा (असली स्टॉक नहीं)' : 'Demo preview data (not live stock)'}
                      {isPreviewMode && onExitPreview ? (
                        <button
                          type="button"
                          onClick={onExitPreview}
                          className="fm-focus rounded underline font-semibold whitespace-nowrap cursor-pointer"
                        >
                          {hi ? 'बंद करें' : 'Exit'}
                        </button>
                      ) : !isPreviewMode ? (
                        <button
                          type="button"
                          onClick={() => setShowSamplePreview(false)}
                          className="fm-focus rounded underline font-semibold whitespace-nowrap cursor-pointer"
                        >
                          {hi ? 'छुपाएँ' : 'Hide'}
                        </button>
                      ) : null}
                    </span>
                  )}
                </div>

                {activeDataset.length > 0 && (
                  <div className="flex flex-wrap items-center gap-x-3 gap-y-1">
                    <span className="inline-flex items-center gap-1 text-[var(--fm-success-fg)]">
                      <CheckCircle2 className="w-3 h-3 shrink-0" />
                      <span>{hi ? 'आज सत्यापित' : 'Verified today'}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-[var(--fm-warn-fg)]">
                      <Clock className="w-3 h-3 shrink-0" />
                      <span>{hi ? '1–4 दिन पहले' : '1–4 days'}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-[var(--fm-terracotta-fg)]">
                      <AlertTriangle className="w-3 h-3 shrink-0" />
                      <span>{hi ? 'पुराना' : 'Stale'}</span>
                    </span>
                    <span className="inline-flex items-center gap-1 text-[var(--fm-muted)]">
                      <HelpCircle className="w-3 h-3 shrink-0" />
                      <span>{hi ? 'असत्यापित' : 'Unverified'}</span>
                    </span>
                  </div>
                )}
              </div>
            </div>
          )}

          {/* Loading State */}
          {!isPreviewMode && !publicCloudLoaded ? (
            <div className="fm-card rounded-2xl p-10 text-center space-y-2 text-sm text-[var(--fm-muted)]">
              <Loader2 className="w-6 h-6 animate-spin mx-auto text-[var(--fm-accent)]" />
              <p>
                {hi
                  ? 'सत्यापित फार्मेसी सूचियाँ लोड हो रही हैं…'
                  : 'Checking verified public pharmacy listings…'}
              </p>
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
                className="fm-focus min-h-[42px] px-4 py-2 rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)] hover:bg-[var(--fm-hover)] text-xs font-semibold text-[var(--fm-text)] transition-colors cursor-pointer"
              >
                {hi
                  ? 'लेबल किए हुए नमूना स्टोर देखें (डेमो)'
                  : 'Preview labeled sample stores (Demo)'}
              </button>
            </div>
          ) : !hasActiveSearch ? (
            /* Search-First Landing Prompt: Never dump the full medicine catalogue before searching */
            <div className="fm-card rounded-2xl p-8 sm:p-10 text-center space-y-3">
              <BotanicalEmptyIllustration />
              <div className="max-w-lg mx-auto space-y-1.5">
                <h2 className="text-lg font-semibold font-display text-[var(--fm-heading)]">
                  {hi
                    ? 'दवा खोजकर आस-पास की खुली फ़ार्मेसियों में उपलब्धता देखें'
                    : 'Search for a medicine to see nearby open pharmacies'}
                </h2>
                <p className="text-xs sm:text-sm text-[var(--fm-muted)] leading-relaxed">
                  {hi
                    ? 'ऊपर दवा का ब्रांड नाम या संरचना लिखें, या नुस्खे से नाम पहचानें। प्रत्येक दवा के नीचे केवल उसी दवा को रखने वाली खुली फ़ार्मेसियाँ दिखेंगी।'
                    : 'Enter a brand name or composition above, or upload a prescription. Each matching medicine appears once with its open pharmacies listed underneath.'}
                </p>
              </div>
              {isUsingSampleData && (
                <div className="pt-1 flex flex-wrap items-center justify-center gap-2 text-xs text-[var(--fm-warn-fg)]">
                  <span>
                    {hi
                      ? 'डेमो मोड: सिमुलेटेड डेटा सक्रिय (असली स्टॉक नहीं)'
                      : 'Demo preview active (simulated data, not live stock)'}
                  </span>
                  {isPreviewMode && onExitPreview && (
                    <button
                      type="button"
                      onClick={onExitPreview}
                      className="fm-focus rounded underline font-semibold whitespace-nowrap cursor-pointer"
                    >
                      {hi ? 'प्रीव्यू बंद करें' : 'Exit preview'}
                    </button>
                  )}
                </div>
              )}
            </div>
          ) : (
            <div className="space-y-4">
              {/* Primary Unified Medicine Groups (available open pharmacies only) */}
              {availableMedicineGroups.length > 0 ? (
                <div className="space-y-4">
                  {availableMedicineGroups.map((group) => (
                    <MedicineResultGroupCard
                      key={group.groupKey}
                      group={group}
                      lang={lang}
                      isPreviewMode={isPreviewMode}
                      isUsingSampleData={isUsingSampleData}
                      showUnavailable={showUnavailable}
                      getOperatingStatus={getOperatingStatus}
                      onOpenContact={handleOpenContact}
                    />
                  ))}
                </div>
              ) : (
                <div className="fm-card rounded-2xl p-7 text-center space-y-3 text-sm text-[var(--fm-muted)]">
                  <BotanicalEmptyIllustration />
                  <div className="max-w-lg mx-auto space-y-1.5">
                    <p className="font-semibold text-[var(--fm-heading)]">
                      {statusFilter !== 'in_stock'
                        ? hi
                          ? `"${queryText.trim()}" के लिए चयनित सत्यापन फ़िल्टर में कोई खुली फ़ार्मेसी नहीं मिली।`
                          : `No open pharmacy matches "${queryText.trim()}" under the selected verification filter.`
                        : hi
                        ? `"${queryText.trim()}" के लिए अभी किसी खुली फ़ार्मेसी में स्टॉक उपलब्ध नहीं है।`
                        : `No currently open pharmacy has "${queryText.trim()}" in stock.`}
                    </p>
                    {closedMatchingCount > 0 ? (
                      <p className="text-xs text-[var(--fm-muted)] leading-relaxed">
                        {hi
                          ? 'डिफ़ॉल्ट परिणामों में केवल खुली फ़ार्मेसियाँ दिखाई जाती हैं। कुछ अन्य फ़ार्मेसियाँ जो इस समय बंद हैं, यहाँ प्रदर्शित नहीं की गई हैं।'
                          : 'Closed pharmacies are hidden from default results even when they list stock. Check back during opening hours or adjust your search.'}
                      </p>
                    ) : totalUnavailableCount > 0 && !showUnavailable ? (
                      <p className="text-xs text-[var(--fm-muted)] leading-relaxed">
                        {hi
                          ? 'कुछ खुली फ़ार्मेसियों में यह दवा सूचीबद्ध है लेकिन अभी स्टॉक समाप्त है।'
                          : 'Some open pharmacies list this medicine as currently out of stock.'}
                      </p>
                    ) : (
                      <p className="text-xs text-[var(--fm-muted)] leading-relaxed">
                        {hi
                          ? 'दवा का नाम, दूरी या फ़िल्टर बदलकर दोबारा खोजें।'
                          : 'Try broadening your distance filter, switching to In Stock, or searching by composition.'}
                      </p>
                    )}
                  </div>
                  <div className="flex flex-wrap items-center justify-center gap-2">
                    {statusFilter !== 'in_stock' && (
                      <button
                        type="button"
                        onClick={() => setStatusFilter('in_stock')}
                        className="fm-focus min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[var(--fm-primary-bg)] text-[var(--fm-primary-fg)] text-xs font-semibold cursor-pointer"
                      >
                        {hi ? 'सभी इन-स्टॉक दिखाएँ' : 'Show all in stock'}
                      </button>
                    )}
                    {totalUnavailableCount > 0 && !showUnavailable && (
                      <button
                        type="button"
                        onClick={() => setShowUnavailable(true)}
                        className="fm-focus min-h-[38px] px-3.5 py-1.5 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)] hover:bg-[var(--fm-hover)] text-xs font-medium text-[var(--fm-text)] cursor-pointer tabular-nums"
                      >
                        {hi
                          ? `अनुपलब्ध देखें (${totalUnavailableCount})`
                          : `Show unavailable (${totalUnavailableCount})`}
                      </button>
                    )}
                    {(queryText || localityFilter || statusFilter !== 'in_stock' || maxDistanceKm !== null) && (
                      <button
                        type="button"
                        onClick={() => {
                          setQueryText('');
                          setLocalityFilter('');
                          setLocalityInputError(null);
                          setMaxDistanceKm(null);
                          setStatusFilter('in_stock');
                          setShowUnavailable(false);
                        }}
                        className="fm-focus min-h-[38px] px-3.5 py-1.5 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)] hover:bg-[var(--fm-hover)] text-xs font-medium text-[var(--fm-text)] cursor-pointer"
                      >
                        {hi ? 'खोज रीसेट करें' : 'Reset search'}
                      </button>
                    )}
                  </div>
                </div>
              )}

              {/* Optional Unavailable-Only Medicine Groups (strictly separate, never mixed with available) */}
              {showUnavailable && unavailableOnlyGroups.length > 0 && (
                <div className="space-y-3 pt-2">
                  <p className="text-xs font-medium text-[var(--fm-muted)]">
                    {hi
                      ? 'अनुपलब्ध परिणाम (इन खुली फ़ार्मेसियों में अभी स्टॉक समाप्त है)'
                      : 'Unavailable results (listed as out of stock at open pharmacies)'}
                  </p>
                  {unavailableOnlyGroups.map((group) => (
                    <MedicineResultGroupCard
                      key={`oos:${group.groupKey}`}
                      group={group}
                      lang={lang}
                      isPreviewMode={isPreviewMode}
                      isUsingSampleData={isUsingSampleData}
                      onlyUnavailableView
                      getOperatingStatus={getOperatingStatus}
                      onOpenContact={handleOpenContact}
                    />
                  ))}
                </div>
              )}

              {/* Contextual Same-Composition Alternatives (collapsed by default, separate medicine groups) */}
              {compositionAlternatives && (
                <div className="rounded-2xl border border-[var(--fm-cyan-border)] bg-[var(--fm-surface)] overflow-hidden">
                  <div className="px-5 py-3.5 flex flex-wrap items-center justify-between gap-3 bg-[var(--fm-cyan-bg)]">
                    <p className="text-xs text-[var(--fm-text)] leading-relaxed">
                      <span className="font-semibold text-[var(--fm-heading)]">
                        {compositionAlternatives.sourceBrand}
                      </span>{' '}
                      {compositionAlternatives.isAvailableAtOpenPharmacy
                        ? hi
                          ? 'ऊपर उपलब्ध है। चाहें तो समान संरचना वाले अन्य ब्रांड अलग समूह में देख सकते हैं।'
                          : 'is available above. You can also check similar same-composition medicines below.'
                        : compositionAlternatives.isListedOutOfStock
                        ? hi
                          ? 'अभी खुली फ़ार्मेसियों में उपलब्ध नहीं है।'
                          : 'is currently unavailable at open pharmacies.'
                        : hi
                        ? 'के लिए अभी कोई इन-स्टॉक सूची नहीं मिली।'
                        : 'has no in-stock open pharmacy listing right now.'}
                    </p>

                    <button
                      type="button"
                      aria-expanded={alternativesExpanded}
                      aria-controls="contextual-alternatives-panel"
                      onClick={() => setAlternativesExpanded((prev) => !prev)}
                      className="fm-focus min-h-[38px] px-3.5 py-1.5 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] hover:bg-[var(--fm-hover)] text-xs font-semibold text-[var(--fm-heading)] inline-flex items-center gap-2 whitespace-nowrap cursor-pointer transition-colors"
                    >
                      <Layers className="w-3.5 h-3.5 text-[var(--fm-accent)] shrink-0" />
                      <span>
                        {hi ? 'समान विकल्प देखें' : 'View similar alternatives'}
                      </span>
                      {alternativesExpanded ? (
                        <ChevronUp className="w-3.5 h-3.5 shrink-0" />
                      ) : (
                        <ChevronDown className="w-3.5 h-3.5 shrink-0" />
                      )}
                    </button>
                  </div>

                  {alternativesExpanded && (
                    <div
                      id="contextual-alternatives-panel"
                      className="p-4 sm:p-5 border-t border-[var(--fm-cyan-border)] space-y-4 bg-[var(--fm-surface-2)]"
                    >
                      {/* Neutral Pharmacist Confirmation Safeguard */}
                      <div className="rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] px-4 py-3 flex items-start gap-2.5">
                        <ShieldAlert className="w-4 h-4 text-[var(--fm-terracotta-fg)] shrink-0 mt-0.5" />
                        <div className="space-y-0.5">
                          <p className="text-xs font-semibold text-[var(--fm-heading)]">
                            {hi
                              ? 'कोई विकल्प चुनने से पहले फ़ार्मासिस्ट से पुष्टि करें।'
                              : 'Before choosing an alternative, ask a pharmacist to confirm.'}
                          </p>
                          <p className="text-[11px] text-[var(--fm-muted)] leading-relaxed">
                            {hi
                              ? 'समान संरचना, शक्ति और रिलीज़ प्रोफ़ाइल का मतलब नैदानिक अदला-बदली की पुष्टि नहीं है। बदलने से पहले फ़ार्मासिस्ट या अपने डॉक्टर से पूछें।'
                              : 'Matching composition, strength, dosage form, and release profile does not guarantee clinical suitability for substitution. Check with a pharmacist or prescriber before switching.'}
                          </p>
                        </div>
                      </div>

                      {/* Each comparable alternative appears as its OWN unified medicine group with its own open in-stock pharmacies */}
                      {compositionAlternatives.alternativeGroups.length > 0 ? (
                        <div className="space-y-3.5">
                          {compositionAlternatives.alternativeGroups.map((altGroup) => (
                            <MedicineResultGroupCard
                              key={`alt:${altGroup.groupKey}`}
                              group={altGroup}
                              lang={lang}
                              isPreviewMode={isPreviewMode}
                              isUsingSampleData={isUsingSampleData}
                              labelPrefix={
                                hi
                                  ? 'समान संरचना विकल्प (फ़ार्मासिस्ट से पुष्टि करें)'
                                  : 'Similar composition alternative · confirm with pharmacist'
                              }
                              getOperatingStatus={getOperatingStatus}
                              onOpenContact={handleOpenContact}
                            />
                          ))}
                        </div>
                      ) : (
                        <p className="text-xs text-[var(--fm-muted)] rounded-xl border border-[var(--fm-border)] bg-[var(--fm-surface)] px-4 py-3 leading-relaxed">
                          {hi
                            ? 'चयनित दूरी व खुली फ़ार्मेसियों में ठीक इसी संरचना, शक्ति और रिलीज़ प्रोफ़ाइल वाला कोई अन्य ब्रांड स्टॉक में नहीं मिला।'
                            : 'No other brand matching this exact composition, strength, dosage form, and release profile is currently in stock at open pharmacies within your filters.'}
                        </p>
                      )}
                    </div>
                  )}
                </div>
              )}
            </div>
          )}

          <p className="text-xs text-[var(--fm-muted)] text-center pt-1">
            {hi
              ? 'नोट: सूची स्टॉक की गारंटी नहीं है। दुकान जाने से पहले कृपया फोन पर उपलब्धता की पुष्टि कर लें।'
              : 'Note: A listing is not a guarantee of shelf stock. Please call or message the pharmacy to confirm before visiting.'}
          </p>
        </section>

        {/* Compact How FairMeds Works Guide */}
        <section className="pt-6 border-t border-[var(--fm-border)] space-y-4">
          <h2 className="text-sm font-semibold text-[var(--fm-heading)]">
            {hi ? 'FairMeds कैसे काम करता है' : 'How FairMeds works'}
          </h2>
          <div className="grid grid-cols-1 md:grid-cols-3 gap-6 text-xs">
            <div className="space-y-1">
              <p className="font-semibold text-[var(--fm-heading)]">
                01. {hi ? 'दवा खोजें या नुस्खा अपलोड करें' : 'Search or upload prescription'}
              </p>
              <p className="text-[var(--fm-muted)] leading-relaxed">
                {hi
                  ? 'ब्रांड या जेनेरिक नाम लिखें। नुस्खे से पढ़े गए हर नाम की खोज से पहले आपको स्वयं पुष्टि करनी होती है।'
                  : 'Search by brand or composition name. Every medicine read from a prescription requires your confirmation before searching.'}
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-semibold text-[var(--fm-heading)]">
                02. {hi ? 'अंतिम सत्यापन समय देखें' : 'Check last-verified time'}
              </p>
              <p className="text-[var(--fm-muted)] leading-relaxed">
                {hi
                  ? 'हम हमेशा स्पष्ट दिखाते हैं कि स्टॉक आज सत्यापित हुआ है, पुराना है, या असत्यापित है।'
                  : 'Every listing clearly labels whether stock was verified today, several days ago, stale, or unverified.'}
              </p>
            </div>
            <div className="space-y-1">
              <p className="font-semibold text-[var(--fm-heading)]">
                03. {hi ? 'निकलने से पहले पुष्टि करें' : 'Call before visiting'}
              </p>
              <p className="text-[var(--fm-muted)] leading-relaxed">
                {hi
                  ? 'सीधे कॉल करें, तैयार संदेश कॉपी करें, या रास्ता खोलें। किसी भी ब्रांड विकल्प के लिए फ़ार्मासिस्ट से पूछें।'
                  : 'Call the store directly, copy an inquiry message, or open Maps directions. Always confirm any brand alternative with a pharmacist.'}
              </p>
            </div>
          </div>
        </section>
      </main>

      {/* Contact Pharmacy Modal (z-[60] sits above floating Mitra z-50) */}
      {contactTarget && (
        <div
          role="dialog"
          aria-modal="true"
          aria-label={hi ? 'फ़ार्मेसी से संपर्क करें' : 'Contact pharmacy'}
          className="fixed inset-0 z-[60] bg-[var(--fm-overlay)] flex items-center justify-center p-4"
          onClick={(e) => {
            if (e.target === e.currentTarget) setContactTarget(null);
          }}
        >
          <div
            style={{ boxShadow: 'var(--fm-shadow-modal)' }}
            className="w-full max-w-md rounded-2xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface-elevated)] p-6 space-y-4 fm-modal-in"
          >
            <div className="flex items-start justify-between gap-3">
              <div className="min-w-0">
                <p className="text-xs font-medium text-[var(--fm-accent)]">
                  {hi ? 'उपलब्धता पुष्टि' : 'Confirm availability'}
                </p>
                <h2 className="text-lg font-semibold font-display text-[var(--fm-heading)] mt-0.5 truncate">
                  {contactTarget.storeName}
                </h2>
                <p className="text-xs text-[var(--fm-muted)] mt-0.5">
                  {[contactTarget.locality, contactTarget.city, contactTarget.timings]
                    .filter(Boolean)
                    .join(' · ')}
                </p>
              </div>
              <button
                type="button"
                onClick={() => setContactTarget(null)}
                aria-label={hi ? 'संपर्क विंडो बंद करें' : 'Close contact dialog'}
                className="fm-focus min-h-[38px] min-w-[38px] rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface-2)] text-[var(--fm-heading)] hover:bg-[var(--fm-hover)] flex items-center justify-center shrink-0 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>

            <div className="rounded-xl bg-[var(--fm-surface-2)] border border-[var(--fm-border)] p-3.5 space-y-1 text-xs">
              <p className="font-semibold text-[var(--fm-heading)]">
                {contactTarget.brandName} ({contactTarget.strength})
              </p>
              <p className="text-[var(--fm-muted)] font-mono tabular-nums">
                {hi ? 'अंतिम पुष्टि:' : 'Last verified:'} {contactTarget.lastVerifiedAt || '—'}
              </p>
            </div>

            {(() => {
              const phone = extractPublicPhone(contactTarget);
              const contactCoords = extractValidCoordinates(
                contactTarget.latitude,
                contactTarget.longitude
              );
              const contactDirectionsUrl = !isPreviewMode
                ? buildDirectionsUrl({
                    destinationName: contactTarget.storeName,
                    address: contactTarget.address,
                    locality: contactTarget.locality,
                    city: contactTarget.city,
                    pinCode: getListingPinCode(contactTarget),
                    latitude: contactCoords?.latitude ?? null,
                    longitude: contactCoords?.longitude ?? null,
                    origin: locationState.coords,
                  })
                : null;
              const inquiryMsg = buildPharmacyEnquiryMessage(contactTarget, hi);
              const dialablePhone = isDialablePhone(phone) ? phone : null;

              const isDemoContact = Boolean(
                dialablePhone && (isPreviewMode || isSyntheticDemoPhone(dialablePhone))
              );

              return (
                <div className="space-y-3">
                  {dialablePhone ? (
                    <div className="space-y-1.5">
                      <div className="flex flex-wrap items-center gap-2">
                        {isDemoContact ? (
                          <div className="flex-1 min-h-[42px] px-4 py-2 rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)] text-[var(--fm-text-soft)] text-xs font-medium inline-flex items-center justify-center gap-2 whitespace-nowrap">
                            <Phone className="w-4 h-4 text-[var(--fm-muted)]" />
                            <span className="tabular-nums">
                              {hi ? 'डेमो संपर्क:' : 'Demo contact:'} {dialablePhone}
                            </span>
                          </div>
                        ) : (
                          <a
                            href={`tel:${dialablePhone.replace(/\s+/g, '')}`}
                            className="fm-focus flex-1 min-h-[42px] px-4 py-2 rounded-xl bg-[var(--fm-primary-bg)] hover:bg-[var(--fm-primary-hover)] text-[var(--fm-primary-fg)] text-xs font-semibold inline-flex items-center justify-center gap-2 whitespace-nowrap transition-colors"
                          >
                            <Phone className="w-4 h-4" />
                            <span className="tabular-nums">
                              {hi ? 'फ़ार्मेसी को कॉल करें:' : 'Call Pharmacy:'} {dialablePhone}
                            </span>
                          </a>
                        )}
                      <button
                        type="button"
                        onClick={() => handleCopyContact(dialablePhone, 'phone')}
                        className="fm-focus min-h-[42px] px-3.5 py-2 rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)] hover:bg-[var(--fm-hover)] text-[var(--fm-text)] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap cursor-pointer"
                      >
                        {copiedContact ? (
                          <CheckCircle2 className="w-3.5 h-3.5 text-[var(--fm-success-fg)]" />
                        ) : (
                          <Copy className="w-3.5 h-3.5" />
                        )}
                        <span>
                          {copiedContact
                            ? hi
                              ? 'कॉपी हुआ'
                              : 'Copied'
                            : hi
                            ? 'कॉपी'
                            : 'Copy'}
                        </span>
                      </button>
                      </div>
                      {isDemoContact && (
                        <p className="text-[11px] text-[var(--fm-muted)]">
                          {hi ? DEMO_CONTACT_NOTICE.hi : DEMO_CONTACT_NOTICE.en}
                        </p>
                      )}
                    </div>
                  ) : (
                    <p className="text-xs text-[var(--fm-muted)]">
                      {hi
                        ? 'संपर्क विवरण उपलब्ध नहीं — इस स्टोर ने फोन नंबर प्रकाशित नहीं किया है। कृपया सूचीबद्ध समय के दौरान सीधे स्टोर पर जाएँ।'
                        : 'Contact details unavailable — this pharmacy has not published a phone number. You can still use directions when available or visit during listed hours.'}
                    </p>
                  )}

                  {contactDirectionsUrl && (
                    <a
                      href={contactDirectionsUrl}
                      target="_blank"
                      rel="noopener noreferrer"
                      className="fm-focus w-full min-h-[42px] px-4 py-2 rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] hover:bg-[var(--fm-hover)] text-[var(--fm-text)] text-xs font-medium inline-flex items-center justify-center gap-2 transition-colors"
                    >
                      <ExternalLink className="w-3.5 h-3.5 text-[var(--fm-accent)]" />
                      <span>
                        {hi ? 'Google Maps में रास्ता देखें' : 'Open directions in Google Maps'}
                      </span>
                    </a>
                  )}

                  <div className="space-y-1.5 pt-1">
                    <p className="text-xs font-medium text-[var(--fm-muted)]">
                      {hi ? 'तैयार पूछताछ संदेश:' : 'Optional enquiry message:'}
                    </p>
                    <p className="text-xs p-3 rounded-xl bg-[var(--fm-surface-2)] border border-[var(--fm-border)] text-[var(--fm-text)] leading-relaxed">
                      {inquiryMsg}
                    </p>
                    <button
                      type="button"
                      onClick={() => handleCopyContact(inquiryMsg, 'message')}
                      className="fm-focus rounded text-xs font-medium text-[var(--fm-accent)] hover:underline inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      {copiedMessage ? (
                        <CheckCircle2 className="w-3.5 h-3.5 text-[var(--fm-success-fg)]" />
                      ) : (
                        <Copy className="w-3.5 h-3.5" />
                      )}
                      <span>
                        {copiedMessage
                          ? hi
                            ? 'संदेश कॉपी हो गया'
                            : 'Enquiry message copied'
                          : hi
                          ? 'संदेश कॉपी करें'
                          : 'Copy enquiry message'}
                      </span>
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
        listings={openDataset}
        isSampleData={isUsingSampleData}
        activeQuery={queryText}
        reduceMotion={reduceMotion}
        onApplySearch={(medicineName) => {
          setQueryText(medicineName);
          window.scrollTo({ top: 0, behavior: reduceMotion ? 'auto' : 'smooth' });
        }}
      />

      <PatientSettingsModal
        open={settingsOpen}
        initialTab={settingsTab}
        lang={lang}
        themeMode={themeMode}
        fontScale={fontScale}
        reduceMotion={reduceMotion}
        signedInLabel={signedInLabel}
        isPreviewMode={isPreviewMode}
        onClose={() => setSettingsOpen(false)}
        onChangeLang={onChangeLang}
        onChangeTheme={onChangeTheme}
        onChangeFontScale={onChangeFontScale || (() => {})}
        onChangeReduceMotion={onChangeReduceMotion}
        onSignIn={onSignIn}
        onSignOut={onSignOut}
        onRequestResetDemo={isPreviewMode ? () => setConfirmResetOpen(true) : undefined}
      />
    </div>
  );
};
