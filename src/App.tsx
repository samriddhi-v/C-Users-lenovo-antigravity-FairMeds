import React, { useState } from 'react';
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
import { useUnifiedStore } from './hooks/useUnifiedStore';
import { loginWithGoogle, logoutUser } from './lib/firebase';
import { getText, NAV_LABELS } from './lib/i18n';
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

function WorkspaceShell() {
  const store = useUnifiedStore();
  const [viewMode, setViewMode] = useState<'landing' | 'workspace'>('landing');
  const [lang, setLang] = useState<Language>('en');
  const [section, setSection] = useState<WorkspaceSection>('home');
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

  const txt = getText(lang);

  const navigateTo = (sec: WorkspaceSection, sub?: StockMgmtAction) => {
    setSection(sec);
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
    store.updatePharmacyProfile({ language: nextLang }).catch(() => {});
  };

  if (viewMode === 'landing') {
    return (
      <div className={account.ext.largeTextMode ? 'text-[17px]' : ''}>
        <LandingPage
          lang={lang}
          isCloud={store.isCloud}
          reduceMotion={account.ext.reduceMotionMode}
          onChangeLang={handleLanguageChange}
          onEnterWorkspace={() => setViewMode('workspace')}
          onOpenRegistration={() => {
            setViewMode('workspace');
            openAccountSection('registration');
          }}
          onLogin={() => {
            setViewMode('workspace');
            loginWithGoogle();
          }}
        />
      </div>
    );
  }

  return (
    <div
      className={`min-h-screen bg-[#F3EDE2] text-[#30342F] flex flex-col ${
        account.ext.largeTextMode ? 'text-[17px]' : ''
      } ${account.ext.reduceMotionMode ? 'motion-reduce' : ''}`}
    >
      {/* Top Bar: Rich Deep Forest Botanical Header */}
      <header className="sticky top-0 z-30 fm-glass-header text-[#FFFCF6] px-4 sm:px-6 h-16 flex items-center justify-between gap-4">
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
            onClick={() => setViewMode('landing')}
            className="hidden sm:inline-flex min-h-[36px] px-3 py-1 rounded-lg text-xs font-medium text-[#DCE6DA] hover:text-[#FFFCF6] hover:bg-[#FFFCF6]/12 whitespace-nowrap transition-colors"
          >
            {lang === 'hi' ? 'वेबसाइट व्यू' : 'Overview Site'}
          </button>

          <span className="hidden md:inline-flex items-center gap-1.5 text-[11px] font-medium text-[#E3ECE5] bg-[#173024]/50 border border-[#FFFCF6]/15 px-2.5 py-1 rounded-full mr-1">
            <span className="w-1.5 h-1.5 rounded-full bg-[#D0B17B]" />
            {store.isCloud ? txt.cloudBadge : txt.demoBadge}
          </span>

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
            onSignIn={() => loginWithGoogle()}
            onSignOut={() => logoutUser()}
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
          className={`fixed lg:static inset-y-0 left-0 z-40 w-[256px] shrink-0 bg-[#FFFCF6]/95 border-r border-[#DDD5C7] flex flex-col transition-transform duration-150 lg:translate-x-0 ${
            mobileMenuOpen ? 'translate-x-0' : '-translate-x-full'
          }`}
        >
          <div className="px-4 py-4 border-b border-[#EAE3D7] bg-gradient-to-br from-[#F3EDE2] to-[#FFFCF6]">
            <p className="text-[11px] font-semibold uppercase tracking-wider text-[#5A6056]">
              {lang === 'hi' ? 'फार्मेसी कार्यक्षेत्र' : 'Pharmacy Counter'}
            </p>
            <p className="text-sm font-semibold text-[#244536] truncate mt-0.5">
              {store.pharmacy.name}
            </p>
            <p className="text-xs text-[#5A6056] truncate">{store.pharmacy.city}</p>
          </div>

          <nav className="p-3 space-y-1.5 flex-1">
            {SIX_SECTIONS.map(({ id, icon: Icon }) => {
              const active = section === id;
              const label = lang === 'hi' ? NAV_LABELS[id].hi : NAV_LABELS[id].en;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => navigateTo(id)}
                  className={`w-full min-h-[46px] px-3.5 py-2.5 rounded-full text-left text-sm font-medium flex items-center gap-3 transition-all ${
                    active
                      ? 'text-[#FFFCF6] shadow-[0_6px_16px_-6px_rgba(36,69,54,0.5)]'
                      : 'text-[#30342F] hover:bg-[#F3EDE2]'
                  }`}
                  style={
                    active
                      ? { background: 'linear-gradient(135deg, #213F31 0%, #315B4B 68%, #5D806F 100%)' }
                      : undefined
                  }
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-[#F5DFB0]' : 'text-[#5A6056]'
                    }`}
                  />
                  <span className="truncate">{label}</span>
                </button>
              );
            })}
          </nav>

          <div className="p-4 border-t border-[#EAE3D7] text-xs text-[#5A6056]">
            {store.isCloud ? (
              <span>{lang === 'hi' ? 'Google खाते से सिंक' : 'Synced to Google account'}</span>
            ) : (
              <button
                type="button"
                onClick={() => loginWithGoogle()}
                className="text-[#315B4B] font-medium hover:underline"
              >
                {txt.signInSync} →
              </button>
            )}
          </div>
        </aside>

        {/* Main Viewport */}
        <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-10 py-7 pb-24 max-w-[1160px] mx-auto w-full fm-enter" key={section}>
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
          loginWithGoogle();
        }}
        onSignOut={() => {
          setAccountModalOpen(false);
          logoutUser();
        }}
      />

      {/* Mitra Botanical Firefly AI Companion */}
      <MitraAssistant
        lang={lang}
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
