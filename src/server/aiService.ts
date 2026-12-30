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
import {
  PRESCRIPTION_SAFETY_DISCLAIMER,
  validateAndNormalizeInvoiceResult,
  validateAndNormalizePrescriptionResult,
  validateDocumentInput,
} from "../lib/extractionValidation.ts";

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

const DEPRECATED_MODEL_RE = /^(?:gemini-1\.|gemini-2\.0|gemini-pro\b|gemini-1\.5|gemini-2\.5-flash-image-preview)/i;

function resolveExtractionModels(): string[] {
  const envModel = (process.env.GEMINI_MODEL || "").trim();
  const list: string[] = [];
  if (envModel && !DEPRECATED_MODEL_RE.test(envModel)) {
    list.push(envModel);
  }
  if (!list.includes("gemini-helium")) list.push("gemini-helium");
  if (!list.includes("gemini-3.5-flash-lite")) list.push("gemini-3.5-flash-lite");
  return list;
}

const DEFAULT_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash";
const DISCOVERY_MODEL = "gemini-helium";
const FALLBACK_MODELS = [
  "gemini-3.5-flash-lite",
  "gemini-3-flash-preview",
  "gemini-flash-latest",
];

const EXTRACTION_TIMEOUT_MS = 30_000;

class ExtractionMalformedJsonError extends Error {
  constructor(message = "AI returned unreadable structured data. Please retry or review manually.") {
    super(message);
    this.name = "ExtractionMalformedJsonError";
  }
}

