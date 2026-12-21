import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  ChevronDown,
  ChevronUp,
  Maximize2,
  Minimize2,
  Paperclip,
  Send,
  X,
} from 'lucide-react';
import { postJson } from '../lib/apiClient';
import { daysUntil } from '../lib/demoStore';
import { rankSuppliersDeterministically } from '../lib/fairReachRanking';
import {
  detectMitraLanguage,
  extractTrailingLanguageTag,
  getLanguageMeta,
} from '../lib/mitraLanguage';
import type {
  AssistantDraftAction,
  InvoiceRecord,
  Language,
  MedicineBatch,
  MedicineItem,
  RescueCase,
  SupplierOrder,
  SupplierProfile,
} from '../types/fairmeds';
import { MitraCharacter, type MitraExpression } from './MitraCharacter';
import { MitraSpeakButton } from './MitraSpeakButton';
import { VoiceCaptureButton, type VoiceTranscriptMeta } from './VoiceCaptureButton';

interface MitraAssistantProps {
  lang: Language;
  userRole?: 'pharmacist' | 'clinic';
  currentSection: string;
  selectedContext?: { medicineName?: string; batchNumber?: string };
  reduceMotion?: boolean;
  medicines: MedicineItem[];
  batches: MedicineBatch[];
  invoices: InvoiceRecord[];
  rescueCases: RescueCase[];
  suppliers: SupplierProfile[];
  supplierOrders: SupplierOrder[];
  clinicRequirements?: Array<{
    medicineName: string;
    quantity: number;
    urgency: string;
    status: string;
  }>;
  workspaceName?: string;
  onExecuteDraftAction: (action: AssistantDraftAction) => void;
}

interface ChatTurn {
  role: 'mitra' | 'user';
  text: string;
  langCode?: string;
  langLabel?: string;
  attachmentName?: string;
  draftAction?: AssistantDraftAction | null;
}

const SECTION_SUGGESTIONS: Record<string, { en: string[]; hi: string[] }> = {
  home: {
    en: [
      'What needs my attention today?',
      'Which medicines are expiring?',
      'Add new stock.',
      'Scan an invoice.',
    ],
    hi: [
      'आज किन बातों पर ध्यान देना है?',
      'कौन-सी दवाइयाँ एक्सपायर होने वाली हैं?',
      'नया स्टॉक जोड़ें।',
      'बिल स्कैन करें।',
    ],
  },
  overview: {
    en: [
      'Which clinic items are low or expiring?',
      'Show open medicine requirements.',
      'Compare reliable suppliers.',
    ],
    hi: [
      'क्लिनिक में कौन-सी दवाइयाँ कम या एक्सपायर होने वाली हैं?',
      'लंबित दवा आवश्यकताएँ दिखाएँ।',
      'विश्वसनीय सप्लायर्स की तुलना करें।',
    ],
  },
  formulary: {
    en: ['Check near-expiry clinic batches.', 'Show low formulary items.'],
    hi: ['नजदीकी एक्सपायरी बैच दिखाएँ।', 'कम स्टॉक वाली फॉर्मूलरी दवाइयाँ दिखाएँ।'],
  },
  requirements: {
    en: ['Summarize open clinic requirements.', 'Which supplier fits best?'],
    hi: ['लंबित दवा आवश्यकताओं का सारांश दें।', 'कौन-सा सप्लायर सबसे उपयुक्त है?'],
  },
  my_stock: {
    en: ['Find a medicine.', 'Show low-stock items.', 'Which batches expire soon?'],
    hi: ['दवा खोजें।', 'कम स्टॉक वाली दवाइयाँ दिखाएँ।', 'कौन-से बैच जल्द एक्सपायर होंगे?'],
  },
  stock_management: {
    en: ['Add stock using voice.', 'Upload an invoice.', 'Update a batch.'],
    hi: ['बोलकर स्टॉक जोड़ें।', 'बिल अपलोड करें।', 'बैच अपडेट करें।'],
  },
  find_medicines: {
    en: ['Identify this medicine.', 'Scan a prescription.', 'Find pharmacy availability.'],
    hi: ['इस दवा को पहचानें।', 'पर्चा स्कैन करें।', 'पास की दुकानों में उपलब्धता देखें।'],
  },
  suppliers_orders: {
    en: ['Compare suppliers.', 'Create a demand request.', 'Show available quotations.'],
    hi: ['सप्लायर की तुलना करें।', 'डिमांड रिक्वेस्ट बनाएँ।', 'उपलब्ध कोटेशन दिखाएँ।'],
  },
  reports: {
    en: ["Explain this month's savings.", 'Show purchase trends.', 'Which suppliers performed best?'],
    hi: ['इस महीने की बचत समझाएँ।', 'खरीद का रुझान दिखाएँ।', 'किस सप्लायर का प्रदर्शन सबसे अच्छा रहा?'],
  },
};

