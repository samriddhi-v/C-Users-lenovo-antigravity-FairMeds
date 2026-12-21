import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  Loader2,
  Maximize2,
  Minimize2,
  Send,
  ShieldAlert,
  User as UserIcon,
  X,
} from 'lucide-react';
import { MitraCharacter, type MitraExpression } from '../MitraCharacter';
import { MitraSpeakButton } from '../MitraSpeakButton';
import { VoiceCaptureButton, type VoiceTranscriptMeta } from '../VoiceCaptureButton';
import {
  detectMitraLanguage,
  extractTrailingLanguageTag,
  getLanguageMeta,
} from '../../lib/mitraLanguage';
import type { Language, PublicAvailabilityItem } from '../../types/fairmeds';

interface PatientMitraWidgetProps {
  lang: Language;
  listings: readonly PublicAvailabilityItem[];
  isSampleData: boolean;
  reduceMotion?: boolean;
  onApplySearch: (medicineName: string) => void;
}

interface PatientMitraMessage {
  id: string;
  role: 'user' | 'assistant';
  text: string;
  langCode?: string;
  langLabel?: string;
  note?: string;
  searchShortcut?: string;
}

export const PatientMitraWidget: React.FC<PatientMitraWidgetProps> = ({
  lang,
  listings,
  isSampleData,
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
  const bottomRef = useRef<HTMLDivElement | null>(null);
  const inputRef = useRef<HTMLInputElement | null>(null);

  const snapshot = useMemo(() => {
    const publicListings = listings.slice(0, 60).map((item) => ({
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
  }, [listings, isSampleData]);

  useEffect(() => {
    if (!open) return;
    const onKeyDown = (e: KeyboardEvent) => {
      if (e.key === 'Escape') setOpen(false);
    };
    window.addEventListener('keydown', onKeyDown);
    const t = window.setTimeout(() => inputRef.current?.focus(), 80);
    return () => {
      window.removeEventListener('keydown', onKeyDown);
      window.clearTimeout(t);
    };
  }, [open]);

  useEffect(() => {
    if (open) {
      bottomRef.current?.scrollIntoView({ behavior: reduceMotion ? 'auto' : 'smooth' });
    }
  }, [messages.length, busy, open, reduceMotion]);

  const buildPatientFallback = (queryText: string): { text: string; code: string; label: string } => {
    const detected = detectMitraLanguage(queryText, lang);
    const inStock = snapshot.reportsSummary.inStockListings;
    const total = snapshot.reportsSummary.totalListings;
    const sampleNoteEn = isSampleData
      ? ' (currently labeled sample preview listings — not live pharmacy stock)'
      : '';
    const sampleNoteHi = isSampleData
      ? ' (यह लेबल किया हुआ डेमो डेटा है — लाइव फार्मेसी स्टॉक नहीं)'
      : '';

    if (detected.code === 'hi') {
      return {
        code: 'hi',
        label: 'Hindi',
        text: `लाइव AI सेवा अभी उपलब्ध नहीं है, पर वर्तमान पोर्टल रिकॉर्ड के अनुसार${sampleNoteHi}:\n• कुल दवा सूचियाँ: ${total}\n• स्टॉक में दिखाई गई सूचियाँ: ${inStock}\nकृपया किसी दवा के लिए खोज बॉक्स का उपयोग करें और जाने से पहले फार्मेसी को कॉल करके पुष्टि करें।`,
      };
    }
    if (detected.code === 'hinglish') {
      return {
        code: 'hinglish',
        label: 'Hinglish',
        text: `Live AI service abhi unavailable hai, par abhi ke portal records ke hisaab se${sampleNoteEn}:\n• Total medicine listings: ${total}\n• In-stock marked listings: ${inStock}\nKripya search box mein medicine name type karein aur store jaane se pehle call karke confirm karein.`,
      };
    }
    return {
      code: 'en',
      label: 'English',
      text: `Live AI is unavailable right now, so here is a direct count from the current portal dataset${sampleNoteEn}:\n• Total medicine listings: ${total}\n• Listings marked in stock: ${inStock}\nUse the search box above to look up a medicine name and always call the pharmacy to confirm stock before visiting.`,
    };
  };

  const sendMessage = async (textToSend: string, voiceMeta?: VoiceTranscriptMeta) => {
    const trimmed = textToSend.trim();
    if (!trimmed || busy) return;

    const detected = detectMitraLanguage(trimmed, lang);
    const userLangCode = voiceMeta?.detectedLanguage || detected.code;
    const userLangLabel = voiceMeta?.languageLabel || detected.label;

    const userMsg: PatientMitraMessage = {
      id: `pu-${Date.now()}`,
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
          userRole: 'patient',
          language: lang,
          detectedLanguage: userLangCode,
          currentSection: 'patient_discovery',
          message: trimmed,
          history: nextHistory.slice(-10).map((m) => ({
            role: m.role === 'user' ? 'user' : 'mitra',
            text: m.text,
          })),
          snapshot,
        }),
      });

      const data = (await resp.json().catch(() => ({}))) as {
        reply?: string;
        detectedLanguage?: string;
        languageLabel?: string;
        draftAction?: { type?: string; medicineName?: string } | null;
      };

      if (!resp.ok || !data.reply) {
        const fb = buildPatientFallback(trimmed);
        setMessages((prev) => [
          ...prev,
          {
            id: `pa-${Date.now()}`,
            role: 'assistant',
            text: fb.text,
            langCode: fb.code,
            langLabel: fb.label,
            note: isSampleData
              ? 'Demo preview fallback — real counts from labeled sample listings.'
              : 'Offline fallback using currently loaded public listings.',
          },
        ]);
        setExpression('responding');
      } else {
        const clean = extractTrailingLanguageTag(data.reply);
        const replyCode = data.detectedLanguage || clean.code || userLangCode;
        const replyLabel = data.languageLabel || clean.label || getLanguageMeta(replyCode).label;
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
            searchShortcut,
          },
        ]);
        setExpression('success');
      }
    } catch {
      const fb = buildPatientFallback(trimmed);
      setMessages((prev) => [
        ...prev,
        {
          id: `pa-${Date.now()}`,
          role: 'assistant',
          text: fb.text,
          langCode: fb.code,
          langLabel: fb.label,
          note: hi
            ? 'ऑफ़लाइन फ़ॉलबैक — वर्तमान लोड की गई सूचियों से सारांश।'
            : 'Offline fallback using currently loaded portal listings.',
        },
      ]);
      setExpression('responding');
    } finally {
      setBusy(false);
      window.setTimeout(() => setExpression('idle'), 2200);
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
    : expression;

  return (
    <>
      <button
        type="button"
        onClick={() => setOpen((v) => !v)}
        aria-expanded={open}
        aria-controls="patient-mitra-drawer"
        aria-label={open ? 'Close Mitra assistant' : 'Ask Mitra assistant'}
        className={`fixed bottom-4 right-4 z-40 flex items-center gap-2 border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] hover:bg-[var(--fm-surface-2)] text-[var(--fm-heading)] shadow-[var(--fm-shadow-hover)] transition-all cursor-pointer ${
          open
            ? 'hidden sm:flex rounded-full p-1.5'
            : 'rounded-full pl-2 pr-3.5 py-1.5 md:pl-2.5 md:pr-2.5 md:py-2.5 md:flex-col md:rounded-l-2xl md:rounded-r-none md:right-0 md:bottom-auto md:top-1/2 md:-translate-y-1/2'
        }`}
      >
        <MitraCharacter
          expression={open ? activeExpression : 'idle'}
          size="sm"
          reduceMotion={reduceMotion}
        />
        {!open && (
          <span className="text-xs font-semibold tracking-wide text-[var(--fm-heading)] md:[writing-mode:vertical-rl] md:rotate-180 whitespace-nowrap">
            {hi ? 'मित्रा से पूछें' : 'Ask Mitra'}
          </span>
        )}
      </button>

      {open && (
        <aside
          id="patient-mitra-drawer"
          role="dialog"
          aria-modal="false"
          aria-label="Mitra Patient Assistant"
          className={`fixed z-50 flex flex-col overflow-hidden border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] text-[var(--fm-text)] shadow-[0_20px_50px_-14px_rgba(24,48,37,0.38)] transition-all fm-enter
            bottom-0 inset-x-0 h-[72vh] rounded-t-2xl
            md:inset-x-auto md:right-4 md:bottom-4 md:rounded-2xl md:h-[min(36rem,calc(100vh-5.5rem))] ${
              expanded ? 'md:w-[32rem]' : 'md:w-[24.5rem]'
            } md:max-w-[calc(100vw-2rem)]`}
        >
          <div className="bg-[var(--fm-hero-bg)] text-[#FFFCF6] px-4 py-3 flex items-center justify-between gap-3 shrink-0">
            <div className="flex items-center gap-2.5 min-w-0">
              <div className="w-10 h-10 rounded-full bg-white/12 border border-[#D0B17B]/45 flex items-center justify-center shrink-0">
                <MitraCharacter expression={activeExpression} size="sm" reduceMotion={reduceMotion} />
              </div>
              <div className="min-w-0">
                <p className="font-[Fraunces,Georgia,serif] text-base font-semibold leading-tight truncate">
                  {hi ? 'मित्रा' : 'Mitra'}
                </p>
                <p className="text-[11px] text-[#E4EBE4] truncate">
                  {hi
                    ? 'अंग्रेजी · हिंदी · Hinglish · क्षेत्रीय भाषाएँ'
                    : 'Auto-detects English, Hindi, Hinglish & regional'}
                </p>
              </div>
            </div>
            <div className="flex items-center gap-1 shrink-0">
              <button
                type="button"
                onClick={() => setExpanded((v) => !v)}
                aria-label={expanded ? 'Compact panel' : 'Expand panel'}
                className="hidden md:inline-flex min-h-[34px] min-w-[34px] items-center justify-center rounded-lg text-[#E4EBE4] hover:bg-white/10 cursor-pointer"
              >
                {expanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
              </button>
              <button
                type="button"
                onClick={() => setOpen(false)}
                aria-label="Close Mitra"
                className="min-h-[34px] min-w-[34px] inline-flex items-center justify-center rounded-lg text-[#E4EBE4] hover:bg-white/10 cursor-pointer"
              >
                <X className="w-4 h-4" />
              </button>
            </div>
          </div>

          <div className="px-3.5 py-2 bg-[var(--fm-surface-2)]/75 border-b border-[var(--fm-border)] text-[11px] text-[var(--fm-muted)] flex items-center gap-1.5 shrink-0">
            <ShieldAlert className="w-3.5 h-3.5 text-[var(--fm-warn)] shrink-0" />
            <span className="truncate">
              {hi
                ? 'केवल उपलब्धता व मार्गदर्शन — चिकित्सीय सलाह नहीं।'
                : 'Availability & platform guidance only — no medical advice.'}
              {isSampleData ? (hi ? ' (डेमो डेटा)' : ' (Demo data)') : ''}
            </span>
          </div>

          <div className="flex-1 overflow-y-auto p-4 space-y-3 bg-[var(--fm-bg)]/55">
            {messages.length === 0 ? (
              <div className="py-3 space-y-4">
                <div className="text-center space-y-2">
                  <div className="flex justify-center">
                    <MitraCharacter expression="idle" size="lg" reduceMotion={reduceMotion} />
                  </div>
                  <p className="text-sm font-semibold text-[var(--fm-heading)]">
                    {hi ? 'नमस्ते! किस दवा की खोज में मदद करूँ?' : 'Namaste! Ask me in any supported language.'}
                  </p>
                  <p className="text-xs text-[var(--fm-muted)] max-w-[30ch] mx-auto">
                    {hi
                      ? 'अपनी भाषा में लिखें या बोलें — मित्रा अपने आप पहचानकर उत्तर देगा।'
                      : 'Type or speak in English, Hindi, Hinglish, or regional Indian languages.'}
                  </p>
                </div>
                <div className="space-y-2">
                  {quickPrompts.map((p) => (
                    <button
                      key={p}
                      type="button"
                      onClick={() => void sendMessage(p)}
                      className="w-full text-left px-3.5 py-2.5 rounded-lg border border-[var(--fm-border)] bg-[var(--fm-surface)] hover:border-[var(--fm-accent)] text-xs font-medium text-[var(--fm-text)] transition-colors cursor-pointer"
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
                      <p className="mt-1.5 pt-1.5 border-t border-[var(--fm-border)] text-[10px] text-[var(--fm-muted)]">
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
              <div className="flex items-center gap-2 text-xs text-[var(--fm-muted)] pl-1">
                <Loader2 className="w-3.5 h-3.5 animate-spin text-[var(--fm-accent)]" />
                <span>{hi ? 'सूचियाँ देखी जा रही हैं…' : 'Checking listed pharmacies…'}</span>
              </div>
            )}
            <div ref={bottomRef} />
          </div>

          <form
            onSubmit={(e) => {
              e.preventDefault();
              void sendMessage(input);
            }}
            className="p-2.5 bg-[var(--fm-surface)] border-t border-[var(--fm-border)] flex items-center gap-1.5 shrink-0"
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
                  {
                    id: `pe-${Date.now()}`,
                    role: 'assistant',
                    text: err,
                    langCode: lang,
                    langLabel: getLanguageMeta(lang).label,
                  },
                ])
              }
            />
            <input
              ref={inputRef}
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                hi ? 'किसी भी भाषा में पूछें…' : 'Ask in English, Hindi, Hinglish…'
              }
              className="flex-1 min-h-[40px] px-3 rounded-lg border border-[var(--fm-border-strong)]/70 bg-[var(--fm-input-bg)] text-sm text-[var(--fm-text)] placeholder:text-[var(--fm-muted)] outline-none focus:border-[var(--fm-accent)]"
            />
            <button
              type="submit"
              disabled={busy || !input.trim()}
              aria-label="Send message"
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
