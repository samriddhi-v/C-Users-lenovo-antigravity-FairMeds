import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Boxes,
  Home,
  Languages,
  Search,
  SlidersHorizontal,
  Truck,
  X,
} from 'lucide-react';
import { AccountMenuDropdown } from './components/account/AccountMenuDropdown';
import { AccountUtilitiesModal } from './components/account/AccountUtilitiesModal';
import { NotificationPopover } from './components/account/NotificationPopover';
import { FairMedsLogoMark } from './components/BotanicalGraphics';
import { SharedTopBar } from './components/SharedTopBar';
import { ThemeSwitcher } from './components/ThemeSwitcher';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPage } from './components/LandingPage';
import { PatientWorkspace } from './components/patient/PatientWorkspace';
import { ClinicWorkspace } from './components/clinic/ClinicWorkspace';
import { WorkspaceEntryPage } from './components/workspace/WorkspaceEntryPage';
import { MitraAssistant } from './components/MitraAssistant';
import { FindMedicinesPage } from './components/pages/FindMedicinesPage';
import { HomePage, type NavigateOptions, type StockMgmtAction } from './components/pages/HomePage';
import { MyStockPage } from './components/pages/MyStockPage';
import { ReportsPage } from './components/pages/ReportsPage';
import {
  StockManagementPage,
  type StockPrefillDraft,
} from './components/pages/StockManagementPage';
import {
  SuppliersOrdersPage,
  type PoolPrefillDraft,
} from './components/pages/SuppliersOrdersPage';
import { useAccountUtilities } from './hooks/useAccountUtilities';
import { useAuthSession } from './hooks/useAuthSession';
import { useClinicPreviewStore } from './hooks/useClinicPreviewStore';
import { useClinicStore } from './hooks/useClinicStore';
import { useFontScale, useTheme } from './hooks/useTheme';
import { useOperatingHours } from './hooks/useOperatingHours';
import { useUnifiedStore } from './hooks/useUnifiedStore';
import { StoreAvailabilityCard } from './components/pharmacy/StoreAvailabilityCard';
import { canManageOperatingHours } from './lib/operatingHours';
import { getDemoPharmacyLocation } from './lib/demoEcosystem';
import { getText, NAV_LABELS } from './lib/i18n';
import {
  persistPreviewMode,
  readInitialPreviewMode,
  setPreviewQueryInUrl,
} from './lib/previewMode';
import { hrefFor, parseRoute, type AppRoute } from './lib/routes';
import type { AccountModalSection, NotificationDestination } from './types/account';
import type {
  AssistantDraftAction,
  Language,
  PharmacyProfile,
  WorkspaceSection,
} from './types/fairmeds';

const EMPTY_PHARMACY_PLACEHOLDER: PharmacyProfile = {
  id: '',
  ownerId: '',
  name: '',
  drugLicenceNo: '',
  gstin: '',
  address: '',
  city: '',
  phone: '',
  language: 'en',
  notificationsEnabled: false,
  expiryAlertDays: 90,
  lowStockDefault: 15,
};

const SIX_SECTIONS: Array<{
  id: WorkspaceSection;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'home', icon: Home },
  { id: 'my_stock', icon: Boxes },
  { id: 'stock_management', icon: SlidersHorizontal },
  { id: 'find_medicines', icon: Search },
  { id: 'suppliers_orders', icon: Truck },
  { id: 'reports', icon: BarChart3 },
];

const LANG_KEY = 'fairmeds_lang';

