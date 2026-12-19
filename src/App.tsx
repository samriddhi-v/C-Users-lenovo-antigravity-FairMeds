import React, { useCallback, useEffect, useState } from 'react';
import {
  BarChart3,
  Boxes,
  Home,
  Languages,
  Menu,
  Search,
  SlidersHorizontal,
  Truck,
  X,
} from 'lucide-react';
import { AccountMenuDropdown } from './components/account/AccountMenuDropdown';
import { AccountUtilitiesModal } from './components/account/AccountUtilitiesModal';
import { NotificationPopover } from './components/account/NotificationPopover';
import { FairMedsLogoMark } from './components/BotanicalGraphics';
import { ErrorBoundary } from './components/ErrorBoundary';
import { LandingPage } from './components/LandingPage';
import { PatientWorkspace } from './components/patient/PatientWorkspace';
import { ClinicWorkspace } from './components/clinic/ClinicWorkspace';
import { WorkspaceEntryPage } from './components/workspace/WorkspaceEntryPage';
import { MitraAssistant } from './components/MitraAssistant';
import { FindMedicinesPage } from './components/pages/FindMedicinesPage';
import { HomePage, type StockMgmtAction } from './components/pages/HomePage';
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
import { useClinicStore } from './hooks/useClinicStore';
import { useFontScale, useTheme } from './hooks/useTheme';
import { useUnifiedStore } from './hooks/useUnifiedStore';
import { ThemeSwitcher } from './components/ThemeSwitcher';
import { getText, NAV_LABELS } from './lib/i18n';
import { hrefFor, parseRoute, type AppRoute } from './lib/routes';
import type { AccountModalSection, NotificationDestination } from './types/account';
import type { AssistantDraftAction, Language, WorkspaceSection } from './types/fairmeds';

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
  const { themeMode, setThemeMode } = useTheme();
  const [route, setRoute] = useState<AppRoute>(() => parseRoute(window.location.pathname));
  const authSession = useAuthSession();
  const store = useUnifiedStore({
    user: authSession.user,
    authReady: authSession.authReady,
    enablePharmacySync: route.view === 'pharmacy',
    enablePublicListings: route.view === 'patient' || route.view === 'pharmacy',
  });
  const clinic = useClinicStore(route.view === 'clinic' ? route.clinicId : undefined, {
    user: authSession.user,
    authReady: authSession.authReady,
    enabled: route.view === 'clinic',
  });
  const [lang, setLang] = useState<Language>(() => {
    const saved = window.localStorage.getItem(LANG_KEY);
    return saved === 'hi' ? 'hi' : 'en';
  });
  const section: WorkspaceSection = route.view === 'pharmacy' ? route.section : 'home';
  const [stockSubAction, setStockSubAction] = useState<StockMgmtAction>('add');
  const [editMedicineId, setEditMedicineId] = useState<string | null>(null);
  const [myStockFilterOverride, setMyStockFilterOverride] = useState<
    'all' | 'low' | 'expiring' | 'out' | undefined
  >(undefined);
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

  const account = useAccountUtilities({
    uid: store.user?.uid,
    userEmail: store.user?.email,
    userDisplayName: store.user?.displayName,
    lang,
    pharmacy: store.pharmacy,
    medicines: store.medicines,
    batches: store.batches,
    invoices: store.invoices,
    pools: store.pools,
    supplierOrders: store.supplierOrders,
  });

  const { fontScale, setFontScale } = useFontScale(account.ext.largeTextMode);

  const txt = getText(lang);

  const go = useCallback((next: AppRoute) => {
    const href = hrefFor(next);
    if (window.location.pathname !== href) {
      window.history.pushState(null, '', href);
    }
    setRoute(next);
  }, []);

  useEffect(() => {
    const onPop = () => setRoute(parseRoute(window.location.pathname));
    window.addEventListener('popstate', onPop);
    return () => window.removeEventListener('popstate', onPop);
  }, []);

  useEffect(() => {
    window.localStorage.setItem(LANG_KEY, lang);
  }, [lang]);

  useEffect(() => {
    const canonical = hrefFor(route);
    if (window.location.pathname !== canonical) {
      window.history.replaceState(null, '', canonical);
    }
    const titles: Record<AppRoute['view'], string> = {
      entry: 'FairMeds — Choose a workspace',
      about: 'FairMeds — How it works',
      pharmacy: 'FairMeds — Pharmacy',
      patient: 'FairMeds — Patient',
      clinic: 'FairMeds — Clinic',
    };
    document.title = titles[route.view];
  }, [route]);

  const navigateTo = (sec: WorkspaceSection, sub?: StockMgmtAction) => {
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
    if (dest.section === 'my_stock' && dest.myStockFilter) {
      setMyStockFilterOverride(dest.myStockFilter);
    }
    navigateTo(dest.section, dest.subAction);
  };

  const handleAssistantDraftAction = (action: AssistantDraftAction) => {
    if (action.type === 'navigate' && action.section) {
      if (action.section === 'my_stock' && action.filter) {
        setMyStockFilterOverride(action.filter);
      }
      navigateTo(action.section, action.subAction);
      return;
    }

    if (action.type === 'prefill_add_stock' && action.stockDraft) {
      setPrefilledStockDraft(action.stockDraft);
      navigateTo('stock_management', action.subAction || 'add');
      return;
    }

    if (action.type === 'prefill_pool_demand' && action.poolDraft) {
      setPrefilledPoolDraft(action.poolDraft);
      navigateTo('suppliers_orders');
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
          onEnterPharmacy={() => go({ view: 'pharmacy', section: 'home' })}
          onEnterPatient={() => go({ view: 'patient' })}
          onEnterClinic={() => go({ view: 'clinic' })}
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
          reduceMotion={account.ext.reduceMotionMode}
          verifiedPublicListings={store.verifiedPublicListings}
          sampleListings={store.publicAvailability}
          publicCloudLoaded={store.publicCloudLoaded}
          signedInLabel={signedInLabel}
          onChangeLang={handleLanguageChange}
          onChangeTheme={setThemeMode}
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
          reduceMotion={account.ext.reduceMotionMode}
          authSession={authSession}
          clinic={clinic}
          requestedClinicId={route.clinicId}
          onChangeLang={handleLanguageChange}
          onChangeTheme={setThemeMode}
          onBack={() => go({ view: 'entry' })}
        />
      </div>
    );
  }

  return (
    <div
      className={`min-h-screen bg-[var(--fm-bg)] text-[var(--fm-text)] flex flex-col ${shellClass}`}
    >
      {/* Top Bar: Deep Forest Botanical Header */}
      <header className="sticky top-0 z-30 fm-glass-header text-[#FFFCF6] px-4 sm:px-6 min-h-[64px] py-2 flex items-center justify-between gap-3">
        <div className="flex items-center gap-3 shrink-0">
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label="Toggle menu"
            className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[#FFFCF6]/25 bg-[#FFFCF6]/10 text-[#FFFCF6]"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>

          <button
            type="button"
            onClick={() => navigateTo('home')}
            className="inline-flex items-center gap-2.5 text-xl font-bold tracking-tight text-[#FFFCF6] whitespace-nowrap font-display"
          >
            <FairMedsLogoMark className="w-8 h-8" variant="light" />
            <span>FairMeds</span>
          </button>
        </div>

        <div className="flex items-center gap-2 shrink-0">
          <button
            type="button"
            onClick={() => go({ view: 'entry' })}
            className="hidden sm:inline-flex min-h-[36px] px-3 py-1 rounded-lg text-xs font-medium text-[#DCE6DA] hover:text-[#FFFCF6] hover:bg-[#FFFCF6]/12 whitespace-nowrap transition-colors"
          >
            {lang === 'hi' ? 'कार्यस्थान' : 'Workspaces'}
          </button>

          <span className="hidden md:inline-flex items-center gap-1.5 text-[0.6875rem] font-medium text-[#E3ECE5] bg-[#173024]/50 border border-[#FFFCF6]/15 px-2.5 py-1 rounded-full mr-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[#D0B17B]" />
            {store.isCloud ? txt.cloudBadge : txt.demoBadge}
          </span>

          <div className="hidden sm:block">
            <ThemeSwitcher
              themeMode={themeMode}
              onChange={setThemeMode}
              lang={lang}
              compact
              tone="dark"
            />
          </div>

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

          <button
            type="button"
            onClick={() => handleLanguageChange(lang === 'en' ? 'hi' : 'en')}
            className="min-h-[38px] px-3 py-1.5 bg-[#FFFCF6]/10 hover:bg-[#FFFCF6]/18 border border-[#FFFCF6]/20 rounded-lg text-xs font-medium text-[#FFFCF6] inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <Languages className="w-4 h-4 text-[#F5DFB0]" />
            <span>{lang === 'en' ? 'हिन्दी' : 'English'}</span>
          </button>

          <AccountMenuDropdown
            lang={lang}
            tone="dark"
            pharmacyName={store.pharmacy.name}
            ownerName={account.ext.ownerName}
            isCloud={store.isCloud}
            unreadCount={account.unreadCount}
            registrationStatus={account.ext.registrationStatus}
            onOpenSection={openAccountSection}
            onSignIn={() => void authSession.signInWithGoogle()}
            onSignOut={() => void authSession.signOutUser()}
          />
        </div>
      </header>

      <div className="flex-1 flex relative">
        {mobileMenuOpen && (
          <div
            onClick={() => setMobileMenuOpen(false)}
            className="fixed inset-0 bg-black/30 z-30 lg:hidden"
          />
        )}

        {/* Strict 6-Item Left Sidebar */}
        <aside
          className={`fixed lg:static inset-y-0 left-0 z-40 w-[16rem] max-w-[85vw] shrink-0 bg-[#FFFCF6] border-r border-[#DDD5C7] flex flex-col transition-transform duration-150 lg:translate-x-0 ${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="px-4 py-4 border-b border-[#EAE3D7] bg-[#F3EDE2]/45">
            <p className="text-[0.6875rem] font-semibold tracking-[0.14em] uppercase text-[var(--fm-forest)]">
              {lang === 'hi' ? 'फार्मेसी' : 'Pharmacy'}
            </p>
            <p className="text-xs font-semibold text-[#30342F] truncate mt-1">
              {store.pharmacy.name}
            </p>
            <p className="text-xs text-[#5A6056] truncate mt-0.5">{store.pharmacy.city}</p>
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
                      ? 'text-[#FFFCF6] shadow-sm'
                      : 'text-[#30342F] hover:bg-[#F3EDE2]'
                  }`}
                  style={
                    active
                      ? { background: 'linear-gradient(135deg, #244536 0%, #315B4B 72%, #4E7262 100%)' }
                      : undefined
                  }
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-[#D0B17B]' : 'text-[#5A6056]'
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
          {section === 'home' && (
            <HomePage
              lang={lang}
              pharmacyName={store.pharmacy.name}
              medicines={store.medicines}
              batches={store.batches}
              invoices={store.invoices}
              rescueCases={store.rescueCases}
              pools={store.pools}
              onNavigate={navigateTo}
            />
          )}

          {section === 'my_stock' && (
            <MyStockPage
              lang={lang}
              medicines={store.medicines}
              batches={store.batches}
              filterOverride={myStockFilterOverride}
              onSelectContext={setSelectedContext}
              onEditInStockManagement={(medId) => {
                setEditMedicineId(medId);
                navigateTo('stock_management', 'edit');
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
              onVerifyToday={store.verifyAvailabilityToday}
            />
          )}

          {section === 'suppliers_orders' && (
            <SuppliersOrdersPage
              lang={lang}
              medicines={store.medicines}
              suppliers={store.suppliers}
              supplierOrders={store.supplierOrders}
              pools={store.pools}
              poolRequests={store.poolRequests}
              prefilledPoolDraft={prefilledPoolDraft}
              onClearPoolPrefill={() => setPrefilledPoolDraft(null)}
              onPlaceOrder={store.placeSupplierOrder}
              onConfirmDelivery={store.confirmOrderDelivery}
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
        pharmacy={store.pharmacy}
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
        workspaceName={store.pharmacy.name}
        currentSection={section}
        selectedContext={selectedContext}
        reduceMotion={account.ext.reduceMotionMode}
        medicines={store.medicines}
        batches={store.batches}
        invoices={store.invoices}
        rescueCases={store.rescueCases}
        suppliers={store.suppliers}
        supplierOrders={store.supplierOrders}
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
