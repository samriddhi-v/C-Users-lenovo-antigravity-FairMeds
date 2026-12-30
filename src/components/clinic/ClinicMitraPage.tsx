import React, { useEffect, useMemo, useRef, useState } from 'react';
import { ArrowRight, Loader2, Send, User as UserIcon } from 'lucide-react';
import { MitraCharacter } from '../MitraCharacter';
import { MitraLanguageSwitcher } from '../MitraLanguageSwitcher';
import { MitraMarkdown } from '../MitraMarkdown';
import { MitraSpeakButton } from '../MitraSpeakButton';
import { VoiceCaptureButton, type VoiceTranscriptMeta } from '../VoiceCaptureButton';
import type { UseClinicStoreResult } from '../../hooks/useClinicStore';
import type { ClinicSection } from '../../types/clinic';
import type { Language } from '../../types/fairmeds';
import { buildClinicMitraSnapshot } from '../../lib/clinicUtils';
import { postJson } from '../../lib/apiClient';
import {
  detectMitraLanguage,
  extractTrailingLanguageTag,
  getLanguageMeta,
  loadMitraResponsePreference,
  resolveMitraFallbackLang,
  saveMitraResponsePreference,
  subscribeMitraResponsePreference,
  type MitraResponseLanguageOption,
} from '../../lib/mitraLanguage';
import {
  CLINIC_BTN_PRIMARY,
  CLINIC_BTN_SECONDARY,
  CLINIC_CARD,
  CLINIC_INPUT,
  CLINIC_SECTION_HEADING,
  CLINIC_SURFACE_SOFT,
} from './clinicUi';

