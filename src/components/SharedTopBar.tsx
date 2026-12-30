import React from 'react';
import { ArrowLeft, Menu, Settings, X } from 'lucide-react';
import { FairMedsLogoMark } from './BotanicalGraphics';
import { ThemeSwitcher } from './ThemeSwitcher';
import type { ThemeMode } from '../types/account';
import type { Language } from '../types/fairmeds';

export type FairMedsWorkspaceKind = 'pharmacy' | 'patient' | 'clinic';

interface SharedTopBarProps {
  workspace: FairMedsWorkspaceKind;
  lang: Language;
  themeMode: ThemeMode;
  resolvedTheme?: 'light' | 'dark';
  isPreviewMode?: boolean;
  mobileMenuOpen?: boolean;
  onToggleMobileMenu?: () => void;
  onBrandClick: () => void;
  onBackToWorkspaces: () => void;
  onExitPreview?: () => void;
  onChangeTheme: (next: ThemeMode) => void;
  onOpenSettings?: () => void;
  /** Optional workspace-supported notification popover (omitted for Patient). */
  notificationsSlot?: React.ReactNode;
  /** Workspace account/profile dropdown or sign-in/out control. */
  accountSlot?: React.ReactNode;
  /** Optional compact status text (e.g. cloud sync label) shown only on wide screens. */
  statusLabel?: string;
}

const WORKSPACE_NAMES: Record<FairMedsWorkspaceKind, { en: string; hi: string }> = {
  pharmacy: { en: 'Pharmacy', hi: 'फ़ार्मेसी' },
  patient: { en: 'Patient', hi: 'मरीज़' },
  clinic: { en: 'Clinic', hi: 'क्लिनिक' },
};

export const SharedTopBar: React.FC<SharedTopBarProps> = ({
  workspace,
  lang,
  themeMode,
  resolvedTheme,
  isPreviewMode = false,
  mobileMenuOpen = false,
  onToggleMobileMenu,
  onBrandClick,
  onBackToWorkspaces,
  onExitPreview,
  onChangeTheme,
  onOpenSettings,
  notificationsSlot,
  accountSlot,
  statusLabel,
}) => {
  const hi = lang === 'hi';
  const wsName = WORKSPACE_NAMES[workspace];

  return (
    <header className="sticky top-0 z-30 fm-glass-header text-[#F3F7F6] px-3 sm:px-5 min-h-[60px] py-2 flex items-center justify-between gap-2 sm:gap-4">
      {/* Zone 1: Mobile nav toggle + Single-line Brand mark + quiet workspace label */}
      <div className="flex items-center gap-2 sm:gap-3 min-w-0">
        {onToggleMobileMenu && (
          <button
            type="button"
            onClick={onToggleMobileMenu}
            aria-label={hi ? 'मेनू खोलें' : 'Toggle navigation menu'}
            className="fm-focus lg:hidden min-h-[38px] min-w-[38px] flex items-center justify-center rounded-lg border border-white/20 bg-white/10 hover:bg-white/18 text-[#F3F7F6] cursor-pointer shrink-0"
          >
            {mobileMenuOpen ? <X className="w-4.5 h-4.5" /> : <Menu className="w-4.5 h-4.5" />}
          </button>
        )}

        <button
          type="button"
          onClick={onBrandClick}
          className="fm-focus inline-flex items-center gap-2 text-left min-w-0 whitespace-nowrap shrink-0 cursor-pointer"
        >
          <FairMedsLogoMark className="w-7 h-7 sm:w-8 sm:h-8 shrink-0" variant="light" />
          <span className="fm-wordmark-sm text-base sm:text-[1.1875rem] text-[#F0F7F8]">
            FairMeds
          </span>
          <span
            aria-hidden="true"
            className="hidden sm:inline text-[#A3E4E8]/45 text-xs select-none"
          >
            ·
          </span>
          <span className="hidden sm:inline text-xs font-medium text-[#B8E3E8] truncate">
            {hi ? wsName.hi : wsName.en}
          </span>
        </button>

        {isPreviewMode ? (
          <span className="hidden xl:inline text-[11px] font-medium text-[#EBD6A8] whitespace-nowrap shrink-0">
            {hi ? 'डेमो प्रीव्यू' : 'Demo Preview'}
          </span>
        ) : (
          statusLabel && (
            <span className="hidden xl:inline text-[11px] font-medium text-[#BED6DB] whitespace-nowrap shrink-0">
              {statusLabel}
            </span>
          )
        )}
      </div>

      {/* Zone 2: Consistent shared utility controls across Pharmacy, Patient & Clinic */}
      <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
        {isPreviewMode && onExitPreview && (
          <button
            type="button"
            onClick={onExitPreview}
            className="fm-focus hidden sm:inline-flex items-center min-h-[36px] px-2.5 py-1 rounded-lg border border-[#EBD6A8]/45 bg-[#D4B578]/18 hover:bg-[#D4B578]/28 text-xs font-medium text-[#F3E1B9] whitespace-nowrap transition-colors cursor-pointer shrink-0"
          >
            {hi ? 'प्रीव्यू बंद करें' : 'Exit preview'}
          </button>
        )}

        <button
          type="button"
          onClick={onBackToWorkspaces}
          className="fm-focus hidden lg:inline-flex items-center gap-1.5 min-h-[36px] px-2.5 py-1 rounded-lg text-xs font-medium text-[#CEE2E6] hover:text-white hover:bg-[#A3E4E8]/12 whitespace-nowrap transition-colors cursor-pointer shrink-0"
        >
          <ArrowLeft className="w-3.5 h-3.5 text-[#A3E4E8]" />
          <span>{hi ? 'कार्यस्थान' : 'Workspaces'}</span>
        </button>

        {/* Theme toggle: segmented on desktop/tablet, single-tap icon on narrow phones */}
        <div className="hidden md:block">
          <ThemeSwitcher
            themeMode={themeMode}
            resolvedTheme={resolvedTheme}
            onChange={onChangeTheme}
            lang={lang}
            compact
            tone="dark"
          />
        </div>
        <div className="md:hidden">
          <ThemeSwitcher
            themeMode={themeMode}
            resolvedTheme={resolvedTheme}
            onChange={onChangeTheme}
            lang={lang}
            tone="dark"
            quickToggle
          />
        </div>

        {/* Workspace-supported notification feed (Pharmacy & Clinic only; omitted on Patient) */}
        {notificationsSlot}

        {/* Shared Settings trigger */}
        {onOpenSettings && (
          <button
            type="button"
            onClick={onOpenSettings}
            title={hi ? 'सेटिंग्स' : 'Settings'}
            aria-label={hi ? 'सेटिंग्स खोलें' : 'Open settings'}
            className="fm-focus min-h-[38px] min-w-[38px] px-2 sm:px-2.5 py-1.5 rounded-lg border border-[#A3E4E8]/22 bg-white/8 hover:bg-[#A3E4E8]/16 text-[#F0F7F8] text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer shrink-0"
          >
            <Settings className="w-4 h-4 text-[#A3E4E8]" />
            <span className="hidden xl:inline">{hi ? 'सेटिंग्स' : 'Settings'}</span>
          </button>
        )}

        {/* Account / Profile menu */}
        {accountSlot}
      </div>
    </header>
  );
};
