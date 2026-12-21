import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  Building2,
  CalendarClock,
  ChevronDown,
  ClipboardList,
  Globe,
  HelpCircle,
  LogOut,
  Settings,
  SlidersHorizontal,
  Truck,
  Users,
  X,
} from 'lucide-react';
import { FontScaleControl } from '../FontScaleControl';
import { ThemeSwitcher } from '../ThemeSwitcher';
import type { AuthSessionState } from '../../hooks/useAuthSession';
import type { UseClinicStoreResult } from '../../hooks/useClinicStore';
import type { ClinicSection } from '../../types/clinic';
import type { FontScale, ThemeMode } from '../../types/account';
import type { Language } from '../../types/fairmeds';
import {
  CLINIC_ROLE_LABELS,
  classifyBatchExpiry,
  daysUntilDate,
  isMedicineLowStock,
  isMedicineOutOfStock,
} from '../../lib/clinicUtils';

interface ClinicAccountMenuProps {
  lang: Language;
  themeMode: ThemeMode;
  fontScale: FontScale;
  isPreviewMode: boolean;
  clinic: UseClinicStoreResult;
  authSession: AuthSessionState;
  onNavigate: (section: ClinicSection) => void;
  onChangeLang: (lang: Language) => void;
  onChangeTheme: (mode: ThemeMode) => void;
  onChangeFontScale: (next: FontScale) => void;
}

interface ClinicAlertItem {
  id: string;
  title: string;
  detail: string;
  section: ClinicSection;
  tone: 'danger' | 'warn' | 'accent';
  kind: 'expired' | 'expiring' | 'out' | 'low' | 'req' | 'order';
}

