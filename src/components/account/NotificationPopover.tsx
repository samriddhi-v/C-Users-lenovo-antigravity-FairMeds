import React, { useEffect, useRef, useState } from 'react';
import { Bell, CheckCheck, ChevronRight, X } from 'lucide-react';
import { getText } from '../../lib/i18n';
import type {
  NotificationCategory,
  NotificationDestination,
  NotificationItem,
} from '../../types/account';
import type { Language } from '../../types/fairmeds';

interface NotificationPopoverProps {
  lang: Language;
  notifications: NotificationItem[];
  unreadCount: number;
  tone?: 'light' | 'dark';
  onMarkAsRead: (id: string) => void;
  onMarkAllAsRead: () => void;
  onNavigateDestination: (dest: NotificationDestination) => void;
  onViewAll: () => void;
}

export const NotificationPopover: React.FC<NotificationPopoverProps> = ({
  lang,
  notifications,
  unreadCount,
  tone = 'light',
  onMarkAsRead,
  onMarkAllAsRead,
  onNavigateDestination,
  onViewAll,
}) => {
  const [open, setOpen] = useState(false);
  const [category, setCategory] = useState<'all' | NotificationCategory>('all');
  const rootRef = useRef<HTMLDivElement>(null);
  const txt = getText(lang);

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

  const filtered =
    category === 'all'
      ? notifications
      : notifications.filter((n) => n.category === category);

  const categories: Array<{ id: 'all' | NotificationCategory; label: string }> = [
    { id: 'all', label: txt.catAll },
    { id: 'stock', label: txt.catStock },
    { id: 'inventory', label: txt.catInventory },
    { id: 'suppliers', label: txt.catSuppliers },
    { id: 'account', label: txt.catAccount },
  ];

  return (
    <div ref={rootRef} className="relative">
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-label={txt.notifications}
        aria-expanded={open}
        title={txt.notifications}
        className={`fm-focus relative min-h-[38px] min-w-[38px] px-2 sm:px-2.5 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center justify-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer shrink-0 ${
          tone === 'dark'
            ? 'bg-white/8 hover:bg-[#A3E4E8]/16 border-[#A3E4E8]/22 text-[#F0F7F8]'
            : 'bg-[var(--fm-surface-2)] hover:bg-[var(--fm-hover)] border-[var(--fm-border-strong)] text-[var(--fm-text)]'
        }`}
      >
        <Bell className={`w-4 h-4 shrink-0 ${tone === 'dark' ? 'text-[#A3E4E8]' : 'text-[var(--fm-accent)]'}`} />
        {unreadCount > 0 && (
          <span className="px-1.5 py-0.5 rounded-full text-[10px] leading-none font-mono font-semibold bg-[var(--fm-danger-dot)] text-white tabular-nums">
            {unreadCount > 9 ? '9+' : unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div
          style={{ boxShadow: 'var(--fm-shadow-popover)' }}
          className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-[4.25rem] sm:top-auto sm:mt-2 sm:w-[24rem] sm:max-w-[calc(100vw-2rem)] bg-[var(--fm-surface-elevated)] border border-[var(--fm-border-strong)] rounded-xl z-50 overflow-hidden fm-dropdown-in"
        >
          <div className="px-4 py-3 bg-[var(--fm-sidebar-bg)] border-b border-[var(--fm-border)] flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[var(--fm-heading)]">{txt.menuNotifications}</h3>
              <p className="text-[11px] text-[var(--fm-muted)] tabular-nums">
                {unreadCount > 0
                  ? lang === 'hi'
                    ? `${unreadCount} अपठित सूचनाएँ`
                    : `${unreadCount} unread update(s)`
                  : lang === 'hi'
                  ? 'सभी पढ़ी जा चुकी हैं'
                  : 'All caught up'}
              </p>
            </div>
            <div className="flex items-center gap-2">
              {unreadCount > 0 && (
                <button
                  type="button"
                  onClick={onMarkAllAsRead}
                  className="text-[11px] font-medium text-[var(--fm-accent)] hover:underline inline-flex items-center gap-1 cursor-pointer whitespace-nowrap"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>{txt.markAllRead}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close notifications"
                className="p-1 rounded-md text-[var(--fm-muted)] hover:text-[var(--fm-heading)] hover:bg-[var(--fm-hover)] cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="px-3 py-2 border-b border-[var(--fm-border)] flex gap-1.5 overflow-x-auto bg-[var(--fm-surface-elevated)]">
            {categories.map((c) => {
              const active = category === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategory(c.id)}
                  className={`px-2.5 py-1 rounded-md text-[11px] font-medium whitespace-nowrap transition-colors cursor-pointer ${
                    active
                      ? 'bg-[var(--fm-primary-bg)] text-[var(--fm-primary-fg)] font-semibold'
                      : 'bg-[var(--fm-surface-2)] text-[var(--fm-text-soft)] hover:bg-[var(--fm-hover)] hover:text-[var(--fm-heading)]'
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>

          <div className="max-h-[340px] overflow-y-auto divide-y divide-[var(--fm-border-soft)]">
            {filtered.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-[var(--fm-muted)]">
                {txt.allCaughtUp}
              </div>
            ) : (
              filtered.slice(0, 6).map((item) => (
                <div
                  key={item.id}
                  className={`px-4 py-3 transition-colors ${
                    item.unread ? 'bg-[var(--fm-surface-elevated)]' : 'bg-[var(--fm-surface-2)]'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2.5 min-w-0">
                      <span
                        className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                          item.unread
                            ? item.severity === 'urgent'
                              ? 'bg-[#C85A53]'
                              : item.severity === 'warning'
                              ? 'bg-[#C99B3B]'
                              : 'bg-[var(--fm-cyan)]'
                            : 'bg-[var(--fm-border-strong)]'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[var(--fm-heading)] leading-snug">
                          {item.title}
                        </p>
                        <p className="text-[11px] text-[var(--fm-muted)] mt-0.5 line-clamp-2">
                          {item.detail}
                        </p>
                        <div className="flex flex-wrap items-center gap-3 mt-2">
                          <button
                            type="button"
                            onClick={() => {
                              onMarkAsRead(item.id);
                              setOpen(false);
                              onNavigateDestination(item.destination);
                            }}
                            className="text-[11px] font-semibold text-[var(--fm-accent)] hover:underline inline-flex items-center gap-0.5 cursor-pointer"
                          >
                            <span>{item.actionLabel}</span>
                            <ChevronRight className="w-3 h-3" />
                          </button>

                          {item.unread && (
                            <button
                              type="button"
                              onClick={() => onMarkAsRead(item.id)}
                              className="text-[11px] text-[var(--fm-muted)] hover:text-[var(--fm-heading)] cursor-pointer"
                            >
                              {txt.markAsRead}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                    <span className="text-[10px] text-[var(--fm-muted)] shrink-0 tabular-nums">
                      {item.timestampLabel}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="px-4 py-2.5 bg-[var(--fm-surface-alt)] border-t border-[var(--fm-border)] flex items-center justify-between">
            <span className="text-[11px] text-[var(--fm-muted)] tabular-nums">
              {filtered.length} {lang === 'hi' ? 'कुल सूचनाएँ' : 'total item(s)'}
            </span>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onViewAll();
              }}
              className="text-xs font-semibold text-[var(--fm-accent)] hover:underline cursor-pointer"
            >
              {txt.viewAll} →
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