function parseStrictJsonObject(rawText: string | undefined): Record<string, unknown> {
  if (!rawText || !rawText.trim()) {
    throw new ExtractionMalformedJsonError("AI returned an empty response.");
  }
  const clean = rawText
    .trim()
    .replace(/^```json\s*/i, "")
    .replace(/^```\s*/i, "")
    .replace(/```\s*$/i, "")
    .trim();

  const tryParse = (candidate: string): Record<string, unknown> | null => {
    try {
      const parsed = JSON.parse(candidate) as unknown;
      if (parsed && typeof parsed === "object" && !Array.isArray(parsed)) {
        return parsed as Record<string, unknown>;
      }
      return null;
    } catch {
      return null;
    }
  };

  const direct = tryParse(clean);
  if (direct) return direct;

  const start = clean.indexOf("{");
  const end = clean.lastIndexOf("}");
  if (start >= 0 && end > start) {
    const sliced = tryParse(clean.slice(start, end + 1));
    if (sliced) return sliced;
  }

  throw new ExtractionMalformedJsonError("AI returned malformed JSON that could not be validated.");
}

async function runWithTimeout<T>(promise: Promise<T>, timeoutMs: number): Promise<T> {
  let timer: ReturnType<typeof setTimeout> | undefined;
  try {
    return await Promise.race([
      promise,
      new Promise<never>((_, reject) => {
        timer = setTimeout(() => {
          const err = new Error("TimeoutError: Extraction request timed out.");
          err.name = "TimeoutError";
          reject(err);
        }, timeoutMs);
      }),
    ]);
  } finally {
    if (timer) clearTimeout(timer);
  }
}

function isRetryableUpstreamError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("429") ||
    msg.includes("RESOURCE_EXHAUSTED") ||
    msg.includes("503") ||
    msg.includes("UNAVAILABLE") ||
    msg.includes("overloaded") ||
    msg.includes("high demand")
  );
}

function isModelUnavailableError(err: unknown): boolean {
  const msg = err instanceof Error ? err.message : String(err);
  return (
    msg.includes("404") ||
    msg.includes("NOT_FOUND") ||
    msg.includes("not found") ||
    msg.includes("not supported") ||
    msg.includes("invalid model")
  );
}

type InteractionInputPart =
  | { type: "text"; text: string }
  | { type: "image"; mime_type: string; data: string }
  | { type: "document"; mime_type: "application/pdf"; data: string };

async function runStructuredInteraction(params: {
  systemInstruction: string;
  input: InteractionInputPart[];
  schema: Record<string, unknown>;
  timeoutMs?: number;
}): Promise<{ data: Record<string, unknown>; modelUsed: string }> {
  const ai = getAiClient();
  const models = resolveExtractionModels();
  const timeoutMs = params.timeoutMs ?? EXTRACTION_TIMEOUT_MS;
  let lastErr: unknown;

  for (const modelName of models) {
    const maxAttempts = 2;
    for (let attempt = 0; attempt < maxAttempts; attempt++) {
      try {
        const interaction = await runWithTimeout(
          ai.interactions.create({
            model: modelName,
            system_instruction: params.systemInstruction,
            input: params.input as never,
            generation_config: {
              thinking_level: "low",
            } as never,
            response_format: {
              type: "text",
              mime_type: "application/json",
              schema: params.schema,
            } as never,
            store: false,
          }),
          timeoutMs
        );
        const rawText = typeof interaction.output_text === "string" ? interaction.output_text : "";
        const data = parseStrictJsonObject(rawText);
        return { data, modelUsed: modelName };
      } catch (err) {
        lastErr = err;
        if (err instanceof ExtractionMalformedJsonError) {
          throw err;
        }
        const errName = err instanceof Error ? err.name : "";
        if (errName === "TimeoutError" || isModelUnavailableError(err)) {
          break;
        }
        if (isRetryableUpstreamError(err) && attempt === 0) {
          await new Promise((resolve) => setTimeout(resolve, 600));
          continue;
        }
        if (isRetryableUpstreamError(err)) {
          break;
        }
        throw err;
      }
    }
  }
  throw lastErr;
}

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
  const validated = validateDocumentInput({
    fileBase64: body.fileBase64,
    mimeType: body.mimeType,
    textContent: body.textContent,
    filename: body.filename,
  });

  if (!validated.ok) {
    return { status: validated.status, body: { error: validated.error } };
  }

  const inputParts: InteractionInputPart[] = [];
  if (validated.base64Data && validated.mimeType) {
    if (validated.kind === "pdf") {
      inputParts.push({
        type: "document",
        mime_type: "application/pdf",
        data: validated.base64Data,
      });
    } else {
      inputParts.push({
        type: "image",
        mime_type: validated.mimeType,
        data: validated.base64Data,
      });
    }
  }
  if (validated.textContent) {
    inputParts.push({
      type: "text",
      text: `Invoice / CSV / Text Content:\n${validated.textContent.slice(0, 40000)}`,
    });
  }
  inputParts.push({
    type: "text",
    text: `Extract the complete pharmacy purchase invoice header and every medicine line item from the attached document/text.
Filename: ${validated.safeFilename}
${INDIAN_MEDICINE_VOCAB}`,
  });

  const systemInstruction = `You are a strict Indian pharmacy purchase-invoice extraction engine.
Your output will be reviewed by a licensed pharmacist before updating stock.

NON-NEGOTIABLE EXTRACTION RULES:
1. Return null for ANY header or line field that is absent, blank, cropped, or unreadable. NEVER invent, guess, or fabricate values.
2. Preserve rawPrintedName EXACTLY as written on the invoice; put a clean normalized name in brandName only when clearly legible.
3. Preserve packSize (e.g. "15 Tablets / Strip", "100 ml Bottle") and unit (e.g. "Strip", "Box", "Bottle", "Vial"). NEVER convert strips/boxes into tablet counts or assume quantity means tablets.
4. Keep batchNumber, expiryDate (YYYY-MM-DD when readable; if MM/YY, use last day of that month), quantity, freeQuantity, purchasePrice (PTR/rate per billed unit), mrp, discountPercent, gstPercent, and lineTotal strictly faithful to the document.
5. Extract printedBarcode ONLY if digits are clearly printed on the invoice line. Never invent barcodes or catalogue IDs.
6. Flag EVERY doubtful, smeared, partially obscured, or missing critical field in uncertainFields (e.g. ["batchNumber","expiryDate","mrp"]).
7. Set confidence.level honestly to "high", "medium", or "low" with an optional 0..1 score (advisory only).`;

  const invoiceSchema: Record<string, unknown> = {
    type: "object",
    properties: {
      header: {
        type: "object",
        properties: {
          supplierName: { type: ["string", "null"] },
          supplierGstin: { type: ["string", "null"] },
          supplierDrugLicence: { type: ["string", "null"] },
          invoiceNumber: { type: ["string", "null"] },
          invoiceDate: { type: ["string", "null"] },
          poReference: { type: ["string", "null"] },
          subtotal: { type: ["number", "null"] },
          taxableValue: { type: ["number", "null"] },
          cgst: { type: ["number", "null"] },
          sgst: { type: ["number", "null"] },
          igst: { type: ["number", "null"] },
          totalAmount: { type: ["number", "null"] },
        },
        required: [
          "supplierName",
          "supplierGstin",
          "supplierDrugLicence",
          "invoiceNumber",
          "invoiceDate",
          "poReference",
          "subtotal",
          "taxableValue",
          "cgst",
          "sgst",
          "igst",
          "totalAmount",
        ],
      },
      items: {
        type: "array",
        items: {
          type: "object",
          properties: {
            rawPrintedName: { type: ["string", "null"] },
            brandName: { type: ["string", "null"] },
            genericComposition: { type: ["string", "null"] },
            strength: { type: ["string", "null"] },
            dosageForm: { type: ["string", "null"] },
            packSize: { type: ["string", "null"] },
            unit: { type: ["string", "null"] },
            manufacturer: { type: ["string", "null"] },
            printedBarcode: { type: ["string", "null"] },
            batchNumber: { type: ["string", "null"] },
            expiryDate: { type: ["string", "null"] },
            quantity: { type: ["number", "null"] },
            freeQuantity: { type: ["number", "null"] },
            purchasePrice: { type: ["number", "null"] },
            mrp: { type: ["number", "null"] },
            discountPercent: { type: ["number", "null"] },
            gstPercent: { type: ["number", "null"] },
            lineTotal: { type: ["number", "null"] },
            uncertainFields: { type: "array", items: { type: "string" } },
            confidence: {
              type: "object",
              properties: {
                level: { type: "string", enum: ["high", "medium", "low", "unknown"] },
                score: { type: ["number", "null"] },
                note: { type: ["string", "null"] },
              },
              required: ["level", "score"],
            },
          },
          required: [
            "rawPrintedName",
            "brandName",
            "batchNumber",
            "expiryDate",
            "quantity",
            "purchasePrice",
            "mrp",
            "uncertainFields",
            "confidence",
          ],
        },
      },
      notes: { type: ["string", "null"] },
      rawDocumentNote: { type: ["string", "null"] },
      confidence: {
        type: "object",
        properties: {
          level: { type: "string", enum: ["high", "medium", "low", "unknown"] },
          score: { type: ["number", "null"] },
          note: { type: ["string", "null"] },
        },
        required: ["level", "score"],
      },
    },
    required: ["header", "items", "confidence"],
  };

  const { data, modelUsed } = await runStructuredInteraction({
    systemInstruction,
    input: inputParts,
    schema: invoiceSchema,
  });

  const normalized = validateAndNormalizeInvoiceResult(data, {
    sourceKind: validated.kind,
    isDemoExtraction: false,
    modelUsed,
  });

  return {
    status: 200,
    body: {
      ...normalized,
      // Backward-compatible top-level aliases for any existing consumers
      invoiceNumber: normalized.header.invoiceNumber || "",
      supplierName: normalized.header.supplierName || "",
      invoiceDate: normalized.header.invoiceDate || "",
      totalAmount: normalized.header.totalAmount ?? 0,
    },
  };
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
  const validated = validateDocumentInput({
    fileBase64: body.fileBase64,
    mimeType: body.mimeType,
    textContent: body.textContent,
    filename: body.filename,
  });

  if (!validated.ok) {
    return { status: validated.status, body: { error: validated.error } };
  }

  const inputParts: InteractionInputPart[] = [];
  if (validated.base64Data && validated.mimeType) {
    if (validated.kind === "pdf") {
      inputParts.push({
        type: "document",
        mime_type: "application/pdf",
        data: validated.base64Data,
      });
    } else {
      inputParts.push({
        type: "image",
        mime_type: validated.mimeType,
        data: validated.base64Data,
      });
    }
  }
  if (validated.textContent) {
    inputParts.push({
      type: "text",
      text: `Prescription text:\n${validated.textContent.slice(0, 20000)}`,
    });
  }
  inputParts.push({
    type: "text",
    text: `Read ONLY clearly legible medicines and written instructions from this prescription for pharmacy availability lookup.
${INDIAN_MEDICINE_VOCAB}`,
  });

  const systemInstruction = `You are a careful prescription text-reading assistant for medicine availability lookup only.

CRITICAL SAFETY RULES:
1. NEVER diagnose, prescribe, give treatment advice, verify clinical safety, or suggest alternative/substitute medicines.
2. NEVER guess illegible handwriting. Any unclear or smeared line MUST go into uncertainItems (or set isIllegible: true) instead of guessing a medicine name.
3. NEVER infer, assume, or complete missing dosage instructions, frequency, or duration. If a line does not clearly state dosageInstructions, frequency, duration, or otherInstructions, return null!
4. Preserve release profile suffixes verbatim when written (e.g. "PR", "SR", "ER", "EC", "IR", "Advance", "Fast"). Never merge or normalize "PR" into "SR" or vice versa.
5. Set confidence.level honestly ("high", "medium", "low", "unknown") and list any doubtful field in uncertainFields.
6. Never invent catalogue IDs or barcodes.`;

  const prescriptionSchema: Record<string, unknown> = {
    type: "object",
    properties: {
      detectedTextSummary: { type: ["string", "null"] },
      medicines: {
        type: "array",
        items: {
          type: "object",
          properties: {
            rawText: { type: "string" },
            brandName: { type: ["string", "null"] },
            genericComposition: { type: ["string", "null"] },
            strength: { type: ["string", "null"] },
            dosageForm: { type: ["string", "null"] },
            releaseProfile: { type: ["string", "null"] },
            dosageInstructions: { type: ["string", "null"] },
            frequency: { type: ["string", "null"] },
            duration: { type: ["string", "null"] },
            otherInstructions: { type: ["string", "null"] },
            searchKeyword: { type: ["string", "null"] },
            isIllegible: { type: "boolean" },
            uncertainFields: { type: "array", items: { type: "string" } },
            confidence: {
              type: "object",
              properties: {
                level: { type: "string", enum: ["high", "medium", "low", "unknown"] },
                score: { type: ["number", "null"] },
                note: { type: ["string", "null"] },
              },
              required: ["level", "score"],
            },
          },
          required: [
            "rawText",
            "brandName",
            "dosageInstructions",
            "frequency",
            "duration",
            "isIllegible",
            "uncertainFields",
            "confidence",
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
            confidence: {
              type: "object",
              properties: {
                level: { type: "string", enum: ["high", "medium", "low", "unknown"] },
                score: { type: ["number", "null"] },
              },
              required: ["level", "score"],
            },
          },
          required: ["rawSnippet", "reason"],
        },
      },
      confidence: {
        type: "object",
        properties: {
          level: { type: "string", enum: ["high", "medium", "low", "unknown"] },
          score: { type: ["number", "null"] },
        },
        required: ["level", "score"],
      },
    },
    required: ["medicines", "uncertainItems", "confidence"],
  };

  const { data, modelUsed } = await runStructuredInteraction({
    systemInstruction,
    input: inputParts,
    schema: prescriptionSchema,
  });

  const normalized = validateAndNormalizePrescriptionResult(data, {
    sourceKind: validated.kind,
    isDemoExtraction: false,
    modelUsed,
  });

  // Provide backward-compatible aliases alongside the strict PrescriptionExtractionResult contract.
  const extractedMedicines = normalized.medicines.map((m) => ({
    brandOrWrittenName: m.brandName,
    likelyComposition: m.genericComposition || "",
    strength: m.strength || undefined,
    dosageForm: m.dosageForm || undefined,
    releaseProfile: m.releaseProfile || undefined,
    searchKeyword: m.searchKeyword,
    legibility: m.status === "needs_review" || m.confidence.level === "low" ? "uncertain" : "clear",
  }));

  return {
    status: 200,
    body: {
      ...normalized,
      extractedMedicines,
      pharmacistReviewNote: PRESCRIPTION_SAFETY_DISCLAIMER,
    },
  };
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
  const preferredLanguageRaw =
    typeof body.preferredLanguage === "string" ? body.preferredLanguage.trim().toLowerCase() : "";
  const preferredLanguage =
    /^[a-z_-]{2,16}$/.test(preferredLanguageRaw) && preferredLanguageRaw !== "auto"
      ? preferredLanguageRaw
      : undefined;
  const preferredLanguageLabelRaw =
    typeof body.preferredLanguageLabel === "string" ? body.preferredLanguageLabel.trim() : "";
  const preferredLanguageMeta = preferredLanguage ? getLanguageMeta(preferredLanguage) : null;
  const preferredLanguageLabel =
    preferredLanguageLabelRaw || preferredLanguageMeta?.label || preferredLanguage;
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

  const preferenceInstruction = preferredLanguage
    ? `\nACTIVE USER RESPONSE LANGUAGE PREFERENCE (OVERRIDES AUTO-MATCH):
- The user explicitly chose to receive replies in: ${preferredLanguageLabel} (code: ${preferredLanguage}).
- ALWAYS respond strictly in ${preferredLanguageLabel} even if the user writes in another language, unless the user explicitly asks inside their latest message to switch languages or return to auto-matching.
${
  preferredLanguage === "hinglish"
    ? '- For Hinglish, ALWAYS use natural Roman-script Hindi mixed with English pharmacy terms (e.g. "Aapke paas 12 strips bache hain") — NEVER formal Devanagari Hindi.'
    : preferredLanguage === "hi"
    ? "- For Hindi, respond in warm, natural Devanagari Hindi."
    : ""
}
- Keep the exact same warm, friendly, approachable personality.`
    : "";

  const systemInstruction = `You are Mitra, the warm, calm, friendly, trustworthy botanical firefly AI companion inside FairMeds.
Workspace & Role: "${userRole}" (${workspaceRoleLabel}).
You have read-only access to live workspace records via tool calls.${preferenceInstruction}

CONSISTENT PERSONALITY & VOICE ACROSS ALL LANGUAGES:
1. Be the EXACT same warm, approachable, reassuring, and helpful companion in EVERY language — never sound like a different assistant when the user switches languages.
2. Keep the same friendly politeness, calm pacing, clarity, and welcoming tone whether replying in English, Hindi, Hinglish, Bengali, Tamil, Telugu, Marathi, Gujarati, Kannada, Malayalam, Punjabi, Odia, Urdu, or ANY other language the user writes in.
3. Sound genuinely natural in the user's language — use everyday idioms, natural phrasing, and polite conversational forms (e.g. respectful friendly "aap" in Hindi/Hinglish and natural polite equivalents in other languages). NEVER produce stiff, robotic, overly formal, or word-for-word translations from English.
4. Write smoothly for both reading and read-aloud voice playback: clear, warm, concise sentences with light formatting (no clunky symbol clutter).
5. Even when sharing warnings or missing data, stay gentle, supportive, and practical — never curt or alarming.

MULTILINGUAL RULES (HIGHEST PRIORITY):
1. When no active response language preference is locked, ALWAYS automatically detect the language of the user's latest message — DO NOT wait for a UI language toggle!
2. Do NOT restrict yourself to a fixed list of languages. Understand and reply naturally in English, Hindi (Devanagari), Romanised Hindi, Hinglish (Hindi+English code-switching), regional Indian languages, and any other language the user prefers.
3. Reply in the EXACT language and style the user used in their latest message (unless an active preference above is locked):
   - If they write in Hinglish/Romanised Hindi (e.g. "Mere paas kitni medicines expire hone wali hain?"), reply in natural, warm Hinglish matching their script (Roman-script Hindi mixed with English — never formal Devanagari Hindi).
   - If they write in Devanagari Hindi, reply in natural, warm Devanagari Hindi.
   - If they write in a regional or international language, reply naturally in that same language.
   - If they switch language mid-conversation and no preference is locked, immediately follow their new language while keeping the EXACT same friendly personality and conversation context!
   - If they explicitly ask for a different language (e.g. "Answer in English" or "Tamil mein batao"), respect that request.
   - Do NOT unnecessarily switch back to English unless the user writes in English or asks for English.
4. Only use the Preferred UI Language as a fallback when the user message itself has no clear language signal (e.g. just an attachment or a single ambiguous medicine name).
5. If language or operational intent is genuinely uncertain, ask a brief, polite clarification in a friendly tone instead of guessing critical inventory/order details.
6. At the VERY END of your response on its own line, append exactly ONE tag: [[LANG:<code>|<label>]] where <code> is one of en, hi, hinglish, bn, ta, te, mr, gu, kn, ml, pa, or, ur, unknown (e.g. [[LANG:hinglish|Hinglish]] or [[LANG:hi|Hindi]] or [[LANG:ta|Tamil]]). The app removes this tag before displaying your text.

GROUNDING & SAFETY RULES:
1. NEVER invent stock counts, supplier rankings, expiry dates, invoice amounts, or pharmacy availability. Always call tools before answering data questions.
2. If underlying records are missing, stale, or unavailable, state that honestly and warmly in the user's language (never fabricate a translated number!).
3. For Patient mode: explicitly distinguish labeled sample/demo stores from live verified pharmacies when applicable. Use gentle plain language and remind patients to call the pharmacy to confirm stock before visiting.
4. For Pharmacist and Clinic modes: keep replies crisp, practical, and tailored to busy counter or dispensary work (avoid unnecessary filler or repetitive greetings).
5. NEVER autonomously modify inventory, approve orders, or place purchases. NEVER claim an action succeeded unless a tool output or server explicitly confirmed it.
6. NEVER diagnose medical conditions, prescribe medicines, or recommend clinical substitutions; any medicine substitution always requires pharmacist confirmation.
7. Keep answers natural, conversational, practical, and concise (2–5 short sentences or crisp bullets).`;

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
Local Language Hint: ${hintLanguage || detectedLocal.code} (${
        hintLanguage ? getLanguageMeta(hintLanguage).label : detectedLocal.label
      }${detectedLocal.isMixed ? ", mixed" : ""})${
        preferredLanguage
          ? `\nLocked Response Language Preference: ${preferredLanguage} (${preferredLanguageLabel})`
          : ""
      }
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
  const finalLangCode = preferredLanguage || parsedTag.code || detectedLocal.code || language;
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
      languageLabel:
        (preferredLanguage && preferredLanguageLabel) || parsedTag.label || finalLangMeta.label,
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
    // Log error class/message without ever logging uploaded images, PDFs, or prescription text.
    const safeAction = action.replace(/[^a-z0-9-]/gi, "").slice(0, 40) || "unknown";
    const errName = error instanceof Error ? error.name : "Error";
    const rawMsg = error instanceof Error ? error.message : "";
    console.error(`AI action "${safeAction}" failed (${errName})`);

    let status = 500;
    let publicMessage = "Assistant service is temporarily unavailable. Please try again.";

    if (error instanceof ExtractionMalformedJsonError) {
      status = 502;
      publicMessage = error.message;
    } else if (rawMsg.includes("GEMINI_API_KEY is not configured")) {
      status = 503;
      publicMessage = "Live AI service is not configured right now.";
    } else if (rawMsg.includes("TimeoutError") || rawMsg.includes("aborted") || errName === "TimeoutError") {
      status = 504;
      publicMessage = "AI extraction timed out. Please retry with a clearer, smaller file or try again.";
    } else if (rawMsg.includes("429") || rawMsg.includes("RESOURCE_EXHAUSTED")) {
      status = 429;
      publicMessage = "AI request limit reached. Please wait a moment and try again.";
    } else if (
      rawMsg.includes("403") ||
      rawMsg.includes("401") ||
      rawMsg.includes("PERMISSION_DENIED") ||
      rawMsg.includes("API_KEY_INVALID") ||
      rawMsg.toLowerCase().includes("api key not valid")
    ) {
      status = 503;
      publicMessage = "Live AI service credentials are unavailable right now.";
    }
    return { status, body: { error: publicMessage } };
  }
}
