/**
 * Multilingual detection, language-tag parsing, and honest browser SpeechSynthesis
 * helpers for Mitra across Pharmacy, Clinic, and Patient workspaces.
 */

export type MitraLanguageCode =
  | 'en'
  | 'hi'
  | 'hinglish'
  | 'bn'
  | 'ta'
  | 'te'
  | 'mr'
  | 'gu'
  | 'kn'
  | 'ml'
  | 'pa'
  | 'or'
  | 'ur'
  | 'unknown';

export interface DetectedMitraLanguage {
  code: MitraLanguageCode;
  label: string;
  bcp47: string;
  isMixed: boolean;
  uncertain: boolean;
  explicitRequest: boolean;
}

const LANG_META: Record<MitraLanguageCode, { label: string; bcp47: string }> = {
  en: { label: 'English', bcp47: 'en-IN' },
  hi: { label: 'Hindi', bcp47: 'hi-IN' },
  hinglish: { label: 'Hinglish', bcp47: 'hi-IN' },
  bn: { label: 'Bengali', bcp47: 'bn-IN' },
  ta: { label: 'Tamil', bcp47: 'ta-IN' },
  te: { label: 'Telugu', bcp47: 'te-IN' },
  mr: { label: 'Marathi', bcp47: 'mr-IN' },
  gu: { label: 'Gujarati', bcp47: 'gu-IN' },
  kn: { label: 'Kannada', bcp47: 'kn-IN' },
  ml: { label: 'Malayalam', bcp47: 'ml-IN' },
  pa: { label: 'Punjabi', bcp47: 'pa-IN' },
  or: { label: 'Odia', bcp47: 'or-IN' },
  ur: { label: 'Urdu', bcp47: 'ur-IN' },
  unknown: { label: 'Auto', bcp47: 'en-IN' },
};

const HINGLISH_MARKERS = new Set([
  'aaj',
  'ab',
  'abhi',
  'aur',
  'batao',
  'bataiye',
  'bache',
  'bacha',
  'bhi',
  'chahiye',
  'dawai',
  'dawaiyan',
  'dawaiya',
  'dawa',
  'dekho',
  'dikhao',
  'dikhaiye',
  'dukaan',
  'hai',
  'hain',
  'ho',
  'hogi',
  'hone',
  'hua',
  'hui',
  'jaana',
  'ka',
  'kab',
  'kaisa',
  'kaise',
  'kam',
  'kar',
  'karo',
  'karna',
  'ke',
  'khatam',
  'ki',
  'kis',
  'kitna',
  'kitne',
  'kitni',
  'ko',
  'koi',
  'kuch',
  'kya',
  'kyun',
  'maang',
  'mein',
  'mera',
  'mere',
  'meri',
  'mil',
  'milegi',
  'milega',
  'mujhe',
  'nahi',
  'nahin',
  'naya',
  'nayi',
  'paas',
  'par',
  'pe',
  'pooch',
  'purana',
  'sab',
  'se',
  'sirf',
  'theek',
  'tum',
  'wala',
  'wali',
  'wale',
  'yaar',
]);

const MARATHI_DEVANAGARI_HINTS = new Set(['आहे', 'आहेत', 'नाही', 'माझ्या', 'किती', 'सांगा', 'औषध', 'औषधे', 'कमी', 'दुकान']);

const EXPLICIT_LANG_PATTERNS: Array<{ code: MitraLanguageCode; regex: RegExp }> = [
  { code: 'en', regex: /\b(in english|english mein|answer in english|reply in english|speak english)\b/i },
  { code: 'hi', regex: /\b(in hindi|hindi mein|hindi me|answer in hindi|reply in hindi|हिंदी में)\b/i },
  { code: 'hinglish', regex: /\b(in hinglish|hinglish mein|hinglish me)\b/i },
  { code: 'bn', regex: /\b(in bengali|in bangla|bangla te|bengali mein|বাংলায়|বাংলায়)\b/i },
  { code: 'ta', regex: /\b(in tamil|tamil la|தமிழில்)\b/i },
  { code: 'te', regex: /\b(in telugu|telugu lo|తెలుగులో)\b/i },
  { code: 'mr', regex: /\b(in marathi|marathi madhe|मराठीत|मराठी मध्ये)\b/i },
  { code: 'gu', regex: /\b(in gujarati|gujarati ma|ગુજરાતીમાં)\b/i },
  { code: 'kn', regex: /\b(in kannada|kannada dalli|ಕನ್ನಡದಲ್ಲಿ)\b/i },
  { code: 'ml', regex: /\b(in malayalam|malayalam il|മലയാളത്തിൽ)\b/i },
  { code: 'pa', regex: /\b(in punjabi|punjabi vich|ਪੰਜਾਬੀ ਵਿੱਚ)\b/i },
  { code: 'or', regex: /\b(in odia|in oriya|odia re|ଓଡ଼ିଆରେ)\b/i },
  { code: 'ur', regex: /\b(in urdu|urdu mein|اردو میں)\b/i },
];

