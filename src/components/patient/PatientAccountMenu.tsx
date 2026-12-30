import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  ChevronDown,
  Globe,
  LogIn,
  LogOut,
  Settings,
  UserCircle2,
} from 'lucide-react';
import type { Language } from '../../types/fairmeds';

interface PatientAccountMenuProps {
  lang: Language;
  signedInLabel: string | null;
  isPreviewMode?: boolean;
  onExitPreview?: () => void;
  onBackToWorkspaces: () => void;
  onOpenSettings: (tab?: 'general' | 'alerts' | 'appearance' | 'language') => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

export const PatientAccountMenu: React.FC<PatientAccountMenuProps> = ({
  lang,
  signedInLabel,
  isPreviewMode = false,
  onExitPreview,
  onBackToWorkspaces,
  onOpenSettings,
  onSignIn,
  onSignOut,
}) => {
  const hi = lang === 'hi';
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);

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

  const initials = signedInLabel
    ? signedInLabel
        .replace(/@.*/, '')
        .split(/[\s._-]+/)
        .filter(Boolean)
        .slice(0, 2)
        .map((w) => w[0]?.toUpperCase() ?? '')
        .join('')
    : '';

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={hi ? 'खाता मेनू' : 'Account menu'}
        className="fm-focus min-h-[38px] pl-1.5 pr-2 py-1 rounded-lg border border-[#A3E4E8]/22 bg-white/8 hover:bg-[#A3E4E8]/16 text-[#F0F7F8] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer shrink-0"
      >
        <span className="w-6.5 h-6.5 rounded-md bg-[var(--fm-brass-bg)] text-[var(--fm-brass-fg)] text-[11px] font-semibold flex items-center justify-center shrink-0">
          {initials || <UserCircle2 className="w-4 h-4" />}
        </span>
        <span className="hidden md:inline max-w-[120px] truncate">
          {signedInLabel ? signedInLabel.replace(/@.*/, '') : hi ? 'अतिथि' : 'Guest'}
        </span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-[#A3E4E8] shrink-0 transition-transform ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          role="menu"
          style={{ boxShadow: 'var(--fm-shadow-popover)' }}
          className="fixed sm:absolute right-3 left-3 sm:left-auto sm:right-0 top-[4.25rem] sm:top-auto sm:mt-2 sm:w-64 bg-[var(--fm-surface-elevated)] border border-[var(--fm-border-strong)] rounded-xl overflow-hidden z-50 fm-dropdown-in"
        >
          <div className="px-4 py-3 bg-[var(--fm-sidebar-bg)] border-b border-[var(--fm-border)]">
            <p className="text-xs font-semibold text-[var(--fm-heading)] truncate">
              {signedInLabel || (hi ? 'मरीज़ खोज पोर्टल' : 'Patient Discovery')}
            </p>
            <p className="text-[11px] text-[var(--fm-muted)] mt-0.5">
              {isPreviewMode
                ? hi
                  ? 'डेमो प्रीव्यू (सैंपल डेटा)'
                  : 'Demo preview (sample data)'
                : signedInLabel
                ? hi
                  ? 'साइन इन खाता'
                  : 'Signed-in account'
                : hi
                ? 'खोज के लिए साइन इन अनिवार्य नहीं'
                : 'Optional sign-in for patients'}
            </p>
          </div>

          <div className="py-1.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onOpenSettings('appearance');
              }}
              className="w-full px-4 py-2.5 text-left text-xs font-medium text-[var(--fm-text)] hover:bg-[var(--fm-hover)] flex items-center gap-2.5 cursor-pointer"
            >
              <Settings className="w-4 h-4 text-[var(--fm-accent)] shrink-0" />
              <span>{hi ? 'सेटिंग्स' : 'Settings'}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => {
                setOpen(false);
                onOpenSettings('language');
              }}
              className="w-full px-4 py-2.5 text-left text-xs font-medium text-[var(--fm-text)] hover:bg-[var(--fm-hover)] flex items-center gap-2.5 cursor-pointer"
            >
              <Globe className="w-4 h-4 text-[var(--fm-accent)] shrink-0" />
              <span>{hi ? 'भाषा' : 'Language'}</span>
            </button>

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
              <span>{hi ? 'सभी कार्यस्थान' : 'Switch workspace'}</span>
            </button>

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
                <span>{hi ? 'प्रीव्यू बंद करें' : 'Exit preview'}</span>
              </button>
            )}
          </div>

          <div className="border-t border-[var(--fm-border)] py-1.5">
            {signedInLabel ? (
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
                <span>{hi ? 'साइन आउट' : 'Sign out'}</span>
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
                <span>{hi ? 'साइन इन (वैकल्पिक)' : 'Sign in (optional)'}</span>
              </button>
            )}
          </div>
        </div>
      )}
    </div>
  );
};
