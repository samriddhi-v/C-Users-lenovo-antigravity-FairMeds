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
        className={`min-h-[38px] px-3 py-1.5 rounded-lg border text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors ${
          tone === 'dark'
            ? 'bg-[#FFFCF6]/10 hover:bg-[#FFFCF6]/18 border-[#FFFCF6]/20 text-[#FFFCF6]'
            : 'bg-[#F3EDE2] hover:bg-[#EAE3D7] border-[#CFC6B6] text-[#30342F]'
        }`}
      >
        <Bell className={`w-4 h-4 ${tone === 'dark' ? 'text-[#F5DFB0]' : 'text-[#315B4B]'}`} />
        <span className="hidden sm:inline">{txt.notifications}</span>
        {unreadCount > 0 && (
          <span className="px-1.5 py-0.5 rounded-full text-[0.6875rem] font-mono bg-[#B96F58] text-[#FFFCF6]">
            {unreadCount}
          </span>
        )}
      </button>

      {open && (
        <div className="fixed sm:absolute left-3 right-3 sm:left-auto sm:right-0 top-[4.25rem] sm:top-auto sm:mt-2 sm:w-[24rem] sm:max-w-[calc(100vw-2rem)] bg-[#FFFCF6] border border-[#CFC6B6] rounded-lg shadow-lg z-50 overflow-hidden">
          <div className="px-4 py-3 bg-[#F3EDE2] border-b border-[#DDD5C7] flex items-center justify-between gap-2">
            <div>
              <h3 className="text-sm font-semibold text-[#30342F]">{txt.menuNotifications}</h3>
              <p className="text-[0.6875rem] text-[#5A6056]">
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
                  className="text-[0.6875rem] font-medium text-[#315B4B] hover:underline inline-flex items-center gap-1"
                >
                  <CheckCheck className="w-3.5 h-3.5" />
                  <span>{txt.markAllRead}</span>
                </button>
              )}
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close notifications"
                className="p-1 text-[#5A6056] hover:text-[#30342F]"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="px-3 py-2 border-b border-[#EAE3D7] flex gap-1.5 overflow-x-auto">
            {categories.map((c) => {
              const active = category === c.id;
              return (
                <button
                  key={c.id}
                  type="button"
                  onClick={() => setCategory(c.id)}
                  className={`px-2.5 py-1 rounded text-[0.6875rem] font-medium whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#315B4B] text-[#FFFCF6]'
                      : 'bg-[#F3EDE2] text-[#5A6056] hover:bg-[#EAE3D7]'
                  }`}
                >
                  {c.label}
                </button>
              );
            })}
          </div>

          <div className="max-h-[340px] overflow-y-auto divide-y divide-[#EAE3D7]">
            {filtered.length === 0 ? (
              <div className="px-4 py-8 text-center text-xs text-[#5A6056]">
                {txt.allCaughtUp}
              </div>
            ) : (
              filtered.slice(0, 6).map((item) => (
                <div
                  key={item.id}
                  className={`px-4 py-3 transition-colors ${
                    item.unread ? 'bg-[#FFFCF6]' : 'bg-[#F3EDE2]/45'
                  }`}
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="flex items-start gap-2 min-w-0">
                      <span
                        className={`mt-1.5 w-2 h-2 rounded-full shrink-0 ${
                          item.unread
                            ? item.severity === 'urgent'
                              ? 'bg-[#B96F58]'
                              : 'bg-[#315B4B]'
                            : 'bg-transparent'
                        }`}
                      />
                      <div className="min-w-0">
                        <p className="text-xs font-semibold text-[#30342F] leading-snug">
                          {item.title}
                        </p>
                        <p className="text-[0.6875rem] text-[#5A6056] mt-0.5 line-clamp-2">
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
                            className="text-[0.6875rem] font-medium text-[#315B4B] hover:underline inline-flex items-center gap-0.5"
                          >
                            <span>{item.actionLabel}</span>
                            <ChevronRight className="w-3 h-3" />
                          </button>

                          {item.unread && (
                            <button
                              type="button"
                              onClick={() => onMarkAsRead(item.id)}
                              className="text-[0.6875rem] text-[#5A6056] hover:text-[#30342F]"
                            >
                              {txt.markAsRead}
                            </button>
                          )}
                        </div>
                      </div>
                    </div>
                    <span className="text-[0.625rem] text-[#5A6056] shrink-0">
                      {item.timestampLabel}
                    </span>
                  </div>
                </div>
              ))
            )}
          </div>

          <div className="px-4 py-2.5 bg-[#F3EDE2] border-t border-[#DDD5C7] flex items-center justify-between">
            <span className="text-[0.6875rem] text-[#5A6056]">
              {filtered.length}{' '}
              {lang === 'hi' ? 'कुल सूचनाएँ' : 'total item(s)'}
            </span>
            <button
              type="button"
              onClick={() => {
                setOpen(false);
                onViewAll();
              }}
              className="text-xs font-semibold text-[#315B4B] hover:underline"
            >
              {txt.viewAll} →
            </button>
          </div>
        </div>
      )}
    </div>
  );
};
