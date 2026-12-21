import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Loader2,
  Maximize2,
  Minimize2,
  Send,
  User as UserIcon,
  X,
} from 'lucide-react';
import { MitraCharacter, type MitraExpression } from '../MitraCharacter';
import { MitraSpeakButton } from '../MitraSpeakButton';
import { VoiceCaptureButton, type VoiceTranscriptMeta } from '../VoiceCaptureButton';
import type { UseClinicStoreResult } from '../../hooks/useClinicStore';
import type { ClinicSection } from '../../types/clinic';
import type { Language } from '../../types/fairmeds';
import { buildClinicMitraSnapshot } from '../../lib/clinicUtils';
import {
  detectMitraLanguage,
  extractTrailingLanguageTag,
  getLanguageMeta,
} from '../../lib/mitraLanguage';

interface ClinicMitraWidgetProps {
  lang: Language;
  clinic: UseClinicStoreResult;
  activeSection: ClinicSection;
  reduceMotion?: boolean;
  open: boolean;
  onOpenChange: (open: boolean) => void;
  onNavigate: (section: ClinicSection) => void;
}

interface MitraDraftAction {
  type: 'navigate' | 'prefill_add_stock' | 'prefill_pool_demand' | string;
  section?: string;
}

interface ChatMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  langCode?: string;
  langLabel?: string;
  draftAction?: MitraDraftAction | null;
  note?: string;
}

function mapDraftSectionToClinic(raw: string | undefined): ClinicSection {
  switch (raw) {
    case 'formulary':
    case 'inventory':
      return 'inventory';
    case 'expiry':
      return 'expiry';
    case 'requirements':
      return 'requirements';
    case 'orders':
    case 'suppliers_orders':
      return 'orders';
    case 'reports':
      return 'reports';
    case 'profile':
      return 'profile';
    case 'staff':
      return 'staff';
    case 'settings':
      return 'settings';
    case 'help':
      return 'help';
    default:
      return 'dashboard';
  }
}