function WorkspaceShell() {
  const { themeMode, resolvedTheme, setThemeMode } = useTheme();
  const [route, setRoute] = useState<AppRoute>(() => parseRoute(window.location.pathname));
  const [previewMode, setPreviewMode] = useState<boolean>(() => readInitialPreviewMode());
  const authSession = useAuthSession();
  const store = useUnifiedStore({
    user: authSession.user,
    authReady: authSession.authReady,
    isPreviewMode: previewMode,
    enablePharmacySync: route.view === 'pharmacy' && !previewMode,
    enablePublicListings:
      (route.view === 'patient' && !previewMode) ||
      (route.view === 'pharmacy' && !previewMode),
  });
  const clinic = useClinicStore(route.view === 'clinic' ? route.clinicId : undefined, {
    user: authSession.user,
    authReady: authSession.authReady,
    enabled: route.view === 'clinic' && !previewMode,
  });
  const clinicPreview = useClinicPreviewStore(route.view === 'clinic' && previewMode);
  const operatingHours = useOperatingHours({ isPreviewMode: previewMode });
  const [lang, setLang] = useState<Language>(() => {
    const saved = window.localStorage.getItem(LANG_KEY);
    return saved === 'hi' ? 'hi' : 'en';
  });
  const section: WorkspaceSection = route.view === 'pharmacy' ? route.section : 'home';
  const [stockSubAction, setStockSubAction] = useState<StockMgmtAction>('add');
  const [editMedicineId, setEditMedicineId] = useState<string | null>(null);
  const [editBatchId, setEditBatchId] = useState<string | null>(null);
  const [editSelectionNonce, setEditSelectionNonce] = useState(0);
  const [myStockFilterOverride, setMyStockFilterOverride] = useState<
    'all' | 'low' | 'expiring' | 'out' | undefined
  >(undefined);
  const [myStockFilterNonce, setMyStockFilterNonce] = useState(0);
  const [suppliersTabOverride, setSuppliersTabOverride] = useState<
    'suppliers' | 'group_orders' | undefined
  >(undefined);
  const [suppliersTabNonce, setSuppliersTabNonce] = useState(0);
  const [prefilledStockDraft, setPrefilledStockDraft] = useState<StockPrefillDraft | null>(null);
  const [prefilledPoolDraft, setPrefilledPoolDraft] = useState<PoolPrefillDraft | null>(null);
  const [selectedContext, setSelectedContext] = useState<{
    medicineName?: string;
    batchNumber?: string;
  }>({});
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);

  // Account & Utilities modal state (outside the 6-item sidebar)
  const [accountModalOpen, setAccountModalOpen] = useState(false);
  const [accountModalSection, setAccountModalSection] =
    useState<AccountModalSection>('profile');

  const activePharmacy = store.pharmacy ?? EMPTY_PHARMACY_PLACEHOLDER;

  const account = useAccountUtilities({
    uid: previewMode ? undefined : store.user?.uid,
    userEmail: previewMode ? undefined : store.user?.email,
    userDisplayName: previewMode ? 'Demo Owner' : store.user?.displayName,
    lang,
    pharmacy: activePharmacy,
    medicines: store.medicines,
    batches: store.batches,
    invoices: store.invoices,
    pools: store.pools,
    supplierOrders: store.supplierOrders,
  });

  const { fontScale, setFontScale } = useFontScale(account.ext.largeTextMode);

  const txt = getText(lang);

  const go = useCallback((next: AppRoute, options?: { preview?: boolean }) => {
    const nextPreview = options?.preview ?? previewMode;
    const href = hrefFor(next);
    const fullNext = nextPreview ? `${href}?preview=demo` : href;
    if (`${window.location.pathname}${window.location.search}` !== fullNext) {
      window.history.pushState(null, '', fullNext);
    }
    if (options?.preview !== undefined) {
      setPreviewMode(nextPreview);
      persistPreviewMode(nextPreview);
    }
    setRoute(next);
  }, [previewMode]);

  const enterPreviewMode = useCallback(
    (target?: AppRoute) => {
      setPreviewMode(true);
      persistPreviewMode(true);
      if (target) {
        go(target, { preview: true });
      } else {
        setPreviewQueryInUrl(true);
      }
    },
    [go]
  );

  const exitPreviewMode = useCallback(() => {
    setPreviewMode(false);
    persistPreviewMode(false);
    setPreviewQueryInUrl(false);
  }, []);

  useEffect(() => {
    const onPop = () => {
      setRoute(parseRoute(window.location.pathname));
      setPreviewMode(readInitialPreviewMode());
    };
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    window.localStorage.setItem(LANG_KEY, lang);
  }, [lang]);

  useEffect(() => {
    const canonical = hrefFor(route);
    if (window.location.pathname !== canonical) {
      window.history.replaceState(null, '', `${canonical}${window.location.search}`);
    }
    const titles: Record<AppRoute['view'], string> = {
      entry: 'FairMeds — Choose a workspace',
      about: 'FairMeds — How it works',
      pharmacy: previewMode ? 'FairMeds — Pharmacy (Demo Preview)' : 'FairMeds — Pharmacy',
      patient: previewMode ? 'FairMeds — Patient (Demo Preview)' : 'FairMeds — Patient',
      clinic: previewMode ? 'FairMeds — Clinic (Demo Preview)' : 'FairMeds — Clinic',
    };
    document.title = titles[route.view];
  }, [route, previewMode]);

  const navigateTo = (
    sec: WorkspaceSection,
    sub?: StockMgmtAction,
    opts?: NavigateOptions
  ) => {
    if (sec === 'my_stock') {
      setMyStockFilterOverride(opts?.myStockFilter ?? 'all');
      setMyStockFilterNonce((n) => n + 1);
    }
    if (sec === 'suppliers_orders') {
      setSuppliersTabOverride(opts?.suppliersTab ?? 'suppliers');
      setSuppliersTabNonce((n) => n + 1);
    }
    if (sec === 'stock_management') {
      if (opts?.medicineId !== undefined) {
        setEditMedicineId(opts.medicineId);
        setEditBatchId(opts.batchId ?? null);
        setEditSelectionNonce((n) => n + 1);
      } else {
        setEditMedicineId(null);
        setEditBatchId(null);
      }
    }
    go({ view: 'pharmacy', section: sec });
    if (sub) setStockSubAction(sub);
    setMobileMenuOpen(false);
  };

  const openAccountSection = (sec: AccountModalSection) => {
    setAccountModalSection(sec);
    setAccountModalOpen(true);
  };

  const handleNotificationDestination = (dest: NotificationDestination) => {
    if (dest.kind === 'account') {
      openAccountSection(dest.tab);
      return;
    }
    navigateTo(dest.section, dest.subAction, {
      myStockFilter: dest.section === 'my_stock' ? dest.myStockFilter : undefined,
    });
  };

  const handleAssistantDraftAction = (action: AssistantDraftAction) => {
    if (action.type === 'navigate' && action.section) {
      navigateTo(action.section, action.subAction, {
        myStockFilter: action.section === 'my_stock' ? action.filter : undefined,
      });
      return;
    }

    if (action.type === 'prefill_add_stock' && action.stockDraft) {
      setPrefilledStockDraft(action.stockDraft);
      navigateTo('stock_management', action.subAction || 'add');
      return;
    }

    if (action.type === 'prefill_pool_demand' && action.poolDraft) {
      setPrefilledPoolDraft(action.poolDraft);
      navigateTo('suppliers_orders', undefined, { suppliersTab: 'group_orders' });
    }
  };

  const handleLanguageChange = (nextLang: Language) => {
    setLang(nextLang);
    if (route.view === 'pharmacy') {
      store.updatePharmacyProfile({ language: nextLang }).catch(() => {});
    }
  };

  const signedInLabel = authSession.user?.email || authSession.user?.displayName || null;
  const shellClass = account.ext.reduceMotionMode ? 'motion-reduce' : '';

  const authNoticeBanner =
    authSession.signInError || authSession.signOutError || authSession.authListenerError ? (
      <div
        role="alert"
        className="fixed bottom-4 left-4 right-4 sm:left-auto sm:right-4 sm:max-w-md z-50 rounded-2xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] text-[var(--fm-danger-fg)] shadow-lg px-4 py-3 text-xs flex items-start justify-between gap-3"
      >
        <p className="leading-relaxed">
          {authSession.authListenerError ||
            authSession.signOutError ||
            (lang === 'hi'
              ? authSession.signInError?.userMessageHi
              : authSession.signInError?.userMessage)}
        </p>
        <button
          type="button"
          onClick={() => {
            authSession.clearSignInError();
            authSession.clearSignOutError();
          }}
          aria-label="Dismiss authentication message"
          className="shrink-0 p-0.5 rounded hover:bg-black/10"
        >
          <X className="w-4 h-4" />
        </button>
      </div>
    ) : null;

  if (route.view === 'entry') {
    return (
      <div className={shellClass}>
        <WorkspaceEntryPage
          lang={lang}
          themeMode={themeMode}
          signedInLabel={signedInLabel}
          reduceMotion={account.ext.reduceMotionMode}
          onChangeLang={handleLanguageChange}
          onChangeTheme={setThemeMode}
          onEnterPharmacy={() => go({ view: 'pharmacy', section: 'home' }, { preview: false })}
          onEnterPatient={() => go({ view: 'patient' }, { preview: false })}
          onEnterClinic={() => go({ view: 'clinic' }, { preview: false })}
          onPreviewPharmacy={() => enterPreviewMode({ view: 'pharmacy', section: 'home' })}
          onPreviewPatient={() => enterPreviewMode({ view: 'patient' })}
          onPreviewClinic={() => enterPreviewMode({ view: 'clinic', section: 'dashboard' })}
        />
      </div>
    );
  }

  if (route.view === 'about') {
    return (
      <div className={shellClass}>
        <LandingPage
          lang={lang}
          isCloud={store.isCloud}
          themeMode={themeMode}
          reduceMotion={account.ext.reduceMotionMode}
          onChangeLang={handleLanguageChange}
          onChangeTheme={setThemeMode}
          onBackToWorkspaces={() => go({ view: 'entry' })}
          onEnterWorkspace={() => go({ view: 'pharmacy', section: 'home' })}
          onOpenRegistration={() => {
            go({ view: 'pharmacy', section: 'home' });
            openAccountSection('registration');
          }}
          onLogin={() => {
            go({ view: 'pharmacy', section: 'home' });
            void authSession.signInWithGoogle();
          }}
        />
        {authNoticeBanner}
      </div>
    );
  }

  if (route.view === 'patient') {
    return (
      <div className={shellClass}>
        <PatientWorkspace
          lang={lang}
          themeMode={themeMode}
          resolvedTheme={resolvedTheme}
          fontScale={fontScale}
          reduceMotion={account.ext.reduceMotionMode}
          isPreviewMode={previewMode}
          onExitPreview={exitPreviewMode}
          onResetDemo={undefined}
          verifiedPublicListings={store.verifiedPublicListings}
          sampleListings={store.demoPublicAvailability}
          publicCloudLoaded={store.publicCloudLoaded}
          getOperatingStatus={operatingHours.getStatus}
          signedInLabel={signedInLabel}
          onChangeLang={handleLanguageChange}
          onChangeTheme={setThemeMode}
          onChangeFontScale={setFontScale}
          onChangeReduceMotion={(next) => account.updateExt({ reduceMotionMode: next })}
          onBack={() => go({ view: 'entry' })}
          onSignIn={() => void authSession.signInWithGoogle()}
          onSignOut={() => void authSession.signOutUser()}
        />
        {authNoticeBanner}
      </div>
    );
  }

  if (route.view === 'clinic') {
    return (
      <div className={shellClass}>
        <ClinicWorkspace
          lang={lang}
          themeMode={themeMode}
          resolvedTheme={resolvedTheme}
          fontScale={fontScale}
          reduceMotion={account.ext.reduceMotionMode}
          isPreviewMode={previewMode}
          onEnterPreview={() => enterPreviewMode({ view: 'clinic', section: route.section || 'dashboard' })}
          onExitPreview={exitPreviewMode}
          onResetDemo={previewMode ? clinicPreview.resetDemoData : undefined}
          demoRecoveryNotice={previewMode ? clinicPreview.demoRecoveryNotice : null}
          onDismissDemoRecovery={clinicPreview.dismissDemoRecoveryNotice}
          authSession={authSession}
          clinic={previewMode ? clinicPreview : clinic}
          requestedClinicId={route.clinicId}
          section={route.section || 'dashboard'}
          onNavigateSection={(sec) =>
            go({ view: 'clinic', clinicId: route.clinicId, section: sec })
          }
          onChangeLang={handleLanguageChange}
          onChangeTheme={setThemeMode}
          onChangeFontScale={setFontScale}
          onChangeReduceMotion={(next) => account.updateExt({ reduceMotionMode: next })}
          onBack={() => go({ view: 'entry' })}
        />
      </div>
    );
  }

  // Strict Pharmacy access gate when NOT in explicit demo preview mode.
  // Never auto-provisions a Pharmacy owner record or falls back to demoState when signed in.
  if (!previewMode && !store.pharmacy) {
    const hi = lang === 'hi';
    const isCheckingAuth = !authSession.authReady;
    const isCheckingProfile = Boolean(authSession.user) && !store.pharmacyLoaded;
    const isPermissionDenied =
      Boolean(authSession.user) && store.pharmacyErrorKind === 'permission_denied';

    return (
      <div
        className={`min-h-screen bg-[var(--fm-bg)] text-[var(--fm-text)] flex flex-col ${shellClass}`}
      >
        <header className="sticky top-0 z-30 fm-glass-header text-[#FFFCF6] px-4 sm:px-6 min-h-[64px] py-2 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={() => go({ view: 'entry' })}
            className="inline-flex items-center gap-2.5 text-xl font-bold tracking-tight text-[#FFFCF6] whitespace-nowrap font-display"
          >
            <FairMedsLogoMark className="w-8 h-8" variant="light" />
            <span>FairMeds</span>
          </button>

          <div className="flex items-center gap-2 shrink-0">
            <ThemeSwitcher
              themeMode={themeMode}
              onChange={setThemeMode}
              lang={lang}
              compact
              tone="dark"
            />
            <button
              type="button"
              onClick={() => handleLanguageChange(lang === 'en' ? 'hi' : 'en')}
              className="min-h-[38px] px-3 py-1.5 bg-[#FFFCF6]/10 hover:bg-[#FFFCF6]/18 border border-[#FFFCF6]/20 rounded-lg text-xs font-medium text-[#FFFCF6] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Languages className="w-4 h-4 text-[#F5DFB0]" />
              <span>{lang === 'en' ? 'हिन्दी' : 'English'}</span>
            </button>
            <button
              type="button"
              onClick={() => go({ view: 'entry' })}
              className="min-h-[38px] px-3 py-1.5 bg-[#FFFCF6]/10 hover:bg-[#FFFCF6]/18 border border-[#FFFCF6]/20 rounded-lg text-xs font-medium text-[#FFFCF6] whitespace-nowrap"
            >
              {hi ? 'कार्यस्थान' : 'Workspaces'}
            </button>
          </div>
        </header>

        <main className="flex-1 flex items-center justify-center px-4 py-10">
          <div className="w-full max-w-lg rounded-3xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] p-6 sm:p-8 shadow-sm space-y-5">
            {isCheckingAuth || isCheckingProfile ? (
              <div className="py-6 text-center space-y-2 text-sm text-[var(--fm-muted)]">
                <p className="font-semibold text-[var(--fm-heading)]">
                  {hi ? 'फार्मेसी पहुँच की जाँच हो रही है…' : 'Checking Pharmacy workspace access…'}
                </p>
                <p className="text-xs">
                  {hi
                    ? 'कोई भी रिकॉर्ड अपने आप बनाया या बदला नहीं जा रहा है।'
                    : 'No Pharmacy records are created automatically.'}
                </p>
              </div>
            ) : !authSession.user ? (
              <>
                <div className="space-y-2">
                  <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-[var(--fm-accent)]">
                    {hi ? 'फार्मेसी कार्यस्थान' : 'Pharmacy Workspace'}
                  </p>
                  <h1 className="font-display text-2xl font-semibold text-[var(--fm-heading)]">
                    {hi ? 'साइन इन करें या डेमो प्रीव्यू देखें' : 'Sign in or explore Demo Preview'}
                  </h1>
                  <p className="text-sm text-[var(--fm-muted)] leading-relaxed">
                    {hi
                      ? 'लाइव फार्मेसी डेटा देखने के लिए अधिकृत खाते से साइन इन करें। सैंपल डेटा केवल स्पष्ट डेमो प्रीव्यू मोड में अलग से चलता है और कभी Firebase में सहेजा नहीं जाता।'
                      : 'Sign in with an authorised Pharmacy account to access live store records. Sample data runs strictly inside the isolated Demo Preview mode and never writes to Firebase.'}
                  </p>
                </div>
                <div className="flex flex-col sm:flex-row gap-3">
                  <button
                    type="button"
                    disabled={authSession.signingInGoogle}
                    onClick={() => void authSession.signInWithGoogle()}
                    className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl bg-[var(--fm-primary-bg)] hover:bg-[var(--fm-primary-hover)] text-[var(--fm-primary-fg)] text-sm font-semibold disabled:opacity-60"
                  >
                    {authSession.signingInGoogle
                      ? hi
                        ? 'साइन इन हो रहा है…'
                        : 'Signing in…'
                      : hi
                      ? 'Google से साइन इन करें'
                      : 'Sign in with Google'}
                  </button>
                  <button
                    type="button"
                    onClick={() => enterPreviewMode({ view: 'pharmacy', section })}
                    className="flex-1 min-h-[44px] px-4 py-2.5 rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)] hover:bg-[var(--fm-hover)] text-[var(--fm-text)] text-sm font-semibold"
                  >
                    {hi ? 'डेमो प्रीव्यू खोलें' : 'Open Demo Preview'}
                  </button>
                </div>
                <p className="text-xs text-[var(--fm-muted)]">
                  {hi
                    ? 'ईमेल/पासवर्ड साइन-इन और फार्मेसी मालिक आवेदन अगला चरण (Phase 1–3) में जोड़े जाएँगे।'
                    : 'Shared Email/Password sign-in, account linking, and Pharmacy owner applications follow in Phases 1–3.'}
                </p>
              </>
            ) : (
              <>
                <div className="space-y-2">
                  <p className="text-[0.6875rem] font-semibold uppercase tracking-[0.14em] text-[var(--fm-terracotta-fg)]">
                    {isPermissionDenied
                      ? hi
                        ? 'पहुँच अस्वीकृत'
                        : 'Access Not Authorised'
                      : hi
                      ? 'कोई कार्यस्थान नहीं'
                      : 'No Workspace Linked'}
                  </p>
                  <h1 className="font-display text-2xl font-semibold text-[var(--fm-heading)]">
                    {isPermissionDenied
                      ? hi
                        ? 'इस फार्मेसी तक आपकी पहुँच नहीं है'
                        : 'Pharmacy access is not authorised'
                      : hi
                      ? 'इस खाते से कोई फार्मेसी नहीं जुड़ी है'
                      : 'No Pharmacy workspace found'}
                  </h1>
                  <p className="text-sm text-[var(--fm-muted)] leading-relaxed">
                    {store.pharmacyErrorMessage ||
                      (hi
                        ? `${signedInLabel || 'आपके खाते'} के लिए कोई पंजीकृत फार्मेसी नहीं मिली। सुरक्षा कारणों से FairMeds अपने आप कोई फार्मेसी या सैंपल डेटा नहीं बनाता।`
                        : `No registered Pharmacy workspace was found for ${signedInLabel || 'your account'}. For safety, FairMeds never auto-creates a Pharmacy or falls back to sample data when signed in.`)}
                  </p>
                </div>
                <div className="flex flex-wrap gap-2.5">
                  <button
                    type="button"
                    onClick={() => enterPreviewMode({ view: 'pharmacy', section })}
                    className="min-h-[42px] px-4 py-2 rounded-xl bg-[var(--fm-primary-bg)] hover:bg-[var(--fm-primary-hover)] text-[var(--fm-primary-fg)] text-xs font-semibold"
                  >
                    {hi ? 'डेमो प्रीव्यू खोलें (सैंपल डेटा)' : 'Open Demo Preview (Sample Data)'}
                  </button>
                  <button
                    type="button"
                    onClick={store.retryPharmacyLoad}
                    className="min-h-[42px] px-4 py-2 rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)] hover:bg-[var(--fm-hover)] text-[var(--fm-text)] text-xs font-semibold"
                  >
                    {hi ? 'पुनः जाँच करें' : 'Check again'}
                  </button>
                  <button
                    type="button"
                    onClick={() => void authSession.signOutUser()}
                    className="min-h-[42px] px-4 py-2 rounded-xl border border-[var(--fm-border-strong)] text-[var(--fm-muted)] hover:text-[var(--fm-text)] text-xs font-semibold"
                  >
                    {hi ? 'साइन आउट' : 'Sign out'}
                  </button>
                </div>
              </>
            )}
          </div>
        </main>
        {authNoticeBanner}
      </div>
    );
  }

  return (
    <div
      className={`min-h-screen bg-[var(--fm-bg)] text-[var(--fm-text)] flex flex-col ${shellClass}`}
    >
      {/* Shared Standard FairMeds Top Bar */}
      <SharedTopBar
        workspace="pharmacy"
        lang={lang}
        themeMode={themeMode}
        resolvedTheme={resolvedTheme}
        isPreviewMode={previewMode}
        statusLabel={!previewMode ? txt.cloudBadge : undefined}
        mobileMenuOpen={mobileMenuOpen}
        onToggleMobileMenu={() => setMobileMenuOpen((v) => !v)}
        onBrandClick={() => navigateTo('home')}
        onBackToWorkspaces={() => go({ view: 'entry' })}
        onExitPreview={exitPreviewMode}
        onChangeTheme={setThemeMode}
        onOpenSettings={() => openAccountSection('settings')}
        notificationsSlot={
          <NotificationPopover
            lang={lang}
            tone="dark"
            notifications={account.notifications}
            unreadCount={account.unreadCount}
            onMarkAsRead={account.markAsRead}
            onMarkAllAsRead={account.markAllAsRead}
            onNavigateDestination={handleNotificationDestination}
            onViewAll={() => openAccountSection('notifications')}
          />
        }
        accountSlot={
          <AccountMenuDropdown
            lang={lang}
            tone="dark"
            pharmacyName={activePharmacy.name}
            ownerName={account.ext.ownerName}
            isCloud={store.isCloud}
            unreadCount={account.unreadCount}
            registrationStatus={account.ext.registrationStatus}
            isPreviewMode={previewMode}
            onExitPreview={exitPreviewMode}
            onBackToWorkspaces={() => go({ view: 'entry' })}
            onOpenSection={openAccountSection}
            onSignIn={() => void authSession.signInWithGoogle()}
            onSignOut={() => void authSession.signOutUser()}
          />
        }
      />

      <div className="flex-1 flex relative">
        {mobileMenuOpen && (
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-[var(--fm-overlay)] z-30 lg:hidden"
          />
        )}

        {/* Strict 6-Item Left Sidebar */}
        <aside
          className={`fixed lg:static inset-y-0 left-0 z-40 w-[16rem] max-w-[85vw] shrink-0 bg-[var(--fm-sidebar-bg)] border-r border-[var(--fm-border)] flex flex-col transition-transform duration-150 lg:translate-x-0 ${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="px-4 py-4 border-b border-[var(--fm-border-soft)] bg-[var(--fm-surface-2)]/70">
            <p className="text-[0.6875rem] font-semibold tracking-[0.14em] uppercase text-[var(--fm-accent)]">
              {lang === 'hi' ? 'फार्मेसी' : 'Pharmacy'}
            </p>
            <p className="text-xs font-semibold text-[var(--fm-heading)] truncate mt-1">
              {activePharmacy.name}
            </p>
            <p className="text-xs text-[var(--fm-muted)] truncate mt-0.5">{activePharmacy.city}</p>
          </div>

          <nav className="p-3 space-y-1 flex-1">
            {SIX_SECTIONS.map(({ id, icon: Icon }) => {
              const active = section === id;
              const label = lang === 'hi' ? NAV_LABELS[id].hi : NAV_LABELS[id].en;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => navigateTo(id)}
                  className={`w-full min-h-[46px] px-3.5 py-2.5 rounded-xl text-left text-sm font-medium flex items-center gap-3 transition-all ${
                    active
                      ? 'text-[var(--fm-primary-fg)] shadow-sm'
                      : 'text-[var(--fm-text-soft)] hover:bg-[var(--fm-hover)] hover:text-[var(--fm-heading)]'
                  }`}
                  style={
                    active
                      ? { background: 'var(--fm-gradient-brand)' }
                      : undefined
                  }
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-[var(--fm-icon-on-brand)]' : 'text-[var(--fm-muted)]'
                    }`}
                  />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </nav>

          <div className="p-4 border-t border-[var(--fm-border)] space-y-3 text-xs text-[var(--fm-muted)]">
            <div className="sm:hidden">
              <p className="text-[0.6875rem] font-semibold uppercase tracking-wider text-[var(--fm-muted)] mb-1.5">
                {lang === 'hi' ? 'थीम' : 'Theme'}
              </p>
              <ThemeSwitcher themeMode={themeMode} onChange={setThemeMode} lang={lang} />
            </div>
            {store.isCloud ? (
              <span>{lang === 'hi' ? 'Google खाते से सिंक' : 'Synced to Google account'}</span>
            ) : (
              <button
                type="button"
                disabled={authSession.signingIn}
                onClick={() => void authSession.signInWithGoogle()}
                className="text-[var(--fm-accent)] font-medium hover:underline disabled:opacity-60"
              >
                {authSession.signingIn ? (lang === 'hi' ? 'साइन इन हो रहा है…' : 'Signing in…') : `${txt.signInSync} →`}
              </button>
            )}
          </div>
        </aside>

        {/* Main Viewport */}
        <main className="flex-1 min-w-0 px-4 sm:px-6 md:pr-20 lg:pl-10 lg:pr-24 py-7 pb-24 max-w-[1160px] mx-auto w-full fm-enter" key={section}>
          {previewMode && store.demoRecoveryNotice && (
            <div
              role="status"
              className="mb-5 rounded-xl border border-[var(--fm-warn-border)] bg-[var(--fm-warn-bg)] px-4 py-3 text-xs text-[var(--fm-warn-fg)] flex items-center justify-between gap-3"
            >
              <span>{store.demoRecoveryNotice}</span>
              <button
                type="button"
                onClick={store.dismissDemoRecoveryNotice}
                className="font-semibold underline shrink-0 cursor-pointer"
              >
                {lang === 'hi' ? 'बंद करें' : 'Dismiss'}
              </button>
            </div>
          )}
          {section === 'home' && (
            <HomePage
              lang={lang}
              pharmacyName={activePharmacy.name}
              medicines={store.medicines}
              batches={store.batches}
              invoices={store.invoices}
              rescueCases={store.rescueCases}
              pools={store.pools}
              poolRequests={store.poolRequests}
              supplierOrders={store.supplierOrders}
              stockLogs={store.stockLogs}
              availabilityCard={(() => {
                const ownerRole = account.ext.staff.some(
                  (m) => m.active && m.role === 'owner'
                )
                  ? 'owner'
                  : account.ext.staff.find((m) => m.active)?.role ?? 'staff_member';
                const canManage = previewMode
                  ? canManageOperatingHours(ownerRole)
                  : Boolean(store.user && store.pharmacy);
                return (
                  <StoreAvailabilityCard
                    lang={lang}
                    pharmacyId={activePharmacy.id}
                    pharmacyName={activePharmacy.name}
                    locationLabel={
                      previewMode
                        ? getDemoPharmacyLocation(activePharmacy.id)?.displayLabel
                        : [activePharmacy.address, activePharmacy.city].filter(Boolean).join(', ') ||
                          undefined
                    }
                    isPreviewMode={previewMode}
                    canManage={canManage}
                    actorLabel={
                      previewMode
                        ? account.ext.ownerName || activePharmacy.name
                        : authSession.user?.displayName || activePharmacy.name
                    }
                    config={operatingHours.getConfig(activePharmacy.id)}
                    status={operatingHours.getStatus(activePharmacy.id)}
                    onSaveSchedule={operatingHours.updateSchedule}
                    onSetOverride={operatingHours.setManualOverride}
                    onClearOverride={operatingHours.clearManualOverride}
                  />
                );
              })()}
              onNavigate={navigateTo}
            />
          )}

          {section === 'my_stock' && (
            <MyStockPage
              lang={lang}
              medicines={store.medicines}
              batches={store.batches}
              filterOverride={myStockFilterOverride}
              filterNonce={myStockFilterNonce}
              onSelectContext={setSelectedContext}
              onEditInStockManagement={(medId) => {
                navigateTo('stock_management', 'edit', { medicineId: medId });
              }}
              onAutofillAddStock={(draft) => {
                setPrefilledStockDraft(draft);
                navigateTo('stock_management', 'add');
              }}
            />
          )}

          {section === 'stock_management' && (
            <StockManagementPage
              lang={lang}
              initialAction={stockSubAction}
              preselectedMedicineId={editMedicineId}
              preselectedBatchId={editBatchId}
              selectionNonce={editSelectionNonce}
              prefilledDraft={prefilledStockDraft}
              onClearPrefill={() => setPrefilledStockDraft(null)}
              onSelectContext={setSelectedContext}
              medicines={store.medicines}
              batches={store.batches}
              invoices={store.invoices}
              stockLogs={store.stockLogs}
              onAddNewStock={store.addNewStock}
              onApproveInvoiceItems={store.approveInvoiceItems}
              onApprovePendingInvoice={store.approvePendingInvoice}
              onUpdateBatch={store.updateBatchAndStock}
              onRecordRescue={store.recordRescue}
            />
          )}

          {section === 'find_medicines' && (
            <FindMedicinesPage
              lang={lang}
              medicines={store.medicines}
              publicAvailability={store.publicAvailability}
              isPreviewMode={previewMode}
              getOperatingStatus={operatingHours.getStatus}
              onVerifyToday={store.verifyAvailabilityToday}
              onOpenPatientPortal={() => go({ view: 'patient' })}
            />
          )}

          {section === 'suppliers_orders' && (
            <SuppliersOrdersPage
              lang={lang}
              medicines={store.medicines}
              suppliers={store.suppliers}
              supplierOrders={store.supplierOrders}
              deliveryFeedback={store.deliveryFeedback}
              isPreviewMode={previewMode}
              isAdminReviewer={store.isAdminReviewer}
              pools={store.pools}
              poolRequests={store.poolRequests}
              tabOverride={suppliersTabOverride}
              tabNonce={suppliersTabNonce}
              prefilledPoolDraft={prefilledPoolDraft}
              onClearPoolPrefill={() => setPrefilledPoolDraft(null)}
              onPlaceOrder={store.placeSupplierOrder}
              onConfirmDelivery={store.confirmOrderDelivery}
              onSubmitFeedback={store.submitDeliveryFeedback}
              onReviewFeedback={store.reviewDeliveryFeedback}
              onJoinPool={store.joinPoolRequirement}
              onApproveRfq={store.approvePoolRfq}
            />
          )}

          {section === 'reports' && (
            <ReportsPage
              lang={lang}
              medicines={store.medicines}
              batches={store.batches}
              invoices={store.invoices}
              stockLogs={store.stockLogs}
              rescueCases={store.rescueCases}
              suppliers={store.suppliers}
              supplierOrders={store.supplierOrders}
              deliveryFeedback={store.deliveryFeedback}
              pools={store.pools}
              poolRequests={store.poolRequests}
            />
          )}
        </main>
      </div>

      {/* Unified Account, Registration, Staff, Notifications, Settings & Help Modal */}
      <AccountUtilitiesModal
        open={accountModalOpen}
        initialSection={accountModalSection}
        lang={lang}
        isCloud={store.isCloud}
        pharmacy={activePharmacy}
        ext={account.ext}
        notifications={account.notifications}
        themeMode={themeMode}
        fontScale={fontScale}
        onChangeTheme={setThemeMode}
        onChangeFontScale={setFontScale}
        onClose={() => setAccountModalOpen(false)}
        onChangeLang={handleLanguageChange}
        onUpdatePharmacy={store.updatePharmacyProfile}
        onUpdateExt={account.updateExt}
        onAddStaff={account.addStaffMember}
        onUpdateStaff={account.updateStaffMember}
        onRemoveStaff={account.removeStaffMember}
        onMarkAsRead={account.markAsRead}
        onMarkAllAsRead={account.markAllAsRead}
        onNavigateDestination={handleNotificationDestination}
        onExportCsv={account.exportInventoryCsv}
        onResetDemo={store.resetDemoData}
        onSignIn={() => {
          setAccountModalOpen(false);
          void authSession.signInWithGoogle();
        }}
        onSignOut={() => {
          setAccountModalOpen(false);
          void authSession.signOutUser();
        }}
      />

      {/* Mitra Botanical Firefly AI Companion */}
      <MitraAssistant
        lang={lang}
        userRole="pharmacist"
        workspaceName={activePharmacy.name}
        currentSection={section}
        selectedContext={selectedContext}
        reduceMotion={account.ext.reduceMotionMode}
        medicines={store.medicines}
        batches={store.batches}
        invoices={store.invoices}
        rescueCases={store.rescueCases}
        suppliers={store.suppliers}
        supplierOrders={store.supplierOrders}
        deliveryFeedback={store.deliveryFeedback}
        onExecuteDraftAction={handleAssistantDraftAction}
      />

      {authNoticeBanner}
    </div>
  );
}

export default function App() {
  return (
    <ErrorBoundary>
      <WorkspaceShell />
    </ErrorBoundary>
  );
}
