import {
  GoogleGenAI,
  type Content,
  type FunctionCall,
  type FunctionDeclaration,
  type GenerateContentResponse,
} from "@google/genai";
import {
  detectMitraLanguage,
  extractTrailingLanguageTag,
  getLanguageMeta,
} from "../lib/mitraLanguage.ts";
import { isSafeHttpUrl } from "../lib/medicineSearch.ts";

export type AiActionName =
  | "identify-medicine"
  | "extract-invoice"
  | "transcribe-audio"
  | "voice-stock"
  | "scan-prescription"
  | "interpret-pool-demand"
  | "medicine-discover"
  | "assistant";

export interface AiHandlerResult {
  status: number;
  body: Record<string, unknown>;
}

const DEFAULT_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash";
const DISCOVERY_MODEL = "gemini-helium";
const FALLBACK_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3-flash-preview",
  "gemini-flash-latest",
];

const INDIAN_MEDICINE_VOCAB = `Common Indian pharmacy medicines & terminology:
Dolo 650, Calpol, Crocin Advance, Paracetamol IP, Augmentin 625 Duo, Moxikind-CV, Clavam, Amoxycillin + Clavulanic Acid,
Pan-D, Pantocid-D, Pantoprazole + Domperidone, Telma 40, Telmisartan, Glycomet-GP 1, Glimepiride + Metformin,
Azithral 500, Azee 500, Azithromycin, Montair LC, Montelukast + Levocetirizine, Shelcal 500, Ascoril LS,
strip, patta, box, bottle, tube, vial, batch no, expiry, MRP, PTR.`;

// Bounded in-memory TTL cache for external Google medicine discovery queries.
interface DiscoveryCacheEntry {
  expiresAt: number;
  payload: Record<string, unknown>;
}
const DISCOVERY_CACHE_TTL_MS = 10 * 60 * 1000;
const DISCOVERY_CACHE_MAX = 200;
const discoveryCache = new Map<string, DiscoveryCacheEntry>();

function isAiKeyConfigured(): boolean {
  const apiKey = process.env.GEMINI_API_KEY;
  return Boolean(apiKey && apiKey.trim() && apiKey !== "MY_GEMINI_API_KEY");
}