export const ClinicAccountMenu: React.FC<ClinicAccountMenuProps> = ({
  lang,
  themeMode,
  fontScale,
  isPreviewMode,
  clinic,
  authSession,
  onNavigate,
  onChangeLang,
  onChangeTheme,
  onChangeFontScale,
}) => {
  const hi = lang === 'hi';
  const [open, setOpen] = useState(false);
  const [view, setView] = useState<'menu' | 'notifications' | 'display'>('menu');
  const rootRef = useRef<HTMLDivElement | null>(null);

  const profile = clinic.clinicProfile;
  const user = isPreviewMode ? null : authSession.user;

  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (rootRef.current && !rootRef.current.contains(e.target as Node)) {
        setOpen(false);
        setView('menu');
      }
    };
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') {
        setOpen(false);
        setView('menu');
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    window.addEventListener('keydown', onKeyDown);
    return () => {
      document.removeEventListener('mousedown', onPointerDown);
      window.removeEventListener('keydown', onKeyDown);
    };
  }, [open]);

  const alerts = useMemo<ClinicAlertItem[]>(() => {
    if (!profile) return [];
    const items: ClinicAlertItem[] = [];
    const expiryWindow = profile.expiryAlertDays || 90;
    const lowThreshold = profile.lowStockDefault || 10;

    for (const b of clinic.batches) {
      const bucket = classifyBatchExpiry(b, expiryWindow);
      if (bucket === 'expired') {
        items.push({
          id: `exp_${b.id}`,
          title: `${b.brandName} · ${hi ? 'समाप्त बैच' : 'Expired batch'}`,
          detail: `Batch ${b.batchNumber} · ${b.quantity} units (${b.expiryDate})`,
          section: 'expiry',
          tone: 'danger',
          kind: 'expired',
        });
      } else if (bucket === 'expiring_soon') {
        const d = daysUntilDate(b.expiryDate);
        items.push({
          id: `expsoon_${b.id}`,
          title: `${b.brandName} · ${hi ? `${d} दिन में समाप्त` : `Expiring in ${d}d`}`,
          detail: `Batch ${b.batchNumber} · ${b.quantity} units (${b.expiryDate})`,
          section: 'expiry',
          tone: 'warn',
          kind: 'expiring',
        });
      }
    }

    for (const m of clinic.medicines) {
      if (isMedicineOutOfStock(m)) {
        items.push({
          id: `out_${m.id}`,
          title: `${m.brandName} · ${hi ? 'स्टॉक समाप्त' : 'Out of stock'}`,
          detail: hi ? '0 यूनिट उपलब्ध' : '0 units available',
          section: 'inventory',
          tone: 'danger',
          kind: 'out',
        });
      } else if (isMedicineLowStock(m, lowThreshold)) {
        items.push({
          id: `low_${m.id}`,
          title: `${m.brandName} · ${hi ? 'कम स्टॉक' : 'Low stock'}`,
          detail: hi
            ? `${m.currentQty} उपलब्ध (न्यूनतम ${m.minParLevel || lowThreshold})`
            : `${m.currentQty} available (par ${m.minParLevel || lowThreshold})`,
          section: 'inventory',
          tone: 'warn',
          kind: 'low',
        });
      }
    }

    for (const o of clinic.supplierOrders) {
      if (o.status === 'disputed') {
        items.push({
          id: `ord_${o.id}`,
          title: `${o.orderNumber} · ${hi ? 'ऑर्डर विवादित' : 'Order disputed'}`,
          detail: o.supplierName,
          section: 'orders',
          tone: 'danger',
          kind: 'order',
        });
      }
    }

    for (const r of clinic.requirements) {
      if (r.urgency === 'urgent' && ['draft', 'submitted', 'approved'].includes(r.status)) {
        items.push({
          id: `req_${r.id}`,
          title: `${r.medicineName} · ${hi ? 'अत्यावश्यक माँग' : 'Urgent requirement'}`,
          detail: `${r.department} · ${r.requestedQty} requested`,
          section: 'requirements',
          tone: 'accent',
          kind: 'req',
        });
      }
    }

    return items;
  }, [profile, clinic.batches, clinic.medicines, clinic.supplierOrders, clinic.requirements, hi]);

  const roleLabel = isPreviewMode
    ? hi
      ? 'डेमो प्रीव्यू'
      : 'Demo Preview'
    : clinic.isOwner
    ? CLINIC_ROLE_LABELS.owner[lang]
    : clinic.currentMember
    ? CLINIC_ROLE_LABELS[clinic.currentMember.role][lang]
    : hi
    ? 'सदस्य'
    : 'Member';

  const displayName = profile?.name || (hi ? 'क्लिनिक खाता' : 'Clinic Account');
  const initials = displayName
    .split(/\s+/)
    .filter(Boolean)
    .slice(0, 2)
    .map((w) => w[0]?.toUpperCase() ?? '')
    .join('') || 'FC';

  const goTo = (section: ClinicSection) => {
    setOpen(false);
    setView('menu');
    onNavigate(section);
  };

  const renderAlertIcon = (kind: ClinicAlertItem['kind']) => {
    if (kind === 'expired' || kind === 'expiring') return <CalendarClock className="w-4 h-4 shrink-0" />;
    if (kind === 'order') return <Truck className="w-4 h-4 shrink-0" />;
    if (kind === 'req') return <ClipboardList className="w-4 h-4 shrink-0" />;
    return <AlertTriangle className="w-4 h-4 shrink-0" />;
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => {
          setOpen((v) => !v);
          setView('menu');
        }}
        aria-expanded={open}
        aria-haspopup="menu"
        aria-label={hi ? 'खाता और सेटिंग्स मेनू' : 'Account and settings menu'}
        className="inline-flex items-center gap-2 min-h-[40px] pl-1.5 pr-2.5 py-1 rounded-lg border border-white/25 bg-white/10 hover:bg-white/18 text-[#FFFCF6] transition-colors cursor-pointer"
      >
        <span className="relative w-7 h-7 rounded-md bg-[#D0B17B] text-[#244536] font-semibold text-xs flex items-center justify-center shrink-0">
          {initials}
          {alerts.length > 0 && (
            <span
              className="absolute -top-1 -right-1 min-w-[16px] h-4 px-1 rounded-full bg-[#9E2A2B] text-[#FFFCF6] text-[10px] font-semibold flex items-center justify-center tabular-nums"
              aria-hidden="true"
            >
              {alerts.length > 9 ? '9+' : alerts.length}
            </span>
          )}
        </span>
        <span className="hidden sm:flex flex-col items-start min-w-0 leading-tight max-w-[140px]">
          <span className="text-xs font-semibold truncate w-full text-left">{displayName}</span>
          <span className="text-[10px] text-[#E4EBE4] truncate w-full text-left">{roleLabel}</span>
        </span>
        <ChevronDown className={`w-3.5 h-3.5 text-[#E4EBE4] transition-transform shrink-0 ${open ? 'rotate-180' : ''}`} />
      </button>

      {open && (
        <div
          role="menu"
          className="fixed sm:absolute right-3 sm:right-0 left-3 sm:left-auto top-[68px] sm:top-[calc(100%+8px)] sm:w-[320px] max-h-[calc(100vh-84px)] overflow-y-auto rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] text-[var(--fm-text)] shadow-[0_18px_40px_-14px_rgba(24,48,37,0.34)] z-50 fm-enter"
        >
          {/* Identity Header */}
          <div className="px-4 py-3.5 bg-[var(--fm-surface-2)]/65 border-b border-[var(--fm-border)] flex items-start justify-between gap-2">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--fm-heading)] truncate">{displayName}</p>
              <p className="text-xs text-[var(--fm-muted)] truncate mt-0.5">
                {roleLabel}
                {user?.email ? ` · ${user.email}` : profile?.city ? ` · ${profile.city}` : ''}
              </p>
            </div>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                setView('menu');
              }}
              aria-label={hi ? 'बंद करें' : 'Close menu'}
              className="p-1 rounded-md text-[var(--fm-muted)] hover:bg-[var(--fm-hover)] hover:text-[var(--fm-text)] cursor-pointer sm:hidden"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          {view === 'menu' && (
            <div className="p-2 space-y-0.5">
              <button
                type="button"
                role="menuitem"
                onClick={() => goTo('profile')}
                className="w-full min-h-[40px] px-3 py-2 rounded-lg text-left text-sm text-[var(--fm-text)] hover:bg-[var(--fm-surface-2)] flex items-center gap-2.5 cursor-pointer"
              >
                <Building2 className="w-4 h-4 text-[var(--fm-muted)] shrink-0" />
                <span>{hi ? 'क्लिनिक प्रोफ़ाइल' : 'Clinic Profile'}</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => goTo('staff')}
                className="w-full min-h-[40px] px-3 py-2 rounded-lg text-left text-sm text-[var(--fm-text)] hover:bg-[var(--fm-surface-2)] flex items-center gap-2.5 cursor-pointer"
              >
                <Users className="w-4 h-4 text-[var(--fm-muted)] shrink-0" />
                <span>{hi ? 'स्टाफ और एक्सेस' : 'Staff Access'}</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => setView('notifications')}
                className="w-full min-h-[40px] px-3 py-2 rounded-lg text-left text-sm text-[var(--fm-text)] hover:bg-[var(--fm-surface-2)] flex items-center justify-between gap-2.5 cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <Bell className="w-4 h-4 text-[var(--fm-muted)] shrink-0" />
                  <span>{hi ? 'सूचनाएँ' : 'Notifications'}</span>
                </span>
                <span className="text-xs font-mono tabular-nums text-[var(--fm-muted)]">
                  {alerts.length}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => setView('display')}
                className="w-full min-h-[40px] px-3 py-2 rounded-lg text-left text-sm text-[var(--fm-text)] hover:bg-[var(--fm-surface-2)] flex items-center justify-between gap-2.5 cursor-pointer"
              >
                <span className="flex items-center gap-2.5">
                  <SlidersHorizontal className="w-4 h-4 text-[var(--fm-muted)] shrink-0" />
                  <span>{hi ? 'डिस्प्ले सेटिंग्स' : 'Display Settings'}</span>
                </span>
                <span className="text-[11px] font-mono text-[var(--fm-muted)] tabular-nums">
                  {fontScale === 'smaller' ? '16px' : fontScale === 'larger' ? '20px' : '18px'}
                </span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => goTo('settings')}
                className="w-full min-h-[40px] px-3 py-2 rounded-lg text-left text-sm text-[var(--fm-text)] hover:bg-[var(--fm-surface-2)] flex items-center gap-2.5 cursor-pointer"
              >
                <Settings className="w-4 h-4 text-[var(--fm-muted)] shrink-0" />
                <span>{hi ? 'अलर्ट और क्लिनिक सेटिंग्स' : 'Alert & Clinic Settings'}</span>
              </button>

              <button
                type="button"
                role="menuitem"
                onClick={() => goTo('help')}
                className="w-full min-h-[40px] px-3 py-2 rounded-lg text-left text-sm text-[var(--fm-text)] hover:bg-[var(--fm-surface-2)] flex items-center gap-2.5 cursor-pointer"
              >
                <HelpCircle className="w-4 h-4 text-[var(--fm-muted)] shrink-0" />
                <span>{hi ? 'सहायता व सुरक्षा' : 'Help & Support'}</span>
              </button>

              {user && !isPreviewMode && (
                <div className="pt-1.5 mt-1.5 border-t border-[var(--fm-border)]">
                  <button
                    type="button"
                    role="menuitem"
                    disabled={authSession.signingOut}
                    onClick={() => {
                      setOpen(false);
                      void authSession.signOutUser();
                    }}
                    className="w-full min-h-[40px] px-3 py-2 rounded-lg text-left text-sm font-medium text-[var(--fm-danger)] hover:bg-[var(--fm-danger)]/10 flex items-center gap-2.5 cursor-pointer disabled:opacity-60"
                  >
                    <LogOut className="w-4 h-4 shrink-0" />
                    <span>{hi ? 'साइन आउट' : 'Sign out'}</span>
                  </button>
                </div>
              )}
            </div>
          )}

          {view === 'notifications' && (
            <div className="p-3 space-y-2.5">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setView('menu')}
                  className="text-xs font-medium text-[var(--fm-accent)] hover:underline cursor-pointer"
                >
                  ← {hi ? 'वापस' : 'Back'}
                </button>
                <span className="text-xs text-[var(--fm-muted)] tabular-nums">
                  {alerts.length} {hi ? 'अलर्ट' : 'active'}
                </span>
              </div>

              {alerts.length === 0 ? (
                <p className="py-6 text-center text-xs text-[var(--fm-muted)]">
                  {hi ? 'अभी कोई तात्कालिक अलर्ट नहीं है।' : 'No active stock, expiry, or order alerts right now.'}
                </p>
              ) : (
                <ul className="divide-y divide-[var(--fm-border)] max-h-[300px] overflow-y-auto">
                  {alerts.slice(0, 12).map((a) => (
                    <li key={a.id}>
                      <button
                        type="button"
                        onClick={() => goTo(a.section)}
                        className="w-full py-2.5 text-left flex items-start gap-2.5 hover:bg-[var(--fm-surface-2)]/60 rounded-lg px-2 transition-colors cursor-pointer"
                      >
                        <span
                          className={`mt-0.5 ${
                            a.tone === 'danger'
                              ? 'text-[var(--fm-danger)]'
                              : a.tone === 'warn'
                              ? 'text-[var(--fm-warn)]'
                              : 'text-[var(--fm-accent)]'
                          }`}
                        >
                          {renderAlertIcon(a.kind)}
                        </span>
                        <span className="min-w-0 flex-1">
                          <span className="block text-xs font-medium text-[var(--fm-text)] truncate">
                            {a.title}
                          </span>
                          <span className="block text-[11px] text-[var(--fm-muted)] truncate tabular-nums">
                            {a.detail}
                          </span>
                        </span>
                        <ArrowRight className="w-3.5 h-3.5 text-[var(--fm-muted)] shrink-0 mt-1" />
                      </button>
                    </li>
                  ))}
                </ul>
              )}
            </div>
          )}

          {view === 'display' && (
            <div className="p-4 space-y-4">
              <div className="flex items-center justify-between">
                <button
                  type="button"
                  onClick={() => setView('menu')}
                  className="text-xs font-medium text-[var(--fm-accent)] hover:underline cursor-pointer"
                >
                  ← {hi ? 'वापस' : 'Back'}
                </button>
                <span className="text-xs font-medium text-[var(--fm-text-soft)]">
                  {hi ? 'डिस्प्ले सेटिंग्स' : 'Display Settings'}
                </span>
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-[var(--fm-text-soft)]">
                  {hi ? 'थीम' : 'Theme'}
                </p>
                <ThemeSwitcher themeMode={themeMode} onChange={onChangeTheme} lang={lang} />
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-[var(--fm-text-soft)]">
                  {hi ? 'फ़ॉन्ट आकार' : 'Font size'}
                </p>
                <FontScaleControl fontScale={fontScale} onChange={onChangeFontScale} lang={lang} />
              </div>

              <div className="space-y-2">
                <p className="text-xs font-medium text-[var(--fm-text-soft)]">
                  {hi ? 'भाषा' : 'Language'}
                </p>
                <div className="inline-flex items-center gap-1 p-1 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)]">
                  {(['en', 'hi'] as const).map((code) => (
                    <button
                      key={code}
                      type="button"
                      onClick={() => onChangeLang(code)}
                      className={`min-h-[34px] px-3 py-1 rounded-md text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer transition-colors ${
                        lang === code
                          ? 'bg-[var(--fm-primary-bg)] text-[var(--fm-primary-fg)]'
                          : 'text-[var(--fm-text)] hover:bg-[var(--fm-hover)]'
                      }`}
                    >
                      <Globe className="w-3.5 h-3.5" />
                      {code === 'en' ? 'English' : 'हिन्दी'}
                    </button>
                  ))}
                </div>
              </div>

              <button
                type="button"
                onClick={() => goTo('settings')}
                className="w-full pt-2.5 border-t border-[var(--fm-border)] text-left text-xs font-medium text-[var(--fm-accent)] hover:underline flex items-center justify-between cursor-pointer"
              >
                <span>{hi ? 'अलर्ट और सभी सेटिंग्स खोलें' : 'Open alert & threshold settings'}</span>
                <ArrowRight className="w-3.5 h-3.5" />
              </button>
            </div>
          )}
        </div>
      )}
    </div>
  );
};