interface ClinicMitraPageProps {
  lang: Language;
  clinic: UseClinicStoreResult;
  reduceMotion?: boolean;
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
  sourceLangCode?: string;
  sourceLangLabel?: string;
  draftAction?: MitraDraftAction | null;
  note?: string;
  isLocalNotice?: boolean;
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

export const ClinicMitraPage: React.FC<ClinicMitraPageProps> = ({
  lang,
  clinic,
  reduceMotion = false,
  onNavigate,
}) => {
  const hi = lang === 'hi';
  const profile = clinic.clinicProfile!;
  const expiryWindow = profile.expiryAlertDays || 90;
  const lowThreshold = profile.lowStockDefault || 10;

  const snapshot = useMemo(
    () =>
      buildClinicMitraSnapshot({
        clinicName: profile.name,
        medicines: clinic.medicines,
        batches: clinic.batches,
        requirements: clinic.requirements,
        supplierOrders: clinic.supplierOrders,
        suppliers: clinic.suppliers,
        expiryAlertDays: expiryWindow,
        lowStockDefault: lowThreshold,
      }),
    [profile.name, clinic.medicines, clinic.batches, clinic.requirements, clinic.supplierOrders, clinic.suppliers, expiryWindow, lowThreshold]
  );

  const [messages, setMessages] = useState<ChatMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [voiceActive, setVoiceActive] = useState({ recording: false, transcribing: false });
  const [responseLangPref, setResponseLangPref] =
    useState<MitraResponseLanguageOption | null>(() =>
      loadMitraResponsePreference('clinic')
    );
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const scrollTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return subscribeMitraResponsePreference('clinic', setResponseLangPref);
  }, []);

  useEffect(() => {
    return () => {
      if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
    };
  }, []);

  const enrichedSnapshot = useMemo(
    () => ({
      ...snapshot,
      supplierOrders: clinic.supplierOrders.slice(0, 20).map((o) => ({
        orderNumber: o.orderNumber,
        supplierName: o.supplierName,
        status: o.status,
        expectedDeliveryDate: o.expectedDeliveryDate,
        totalOrderedQty: o.totalOrderedQty,
        totalReceivedQty: o.totalReceivedQty,
        itemsSummary: o.itemsSummary,
      })),
    }),
    [snapshot, clinic.supplierOrders]
  );

  const quickPrompts = hi
    ? [
        'मेरे क्लिनिक में कौन-सी दवाइयाँ कम स्टॉक में हैं?',
        `अगले ${expiryWindow} दिनों में कौन-से बैच समाप्त होने वाले हैं?`,
        'लंबित आवश्यकताओं और खुले ऑर्डर का सारांश दें।',
        'आपूर्तिकर्ता निर्देशिका में कौन-से सत्यापित आपूर्तिकर्ता उपलब्ध हैं?',
      ]
    : [
        'Which medicines in my clinic are low or out of stock?',
        `Mere paas kitni medicines expire hone wali hain?`,
        'Summarize my open requirements and active supplier orders.',
        'Which verified suppliers are currently available?',
      ];

  const buildLocalHonestFallback = (
    queryText: string,
    preferredCode?: string,
    voiceCode?: string
  ): { text: string; code: string; label: string; unsupportedNativeFallback: boolean } => {
    const s = snapshot.reportsSummary;
    const detected = detectMitraLanguage(queryText, lang);
    const resolved = resolveMitraFallbackLang(preferredCode, voiceCode, detected.code, lang);
    if (resolved.code === 'hi') {
      return {
        code: 'hi',
        label: 'Hindi',
        unsupportedNativeFallback: false,
        text: `लाइव AI सेवा अभी उपलब्ध नहीं है, पर आपके वास्तविक क्लिनिक रिकॉर्ड का ताज़ा सारांश यह है:\n• कुल दवाइयाँ: ${s.totalMedicines} (${s.totalUnits} यूनिट)\n• कम स्टॉक: ${s.lowStockCount}, खत्म: ${s.outOfStockCount}\n• समाप्त बैच: ${s.expiredBatchCount}, जल्द समाप्त (≤${s.expiryAlertWindowDays} दिन): ${s.expiringSoonBatchCount}\n• खुली माँग: ${s.openRequirementsCount}, खुले ऑर्डर: ${s.openSupplierOrdersCount}\n• उपलब्ध सत्यापित आपूर्तिकर्ता: ${s.verifiedSuppliersAvailable}`,
      };
    }
    if (resolved.code === 'hinglish') {
      return {
        code: 'hinglish',
        label: 'Hinglish',
        unsupportedNativeFallback: false,
        text: `Live AI service abhi unavailable hai, par aapke real Clinic records ka summary yeh hai:\n• Total medicines: ${s.totalMedicines} (${s.totalUnits} units)\n• Low stock: ${s.lowStockCount}, Out of stock: ${s.outOfStockCount}\n• Expired batches: ${s.expiredBatchCount}, Expiring ≤${s.expiryAlertWindowDays}d: ${s.expiringSoonBatchCount}\n• Open requirements: ${s.openRequirementsCount}, Pending orders: ${s.openSupplierOrdersCount}\n• Verified suppliers: ${s.verifiedSuppliersAvailable}`,
      };
    }
    return {
      code: resolved.code,
      label: resolved.label,
      unsupportedNativeFallback: resolved.unsupportedNativeFallback,
      text: `The live AI assistant endpoint is unavailable right now, so here is a direct summary from your real Clinic records:\n• Total medicines: ${s.totalMedicines} (${s.totalUnits} units on hand)\n• Low stock: ${s.lowStockCount}, Out of stock: ${s.outOfStockCount}\n• Expired batches: ${s.expiredBatchCount}, Expiring within ${s.expiryAlertWindowDays}d: ${s.expiringSoonBatchCount}\n• Open requirements: ${s.openRequirementsCount}, Active orders: ${s.openSupplierOrdersCount}\n• Verified public suppliers available: ${s.verifiedSuppliersAvailable}`,
    };
  };

  const sendMessage = async (
    textToSend: string,
    voiceMeta?: VoiceTranscriptMeta,
    prefOverride?: MitraResponseLanguageOption | null,
    appendUserMessage = true
  ) => {
    const trimmed = textToSend.trim();
    if (!trimmed || busy) return;
    const detected = detectMitraLanguage(trimmed, lang);
    const userLangCode = voiceMeta?.detectedLanguage || detected.code;
    const userLangLabel = voiceMeta?.languageLabel || detected.label;
    const effectivePref = prefOverride !== undefined ? prefOverride : responseLangPref;

    const userMsg: ChatMessage = {
      id: `u-${Date.now()}`,
      role: 'user',
      text: trimmed,
      langCode: userLangCode,
      langLabel: userLangLabel,
    };
    const nextHistory = appendUserMessage ? [...messages, userMsg] : messages;
    if (appendUserMessage) {
      setMessages(nextHistory);
      setInput('');
    }
    setBusy(true);

    try {
      const data = await postJson<{
        reply?: string;
        detectedLanguage?: string;
        languageLabel?: string;
        draftAction?: MitraDraftAction | null;
      }>('/api/ai/assistant', {
        userRole: 'clinic',
        language: lang,
        detectedLanguage: userLangCode,
        preferredLanguage: effectivePref?.code,
        preferredLanguageLabel: effectivePref?.label,
        currentSection: 'dashboard',
        message: trimmed,
        history: nextHistory.slice(-10).map((m) => ({ role: m.role, text: m.text })),
        snapshot: enrichedSnapshot,
      });

      if (!data.reply || !data.reply.trim()) {
        const fb = buildLocalHonestFallback(trimmed, effectivePref?.code, voiceMeta?.detectedLanguage);
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: fb.text,
            langCode: effectivePref?.code || fb.code,
            langLabel: effectivePref?.label || fb.label,
            sourceLangCode: userLangCode,
            sourceLangLabel: userLangLabel,
            note: fb.unsupportedNativeFallback
              ? `Live AI unavailable in ${fb.label} right now — showing verified counts in English.`
              : hi
              ? 'लाइव AI सेवा से संपर्क नहीं हो सका — केवल वास्तविक स्थानीय आंकड़े दिखाए गए हैं।'
              : 'Live AI endpoint unavailable — showing real counts directly from your Clinic store.',
          },
        ]);
      } else {
        const clean = extractTrailingLanguageTag(data.reply);
        const replyCode =
          effectivePref?.code || data.detectedLanguage || clean.code || userLangCode;
        const replyLabel =
          effectivePref?.label ||
          data.languageLabel ||
          clean.label ||
          getLanguageMeta(replyCode).label;
        setMessages((prev) => [
          ...prev,
          {
            id: `a-${Date.now()}`,
            role: 'assistant',
            text: clean.text,
            langCode: replyCode,
            langLabel: replyLabel,
            sourceLangCode: userLangCode,
            sourceLangLabel: userLangLabel,
            draftAction: data.draftAction ?? null,
          },
        ]);
      }
    } catch {
      const fb = buildLocalHonestFallback(trimmed, effectivePref?.code, voiceMeta?.detectedLanguage);
      setMessages((prev) => [
        ...prev,
        {
          id: `a-${Date.now()}`,
          role: 'assistant',
          text: fb.text,
          langCode: effectivePref?.code || fb.code,
          langLabel: effectivePref?.label || fb.label,
          sourceLangCode: userLangCode,
          sourceLangLabel: userLangLabel,
          note: fb.unsupportedNativeFallback
            ? `Offline fallback — live AI unavailable in ${fb.label}, showing verified counts in English.`
            : hi
            ? 'नेटवर्क या सेवा उपलब्ध नहीं — वास्तविक स्थानीय रिकॉर्ड से सारांश।'
            : 'Offline fallback using real local Clinic records.',
        },
      ]);
    } finally {
      setBusy(false);
      if (scrollTimerRef.current) window.clearTimeout(scrollTimerRef.current);
      scrollTimerRef.current = window.setTimeout(
        () => bottomRef.current?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' }),
        60
      );
    }
  };

  return (
    <div className="space-y-5 fm-enter">
      <div className="flex items-center gap-4">
        <div className="w-14 h-14 rounded-2xl border border-[#E6B86C]/75 bg-gradient-to-br from-[#FFFDF9] via-[#F7EEFF] to-[#FFEFD4] shadow-[inset_0_1px_2px_rgba(255,255,255,0.92)] flex items-center justify-center shrink-0">
          <MitraCharacter
            expression={voiceActive.recording ? 'listening' : busy || voiceActive.transcribing ? 'thinking' : 'attentive'}
            size="md"
            reduceMotion={reduceMotion}
          />
        </div>
        <div>
          <h1 className={CLINIC_SECTION_HEADING}>
            {hi ? 'मित्रा — क्लिनिक सहायक' : 'Mitra'}
          </h1>
          <p className="text-sm text-[var(--fm-muted)] mt-0.5">
            {hi
              ? 'केवल आपके वास्तविक क्लिनिक स्टॉक, बैच, माँग और आपूर्तिकर्ता डेटा के आधार पर उत्तर देता है।'
              : 'Grounded in your real Clinic medicines, batches, requirements, and verified suppliers. Never invents stock or places orders automatically.'}
          </p>
        </div>
      </div>

      {/* Live Snapshot Strip */}
      <div className="grid grid-cols-2 sm:grid-cols-4 gap-3">
        <div className={`${CLINIC_SURFACE_SOFT} px-3.5 py-2.5 text-xs`}>
          <p className="text-[var(--fm-muted)]">{hi ? 'दवाइयाँ' : 'Medicines'}</p>
          <p className="text-base font-semibold tabular-nums">{snapshot.reportsSummary.totalMedicines}</p>
        </div>
        <div className={`${CLINIC_SURFACE_SOFT} px-3.5 py-2.5 text-xs`}>
          <p className="text-[var(--fm-muted)]">{hi ? 'कम / खत्म' : 'Low / Out'}</p>
          <p className="text-base font-semibold tabular-nums">
            {snapshot.reportsSummary.lowStockCount} / {snapshot.reportsSummary.outOfStockCount}
          </p>
        </div>
        <div className={`${CLINIC_SURFACE_SOFT} px-3.5 py-2.5 text-xs`}>
          <p className="text-[var(--fm-muted)]">{hi ? 'एक्सपायरी बैच' : 'Expiry risk'}</p>
          <p className="text-base font-semibold tabular-nums">
            {snapshot.reportsSummary.expiredBatchCount + snapshot.reportsSummary.expiringSoonBatchCount}
          </p>
        </div>
        <div className={`${CLINIC_SURFACE_SOFT} px-3.5 py-2.5 text-xs`}>
          <p className="text-[var(--fm-muted)]">{hi ? 'खुली माँग / ऑर्डर' : 'Reqs / Orders'}</p>
          <p className="text-base font-semibold tabular-nums">
            {snapshot.reportsSummary.openRequirementsCount} / {snapshot.reportsSummary.openSupplierOrdersCount}
          </p>
        </div>
      </div>

      {/* Conversation Card */}
      <div className={`${CLINIC_CARD} flex flex-col min-h-[420px] max-h-[65vh]`}>
        <div
          role="log"
          aria-live="polite"
          aria-label={hi ? 'मित्रा वार्तालाप' : 'Mitra conversation'}
          className="flex-1 overflow-y-auto p-5 space-y-4"
        >
          {messages.length === 0 ? (
            <div className="py-6 space-y-4">
              <div className="text-center space-y-2">
                <div className="flex justify-center">
                  <MitraCharacter expression="idle" size="lg" reduceMotion={reduceMotion} />
                </div>
                <p className="text-sm font-semibold text-[var(--fm-text)]">
                  {hi ? 'आप क्या जानना चाहते हैं?' : 'Ask about your Clinic dispensary'}
                </p>
                <p className="text-xs text-[var(--fm-muted)]">
                  {hi
                    ? 'नीचे से एक प्रश्न चुनें या अपनी पसंदीदा भाषा में कुछ भी पूछें।'
                    : 'Choose a quick prompt below or ask Mitra anything in your preferred language.'}
                </p>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-2.5 max-w-2xl mx-auto">
                {quickPrompts.map((prompt) => (
                  <button
                    key={prompt}
                    type="button"
                    disabled={busy}
                    onClick={() => void sendMessage(prompt)}
                    className={`${CLINIC_SURFACE_SOFT} p-3 text-left text-xs font-medium text-[var(--fm-text-soft)] hover:border-[var(--fm-accent)]/40 hover:text-[var(--fm-text)] transition-colors cursor-pointer disabled:opacity-50`}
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
                className={`flex gap-3 ${m.role === 'user' ? 'justify-end' : 'justify-start'}`}
              >
                {m.role === 'assistant' && (
                  <div className="w-8 h-8 rounded-full border border-[#E6B86C]/55 bg-[#FFF7EA] flex items-center justify-center shrink-0 mt-0.5">
                    <MitraCharacter expression="idle" size="xs" reduceMotion={reduceMotion} />
                  </div>
                )}
                <div
                  className={`max-w-[82%] rounded-xl px-4 py-3 text-sm leading-relaxed ${
                    m.role === 'user'
                      ? 'bg-[var(--fm-primary-bg)] text-[var(--fm-primary-fg)] whitespace-pre-line'
                      : 'border border-[var(--fm-border)] bg-[var(--fm-surface-2)] text-[var(--fm-text)]'
                  }`}
                >
                  {m.role === 'assistant' ? (
                    <MitraMarkdown text={m.text} />
                  ) : (
                    <p>{m.text}</p>
                  )}
                  {m.note && (
                    <p className="mt-2 text-[11px] text-[var(--fm-muted)] border-t border-[var(--fm-border)] pt-1.5">
                      {m.note}
                    </p>
                  )}
                  {m.role === 'assistant' && !m.isLocalNotice && (
                    <div className="mt-2 pt-1.5 border-t border-[var(--fm-border)] flex flex-wrap items-center justify-between gap-2">
                      <MitraSpeakButton text={m.text} langCode={m.langCode} />
                      <MitraLanguageSwitcher
                        detectedCode={m.sourceLangCode || m.langCode}
                        detectedLabel={m.sourceLangLabel || m.langLabel}
                        activeCode={m.langCode}
                        activeLabel={m.langLabel}
                        disabled={busy}
                        onSelect={(opt) => {
                          setResponseLangPref(opt);
                          saveMitraResponsePreference('clinic', opt);
                          if ((m.langCode || '').toLowerCase() === opt.code.toLowerCase() || busy) {
                            return;
                          }
                          void sendMessage(
                            `Please reply naturally in ${opt.label} with the same friendly helpful tone:\n${m.text}`,
                            undefined,
                            opt,
                            false
                          );
                        }}
                      />
                    </div>
                  )}
                  {m.draftAction && (
                    <div className="mt-2.5 pt-2 border-t border-[var(--fm-border)] flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={() => onNavigate(mapDraftSectionToClinic(m.draftAction?.section))}
                        className={`${CLINIC_BTN_SECONDARY} min-h-[32px] px-3 text-xs`}
                      >
                        {hi ? 'अनुशंसित पृष्ठ खोलें' : `Open ${mapDraftSectionToClinic(m.draftAction?.section)}`}
                        <ArrowRight className="w-3.5 h-3.5" />
                      </button>
                    </div>
                  )}
                </div>
                {m.role === 'user' && (
                  <div className="w-7 h-7 rounded-lg bg-[var(--fm-surface-2)] border border-[var(--fm-border)] flex items-center justify-center shrink-0 mt-0.5">
                    <UserIcon className="w-4 h-4 text-[var(--fm-muted)]" />
                  </div>
                )}
              </div>
            ))
          )}
          {busy && (
            <div className="flex items-center gap-2 text-xs text-[var(--fm-muted)]">
              <Loader2 className="w-4 h-4 animate-spin text-[var(--fm-accent)]" />
              {voiceActive.transcribing
                ? hi
                  ? 'आवाज़ पढ़ी जा रही है…'
                  : 'Transcribing voice…'
                : hi
                ? 'सोच रहा हूँ…'
                : 'Thinking…'}
            </div>
          )}
          <div ref={bottomRef} />
        </div>

        <form
          onSubmit={(e) => {
            e.preventDefault();
            void sendMessage(input);
          }}
          className="p-3.5 border-t border-[var(--fm-border)] flex items-center gap-2.5"
        >
          <VoiceCaptureButton
            compact
            lang={lang}
            label=""
            onStateChange={setVoiceActive}
            onTranscript={(t, meta) => void sendMessage(t, meta)}
            onError={(err) => {
              const code = responseLangPref?.code || lang;
              setMessages((prev) => [
                ...prev,
                {
                  id: `ve-${Date.now()}`,
                  role: 'assistant',
                  text: err,
                  langCode: code,
                  langLabel: responseLangPref?.label || getLanguageMeta(code).label,
                  isLocalNotice: true,
                },
              ]);
            }}
          />
          <input
            type="text"
            value={input}
            onChange={(e) => setInput(e.target.value)}
            aria-label={
              hi
                ? 'अपनी पसंदीदा भाषा में मित्रा से संदेश लिखें'
                : 'Type a message to Mitra in your preferred language'
            }
            placeholder={
              hi
                ? 'अपनी पसंदीदा भाषा में मित्र से कुछ भी पूछें...'
                : 'Ask Mitra anything in your preferred language...'
            }
            className={`${CLINIC_INPUT} flex-1`}
          />
          <button
            type="submit"
            disabled={busy || !input.trim()}
            className={CLINIC_BTN_PRIMARY}
            aria-label={hi ? 'भेजें' : 'Send'}
          >
            {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
            <span className="hidden sm:inline">{hi ? 'भेजें' : 'Send'}</span>
          </button>
        </form>
      </div>
    </div>
  );
};
