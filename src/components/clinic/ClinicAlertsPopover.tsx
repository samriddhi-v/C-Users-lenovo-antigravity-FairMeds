import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Bell,
  CalendarClock,
  ClipboardList,
  Truck,
  X,
} from 'lucide-react';
import type { UseClinicStoreResult } from '../../hooks/useClinicStore';
import type { ClinicSection } from '../../types/clinic';
import type { Language } from '../../types/fairmeds';
import {
  classifyBatchExpiry,
  daysUntilDate,
  isMedicineLowStock,
  isMedicineOutOfStock,
} from '../../lib/clinicUtils';

interface ClinicAlertsPopoverProps {
  lang: Language;
  clinic: UseClinicStoreResult;
  onNavigate: (section: ClinicSection) => void;
  onOpenSettings: () => void;
}

interface ClinicAlertItem {
  id: string;
  title: string;
  detail: string;
  section: ClinicSection;
  tone: 'danger' | 'warn' | 'accent';
  kind: 'expired' | 'expiring' | 'out' | 'low' | 'req' | 'order';
}

export const ClinicAlertsPopover: React.FC<ClinicAlertsPopoverProps> = ({
  lang,
  clinic,
  onNavigate,
  onOpenSettings,
}) => {
  const hi = lang === 'hi';
  const [open, setOpen] = useState(false);
  const rootRef = useRef<HTMLDivElement>(null);
  const profile = clinic.clinicProfile;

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

  const alertsEnabled = Boolean(profile?.notificationsEnabled);

  const alerts = useMemo<ClinicAlertItem[]>(() => {
    if (!profile || !alertsEnabled) return [];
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
  }, [profile, alertsEnabled, clinic.batches, clinic.medicines, clinic.supplierOrders, clinic.requirements, hi]);

  const renderIcon = (kind: ClinicAlertItem['kind']) => {
    if (kind === 'expired' || kind === 'expiring') return <CalendarClock className="w-4 h-4 shrink-0" />;
    if (kind === 'order') return <Truck className="w-4 h-4 shrink-0" />;
    if (kind === 'req') return <ClipboardList className="w-4 h-4 shrink-0" />;
    return <AlertTriangle className="w-4 h-4 shrink-0" />;
  };

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={hi ? 'क्लिनिक अलर्ट' : 'Clinic alerts'}
        aria-expanded={open}
        aria-haspopup="dialog"
        title={hi ? 'अलर्ट' : 'Alerts'}
        className="fm-bell-btn fm-focus relative min-h-[38px] min-w-[38px] px-2 sm:px-2.5 py-1.5 rounded-lg border border-[#A3E4E8]/22 bg-white/8 hover:bg-[#A3E4E8]/16 text-[#F0F7F8] text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer shrink-0"
      >
        <Bell className="w-4 h-4 text-[#A3E4E8] shrink-0" />
        {alerts.length > 0 && (
          <span className="fm-bell-count px-1.5 py-0.5 rounded-full text-[10px] leading-none font-mono font-semibold bg-[var(--fm-danger-dot)] text-white tabular-nums">
            {alerts.length > 9 ? '9+' : alerts.length}
          </span>
        )}
      </button>

      {open && (
        <div
          style={{ boxShadow: 'var(--fm-shadow-popover)' }}
          className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-[4.25rem] sm:top-auto sm:mt-2 sm:w-[23rem] sm:max-w-[calc(100vw-2rem)] bg-[var(--fm-surface-elevated)] border border-[var(--fm-border-strong)] rounded-xl z-50 overflow-hidden fm-dropdown-in"
        >
          <div className="px-4 py-3 bg-[var(--fm-sidebar-bg)] border-b border-[var(--fm-border)] flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[var(--fm-heading)]">
                {hi ? 'क्लिनिक अलर्ट' : 'Clinic Alerts'}
              </h3>
              <p className="text-[11px] text-[var(--fm-muted)] tabular-nums">
                {!alertsEnabled
                  ? hi
                    ? 'सेटिंग्स में अलर्ट बंद हैं'
                    : 'Alerts paused in Settings'
                  : alerts.length > 0
                  ? hi
                    ? `${alerts.length} सक्रिय अलर्ट`
                    : `${alerts.length} active alert(s)`
                  : hi
                  ? 'अभी कोई तात्कालिक अलर्ट नहीं'
                  : 'All clear right now'}
              </p>
            </div>
            <button
              type="button"
              onClick={() => setOpen(false)}
              aria-label={hi ? 'अलर्ट बंद करें' : 'Close alerts'}
              className="min-h-[32px] min-w-[32px] inline-flex items-center justify-center rounded-md text-[var(--fm-text-soft)] hover:text-[var(--fm-heading)] hover:bg-[var(--fm-hover)] cursor-pointer transition-colors"
            >
              <X className="w-4 h-4" />
            </button>
          </div>

          <div className="max-h-[340px] overflow-y-auto divide-y divide-[var(--fm-border-soft)]">
            {!alertsEnabled ? (
              <div className="px-4 py-8 text-center text-xs text-[var(--fm-text-soft)]">
                {hi
                  ? 'स्टॉक और एक्सपायरी अलर्ट देखने के लिए सेटिंग्स में उन्हें सक्षम करें।'
                  : 'Enable Clinic stock & expiry alerts in Settings to see live reminders here.'}
              </div>
            ) : alerts.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-[var(--fm-text-soft)]">
                {hi ? 'अभी कोई तात्कालिक अलर्ट नहीं है।' : 'No active stock, expiry, or order alerts right now.'}
              </div>
            ) : (
              <>
                {alerts.slice(0, 10).map((a) => (
                  <button
                    key={a.id}
                    type="button"
                    onClick={() => {
                      setOpen(false);
                      onNavigate(a.section);
                    }}
                    className="w-full px-4 py-3 text-left flex items-start gap-2.5 hover:bg-[var(--fm-hover)] transition-colors cursor-pointer"
                  >
                    <span
                      className={`mt-0.5 ${
                        a.tone === 'danger'
                          ? 'text-[var(--fm-danger-fg)]'
                          : a.tone === 'warn'
                          ? 'text-[var(--fm-warn-fg)]'
                          : 'text-[var(--fm-accent)]'
                      }`}
                    >
                      {renderIcon(a.kind)}
                    </span>
                    <span className="min-w-0 flex-1">
                      <span className="block text-xs font-semibold text-[var(--fm-heading)] truncate">
                        {a.title}
                      </span>
                      <span className="block text-[11px] text-[var(--fm-text-soft)] truncate tabular-nums mt-0.5">
                        {a.detail}
                      </span>
                    </span>
                    <ArrowRight className="w-3.5 h-3.5 text-[var(--fm-text-soft)] shrink-0 mt-1" />
                  </button>
                ))}
                {alerts.length > 10 && (
                  <div className="px-4 py-2.5 bg-[var(--fm-warn-bg)] text-[var(--fm-warn-fg)] text-[11px] font-medium tabular-nums">
                    {hi
                      ? `${alerts.length} सक्रिय अलर्ट में से पहले 10 दिखाए गए हैं। शेष ${alerts.length - 10} देखने के लिए इन्वेंटरी, एक्सपायरी, माँग या ऑर्डर अनुभाग खोलें।`
                      : `Showing first 10 of ${alerts.length} active alerts. Open Inventory, Expiry, Requirements, or Orders to review the remaining ${alerts.length - 10}.`}
                  </div>
                )}
              </>
            )}
          </div>

          <div className="px-4 py-2.5 bg-[var(--fm-sidebar-bg)] border-t border-[var(--fm-border)] flex items-center justify-between gap-2">
            <span className="text-[11px] text-[var(--fm-muted)]">
              {hi ? 'लाइव इन्वेंटरी से गणना' : 'Computed from live stock'}
            </span>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onOpenSettings();
              }}
              className="text-xs font-semibold text-[var(--fm-accent)] hover:underline cursor-pointer"
            >
              {hi ? 'अलर्ट सेटिंग्स →' : 'Alert settings →'}
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
