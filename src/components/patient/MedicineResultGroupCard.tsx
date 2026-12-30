import React from 'react';
import {
  AlertTriangle,
  CheckCircle2,
  Clock,
  Copy,
  ExternalLink,
  HelpCircle,
  Phone,
  Store,
  XCircle,
} from 'lucide-react';
import { DEMO_CONTACT_NOTICE, isSyntheticDemoPhone } from '../../lib/demoEcosystem';
import { formatDistance } from '../../lib/location';
import { formatIntervalsLabel, formatTransitionLabel } from '../../lib/operatingHours';
import type {
  MedicineFreshnessTone,
  MedicinePharmacyEntry,
  MedicineResultGroup,
} from '../../lib/patientResultGroups';
import type { Language, PublicAvailabilityItem } from '../../types/fairmeds';
import type { EvaluatedOperatingStatus } from '../../types/operatingHours';

interface MedicineResultGroupCardProps {
  group: MedicineResultGroup;
  lang: Language;
  isPreviewMode: boolean;
  isUsingSampleData: boolean;
  showUnavailable?: boolean;
  onlyUnavailableView?: boolean;
  labelPrefix?: string;
  getOperatingStatus?: (pharmacyId: string) => EvaluatedOperatingStatus;
  onOpenContact: (item: PublicAvailabilityItem) => void;
}

function isDialablePhone(phone: string | null | undefined): phone is string {
  if (!phone) return false;
  const digits = phone.replace(/\D/g, '');
  return digits.length >= 7 && digits.length <= 15;
}

function getFreshnessDisplay(
  tone: MedicineFreshnessTone,
  inStock: boolean,
  rawLabel: string,
  hi: boolean
): {
  label: string;
  textCls: string;
  Icon: React.FC<{ className?: string }>;
} {
  if (!inStock) {
    return {
      label: hi ? 'स्टॉक समाप्त' : 'Out of stock',
      textCls: 'text-[var(--fm-danger-fg)]',
      Icon: XCircle,
    };
  }
  if (tone === 'fresh') {
    return {
      label: hi ? `स्टॉक में · ${rawLabel}` : `In stock · ${rawLabel}`,
      textCls: 'text-[var(--fm-success-fg)]',
      Icon: CheckCircle2,
    };
  }
  if (tone === 'aging') {
    return {
      label: hi ? `स्टॉक में · ${rawLabel}` : `In stock · ${rawLabel}`,
      textCls: 'text-[var(--fm-warn-fg)]',
      Icon: Clock,
    };
  }
  if (tone === 'unverified') {
    return {
      label: hi ? 'असत्यापित — कॉल कर पुष्टि करें' : 'Unverified — call to confirm',
      textCls: 'text-[var(--fm-muted)]',
      Icon: HelpCircle,
    };
  }
  return {
    label: hi ? 'स्टॉक में · पुराना डेटा' : 'In stock · Stale — confirm by call',
    textCls: 'text-[var(--fm-terracotta-fg)]',
    Icon: AlertTriangle,
  };
}

