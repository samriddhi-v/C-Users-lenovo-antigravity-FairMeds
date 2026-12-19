import React, { useEffect, useRef, useState } from 'react';
import {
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

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-haspopup="menu"
        className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-2 whitespace-nowrap transition-colors ${
          tone === 'dark'
            ? 'bg-[#FFFCF6]/10 hover:bg-[#FFFCF6]/18 border-[#FFFCF6]/20 text-[#FFFCF6]'
            : 'bg-[#F3EDE2] hover:bg-[#EAE3D7] border-[#CFC6B6] text-[#30342F]'
        }`}
      >
        <UserCircle2 className={`w-4 h-4 ${tone === 'dark' ? 'text-[#F5DFB0]' : 'text-[#315B4B]'}`} />
        <span className="hidden md:inline max-w-[140px] truncate">{ownerName}</span>
        <ChevronDown className={`w-3.5 h-3.5 ${tone === 'dark' ? 'text-[#DCE4D8]' : 'text-[#5A6056]'}`} />
      </button>

      {open && (
        <div
          role="menu"
          className="absolute right-0 mt-2 w-64 bg-[#FFFCF6] border border-[#CFC6B6] rounded-lg shadow-lg overflow-hidden z-50"
        >
          <div className="px-4 py-3 bg-[#F3EDE2] border-b border-[#DDD5C7]">
            <p className="text-xs font-semibold text-[#30342F] truncate">{pharmacyName}</p>
            <div className="flex items-center justify-between mt-1">
              <span className="text-[0.6875rem] text-[#5A6056] truncate">{ownerName}</span>
              <span
                className={`text-[0.625rem] font-medium px-2 py-0.5 rounded-full border ${
                  registrationStatus === 'verified'
                    ? 'bg-[#A7B5A0]/25 border-[#A7B5A0] text-[#315B4B]'
                    : 'bg-[#D0B17B]/20 border-[#D0B17B] text-[#7A5B22]'
                }`}
              >
                {registrationStatus === 'verified'
                  ? isHi
                    ? 'सत्यापित'
                    : 'Verified'
                  : isHi
                  ? 'सेटअप लंबित'
                  : 'Setup Pending'}
              </span>
            </div>
          </div>

          <div className="py-1.5 text-sm">
            <button
              type="button"
              role="menuitem"
              onClick={() => handleSelect('registration')}
              className="w-full px-4 py-2.5 text-left text-xs font-medium text-[#30342F] hover:bg-[#F3EDE2] flex items-center gap-2.5"
            >
              <ClipboardCheck className="w-4 h-4 text-[#315B4B] shrink-0" />
              <span>{txt.menuRegistration}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => handleSelect('profile')}
              className="w-full px-4 py-2.5 text-left text-xs font-medium text-[#30342F] hover:bg-[#F3EDE2] flex items-center gap-2.5"
            >
              <Building2 className="w-4 h-4 text-[#315B4B] shrink-0" />
              <span>{txt.menuProfile}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => handleSelect('staff')}
              className="w-full px-4 py-2.5 text-left text-xs font-medium text-[#30342F] hover:bg-[#F3EDE2] flex items-center gap-2.5"
            >
              <Users className="w-4 h-4 text-[#315B4B] shrink-0" />
              <span>{txt.menuStaff}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => handleSelect('notifications')}
              className="w-full px-4 py-2.5 text-left text-xs font-medium text-[#30342F] hover:bg-[#F3EDE2] flex items-center justify-between gap-2.5"
            >
              <span className="flex items-center gap-2.5">
                <Bell className="w-4 h-4 text-[#315B4B] shrink-0" />
                <span>{txt.menuNotifications}</span>
              </span>
              {unreadCount > 0 && (
                <span className="text-[0.6875rem] font-mono px-1.5 py-0.5 rounded bg-[#B96F58]/15 text-[#854532]">
                  {unreadCount}
                </span>
              )}
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => handleSelect('settings')}
              className="w-full px-4 py-2.5 text-left text-xs font-medium text-[#30342F] hover:bg-[#F3EDE2] flex items-center gap-2.5"
            >
              <Settings className="w-4 h-4 text-[#315B4B] shrink-0" />
              <span>{txt.menuSettings}</span>
            </button>

            <button
              type="button"
              role="menuitem"
              onClick={() => handleSelect('help')}
              className="w-full px-4 py-2.5 text-left text-xs font-medium text-[#30342F] hover:bg-[#F3EDE2] flex items-center gap-2.5"
            >
              <HelpCircle className="w-4 h-4 text-[#315B4B] shrink-0" />
              <span>{txt.menuHelp}</span>
            </button>
          </div>

          <div className="border-t border-[#EAE3D7] py-1.5">
            {isCloud ? (
              <button
                type="button"
                role="menuitem"
                onClick={() => {
                  setOpen(false);
                  onSignOut();
                }}
                className="w-full px-4 py-2.5 text-left text-xs font-medium text-[#854532] hover:bg-[#F3EDE2] flex items-center gap-2.5"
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
                className="w-full px-4 py-2.5 text-left text-xs font-medium text-[#315B4B] hover:bg-[#F3EDE2] flex items-center gap-2.5"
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
