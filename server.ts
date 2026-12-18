import express from "express";
import path from "path";
import { fileURLToPath } from "url";
import dotenv from "dotenv";
import { GoogleGenAI } from "@google/genai";

dotenv.config();

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const app = express();
const PORT = 3000;

app.use(express.json({ limit: "20mb" }));

function getAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in server environment.");
  }
  return new GoogleGenAI({
    apiKey,
    httpOptions: { headers: { "User-Agent": "aistudio-build" } },
  });
}

// Audio transcription (`gemini-3.5-transcribe`) requires v1beta
function getAudioAiClient(): GoogleGenAI {
  const apiKey = process.env.GEMINI_API_KEY;
  if (!apiKey) {
    throw new Error("GEMINI_API_KEY is not configured in server environment.");
  }
  return new GoogleGenAI({
    apiKey,
    apiVersion: "v1beta",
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
  return JSON.parse(clean) as T;
}

const INDIAN_MEDICINE_VOCAB = `Common Indian pharmacy medicines & terminology:
Dolo 650, Calpol, Crocin Advance, Paracetamol IP, Augmentin 625 Duo, Moxikind-CV, Clavam, Amoxycillin + Clavulanic Acid,
Pan-D, Pantocid-D, Pantoprazole + Domperidone, Telma 40, Telmisartan, Glycomet-GP 1, Glimepiride + Metformin,
Azithral 500, Azee 500, Azithromycin, Montair LC, Montelukast + Levocetirizine, Shelcal 500, Ascoril LS,
strip, patta, box, bottle, tube, vial, batch no, expiry, MRP, PTR.`;

// 1. My Stock: Multimodal Medicine Packaging / Batch / Text Identification
app.post("/api/ai/identify-medicine", async (req, res) => {
  try {
    const { fileBase64, mimeType, queryText } = req.body as {
      fileBase64?: string;
      mimeType?: string;
      queryText?: string;
    };

    if (!fileBase64 && (!queryText || !queryText.trim())) {
      return res.status(400).json({ error: "Provide a medicine image or search query." });
    }

    const ai = getAiClient();
    const inputBlocks: Array<Record<string, unknown>> = [];
    if (fileBase64 && mimeType) {
      if (mimeType.startsWith("image/")) {
        inputBlocks.push({ type: "image", mime_type: mimeType, data: fileBase64 });
      } else if (mimeType === "application/pdf") {
        inputBlocks.push({ type: "document", mime_type: "application/pdf", data: fileBase64 });
      }
    }
    inputBlocks.push({
      type: "text",
      text: `You are an Indian pharmacy medicine packaging and label reader.
${queryText ? `User query / context: "${queryText.trim()}"` : ""}
${INDIAN_MEDICINE_VOCAB}

Rules:
1. Extract ONLY what is visibly present or clearly known from standard Indian product names.
2. NEVER invent or guess a batchNumber, expiryDate, or MRP if not legible or provided — leave them empty ("") or null and list them in uncertainFields.
3. Convert readable expiry dates like "08/2027" or "AUG 27" to YYYY-MM-DD (e.g. 2027-08-28). If illegible, leave "" and add "expiryDate" to uncertainFields.
4. This does NOT verify authenticity; only extract label details.`,
    });

    const interaction = await ai.interactions.create({
      model: "gemini-4-hydrogen",
      input: inputBlocks as never,
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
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

    const parsed = parseJsonResponse(interaction.output_text, {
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
    return res.json({
      ...parsed,
      authenticityNotice:
        "Visual extraction assists inventory data entry only and does not verify medicine authenticity.",
    });
  } catch (error) {
    console.error("Medicine identify error:", error);
    const message = error instanceof Error ? error.message : "Medicine identification failed.";
    return res.status(500).json({ error: message });
  }
});

// 2. Stock Management: AI Invoice Extraction (Image, PDF, or Spreadsheet CSV/Text)
app.post("/api/ai/extract-invoice", async (req, res) => {
  try {
    const { fileBase64, mimeType, textContent, filename } = req.body as {
      fileBase64?: string;
      mimeType?: string;
      textContent?: string;
      filename?: string;
    };

    if (!fileBase64 && !textContent) {
      return res.status(400).json({ error: "Please upload an invoice file or paste invoice text." });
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

    const inputBlocks: Array<Record<string, unknown>> = [];
    if (fileBase64 && mimeType) {
      if (mimeType.startsWith("image/")) {
        inputBlocks.push({ type: "image", mime_type: mimeType, data: fileBase64 });
      } else if (mimeType === "application/pdf") {
        inputBlocks.push({ type: "document", mime_type: "application/pdf", data: fileBase64 });
      }
    }
    if (textContent) {
      inputBlocks.push({
        type: "text",
        text: `Invoice / Spreadsheet Data:\n${textContent.slice(0, 20000)}`,
      });
    }
    inputBlocks.push({ type: "text", text: prompt });

    const interaction = await ai.interactions.create({
      model: "gemini-4-hydrogen",
      input: inputBlocks as never,
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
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

    const parsed = parseJsonResponse(interaction.output_text, {
      invoiceNumber: "",
      supplierName: "",
      invoiceDate: "",
      totalAmount: 0,
      notes: "",
      items: [],
    });
    return res.json(parsed);
  } catch (error) {
    console.error("Invoice extraction error:", error);
    const message = error instanceof Error ? error.message : "Failed to extract invoice.";
    return res.status(500).json({ error: message });
  }
});

// 3. Speech Transcription (Gemini 3.5 Transcribe on v1beta) for Hindi, English & Hinglish
app.post("/api/ai/transcribe-audio", async (req, res) => {
  try {
    const { audioBase64, mimeType } = req.body as {
      audioBase64?: string;
      mimeType?: string;
    };

    if (!audioBase64) {
      return res.status(400).json({ error: "No audio recording received." });
    }

    const audioAi = getAudioAiClient();
    const interaction = await audioAi.interactions.create({
      model: "gemini-3.5-transcribe",
      input: [
        {
          type: "audio",
          data: audioBase64,
          mime_type: mimeType || "audio/webm",
        },
        {
          type: "text",
          text: `Transcribe this Indian pharmacist's spoken Hindi, English, or Hinglish voice command accurately. ${INDIAN_MEDICINE_VOCAB}`,
        },
      ],
      store: false,
    });

    const transcript = (interaction.output_text || "").trim();
    if (!transcript) {
      return res.status(422).json({ error: "Could not hear speech clearly. Please speak again." });
    }
    return res.json({ transcript });
  } catch (error) {
    console.error("Audio transcription error:", error);
    const message = error instanceof Error ? error.message : "Audio transcription failed.";
    return res.status(500).json({ error: message });
  }
});

// 4. Structured Voice Command Interpretation (Hindi, English, Hinglish + code-switching)
app.post("/api/ai/voice-stock", async (req, res) => {
  try {
    const { transcript, languageHint } = req.body as {
      transcript?: string;
      languageHint?: string;
    };

    if (!transcript || !transcript.trim()) {
      return res.status(400).json({ error: "Please provide voice transcript text." });
    }

    const ai = getAiClient();
    const interaction = await ai.interactions.create({
      model: "gemini-4-hydrogen",
      input: `Parse this Indian pharmacy voice command (${languageHint || "Hindi / English / Hinglish code-switching"}):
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
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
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
      interaction.output_text,
      null
    );
    if (!parsed) {
      return res.status(502).json({ error: "Could not interpret voice command." });
    }
    return res.json({ transcript: transcript.trim(), ...parsed });
  } catch (error) {
    console.error("Voice stock parse error:", error);
    const message = error instanceof Error ? error.message : "Failed to process voice update.";
    return res.status(500).json({ error: message });
  }
});

// 5. Find Medicines: Prescription Scan with Clear vs Uncertain separation & Safety Guardrails
app.post("/api/ai/scan-prescription", async (req, res) => {
  try {
    const { fileBase64, mimeType, textContent } = req.body as {
      fileBase64?: string;
      mimeType?: string;
      textContent?: string;
    };

    if (!fileBase64 && !textContent) {
      return res.status(400).json({ error: "Please upload a prescription image/PDF or enter text." });
    }

    const ai = getAiClient();
    const inputBlocks: Array<Record<string, unknown>> = [];
    if (fileBase64 && mimeType) {
      if (mimeType.startsWith("image/")) {
        inputBlocks.push({ type: "image", mime_type: mimeType, data: fileBase64 });
      } else if (mimeType === "application/pdf") {
        inputBlocks.push({ type: "document", mime_type: "application/pdf", data: fileBase64 });
      }
    }
    if (textContent) {
      inputBlocks.push({ type: "text", text: `Prescription note: ${textContent}` });
    }
    inputBlocks.push({
      type: "text",
      text: `Extract ONLY legible medicine names, written strength, and dosage form from this prescription for pharmacy stock availability lookup.
${INDIAN_MEDICINE_VOCAB}
STRICT SAFEGUARDS:
- Do NOT diagnose, prescribe, or suggest clinical substitutions.
- Do NOT guess illegible handwriting. Put unclear or partially legible entries in uncertainItems instead of guessing.
- Mark legibility as "clear" or "uncertain" honestly.`,
    });

    const interaction = await ai.interactions.create({
      model: "gemini-4-hydrogen",
      input: inputBlocks as never,
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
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

    const parsed = parseJsonResponse(interaction.output_text, {
      detectedTextSummary: "",
      extractedMedicines: [],
      uncertainItems: [],
      pharmacistReviewNote:
        "For medicine availability only. Pharmacist verification is required before dispensing; no medical advice or substitution is provided.",
    });
    return res.json(parsed);
  } catch (error) {
    console.error("Prescription scan error:", error);
    const message = error instanceof Error ? error.message : "Failed to scan prescription.";
    return res.status(500).json({ error: message });
  }
});

// 6. Group Orders (Pool): Natural-Language & Voice Demand Parser + RFQ Draft Prep
app.post("/api/ai/interpret-pool-demand", async (req, res) => {
  try {
    const { text } = req.body as { text?: string };
    if (!text || !text.trim()) {
      return res.status(400).json({ error: "Please enter or speak your demand request." });
    }

    const ai = getAiClient();
    const interaction = await ai.interactions.create({
      model: "gemini-4-hydrogen",
      input: `Interpret this Indian pharmacy group purchasing demand request (English, Hindi, or Hinglish):
"${text.trim()}"
${INDIAN_MEDICINE_VOCAB}
Extract medicine name, composition if known, strength, dosageForm, packSize, numeric quantity, and optional requiredByDate (YYYY-MM-DD). Never submit automatically; prepare structured fields for pharmacist review.`,
      store: false,
      response_format: {
        type: "text",
        mime_type: "application/json",
        schema: {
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

    const parsed = parseJsonResponse(interaction.output_text, null);
    if (!parsed) {
      return res.status(502).json({ error: "Could not interpret pool demand." });
    }
    return res.json(parsed);
  } catch (error) {
    console.error("Pool demand interpret error:", error);
    const message = error instanceof Error ? error.message : "Failed to interpret demand.";
    return res.status(500).json({ error: message });
  }
});

// 7. Context-Aware Pharmacy Assistant with Controlled Gemini Function Calling
app.post("/api/ai/assistant", async (req, res) => {
  try {
    const {
      message,
      language,
      currentSection,
      selectedContext,
      userRole,
      fileBase64,
      mimeType,
      snapshot,
    } = req.body as {
      message?: string;
      language?: "en" | "hi";
      currentSection?: string;
      selectedContext?: { medicineName?: string; batchNumber?: string };
      userRole?: string;
      fileBase64?: string;
      mimeType?: string;
      snapshot?: {
        pharmacyName?: string;
        medicines?: Array<{
          id: string;
          brandName: string;
          composition: string;
          totalQty: number;
          reorderThreshold: number;
          mrp: number;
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
      };
    };

    if ((!message || !message.trim()) && !fileBase64) {
      return res.status(400).json({ error: "Message or attachment is required." });
    }

    const ai = getAiClient();
    const tools = [
      {
        type: "function" as const,
        name: "get_inventory_records",
        description: "Read the pharmacy's actual inventory, low-stock items, or near-expiry batches.",
        parameters: {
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
        type: "function" as const,
        name: "get_supplier_records",
        description: "Read deterministic FairReach supplier rankings and confirmed order counts.",
        parameters: {
          type: "object",
          properties: {
            topN: { type: "number" },
          },
        },
      },
      {
        type: "function" as const,
        name: "get_financial_and_invoice_summary",
        description: "Read actual stock values, saved money, expiry risk, and recent invoices.",
        parameters: {
          type: "object",
          properties: {
            invoiceQuery: { type: "string" },
          },
        },
      },
      {
        type: "function" as const,
        name: "prepare_ui_action",
        description:
          "Navigate to a page/filter OR prepare a prefilled Add Stock / Group Order form for pharmacist confirmation. Never mutates stock directly.",
        parameters: {
          type: "object",
          properties: {
            actionType: {
              type: "string",
              enum: ["navigate", "prefill_add_stock", "prefill_pool_demand"],
            },
            section: {
              type: "string",
              enum: [
                "home",
                "my_stock",
                "stock_management",
                "find_medicines",
                "suppliers_orders",
                "reports",
              ],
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

    const systemInstruction = `You are Mitra, the friendly, patient, trustworthy botanical firefly AI companion inside FairMeds.
Role & Permissions: User role is "${userRole || "pharmacist"}". You have controlled read-only access to the store's actual database via tool calls, and you can prepare navigation or prefilled form drafts that ALWAYS require pharmacist review and confirmation.
Never invent stock numbers, supplier rankings, or expiry dates. Always call tools to read actual data before answering questions about stock, expiry, savings, invoices, or suppliers.
Keep answers warm, clear, practical, and concise (2-5 short sentences). Match the user's language (English, Hindi, or Hinglish). Never diagnose or prescribe medicines.`;

    const userContent: Array<Record<string, unknown>> = [];
    if (fileBase64 && mimeType) {
      if (mimeType.startsWith("image/")) {
        userContent.push({ type: "image", mime_type: mimeType, data: fileBase64 });
      } else if (mimeType === "application/pdf") {
        userContent.push({ type: "document", mime_type: "application/pdf", data: fileBase64 });
      }
    }
    userContent.push({
      type: "text",
      text: `Current Page: ${currentSection || "home"}
Selected Context: ${JSON.stringify(selectedContext || {})}
Preferred UI Language: ${language || "en"}
User Request: "${(message || "Please review this uploaded image/document.").trim()}"`,
    });

    let draftAction: Record<string, unknown> | null = null;

    const executeTool = (name: string, args: Record<string, unknown>) => {
      const meds = snapshot?.medicines || [];
      const batches = snapshot?.batches || [];
      const invoices = snapshot?.invoices || [];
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
          totalMedicinesCount: meds.length,
          lowStockCount: meds.filter((m) => m.totalQty <= m.reorderThreshold).length,
          matchedMedicines: matchedMeds,
          expiringBatches: filter === "expiring" || filter === "all" ? expiringBatches : [],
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
        };
      }

      if (name === "prepare_ui_action") {
        const actionType = String(args.actionType || "navigate");
        if (actionType === "navigate") {
          draftAction = {
            type: "navigate",
            section: args.section || "home",
            subAction: args.subAction,
            filter: args.filter,
          };
        } else if (actionType === "prefill_add_stock") {
          draftAction = {
            type: "prefill_add_stock",
            section: "stock_management",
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
            section: "suppliers_orders",
            poolDraft: {
              medicineName: String(args.medicineName || ""),
              quantity: typeof args.quantity === "number" ? args.quantity : 10,
            },
          };
        }
        return { prepared: true, requiresPharmacistConfirmation: true, draftAction };
      }

      return { error: `Unknown tool: ${name}` };
    };

    const interaction1 = await ai.interactions.create({
      model: "gemini-4-hydrogen",
      system_instruction: systemInstruction,
      input: userContent as never,
      tools,
      store: false,
    });

    const functionCalls = (interaction1.steps ?? []).filter(
      (step): step is Extract<typeof step, { type: "function_call" }> =>
        step.type === "function_call"
    );

    let replyText = interaction1.output_text || "";

    if (functionCalls.length > 0) {
      const resultSteps = functionCalls.map((call) => {
        const args =
          call.arguments && typeof call.arguments === "object"
            ? (call.arguments as Record<string, unknown>)
            : {};
        const output = executeTool(call.name, args);
        return {
          type: "function_result" as const,
          call_id: call.id,
          name: call.name,
          result: JSON.stringify(output),
        };
      });

      const interaction2 = await ai.interactions.create({
        model: "gemini-4-hydrogen",
        system_instruction: systemInstruction,
        input: [
          { type: "user_input", content: userContent },
          ...(interaction1.steps ?? []),
          ...resultSteps,
        ] as never,
        tools,
        store: false,
      });
      replyText = interaction2.output_text || replyText;
    }

    return res.json({
      reply:
        replyText.trim() ||
        "Namaste! I checked your workspace details. Let me know what you would like to review next.",
      draftAction,
    });
  } catch (error) {
    console.error("Assistant AI error:", error);
    const message = error instanceof Error ? error.message : "Assistant is temporarily unavailable.";
    return res.status(500).json({ error: message });
  }
});

async function startServer() {
  if (process.env.NODE_ENV !== "production") {
    const { createServer: createViteServer } = await import("vite");
    const vite = await createViteServer({
      server: { middlewareMode: true },
      appType: "spa",
    });
    app.use(vite.middlewares);
  } else {
    const distPath = path.resolve(__dirname, "dist");
    app.use(express.static(distPath));
    app.get("/{*path}", (_req, res) => {
      res.sendFile(path.join(distPath, "index.html"));
    });
  }

  app.listen(PORT, "0.0.0.0", () => {
    console.log(`FairMeds server running on http://0.0.0.0:${PORT}`);
  });
}

startServer();
