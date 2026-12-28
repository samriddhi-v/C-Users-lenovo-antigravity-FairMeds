import React, { useEffect, useRef, useState } from 'react';
import {
  ArrowLeft,
  Building2,
  ChevronDown,
  HelpCircle,
  LogOut,
  Settings,
  Users,
} from 'lucide-react';
import type { AuthSessionState } from '../../hooks/useAuthSession';
import type { UseClinicStoreResult } from '../../hooks/useClinicStore';
import type { ClinicSection } from '../../types/clinic';
import type { FontScale, ThemeMode } from '../../types/account';
import type { Language } from '../../types/fairmeds';
import { CLINIC_ROLE_LABELS } from '../../lib/clinicUtils';

interface ClinicAccountMenuProps {
  lang: Language;
  themeMode: ThemeMode;
  fontScale: FontScale;
  isPreviewMode: boolean;
  clinic: UseClinicStoreResult;
  authSession: AuthSessionState;
  onNavigate: (section: ClinicSection) => void;
  onBackToWorkspaces?: () => void;
  onExitPreview?: () => void;
  onChangeLang: (lang: Language) => void;
  onChangeTheme: (mode: ThemeMode) => void;
  onChangeFontScale: (next: FontScale) => void;
}

export const ClinicAccountMenu: React.FC<ClinicAccountMenuProps> = ({
  lang,
  isPreviewMode,
  clinic,
  authSession,
  onNavigate,
  onBackToWorkspaces,
  onExitPreview,
}) => {
  const hi = lang === 'hi';
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement | null>(null);

  const profile = clinic.clinicProfile;
  const user = isPreviewMode ? null : authSession.user;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const roleLabel = isPreviewMode
    ? hi
      ? 'डेमो प्रीव्यू'
      : 'Demo preview'
    : clinic.isOwner
    ? CLINIC_ROLE_LABELS.owner[lang]
    : clinic.currentMember
    ? CLINIC_ROLE_LABELS[clinic.currentMember.role][lang]
    : hi
    ? 'सदस्य'
    : 'Member';

  const displayName = profile?.name || (hi ? 'क्लिनिक खाता' : 'Clinic Account');
  const initials =
    displayName
      .split(/\s+/)
      .filter(Boolean)
      .slice(0, 2)
      .map((w) => w[0]?.toUpperCase() ?? '')
      .join('') || 'FC';

  const goTo = (section: ClinicSection) => {
    setOpen(false);
    onNavigate(section);
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={hi ? 'क्लिनिक खाता मेनू' : 'Clinic account menu'}
        className="fm-focus min-h-[38px] pl-1.5 pr-2 py-1 rounded-lg border border-[#A3E4E8]/22 bg-white/8 hover:bg-[#A3E4E8]/16 text-[#F0F7F8] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer shrink-0"
      >
        <span className="w-6.5 h-6.5 rounded-md bg-[var(--fm-brass-bg)] text-[var(--fm-brass-fg)] font-semibold text-[11px] flex items-center justify-center shrink-0">
          {initials}
        </span>
        <span className="hidden md:inline max-w-[120px] truncate">{displayName}</span>
        <ChevronDown
          className={`w-3.5 h-3.5 text-[#A3E4E8] transition-transform shrink-0 ${open ? 'rotate-180' : ''}`}
        />
      </button>

      {open && (
        <div
          role="menu"
          style={{ boxShadow: 'var(--fm-shadow-popover)' }}
          className="fixed sm:absolute right-3 left-3 sm:left-auto sm:right-0 top-[4.25rem] sm:top-auto sm:mt-2 sm:w-64 rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface-elevated)] text-[var(--fm-text)] overflow-hidden z-50 fm-dropdown-in"
        >
          <div className="px-4 py-3 bg-[var(--fm-sidebar-bg)] border-b border-[var(--fm-border)]">
            <p className="text-xs font-semibold text-[var(--fm-heading)] truncate">{displayName}</p>
            <p className="text-[11px] text-[var(--fm-muted)] truncate mt-0.5">
              {roleLabel}
              {user?.email ? ` · ${user.email}` : profile?.city ? ` · ${profile.city}` : ''}
            </p>
          </div>

          <div className="py-1.5">
            <button
              type="button"
              role="menuitem"
              onClick={() => goTo('profile')}
              className="w-full min-h-[40px] px-4 py-2.5 text-left text-xs font-medium text-[var(--fm-text)] hover:bg-[var(--fm-hover)] flex items-center gap-2.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--fm-accent)]"
            >
              <Building2 className="w-4 h-4 text-[var(--fm-accent)] shrink-0" />
              <span>{hi ? 'क्लिनिक प्रोफ़ाइल' : 'Clinic Profile'}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => goTo('staff')}
              className="w-full min-h-[40px] px-4 py-2.5 text-left text-xs font-medium text-[var(--fm-text)] hover:bg-[var(--fm-hover)] flex items-center gap-2.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--fm-accent)]"
            >
              <Users className="w-4 h-4 text-[var(--fm-accent)] shrink-0" />
              <span>{hi ? 'स्टाफ और एक्सेस' : 'Staff Access'}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => goTo('settings')}
              className="w-full min-h-[40px] px-4 py-2.5 text-left text-xs font-medium text-[var(--fm-text)] hover:bg-[var(--fm-hover)] flex items-center gap-2.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--fm-accent)]"
            >
              <Settings className="w-4 h-4 text-[var(--fm-accent)] shrink-0" />
              <span>{hi ? 'सेटिंग्स' : 'Settings'}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => goTo('help')}
              className="w-full min-h-[40px] px-4 py-2.5 text-left text-xs font-medium text-[var(--fm-text)] hover:bg-[var(--fm-hover)] flex items-center gap-2.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--fm-accent)]"
            >
              <HelpCircle className="w-4 h-4 text-[var(--fm-accent)] shrink-0" />
              <span>{hi ? 'सहायता व सुरक्षा' : 'Help & Support'}</span>
            </button>

            {onBackToWorkspaces && (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onBackToWorkspaces();
                }}
                className="lg:hidden w-full min-h-[40px] px-4 py-2.5 text-left text-xs font-medium text-[var(--fm-text)] hover:bg-[var(--fm-hover)] flex items-center gap-2.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--fm-accent)]"
              >
                <ArrowLeft className="w-4 h-4 text-[var(--fm-muted)] shrink-0" />
                <span>{hi ? 'सभी कार्यस्थान' : 'Switch workspace'}</span>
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
                className="sm:hidden w-full min-h-[40px] px-4 py-2.5 text-left text-xs font-medium text-[var(--fm-warn-fg)] hover:bg-[var(--fm-hover)] flex items-center gap-2.5 cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--fm-accent)]"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>{hi ? 'प्रीव्यू बंद करें' : 'Exit preview'}</span>
              </button>
            )}
          </div>

          {user && !isPreviewMode && (
            <div className="border-t border-[var(--fm-border)] py-1.5">
              <button
                type="button"
                role="menuitem"
                disabled={authSession.signingOut}
                onClick={() => {
                  setOpen(false);
                  void authSession.signOutUser();
                }}
                className="w-full min-h-[40px] px-4 py-2.5 text-left text-xs font-medium text-[var(--fm-danger-fg)] hover:bg-[var(--fm-danger-bg)] flex items-center gap-2.5 cursor-pointer disabled:opacity-60 focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-inset focus-visible:ring-[var(--fm-accent)]"
              >
                <LogOut className="w-4 h-4 shrink-0" />
                <span>{hi ? 'साइन आउट' : 'Sign out'}</span>
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
