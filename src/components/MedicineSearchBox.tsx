import React, { useEffect, useId, useMemo, useRef, useState } from 'react';
import {
  CheckCircle2,
  ExternalLink,
  Globe,
  HelpCircle,
  Loader2,
  Search,
  Sparkles,
  X,
  XCircle,
} from 'lucide-react';
import { findCatalogueMatches } from '../lib/catalogue';
import {
  isSafeHttpUrl,
  mergeMedicineSuggestions,
  searchCatalogueSuggestions,
  type ExternalMedicineDiscoveryItem,
  type MedicineAvailabilityState,
  type UnifiedMedicineSuggestion,
} from '../lib/medicineSearch';
import type { Language, PublicAvailabilityItem } from '../types/fairmeds';

interface MedicineSearchBoxProps {
  value: string;
  onChange: (next: string) => void;
  onSelectSuggestion?: (suggestion: UnifiedMedicineSuggestion) => void;
  listings: readonly PublicAvailabilityItem[];
  listingsLoaded?: boolean;
  lang: Language;
  placeholder?: string;
  ariaLabel?: string;
  inputClassName?: string;
}

const DEBOUNCE_MS = 420;
const MIN_EXTERNAL_QUERY_LEN = 3;

function getAvailabilityBadgeMeta(
  state: MedicineAvailabilityState,
  hi: boolean
): {
  label: string;
  cls: string;
  Icon: React.FC<{ className?: string }>;
} {
  switch (state) {
    case 'available':
      return {
        label: hi ? 'उपलब्ध' : 'Available',
        cls: 'text-[var(--fm-success-fg)] bg-[var(--fm-success-bg)] border-[var(--fm-success-border)]',
        Icon: CheckCircle2,
      };
    case 'unavailable':
      return {
        label: hi ? 'अनुपलब्ध' : 'Unavailable',
        cls: 'text-[var(--fm-danger-fg)] bg-[var(--fm-danger-bg)] border-[var(--fm-danger-border)]',
        Icon: XCircle,
      };
    case 'unknown':
      return {
        label: hi ? 'अज्ञात / पुष्टि करें' : 'Unknown',
        cls: 'text-[var(--fm-warn-fg)] bg-[var(--fm-warn-bg)] border-[var(--fm-warn-border)]',
        Icon: HelpCircle,
      };
    case 'unchecked':
      return {
        label: hi ? 'उपलब्धता नहीं जाँची गई' : 'Not checked yet',
        cls: 'text-[var(--fm-muted)] bg-[var(--fm-surface-alt)] border-[var(--fm-border)]',
        Icon: Globe,
      };
  }
}

