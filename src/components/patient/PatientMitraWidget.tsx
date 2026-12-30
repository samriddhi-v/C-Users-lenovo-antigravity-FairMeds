import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Loader2,
  Send,
  ShieldAlert,
  User as UserIcon,
} from 'lucide-react';
import { FloatingMitraShell } from '../FloatingMitraShell';
import { MitraCharacter, type MitraExpression } from '../MitraCharacter';
import { MitraLanguageSwitcher } from '../MitraLanguageSwitcher';
import { MitraMarkdown } from '../MitraMarkdown';
import { MitraSpeakButton } from '../MitraSpeakButton';
import { VoiceCaptureButton, type VoiceTranscriptMeta } from '../VoiceCaptureButton';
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
import { listingMatchesMedicineQuery } from '../../lib/medicineSearch';
import type { Language, PublicAvailabilityItem } from '../../types/fairmeds';

const MAX_MITRA_LISTINGS = 100;

export function buildPatientMitraSnapshot(
  listings: readonly PublicAvailabilityItem[],
  isSampleData: boolean,
  focusQuery = ''
) {
  const normalizedFocus = focusQuery.trim().toLowerCase();
  const focusTokens = normalizedFocus
    .split(/[^a-z0-9]+/)
    .filter((t) => t.length >= 2);

  let ordered: readonly PublicAvailabilityItem[] = listings;
  if (focusTokens.length > 0) {
    const scored = listings.map((item, idx) => {
      let score = 0;
      if (normalizedFocus && listingMatchesMedicineQuery(item, normalizedFocus)) {
        score += 100;
      }
      const haystack = `${item.brandName} ${item.composition} ${item.strength} ${item.storeName} ${item.locality} ${item.city} ${item.pinCode || ''}`.toLowerCase();
      for (const token of focusTokens) {
        if (haystack.includes(token)) score += 15;
      }
      return { item, score, idx };
    });
    scored.sort((a, b) => (b.score !== a.score ? b.score - a.score : a.idx - b.idx));
    ordered = scored.map((entry) => entry.item);
  }

  const publicListings = ordered.slice(0, MAX_MITRA_LISTINGS).map((item) => ({
    brandName: item.brandName,
    composition: item.composition,
    strength: item.strength,
    dosageForm: item.dosageForm,
    storeName: item.storeName,
    locality: item.locality,
    city: item.city,
    inStock: item.inStock,
    lastVerifiedAt: item.lastVerifiedAt,
    mrp: item.mrp,
    isSample: isSampleData,
  }));

  const inStockCount = listings.filter((l) => l.inStock).length;
  return {
    publicListings,
    reportsSummary: {
      totalListings: listings.length,
      inStockListings: inStockCount,
      isSampleData,
    },
  };
}

interface PatientMitraWidgetProps {
  lang: Language;
  listings: readonly PublicAvailabilityItem[];
  isSampleData: boolean;
  activeQuery?: string;
  reduceMotion?: boolean;
  onApplySearch: (medicineName: string) => void;
}

interface PatientMitraMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  langCode?: string;
  langLabel?: string;
  sourceLangCode?: string;
  sourceLangLabel?: string;
  note?: string;
  isLocalNotice?: boolean;
  searchShortcut?: string;
}

