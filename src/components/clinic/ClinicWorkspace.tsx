import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  BarChart3,
  CalendarClock,
  ClipboardList,
  Globe,
  LayoutDashboard,
  Loader2,
  LogOut,
  Menu,
  Package,
  PanelLeftClose,
  PanelLeftOpen,
  RefreshCw,
  ShieldAlert,
  Stethoscope,
  Truck,
  X,
} from 'lucide-react';
import { ThemeSwitcher } from '../ThemeSwitcher';
import { MitraCharacter } from '../MitraCharacter';
import { ClinicRegistrationForm } from './ClinicRegistrationForm';
import { ClinicAuthPanel, ClinicEmailVerificationGate } from './ClinicAuthPanel';
import { ClinicLinkPasswordCard } from './ClinicLinkPasswordCard';
import { ClinicDashboardPage, type ClinicDashboardAction } from './ClinicDashboardPage';
import { ClinicInventoryPage } from './ClinicInventoryPage';
import { ClinicExpiryPage } from './ClinicExpiryPage';
import { ClinicRequirementsPage } from './ClinicRequirementsPage';
import { ClinicSuppliersOrdersPage } from './ClinicSuppliersOrdersPage';
import { ClinicReportsPage } from './ClinicReportsPage';
import { ClinicMitraPage } from './ClinicMitraPage';
import { ClinicMitraWidget } from './ClinicMitraWidget';
import { ClinicAccountMenu } from './ClinicAccountMenu';
import { ClinicAccountSection } from './ClinicAccountSection';
import type { AuthSessionState } from '../../hooks/useAuthSession';
import type { UseClinicStoreResult } from '../../hooks/useClinicStore';
import type { ClinicRequirement, ClinicSection } from '../../types/clinic';
import type { Language } from '../../types/fairmeds';
import type { FontScale, ThemeMode } from '../../types/account';
import { CLINIC_ROLE_LABELS } from '../../lib/clinicUtils';
import { CLINIC_BTN_PRIMARY, CLINIC_BTN_SECONDARY, CLINIC_CARD } from './clinicUi';

export interface ClinicWorkspaceProps {
  lang: Language;
  themeMode: ThemeMode;
  fontScale?: FontScale;
  reduceMotion?: boolean;
  isPreviewMode?: boolean;
  onEnterPreview?: () => void;
  onExitPreview?: () => void;
  onResetDemo?: () => void;
  demoRecoveryNotice?: string | null;
  onDismissDemoRecovery?: () => void;
  authSession: AuthSessionState;
  clinic: UseClinicStoreResult;
  requestedClinicId?: string;
  section?: ClinicSection;
  onNavigateSection?: (section: ClinicSection) => void;
  onChangeLang: (lang: Language) => void;
  onChangeTheme: (mode: ThemeMode) => void;
  onChangeFontScale?: (next: FontScale) => void;
  onBack: () => void;
}

interface NavItem {
  id: ClinicSection;
  icon: React.FC<{ className?: string }>;
  en: string;
  hi: string;
}

const NAV_GROUPS: Array<{ labelEn: string; labelHi: string; items: NavItem[] }> = [
  {
    labelEn: 'Overview',
    labelHi: 'सारांश',
    items: [{ id: 'dashboard', icon: LayoutDashboard, en: 'Dashboard', hi: 'डैशबोर्ड' }],
  },
  {
    labelEn: 'Dispensary',
    labelHi: 'डिस्पेंसरी',
    items: [
      { id: 'inventory', icon: Package, en: 'Inventory', hi: 'इन्वेंटरी' },
      { id: 'expiry', icon: CalendarClock, en: 'Expiry Management', hi: 'एक्सपायरी प्रबंधन' },
    ],
  },
  {
    labelEn: 'Procurement & Insights',
    labelHi: 'खरीद व रिपोर्ट',
    items: [
      { id: 'requirements', icon: ClipboardList, en: 'Requirements', hi: 'आवश्यकताएँ' },
      { id: 'orders', icon: Truck, en: 'Suppliers & Orders', hi: 'आपूर्तिकर्ता व ऑर्डर' },
      { id: 'reports', icon: BarChart3, en: 'Reports', hi: 'रिपोर्ट' },
    ],
  },
];

