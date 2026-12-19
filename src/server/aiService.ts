import {
  GoogleGenAI,
  type Content,
  type FunctionCall,
  type FunctionDeclaration,
  type GenerateContentResponse,
} from "@google/genai";

export type AiActionName =
  | "identify-medicine"
  | "extract-invoice"
  | "transcribe-audio"
  | "voice-stock"
  | "scan-prescription"
  | "interpret-pool-demand"
  | "assistant";

export interface AiHandlerResult {
  status: number;
  body: Record<string, unknown>;
}

const DEFAULT_MODEL = process.env.GEMINI_MODEL || "gemini-3.5-flash";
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

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey || apiKey === "MY_GEMINI_API_KEY") {
    throw new Error("GEMINI_API_KEY is not configured on the server.");
  }
  return new GoogleGenAI({ apiKey });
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
            text: `Transcribe this Indian pharmacy/clinic spoken Hindi, English, or Hinglish voice command accurately. Return ONLY the clean transcript text without commentary. ${INDIAN_MEDICINE_VOCAB}`,
          },
        ],
      },
    ],
  });

  const transcript = extractTextParts(response);
  if (!transcript) {
    return {
      status: 422,
      body: { error: "Could not hear speech clearly. Please speak again." },
    };
  }
  return { status: 200, body: { transcript } };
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
    valueAtRisk: number;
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
    quantity: number;
    urgency: string;
    status: string;
  }>;
  rankedSuppliers?: Array<{
    name: string;
    confirmedOrdersCount: number;
    smoothedOnTimeRate: number;
    smoothedCorrectRate: number;
    deterministicScore: number;
    drugLicenceStatus: string;
  }>;
  reportsSummary?: {
    stockValueCost: number;
    stockValueMrp: number;
    expiryRiskValue: number;
    actualSavedValue: number;
    totalPurchases: number;
  };
}

interface ChatHistoryTurn {
  role: "mitra" | "user";
  text: string;
}