export const PatientMitraWidget: React.FC<PatientMitraWidgetProps> = ({
  lang,
  listings,
  isSampleData,
  activeQuery = '',
  reduceMotion = false,
  onApplySearch,
}) => {
  const hi = lang === 'hi';
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [messages, setMessages] = useState<PatientMitraMessage[]>([]);
  const [input, setInput] = useState('');
  const [busy, setBusy] = useState(false);
  const [voiceActive, setVoiceActive] = useState({ recording: false, transcribing: false });
  const [expression, setExpression] = useState<MitraExpression>('idle');
  const [responseLangPref, setResponseLangPref] =
    useState<MitraResponseLanguageOption | null>(() =>
      loadMitraResponsePreference('patient')
    );
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);
  const exprTimerRef = useRef<number | null>(null);

  useEffect(() => {
    return subscribeMitraResponsePreference('patient', setResponseLangPref);
  }, []);

  useEffect(() => {
    return () => {
      if (exprTimerRef.current) window.clearTimeout(exprTimerRef.current);
    };
  }, []);

  const snapshot = useMemo(
    () => buildPatientMitraSnapshot(listings, isSampleData, activeQuery),
    [listings, isSampleData, activeQuery]
  );

  useEffect(() => {
    if (!open) return;
    const t = window.setTimeout(() => inputRef.current?.focus(), 100);
    return () => {
      window.clearTimeout(t);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
    }
  }, [messages.length, busy, open, reduceMotion]);

  const buildPatientFallback = (
    queryText: string,
    preferredCode?: string,
    voiceCode?: string
  ): { text: string; code: string; label: string; unsupportedNativeFallback: boolean } => {
    const detected = detectMitraLanguage(queryText, lang);
    const resolved = resolveMitraFallbackLang(preferredCode, voiceCode, detected.code, lang);
    const inStock = snapshot.reportsSummary.inStockListings;
    const total = snapshot.reportsSummary.totalListings;
    const sampleNoteEn = isSampleData
      ? ' (currently labeled sample preview listings — not live pharmacy stock)'
      : '';
    const sampleNoteHi = isSampleData
      ? ' (यह लेबल किया हुआ डेमो डेटा है — लाइव फार्मेसी स्टॉक नहीं)'
      : '';

    if (resolved.code === 'hi') {
      return {
        code: 'hi',
        label: 'Hindi',
        unsupportedNativeFallback: false,
        text: `लाइव AI सेवा अभी उपलब्ध नहीं है, पर वर्तमान पोर्टल रिकॉर्ड के अनुसार${sampleNoteHi}:\n• कुल दवा सूचियाँ: ${total}\n• स्टॉक में दिखाई गई सूचियाँ: ${inStock}\nकृपया किसी दवा के लिए खोज बॉक्स का उपयोग करें और जाने से पहले फार्मेसी को कॉल करके पुष्टि करें।`,
      };
    }
    if (resolved.code === 'hinglish') {
      return {
        code: 'hinglish',
        label: 'Hinglish',
        unsupportedNativeFallback: false,
        text: `Live AI service abhi unavailable hai, par abhi ke portal records ke hisaab se${sampleNoteEn}:\n• Total medicine listings: ${total}\n• In-stock marked listings: ${inStock}\nKripya search box mein medicine name type karein aur store jaane se pehle call karke confirm karein.`,
      };
    }
    return {
      code: resolved.code,
      label: resolved.label,
      unsupportedNativeFallback: resolved.unsupportedNativeFallback,
      text: `Live AI is unavailable right now, so here is a direct count from the current portal dataset${sampleNoteEn}:\n• Total medicine listings: ${total}\n• Listings marked in stock: ${inStock}\nUse the search box above to look up a medicine name and always call the pharmacy to confirm stock before visiting.`,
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

    const userMsg: PatientMitraMessage = {
      id: `pu-${Date.now()}`,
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
    setExpression('thinking');

    try {
      const requestSnapshot = buildPatientMitraSnapshot(
        listings,
        isSampleData,
        `${activeQuery} ${trimmed}`.trim()
      );
      const data = await postJson<{
        reply?: string;
        detectedLanguage?: string;
        languageLabel?: string;
        draftAction?: { type?: string; medicineName?: string } | null;
      }>('/api/ai/assistant', {
        userRole: 'patient',
        language: lang,
        detectedLanguage: userLangCode,
        preferredLanguage: effectivePref?.code,
        preferredLanguageLabel: effectivePref?.label,
        currentSection: 'patient_discovery',
        message: trimmed,
        history: nextHistory.slice(-10).map((m) => ({
          role: m.role === 'user' ? 'user' : 'mitra',
          text: m.text,
        })),
        snapshot: requestSnapshot,
      });

      if (!data.reply || !data.reply.trim()) {
        const fb = buildPatientFallback(trimmed, effectivePref?.code, voiceMeta?.detectedLanguage);
        setMessages((prev) => [
          ...prev,
          {
            id: `pa-${Date.now()}`,
            role: 'assistant',
            text: fb.text,
            langCode: effectivePref?.code || fb.code,
            langLabel: effectivePref?.label || fb.label,
            sourceLangCode: userLangCode,
            sourceLangLabel: userLangLabel,
            note: fb.unsupportedNativeFallback
              ? `Live AI unavailable in ${fb.label} right now — showing verified counts in English.`
              : isSampleData
              ? 'Demo preview fallback — real counts from labeled sample listings.'
              : 'Offline fallback using currently loaded public listings.',
          },
        ]);
        setExpression('responding');
      } else {
        const clean = extractTrailingLanguageTag(data.reply);
        const replyCode =
          effectivePref?.code || data.detectedLanguage || clean.code || userLangCode;
        const replyLabel =
          effectivePref?.label ||
          data.languageLabel ||
          clean.label ||
          getLanguageMeta(replyCode).label;
        const searchShortcut =
          data.draftAction?.type === 'search_medicine' && data.draftAction.medicineName
            ? data.draftAction.medicineName
            : undefined;
        setMessages((prev) => [
          ...prev,
          {
            id: `pa-${Date.now()}`,
            role: 'assistant',
            text: clean.text,
            langCode: replyCode,
            langLabel: replyLabel,
            sourceLangCode: userLangCode,
            sourceLangLabel: userLangLabel,
            searchShortcut,
          },
        ]);
        setExpression('success');
      }
    } catch {
      const fb = buildPatientFallback(trimmed, effectivePref?.code, voiceMeta?.detectedLanguage);
      setMessages((prev) => [
        ...prev,
        {
          id: `pa-${Date.now()}`,
          role: 'assistant',
          text: fb.text,
          langCode: effectivePref?.code || fb.code,
          langLabel: effectivePref?.label || fb.label,
          sourceLangCode: userLangCode,
          sourceLangLabel: userLangLabel,
          note: fb.unsupportedNativeFallback
            ? `Offline fallback — live AI unavailable in ${fb.label}, showing verified counts in English.`
            : hi
            ? 'ऑफ़लाइन फ़ॉलबैक — वर्तमान लोड की गई सूचियों से सारांश।'
            : 'Offline fallback using currently loaded portal listings.',
        },
      ]);
      setExpression('responding');
    } finally {
      setBusy(false);
      if (exprTimerRef.current) window.clearTimeout(exprTimerRef.current);
      exprTimerRef.current = window.setTimeout(() => setExpression('idle'), 2200);
    }
  };

  const quickPrompts = hi
    ? [
        'Dolo 650 कहाँ उपलब्ध है?',
        'आज सत्यापित फार्मेसियाँ दिखाएँ',
        'यह पोर्टल कैसे काम करता है?',
      ]
    : [
        'Where is Dolo 650 listed?',
        'Which pharmacies verified stock today?',
        'Mere paas kaun si medicines available hain?',
      ];

  const activeExpression: MitraExpression = voiceActive.recording
    ? 'listening'
    : busy || voiceActive.transcribing
    ? 'thinking'
    : expression === 'idle' && open
    ? 'attentive'
    : expression;

  return (
    <FloatingMitraShell
      open={open}
      onOpenChange={setOpen}
      expanded={expanded}
      onExpandedChange={setExpanded}
      dialogId="patient-mitra-drawer"
      ariaLabel={hi ? 'मित्रा रोगी सहायक' : 'Mitra Patient Assistant'}
      avatarLabel={hi ? 'मित्रा से पूछें' : 'Ask Mitra assistant'}
      avatarTooltip={
        hi ? 'मित्रा से पूछें · खिसकाने के लिए ड्रैग करें' : 'Ask Mitra · Drag to move'
      }
      expression={open ? activeExpression : 'idle'}
      reduceMotion={reduceMotion}
      badgeCount={0}
      minimizeLabel={hi ? 'मित्रा छोटा करें' : 'Minimize Mitra'}
      closeLabel={hi ? 'मित्रा बंद करें' : 'Close Mitra'}
      expandLabel={hi ? 'विंडो बड़ी करें' : 'Expand panel'}
      compactLabel={hi ? 'विंडो छोटी करें' : 'Compact panel'}
      dragHintLabel={hi ? 'मित्रा को घुमाने के लिए ड्रैग करें' : 'Drag to move Mitra'}
      headerContent={
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#FFFDF9] via-[#F7EEFF] to-[#FFEFD4] ring-1 ring-[#F7D179]/85 shadow-[inset_0_1px_2px_rgba(255,255,255,0.92)] flex items-center justify-center shrink-0">
            <MitraCharacter expression={activeExpression} size="sm" reduceMotion={reduceMotion} />
          </div>
          <div className="min-w-0">
            <p className="font-[Fraunces,Georgia,serif] text-sm sm:text-[0.9375rem] font-semibold leading-tight truncate text-[#F2F8F9]">
              {hi ? 'मित्रा' : 'Mitra'}
            </p>
            <p className="text-[11px] text-[#DAECEF] truncate">
              {hi
                ? 'अपनी पसंदीदा भाषा में बातचीत करें'
                : 'Supports your preferred language'}
            </p>
          </div>
        </div>
      }
      subHeader={
        <div className="px-3.5 py-2 bg-[var(--fm-surface-2)] border-b border-[var(--fm-border)] text-[11px] text-[var(--fm-text-soft)] flex items-center gap-1.5 shrink-0">
          <ShieldAlert className="w-3.5 h-3.5 text-[var(--fm-warn-fg)] shrink-0" />
          <span className="truncate">
            {hi
              ? 'केवल उपलब्धता व मार्गदर्शन — चिकित्सीय सलाह नहीं।'
              : 'Availability & platform guidance only — no medical advice.'}
            {isSampleData ? (hi ? ' (डेमो डेटा)' : ' (Demo data)') : ''}
          </span>
        </div>
      }
    >
      <div
        role="log"
        aria-live="polite"
        aria-label={hi ? 'मित्रा वार्तालाप' : 'Mitra conversation'}
        className="flex-1 overflow-y-auto p-3.5 sm:p-4 space-y-3 bg-[var(--fm-bg)]"
      >
        {messages.length === 0 ? (
          <div className="py-3 space-y-4">
            <div className="text-center space-y-2">
              <div className="flex justify-center">
                <MitraCharacter expression="idle" size="lg" reduceMotion={reduceMotion} />
              </div>
              <p className="text-sm font-semibold text-[var(--fm-heading)]">
                {hi ? 'नमस्ते! किसी भी भाषा में पूछें।' : 'Namaste! Ask Mitra in any language you prefer.'}
              </p>
              <p className="text-xs text-[var(--fm-muted)] max-w-[30ch] mx-auto">
                {hi
                  ? 'अपनी पसंदीदा भाषा में लिखें या बोलें — मित्रा उसी भाषा में उत्तर देगा।'
                  : 'Type or speak in whichever language you prefer — Mitra will respond naturally.'}
              </p>
            </div>
            <div className="space-y-2">
              {quickPrompts.map((p) => (
                <button
                  key={p}
                  type="button"
                  disabled={busy}
                  onClick={() => void sendMessage(p)}
                  className="w-full text-left px-3.5 py-2.5 rounded-xl border border-[var(--fm-border)] bg-[var(--fm-surface)] hover:bg-[var(--fm-cyan-bg)] hover:border-[var(--fm-cyan-border)] text-xs font-medium text-[var(--fm-text)] transition-colors cursor-pointer disabled:opacity-50"
                >
                  {p}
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
                <div className="w-7 h-7 rounded-full border border-[#E6B86C]/55 bg-[#FFF7EA] flex items-center justify-center shrink-0 mt-0.5">
                  <MitraCharacter expression="idle" size="xs" reduceMotion={reduceMotion} />
                </div>
              )}
              <div
                className={`max-w-[84%] rounded-2xl px-3.5 py-2.5 text-xs sm:text-[0.8125rem] leading-relaxed ${
                  m.role === 'user'
                    ? 'text-[var(--fm-primary-fg)] rounded-br-sm shadow-sm whitespace-pre-line'
                    : 'border border-[var(--fm-border)] bg-[var(--fm-surface)] text-[var(--fm-text)] rounded-bl-sm shadow-[var(--fm-shadow)]'
                }`}
                style={
                  m.role === 'user'
                    ? { background: 'var(--fm-gradient-brand)' }
                    : undefined
                }
              >
                {m.role === 'assistant' ? (
                  <MitraMarkdown text={m.text} />
                ) : (
                  <p>{m.text}</p>
                )}
                {m.note && (
                  <p className="mt-1.5 pt-1.5 border-t border-[var(--fm-border)] text-[10px] text-[var(--fm-muted)]">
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
                        saveMitraResponsePreference('patient', opt);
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
                {m.searchShortcut && (
                  <button
                    type="button"
                    onClick={() => {
                      onApplySearch(m.searchShortcut!);
                      setOpen(false);
                    }}
                    className="mt-2 inline-flex items-center gap-1 text-[11px] font-semibold text-[var(--fm-accent)] hover:underline cursor-pointer"
                  >
                    {hi ? `"${m.searchShortcut}" खोजें` : `Search "${m.searchShortcut}"`}
                    <ArrowRight className="w-3 h-3" />
                  </button>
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
          <div className="flex items-center gap-2 text-xs text-[var(--fm-text-soft)] pl-1">
            <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--fm-accent)]" />
            <span>
              {voiceActive.transcribing
                ? hi
                  ? 'आवाज़ पढ़ी जा रही है…'
                  : 'Transcribing voice…'
                : hi
                ? 'सोच रहा हूँ…'
                : 'Thinking…'}
            </span>
          </div>
        )}
        <div ref={bottomRef} />
      </div>

      <form
        onSubmit={(e) => {
          e.preventDefault();
          void sendMessage(input);
        }}
        className="p-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] bg-[var(--fm-surface)] border-t border-[var(--fm-border)] flex items-center gap-1.5 shrink-0"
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
                id: `pe-${Date.now()}`,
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
          ref={inputRef}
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
          className="flex-1 min-w-0 min-h-[42px] px-3 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-input-bg)] text-sm text-[var(--fm-text)] placeholder:text-[var(--fm-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--fm-focus-ring)]"
        />
        <button
          type="submit"
          disabled={busy || !input.trim()}
          aria-label="Send message"
          className="min-h-[42px] min-w-[42px] px-3 rounded-lg bg-[var(--fm-primary-bg)] hover:bg-[var(--fm-primary-hover)] text-[var(--fm-primary-fg)] inline-flex items-center justify-center disabled:opacity-50 cursor-pointer shrink-0"
        >
          {busy ? <Loader2 className="w-4 h-4 animate-spin" /> : <Send className="w-4 h-4" />}
        </button>
      </form>
    </FloatingMitraShell>
  );
};