export function getLanguageMeta(code: string | undefined): { label: string; bcp47: string } {
  if (!code) return LANG_META.en;
  const key = code.toLowerCase() as MitraLanguageCode;
  return LANG_META[key] || LANG_META.unknown;
}

/**
 * Detect user message language deterministically for immediate UI/fallback hints
 * and to supplement server-side LLM language understanding.
 */
export function detectMitraLanguage(
  text: string,
  fallbackLang: 'en' | 'hi' = 'en'
): DetectedMitraLanguage {
  const trimmed = (text || '').trim();
  if (!trimmed) {
    const meta = LANG_META[fallbackLang];
    return {
      code: fallbackLang,
      label: meta.label,
      bcp47: meta.bcp47,
      isMixed: false,
      uncertain: true,
      explicitRequest: false,
    };
  }

  // 1. Honor explicit user language switch requests first.
  for (const rule of EXPLICIT_LANG_PATTERNS) {
    if (rule.regex.test(trimmed)) {
      const meta = LANG_META[rule.code];
      return {
        code: rule.code,
        label: meta.label,
        bcp47: meta.bcp47,
        isMixed: false,
        uncertain: false,
        explicitRequest: true,
      };
    }
  }

  const hasLatin = /[A-Za-z]/.test(trimmed);

  // 2. Native Indian scripts
  if (/[\u0980-\u09FF]/.test(trimmed)) {
    return { code: 'bn', ...LANG_META.bn, isMixed: hasLatin, uncertain: false, explicitRequest: false };
  }
  if (/[\u0B80-\u0BFF]/.test(trimmed)) {
    return { code: 'ta', ...LANG_META.ta, isMixed: hasLatin, uncertain: false, explicitRequest: false };
  }
  if (/[\u0C00-\u0C7F]/.test(trimmed)) {
    return { code: 'te', ...LANG_META.te, isMixed: hasLatin, uncertain: false, explicitRequest: false };
  }
  if (/[\u0A80-\u0AFF]/.test(trimmed)) {
    return { code: 'gu', ...LANG_META.gu, isMixed: hasLatin, uncertain: false, explicitRequest: false };
  }
  if (/[\u0C80-\u0CFF]/.test(trimmed)) {
    return { code: 'kn', ...LANG_META.kn, isMixed: hasLatin, uncertain: false, explicitRequest: false };
  }
  if (/[\u0D00-\u0D7F]/.test(trimmed)) {
    return { code: 'ml', ...LANG_META.ml, isMixed: hasLatin, uncertain: false, explicitRequest: false };
  }
  if (/[\u0A00-\u0A7F]/.test(trimmed)) {
    return { code: 'pa', ...LANG_META.pa, isMixed: hasLatin, uncertain: false, explicitRequest: false };
  }
  if (/[\u0B00-\u0B7F]/.test(trimmed)) {
    return { code: 'or', ...LANG_META.or, isMixed: hasLatin, uncertain: false, explicitRequest: false };
  }
  if (/[\u0600-\u06FF]/.test(trimmed)) {
    return { code: 'ur', ...LANG_META.ur, isMixed: hasLatin, uncertain: false, explicitRequest: false };
  }
  if (/[\u0900-\u097F]/.test(trimmed)) {
    const devWords = trimmed.split(/\s+/);
    const marathiHits = devWords.filter((w) => MARATHI_DEVANAGARI_HINTS.has(w)).length;
    if (marathiHits >= 1 && /[ळ]/.test(trimmed)) {
      return { code: 'mr', ...LANG_META.mr, isMixed: hasLatin, uncertain: false, explicitRequest: false };
    }
    if (marathiHits >= 2) {
      return { code: 'mr', ...LANG_META.mr, isMixed: hasLatin, uncertain: false, explicitRequest: false };
    }
    return { code: 'hi', ...LANG_META.hi, isMixed: hasLatin, uncertain: false, explicitRequest: false };
  }

  // 3. Latin script: distinguish Hinglish / Romanised Hindi vs English
  const words = trimmed
    .toLowerCase()
    .replace(/[^a-z\s]/g, ' ')
    .split(/\s+/)
    .filter(Boolean);

  if (words.length === 0) {
    const meta = LANG_META[fallbackLang];
    return {
      code: 'unknown',
      label: meta.label,
      bcp47: meta.bcp47,
      isMixed: false,
      uncertain: true,
      explicitRequest: false,
    };
  }

  const hinglishHits = words.filter((w) => HINGLISH_MARKERS.has(w)).length;
  const ratio = hinglishHits / words.length;

  if (hinglishHits >= 2 || (hinglishHits >= 1 && ratio >= 0.2)) {
    const hasEnglishDomainWords = words.some((w) =>
      [
        'stock',
        'expiry',
        'expire',
        'expired',
        'low',
        'order',
        'orders',
        'supplier',
        'suppliers',
        'invoice',
        'medicines',
        'medicine',
        'report',
        'reports',
        'pending',
        'show',
        'check',
        'add',
        'batch',
        'batches',
        'rescue',
        'pharmacy',
        'clinic',
        'available',
      ].includes(w)
    );
    return {
      code: 'hinglish',
      label: hasEnglishDomainWords ? 'Hinglish' : 'Romanised Hindi',
      bcp47: 'hi-IN',
      isMixed: hasEnglishDomainWords,
      uncertain: false,
      explicitRequest: false,
    };
  }

  const englishHits = words.filter((w) =>
    [
      'the',
      'is',
      'are',
      'what',
      'which',
      'show',
      'list',
      'find',
      'check',
      'how',
      'many',
      'pending',
      'low',
      'stock',
      'expiring',
      'expired',
      'orders',
      'supplier',
      'suppliers',
      'available',
      'medicine',
      'medicines',
      'please',
      'help',
      'report',
      'summary',
      'me',
      'my',
    ].includes(w)
  ).length;

  if (englishHits >= 1 || words.length >= 2) {
    return {
      code: 'en',
      ...LANG_META.en,
      isMixed: false,
      uncertain: false,
      explicitRequest: false,
    };
  }

  // Single ambiguous Latin word (e.g. "Dolo" or "hmm")
  const meta = LANG_META[fallbackLang];
  return {
    code: fallbackLang,
    label: meta.label,
    bcp47: meta.bcp47,
    isMixed: false,
    uncertain: words.length === 1 && !['hi', 'hello', 'namaste', 'help'].includes(words[0]),
    explicitRequest: false,
  };
}