async function handleAssistant(body: Record<string, unknown>): Promise<AiHandlerResult> {
  const message = typeof body.message === "string" ? body.message : undefined;
  const language = body.language === "hi" ? "hi" : "en";
  const currentSection = typeof body.currentSection === "string" ? body.currentSection : "home";
  const selectedContext =
    body.selectedContext && typeof body.selectedContext === "object"
      ? (body.selectedContext as { medicineName?: string; batchNumber?: string })
      : {};
  const userRole = typeof body.userRole === "string" ? body.userRole : "pharmacist";
  const fileBase64 = typeof body.fileBase64 === "string" ? body.fileBase64 : undefined;
  const mimeType = typeof body.mimeType === "string" ? body.mimeType : undefined;
  const snapshot =
    body.snapshot && typeof body.snapshot === "object"
      ? (body.snapshot as AssistantSnapshot)
      : undefined;
  const history = Array.isArray(body.history)
    ? (body.history as ChatHistoryTurn[]).filter(
        (h) => h && (h.role === "user" || h.role === "mitra") && typeof h.text === "string" && h.text.trim()
      )
    : [];

  if ((!message || !message.trim()) && !fileBase64) {
    return { status: 400, body: { error: "Message or attachment is required." } };
  }

  const ai = getAiClient();
  const isClinic = userRole === "clinic";

  const functionDeclarations: FunctionDeclaration[] = [
    {
      name: "get_inventory_records",
      description: isClinic
        ? "Read the clinic dispensary's formulary stock, low-stock items, expiring stock, and medicine requirements."
        : "Read the pharmacy's actual inventory, low-stock items, or near-expiry batches.",
      parametersJsonSchema: {
        type: "object",
        properties: {
          filter: {
            type: "string",
            enum: ["all", "low", "expiring", "out"],
          },
          medicineQuery: { type: "string" },
          withinDays: { type: "number" },
        },
        required: ["filter"],
      },
    },
    {
      name: "get_supplier_records",
      description: "Read deterministic FairReach supplier rankings and confirmed order counts.",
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
        ? "Read clinic dispensary stock value, expiry risk, and requirement summaries."
        : "Read actual stock values, saved money, expiry risk, and recent invoices.",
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
              ? ["overview", "formulary", "requirements", "suppliers_orders", "reports"]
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

  const systemInstruction = `You are Mitra, the warm, calm, trustworthy botanical firefly AI companion inside FairMeds.
Workspace & Role: User role is "${userRole}" (${isClinic ? "Clinic Dispensary" : "Independent Pharmacy"}).
You have read-only access to the workspace's live records via tool calls, and you can prepare navigation or prefilled form drafts that ALWAYS require explicit human review and confirmation.
Strict Rules:
1. NEVER invent stock quantities, supplier rankings, expiry dates, or savings numbers. Always call tools to inspect live records before answering quantitative questions.
2. NEVER autonomously modify inventory, approve orders, or make purchases.
3. NEVER diagnose medical conditions, prescribe medicines, or recommend clinical substitutions.
4. Match the user's language cleanly (English, Hindi in Devanagari, or Hinglish). Keep replies practical, warm, and concise (2-5 short sentences).`;

  const contents: Content[] = history.slice(-8).map((turn) => ({
    role: turn.role === "mitra" ? "model" : "user",
    parts: [{ text: turn.text }],
  }));

  const currentParts: Array<Record<string, unknown>> = [
    ...buildMediaParts(fileBase64, mimeType),
    {
      text: `Current Page: ${currentSection}
Selected Context: ${JSON.stringify(selectedContext)}
Preferred UI Language: ${language}
User Request: "${(message || "Please review this uploaded image/document.").trim()}"`,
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
    const meds = snapshot?.medicines || [];
    const batches = snapshot?.batches || [];
    const invoices = snapshot?.invoices || [];
    const requirements = snapshot?.requirements || [];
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
        .slice(0, 10);

      return {
        workspaceName: snapshot?.clinicName || snapshot?.pharmacyName || "Workspace",
        totalMedicinesCount: meds.length,
        lowStockCount: meds.filter((m) => m.totalQty <= m.reorderThreshold).length,
        matchedMedicines: matchedMeds,
        expiringBatches: filter === "expiring" || filter === "all" ? expiringBatches : [],
        openRequirements: isClinic ? requirements.slice(0, 10) : undefined,
      };
    }

    if (name === "get_supplier_records") {
      const topN = typeof args.topN === "number" ? args.topN : 5;
      return {
        note: "Ranked deterministically using Bayesian-smoothed on-time and correct-delivery rates.",
        suppliers: ranked.slice(0, topN),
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
        requirements: isClinic ? requirements.slice(0, 6) : undefined,
      };
    }

    if (name === "prepare_ui_action") {
      const actionType = String(args.actionType || "navigate");
      if (actionType === "navigate") {
        draftAction = {
          type: "navigate",
          section: args.section || (isClinic ? "overview" : "home"),
          subAction: args.subAction,
          filter: args.filter,
        };
      } else if (actionType === "prefill_add_stock") {
        draftAction = {
          type: "prefill_add_stock",
          section: isClinic ? "formulary" : "stock_management",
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

  // If the 4-iteration tool limit was reached while the model was still requesting tools,
  // run one final synthesis pass without tools so gathered data produces a grounded answer.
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

  const fallbackReply =
    draftAction
      ? language === "hi"
        ? "मैंने आपके रिकॉर्ड देखकर एक ड्राफ़्ट तैयार किया है। कृपया समीक्षा करके पुष्टि करें।"
        : "I checked your records and prepared a draft action below. Please review and confirm it."
      : language === "hi"
      ? "मैंने आपके कार्यस्थान के रिकॉर्ड जाँच लिए, पर पूरा उत्तर तैयार नहीं हो सका। कृपया थोड़ा और स्पष्ट प्रश्न पूछें।"
      : "I checked your workspace records, though I could not complete a full summary. Please try rephrasing your question.";

  return {
    status: 200,
    body: {
      reply: replyText.trim() || fallbackReply,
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
      case "assistant":
        return await handleAssistant(safeBody);
      default:
        return { status: 404, body: { error: `Unknown AI endpoint: ${action}` } };
    }
  } catch (error) {
    console.error(`AI action "${action}" error:`, error);
    let message = error instanceof Error ? error.message : "AI service is temporarily unavailable.";
    let status = 500;
    if (message.trim().startsWith("{")) {
      try {
        const parsed = JSON.parse(message) as { error?: { code?: number; message?: string } };
        if (typeof parsed?.error?.code === "number" && parsed.error.code >= 400 && parsed.error.code < 600) {
          status = parsed.error.code;
        }
        if (parsed?.error?.message) {
          message = parsed.error.message;
        }
      } catch {
        // keep original message
      }
    } else if (message.includes("TimeoutError") || message.includes("aborted")) {
      status = 504;
      message = "AI request timed out. Please try again.";
    }
    return { status, body: { error: message } };
  }
}
