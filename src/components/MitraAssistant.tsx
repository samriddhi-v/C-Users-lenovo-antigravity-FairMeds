import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  ArrowRight,
  CheckCircle2,
  Paperclip,
  Send,
} from 'lucide-react';
import { postJson } from '../lib/apiClient';
import { daysUntil } from '../lib/demoStore';
import { rankSuppliersDeterministically } from '../lib/fairReachRanking';
import {
  detectMitraLanguage,
  extractTrailingLanguageTag,
  getLanguageMeta,
  loadMitraResponsePreference,
  resolveMitraFallbackLang,
  saveMitraResponsePreference,
  subscribeMitraResponsePreference,
  type MitraResponseLanguageOption,
} from '../lib/mitraLanguage';
import type {
  AssistantDraftAction,
  DeliveryFeedbackRecord,
  InvoiceRecord,
  Language,
  MedicineBatch,
  MedicineItem,
  RescueCase,
  SupplierOrder,
  SupplierProfile,
} from '../types/fairmeds';
import { FloatingMitraShell } from './FloatingMitraShell';
import { MitraCharacter, type MitraExpression } from './MitraCharacter';
import { MitraLanguageSwitcher } from './MitraLanguageSwitcher';
import { MitraMarkdown } from './MitraMarkdown';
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
  deliveryFeedback?: DeliveryFeedbackRecord[];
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
  sourceLangCode?: string;
  sourceLangLabel?: string;
  note?: string;
  isLocalNotice?: boolean;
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
  deliveryFeedback = [],
  clinicRequirements,
  workspaceName,
  onExecuteDraftAction,
}) => {
  const [open, setOpen] = useState(false);
  const [expanded, setExpanded] = useState(false);
  const [input, setInput] = useState('');
  const [loading, setLoading] = useState(false);
  const [analyzingAttachment, setAnalyzingAttachment] = useState(false);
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
  const [responseLangPref, setResponseLangPref] =
    useState<MitraResponseLanguageOption | null>(() =>
      loadMitraResponsePreference('pharmacy')
    );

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
    return subscribeMitraResponsePreference('pharmacy', setResponseLangPref);
  }, []);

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
    : expressionOverride || (open ? 'attentive' : 'idle');

  const rankedSuppliers = useMemo(
    () => rankSuppliersDeterministically(suppliers, supplierOrders, deliveryFeedback),
    [suppliers, supplierOrders, deliveryFeedback]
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
        confirmedFeedbackCount: r.confirmedFeedbackCount,
        pendingFeedbackCount: r.pendingFeedbackCount,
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

  const buildHonestPharmacyFallback = (
    queryText: string,
    preferredCode?: string,
    voiceCode?: string
  ) => {
    const detected = detectMitraLanguage(queryText, lang);
    const resolved = resolveMitraFallbackLang(preferredCode, voiceCode, detected.code, lang);
    const lowCount = medicines.filter((m) => m.totalQty > 0 && m.totalQty <= m.reorderThreshold).length;
    const outCount = medicines.filter((m) => m.totalQty <= 0).length;
    const expCount = batches.filter(
      (b) => b.quantity > 0 && b.status !== 'rescued' && daysUntil(b.expiryDate) <= 90
    ).length;
    const openOrders = supplierOrders.filter((o) =>
      ['pending', 'ordered', 'partially_received', 'disputed'].includes(o.status)
    ).length;

    if (resolved.code === 'hi') {
      return {
        code: 'hi',
        label: 'Hindi',
        unsupportedNativeFallback: false,
        text: `लाइव AI सेवा अभी उपलब्ध नहीं है, पर आपके वास्तविक रिकॉर्ड का सारांश यह है:\n• कुल दवाइयाँ: ${medicines.length}\n• कम स्टॉक: ${lowCount}, समाप्त: ${outCount}\n• 90 दिनों में एक्सपायर होने वाले बैच: ${expCount}\n• खुले ऑर्डर: ${openOrders}`,
      };
    }
    if (resolved.code === 'hinglish') {
      return {
        code: 'hinglish',
        label: 'Hinglish',
        unsupportedNativeFallback: false,
        text: `Live AI abhi unavailable hai, par aapke real store records ka summary yeh hai:\n• Total medicines: ${medicines.length}\n• Low stock: ${lowCount}, Out of stock: ${outCount}\n• 90 din mein expire hone wale batches: ${expCount}\n• Pending/open orders: ${openOrders}`,
      };
    }
    return {
      code: resolved.code,
      label: resolved.label,
      unsupportedNativeFallback: resolved.unsupportedNativeFallback,
      text: `Live AI is unavailable right now, so here is a direct summary from your current records:\n• Total medicines: ${medicines.length}\n• Low stock: ${lowCount}, Out of stock: ${outCount}\n• Batches expiring within 90 days: ${expCount}\n• Open supplier orders: ${openOrders}`,
    };
  };

  const askMitra = async (
    textOverride?: string,
    voiceMeta?: VoiceTranscriptMeta,
    prefOverride?: MitraResponseLanguageOption | null,
    appendUserMessage = true
  ) => {
    const q = (textOverride ?? input).trim();
    if ((!q && !attachBase64) || loading) return;

    const currentAttachName = appendUserMessage ? attachName : '';
    const currentAttachBase64 = appendUserMessage ? attachBase64 : undefined;
    const currentAttachMime = appendUserMessage ? attachMime : undefined;
    const detected = detectMitraLanguage(q, lang);
    const userLangCode = voiceMeta?.detectedLanguage || detected.code;
    const userLangLabel = voiceMeta?.languageLabel || detected.label;
    const effectivePref = prefOverride !== undefined ? prefOverride : responseLangPref;

    const historySnapshot = messages.slice(-10).map((m) => ({
      role: m.role,
      text: m.text,
    }));

    if (appendUserMessage) {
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
    }
    setLoading(true);
    setAnalyzingAttachment(Boolean(currentAttachBase64));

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
        preferredLanguage: effectivePref?.code,
        preferredLanguageLabel: effectivePref?.label,
        currentSection,
        selectedContext,
        userRole,
        fileBase64: currentAttachBase64,
        mimeType: currentAttachMime,
        snapshot: liveSnapshot,
      });

      if (!data.reply || !data.reply.trim()) {
        const fb = buildHonestPharmacyFallback(q, effectivePref?.code, voiceMeta?.detectedLanguage);
        setMessages((prev) => [
          ...prev,
          {
            role: 'mitra',
            text: fb.text,
            langCode: effectivePref?.code || fb.code,
            langLabel: effectivePref?.label || fb.label,
            sourceLangCode: userLangCode,
            sourceLangLabel: userLangLabel,
            note: fb.unsupportedNativeFallback
              ? `Live AI unavailable in ${fb.label} right now — showing verified counts in English.`
              : lang === 'hi'
              ? 'लाइव AI उपलब्ध नहीं — केवल वास्तविक स्थानीय आंकड़े दिखाए गए हैं।'
              : 'Live AI unavailable — showing verified counts from your store records.',
          },
        ]);
        flashExpression('responding', 2800);
        return;
      }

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
          sourceLangCode: userLangCode,
          sourceLangLabel: userLangLabel,
          draftAction: data.draftAction || null,
        },
      ]);
      flashExpression('responding', 2800);
    } catch {
      const fb = buildHonestPharmacyFallback(q, effectivePref?.code, voiceMeta?.detectedLanguage);
      setMessages((prev) => [
        ...prev,
        {
          role: 'mitra',
          text: fb.text,
          langCode: effectivePref?.code || fb.code,
          langLabel: effectivePref?.label || fb.label,
          sourceLangCode: userLangCode,
          sourceLangLabel: userLangLabel,
          note: fb.unsupportedNativeFallback
            ? `Offline fallback — live AI unavailable in ${fb.label}, showing verified counts in English.`
            : lang === 'hi'
            ? 'ऑफ़लाइन फ़ॉलबैक — आपके वास्तविक रिकॉर्ड से सारांश।'
            : 'Offline fallback using verified store records.',
        },
      ]);
      flashExpression('responding', 2800);
    } finally {
      setLoading(false);
      setAnalyzingAttachment(false);
    }
  };

  const handleSelectResponseLanguage = (
    opt: MitraResponseLanguageOption,
    replyTurn: ChatTurn
  ) => {
    setResponseLangPref(opt);
    saveMitraResponsePreference('pharmacy', opt);
    if ((replyTurn.langCode || '').toLowerCase() === opt.code.toLowerCase() || loading) {
      return;
    }
    const prompt = `Please reply naturally in ${opt.label} with the same friendly helpful tone:\n${replyTurn.text}`;
    void askMitra(prompt, undefined, opt, false);
  };

  const suggestions = (SECTION_SUGGESTIONS[currentSection] || SECTION_SUGGESTIONS.home)[lang];

  const thinkingStatusText = voiceActive.transcribing
    ? lang === 'hi'
      ? 'आवाज़ पढ़ रहा हूँ...'
      : 'Transcribing voice...'
    : analyzingAttachment
    ? lang === 'hi'
      ? 'अटैचमेंट पढ़ रहा हूँ...'
      : 'Reading your attachment...'
    : lang === 'hi'
    ? 'सोच रहा हूँ...'
    : 'Thinking...';

  const expressionStatusText =
    activeExpression === 'listening'
      ? lang === 'hi'
        ? 'सुन रहा हूँ...'
        : 'Listening...'
      : activeExpression === 'thinking'
      ? thinkingStatusText
      : activeExpression === 'success'
      ? lang === 'hi'
        ? 'तैयार है'
        : 'Done'
      : selectedContext?.medicineName
      ? `Focused on: ${selectedContext.medicineName}${
          selectedContext.batchNumber ? ` (${selectedContext.batchNumber})` : ''
        }`
      : lang === 'hi'
      ? 'सभी भाषाओं में उपलब्ध'
      : 'All languages supported';

  const attentionCount = useMemo(() => {
    const lowStock = medicines.filter((m) => m.totalQty > 0 && m.totalQty <= m.reorderThreshold).length;
    const outOfStock = medicines.filter((m) => m.totalQty <= 0).length;
    const expiryRisk = batches.filter(
      (b) => b.quantity > 0 && b.status !== 'rescued' && daysUntil(b.expiryDate) <= 90
    ).length;
    const pendingInvoices = invoices.filter((i) => i.status === 'pending_verification').length;
    return lowStock + outOfStock + expiryRisk + pendingInvoices;
  }, [medicines, batches, invoices]);

  return (
    <FloatingMitraShell
      open={open}
      onOpenChange={setOpen}
      expanded={expanded}
      onExpandedChange={setExpanded}
      dialogId="pharmacy-mitra-dialog"
      ariaLabel={lang === 'hi' ? 'मित्र AI साथी' : 'Mitra AI Companion'}
      avatarLabel={lang === 'hi' ? 'मित्र से पूछें' : 'Ask Mitra'}
      avatarTooltip={
        lang === 'hi'
          ? 'मित्र से पूछें · खिसकाने के लिए ड्रैग करें'
          : 'Ask Mitra · Drag to move'
      }
      expression={open ? activeExpression : 'idle'}
      reduceMotion={reduceMotion}
      badgeCount={attentionCount}
      badgeAriaLabel={
        lang === 'hi'
          ? `${attentionCount} आइटम पर ध्यान देने की आवश्यकता है`
          : `${attentionCount} items need attention`
      }
      minimizeLabel={lang === 'hi' ? 'मित्र छोटा करें' : 'Minimize Mitra'}
      closeLabel={lang === 'hi' ? 'मित्र बंद करें' : 'Close Mitra'}
      expandLabel={lang === 'hi' ? 'विंडो बड़ी करें' : 'Expand assistant window'}
      compactLabel={lang === 'hi' ? 'विंडो छोटी करें' : 'Compact assistant window'}
      dragHintLabel={lang === 'hi' ? 'मित्र को घुमाने के लिए ड्रैग करें' : 'Drag to move Mitra'}
      headerContent={
        <div className="flex items-center gap-2.5 min-w-0">
          <div className="w-10 h-10 rounded-full bg-gradient-to-br from-[#FFFDF9] via-[#F7EEFF] to-[#FFEFD4] ring-1 ring-[#F7D179]/85 shadow-[inset_0_1px_2px_rgba(255,255,255,0.92)] flex items-center justify-center shrink-0">
            <MitraCharacter
              expression={activeExpression}
              size="sm"
              reduceMotion={reduceMotion}
            />
          </div>
          <div className="min-w-0 text-[#F2F8F9]">
            <p className="text-sm sm:text-[0.9375rem] font-semibold tracking-tight truncate font-display leading-tight">
              {lang === 'hi' ? 'मित्र · आपका साथी' : 'Mitra · FairMeds'}
            </p>
            <p className="text-[11px] text-[#DAECEF] mt-0.5 truncate">{expressionStatusText}</p>
          </div>
        </div>
      }
      subHeader={
        <div className="px-3.5 py-1.5 bg-[var(--fm-surface-2)] border-b border-[var(--fm-border)] text-[11px] text-[var(--fm-text-soft)] flex items-center justify-between gap-2 shrink-0">
          <span className="inline-flex items-center gap-1.5 truncate">
            <span className="w-1.5 h-1.5 rounded-full bg-[var(--fm-cyan)] shrink-0" aria-hidden="true" />
            <span className="truncate">
              {lang === 'hi'
                ? 'पुष्टि के बिना कोई स्टॉक बदलाव नहीं'
                : 'Always confirms before changing stock'}
            </span>
          </span>
          {attentionCount > 0 && (
            <span className="text-[10px] font-semibold px-1.5 py-0.5 rounded bg-[var(--fm-warn-bg)] text-[var(--fm-warn-fg)] border border-[var(--fm-warn-border)] tabular-nums shrink-0">
              {attentionCount} {lang === 'hi' ? 'ध्यान दें' : 'alerts'}
            </span>
          )}
        </div>
      }
    >
      {/* Conversation History */}
      <div
        ref={scrollRef}
        role="log"
        aria-live="polite"
        aria-label={lang === 'hi' ? 'मित्र वार्तालाप' : 'Mitra conversation'}
        className="p-3.5 sm:p-4 space-y-3 overflow-y-auto flex-1 bg-[var(--fm-bg)]"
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
                <div className="w-7 h-7 rounded-full bg-[#FFF7EA] border border-[#E6B86C]/55 flex items-center justify-center shrink-0 mb-0.5">
                  <MitraCharacter expression="idle" size="xs" reduceMotion={reduceMotion} />
                </div>
              )}
              <div
                className={`px-3.5 py-2.5 rounded-2xl text-[0.8125rem] sm:text-sm leading-relaxed ${
                  m.role === 'user'
                    ? 'text-[var(--fm-primary-fg)] rounded-br-sm shadow-sm'
                    : 'bg-[var(--fm-surface)] border border-[var(--fm-border)] text-[var(--fm-text)] rounded-bl-sm shadow-[var(--fm-shadow)]'
                }`}
                style={
                  m.role === 'user'
                    ? { background: 'var(--fm-gradient-brand)' }
                    : undefined
                }
              >
                {m.attachmentName && (
                  <p className="text-[11px] opacity-85 mb-1 font-mono">
                    Attachment: {m.attachmentName}
                  </p>
                )}
                {m.role === 'mitra' ? (
                  <MitraMarkdown text={m.text} />
                ) : (
                  <p className="whitespace-pre-wrap">{m.text}</p>
                )}
                {m.note && (
                  <p className="mt-1.5 pt-1.5 border-t border-[var(--fm-border)] text-[10px] text-[var(--fm-muted)]">
                    {m.note}
                  </p>
                )}
                {m.role === 'mitra' && !m.isLocalNotice && (
                  <div className="mt-2 pt-1.5 border-t border-[var(--fm-border)] flex flex-wrap items-center justify-between gap-2">
                    <MitraSpeakButton text={m.text} langCode={m.langCode} />
                    <MitraLanguageSwitcher
                      detectedCode={m.sourceLangCode || m.langCode}
                      detectedLabel={m.sourceLangLabel || m.langLabel}
                      activeCode={m.langCode}
                      activeLabel={m.langLabel}
                      disabled={loading}
                      onSelect={(opt) => handleSelectResponseLanguage(opt, m)}
                    />
                  </div>
                )}
              </div>
            </div>

            {/* Controlled Draft / Navigation Confirmation Card */}
            {m.role === 'mitra' && m.draftAction && (
              <div className="mt-2 max-w-[90%] bg-[var(--fm-warn-bg)] border border-[var(--fm-warn-border)] rounded-xl p-3 text-xs space-y-2">
                <p className="font-semibold text-[var(--fm-warn-fg)] flex items-center gap-1.5">
                  <CheckCircle2 className="w-3.5 h-3.5 shrink-0 text-[var(--fm-accent)]" />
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
                  <p className="text-[var(--fm-text)] font-mono text-[11px]">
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
                  <p className="text-[var(--fm-text)] font-mono text-[11px]">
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
                  className="min-h-[36px] px-3.5 py-1.5 bg-[var(--fm-primary-bg)] hover:bg-[var(--fm-primary-hover)] text-[var(--fm-primary-fg)] rounded-lg text-[11px] font-semibold inline-flex items-center gap-1.5 cursor-pointer transition-colors"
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
          <div className="flex items-center gap-2.5 text-xs text-[var(--fm-text-soft)] bg-[var(--fm-surface)] border border-[var(--fm-border)] rounded-xl px-3.5 py-2.5 w-fit">
            <MitraCharacter expression="thinking" size="xs" reduceMotion={reduceMotion} />
            <span>{thinkingStatusText}</span>
          </div>
        )}
      </div>

      {/* Page-Specific Contextual Prompts */}
      <div className="px-3 py-2 bg-[var(--fm-surface-2)] border-t border-[var(--fm-border)] flex flex-wrap gap-1.5 shrink-0">
        {suggestions.map((opt) => (
          <button
            key={opt}
            type="button"
            disabled={loading}
            onClick={() => askMitra(opt)}
            className="text-left text-[11px] font-medium px-2.5 py-1.5 bg-[var(--fm-surface)] hover:bg-[var(--fm-cyan-bg)] hover:border-[var(--fm-cyan-border)] border border-[var(--fm-border)] text-[var(--fm-text)] rounded-lg transition-colors cursor-pointer disabled:opacity-50"
          >
            {opt}
          </button>
        ))}
      </div>

      {/* Attachment Preview Chip */}
      {attachName && (
        <div className="px-3 py-1.5 bg-[var(--fm-cyan-bg)] border-t border-[var(--fm-cyan-border)] flex items-center justify-between text-[11px] text-[var(--fm-heading)] shrink-0">
          <span className="truncate">Attached: {attachName}</span>
          <button
            type="button"
            onClick={() => {
              setAttachName('');
              setAttachBase64(undefined);
              setAttachMime(undefined);
            }}
            className="underline ml-2 shrink-0 cursor-pointer"
          >
            Remove
          </button>
        </div>
      )}

      {/* Input Composer: Attachment + Voice + Input + Send */}
      <form
        onSubmit={(e) => {
          e.preventDefault();
          askMitra();
        }}
        className="p-2.5 pb-[max(0.625rem,env(safe-area-inset-bottom))] bg-[var(--fm-surface)] border-t border-[var(--fm-border)] flex items-center gap-1.5 shrink-0"
      >
        <label
          title="Attach medicine strip, bill, or prescription image/PDF"
          className="min-h-[42px] min-w-[40px] bg-[var(--fm-surface-2)] hover:bg-[var(--fm-hover)] border border-[var(--fm-border-strong)] rounded-lg flex items-center justify-center cursor-pointer text-[var(--fm-text)] transition-colors shrink-0"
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
          onError={(err) => {
            const code = responseLangPref?.code || lang;
            setMessages((prev) => [
              ...prev,
              {
                role: 'mitra',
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
            lang === 'hi'
              ? 'अपनी पसंदीदा भाषा में मित्र से संदेश लिखें'
              : 'Type a message to Mitra in your preferred language'
          }
          placeholder={
            lang === 'hi'
              ? 'अपनी पसंदीदा भाषा में मित्र से कुछ भी पूछें...'
              : 'Ask Mitra anything in your preferred language...'
          }
          className="flex-1 min-w-0 min-h-[42px] px-3 bg-[var(--fm-input-bg)] border border-[var(--fm-border-strong)] rounded-lg text-sm text-[var(--fm-text)] placeholder:text-[var(--fm-muted)] focus:outline-none focus:ring-2 focus:ring-[var(--fm-focus-ring)]"
        />

        <button
          type="submit"
          disabled={loading || (!input.trim() && !attachBase64)}
          aria-label="Send message to Mitra"
          className="min-h-[42px] min-w-[42px] bg-[var(--fm-primary-bg)] hover:bg-[var(--fm-primary-hover)] text-[var(--fm-primary-fg)] rounded-lg flex items-center justify-center disabled:opacity-50 transition-colors cursor-pointer shrink-0"
        >
          <Send className="w-4 h-4" />
        </button>
      </form>
    </FloatingMitraShell>
  );
};