const SECTION_LABELS: Record<ClinicSection, { en: string; hi: string }> = {
  dashboard: { en: 'Dashboard', hi: 'डैशबोर्ड' },
  inventory: { en: 'Inventory', hi: 'इन्वेंटरी' },
  expiry: { en: 'Expiry Management', hi: 'एक्सपायरी प्रबंधन' },
  requirements: { en: 'Requirements', hi: 'आवश्यकताएँ' },
  orders: { en: 'Suppliers & Orders', hi: 'आपूर्तिकर्ता व ऑर्डर' },
  reports: { en: 'Reports', hi: 'रिपोर्ट' },
  mitra: { en: 'Mitra Assistant', hi: 'मित्रा सहायक' },
  profile: { en: 'Clinic Profile', hi: 'क्लिनिक प्रोफ़ाइल' },
  staff: { en: 'Staff & Access', hi: 'टीम व एक्सेस' },
  settings: { en: 'Settings', hi: 'सेटिंग्स' },
  help: { en: 'Help & Support', hi: 'सहायता' },
};

export const ClinicWorkspace: React.FC<ClinicWorkspaceProps> = ({
  lang,
  themeMode,
  fontScale = 'default',
  reduceMotion = false,
  isPreviewMode = false,
  onEnterPreview,
  onExitPreview,
  onResetDemo,
  demoRecoveryNotice,
  onDismissDemoRecovery,
  authSession,
  clinic,
  requestedClinicId,
  section = 'dashboard',
  onNavigateSection,
  onChangeLang,
  onChangeTheme,
  onChangeFontScale,
  onBack,
}) => {
  const hi = lang === 'hi';
  const [internalSection, setInternalSection] = useState<ClinicSection>(section);
  const [mobileMenuOpen, setMobileMenuOpen] = useState(false);
  const [sidebarCollapsed, setSidebarCollapsed] = useState(false);
  const [mitraDrawerOpen, setMitraDrawerOpen] = useState(false);
  const [prefillOrderReq, setPrefillOrderReq] = useState<ClinicRequirement | null>(null);
  const [showLinkPasswordSetup, setShowLinkPasswordSetup] = useState(false);
  const [inventoryLaunch, setInventoryLaunch] = useState<{
    action: 'add' | 'logs' | null;
    nonce: number;
  }>({ action: null, nonce: 0 });
  const [reqCreateNonce, setReqCreateNonce] = useState(0);

  const activeSection = onNavigateSection ? section : internalSection;
  const navigateTo = (next: ClinicSection) => {
    setMobileMenuOpen(false);
    if (next === 'mitra') setMitraDrawerOpen(false);
    if (onNavigateSection) onNavigateSection(next);
    else setInternalSection(next);
  };

  const handleDashboardNavigate = (next: ClinicSection, action?: ClinicDashboardAction) => {
    if (action === 'add_inventory') {
      setInventoryLaunch((prev) => ({ action: 'add', nonce: prev.nonce + 1 }));
    } else if (action === 'stock_logs') {
      setInventoryLaunch((prev) => ({ action: 'logs', nonce: prev.nonce + 1 }));
    } else if (action === 'new_requirement') {
      setReqCreateNonce((n) => n + 1);
    }
    navigateTo(next);
  };

  const handleFontScaleChange = (next: FontScale) => {
    if (onChangeFontScale) onChangeFontScale(next);
  };

  const user = isPreviewMode ? null : authSession.user;
  const authReady = isPreviewMode ? true : authSession.authReady;
  const emailVerified = isPreviewMode
    ? true
    : authSession.emailVerified || Boolean(user?.emailVerified);
  const isForeignClinic = Boolean(
    !isPreviewMode &&
      user &&
      requestedClinicId &&
      requestedClinicId.trim() &&
      requestedClinicId.trim() !== user.uid
  );
  const isActiveAccess = isPreviewMode
    ? true
    : clinic.hasClinic &&
      emailVerified &&
      (clinic.isOwner || Boolean(clinic.currentMember && clinic.currentMember.active));

  useEffect(() => {
    if (!user) {
      setShowLinkPasswordSetup(false);
    }
  }, [user]);

  useEffect(() => {
    if (!isActiveAccess || !clinic.clinicProfile) return;
    void clinic.loadClinicData(false);
  }, [isActiveAccess, clinic.clinicProfile?.id]); // eslint-disable-line react-hooks/exhaustive-deps

  const activeSectionMeta = SECTION_LABELS[activeSection] ?? SECTION_LABELS.dashboard;

  const shellHeader = (
    <header className="sticky top-0 z-30 fm-glass-header text-[#FFFCF6] px-4 sm:px-6 min-h-[64px] py-2 flex items-center justify-between gap-3">
      <div className="flex items-center gap-3 min-w-0">
        {isActiveAccess && (
          <button
            type="button"
            onClick={() => setMobileMenuOpen((v) => !v)}
            aria-label={hi ? 'मेनू खोलें' : 'Toggle navigation menu'}
            className="lg:hidden min-h-[40px] min-w-[40px] flex items-center justify-center rounded-lg border border-[#FFFCF6]/25 bg-[#FFFCF6]/10 text-[#FFFCF6] cursor-pointer"
          >
            {mobileMenuOpen ? <X className="w-5 h-5" /> : <Menu className="w-5 h-5" />}
          </button>
        )}

        <button
          type="button"
          onClick={() => (isActiveAccess ? navigateTo('dashboard') : onBack())}
          className="flex items-center gap-2.5 text-left min-w-0 cursor-pointer"
        >
          <span className="w-9 h-9 rounded-xl bg-[#FFFCF6]/12 border border-[#FFFCF6]/25 flex items-center justify-center shrink-0">
            <Stethoscope className="w-4.5 h-4.5 text-[#D0B17B]" />
          </span>
          <div className="min-w-0">
            <p className="font-[Fraunces,Georgia,serif] text-base font-semibold leading-tight tracking-tight truncate">
              FairMeds <span className="text-[#D0B17B] font-normal">Clinic</span>
            </p>
            {isActiveAccess && (
              <p className="text-[11px] text-[#FFFCF6]/75 truncate hidden sm:block">
                {hi ? activeSectionMeta.hi : activeSectionMeta.en}
              </p>
            )}
          </div>
        </button>
      </div>

      <div className="flex items-center gap-2 shrink-0">
        {isPreviewMode && (
          <>
            <span className="hidden md:inline-flex items-center gap-1.5 text-[11px] font-medium text-[#F5DFB0] bg-[#D0B17B]/20 border border-[#D0B17B]/45 px-2.5 py-1 rounded-md whitespace-nowrap">
              <span className="w-1.5 h-1.5 rounded-full bg-[#F5DFB0]" />
              {hi ? 'डेमो प्रीव्यू' : 'Demo Preview'}
            </span>
            {onExitPreview && (
              <button
                type="button"
                onClick={onExitPreview}
                className="inline-flex items-center min-h-[38px] px-3 rounded-lg border border-[#F5DFB0]/45 bg-[#D0B17B]/20 hover:bg-[#D0B17B]/30 text-xs font-medium text-[#F5DFB0] cursor-pointer whitespace-nowrap"
              >
                {hi ? 'प्रीव्यू बंद करें' : 'Exit preview'}
              </button>
            )}
          </>
        )}

        {/* Gate/Auth screens keep compact theme & language toggles since account dropdown isn't mounted yet */}
        {!isActiveAccess && (
          <>
            <div className="hidden sm:block">
              <ThemeSwitcher themeMode={themeMode} onChange={onChangeTheme} lang={lang} />
            </div>
            <button
              type="button"
              onClick={() => onChangeLang(lang === 'en' ? 'hi' : 'en')}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg border border-[#FFFCF6]/25 bg-[#FFFCF6]/10 hover:bg-[#FFFCF6]/18 text-xs font-medium text-[#FFFCF6] cursor-pointer"
              aria-label="Toggle language"
            >
              <Globe className="w-3.5 h-3.5" />
              {lang === 'en' ? 'हिन्दी' : 'EN'}
            </button>
          </>
        )}

        <button
          type="button"
          onClick={onBack}
          className="hidden md:inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg border border-[#FFFCF6]/25 bg-[#FFFCF6]/10 hover:bg-[#FFFCF6]/18 text-xs font-medium text-[#FFFCF6] cursor-pointer"
        >
          <ArrowLeft className="w-3.5 h-3.5" />
          {hi ? 'कार्यस्थान' : 'Workspaces'}
        </button>

        {isActiveAccess ? (
          <ClinicAccountMenu
            lang={lang}
            themeMode={themeMode}
            fontScale={fontScale}
            isPreviewMode={isPreviewMode}
            clinic={clinic}
            authSession={authSession}
            onNavigate={navigateTo}
            onChangeLang={onChangeLang}
            onChangeTheme={onChangeTheme}
            onChangeFontScale={handleFontScaleChange}
          />
        ) : (
          user &&
          !isPreviewMode && (
            <button
              type="button"
              disabled={authSession.signingOut}
              onClick={() => void authSession.signOutUser()}
              className="inline-flex items-center gap-1.5 min-h-[38px] px-3 rounded-lg border border-[#FFFCF6]/25 bg-[#FFFCF6]/10 hover:bg-[#FFFCF6]/18 text-xs font-medium text-[#FFFCF6] cursor-pointer disabled:opacity-60"
              aria-label={hi ? 'साइन आउट' : 'Sign out'}
            >
              <LogOut className="w-3.5 h-3.5" />
              <span className="hidden sm:inline">{hi ? 'साइन आउट' : 'Sign out'}</span>
            </button>
          )
        )}
      </div>
    </header>
  );

  // 1. Auth still initializing
  if (!authReady) {
    return (
      <div className="min-h-screen bg-[var(--fm-bg)] text-[var(--fm-text)] flex flex-col">
        {shellHeader}
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="flex flex-col items-center gap-3 text-sm text-[var(--fm-muted)]">
            <Loader2 className="w-6 h-6 animate-spin text-[var(--fm-accent)]" />
            <span>{hi ? 'सत्र की जाँच हो रही है…' : 'Checking your session…'}</span>
          </div>
        </div>
      </div>
    );
  }

  // 2. Signed out (and not in explicit preview mode) — Email/Password + Google auth panel
  if (!isPreviewMode && !user) {
    return (
      <div className="min-h-screen bg-[var(--fm-bg)] text-[var(--fm-text)] flex flex-col">
        {shellHeader}
        <main className="flex-1 px-4 py-6 space-y-4">
          <ClinicAuthPanel
            lang={lang}
            authSession={authSession}
            onBack={onBack}
            onStartEmailPasswordSetup={() => setShowLinkPasswordSetup(true)}
            onCancelEmailPasswordSetup={() => setShowLinkPasswordSetup(false)}
          />
          {onEnterPreview && (
            <div className="max-w-lg mx-auto text-center">
              <button type="button" onClick={onEnterPreview} className={CLINIC_BTN_SECONDARY}>
                {hi
                  ? 'डेमो प्रीव्यू खोलें (सैंपल डेटा, बिना साइन इन)'
                  : 'Open Clinic Demo Preview (Sample Data)'}
              </button>
            </div>
          )}
        </main>
      </div>
    );
  }

  // 3. Unverified email gate
  if (!isPreviewMode && !emailVerified && user) {
    return (
      <div className="min-h-screen bg-[var(--fm-bg)] text-[var(--fm-text)] flex flex-col">
        {shellHeader}
        <main className="flex-1 px-4 py-6 space-y-4">
          <ClinicEmailVerificationGate
            lang={lang}
            email={user.email || ''}
            authSession={authSession}
            onBack={onBack}
          />
          {onEnterPreview && (
            <div className="max-w-lg mx-auto text-center">
              <button type="button" onClick={onEnterPreview} className={CLINIC_BTN_SECONDARY}>
                {hi ? 'डेमो प्रीव्यू खोलें (सैंपल डेटा)' : 'Open Clinic Demo Preview (Sample Data)'}
              </button>
            </div>
          )}
        </main>
      </div>
    );
  }

  // 3b. Step 2 of "Set up email/password login" after authenticating with existing Google account
  if (!isPreviewMode && showLinkPasswordSetup) {
    return (
      <div className="min-h-screen bg-[var(--fm-bg)] text-[var(--fm-text)] flex flex-col">
        {shellHeader}
        <main className="flex-1 px-4 py-6">
          <ClinicLinkPasswordCard
            lang={lang}
            authSession={authSession}
            standalone
            onContinue={() => setShowLinkPasswordSetup(false)}
          />
        </main>
      </div>
    );
  }

  // 4. Checking Clinic membership / profile
  if (!isPreviewMode && clinic.loading) {
    return (
      <div className="min-h-screen bg-[var(--fm-bg)] text-[var(--fm-text)] flex flex-col">
        {shellHeader}
        <div className="flex-1 flex items-center justify-center p-8">
          <div className="flex flex-col items-center gap-3 text-sm text-[var(--fm-muted)]">
            <Loader2 className="w-6 h-6 animate-spin text-[var(--fm-accent)]" />
            <span>{hi ? 'क्लिनिक प्रोफ़ाइल लोड हो रही है…' : 'Loading Clinic profile…'}</span>
          </div>
        </div>
      </div>
    );
  }

  // 5. Permission denied on requested Clinic
  if (!isPreviewMode && clinic.errorKind === 'permission_denied' && !clinic.hasClinic) {
    return (
      <div className="min-h-screen bg-[var(--fm-bg)] text-[var(--fm-text)] flex flex-col">
        {shellHeader}
        <main className="flex-1 max-w-lg mx-auto py-12 px-4">
          <div className={`${CLINIC_CARD} p-6 space-y-4`}>
            <div className="w-11 h-11 rounded-xl bg-[var(--fm-danger)]/12 flex items-center justify-center">
              <ShieldAlert className="w-6 h-6 text-[var(--fm-danger)]" />
            </div>
            <h1 className="font-[Fraunces,Georgia,serif] text-2xl font-semibold">
              {hi ? 'क्लिनिक एक्सेस अस्वीकृत' : 'Clinic access unavailable'}
            </h1>
            <p className="text-sm text-[var(--fm-muted)] leading-relaxed">
              {clinic.errorMessage ||
                (hi
                  ? 'आपके पास इस क्लिनिक रिकॉर्ड को देखने की अनुमति नहीं है।'
                  : 'You do not have permission to access this Clinic workspace.')}
            </p>
            <div className="flex flex-wrap gap-2">
              <button type="button" onClick={clinic.retry} className={CLINIC_BTN_PRIMARY}>
                <RefreshCw className="w-4 h-4" />
                {hi ? 'पुनः प्रयास करें' : 'Try again'}
              </button>
              {onEnterPreview && (
                <button type="button" onClick={onEnterPreview} className={CLINIC_BTN_SECONDARY}>
                  {hi ? 'डेमो प्रीव्यू खोलें' : 'Open demo preview'}
                </button>
              )}
              <button type="button" onClick={onBack} className={CLINIC_BTN_SECONDARY}>
                {hi ? 'कार्यस्थान पर लौटें' : 'Back to workspaces'}
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // 6. Inactive member
  if (
    !isPreviewMode &&
    clinic.hasClinic &&
    !clinic.isOwner &&
    clinic.currentMember &&
    !clinic.currentMember.active
  ) {
    return (
      <div className="min-h-screen bg-[var(--fm-bg)] text-[var(--fm-text)] flex flex-col">
        {shellHeader}
        <main className="flex-1 max-w-lg mx-auto py-12 px-4">
          <div className={`${CLINIC_CARD} p-6 space-y-4`}>
            <ShieldAlert className="w-8 h-8 text-[var(--fm-warn)]" />
            <h1 className="font-[Fraunces,Georgia,serif] text-2xl font-semibold">
              {hi ? 'सदस्यता निष्क्रिय है' : 'Membership deactivated'}
            </h1>
            <p className="text-sm text-[var(--fm-muted)]">
              {hi
                ? 'क्लिनिक स्वामी ने आपका एक्सेस निष्क्रिय कर दिया है। पुनः सक्रिय करने के लिए उनसे संपर्क करें।'
                : 'Your Clinic membership is currently inactive. Contact the Clinic owner to restore access.'}
            </p>
            <div className="flex flex-wrap gap-2">
              {onEnterPreview && (
                <button type="button" onClick={onEnterPreview} className={CLINIC_BTN_SECONDARY}>
                  {hi ? 'डेमो प्रीव्यू खोलें' : 'Open demo preview'}
                </button>
              )}
              <button type="button" onClick={onBack} className={CLINIC_BTN_SECONDARY}>
                {hi ? 'कार्यस्थान पर लौटें' : 'Back to workspaces'}
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  // 7. Verified signed-in owner without a Clinic doc yet — Registration form
  if (!isPreviewMode && !clinic.hasClinic && !isForeignClinic && user) {
    return (
      <div className="min-h-screen bg-[var(--fm-bg)] text-[var(--fm-text)] flex flex-col">
        {shellHeader}
        <main className="flex-1 max-w-3xl mx-auto w-full px-4 py-8 space-y-4">
          <ClinicRegistrationForm
            lang={lang}
            defaultEmail={user.email}
            defaultOwnerName={user.displayName}
            onRegister={async (input) => {
              await clinic.createClinic(input);
            }}
            onRefreshExisting={clinic.retry}
          />
          {onEnterPreview && (
            <div className="text-center">
              <button type="button" onClick={onEnterPreview} className={CLINIC_BTN_SECONDARY}>
                {hi
                  ? 'डेमो प्रीव्यू खोलें (सैंपल डेटा)'
                  : 'Preview Clinic Workspace with Sample Data'}
              </button>
            </div>
          )}
        </main>
      </div>
    );
  }

  // 8. Missing foreign clinic ID
  if (!isPreviewMode && !clinic.hasClinic && isForeignClinic) {
    return (
      <div className="min-h-screen bg-[var(--fm-bg)] text-[var(--fm-text)] flex flex-col">
        {shellHeader}
        <main className="flex-1 max-w-lg mx-auto py-12 px-4">
          <div className={`${CLINIC_CARD} p-6 space-y-4`}>
            <AlertCircle className="w-8 h-8 text-[var(--fm-warn)]" />
            <h1 className="font-[Fraunces,Georgia,serif] text-2xl font-semibold">
              {hi ? 'क्लिनिक नहीं मिला' : 'Clinic not found'}
            </h1>
            <p className="text-sm text-[var(--fm-muted)]">
              {hi
                ? 'अनुरोधित क्लिनिक रिकॉर्ड उपलब्ध नहीं है या आपको आमंत्रित नहीं किया गया है।'
                : 'The requested Clinic could not be found or your account does not have access.'}
            </p>
            <div className="flex flex-wrap gap-2">
              {onEnterPreview && (
                <button type="button" onClick={onEnterPreview} className={CLINIC_BTN_SECONDARY}>
                  {hi ? 'डेमो प्रीव्यू खोलें' : 'Open demo preview'}
                </button>
              )}
              <button type="button" onClick={onBack} className={CLINIC_BTN_PRIMARY}>
                {hi ? 'कार्यस्थान पर लौटें' : 'Back to workspaces'}
              </button>
            </div>
          </div>
        </main>
      </div>
    );
  }

  const roleLabel = isPreviewMode
    ? hi
      ? 'डेमो प्रीव्यू'
      : 'Demo Preview'
    : clinic.isOwner
    ? CLINIC_ROLE_LABELS.owner[lang]
    : clinic.currentMember
    ? CLINIC_ROLE_LABELS[clinic.currentMember.role][lang]
    : '';

  // Operational navigation only — Account Profile, Staff, Settings, and Help live inside the top-bar dropdown.
  const sidebarContent = (
    <div className="flex flex-col h-full">
      {!sidebarCollapsed && (
        <div className="px-4 py-3.5 border-b border-[var(--fm-border)]">
          <p className="text-sm font-semibold text-[var(--fm-heading)] truncate">
            {clinic.clinicProfile?.name || (hi ? 'क्लिनिक' : 'Clinic')}
          </p>
          <p className="text-xs text-[var(--fm-muted)] truncate mt-0.5">
            {[clinic.clinicProfile?.city, roleLabel].filter(Boolean).join(' · ')}
          </p>
        </div>
      )}

      <nav
        aria-label={hi ? 'क्लिनिक नेविगेशन' : 'Clinic navigation'}
        className="flex-1 overflow-y-auto px-2.5 py-3 space-y-5"
      >
        {NAV_GROUPS.map((group) => (
          <div key={group.labelEn} className="space-y-1">
            {!sidebarCollapsed && (
              <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--fm-muted)]">
                {hi ? group.labelHi : group.labelEn}
              </p>
            )}
            {group.items.map(({ id, icon: Icon, en, hi: hiLabel }) => {
              const active = activeSection === id;
              const label = hi ? hiLabel : en;
              return (
                <button
                  key={id}
                  type="button"
                  title={sidebarCollapsed ? label : undefined}
                  aria-current={active ? 'page' : undefined}
                  onClick={() => navigateTo(id)}
                  className={`w-full min-h-[40px] rounded-lg text-sm font-medium flex items-center transition-colors cursor-pointer ${
                    sidebarCollapsed ? 'justify-center px-2' : 'px-2.5 gap-2.5 text-left'
                  } ${
                    active
                      ? 'bg-[var(--fm-primary-bg)] text-[var(--fm-primary-fg)]'
                      : 'text-[var(--fm-text-soft)] hover:bg-[var(--fm-surface-2)] hover:text-[var(--fm-text)]'
                  }`}
                >
                  <Icon
                    className={`w-4 h-4 shrink-0 ${
                      active ? 'text-[#D0B17B]' : 'text-[var(--fm-muted)]'
                    }`}
                  />
                  {!sidebarCollapsed && <span className="truncate">{label}</span>}
                </button>
              );
            })}
          </div>
        ))}

        {/* Assistant group */}
        <div className="space-y-1 pt-2 border-t border-[var(--fm-border)]">
          {!sidebarCollapsed && (
            <p className="px-2.5 pb-1 text-[10px] font-semibold uppercase tracking-wider text-[var(--fm-muted)]">
              {hi ? 'सहायक' : 'Assistant'}
            </p>
          )}
          <button
            type="button"
            title={sidebarCollapsed ? (hi ? 'मित्रा' : 'Mitra') : undefined}
            aria-current={activeSection === 'mitra' ? 'page' : undefined}
            onClick={() => navigateTo('mitra')}
            className={`w-full min-h-[40px] rounded-lg text-sm font-medium flex items-center transition-colors cursor-pointer ${
              sidebarCollapsed ? 'justify-center px-2' : 'px-2.5 gap-2 text-left'
            } ${
              activeSection === 'mitra'
                ? 'bg-[var(--fm-primary-bg)] text-[var(--fm-primary-fg)]'
                : 'text-[var(--fm-text-soft)] hover:bg-[var(--fm-surface-2)] hover:text-[var(--fm-text)]'
            }`}
          >
            <MitraCharacter size="xs" expression="idle" reduceMotion={reduceMotion} />
            {!sidebarCollapsed && <span className="truncate">{hi ? 'मित्रा' : 'Mitra'}</span>}
          </button>
        </div>
      </nav>

      {/* Sidebar footer: workspace switch (mobile) + desktop collapse toggle */}
      <div className="p-2.5 border-t border-[var(--fm-border)] space-y-1.5">
        <button
          type="button"
          onClick={onBack}
          title={sidebarCollapsed ? (hi ? 'सभी कार्यस्थान' : 'Switch workspace') : undefined}
          className={`md:hidden w-full min-h-[38px] inline-flex items-center rounded-lg text-xs font-medium text-[var(--fm-muted)] hover:bg-[var(--fm-surface-2)] hover:text-[var(--fm-text)] cursor-pointer ${
            sidebarCollapsed ? 'justify-center px-2' : 'gap-2 px-2.5'
          }`}
        >
          <ArrowLeft className="w-3.5 h-3.5 shrink-0" />
          {!sidebarCollapsed && <span>{hi ? 'सभी कार्यस्थान' : 'Switch workspace'}</span>}
        </button>

        <button
          type="button"
          onClick={() => setSidebarCollapsed((v) => !v)}
          aria-label={
            sidebarCollapsed
              ? hi
                ? 'साइडबार विस्तृत करें'
                : 'Expand sidebar'
              : hi
              ? 'साइडबार संकुचित करें'
              : 'Collapse sidebar'
          }
          title={
            sidebarCollapsed
              ? hi
                ? 'साइडबार विस्तृत करें'
                : 'Expand sidebar'
              : hi
              ? 'साइडबार संकुचित करें'
              : 'Collapse sidebar'
          }
          className={`hidden lg:flex w-full min-h-[36px] items-center rounded-lg text-xs font-medium text-[var(--fm-muted)] hover:bg-[var(--fm-surface-2)] hover:text-[var(--fm-text)] cursor-pointer transition-colors ${
            sidebarCollapsed ? 'justify-center px-2' : 'gap-2 px-2.5'
          }`}
        >
          {sidebarCollapsed ? (
            <PanelLeftOpen className="w-4 h-4 shrink-0" />
          ) : (
            <>
              <PanelLeftClose className="w-4 h-4 shrink-0" />
              <span className="truncate">{hi ? 'संक्षिप्त दृश्य' : 'Collapse sidebar'}</span>
            </>
          )}
        </button>
      </div>
    </div>
  );

  // 9. Active authenticated Clinic Workspace Shell
  return (
    <div className="min-h-screen bg-[var(--fm-bg)] text-[var(--fm-text)] flex flex-col">
      {shellHeader}

      <div className="flex flex-1 min-h-0 relative">
        {/* Mobile Backdrop */}
        {mobileMenuOpen && (
          <div
            className="fixed inset-0 z-30 bg-black/45 lg:hidden"
            onClick={() => setMobileMenuOpen(false)}
          />
        )}

        {/* Responsive Collapsible Left Sidebar */}
        <aside
          className={`fixed lg:sticky top-[64px] left-0 z-40 h-[calc(100vh-64px)] shrink-0 border-r border-[var(--fm-border)] bg-[var(--fm-surface)] transition-[width,transform] duration-200 ${
            sidebarCollapsed ? 'lg:w-[72px] w-[256px]' : 'w-[256px]'
          } ${mobileMenuOpen ? 'translate-x-0' : '-translate-x-full lg:translate-x-0'}`}
        >
          {sidebarContent}
        </aside>

        {/* Main Viewport — cleared bottom & right padding so persistent Mitra handle never obscures controls */}
        <main className="flex-1 min-w-0 px-4 sm:px-6 lg:px-8 py-6 sm:py-7 pb-24 md:pr-20 max-w-[1220px] mx-auto w-full">
          {isPreviewMode && demoRecoveryNotice && (
            <div
              role="status"
              className="mb-5 rounded-xl border border-[var(--fm-warn-border)] bg-[var(--fm-warn-bg)] px-4 py-3 text-xs text-[var(--fm-warn-fg)] flex items-center justify-between gap-3"
            >
              <span>{demoRecoveryNotice}</span>
              {onDismissDemoRecovery && (
                <button
                  type="button"
                  onClick={onDismissDemoRecovery}
                  className="font-semibold underline shrink-0 cursor-pointer"
                >
                  {hi ? 'बंद करें' : 'Dismiss'}
                </button>
              )}
            </div>
          )}
          {clinic.dataError && (
            <div
              role="alert"
              className="mb-5 rounded-xl border border-[var(--fm-warn)]/35 bg-[var(--fm-warn)]/10 p-3 flex items-center justify-between gap-3 text-sm text-[var(--fm-warn)]"
            >
              <span className="flex items-center gap-2">
                <AlertCircle className="w-4 h-4 shrink-0" />
                {clinic.dataError}
              </span>
              <button
                type="button"
                onClick={() => void clinic.loadClinicData(true)}
                className="text-xs font-semibold underline shrink-0 cursor-pointer"
              >
                {hi ? 'पुनः लोड करें' : 'Retry'}
              </button>
            </div>
          )}

          {clinic.dataLoading && !clinic.dataLoaded ? (
            <div className="py-16 flex flex-col items-center gap-3 text-sm text-[var(--fm-muted)]">
              <Loader2 className="w-6 h-6 animate-spin text-[var(--fm-accent)]" />
              <span>
                {hi ? 'क्लिनिक डेटा लोड हो रहा है…' : 'Loading Clinic dispensary records…'}
              </span>
            </div>
          ) : (
            <>
              {activeSection === 'dashboard' && (
                <ClinicDashboardPage
                  lang={lang}
                  clinic={clinic}
                  reduceMotion={reduceMotion}
                  onNavigate={handleDashboardNavigate}
                  onOpenMitra={() => setMitraDrawerOpen(true)}
                />
              )}
              {activeSection === 'inventory' && (
                <ClinicInventoryPage
                  lang={lang}
                  clinic={clinic}
                  launchAction={inventoryLaunch.action}
                  launchNonce={inventoryLaunch.nonce}
                />
              )}
              {activeSection === 'expiry' && (
                <ClinicExpiryPage lang={lang} clinic={clinic} />
              )}
              {activeSection === 'requirements' && (
                <ClinicRequirementsPage
                  lang={lang}
                  clinic={clinic}
                  launchCreateNonce={reqCreateNonce}
                  onCreateOrderFromReq={(req) => {
                    setPrefillOrderReq(req);
                    navigateTo('orders');
                  }}
                />
              )}
              {activeSection === 'orders' && (
                <ClinicSuppliersOrdersPage
                  lang={lang}
                  clinic={clinic}
                  prefillRequirement={prefillOrderReq}
                  onClearPrefill={() => setPrefillOrderReq(null)}
                />
              )}
              {activeSection === 'reports' && (
                <ClinicReportsPage lang={lang} clinic={clinic} />
              )}
              {activeSection === 'mitra' && (
                <ClinicMitraPage
                  lang={lang}
                  clinic={clinic}
                  reduceMotion={reduceMotion}
                  onNavigate={navigateTo}
                />
              )}
              {(activeSection === 'profile' ||
                activeSection === 'staff' ||
                activeSection === 'settings' ||
                activeSection === 'help') && (
                <ClinicAccountSection
                  mode={activeSection}
                  lang={lang}
                  themeMode={themeMode}
                  fontScale={fontScale}
                  clinic={clinic}
                  isPreviewMode={isPreviewMode}
                  onResetDemo={onResetDemo}
                  authSession={isPreviewMode ? undefined : authSession}
                  onChangeLang={onChangeLang}
                  onChangeTheme={onChangeTheme}
                  onChangeFontScale={handleFontScaleChange}
                />
              )}
            </>
          )}
        </main>
      </div>

      {/* Persistent Mitra Companion Handle & Grounded Slide-Over Panel */}
      <ClinicMitraWidget
        lang={lang}
        clinic={clinic}
        activeSection={activeSection}
        reduceMotion={reduceMotion}
        open={mitraDrawerOpen}
        onOpenChange={setMitraDrawerOpen}
        onNavigate={navigateTo}
      />
    </div>
  );
};