const WELCOME_EN = "Namaste! I'm Mitra. What can I help you with today?";
const WELCOME_HI = 'नमस्ते! मैं मित्र हूँ। आज मैं आपकी क्या मदद कर सकता हूँ?';

export const MitraAssistant: React.FC<MitraAssistantProps> = ({
  lang,
  userRole = 'pharmacist',
  currentSection,
  selectedContext,
  reduceMotion = false,
  medicines,
  batches,
  invoices,
  rescueCases,
  suppliers,
  supplierOrders,
  clinicRequirements,
  workspaceName,
  onExecuteDraftAction,
}) => {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [mobileSheetFull, setMobileSheetFull] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [voiceActive, setVoiceActive] = useState<{ recording: boolean; transcribing: boolean }>({
    recording: false,
    transcribing: false,
  });
  const [expressionOverride, setExpressionOverride] = useState<MitraExpression | null>(null);
  const [attachName, setAttachName] = useState('');
  const [attachBase64, setAttachBase64] = useState<string | undefined>();
  const [attachMime, setAttachMime] = useState<string | undefined>();
  const [messages, setMessages] = useState<ChatTurn[]>([
    {
      role: 'mitra',
      text: lang === 'hi' ? WELCOME_HI : WELCOME_EN,
    },
  ]);

  const scrollRef = useRef<HTMLDivElement | null>(null);
  const timerRef = useRef<number | null>(null);

  useEffect(() => {
    setMessages((prev) => {
      if (prev.length === 1 && prev[0].role === 'mitra') {
        return [{ role: 'mitra', text: lang === 'hi' ? WELCOME_HI : WELCOME_EN }];
      }
      return prev;
    });
  }, [lang]);

  useEffect(() => {
    if (scrollRef.current) {
      scrollRef.current.scrollTop = scrollRef.current.scrollHeight;
    }
  }, [messages, loading, open]);

  useEffect(() => {
    return () => {
      if (timerRef.current) window.clearTimeout(timerRef.current);
    };
  }, []);

  const flashExpression = (expr: MitraExpression, ms = 2600) => {
    if (timerRef.current) window.clearTimeout(timerRef.current);
    setExpressionOverride(expr);
    timerRef.current = window.setTimeout(() => {
      setExpressionOverride(null);
    }, ms);
  };

  const activeExpression: MitraExpression = voiceActive.recording
    ? 'listening'
    : loading || voiceActive.transcribing
    ? 'thinking'
    : expressionOverride || 'idle';

  const rankedSuppliers = useMemo(
    () => rankSuppliersDeterministically(suppliers, supplierOrders),
    [suppliers, supplierOrders]
  );

  const liveSnapshot = useMemo(() => {
    const stockValueCost = batches.reduce((acc, b) => acc + b.purchasePrice * b.quantity, 0);
    const stockValueMrp = medicines.reduce((acc, m) => acc + m.mrp * m.totalQty, 0);
    const expiring = batches.filter(
      (b) => b.quantity > 0 && b.status !== 'rescued' && daysUntil(b.expiryDate) <= 90
    );
    const expiryRiskValue = expiring.reduce((acc, b) => acc + b.purchasePrice * b.quantity, 0);
    const actualSavedValue = rescueCases
      .filter((r) => r.status === 'resolved')
      .reduce((acc, r) => acc + r.recoveredAmount, 0);
    const totalPurchases = invoices.reduce((acc, i) => acc + i.totalAmount, 0);

    return {
      pharmacyName: workspaceName,
      clinicName: userRole === 'clinic' ? workspaceName : undefined,
      medicines: medicines.map((m) => ({
        id: m.id,
        brandName: m.brandName,
        composition: m.composition,
        totalQty: m.totalQty,
        reorderThreshold: m.reorderThreshold,
        mrp: m.mrp,
      })),
      batches: batches.map((b) => ({
        brandName: b.brandName,
        batchNumber: b.batchNumber,
        expiryDate: b.expiryDate,
        daysLeft: daysUntil(b.expiryDate),
        quantity: b.quantity,
        valueAtRisk: Math.round(b.purchasePrice * b.quantity),
        status: b.status,
      })),
      invoices: invoices.map((i) => ({
        invoiceNumber: i.invoiceNumber,
        supplierName: i.supplierName,
        invoiceDate: i.invoiceDate,
        totalAmount: i.totalAmount,
        status: i.status,
      })),
      requirements: clinicRequirements,
      supplierOrders: supplierOrders.slice(0, 20).map((o) => ({
        orderNumber: o.id,
        supplierName: o.supplierName,
        status: o.status,
        dateLabel: o.dateLabel,
        totalAmount: o.totalAmount,
        itemsSummary: o.itemsSummary,
        disputeReason: o.disputeReason,
      })),
      rescueCases: rescueCases.slice(0, 20).map((r) => ({
        medicineName: r.brandName,
        status: r.status,
        recoveredAmount: r.recoveredAmount,
        quantity: r.quantity,
      })),
      rankedSuppliers: rankedSuppliers.map((r) => ({
        name: r.supplier.name,
        confirmedOrdersCount: r.confirmedOrdersCount,
        smoothedOnTimeRate: r.smoothedOnTimeRate,
        smoothedCorrectRate: r.smoothedCorrectRate,
        deterministicScore: r.deterministicScore,
        drugLicenceStatus: r.supplier.drugLicenceStatus,
      })),
      reportsSummary: {
        stockValueCost: Math.round(stockValueCost),
        stockValueMrp: Math.round(stockValueMrp),
        expiryRiskValue: Math.round(expiryRiskValue),
        actualSavedValue: Math.round(actualSavedValue),
        totalPurchases: Math.round(totalPurchases),
      },
    };
  }, [medicines, batches, invoices, rescueCases, supplierOrders, rankedSuppliers, clinicRequirements, workspaceName, userRole]);

  const handleAttachment = (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setAttachName(f.name);
    setAttachMime(f.type || 'image/jpeg');
    const reader = new FileReader();
    reader.onload = () => {
      const s = String(reader.result || '');
      setAttachBase64(s.includes(',') ? s.split(',')[1] : s);
    };
    reader.readAsDataURL(f);
  };

  const buildHonestPharmacyFallback = (queryText: string) => {
    const detected = detectMitraLanguage(queryText, lang);
    const lowCount = medicines.filter((m) => m.totalQty > 0 && m.totalQty <= m.reorderThreshold).length;
    const outCount = medicines.filter((m) => m.totalQty <= 0).length;
    const expCount = batches.filter(
      (b) => b.quantity > 0 && b.status !== 'rescued' && daysUntil(b.expiryDate) <= 90
    ).length;
    const openOrders = supplierOrders.filter((o) =>
      ['pending', 'ordered', 'partially_received', 'disputed'].includes(o.status)
    ).length;

    if (detected.code === 'hi') {
      return {
        code: 'hi',
        label: 'Hindi',
        text: `लाइव AI सेवा अभी उपलब्ध नहीं है, पर आपके वास्तविक रिकॉर्ड का सारांश यह है:\n• कुल दवाइयाँ: ${medicines.length}\n• कम स्टॉक: ${lowCount}, समाप्त: ${outCount}\n• 90 दिनों में एक्सपायर होने वाले बैच: ${expCount}\n• खुले ऑर्डर: ${openOrders}`,
      };
    }
    if (detected.code === 'hinglish') {
      return {
        code: 'hinglish',
        label: 'Hinglish',
        text: `Live AI abhi unavailable hai, par aapke real store records ka summary yeh hai:\n• Total medicines: ${medicines.length}\n• Low stock: ${lowCount}, Out of stock: ${outCount}\n• 90 din mein expire hone wale batches: ${expCount}\n• Pending/open orders: ${openOrders}`,
      };
    }
    return {
      code: 'en',
      label: 'English',
      text: `Live AI is unavailable right now, so here is a direct summary from your current records:\n• Total medicines: ${medicines.length}\n• Low stock: ${lowCount}, Out of stock: ${outCount}\n• Batches expiring within 90 days: ${expCount}\n• Open supplier orders: ${openOrders}`,
    };
  };

  const askMitra = async (textOverride?: string, voiceMeta?: VoiceTranscriptMeta) => {
    const q = (textOverride ?? input).trim();
    if ((!q && !attachBase64) || loading) return;

    const currentAttachName = attachName;
    const currentAttachBase64 = attachBase64;
    const currentAttachMime = attachMime;
    const detected = detectMitraLanguage(q, lang);
    const userLangCode = voiceMeta?.detectedLanguage || detected.code;
    const userLangLabel = voiceMeta?.languageLabel || detected.label;

    const historySnapshot = messages.slice(-10).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    setMessages((prev) => [
      ...prev,
      {
        role: 'user',
        text: q || `Uploaded file: ${currentAttachName}`,
        langCode: userLangCode,
        langLabel: userLangLabel,
        attachmentName: currentAttachName || undefined,
      },
    ]);
    if (!textOverride) setInput('');
    setAttachName('');
    setAttachBase64(undefined);
    setAttachMime(undefined);
    setLoading(true);

    try {
      const data = await postJson<{
        reply?: string;
        detectedLanguage?: string;
        languageLabel?: string;
        draftAction?: AssistantDraftAction | null;
      }>('/api/ai/assistant', {
        message: q,
        history: historySnapshot,
        language: lang,
        detectedLanguage: userLangCode,
        currentSection,
        selectedContext,
        userRole,
        fileBase64: currentAttachBase64,
        mimeType: currentAttachMime,
        snapshot: liveSnapshot,
      });

      const clean = extractTrailingLanguageTag(data.reply || '');
      const replyCode = data.detectedLanguage || clean.code || userLangCode;
      const replyLabel = data.languageLabel || clean.label || getLanguageMeta(replyCode).label;

      setMessages((prev) => [
        ...prev,
        {
          role: 'mitra',
          text:
            clean.text ||
            (replyCode === 'hi'
              ? 'मैंने विवरण जाँच लिए हैं। बताइए आगे क्या मदद करूँ?'
              : replyCode === 'hinglish'
              ? 'Maine details check kar liye hain. Batayein aage kya madad karun?'
              : 'I checked your workspace details. How can I help next?'),
          langCode: replyCode,
          langLabel: replyLabel,
          draftAction: data.draftAction || null,
        },
      ]);
      flashExpression('responding', 2800);
    } catch {
      const fb = buildHonestPharmacyFallback(q);
      setMessages((prev) => [
        ...prev,
        {
          role: 'mitra',
          text: fb.text,
          langCode: fb.code,
          langLabel: fb.label,
        },
      ]);
    } finally {
      setLoading(false);
    }
  };

  const suggestions = (SECTION_SUGGESTIONS[currentSection] || SECTION_SUGGESTIONS.home)[lang];

  const expressionStatusText =
    activeExpression === 'listening'
      ? lang === 'hi'
        ? 'सुन रहा हूँ...'
        : 'Listening...'
      : activeExpression === 'thinking'
      ? lang === 'hi'
        ? 'दुकान के रिकॉर्ड देख रहा हूँ...'
        : 'Checking your store records...'
      : activeExpression === 'success'
      ? lang === 'hi'
        ? 'तैयार है'
        : 'Done'
      : selectedContext?.medicineName
      ? `Focused on: ${selectedContext.medicineName}${
          selectedContext.batchNumber ? ` (${selectedContext.batchNumber})` : ''
        }`
      : lang === 'hi'
      ? 'हिंदी · English · Hinglish'
      : 'Hindi · English · Hinglish';

  return (
    <>
      {/* Collapsed Handle: Glowing Botanical Firefly Launcher */}
      {!open && (
        <button
          type="button"
          onClick={() => setOpen(true)}
          aria-label="Open Mitra AI Companion"
          className="fixed bottom-4 right-4 md:bottom-auto md:right-0 md:top-1/2 md:-translate-y-1/2 z-40 hover:scale-[1.04] text-[var(--fm-text)] border border-[var(--fm-border-strong)] px-4 py-2.5 md:px-3 md:py-4 rounded-full md:rounded-r-none md:rounded-l-2xl shadow-[var(--fm-shadow-hover)] flex md:flex-col items-center gap-2 transition-all group"
          style={{
            background:
              'linear-gradient(155deg, var(--fm-surface) 0%, var(--fm-surface-alt) 58%, var(--fm-warn-bg) 100%)',
          }}
        >
          <span className="relative">
            <MitraCharacter expression="idle" size="md" reduceMotion={reduceMotion} />
            <span
              className="absolute -top-0.5 -right-0.5 w-2.5 h-2.5 rounded-full bg-[#D0B17B] ring-2 ring-[var(--fm-surface)]"
              aria-hidden="true"
            />
          </span>
          <span className="text-xs font-semibold text-[var(--fm-heading)] md:[writing-mode:vertical-rl] md:rotate-180 tracking-wide">
            {lang === 'hi' ? 'मित्र से पूछें' : 'Ask Mitra'}
          </span>
        </button>
      )}

      {/* Open Companion Panel: Generous Desktop Centre-Right (432px / 560px), Mobile Expandable Bottom Sheet */}
      {open && (
        <aside
          aria-label="Mitra AI Companion Panel"
          className={`fixed z-50 bg-[#FFFCF6] border border-[#CFC6B6] shadow-[0_24px_60px_-14px_rgba(24,48,37,0.38)] flex flex-col overflow-hidden transition-all fm-enter
            bottom-0 inset-x-0 rounded-t-2xl ${mobileSheetFull ? 'h-[92vh]' : 'h-[68vh]'}
            md:inset-x-auto md:right-4 md:top-1/2 md:-translate-y-1/2 md:bottom-auto md:h-[min(44rem,86vh)] md:max-w-[calc(100vw-2rem)] md:rounded-2xl ${
              expanded ? 'md:w-[35rem]' : 'md:w-[27rem]'
            }`}
        >
          {/* Mobile Bottom-Sheet Drag/Expand Handle */}
          <div className="md:hidden bg-[#244536] pt-2 pb-0.5 flex justify-center shrink-0">
            <button
              type="button"
              onClick={() => setMobileSheetFull((f) => !f)}
              aria-label={mobileSheetFull ? 'Shrink assistant sheet' : 'Expand assistant sheet'}
              className="w-12 h-1.5 rounded-full bg-[#A7B5A0]/80"
            />
          </div>

          {/* Rich Botanical Firefly Header Banner */}
          <div
            className="relative px-4 pt-4 pb-4 border-b border-[#DDD5C7] overflow-hidden shrink-0"
            style={{
              background:
                'linear-gradient(135deg, #213F31 0%, #315B4B 48%, #7F967B 82%, #C9AD76 100%)',
            }}
          >
            {/* Layered botanical SVG foliage corner art */}
            <svg
              viewBox="0 0 220 130"
              fill="none"
              className="absolute -right-4 -bottom-4 w-48 h-32 opacity-25 pointer-events-none"
              aria-hidden="true"
            >
              <circle cx="165" cy="40" r="46" fill="#F5DFB0" fillOpacity="0.5" />
              <path d="M55 124 C95 92, 130 56, 162 12" stroke="#FFFCF6" strokeWidth="2.2" />
              <path d="M124 58 C88 48, 76 64, 90 80 C108 82, 118 72, 124 58 Z" fill="#A7B5A0" />
              <path d="M138 82 C172 74, 186 88, 170 106 C152 108, 142 94, 138 82 Z" fill="#FFFCF6" />
              <circle cx="96" cy="36" r="3" fill="#F5DFB0" />
              <circle cx="182" cy="54" r="2.5" fill="#FFFCF6" />
            </svg>

            <div className="relative flex items-start justify-between gap-3">
              <div className="flex items-center gap-3.5 min-w-0">
                <div className="w-[80px] h-[80px] rounded-full bg-gradient-to-br from-[#FFFCF6]/28 to-[#D0B17B]/20 ring-2 ring-[#F5DFB0]/45 shadow-inner flex items-center justify-center shrink-0">
                  <MitraCharacter
                    expression={activeExpression}
                    size="lg"
                    reduceMotion={reduceMotion}
                  />
                </div>
                <div className="min-w-0 text-[#FFFCF6]">
                  <p className="text-base font-semibold tracking-tight truncate font-display">
                    {lang === 'hi' ? 'मित्र · आपका साथी' : 'Mitra · FairMeds Companion'}
                  </p>
                  <p className="text-xs text-[#EEF4EC] mt-0.5 truncate">{expressionStatusText}</p>
                  <span className="inline-flex items-center gap-1.5 text-[0.6875rem] text-[#F5DFB0] bg-[#1A3327]/40 border border-[#F5DFB0]/25 px-2 py-0.5 rounded-full mt-1.5">
                    <span className="w-1.5 h-1.5 rounded-full bg-[#F5DFB0]" />
                    {lang === 'hi'
                      ? 'पुष्टि के बिना कोई बदलाव नहीं'
                      : 'Always confirms before changing stock'}
                  </span>
                </div>
              </div>

              <div className="flex items-center gap-1 shrink-0">
                <button
                  type="button"
                  onClick={() => setMobileSheetFull((f) => !f)}
                  aria-label={mobileSheetFull ? 'Half height' : 'Full height'}
                  className="md:hidden p-1.5 text-[#DCE4D8] hover:text-white rounded"
                >
                  {mobileSheetFull ? (
                    <ChevronDown className="w-4 h-4" />
                  ) : (
                    <ChevronUp className="w-4 h-4" />
                  )}
                </button>

                <button
                  type="button"
                  onClick={() => setExpanded((e) => !e)}
                  aria-label={expanded ? 'Compact assistant panel' : 'Expand assistant panel'}
                  className="hidden md:inline-flex p-1.5 text-[#DCE4D8] hover:text-white rounded"
                >
                  {expanded ? <Minimize2 className="w-4 h-4" /> : <Maximize2 className="w-4 h-4" />}
                </button>

                <button
                  type="button"
                  onClick={() => setOpen(false)}
                  aria-label="Collapse Mitra"
                  className="p-1.5 text-[#DCE4D8] hover:text-white rounded"
                >
                  <X className="w-4 h-4" />
                </button>
              </div>
            </div>
          </div>

          {/* Conversation History */}
          <div
            ref={scrollRef}
            className="p-4 space-y-3.5 overflow-y-auto flex-1"
            style={{
              background: 'linear-gradient(180deg, var(--fm-bg) 0%, var(--fm-surface) 100%)',
            }}
          >
            {messages.map((m, idx) => (
              <div
                key={idx}
                className={`flex flex-col ${m.role === 'user' ? 'items-end' : 'items-start'}`}
              >
                <div
                  className={`flex items-end gap-2 max-w-[92%] ${
                    m.role === 'user' ? 'flex-row-reverse' : 'flex-row'
                  }`}
                >
                  {m.role === 'mitra' && (
                    <div className="w-7 h-7 rounded-full bg-[#EAE3D7] border border-[#DDD5C7] flex items-center justify-center shrink-0 mb-0.5">
                      <MitraCharacter expression="idle" size="xs" reduceMotion={reduceMotion} />
                    </div>
                  )}
                  <div
                    className={`px-3.5 py-2.5 rounded-2xl text-[0.875rem] leading-relaxed ${
                      m.role === 'user'
                        ? 'text-[#FFFCF6] rounded-br-sm shadow-sm'
                        : 'bg-[#FFFCF6] border border-[#DDD5C7] text-[#30342F] rounded-bl-sm shadow-[0_2px_8px_-4px_rgba(36,69,54,0.12)]'
                    }`}
                    style={
                      m.role === 'user'
                        ? { background: 'linear-gradient(135deg, #244536 0%, #315B4B 100%)' }
                        : undefined
                    }
                  >
                    {m.attachmentName && (
                      <p className="text-[0.6875rem] opacity-85 mb-1 font-mono">
                        Attachment: {m.attachmentName}
                      </p>
                    )}
                    <p className="whitespace-pre-wrap">{m.text}</p>
                    {m.role === 'mitra' && (
                      <div className="mt-2 pt-1.5 border-t border-[#EAE3D7] flex flex-wrap items-center justify-between gap-2">
                        <MitraSpeakButton text={m.text} langCode={m.langCode} />
                        {m.langLabel && (
                          <span className="text-[10px] text-[#5A6056]">{m.langLabel}</span>
                        )}
                      </div>
                    )}
                  </div>
                </div>

                {/* Controlled Draft / Navigation Confirmation Card */}
                {m.role === 'mitra' && m.draftAction && (
                  <div className="mt-2 max-w-[90%] bg-[#D0B17B]/18 border border-[#D0B17B] rounded-lg p-3 text-xs space-y-2">
                    <p className="font-semibold text-[#6D5020] flex items-center gap-1.5">
                      <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[#315B4B]" />
                      <span>
                        {m.draftAction.type === 'navigate'
                          ? lang === 'hi'
                            ? 'अनुभाग खोलने के लिए तैयार'
                            : 'Ready to Open Section'
                          : lang === 'hi'
                          ? 'आपकी पुष्टि के लिए ड्राफ़्ट तैयार है'
                          : 'Prefilled Draft Ready for Your Review'}
                      </span>
                    </p>
                    {m.draftAction.stockDraft?.brandName && (
                      <p className="text-[#30342F] font-mono text-[0.6875rem]">
                        {m.draftAction.stockDraft.brandName}
                        {m.draftAction.stockDraft.quantity
                          ? ` · Qty ${m.draftAction.stockDraft.quantity}`
                          : ''}
                        {m.draftAction.stockDraft.expiryDate
                          ? ` · Exp ${m.draftAction.stockDraft.expiryDate}`
                          : ''}
                      </p>
                    )}
                    {m.draftAction.poolDraft?.medicineName && (
                      <p className="text-[#30342F] font-mono text-[0.6875rem]">
                        Pool: {m.draftAction.poolDraft.medicineName} · Qty{' '}
                        {m.draftAction.poolDraft.quantity}
                      </p>
                    )}
                    <button
                      type="button"
                      onClick={() => {
                        flashExpression('success', 2600);
                        onExecuteDraftAction(m.draftAction!);
                      }}
                      className="min-h-[36px] px-3.5 py-1.5 bg-[#315B4B] hover:bg-[#244536] text-[#FFFCF6] rounded-md text-[0.6875rem] font-semibold inline-flex items-center gap-1.5"
                    >
                      <span>
                        {m.draftAction.type === 'navigate'
                          ? lang === 'hi'
                            ? 'अनुभाग खोलें'
                            : 'Open Section'
                          : lang === 'hi'
                          ? 'फ़ॉर्म जांचें व पुष्टि करें'
                          : 'Review Prefilled Form'}
                      </span>
                      <ArrowRight className="w-3 h-3" />
                    </button>
                  </div>
                )}
              </div>
            ))}

            {loading && (
              <div className="flex items-center gap-2.5 text-xs text-[#5A6056] bg-[#FFFCF6] border border-[#DDD5C7] rounded-xl px-3.5 py-2.5 w-fit">
                <MitraCharacter expression="thinking" size="xs" reduceMotion={reduceMotion} />
                <span>
                  {lang === 'hi' ? 'दुकान के रिकॉर्ड देख रहा हूँ...' : 'Checking your store records...'}
                </span>
              </div>
            )}
          </div>

          {/* Page-Specific Contextual Prompts */}
          <div className="px-3 py-2 bg-[#EAE3D7] border-t border-[#DDD5C7] flex flex-wrap gap-1.5 shrink-0">
            {suggestions.map((opt) => (
              <button
                key={opt}
                type="button"
                onClick={() => askMitra(opt)}
                className="text-left text-[0.6875rem] font-medium px-2.5 py-1.5 bg-[#FFFCF6] hover:bg-[#A7B5A0]/25 border border-[#CFC6B6] text-[#30342F] rounded transition-colors"
              >
                {opt}
              </button>
            ))}
          </div>

          {/* Attachment Preview Chip */}
          {attachName && (
            <div className="px-3 py-1.5 bg-[#A7B5A0]/25 border-t border-[#A7B5A0] flex items-center justify-between text-[0.6875rem] text-[#315B4B] shrink-0">
              <span className="truncate">Attached: {attachName}</span>
              <button
                type="button"
                onClick={() => {
                  setAttachName('');
                  setAttachBase64(undefined);
                  setAttachMime(undefined);
                }}
                className="underline ml-2 shrink-0"
              >
                Remove
              </button>
            </div>
          )}

          {/* Large, Approachable Input Composer: Attachment + Voice + Large Input + Send */}
          <form
            onSubmit={(e) => {
              e.preventDefault();
              askMitra();
            }}
            className="p-2.5 bg-[#FFFCF6] border-t border-[#DDD5C7] flex items-center gap-1.5 shrink-0"
          >
            <label
              title="Attach medicine strip, bill, or prescription image/PDF"
              className="min-h-[44px] min-w-[42px] bg-[#F3EDE2] hover:bg-[#EAE3D7] border border-[#CFC6B6] rounded-md flex items-center justify-center cursor-pointer text-[#5A6056]"
            >
              <Paperclip className="w-4 h-4" />
              <input
                type="file"
                accept="image/*,.pdf"
                onChange={handleAttachment}
                className="hidden"
              />
            </label>

            <VoiceCaptureButton
              compact
              lang={lang}
              label=""
              onTranscript={(t, meta) => void askMitra(t, meta)}
              onStateChange={setVoiceActive}
              onError={(err) =>
                setMessages((prev) => [...prev, { role: 'mitra', text: err, langCode: lang }])
              }
            />

            <input
              type="text"
              value={input}
              onChange={(e) => setInput(e.target.value)}
              placeholder={
                lang === 'hi'
                  ? 'हिंदी, Hinglish या English में पूछें...'
                  : 'Ask in English, Hindi, or Hinglish...'
              }
              className="flex-1 min-h-[44px] px-3.5 bg-[var(--fm-input-bg)] border border-[var(--fm-border-strong)] rounded-md text-sm text-[var(--fm-text)] focus:outline-none focus:ring-2 focus:ring-[var(--fm-focus-ring)]"
            />

            <button
              type="submit"
              disabled={loading || (!input.trim() && !attachBase64)}
              aria-label="Send message to Mitra"
              className="min-h-[44px] min-w-[44px] bg-[var(--fm-primary-bg)] hover:bg-[var(--fm-primary-hover)] text-[var(--fm-primary-fg)] rounded-md flex items-center justify-center disabled:opacity-50 transition-colors"
            >
              <Send className="w-4 h-4" />
            </button>
          </form>
        </aside>
      )}
    </>
  );
};
