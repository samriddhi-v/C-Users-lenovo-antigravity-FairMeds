import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Bell,
  Building2,
  ChevronDown,
  ClipboardCheck,
  HelpCircle,
  LogIn,
  LogOut,
  Settings,
  UserCircle2,
  Users,
} from 'lucide-react';
import { getText } from '../../lib/i18n';
import type { AccountModalSection } from '../../types/account';
import type { Language } from '../../types/fairmeds';

interface AccountMenuDropdownProps {
  lang: Language;
  pharmacyName: string;
  ownerName: string;
  isCloud: boolean;
  unreadCount: number;
  registrationStatus: 'draft' | 'submitted' | 'verified';
  tone?: 'light' | 'dark';
  isPreviewMode?: boolean;
  onExitPreview?: () => void;
  onBackToWorkspaces?: () => void;
  onOpenSection: (section: AccountModalSection) => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export const AccountMenuDropdown: React.FC<AccountMenuDropdownProps> = ({
  lang,
  pharmacyName,
  ownerName,
  isCloud,
  unreadCount,
  registrationStatus,
  tone = 'light',
  isPreviewMode = false,
  onExitPreview,
  onBackToWorkspaces,
  onOpenSection,
  onSignIn,
  onSignOut,
}) => {
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const txt = getText(lang);
  const isHi = lang === 'hi';

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    document.addEventListener('keydown', onKey);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      document.removeEventListener('keydown', onKey);
    };
  }, [open]);

  const handleSelect = (sec: AccountModalSection) => {
    setOpen(false);
    onOpenSection(sec);
  };

  const initials = ownerName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('');

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={isHi ? 'खाता मेनू' : 'Account menu'}
        className={`fm-focus min-h-[38px] pl-1.5 pr-2 py-1 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
          tone === 'dark'
            ? 'bg-white/8 hover:bg-[#A3E4E8]/16 border-[#A3E4E8]/22 text-[#F0F7F8]'
            : 'bg-[var(--fm-surface-2)] hover:bg-[var(--fm-hover)] border-[var(--fm-border-strong)] text-[var(--fm-text)]'
        }`}
      >
        <span
          className={`w-6.5 h-6.5 rounded-md text-[11px] font-semibold flex items-center justify-center shrink-0 ${
            tone === 'dark'
              ? 'bg-[var(--fm-brass-bg)] text-[var(--fm-brass-fg)]'
              : 'bg-[var(--fm-primary-bg)] text-[var(--fm-primary-fg)]'
          }`}
        >
          {initials || <UserCircle2 className="w-4 h-4" />}
        </span>
        <span className="hidden md:inline max-w-[120px] truncate">{ownerName}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 shrink-0 transition-transform ${open ? 'rotate-180' : ''} ${
            tone === 'dark' ? 'text-[#A3E4E8]' : 'text-[var(--fm-muted)]'
          }`}
        />
      </button>

      {open && (
        <div
          role="menu"
          style={{ boxShadow: 'var(--fm-shadow-popover)' }}
          className="fixed sm:absolute right-3 left-3 sm:left-auto sm:right-0 top-[4.25rem] sm:top-auto sm:mt-2 sm:w-64 bg-[var(--fm-surface-elevated)] border border-[var(--fm-border-strong)] rounded-xl overflow-hidden z-50 fm-dropdown-in"
        >
          <div className="px-4 py-3 bg-[var(--fm-sidebar-bg)] border-b border-[var(--fm-border)]">
            <p className="text-xs font-semibold text-[var(--fm-heading)] truncate">{pharmacyName}</p>
            <div className="flex items-center justify-between gap-2 mt-1 text-[11px]">
              <span className="text-[var(--fm-muted)] truncate">{ownerName}</span>
              <span
                className={`font-medium whitespace-nowrap ${
                  registrationStatus === 'verified'
                    ? 'text-[var(--fm-success-fg)]'
                    : 'text-[var(--fm-warn-fg)]'
                }`}
              >
                {registrationStatus === 'verified'
                  ? isHi
                    ? 'सत्यापित'
                    : 'Verified'
                  : isHi
                  ? 'सेटअप लंबित'
                  : 'Setup pending'}
              </span>
            </div>
          </div>

          <div className="py-1.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => handleSelect('registration')}
              className="w-full px-4 py-2.5 text-left text-xs font-medium text-[var(--fm-text)] hover:bg-[var(--fm-hover)] flex items-center gap-2.5 cursor-pointer"
            >
              <ClipboardCheck className="w-4 h-4 text-[var(--fm-accent)] shrink-0" />
              <span>{txt.menuRegistration}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => handleSelect('profile')}
              className="w-full px-4 py-2.5 text-left text-xs font-medium text-[var(--fm-text)] hover:bg-[var(--fm-hover)] flex items-center gap-2.5 cursor-pointer"
            >
              <Building2 className="w-4 h-4 text-[var(--fm-accent)] shrink-0" />
              <span>{txt.menuProfile}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => handleSelect('staff')}
              className="w-full px-4 py-2.5 text-left text-xs font-medium text-[var(--fm-text)] hover:bg-[var(--fm-hover)] flex items-center gap-2.5 cursor-pointer"
            >
              <Users className="w-4 h-4 text-[var(--fm-accent)] shrink-0" />
              <span>{txt.menuStaff}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => handleSelect('notifications')}
              className="w-full px-4 py-2.5 text-left text-xs font-medium text-[var(--fm-text)] hover:bg-[var(--fm-hover)] flex items-center justify-between gap-2.5 cursor-pointer"
            >
              <span className="flex items-center gap-2.5">
                <Bell className="w-4 h-4 text-[var(--fm-accent)] shrink-0" />
                <span>{txt.menuNotifications}</span>
              </span>
              {unreadCount > 0 && (
                <span className="text-[11px] font-mono font-semibold text-[var(--fm-warn-fg)] tabular-nums">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => handleSelect('settings')}
              className="w-full px-4 py-2.5 text-left text-xs font-medium text-[var(--fm-text)] hover:bg-[var(--fm-hover)] flex items-center gap-2.5 cursor-pointer"
            >
              <Settings className="w-4 h-4 text-[var(--fm-accent)] shrink-0" />
              <span>{txt.menuSettings}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => handleSelect('help')}
              className="w-full px-4 py-2.5 text-left text-xs font-medium text-[var(--fm-text)] hover:bg-[var(--fm-hover)] flex items-center gap-2.5 cursor-pointer"
            >
              <HelpCircle className="w-4 h-4 text-[var(--fm-accent)] shrink-0" />
              <span>{txt.menuHelp}</span>
            </button>

            {onBackToWorkspaces && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onBackToWorkspaces();
                }}
                className="lg:hidden w-full px-4 py-2.5 text-left text-xs font-medium text-[var(--fm-text)] hover:bg-[var(--fm-hover)] flex items-center gap-2.5 cursor-pointer"
              >
                <ArrowLeft className="w-4 h-4 text-[var(--fm-muted)] shrink-0" />
                <span>{isHi ? 'सभी कार्यस्थान' : 'Switch workspace'}</span>
              </button>
            )}

            {isPreviewMode && onExitPreview && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onExitPreview();
                }}
                className="sm:hidden w-full px-4 py-2.5 text-left text-xs font-medium text-[var(--fm-warn-fg)] hover:bg-[var(--fm-hover)] flex items-center gap-2.5 cursor-pointer"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>{isHi ? 'प्रीव्यू बंद करें' : 'Exit preview'}</span>
              </button>
            )}
          </div>

          <div className="border-t border-[var(--fm-border)] py-1.5">
            {isCloud ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onSignOut();
                }}
                className="w-full px-4 py-2.5 text-left text-xs font-medium text-[var(--fm-danger-fg)] hover:bg-[var(--fm-danger-bg)] flex items-center gap-2.5 cursor-pointer"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>{txt.signOut}</span>
              </button>
            ) : (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onSignIn();
                }}
                className="w-full px-4 py-2.5 text-left text-xs font-medium text-[var(--fm-accent)] hover:bg-[var(--fm-hover)] flex items-center gap-2.5 cursor-pointer"
              >
                <LogIn className="w-4 h-4 shrink-0" />
                <span>{txt.signInSync}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