/**
 * Strip optional trailing [[LANG:code|label]] metadata marker emitted by the server
 * assistant prompt so the user sees only clean natural prose.
 */
export function extractTrailingLanguageTag(raw: string): {
  text: string;
  code?: string;
  label?: string;
} {
  const match = raw.match(/\s*\[\[LANG:([a-zA-Z_-]+)\|([^\]]+)\]\]\s*$/);
  if (!match) return { text: raw.trim() };
  return {
    text: raw.slice(0, match.index).trim(),
    code: match[1].toLowerCase(),
    label: match[2].trim(),
  };
}

/** Check whether browser SpeechSynthesis actually has a usable voice for a BCP-47 language tag. */
export function findSpeechSynthesisVoice(bcp47: string): {
  supported: boolean;
  voice: SpeechSynthesisVoice | null;
  exactLocaleMatch: boolean;
} {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return { supported: false, voice: null, exactLocaleMatch: false };
  }
  const voices = window.speechSynthesis.getVoices();
  if (!voices || voices.length === 0) {
    return { supported: true, voice: null, exactLocaleMatch: false };
  }
  const target = (bcp47 || 'en-IN').toLowerCase();
  const base = target.split('-')[0];

  const exact = voices.find((v) => v.lang.toLowerCase() === target);
  if (exact) return { supported: true, voice: exact, exactLocaleMatch: true };

  const prefix = voices.find((v) => v.lang.toLowerCase().startsWith(`${base}-`) || v.lang.toLowerCase() === base);
  if (prefix) return { supported: true, voice: prefix, exactLocaleMatch: false };

  return { supported: true, voice: null, exactLocaleMatch: false };
}

/**
 * Speak Mitra text aloud using the browser's native speechSynthesis API.
 * Honestly reports when no matching voice is installed on the user's device.
 */
export function speakMitraReply(
  text: string,
  langCode: string | undefined,
  onEnd?: () => void
): { started: boolean; error?: string } {
  if (typeof window === 'undefined' || !('speechSynthesis' in window)) {
    return {
      started: false,
      error: 'Voice playback is not supported in this browser.',
    };
  }
  const clean = text.trim();
  if (!clean) return { started: false, error: 'Nothing to read aloud.' };

  const meta = getLanguageMeta(langCode);
  const { voice } = findSpeechSynthesisVoice(meta.bcp47);

  // Never pretend a regional language voice exists when the browser has none.
  const baseCode = meta.bcp47.split('-')[0];
  if (!voice && baseCode !== 'en' && window.speechSynthesis.getVoices().length > 0) {
    return {
      started: false,
      error: `Your browser does not have a ${meta.label} voice installed for read-aloud.`,
    };
  }

  try {
    window.speechSynthesis.cancel();
    const utterance = new SpeechSynthesisUtterance(clean);
    utterance.lang = voice?.lang || meta.bcp47;
    if (voice) utterance.voice = voice;
    utterance.rate = 0.98;
    utterance.onend = () => onEnd?.();
    utterance.onerror = () => onEnd?.();
    window.speechSynthesis.speak(utterance);
    return { started: true };
  } catch {
    return {
      started: false,
      error: 'Could not start voice playback on this device.',
    };
  }
}

export function stopMitraSpeech(): void {
  if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
    try {
      window.speechSynthesis.cancel();
    } catch {
      // ignore cancel errors
    }
  }
}