export const MedicineSearchBox: React.FC<MedicineSearchBoxProps> = ({
  value,
  onChange,
  onSelectSuggestion,
  listings,
  listingsLoaded = true,
  lang,
  placeholder,
  ariaLabel,
  inputClassName,
}) => {
  const hi = lang === 'hi';
  const listboxId = useId();
  const containerRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const [open, setOpen] = useState(false);
  const [activeIndex, setActiveIndex] = useState(-1);

  const [externalLoading, setExternalLoading] = useState(false);
  const [externalItems, setExternalItems] = useState<ExternalMedicineDiscoveryItem[]>([]);
  const [externalStatus, setExternalStatus] = useState<'idle' | 'ok' | 'unavailable' | 'error'>('idle');
  const [externalMessage, setExternalMessage] = useState<string | null>(null);

  const trimmed = value.trim();

  const catalogueSuggestions = useMemo(
    () => searchCatalogueSuggestions(trimmed, listings, { listingsLoaded, limit: 6 }),
    [trimmed, listings, listingsLoaded]
  );

  // Debounced server-side Google Search discovery (never exposes API keys in the browser).
  useEffect(() => {
    if (trimmed.length < MIN_EXTERNAL_QUERY_LEN) {
      setExternalItems([]);
      setExternalLoading(false);
      setExternalStatus('idle');
      setExternalMessage(null);
      return;
    }

    const controller = new AbortController();
    const timer = window.setTimeout(async () => {
      setExternalLoading(true);
      setExternalMessage(null);
      try {
        const resp = await fetch('/api/medicines/discover', {
          method: 'POST',
          headers: { 'Content-Type': 'application/json' },
          body: JSON.stringify({ query: trimmed }),
          signal: controller.signal,
        });
        const data = (await resp.json().catch(() => ({}))) as {
          externalStatus?: 'ok' | 'unavailable' | 'skipped';
          suggestions?: ExternalMedicineDiscoveryItem[];
          message?: string;
        };

        if (controller.signal.aborted) return;

        if (!resp.ok) {
          setExternalItems([]);
          setExternalStatus('error');
          setExternalMessage(
            hi
              ? 'बाहरी खोज अस्थायी रूप से अनुपलब्ध है — केवल FairMeds कैटलॉग परिणाम दिखाए जा रहे हैं।'
              : 'External discovery unavailable — showing FairMeds catalogue matches only.'
          );
          return;
        }

        const items = Array.isArray(data.suggestions) ? data.suggestions : [];
        setExternalItems(items);
        if (data.externalStatus === 'unavailable') {
          setExternalStatus('unavailable');
          setExternalMessage(
            data.message ||
              (hi
                ? 'बाहरी Google खोज अभी उपलब्ध नहीं है — कैटलॉग सुझाव काम कर रहे हैं।'
                : 'External Google discovery is currently unavailable — showing catalogue matches only.')
          );
        } else {
          setExternalStatus('ok');
          setExternalMessage(null);
        }
      } catch (err) {
        if (controller.signal.aborted) return;
        if (err instanceof DOMException && err.name === 'AbortError') return;
        setExternalItems([]);
        setExternalStatus('error');
        setExternalMessage(
          hi
            ? 'बाहरी खोज से संपर्क नहीं हो सका — कैटलॉग सुझाव दिखाए जा रहे हैं।'
            : 'Could not reach external discovery — showing FairMeds catalogue matches only.'
        );
      } finally {
        if (!controller.signal.aborted) {
          setExternalLoading(false);
        }
      }
    }, DEBOUNCE_MS);

    return () => {
      window.clearTimeout(timer);
      controller.abort();
    };
  }, [trimmed, hi]);

  const merged = useMemo(
    () => mergeMedicineSuggestions(catalogueSuggestions, externalItems, { maxExternal: 5 }),
    [catalogueSuggestions, externalItems]
  );

  const catalogueGroup = useMemo(
    () => merged.filter((m) => m.source === 'catalogue'),
    [merged]
  );
  const googleGroup = useMemo(
    () => merged.filter((m) => m.source === 'google'),
    [merged]
  );

  const orderedItems = useMemo(
    () => [...catalogueGroup, ...googleGroup],
    [catalogueGroup, googleGroup]
  );

  useEffect(() => {
    setActiveIndex(-1);
  }, [trimmed, orderedItems.length]);

  // Close dropdown on outside click
  useEffect(() => {
    if (!open) return;
    const onPointerDown = (e: MouseEvent) => {
      if (containerRef.current && !containerRef.current.contains(e.target as Node)) {
        setOpen(false);
      }
    };
    document.addEventListener('mousedown', onPointerDown);
    return () => document.removeEventListener('mousedown', onPointerDown);
  }, [open]);

  const selectItem = (item: UnifiedMedicineSuggestion) => {
    onChange(item.searchQuery);
    setOpen(false);
    setActiveIndex(-1);
    onSelectSuggestion?.(item);
  };

  const handleKeyDown = (e: React.KeyboardEvent<HTMLInputElement>) => {
    if (e.key === 'Escape') {
      setOpen(false);
      setActiveIndex(-1);
      return;
    }
    if (!open && (e.key === 'ArrowDown' || e.key === 'ArrowUp') && orderedItems.length > 0) {
      setOpen(true);
      setActiveIndex(0);
      e.preventDefault();
      return;
    }
    if (!open || orderedItems.length === 0) return;

    if (e.key === 'ArrowDown') {
      e.preventDefault();
      setActiveIndex((prev) => (prev + 1) % orderedItems.length);
    } else if (e.key === 'ArrowUp') {
      e.preventDefault();
      setActiveIndex((prev) => (prev <= 0 ? orderedItems.length - 1 : prev - 1));
    } else if (e.key === 'Enter' && activeIndex >= 0 && activeIndex < orderedItems.length) {
      e.preventDefault();
      selectItem(orderedItems[activeIndex]);
    }
  };

  const showDropdown = open && trimmed.length >= 2;

  const renderSuggestionRow = (item: UnifiedMedicineSuggestion, globalIndex: number) => {
    const isActive = globalIndex === activeIndex;
    const badge = getAvailabilityBadgeMeta(item.availability.state, hi);
    const BadgeIcon = badge.Icon;
    const firstCitation = item.citations?.find((c) => isSafeHttpUrl(c.url));
    const cataloguePackSize =
      item.source === 'catalogue'
        ? findCatalogueMatches(item.displayName).find(
            (m) =>
              m.brandName.toLowerCase() === item.displayName.toLowerCase() &&
              (!item.strength || m.strength.toLowerCase() === item.strength.toLowerCase())
          )?.packSize
        : undefined;

    return (
      <li
        key={item.id}
        id={`${listboxId}-opt-${globalIndex}`}
        role="option"
        aria-selected={isActive}
        onMouseEnter={() => setActiveIndex(globalIndex)}
        onMouseDown={(e) => {
          // Use mousedown so click fires before input blur
          if ((e.target as HTMLElement).closest('a')) return;
          e.preventDefault();
          selectItem(item);
        }}
        className={`px-3.5 py-2.5 cursor-pointer transition-colors border-b last:border-b-0 border-[var(--fm-border)]/70 ${
          isActive ? 'bg-[var(--fm-surface-2)]' : 'hover:bg-[var(--fm-surface-2)]/60'
        }`}
      >
        <div className="flex items-start justify-between gap-2.5">
          <div className="min-w-0 flex-1">
            <div className="flex flex-wrap items-center gap-1.5">
              <span className="text-sm font-semibold text-[var(--fm-heading)] truncate">
                {item.displayName}
              </span>
              {item.strength && (
                <span className="text-xs text-[var(--fm-muted)]">{item.strength}</span>
              )}
              {item.dosageForm && (
                <span className="text-[11px] text-[var(--fm-muted)]">· {item.dosageForm}</span>
              )}
            </div>

            {item.genericComposition && (
              <p className="text-xs text-[var(--fm-text-soft)] truncate mt-0.5">
                {item.genericComposition}
              </p>
            )}

            <p className="text-[11px] text-[var(--fm-muted)] mt-1">
              {hi ? item.availability.reasonHi : item.availability.reasonEn}
            </p>

            {item.source === 'google' && firstCitation && (
              <a
                href={firstCitation.url}
                target="_blank"
                rel="noopener noreferrer"
                onClick={(e) => e.stopPropagation()}
                className="inline-flex items-center gap-1 text-[11px] text-[var(--fm-accent)] hover:underline mt-1"
              >
                <ExternalLink className="w-3 h-3 shrink-0" />
                <span className="truncate max-w-[220px]">
                  {firstCitation.title || new URL(firstCitation.url).hostname}
                </span>
              </a>
            )}
          </div>

          <div className="flex flex-col items-end gap-1 shrink-0">
            <span
              className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-md border text-[11px] font-medium whitespace-nowrap ${badge.cls}`}
            >
              <BadgeIcon className="w-3 h-3 shrink-0" />
              <span>{badge.label}</span>
            </span>
            {item.source === 'catalogue' && item.mrp !== undefined && (
              <span className="text-[11px] font-mono tabular-nums text-[var(--fm-muted)] text-right">
                MRP ₹{item.mrp.toFixed(2)}
                {cataloguePackSize ? ` · ${cataloguePackSize}` : ''}
              </span>
            )}
            {item.matchKind === 'fuzzy' && (
              <span className="text-[10px] text-[var(--fm-muted)]">
                {hi ? 'संभावित मिलान' : 'Close spelling'}
              </span>
            )}
          </div>
        </div>
      </li>
    );
  };

  return (
    <div ref={containerRef} className="relative w-full">
      <Search className="w-4 h-4 text-[var(--fm-muted)] absolute left-3.5 top-1/2 -translate-y-1/2 pointer-events-none z-10" />
      <input
        ref={inputRef}
        type="text"
        role="combobox"
        aria-expanded={showDropdown}
        aria-autocomplete="list"
        aria-controls={listboxId}
        aria-activedescendant={
          activeIndex >= 0 ? `${listboxId}-opt-${activeIndex}` : undefined
        }
        aria-label={ariaLabel || (hi ? 'दवा का नाम खोजें' : 'Search medicine name')}
        value={value}
        onFocus={() => setOpen(true)}
        onChange={(e) => {
          onChange(e.target.value);
          setOpen(true);
        }}
        onKeyDown={handleKeyDown}
        placeholder={placeholder}
        className={
          inputClassName ||
          'w-full min-h-[48px] pl-10 pr-10 bg-[var(--fm-input-bg)] border border-[var(--fm-border-strong)] rounded-xl text-sm text-[var(--fm-text)] placeholder:text-[var(--fm-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--fm-focus-ring)] focus:border-[var(--fm-focus-ring)] transition-colors'
        }
      />

      {value && (
        <button
          type="button"
          onClick={() => {
            onChange('');
            setExternalItems([]);
            setExternalStatus('idle');
            setExternalMessage(null);
            inputRef.current?.focus();
          }}
          aria-label={hi ? 'खोज साफ करें' : 'Clear search'}
          className="absolute right-2 top-1/2 -translate-y-1/2 min-h-[34px] min-w-[34px] flex items-center justify-center rounded-md text-[var(--fm-muted)] hover:text-[var(--fm-text)] hover:bg-[var(--fm-surface-2)] cursor-pointer z-10"
        >
          <X className="w-3.5 h-3.5" />
        </button>
      )}

      {showDropdown && (
        <div
          id={listboxId}
          role="listbox"
          style={{ boxShadow: 'var(--fm-shadow-popover)' }}
          className="absolute left-0 right-0 top-[calc(100%+6px)] z-40 max-h-[min(28rem,62vh)] overflow-y-auto rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface-elevated)] text-[var(--fm-text)]"
        >
          {/* FairMeds Catalogue Group */}
          {catalogueGroup.length > 0 && (
            <div>
              <div className="px-3.5 py-1.5 bg-[var(--fm-surface-2)]/75 border-b border-[var(--fm-border)] flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[var(--fm-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <Sparkles className="w-3 h-3 text-[var(--fm-accent)]" />
                  {hi ? 'FairMeds कैटलॉग' : 'FairMeds Catalogue'}
                </span>
                <span>{catalogueGroup.length}</span>
              </div>
              <ul>
                {catalogueGroup.map((item, idx) => renderSuggestionRow(item, idx))}
              </ul>
            </div>
          )}

          {/* External Google Discovery Group */}
          {(googleGroup.length > 0 || externalLoading || (trimmed.length >= MIN_EXTERNAL_QUERY_LEN && externalMessage)) && (
            <div>
              <div className="px-3.5 py-1.5 bg-[var(--fm-surface-2)]/75 border-y border-[var(--fm-border)] flex items-center justify-between text-[10px] font-semibold uppercase tracking-wider text-[var(--fm-muted)]">
                <span className="inline-flex items-center gap-1.5">
                  <Globe className="w-3 h-3 text-[var(--fm-accent)]" />
                  {hi ? 'Google खोज सुझाव (बाहरी)' : 'Google Discovery (External)'}
                </span>
                {externalLoading && (
                  <span className="inline-flex items-center gap-1 normal-case font-medium">
                    <Loader2 className="w-3 h-3 animate-spin" />
                    {hi ? 'खोज रहे हैं…' : 'Searching…'}
                  </span>
                )}
              </div>

              {googleGroup.length > 0 && (
                <ul>
                  {googleGroup.map((item, idx) =>
                    renderSuggestionRow(item, catalogueGroup.length + idx)
                  )}
                </ul>
              )}

              {externalMessage && (
                <p className="px-3.5 py-2 text-xs text-[var(--fm-muted)]">
                  {externalMessage}
                </p>
              )}
            </div>
          )}

          {/* Honest Empty State */}
          {!externalLoading && orderedItems.length === 0 && (
            <div className="px-4 py-5 text-center space-y-1">
              <p className="text-xs font-medium text-[var(--fm-text)]">
                {hi
                  ? `"${trimmed}" से मेल खाने वाली कोई दवा नहीं मिली।`
                  : `No medicine suggestions matched "${trimmed}".`}
              </p>
              <p className="text-[11px] text-[var(--fm-muted)]">
                {externalStatus === 'unavailable' || externalStatus === 'error'
                  ? hi
                    ? 'बाहरी खोज अनुपलब्ध है — पूरा नाम लिखकर खोज जारी रखें।'
                    : 'External discovery is unavailable — you can still search FairMeds listings directly.'
                  : hi
                  ? 'वर्तनी जाँचें या दवा का जेनेरिक नाम लिखें।'
                  : 'Check spelling or try the generic composition name.'}
              </p>
            </div>
          )}

          {/* Non-clinical guardrail footer */}
          <div className="px-3.5 py-2 border-t border-[var(--fm-border)] bg-[var(--fm-bg)]/70 text-[10px] text-[var(--fm-muted)] flex items-center justify-between gap-2">
            <span>
              {hi
                ? 'केवल दवा खोज व उपलब्धता के लिए — कोई निदान या विकल्प सलाह नहीं।'
                : 'Discovery & availability lookup only — no diagnosis or clinical substitutions.'}
            </span>
          </div>
        </div>
      )}
    </div>
  );
};