const PharmacyAvailabilityRow: React.FC<{
  entry: MedicinePharmacyEntry;
  lang: Language;
  isPreviewMode: boolean;
  isUsingSampleData: boolean;
  getOperatingStatus?: (pharmacyId: string) => EvaluatedOperatingStatus;
  onOpenContact: (item: PublicAvailabilityItem) => void;
}> = ({
  entry,
  lang,
  isPreviewMode,
  isUsingSampleData,
  getOperatingStatus,
  onOpenContact,
}) => {
  const hi = lang === 'hi';
  const freshness = getFreshnessDisplay(
    entry.freshnessTone,
    entry.inStock,
    entry.freshnessLabel,
    hi
  );
  const StatusIcon = freshness.Icon;

  const opStatus = getOperatingStatus?.(entry.pharmacyId);
  const openStatusLabel = (() => {
    if (!opStatus) return entry.timings || null;
    const todayText = formatIntervalsLabel(
      opStatus.todayIntervals,
      opStatus.todayClosed,
      lang
    );
    if (!opStatus.isOpen) {
      return `${hi ? 'अभी बंद' : 'Closed'}${todayText ? ` · ${todayText}` : ''}`;
    }
    const nextText =
      opStatus.statusSource === 'schedule'
        ? formatTransitionLabel(opStatus.nextScheduledTransition, lang)
        : null;
    const openWord =
      opStatus.statusSource === 'manual_override'
        ? hi
          ? 'अस्थायी खुला'
          : 'Open (temporary)'
        : hi
        ? 'अभी खुला'
        : 'Open now';
    return `${openWord}${nextText || todayText ? ` · ${nextText || todayText}` : ''}`;
  })();

  const isDemoPhone = isPreviewMode || isSyntheticDemoPhone(entry.phone);
  const hasDialablePhone = isDialablePhone(entry.phone);
  const locationText = [entry.locality, entry.city].filter(Boolean).join(', ');

  return (
    <div
      className={`px-5 py-3.5 flex flex-col md:flex-row md:items-center justify-between gap-3 transition-colors ${
        entry.inStock ? 'hover:bg-[var(--fm-hover)]/40' : 'opacity-80'
      }`}
    >
      {/* Subordinate pharmacy identity + availability details */}
      <div className="min-w-0 flex-1 space-y-1">
        <div className="flex flex-wrap items-baseline gap-x-2 gap-y-0.5 min-w-0">
          <span className="inline-flex items-center gap-1.5 min-w-0 text-sm font-semibold text-[var(--fm-heading)]">
            <Store className="w-3.5 h-3.5 text-[var(--fm-accent)] shrink-0" />
            <span className="truncate">{entry.storeName}</span>
          </span>
          {locationText && (
            <span className="text-xs text-[var(--fm-muted)]">{locationText}</span>
          )}
          {entry.distanceKm !== null && (
            <span className="text-xs font-mono tabular-nums font-semibold text-[var(--fm-text-soft)] whitespace-nowrap">
              · {formatDistance(entry.distanceKm, lang)}
            </span>
          )}
        </div>

        <div className="flex flex-wrap items-center gap-x-2 gap-y-1 text-xs">
          <span className={`inline-flex items-center gap-1 font-medium ${freshness.textCls}`}>
            <StatusIcon className="w-3.5 h-3.5 shrink-0" />
            <span>{freshness.label}</span>
          </span>

          {openStatusLabel && (
            <>
              <span className="text-[var(--fm-muted)]" aria-hidden="true">
                ·
              </span>
              <span
                className={
                  opStatus && !opStatus.isOpen
                    ? 'text-[var(--fm-danger-fg)] font-medium'
                    : 'text-[var(--fm-text-soft)]'
                }
              >
                {openStatusLabel}
              </span>
            </>
          )}

          {entry.mrp > 0 && (
            <>
              <span className="text-[var(--fm-muted)]" aria-hidden="true">
                ·
              </span>
              <span className="font-mono tabular-nums text-[var(--fm-text-soft)]">
                ₹{entry.mrp.toFixed(2)}
              </span>
            </>
          )}

          {entry.lastVerifiedAt && (
            <>
              <span className="text-[var(--fm-muted)]" aria-hidden="true">
                ·
              </span>
              <span className="font-mono tabular-nums text-[11px] text-[var(--fm-muted)]">
                {hi ? 'सत्यापित:' : 'Verified:'} {entry.lastVerifiedAt}
              </span>
            </>
          )}

          {isUsingSampleData && (
            <>
              <span className="text-[var(--fm-muted)]" aria-hidden="true">
                ·
              </span>
              <span className="text-[11px] text-[var(--fm-warn-fg)]">
                {hi ? 'डेमो डेटा' : 'Demo data'}
              </span>
            </>
          )}
        </div>
      </div>

      {/* Compact single-line pharmacy actions */}
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        {!isPreviewMode && entry.directionsUrl && (
          <a
            href={entry.directionsUrl}
            target="_blank"
            rel="noopener noreferrer"
            aria-label={
              hi ? `${entry.storeName} का रास्ता देखें` : `Directions to ${entry.storeName}`
            }
            className="fm-focus min-h-[38px] px-3 py-1.5 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] hover:bg-[var(--fm-hover)] text-[var(--fm-text)] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
          >
            <ExternalLink className="w-3.5 h-3.5 text-[var(--fm-accent)]" />
            <span>{hi ? 'रास्ता' : 'Directions'}</span>
          </a>
        )}

        <button
          type="button"
          onClick={() => onOpenContact(entry.listing)}
          className="fm-focus min-h-[38px] px-3 py-1.5 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface-2)] hover:bg-[var(--fm-hover)] text-[var(--fm-text)] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap transition-colors cursor-pointer"
        >
          <Copy className="w-3.5 h-3.5 text-[var(--fm-accent)]" />
          <span>{hasDialablePhone ? (hi ? 'पूछताछ' : 'Enquiry') : hi ? 'पूछताछ नोट' : 'Enquiry note'}</span>
        </button>

        {hasDialablePhone &&
          (isDemoPhone ? (
            <span
              title={hi ? DEMO_CONTACT_NOTICE.hi : DEMO_CONTACT_NOTICE.en}
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[var(--fm-border)] bg-[var(--fm-surface-alt)] text-[var(--fm-muted)] text-xs font-medium inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Phone className="w-3.5 h-3.5" />
              <span>{hi ? 'डेमो संपर्क' : 'Demo contact'}</span>
            </span>
          ) : (
            <a
              href={`tel:${entry.phone!.replace(/\s+/g, '')}`}
              aria-label={
                hi ? `${entry.storeName} को कॉल करें` : `Call ${entry.storeName}`
              }
              className="fm-focus min-h-[38px] px-3.5 py-1.5 rounded-lg bg-[var(--fm-primary-bg)] hover:bg-[var(--fm-primary-hover)] text-[var(--fm-primary-fg)] text-xs font-semibold inline-flex items-center gap-1.5 whitespace-nowrap transition-colors"
            >
              <Phone className="w-3.5 h-3.5" />
              <span>{hi ? 'कॉल करें' : 'Call Pharmacy'}</span>
            </a>
          ))}
      </div>
    </div>
  );
};