function getAiClient(): GoogleGenAI {
  if (!isAiKeyConfigured()) {
    throw new Error("GEMINI_API_KEY is not configured on the server.");
  }
  return new GoogleGenAI({
    apiKey: process.env.GEMINI_API_KEY,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

function parseJsonResponse<T>(rawText: string | undefined, fallback: T): T {
  if (!rawText) return fallback;
  const trimmed = rawText.trim();
  const clean = trimmed
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();
  try {
    return JSON.parse(clean) as T;
  } catch {
    const start = clean.indexOf("{");
    const end = clean.lastIndexOf("}");
    if (start >= 0 && end > start) {
      try {
        return JSON.parse(clean.slice(start, end + 1)) as T;
      } catch {
        return fallback;
      }
    }
    return fallback;
  }
}

function extractTextParts(response: GenerateContentResponse): string {
  const parts = response.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return "";
  return parts
    .filter((p) => p && typeof p.text === "string" && !p.thought)
    .map((p) => p.text as string)
    .join("")
    .trim();
}

function extractFunctionCalls(response: GenerateContentResponse): FunctionCall[] {
  if (Array.isArray(response.functionCalls) && response.functionCalls.length > 0) {
    return response.functionCalls;
  }
  const parts = response.candidates?.[0]?.content?.parts;
  if (!Array.isArray(parts)) return [];
  return parts
    .filter((p) => p && p.functionCall && typeof p.functionCall === "object")
    .map((p) => p.functionCall as FunctionCall);
}

async function generateWithFallback(
  ai: GoogleGenAI,
  params: Parameters<GoogleGenAI["models"]["generateContent"]>[0],
  preferredModels?: string[]
) {
  const candidates = Array.from(
    new Set([...(preferredModels || [params.model]), ...FALLBACK_MODELS])
  );
  let lastErr: unknown;

  for (const modelName of candidates) {
    try {
      const response = await ai.models.generateContent({
        ...params,
        model: modelName,
        config: {
          ...params.config,
          abortSignal: AbortSignal.timeout(15000),
        },
      });
      return { response, modelUsed: modelName };
    } catch (err) {
      lastErr = err;
      const msg = err instanceof Error ? err.message : String(err);
      const retryable =
        msg.includes("not found") ||
        msg.includes("404") ||
        msg.includes("NOT_FOUND") ||
        msg.includes("429") ||
        msg.includes("RESOURCE_EXHAUSTED") ||
        msg.includes("503") ||
        msg.includes("UNAVAILABLE") ||
        msg.includes("high demand") ||
        msg.includes("overloaded") ||
        msg.includes("aborted") ||
        msg.includes("TimeoutError");
      if (!retryable) {
        throw err;
      }
    }
  }
  throw lastErr;
}

function buildMediaParts(fileBase64?: string, mimeType?: string) {
  const parts: Array<Record<string, unknown>> = [];
  if (fileBase64 && mimeType) {
    const cleanB64 = fileBase64.includes(",") ? fileBase64.split(",")[1] : fileBase64;
    if (mimeType.startsWith("image/") || mimeType === "application/pdf" || mimeType.startsWith("audio/")) {
      parts.push({
        inlineData: {
          mimeType,
          data: cleanB64,
        },
      });
    }
  }
  return parts;
}

async function handleIdentifyMedicine(body: Record<string, unknown>): Promise<AiHandlerResult> {
  const fileBase64 = typeof body.fileBase64 === "string" ? body.fileBase64 : undefined;
  const mimeType = typeof body.mimeType === "string" ? body.mimeType : undefined;
  const queryText = typeof body.queryText === "string" ? body.queryText : undefined;

  if (!fileBase64 && (!queryText || !queryText.trim())) {
    return { status: 400, body: { error: "Provide a medicine image or search query." } };
  }

  const ai = getAiClient();
  const parts: Array<Record<string, unknown>> = [
    ...buildMediaParts(fileBase64, mimeType),
    {
      text: `You are an Indian pharmacy medicine packaging and label reader.
${queryText ? `User query / context: "${queryText.trim()}"` : ""}
${INDIAN_MEDICINE_VOCAB}

Rules:
1. Extract ONLY what is visibly present or clearly known from standard Indian product names.
2. NEVER invent or guess a batchNumber, expiryDate, or MRP if not legible or provided — leave them empty ("") or null and list them in uncertainFields.
3. Convert readable expiry dates like "08/2027" or "AUG 27" to YYYY-MM-DD (e.g. 2027-08-28). If illegible, leave "" and add "expiryDate" to uncertainFields.
4. This does NOT verify authenticity; only extract label details.`,
    },
  ];

  const { response } = await generateWithFallback(ai, {
    model: DEFAULT_MODEL,
    contents: [{ role: "user", parts: parts as never }],
    config: {
      responseMimeType: "application/json",
      responseJsonSchema: {
        type: "object",
        properties: {
          brandName: { type: "string" },
          genericComposition: { type: "string" },
          strength: { type: "string" },
          dosageForm: { type: "string" },
          packSize: { type: "string" },
          manufacturer: { type: "string" },
          batchNumber: { type: "string" },
          expiryDate: { type: "string" },
          mrp: { type: "number" },
          uncertainFields: { type: "array", items: { type: "string" } },
        },
        required: ["brandName", "genericComposition", "strength", "dosageForm", "uncertainFields"],
      },
    },
  });

  const parsed = parseJsonResponse(extractTextParts(response), {
    brandName: "",
    genericComposition: "",
    strength: "",
    dosageForm: "",
    packSize: "",
    manufacturer: "",
    batchNumber: "",
    expiryDate: "",
    mrp: null as number | null,
    uncertainFields: ["brandName"],
  });

  return {
    status: 200,
    body: {
      ...parsed,
      authenticityNotice:
        "Visual extraction assists inventory data entry only and does not verify medicine authenticity.",
    },
  };
}

async function handleExtractInvoice(body: Record<string, unknown>): Promise<AiHandlerResult> {
  const fileBase64 = typeof body.fileBase64 === "string" ? body.fileBase64 : undefined;
  const mimeType = typeof body.mimeType === "string" ? body.mimeType : undefined;
  const textContent = typeof body.textContent === "string" ? body.textContent : undefined;
  const filename = typeof body.filename === "string" ? body.filename : undefined;

  if (!fileBase64 && !textContent) {
    return { status: 400, body: { error: "Please upload an invoice file or paste invoice text." } };
  }

  const ai = getAiClient();
  const prompt = `You are a medical pharmacy invoice extraction specialist in India.
Extract the supplier invoice metadata and every medicine line item.
${INDIAN_MEDICINE_VOCAB}
Strict extraction rules:
- expiryDate in YYYY-MM-DD (if month/year like 08/2027, use 2027-08-28). If unreadable or missing, return "" and include "expiryDate" in that item's uncertainFields.
- If batchNumber, quantity, purchasePrice, or mrp is unreadable or missing, do NOT invent a number — return "" or 0 and add the field name to uncertainFields.
- dosageForm as Tablet, Capsule, Syrup, Injection, Gel, Drops, or Powder.
- Include packSize if printed (e.g., "15s", "10s", "100 ml").
Filename: ${filename || "uploaded-invoice"}`;

  const parts: Array<Record<string, unknown>> = [...buildMediaParts(fileBase64, mimeType)];
  if (textContent) {
    parts.push({ text: `Invoice / Spreadsheet Data:\n${textContent.slice(0, 20000)}` });
  }
  parts.push({ text: prompt });

  const { response } = await generateWithFallback(ai, {
    model: DEFAULT_MODEL,
    contents: [{ role: "user", parts: parts as never }],
    config: {
      responseMimeType: "application/json",
      responseJsonSchema: {
        type: "object",
        properties: {
          invoiceNumber: { type: "string" },
          supplierName: { type: "string" },
          invoiceDate: { type: "string" },
          totalAmount: { type: "number" },
          notes: { type: "string" },
          items: {
            type: "array",
            items: {
              type: "object",
              properties: {
                brandName: { type: "string" },
                composition: { type: "string" },
                strength: { type: "string" },
                dosageForm: { type: "string" },
                packSize: { type: "string" },
                manufacturer: { type: "string" },
                batchNumber: { type: "string" },
                expiryDate: { type: "string" },
                quantity: { type: "number" },
                purchasePrice: { type: "number" },
                mrp: { type: "number" },
                confidenceNote: { type: "string" },
                uncertainFields: { type: "array", items: { type: "string" } },
              },
              required: [
                "brandName",
                "composition",
                "strength",
                "dosageForm",
                "batchNumber",
                "expiryDate",
                "quantity",
                "purchasePrice",
                "mrp",
                "uncertainFields",
              ],
            },
          },
        },
        required: ["invoiceNumber", "supplierName", "invoiceDate", "totalAmount", "items"],
      },
    },
  });

  const parsed = parseJsonResponse(extractTextParts(response), {
    invoiceNumber: "",
    supplierName: "",
    invoiceDate: "",
    totalAmount: 0,
    notes: "",
    items: [],
  });

  return { status: 200, body: parsed };
}

async function handleTranscribeAudio(body: Record<string, unknown>): Promise<AiHandlerResult> {
  const audioBase64 = typeof body.audioBase64 === "string" ? body.audioBase64 : undefined;
  const mimeType = typeof body.mimeType === "string" ? body.mimeType : "audio/webm";

  if (!audioBase64) {
    return { status: 400, body: { error: "No audio recording received." } };
  }

  const ai = getAiClient();
  const cleanB64 = audioBase64.includes(",") ? audioBase64.split(",")[1] : audioBase64;
  const { response } = await generateWithFallback(ai, {
    model: DEFAULT_MODEL,
    contents: [
      {
        role: "user",
        parts: [
          { inlineData: { mimeType, data: cleanB64 } },
          {
            text: `Listen carefully to this spoken Indian pharmacy, clinic, or patient voice message.
Tasks:
1. Transcribe EXACTLY what the speaker said WITHOUT translating it.
2. Preserve mixed-language / code-switched speech (e.g., Hinglish like "Mere paas kitni Dolo 650 expire hone wali hain?").
3. For native Indian languages (Hindi, Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam, Punjabi, Odia, Urdu), preserve the spoken language accurately in its natural script (or Romanised Hinglish if the speaker mixes English pharmacy terms naturally).
4. Identify the primary language code from: en, hi, hinglish, bn, ta, te, mr, gu, kn, ml, pa, or, ur, unknown.
5. Set isMixedLanguage = true if the speaker mixes two or more languages (e.g., Hindi + English).
${INDIAN_MEDICINE_VOCAB}`,
          },
        ],
      },
    ],
    config: {
      responseMimeType: "application/json",
      responseJsonSchema: {
        type: "object",
        properties: {
          transcript: { type: "string" },
          detectedLanguage: { type: "string" },
          languageLabel: { type: "string" },
          isMixedLanguage: { type: "boolean" },
        },
        required: ["transcript", "detectedLanguage", "languageLabel", "isMixedLanguage"],
      },
    },
  });

  const raw = extractTextParts(response);
  const parsed = parseJsonResponse<{
    transcript?: string;
    detectedLanguage?: string;
    languageLabel?: string;
    isMixedLanguage?: boolean;
  }>(raw, { transcript: raw });

  const transcript = (parsed.transcript || "").trim();
  if (!transcript) {
    return {
      status: 422,
      body: { error: "Could not hear speech clearly. Please speak again." },
    };
  }

  const localDetect = detectMitraLanguage(transcript);
  const code = (parsed.detectedLanguage || localDetect.code || "en").toLowerCase();
  const meta = getLanguageMeta(code);

  return {
    status: 200,
    body: {
      transcript,
      detectedLanguage: code,
      languageLabel: parsed.languageLabel?.trim() || meta.label,
      isMixedLanguage: Boolean(parsed.isMixedLanguage || localDetect.isMixed),
    },
  };
}

async function handleVoiceStock(body: Record<string, unknown>): Promise<AiHandlerResult> {
  const transcript = typeof body.transcript === "string" ? body.transcript : undefined;
  const languageHint = typeof body.languageHint === "string" ? body.languageHint : undefined;

  if (!transcript || !transcript.trim()) {
    return { status: 400, body: { error: "Please provide voice transcript text." } };
  }

  const ai = getAiClient();
  const { response } = await generateWithFallback(ai, {
    model: DEFAULT_MODEL,
    contents: `Parse this Indian pharmacy voice command (${languageHint || "Hindi / English / Hinglish code-switching"}):
"${transcript.trim()}"

${INDIAN_MEDICINE_VOCAB}

Rules:
- Map intents:
  * "add_stock": adding new stock or saying "...stock mein hain" / "...add kar do"
  * "record_sale": selling/dispensing/removing stock
  * "update_expiry": changing or setting batch expiry ("Is batch ki expiry March 2027 hai")
  * "check_stock": asking how much stock is left ("Paracetamol ka stock kitna bacha hai?")
  * "unclear": ambiguous command where medicine name or requested action cannot be understood
- Convert month/year like "March 2027" -> "2027-03-28".
- NEVER invent batchNumber, expiryDate, or MRP if the user did not speak them (leave "" or null).
- Set needsClarification = true ONLY if the medicine name or requested action is genuinely unclear, or if quantity is required for add_stock/record_sale and missing.`,
    config: {
      responseMimeType: "application/json",
      responseJsonSchema: {
        type: "object",
        properties: {
          intent: {
            type: "string",
            enum: ["add_stock", "record_sale", "update_expiry", "check_stock", "unclear"],
          },
          brandName: { type: "string" },
          composition: { type: "string" },
          strength: { type: "string" },
          dosageForm: { type: "string" },
          packSize: { type: "string" },
          batchNumber: { type: "string" },
          expiryDate: { type: "string" },
          quantity: { type: "number" },
          mrp: { type: "number" },
          purchasePrice: { type: "number" },
          supplierName: { type: "string" },
          needsClarification: { type: "boolean" },
          clarificationPrompt: { type: "string" },
          confirmationEn: { type: "string" },
          confirmationHi: { type: "string" },
        },
        required: [
          "intent",
          "brandName",
          "needsClarification",
          "clarificationPrompt",
          "confirmationEn",
          "confirmationHi",
        ],
      },
    },
  });

  const parsed = parseJsonResponse<Record<string, unknown> | null>(
    extractTextParts(response),
    null
  );
  if (!parsed) {
    return { status: 502, body: { error: "Could not interpret voice command." } };
  }
  return { status: 200, body: { transcript: transcript.trim(), ...parsed } };
}

async function handleScanPrescription(body: Record<string, unknown>): Promise<AiHandlerResult> {
  const fileBase64 = typeof body.fileBase64 === "string" ? body.fileBase64 : undefined;
  const mimeType = typeof body.mimeType === "string" ? body.mimeType : undefined;
  const textContent = typeof body.textContent === "string" ? body.textContent : undefined;

  if (!fileBase64 && !textContent) {
    return { status: 400, body: { error: "Please upload a prescription image/PDF or enter text." } };
  }

  const ai = getAiClient();
  const parts: Array<Record<string, unknown>> = [...buildMediaParts(fileBase64, mimeType)];
  if (textContent) {
    parts.push({ text: `Prescription note: ${textContent}` });
  }
  parts.push({
    text: `Extract ONLY legible medicine names, written strength, and dosage form from this prescription for pharmacy stock availability lookup.
${INDIAN_MEDICINE_VOCAB}
STRICT SAFEGUARDS:
- Do NOT diagnose, prescribe, treat, or suggest clinical substitutions or alternative medicines.
- Do NOT guess illegible handwriting. Put unclear or partially legible entries in uncertainItems instead of guessing.
- Mark legibility as "clear" or "uncertain" honestly.`,
  });

  const { response } = await generateWithFallback(ai, {
    model: DEFAULT_MODEL,
    contents: [{ role: "user", parts: parts as never }],
    config: {
      responseMimeType: "application/json",
      responseJsonSchema: {
        type: "object",
        properties: {
          detectedTextSummary: { type: "string" },
          extractedMedicines: {
            type: "array",
            items: {
              type: "object",
              properties: {
                brandOrWrittenName: { type: "string" },
                likelyComposition: { type: "string" },
                strength: { type: "string" },
                dosageForm: { type: "string" },
                searchKeyword: { type: "string" },
                legibility: { type: "string", enum: ["clear", "uncertain"] },
              },
              required: [
                "brandOrWrittenName",
                "likelyComposition",
                "searchKeyword",
                "legibility",
              ],
            },
          },
          uncertainItems: {
            type: "array",
            items: {
              type: "object",
              properties: {
                rawSnippet: { type: "string" },
                reason: { type: "string" },
              },
              required: ["rawSnippet", "reason"],
            },
          },
          pharmacistReviewNote: { type: "string" },
        },
        required: ["extractedMedicines", "uncertainItems", "pharmacistReviewNote"],
      },
    },
  });

  const parsed = parseJsonResponse(extractTextParts(response), {
    detectedTextSummary: "",
    extractedMedicines: [],
    uncertainItems: [],
    pharmacistReviewNote:
      "For medicine availability lookup only. Please confirm each medicine name yourself and verify with a licensed pharmacist before dispensing; no diagnosis or medical substitution is provided.",
  });

  return { status: 200, body: parsed };
}

async function handleInterpretPoolDemand(body: Record<string, unknown>): Promise<AiHandlerResult> {
  const text = typeof body.text === "string" ? body.text : undefined;
  if (!text || !text.trim()) {
    return { status: 400, body: { error: "Please enter or speak your demand request." } };
  }

  const ai = getAiClient();
  const { response } = await generateWithFallback(ai, {
    model: DEFAULT_MODEL,
    contents: `Interpret this Indian pharmacy group purchasing demand request (English, Hindi, or Hinglish):
"${text.trim()}"
${INDIAN_MEDICINE_VOCAB}
Extract medicine name, composition if known, strength, dosageForm, packSize, numeric quantity, and optional requiredByDate (YYYY-MM-DD). Never submit automatically; prepare structured fields for pharmacist review.`,
    config: {
      responseMimeType: "application/json",
      responseJsonSchema: {
        type: "object",
        properties: {
          medicineName: { type: "string" },
          composition: { type: "string" },
          strength: { type: "string" },
          dosageForm: { type: "string" },
          packSize: { type: "string" },
          quantity: { type: "number" },
          requiredByDate: { type: "string" },
          needsClarification: { type: "boolean" },
          clarificationPrompt: { type: "string" },
        },
        required: ["medicineName", "quantity", "needsClarification", "clarificationPrompt"],
      },
    },
  });

  const parsed = parseJsonResponse<Record<string, unknown> | null>(
    extractTextParts(response),
    null
  );
  if (!parsed) {
    return { status: 502, body: { error: "Could not interpret pool demand." } };
  }
  return { status: 200, body: parsed };
}

async function handleMedicineDiscover(body: Record<string, unknown>): Promise<AiHandlerResult> {
  const rawQuery = typeof body.query === "string" ? body.query : "";
  const query = rawQuery.replace(/[\x00-\x1F\x7F]/g, " ").replace(/\s+/g, " ").trim();

  if (query.length < 2) {
    return {
      status: 400,
      body: {
        error: "Enter at least 2 characters to search medicines.",
        externalStatus: "skipped",
        suggestions: [],
      },
    };
  }
  if (query.length > 80) {
    return {
      status: 400,
      body: {
        error: "Medicine query is too long.",
        externalStatus: "skipped",
        suggestions: [],
      },
    };
  }

  if (!isAiKeyConfigured()) {
    return {
      status: 200,
      body: {
        externalStatus: "unavailable",
        configured: false,
        suggestions: [],
        message: "External Google medicine discovery is currently unavailable. Showing FairMeds catalogue matches only.",
      },
    };
  }

  const cacheKey = query.toLowerCase();
  const cached = discoveryCache.get(cacheKey);
  if (cached && cached.expiresAt > Date.now()) {
    return { status: 200, body: { ...cached.payload, cached: true } };
  }

  try {
    const ai = getAiClient();
    const interaction = await ai.interactions.create({
      model: DISCOVERY_MODEL,
      system_instruction: `You help users discover REAL medicine names (brands or generics sold in India) using Google Search grounding.
Strict Rules:
1. Only include medicine names clearly grounded in Google Search results. NEVER invent or guess medicine names.
2. NEVER claim pharmacy stock availability, prices as live stock, diagnoses, or clinical substitutions.
3. Return ONLY a valid JSON object matching:
   {"suggestions":[{"name":"...","genericName":"...","strength":"...","dosageForm":"...","manufacturer":"..."}]}
4. Return at most 5 distinct suggestions. If no reliable real medicine matches are found, return {"suggestions":[]}.`,
      input: `Find real medicines (brand or generic name, active composition, common strength, dosage form, manufacturer if confirmed) matching the user query: "${query}" in India.`,
      tools: [{ type: "google_search" }],
      store: false,
    });

    const citations: Array<{ url: string; title?: string }> = [];
    const seenUrls = new Set<string>();
    for (const step of interaction.steps ?? []) {
      if (step.type === "model_output") {
        for (const block of step.content ?? []) {
          if (block.type === "text") {
            for (const ann of block.annotations ?? []) {
              if (ann.type === "url_citation" && ann.url && isSafeHttpUrl(ann.url) && !seenUrls.has(ann.url)) {
                seenUrls.add(ann.url);
                citations.push({ url: ann.url, title: ann.title });
              }
            }
          }
        }
      }
    }

    const rawText = interaction.output_text || "";
    const parsed = parseJsonResponse<{
      suggestions?: Array<{
        name?: string;
        genericName?: string;
        strength?: string;
        dosageForm?: string;
        manufacturer?: string;
      }>;
    }>(rawText, { suggestions: [] });

    const seenNames = new Set<string>();
    const cleanSuggestions = (Array.isArray(parsed.suggestions) ? parsed.suggestions : [])
      .map((item) => ({
        name: typeof item.name === "string" ? item.name.trim() : "",
        genericName: typeof item.genericName === "string" ? item.genericName.trim() : undefined,
        strength: typeof item.strength === "string" ? item.strength.trim() : undefined,
        dosageForm: typeof item.dosageForm === "string" ? item.dosageForm.trim() : undefined,
        manufacturer: typeof item.manufacturer === "string" ? item.manufacturer.trim() : undefined,
        citations: citations.slice(0, 2),
      }))
      .filter((item) => {
        if (item.name.length < 2 || item.name.length > 90) return false;
        const key = item.name.toLowerCase();
        if (seenNames.has(key)) return false;
        seenNames.add(key);
        return true;
      })
      .slice(0, 5);

    const payload: Record<string, unknown> = {
      externalStatus: "ok",
      configured: true,
      source: "google_search",
      suggestions: cleanSuggestions,
      citations: citations.slice(0, 5),
      disclaimer:
        "External discovery results are sourced via Google Search and are not verified FairMeds pharmacy stock.",
    };

    if (discoveryCache.size >= DISCOVERY_CACHE_MAX) {
      const oldestKey = discoveryCache.keys().next().value;
      if (oldestKey) discoveryCache.delete(oldestKey);
    }
    discoveryCache.set(cacheKey, {
      expiresAt: Date.now() + DISCOVERY_CACHE_TTL_MS,
      payload,
    });

    return { status: 200, body: payload };
  } catch (err) {
    console.error("medicine-discover error:", err instanceof Error ? err.message : err);
    return {
      status: 200,
      body: {
        externalStatus: "unavailable",
        configured: true,
        suggestions: [],
        message: "External Google medicine discovery is temporarily unavailable. Showing FairMeds catalogue matches only.",
      },
    };
  }
}

interface AssistantSnapshot {
  pharmacyName?: string;
  clinicName?: string;
  medicines?: Array<{
    id: string;
    brandName: string;
    composition: string;
    totalQty: number;
    reorderThreshold: number;
    mrp?: number;
    expiryDate?: string;
  }>;
  batches?: Array<{
    brandName: string;
    batchNumber: string;
    expiryDate: string;
    daysLeft: number;
    quantity: number;
    valueAtRisk?: number;
    status: string;
  }>;
  invoices?: Array<{
    invoiceNumber: string;
    supplierName: string;
    invoiceDate: string;
    totalAmount: number;
    status: string;
  }>;
  requirements?: Array<{
    medicineName: string;
    quantity?: number;
    requestedQty?: number;
    department?: string;
    urgency: string;
    status: string;
  }>;
  supplierOrders?: Array<{
    orderNumber?: string;
    supplierName?: string;
    status: string;
    expectedDeliveryDate?: string;
    dateLabel?: string;
    totalAmount?: number;
    totalOrderedQty?: number;
    totalReceivedQty?: number;
    itemsSummary?: string;
    disputeReason?: string;
  }>;
  rescueCases?: Array<{
    medicineName?: string;
    brandName?: string;
    status: string;
    recoveredAmount?: number;
    quantity?: number;
  }>;
  publicListings?: Array<{
    brandName: string;
    composition: string;
    strength?: string;
    dosageForm?: string;
    storeName: string;
    locality: string;
    city: string;
    inStock: boolean;
    lastVerifiedAt: string;
    mrp?: number;
    isSample?: boolean;
  }>;
  rankedSuppliers?: Array<{
    name: string;
    confirmedOrdersCount?: number;
    smoothedOnTimeRate?: number;
    smoothedCorrectRate?: number;
    deterministicScore?: number;
    onTimeRate?: number;
    accuracyRate?: number;
    drugLicenceStatus: string;
  }>;
  reportsSummary?: Record<string, unknown>;
}

interface ChatHistoryTurn {
  role: "mitra" | "user" | "assistant";
  text: string;
}

async function handleAssistant(body: Record<string, unknown>): Promise<AiHandlerResult> {
  const message = typeof body.message === "string" ? body.message : undefined;
  const language = body.language === "hi" ? "hi" : "en";
  const hintLanguage = typeof body.detectedLanguage === "string" ? body.detectedLanguage : undefined;
  const currentSection = typeof body.currentSection === "string" ? body.currentSection : "home";
  const selectedContext =
    body.selectedContext && typeof body.selectedContext === "object"
      ? (body.selectedContext as { medicineName?: string; batchNumber?: string })
      : {};
  const userRoleRaw = typeof body.userRole === "string" ? body.userRole : "pharmacist";
  const userRole: "pharmacist" | "clinic" | "patient" =
    userRoleRaw === "clinic" ? "clinic" : userRoleRaw === "patient" ? "patient" : "pharmacist";
  const isClinic = userRole === "clinic";
  const isPatient = userRole === "patient";

  const fileBase64 = typeof body.fileBase64 === "string" ? body.fileBase64 : undefined;
  const mimeType = typeof body.mimeType === "string" ? body.mimeType : undefined;
  const snapshot =
    body.snapshot && typeof body.snapshot === "object"
      ? (body.snapshot as AssistantSnapshot)
      : undefined;
  const history = Array.isArray(body.history)
    ? (body.history as ChatHistoryTurn[]).filter(
        (h) =>
          h &&
          (h.role === "user" || h.role === "mitra" || h.role === "assistant") &&
          typeof h.text === "string" &&
          h.text.trim()
      )
    : [];

  if ((!message || !message.trim()) && !fileBase64) {
    return { status: 400, body: { error: "Message or attachment is required." } };
  }

  const ai = getAiClient();
  const detectedLocal = detectMitraLanguage(message || "", language);

  const functionDeclarations: FunctionDeclaration[] = isPatient
    ? [
        {
          name: "get_public_availability",
          description:
            "Read FairMeds public pharmacy availability listings (live verified or labeled sample demo listings) for medicine discovery. Never invents availability.",
          parametersJsonSchema: {
            type: "object",
            properties: {
              medicineQuery: { type: "string" },
              locationQuery: { type: "string" },
              onlyInStock: { type: "boolean" },
            },
          },
        },
        {
          name: "prepare_ui_action",
          description:
            "Prepare a medicine search shortcut for the patient to run in the Patient portal. Never claims medical advice or substitutions.",
          parametersJsonSchema: {
            type: "object",
            properties: {
              actionType: { type: "string", enum: ["search_medicine"] },
              medicineName: { type: "string" },
            },
            required: ["actionType", "medicineName"],
          },
        },
      ]
    : [
        {
          name: "get_inventory_records",
          description: isClinic
            ? "Read the clinic dispensary's formulary stock, low-stock/out-of-stock items, expiring batches, medicine requirements, and active supplier orders."
            : "Read the pharmacy's actual inventory, low-stock/out-of-stock items, near-expiry batches, active supplier orders, and Rescue cases.",
          parametersJsonSchema: {
            type: "object",
            properties: {
              filter: {
                type: "string",
                enum: ["all", "low", "expiring", "out", "orders", "rescue"],
              },
              medicineQuery: { type: "string" },
              withinDays: { type: "number" },
            },
            required: ["filter"],
          },
        },
        {
          name: "get_supplier_records",
          description: "Read supplier rankings, verified status, and open/pending supplier orders.",
          parametersJsonSchema: {
            type: "object",
            properties: {
              topN: { type: "number" },
            },
          },
        },
        {
          name: "get_financial_and_invoice_summary",
          description: isClinic
            ? "Read clinic dispensary stock value, expiry risk, requirements, and order summaries."
            : "Read actual stock values, saved money, expiry risk, Rescue savings, and recent invoices.",
          parametersJsonSchema: {
            type: "object",
            properties: {
              invoiceQuery: { type: "string" },
            },
          },
        },
        {
          name: "prepare_ui_action",
          description:
            "Prepare a navigation suggestion OR a prefilled Add Stock / Requirement / Group Order draft for human review and confirmation. Never modifies data autonomously.",
          parametersJsonSchema: {
            type: "object",
            properties: {
              actionType: {
                type: "string",
                enum: ["navigate", "prefill_add_stock", "prefill_pool_demand"],
              },
              section: {
                type: "string",
                enum: isClinic
                  ? ["dashboard", "inventory", "expiry", "requirements", "orders", "reports"]
                  : ["home", "my_stock", "stock_management", "find_medicines", "suppliers_orders", "reports"],
              },
              subAction: {
                type: "string",
                enum: ["add", "invoice", "barcode", "edit", "activity"],
              },
              filter: {
                type: "string",
                enum: ["all", "low", "expiring", "out"],
              },
              medicineName: { type: "string" },
              quantity: { type: "number" },
              expiryDate: { type: "string" },
              batchNumber: { type: "string" },
            },
            required: ["actionType"],
          },
        },
      ];

  const workspaceRoleLabel = isClinic
    ? "Clinic Dispensary"
    : isPatient
    ? "Patient Discovery Portal"
    : "Independent Pharmacy";

  const systemInstruction = `You are Mitra, the warm, calm, trustworthy botanical firefly AI companion inside FairMeds.
Workspace & Role: "${userRole}" (${workspaceRoleLabel}).
You have read-only access to live workspace records via tool calls.

MULTILINGUAL RULES (HIGHEST PRIORITY):
1. ALWAYS automatically detect the language of the user's latest message — DO NOT wait for a UI language toggle!
2. Supported naturally: English, Hindi (Devanagari), Romanised Hindi, Hinglish (Hindi+English code-switching), and regional Indian languages (Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam, Punjabi, Odia, Urdu, etc.).
3. Reply in the EXACT language and style the user used in their latest message:
   - If they write in Hinglish/Romanised Hindi (e.g. "Mere paas kitni medicines expire hone wali hain?"), reply in natural Hinglish or Hindi (match their script nicely — Romanised Hinglish for Hinglish questions is easiest and friendliest).
   - If they write in Devanagari Hindi, reply in Devanagari Hindi.
   - If they write in a regional language (e.g. Tamil, Bengali, Telugu, Marathi, Gujarati, Kannada, Malayalam, Punjabi), reply in that same language.
   - If they switch language mid-conversation (e.g. English -> "Ab mujhe low stock bhi batao"), immediately follow their new language while keeping the conversation context!
   - If they explicitly ask for a different language (e.g. "Answer in English" or "Tamil mein batao"), respect that request.
   - Do NOT unnecessarily switch back to English unless the user writes in English or asks for English.
4. Only use the Preferred UI Language as a fallback when the user message itself has no clear language signal (e.g. just an attachment or a single ambiguous medicine name).
5. If language or operational intent is genuinely uncertain, ask a brief, polite clarification instead of guessing critical inventory/order details.
6. At the VERY END of your response on its own line, append exactly ONE tag: [[LANG:<code>|<label>]] where <code> is one of en, hi, hinglish, bn, ta, te, mr, gu, kn, ml, pa, or, ur, unknown (e.g. [[LANG:hinglish|Hinglish]] or [[LANG:hi|Hindi]] or [[LANG:ta|Tamil]]). The app removes this tag before displaying your text.

GROUNDING & SAFETY RULES:
1. NEVER invent stock counts, supplier rankings, expiry dates, invoice amounts, or pharmacy availability. Always call tools before answering data questions.
2. If underlying records are missing, stale, or unavailable, state that honestly in the user's language (never fabricate a translated number!).
3. For Patient mode: explicitly distinguish labeled sample/demo stores from live verified pharmacies when applicable. Remind patients to call the pharmacy to confirm stock before visiting.
4. NEVER autonomously modify inventory, approve orders, or place purchases.
5. NEVER diagnose medical conditions, prescribe medicines, or recommend clinical substitutions.
6. Keep answers natural, conversational, practical, and concise (2–5 short sentences or crisp bullets).`;

  const contents: Content[] = history.slice(-10).map((turn) => ({
    role: turn.role === "user" ? "user" : "model",
    parts: [{ text: turn.text }],
  }));

  const currentParts: Array<Record<string, unknown>> = [
    ...buildMediaParts(fileBase64, mimeType),
    {
      text: `Current Page: ${currentSection}
Selected Context: ${JSON.stringify(selectedContext)}
UI Toggle (fallback only): ${language}
Local Language Hint: ${hintLanguage || detectedLocal.code} (${detectedLocal.label}${detectedLocal.isMixed ? ", mixed" : ""})
User Message: "${(message || "Please review this uploaded image/document.").trim()}"`,
    },
  ];
  contents.push({ role: "user", parts: currentParts as never });

  let draftAction: Record<string, unknown> | null = null;

  const executeTool = (name: string, rawArgs: unknown): Record<string, unknown> => {
    if (!name || typeof name !== "string") {
      return { error: "Malformed function call: missing tool name." };
    }
    if (rawArgs !== undefined && (typeof rawArgs !== "object" || rawArgs === null || Array.isArray(rawArgs))) {
      return { error: `Malformed arguments for tool "${name}". Expected a JSON object.` };
    }
    const args = (rawArgs as Record<string, unknown>) || {};

    if (name === "get_public_availability") {
      const listings = snapshot?.publicListings || [];
      const mq = String(args.medicineQuery || "").trim().toLowerCase();
      const lq = String(args.locationQuery || "").trim().toLowerCase();
      const onlyInStock = Boolean(args.onlyInStock);

      const matched = listings
        .filter((item) => {
          if (onlyInStock && !item.inStock) return false;
          if (
            mq &&
            !item.brandName.toLowerCase().includes(mq) &&
            !item.composition.toLowerCase().includes(mq)
          ) {
            return false;
          }
          if (
            lq &&
            !item.locality.toLowerCase().includes(lq) &&
            !item.city.toLowerCase().includes(lq) &&
            !item.storeName.toLowerCase().includes(lq)
          ) {
            return false;
          }
          return true;
        })
        .slice(0, 15);

      return {
        totalPublishedListings: listings.length,
        containsSampleData: listings.some((l) => Boolean(l.isSample)),
        matchedListings: matched,
        note:
          matched.length === 0
            ? "No matching records in the current public listing dataset. Do NOT claim the medicine is confirmed out of stock everywhere — tell the user availability is unknown or not listed here."
            : "Availability reflects the last time each pharmacy verified its listing.",
      };
    }

    const meds = snapshot?.medicines || [];
    const batches = snapshot?.batches || [];
    const invoices = snapshot?.invoices || [];
    const requirements = snapshot?.requirements || [];
    const orders = snapshot?.supplierOrders || [];
    const rescueCases = snapshot?.rescueCases || [];
    const ranked = snapshot?.rankedSuppliers || [];

    if (name === "get_inventory_records") {
      const filter = String(args.filter || "all");
      const q = String(args.medicineQuery || "").trim().toLowerCase();
      const withinDays = typeof args.withinDays === "number" ? args.withinDays : 90;

      const matchedMeds = meds
        .filter((m) => {
          if (filter === "low" && !(m.totalQty > 0 && m.totalQty <= m.reorderThreshold)) return false;
          if (filter === "out" && m.totalQty > 0) return false;
          if (q && !m.brandName.toLowerCase().includes(q) && !m.composition.toLowerCase().includes(q)) {
            return false;
          }
          return true;
        })
        .slice(0, 12);

      const expiringBatches = batches
        .filter((b) => b.quantity > 0 && b.status !== "rescued" && b.daysLeft <= withinDays)
        .slice(0, 12);

      const openOrders = orders.filter((o) =>
        ["draft", "ordered", "partially_received", "disputed", "pending"].includes(o.status)
      );

      return {
        workspaceName: snapshot?.clinicName || snapshot?.pharmacyName || "Workspace",
        totalMedicinesCount: meds.length,
        lowStockCount: meds.filter((m) => m.totalQty > 0 && m.totalQty <= m.reorderThreshold).length,
        outOfStockCount: meds.filter((m) => m.totalQty <= 0).length,
        expiringWithinDays: withinDays,
        expiringCount: expiringBatches.length,
        matchedMedicines: matchedMeds,
        expiringBatches: filter === "expiring" || filter === "all" ? expiringBatches : [],
        openOrders: openOrders.slice(0, 10),
        openRequirements: isClinic ? requirements.slice(0, 10) : undefined,
        rescueCases: !isClinic ? rescueCases.slice(0, 10) : undefined,
      };
    }

    if (name === "get_supplier_records") {
      const topN = typeof args.topN === "number" ? args.topN : 5;
      return {
        note: "Supplier records come directly from the workspace directory.",
        suppliers: ranked.slice(0, topN),
        openOrders: orders.slice(0, 10),
      };
    }

    if (name === "get_financial_and_invoice_summary") {
      const q = String(args.invoiceQuery || "").trim().toLowerCase();
      const filteredInvoices = q
        ? invoices.filter(
            (i) =>
              i.invoiceNumber.toLowerCase().includes(q) ||
              i.supplierName.toLowerCase().includes(q) ||
              i.invoiceDate.toLowerCase().includes(q)
          )
        : invoices.slice(0, 6);
      return {
        reports: snapshot?.reportsSummary || {},
        invoices: filteredInvoices,
        rescueSummary: !isClinic ? rescueCases.slice(0, 6) : undefined,
        requirements: isClinic ? requirements.slice(0, 6) : undefined,
      };
    }

    if (name === "prepare_ui_action") {
      const actionType = String(args.actionType || "navigate");
      if (actionType === "search_medicine") {
        draftAction = {
          type: "search_medicine",
          medicineName: String(args.medicineName || ""),
        };
      } else if (actionType === "navigate") {
        draftAction = {
          type: "navigate",
          section: args.section || (isClinic ? "dashboard" : "home"),
          subAction: args.subAction,
          filter: args.filter,
        };
      } else if (actionType === "prefill_add_stock") {
        draftAction = {
          type: "prefill_add_stock",
          section: isClinic ? "inventory" : "stock_management",
          subAction: args.expiryDate && !args.quantity ? "edit" : "add",
          stockDraft: {
            brandName: String(args.medicineName || ""),
            quantity: typeof args.quantity === "number" ? args.quantity : undefined,
            expiryDate: args.expiryDate ? String(args.expiryDate) : undefined,
            batchNumber: args.batchNumber ? String(args.batchNumber) : undefined,
          },
        };
      } else if (actionType === "prefill_pool_demand") {
        draftAction = {
          type: "prefill_pool_demand",
          section: isClinic ? "requirements" : "suppliers_orders",
          poolDraft: {
            medicineName: String(args.medicineName || ""),
            quantity: typeof args.quantity === "number" ? args.quantity : 10,
          },
        };
      } else {
        return { error: `Unsupported actionType "${actionType}".` };
      }
      return { prepared: true, requiresHumanConfirmation: true, draftAction };
    }

    return { error: `Unknown tool: ${name}` };
  };

  const MAX_TOOL_ITERATIONS = 4;
  const loopContents: Content[] = [...contents];
  let activeModel: string = DEFAULT_MODEL;
  let replyText = "";
  let toolIterations = 0;

  while (toolIterations < MAX_TOOL_ITERATIONS) {
    const { response, modelUsed } = await generateWithFallback(
      ai,
      {
        model: activeModel,
        contents: loopContents,
        config: {
          systemInstruction,
          tools: [{ functionDeclarations }],
        },
      },
      toolIterations === 0 ? undefined : [activeModel, ...FALLBACK_MODELS]
    );
    activeModel = modelUsed;

    const calls = extractFunctionCalls(response);
    const textChunk = extractTextParts(response);

    if (calls.length === 0) {
      replyText = textChunk;
      break;
    }

    const modelContent: Content = response.candidates?.[0]?.content || {
      role: "model",
      parts: calls.map((fc) => ({ functionCall: fc })),
    };

    const responseParts = calls.map((call) => {
      const toolName = typeof call.name === "string" ? call.name : "";
      let output: Record<string, unknown>;
      try {
        output = executeTool(toolName, call.args);
      } catch (toolErr) {
        output = {
          error: toolErr instanceof Error ? toolErr.message : "Tool execution failed.",
        };
      }
      return {
        functionResponse: {
          ...(call.id ? { id: call.id } : {}),
          name: toolName || "unknown_tool",
          response: { output },
        },
      };
    });

    loopContents.push(modelContent);
    loopContents.push({ role: "user", parts: responseParts });
    toolIterations += 1;

    if (textChunk) {
      replyText = textChunk;
    }
  }

  if (toolIterations >= MAX_TOOL_ITERATIONS && (!replyText.trim() || loopContents.at(-1)?.role === "user")) {
    const { response: finalResp } = await generateWithFallback(
      ai,
      {
        model: activeModel,
        contents: loopContents,
        config: {
          systemInstruction: `${systemInstruction}\nTool limit reached: do not request more tools. Summarize what you observed from the tool results above concisely and honestly.`,
        },
      },
      [activeModel, ...FALLBACK_MODELS]
    );
    const finalText = extractTextParts(finalResp);
    if (finalText) {
      replyText = finalText;
    }
  }

  const parsedTag = extractTrailingLanguageTag(replyText);
  const cleanedReply = parsedTag.text;
  const finalLangCode = parsedTag.code || detectedLocal.code || language;
  const finalLangMeta = getLanguageMeta(finalLangCode);

  const fallbackReply =
    draftAction
      ? finalLangCode === "hi"
        ? "मैंने आपके रिकॉर्ड देखकर एक ड्राफ़्ट तैयार किया है। कृपया समीक्षा करके पुष्टि करें।"
        : finalLangCode === "hinglish"
        ? "Maine aapke records dekh kar ek draft ready kar diya hai. Kripya review karke confirm karein."
        : "I checked your records and prepared a draft action below. Please review and confirm it."
      : finalLangCode === "hi"
      ? "मैंने आपके कार्यस्थान के रिकॉर्ड जाँच लिए, पर पूरा उत्तर तैयार नहीं हो सका। कृपया थोड़ा और स्पष्ट प्रश्न पूछें।"
      : finalLangCode === "hinglish"
      ? "Maine aapke records check kar liye, par poora jawab taiyaar nahi ho paya. Kripya sawaal thoda aur clear poochein."
      : "I checked your workspace records, though I could not complete a full summary. Please try rephrasing your question.";

  return {
    status: 200,
    body: {
      reply: cleanedReply || fallbackReply,
      detectedLanguage: finalLangCode,
      languageLabel: parsedTag.label || finalLangMeta.label,
      isMixedLanguage: finalLangCode === "hinglish" || detectedLocal.isMixed,
      draftAction,
      toolRoundsUsed: toolIterations,
    },
  };
}

export async function handleAiAction(
  action: string,
  body: Record<string, unknown> | undefined
): Promise<AiHandlerResult> {
  const safeBody = body && typeof body === "object" ? body : {};
  try {
    switch (action) {
      case "identify-medicine":
        return await handleIdentifyMedicine(safeBody);
      case "extract-invoice":
        return await handleExtractInvoice(safeBody);
      case "transcribe-audio":
        return await handleTranscribeAudio(safeBody);
      case "voice-stock":
        return await handleVoiceStock(safeBody);
      case "scan-prescription":
        return await handleScanPrescription(safeBody);
      case "interpret-pool-demand":
        return await handleInterpretPoolDemand(safeBody);
      case "medicine-discover":
        return await handleMedicineDiscover(safeBody);
      case "assistant":
        return await handleAssistant(safeBody);
      default:
        return { status: 404, body: { error: `Unknown AI endpoint: ${action}` } };
    }
  } catch (error) {
    console.error(`AI action "${action}" error:`, error instanceof Error ? error.message : error);
    let status = 500;
    let publicMessage = "Assistant service is temporarily unavailable. Please try again.";
    const rawMsg = error instanceof Error ? error.message : "";

    if (rawMsg.includes("GEMINI_API_KEY is not configured")) {
      status = 503;
      publicMessage = "Live AI service is not configured right now.";
    } else if (rawMsg.includes("TimeoutError") || rawMsg.includes("aborted")) {
      status = 504;
      publicMessage = "Request timed out. Please try again.";
    } else if (rawMsg.includes("429") || rawMsg.includes("RESOURCE_EXHAUSTED")) {
      status = 429;
      publicMessage = "AI request limit reached. Please wait a moment and try again.";
    } else if (rawMsg.includes("403") || rawMsg.includes("PERMISSION_DENIED") || rawMsg.includes("API_KEY_INVALID")) {
      status = 503;
      publicMessage = "Live AI service credentials are unavailable right now.";
    }
    return { status, body: { error: publicMessage } };
  }
}