export const ClinicMitraWidget: React.FC<ClinicMitraWidgetProps> = ({
  lang,
  clinic,
  activeSection,
  reduceMotion = false,
  open,
  onOpenChange,
  onNavigate,
}) => {
  const hi = lang === 'hi';
  const profile = clinic.clinicProfile;
  const expiryWindow = profile?.expiryAlertDays || 90;
  const lowThreshold = profile?.lowStockDefault || 10;

  const [expanded, setExpanded] = useState(false);
  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [voiceActive, setVoiceActive] = useState({ recording: false, transcribing: false });
  const [expression, setExpression] = useState<MitraExpression>('idle');
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const snapshot = useMemo(() => {
    if (!profile) return null;
    const base = buildClinicMitraSnapshot({
      clinicName: profile.name,
      medicines: clinic.medicines,
      batches: clinic.batches,
      requirements: clinic.requirements,
      supplierOrders: clinic.supplierOrders,
      suppliers: clinic.suppliers,
      expiryAlertDays: expiryWindow,
      lowStockDefault: lowThreshold,
    });
    return {
      ...base,
      supplierOrders: clinic.supplierOrders.slice(0, 20).map((o) => ({
        orderNumber: o.orderNumber,
        supplierName: o.supplierName,
        status: o.status,
        expectedDeliveryDate: o.expectedDeliveryDate,
        totalOrderedQty: o.totalOrderedQty,
        totalReceivedQty: o.totalReceivedQty,
        itemsSummary: o.itemsSummary,
      })),
    };
  }, [
    profile,
    clinic.medicines,
    clinic.batches,
    clinic.requirements,
    clinic.supplierOrders,
    clinic.suppliers,
    expiryWindow,
    lowThreshold,
  ]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onOpenChange(false);
    };
    window.addEventListener('keydown', onKeyDown);
    const t = window.setTimeout(() => inputRef.current?.focus(), 80);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(t);
    };
  }, [open, onOpenChange]);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
    }
  }, [messages.length, busy, open, reduceMotion]);

  if (!profile || !snapshot || activeSection === 'mitra') {
    return null;
  }

  const quickPrompts = hi
    ? [
        'कम और खत्म स्टॉक वाली दवाइयाँ दिखाएँ',
        `अगले ${expiryWindow} दिन में एक्सपायरी बैच`,
        'लंबित माँग व ऑर्डर का सारांश दें',
      ]
    : [
        'Which medicines are low or out of stock?',
        `Batches expiring within ${expiryWindow} days`,
        'Summarize pending requirements & orders',
      ];

  const buildLocalHonestFallback = (queryText: string): { text: string; code: string; label: string } => {
    const s = snapshot.reportsSummary;
    const detected = detectMitraLanguage(queryText, lang);
    if (detected.code === 'hi') {
      return {
        code: 'hi',
        label: 'Hindi',
        text: `लाइव AI सेवा अभी उपलब्ध नहीं है, पर आपके वर्तमान क्लिनिक रिकॉर्ड का सारांश यह है:\n• कुल दवाइयाँ: ${s.totalMedicines} (${s.totalUnits} यूनिट)\n• कम स्टॉक: ${s.lowStockCount}, खत्म: ${s.outOfStockCount}\n• समाप्त बैच: ${s.expiredBatchCount}, जल्द समाप्त (≤${s.expiryAlertWindowDays} दिन): ${s.expiringSoonBatchCount}\n• खुली माँग: ${s.openRequirementsCount}, खुले ऑर्डर: ${s.openSupplierOrdersCount}`,
      };
    }
    if (detected.code === 'hinglish') {
      return {
        code: 'hinglish',
        label: 'Hinglish',
        text: `Live AI abhi unavailable hai, par aapke Clinic records ka summary yeh hai:\n• Total medicines: ${s.totalMedicines} (${s.totalUnits} units)\n• Low stock: ${s.lowStockCount}, Out of stock: ${s.outOfStockCount}\n• Expired batches: ${s.expiredBatchCount}, Expiring ≤${s.expiryAlertWindowDays}d: ${s.expiringSoonBatchCount}\n• Open requirements: ${s.openRequirementsCount}, Active orders: ${s.openSupplierOrdersCount}`,
      };
    }
    return {
      code: 'en',
      label: 'English',
      text: `Live AI is unavailable right now, so here is a direct summary from your Clinic records:\n• Total medicines: ${s.totalMedicines} (${s.totalUnits} units)\n• Low stock: ${s.lowStockCount}, Out of stock: ${s.outOfStockCount}\n• Expired batches: ${s.expiredBatchCount}, Expiring ≤${s.expiryAlertWindowDays}d: ${s.expiringSoonBatchCount}\n• Open requirements: ${s.openRequirementsCount}, Active orders: ${s.openSupplierOrdersCount}`,
    };
  };

  const sendMessage = async (textToSend: string, voiceMeta?: VoiceTranscriptMeta) => {
    const trimmed = textToSend.trim();
    if (!trimmed || busy) return;
    const detected = detectMitraLanguage(trimmed, lang);
    const userLangCode = voiceMeta?.detectedLanguage || detected.code;
    const userLangLabel = voiceMeta?.languageLabel || detected.label;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
      langCode: userLangCode,
      langLabel: userLangLabel,
    };
    const nextHistory = [...messages, userMsg];
    setMessages(nextHistory);
    setInput('');
    setBusy(true);
    setExpression('thinking');

    try {
      const resp = await fetch('/api/ai/assistant', {
        method: 'POST',
        headers: { 'Content-Type': 'application/json' },
        body: JSON.stringify({
          userRole: 'clinic',
          language: lang,
          detectedLanguage: userLangCode,
          currentSection: activeSection,
          message: trimmed,
          history: nextHistory.slice(-10).map((m) => ({ role: m.role, text: m.text })),
          snapshot,
        }),
      });

      const data = (await resp.json().catch(() => ({}))) as {
        reply?: string;
        detectedLanguage?: string;
        languageLabel?: string;
        draftAction?: MitraDraftAction | null;
      };

      if (!resp.ok || !data.reply) {
        const fb = buildLocalHonestFallback(trimmed);
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: fb.text,
            langCode: fb.code,
            langLabel: fb.label,
            note: hi
              ? 'केवल वास्तविक स्थानीय आंकड़े दिखाए गए हैं।'
              : 'Showing verified counts directly from your Clinic store.',
          },
        ]);
        setExpression('responding');
      } else {
        const clean = extractTrailingLanguageTag(data.reply);
        const replyCode = data.detectedLanguage || clean.code || userLangCode;
        const replyLabel = data.languageLabel || clean.label || getLanguageMeta(replyCode).label;
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: clean.text,
            langCode: replyCode,
            langLabel: replyLabel,
            draftAction: data.draftAction ?? null,
          },
        ]);
        setExpression('success');
      }
    } catch {
      const fb = buildLocalHonestFallback(trimmed);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: fb.text,
          langCode: fb.code,
          langLabel: fb.label,
          note: hi
            ? 'ऑफ़लाइन फ़ॉलबैक — वास्तविक स्थानीय रिकॉर्ड से सारांश।'
            : 'Offline fallback using real local Clinic records.',
        },
      ]);
      setExpression('responding');
    } finally {
      setBusy(false);
      window.setTimeout(() => setExpression('idle'), 2400);
    }
  };

  const attentionCount =
    snapshot.reportsSummary.lowStockCount +
    snapshot.reportsSummary.outOfStockCount +
    snapshot.reportsSummary.expiredBatchCount +
    snapshot.reportsSummary.expiringSoonBatchCount;

  return (
    <>
      {/* Persistent Mitra Companion Handle — Visible across Clinic sections while scrolling */}
      <button
        type="button"
        onClick={() => onOpenChange(!open)}
        aria-expanded={open}
        aria-controls="clinic-mitra-drawer"
        aria-label={
          open
            ? hi
              ? 'मित्रा सहायक बंद करें'
              : 'Close Mitra assistant'
            : hi
            ? 'मित्रा सहायक खोलें'
            : 'Ask Mitra assistant'
        }
        className={`fixed bottom-4 right-4 z-40 group flex items-center gap-2 border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] hover:bg-[var(--fm-surface-2)] text-[var(--fm-heading)] shadow-[var(--fm-shadow-hover)] transition-all duration-200 cursor-pointer ${
          open ? 'hidden sm:flex rounded-full p-1.5' : 'rounded-full pl-2 pr-3.5 py-1.5 md:pl-2.5 md:pr-2.5 md:py-2.5 md:flex-col md:rounded-l-2xl md:rounded-r-none md:right-0 md:bottom-auto md:top-1/2 md:-translate-y-1/2'
        }`}
      >
        <span className="relative flex items-center justify-center shrink-0">
          <MitraCharacter
            expression={open ? expression : 'idle'}
            size="sm"
            reduceMotion={reduceMotion}
          />
          {!open && attentionCount > 0 && (
            <span
              className="sr-only"
            >
              {attentionCount} items need attention
            </span>
          )}
        </span>
        {!open && (
          <span className="text-xs font-semibold tracking-wide text-[var(--fm-heading)] md:[writing-mode:vertical-rl] md:rotate-180 whitespace-nowrap">
            {hi ? 'मित्रा से पूछें' : 'Ask Mitra'}
          </span>
        )}
      </button>

      {/* Non-blocking Slide-over / Popover Companion Drawer */}
      {open && (
        <aside
          id="clinic-mitra-drawer"
          role="dialog"
          aria-modal="false"
          aria-label={hi ? 'मित्रा क्लिनिक सहायक' : 'Mitra Clinic Assistant'}
          className={`fixed z-50 flex flex-col overflow-hidden border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] text-[var(--fm-text)] shadow-[0_20px_50px_-14px_rgba(24,48,37,0.38)] transition-all fm-enter
            bottom-0 inset-x-0 h-[72vh] rounded-t-2xl
            md:inset-x-auto md:right-4 md:bottom-4 md:rounded-2xl md:h-[min(38rem,calc(100vh-5.5rem))] ${
              expanded ? 'md:w-[33rem]' : 'md:w-[25rem]'
            } md:max-w-[calc(100vw-2rem)]`}
        >
          {/* Compact Forest Header with Real Mitra Character */}
          <div className="bg-[var(--fm-hero-bg)] text-[var(--fm-hero-fg)] px-4 py-3 flex items-center justify-between gap-3 shrink-0 border-b border-white/10">
            <div className="flex items-center gap-3 min-w-0">
              <div className="w-11 h-11 rounded-full bg-white/12 border border-[#D0B17B]/45 flex items-center justify-center shrink-0">
                <MitraCharacter
                  expression={voiceActive.recording ? 'listening' : busy || voiceActive.transcribing ? 'thinking' : expression}
                  size="sm"
                  reduceMotion={reduceMotion}
                />
              </div>
              <div className="min-w-0">
                <p className="font-[Fraunces,Georgia,serif] text-base font-semibold leading-tight truncate text-[#FFFCF6]">
                  {hi ? 'मित्रा' : 'Mitra'}
                </p>
                <p className="text-[0.6875rem] text-[#E4EBE4] truncate">
                  {busy
                    ? hi
                      ? 'क्लिनिक रिकॉर्ड देख रहा है…'
                      : 'Checking Clinic records…'
                    : hi
                    ? 'क्लिनिक सहायक · वास्तविक डेटा पर आधारित'
                    : 'Clinic companion · Live workspace context'}
                </p>
              </div>
            </div>

            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                aria-label={expanded ? 'Compact panel' : 'Expand panel'}
                className="hidden md:inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg text-[#E4EBE4] hover:bg-white/10 hover:text-white cursor-pointer"
              >
                {expanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => {
                  onOpenChange(false);
                  onNavigate('mitra');
                }}
                className="px-2.5 min-h-[32px] rounded-lg border border-white/20 text-[11px] font-medium text-[#F5DFB0] hover:bg-white/10 whitespace-nowrap cursor-pointer"
              >
                {hi ? 'पूर्ण दृश्य' : 'Full view'}
              </button>
              <button
                type="button"
                onClick={() => onOpenChange(false)}
                aria-label={hi ? 'मित्रा बंद करें' : 'Close Mitra'}
                className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg text-[#E4EBE4] hover:bg-white/10 hover:text-white cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Grounded Context Strip */}
          <div className="px-4 py-2 bg-[var(--fm-surface-2)]/70 border-b border-[var(--fm-border)] flex flex-wrap items-center gap-x-3 gap-y-1 text-[0.6875rem] text-[var(--fm-text-soft)] tabular-nums shrink-0">
            <span>
              {snapshot.reportsSummary.totalMedicines} {hi ? 'दवाइयाँ' : 'medicines'}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {snapshot.reportsSummary.lowStockCount + snapshot.reportsSummary.outOfStockCount}{' '}
              {hi ? 'कम/खत्म' : 'low/out'}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {snapshot.reportsSummary.expiredBatchCount + snapshot.reportsSummary.expiringSoonBatchCount}{' '}
              {hi ? 'एक्सपायरी जोखिम' : 'expiry risk'}
            </span>
            <span aria-hidden="true">·</span>
            <span>
              {snapshot.reportsSummary.openSupplierOrdersCount} {hi ? 'सक्रिय ऑर्डर' : 'open orders'}
            </span>
          </div>

          {/* Messages */}
          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[var(--fm-bg)]/55">
            {messages.length === 0 ? (
              <div className="py-4 space-y-4">
                <div className="text-center space-y-2">
                  <div className="flex justify-center">
                    <MitraCharacter expression="idle" size="lg" reduceMotion={reduceMotion} />
                  </div>
                  <p className="text-sm font-semibold text-[var(--fm-heading)]">
                    {hi ? 'नमस्ते! मैं मित्र हूँ।' : 'Namaste! How can I help your clinic today?'}
                  </p>
                  <p className="text-xs text-[var(--fm-muted)] max-w-[30ch] mx-auto">
                    {hi
                      ? 'अपने वास्तविक स्टॉक, एक्सपायरी, माँग और ऑर्डर के बारे में पूछें।'
                      : 'Ask grounded questions about your medicines, batches, requirements, or orders.'}
                  </p>
                </div>

                <div className="space-y-2">
                  {quickPrompts.map((prompt) => (
                    <button
                      key={prompt}
                      type="button"
                      onClick={() => void sendMessage(prompt)}
                      className="w-full text-left px-3.5 py-2.5 rounded-lg border border-[var(--fm-border)] bg-[var(--fm-surface)] hover:border-[var(--fm-accent)] hover:bg-[var(--fm-surface-2)]/60 text-xs font-medium text-[var(--fm-text)] transition-colors cursor-pointer"
                    >
                      {prompt}
                    </button>
                  ))}
                </div>
              </div>
            ) : (
              messages.map((m) => (
                <div
                  key={m.id}
                  className={`flex gap-2 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
                >
                  {m.role === 'assistant' && (
                    <div className="w-7 h-7 rounded-full border border-[var(--fm-border)] bg-[var(--fm-surface)] flex items-center justify-center shrink-0 mt-0.5">
                      <MitraCharacter expression="idle" size="xs" reduceMotion={reduceMotion} />
                    </div>
                  )}
                  <div
                    className={`max-w-[84%] rounded-xl px-3.5 py-2.5 text-xs sm:text-[0.8125rem] whitespace-pre-line leading-relaxed ${
                      m.role === 'user'
                        ? 'bg-[var(--fm-primary-bg)] text-[var(--fm-primary-fg)]'
                        : 'border border-[var(--fm-border)] bg-[var(--fm-surface)] text-[var(--fm-text)]'
                    }`}
                  >
                    <p>{m.text}</p>
                    {m.note && (
                      <p className="mt-2 pt-1.5 border-t border-[var(--fm-border)] text-[0.6875rem] text-[var(--fm-muted)]">
                        {m.note}
                      </p>
                    )}
                    {m.role === 'assistant' && (
                      <div className="mt-2 pt-1.5 border-t border-[var(--fm-border)]/70 flex flex-wrap items-center justify-between gap-2">
                        <MitraSpeakButton text={m.text} langCode={m.langCode} />
                        {m.langLabel && (
                          <span className="text-[10px] text-[var(--fm-muted)]">{m.langLabel}</span>
                        )}
                      </div>
                    )}
                    {m.draftAction && (
                      <div className="mt-2 pt-2 border-t border-[var(--fm-border)]">
                        <button
                          type="button"
                          onClick={() => {
                            const target = mapDraftSectionToClinic(m.draftAction?.section);
                            onNavigate(target);
                          }}
                          className="inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--fm-accent)] hover:underline cursor-pointer"
                        >
                          {hi ? 'संबंधित अनुभाग खोलें' : `Open ${mapDraftSectionToClinic(m.draftAction?.section)}`}
                          <ArrowRight className="w-3 h-3" />
                        </button>
                      </div>
                    )}
                  </div>
                  {m.role === 'user' && (
                    <div className="w-7 h-7 rounded-full border border-[var(--fm-border)] bg-[var(--fm-surface-2)] flex items-center justify-center shrink-0 mt-0.5">
                      <UserIcon className="w-3.5 h-3.5 text-[var(--fm-muted)]" />
                    </div>
                  )}
                </div>
              ))
            )}
            {busy && (
              <div className="flex items-center gap-2 text-xs text-[var(--fm-muted)] pl-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--fm-accent)]" />
                <span>{hi ? 'उत्तर तैयार हो रहा है…' : 'Preparing grounded summary…'}</span>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          {/* Input Bar */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="p-3 bg-[var(--fm-surface)] border-t border-[var(--fm-border)] flex items-center gap-2 shrink-0"
          >
            <VoiceCaptureButton
              compact
              lang={lang}
              label=""
              onStateChange={setVoiceActive}
              onTranscript={(t, meta) => void sendMessage(t, meta)}
              onError={(err) =>
                setMessages((prev) => [
                  ...prev,
                  { id: `ve-${Date.now()}`, role: 'assistant', text: err, langCode: lang },
                ])
              }
            />
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                hi ? 'हिंदी, Hinglish या EN में पूछें…' : 'Ask in English, Hindi, Hinglish…'
              }
              className="flex-1 min-h-[40px] px-3 rounded-lg border border-[var(--fm-border-strong)]/70 bg-[var(--fm-input-bg)] text-sm text-[var(--fm-text)] placeholder:text-[var(--fm-muted)] outline-none focus:border-[var(--fm-accent)]"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              aria-label={hi ? 'भेजें' : 'Send message'}
              className="min-h-[40px] min-w-[40px] px-3 rounded-lg bg-[var(--fm-primary-bg)] hover:bg-[var(--fm-primary-hover)] text-[var(--fm-primary-fg)] inline-flex items-center justify-center disabled:opacity-50 cursor-pointer"
            >
              {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            </button>
          </form>
        </aside>
      )}
    </>
  );
};