export const MedicineResultGroupCard: React.FC<MedicineResultGroupCardProps> = ({
  group,
  lang,
  isPreviewMode,
  isUsingSampleData,
  showUnavailable = false,
  onlyUnavailableView = false,
  labelPrefix,
  getOperatingStatus,
  onOpenContact,
}) => {
  const hi = lang === 'hi';

  const metadataParts = [
    group.composition,
    group.strength,
    group.dosageForm,
    group.releaseProfileLabel,
    group.packSize,
    group.manufacturer,
  ].filter(Boolean);

  const mrpDisplay = (() => {
    if (group.minListedMrp !== null && group.maxListedMrp !== null) {
      if (Math.abs(group.maxListedMrp - group.minListedMrp) > 0.01) {
        return `₹${group.minListedMrp.toFixed(2)}–₹${group.maxListedMrp.toFixed(2)}`;
      }
      return `₹${group.minListedMrp.toFixed(2)}`;
    }
    if (group.catalogueMrp !== null) {
      return `₹${group.catalogueMrp.toFixed(2)}`;
    }
    return null;
  })();

  const availableCount = group.availablePharmacies.length;
  const unavailableCount = group.unavailablePharmacies.length;
  const renderAvailable = !onlyUnavailableView && availableCount > 0;
  const renderUnavailable = (showUnavailable || onlyUnavailableView) && unavailableCount > 0;

  return (
    <article className="fm-card rounded-2xl overflow-hidden">
      {/* Dominant Medicine Header */}
      <div className="px-5 py-4 bg-[var(--fm-surface-2)] border-b border-[var(--fm-border)] flex flex-col sm:flex-row sm:items-start justify-between gap-2.5">
        <div className="min-w-0 space-y-1">
          {labelPrefix && (
            <p className="text-[11px] font-medium text-[var(--fm-accent)]">
              {labelPrefix}
            </p>
          )}
          <h3 className="text-lg font-semibold font-display text-[var(--fm-heading)] leading-snug">
            {group.brandName}
          </h3>
          {metadataParts.length > 0 && (
            <p className="text-xs text-[var(--fm-muted)] leading-relaxed">
              {metadataParts.join(' · ')}
            </p>
          )}
        </div>

        <div className="sm:text-right shrink-0 space-y-0.5">
          {mrpDisplay && (
            <p className="font-mono tabular-nums text-sm font-semibold text-[var(--fm-heading)] whitespace-nowrap">
              {hi ? 'MRP ' : 'MRP '}
              {mrpDisplay}
            </p>
          )}
          <p className="text-xs text-[var(--fm-text-soft)] tabular-nums whitespace-nowrap">
            {onlyUnavailableView
              ? hi
                ? `${unavailableCount} अनुपलब्ध`
                : `${unavailableCount} unavailable`
              : availableCount === 1
              ? hi
                ? '1 खुली फ़ार्मेसी में उपलब्ध'
                : '1 open pharmacy in stock'
              : availableCount > 1
              ? hi
                ? `${availableCount} खुली फ़ार्मेसियों में उपलब्ध`
                : `${availableCount} open pharmacies in stock`
              : hi
              ? 'खुली फ़ार्मेसी में उपलब्ध नहीं'
              : 'Not in stock at open pharmacies'}
          </p>
        </div>
      </div>

      {/* Matching Available Pharmacies (subordinate list) */}
      {renderAvailable && (
        <div className="divide-y divide-[var(--fm-border)] bg-[var(--fm-surface)]">
          {group.availablePharmacies.map((entry) => (
            <PharmacyAvailabilityRow
              key={`${group.groupKey}:${entry.pharmacyKey}`}
              entry={entry}
              lang={lang}
              isPreviewMode={isPreviewMode}
              isUsingSampleData={isUsingSampleData}
              getOperatingStatus={getOperatingStatus}
              onOpenContact={onOpenContact}
            />
          ))}
        </div>
      )}

      {/* Optional Separate Unavailable Pharmacies List (never mixed with available) */}
      {renderUnavailable && (
        <div
          className={
            renderAvailable
              ? 'border-t border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)]/60'
              : 'bg-[var(--fm-surface-alt)]/60'
          }
        >
          <div className="px-5 py-2 border-b border-[var(--fm-border)] text-[11px] font-medium text-[var(--fm-muted)] tabular-nums">
            {hi
              ? `इन खुली फ़ार्मेसियों में अभी स्टॉक समाप्त (${unavailableCount})`
              : `Out of stock at these open pharmacies (${unavailableCount})`}
          </div>
          <div className="divide-y divide-[var(--fm-border)]">
            {group.unavailablePharmacies.map((entry) => (
              <PharmacyAvailabilityRow
                key={`${group.groupKey}:oos:${entry.pharmacyKey}`}
                entry={entry}
                lang={lang}
                isPreviewMode={isPreviewMode}
                isUsingSampleData={isUsingSampleData}
                getOperatingStatus={getOperatingStatus}
                onOpenContact={onOpenContact}
              />
            ))}
          </div>
        </div>
      )}
    </article>
  );
};
