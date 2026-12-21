import React, { useEffect, useMemo, useState } from 'react';
import {
  AlertTriangle,
  Barcode,
  CheckCircle2,
  FileUp,
  History,
  Loader2,
  Mic,
  PackagePlus,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { postJson } from '../../lib/apiClient';
import {
  CENTRAL_MEDICINE_CATALOGUE,
  findCatalogueMatches,
  lookupCatalogueByBarcode,
} from '../../lib/catalogue';
import { getText } from '../../lib/i18n';
import { classifyBatchExpiry } from '../../lib/pharmacyMetrics';
import type {
  CatalogueMedicine,
  ExtractedInvoiceItem,
  ExtractedInvoicePayload,
  InvoiceRecord,
  Language,
  MedicineBatch,
  MedicineItem,
  RescueCase,
  StockLogEntry,
  VoiceStockInterpretation,
} from '../../types/fairmeds';
import { UploadMotifIllustration } from '../BotanicalGraphics';
import { VoiceCaptureButton } from '../VoiceCaptureButton';
import type { StockMgmtAction } from './HomePage';

export interface StockPrefillDraft {
  brandName?: string;
  composition?: string;
  strength?: string;
  dosageForm?: string;
  manufacturer?: string;
  batchNumber?: string;
  expiryDate?: string;
  quantity?: number;
  mrp?: number;
  purchasePrice?: number;
  supplierName?: string;
}

interface StockManagementPageProps {
  lang: Language;
  initialAction?: StockMgmtAction;
  preselectedMedicineId?: string | null;
  preselectedBatchId?: string | null;
  selectionNonce?: number;
  prefilledDraft?: StockPrefillDraft | null;
  onClearPrefill?: () => void;
  onSelectContext?: (ctx: { medicineName?: string; batchNumber?: string }) => void;
  medicines: MedicineItem[];
  batches: MedicineBatch[];
  invoices: InvoiceRecord[];
  stockLogs: StockLogEntry[];
  onAddNewStock: (input: {
    brandName: string;
    composition: string;
    strength: string;
    dosageForm: string;
    manufacturer: string;
    batchNumber: string;
    quantity: number;
    purchasePrice: number;
    mrp: number;
    expiryDate: string;
    supplierName: string;
    sourceLabel?: string;
  }) => Promise<void>;
  onApproveInvoiceItems: (payload: {
    invoiceNumber: string;
    supplierName: string;
    invoiceDate: string;
    totalAmount: number;
    sourceType: 'image' | 'pdf' | 'spreadsheet' | 'manual';
    items: ExtractedInvoiceItem[];
  }) => Promise<void>;
  onApprovePendingInvoice: (invoiceId: string) => Promise<void>;
  onUpdateBatch: (input: {
    batchId: string;
    medicineId: string;
    newQuantity: number;
    newBatchNumber: string;
    newExpiryDate: string;
    newPurchasePrice: number;
    newMrp: number;
    actionType: 'sale' | 'return' | 'damage' | 'correction' | 'edit';
    reason: string;
  }) => Promise<void>;
  onRecordRescue: (
    batch: MedicineBatch,
    actionType: RescueCase['actionType'],
    recoveredAmount: number
  ) => Promise<void>;
}

const DEMO_INVOICE_EXTRACTION: ExtractedInvoicePayload = {
  invoiceNumber: 'KVR-2089',
  supplierName: 'Kaveri Pharma Distributors (Demo)',
  invoiceDate: new Date().toISOString().slice(0, 10),
  totalAmount: 5252,
  notes: 'Sample Demonstration Extraction — please review and correct any batch details before approving.',
  isDemoExtraction: true,
  items: [
    {
      brandName: 'Dolo 650 Tablet',
      composition: 'Paracetamol IP',
      strength: '650 mg',
      dosageForm: 'Tablet',
      packSize: '15 Tablets / Strip',
      manufacturer: 'Micro Labs Ltd',
      batchNumber: 'DL2611Z',
      expiryDate: '2028-06-28',
      quantity: 30,
      purchasePrice: 23.8,
      mrp: 33.76,
      uncertainFields: [],
    },
    {
      brandName: 'Pan-D Capsule PR',
      composition: 'Pantoprazole 40mg + Domperidone 30mg',
      strength: '40mg / 30mg',
      dosageForm: 'Capsule',
      packSize: '15 Capsules / Strip',
      manufacturer: 'Alkem Laboratories',
      batchNumber: 'PD5510A',
      expiryDate: '2028-03-28',
      quantity: 20,
      purchasePrice: 144.0,
      mrp: 210.0,
      uncertainFields: [],
    },
  ],
};

// Demonstrates duplicate invoice detection (KVR-2041 already exists), MRP mismatch vs catalogue, and batch conflict checks.
const DEMO_DUPLICATE_MISMATCH_INVOICE: ExtractedInvoicePayload = {
  invoiceNumber: 'KVR-2041',
  supplierName: 'Kaveri Pharma Distributors (Demo)',
  invoiceDate: new Date().toISOString().slice(0, 10),
  totalAmount: 1940,
  notes: 'Demo Validation Example: Triggers duplicate bill number (KVR-2041), catalogue MRP mismatch, and batch expiry conflict checks.',
  isDemoExtraction: true,
  items: [
    {
      brandName: 'Dolo 650 Tablet',
      composition: 'Paracetamol IP',
      strength: '650 mg',
      dosageForm: 'Tablet',
      packSize: '15 Tablets / Strip',
      manufacturer: 'Micro Labs Ltd',
      batchNumber: 'DL2509A',
      expiryDate: '2027-01-15',
      quantity: 20,
      purchasePrice: 24.5,
      mrp: 48.0, // Intentionally differs from catalogue MRP ₹33.76
      uncertainFields: ['mrp'],
    },
    {
      brandName: 'Azithral 500 Tablet',
      composition: 'Azithromycin IP',
      strength: '500 mg',
      dosageForm: 'Tablet',
      packSize: '5 Tablets / Strip',
      manufacturer: 'Alembic Pharma',
      batchNumber: 'AZ5108R',
      expiryDate: '2027-11-30',
      quantity: 15,
      purchasePrice: 92.0,
      mrp: 131.9,
      uncertainFields: ['batchNumber'],
    },
  ],
};

export const StockManagementPage: React.FC<StockManagementPageProps> = ({
  lang,
  initialAction = 'add',
  preselectedMedicineId,
  preselectedBatchId,
  selectionNonce,
  prefilledDraft,
  onClearPrefill,
  onSelectContext,
  medicines,
  batches,
  invoices,
  stockLogs,
  onAddNewStock,
  onApproveInvoiceItems,
  onApprovePendingInvoice,
  onUpdateBatch,
  onRecordRescue,
}) => {
  const txt = getText(lang);
  const [action, setAction] = useState<StockMgmtAction>(initialAction);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setAction(initialAction);
  }, [initialAction]);

  // 1. Add New Stock State
  const [brandName, setBrandName] = useState('');
  const [composition, setComposition] = useState('');
  const [strength, setStrength] = useState('');
  const [dosageForm, setDosageForm] = useState('Tablet');
  const [packSizeNote, setPackSizeNote] = useState('');
  const [manufacturer, setManufacturer] = useState('');
  const [batchNumber, setBatchNumber] = useState('');
  const [quantity, setQuantity] = useState(20);
  const [purchasePrice, setPurchasePrice] = useState(50);
  const [mrp, setMrp] = useState(75);
  const [expiryDate, setExpiryDate] = useState('2028-06-30');
  const [supplierName, setSupplierName] = useState('Kaveri Pharma Distributors');
  const [confirmAddOpen, setConfirmAddOpen] = useState(false);
  const [prefillBanner, setPrefillBanner] = useState<string | null>(null);

  useEffect(() => {
    if (prefilledDraft) {
      if (prefilledDraft.brandName) setBrandName(prefilledDraft.brandName);
      if (prefilledDraft.composition) setComposition(prefilledDraft.composition);
      if (prefilledDraft.strength) setStrength(prefilledDraft.strength);
      if (prefilledDraft.dosageForm) setDosageForm(prefilledDraft.dosageForm);
      if (prefilledDraft.manufacturer) setManufacturer(prefilledDraft.manufacturer);
      if (prefilledDraft.batchNumber) setBatchNumber(prefilledDraft.batchNumber);
      if (prefilledDraft.expiryDate) setExpiryDate(prefilledDraft.expiryDate);
      if (typeof prefilledDraft.quantity === 'number' && prefilledDraft.quantity > 0) {
        setQuantity(prefilledDraft.quantity);
      }
      if (typeof prefilledDraft.mrp === 'number' && prefilledDraft.mrp > 0) {
        setMrp(prefilledDraft.mrp);
      }
      if (typeof prefilledDraft.purchasePrice === 'number' && prefilledDraft.purchasePrice > 0) {
        setPurchasePrice(prefilledDraft.purchasePrice);
      }
      if (prefilledDraft.supplierName) setSupplierName(prefilledDraft.supplierName);
      setPrefillBanner(
        'Prefilled from AI review. Please verify Batch Number, Expiry Date, Quantity, and Purchase Cost before saving.'
      );
      setAction('add');
    }
  }, [prefilledDraft]);

  const addCatalogueSuggestions = useMemo(() => findCatalogueMatches(brandName), [brandName]);

  const applyCatalogueToAddForm = (cat: CatalogueMedicine) => {
    setBrandName(cat.brandName);
    setComposition(cat.composition);
    setStrength(cat.strength);
    setDosageForm(cat.dosageForm);
    setPackSizeNote(cat.packSize);
    setManufacturer(cat.manufacturer);
    setMrp(cat.mrp);
  };

  // Voice Stock Input State (Hindi, English, Hinglish)
  const [voiceInputOpen, setVoiceInputOpen] = useState(false);
  const [voiceTranscript, setVoiceTranscript] = useState('');
  const [voiceParsing, setVoiceParsing] = useState(false);
  const [voiceError, setVoiceError] = useState<string | null>(null);
  const [voiceResult, setVoiceResult] = useState<VoiceStockInterpretation | null>(null);
  const [voiceStockCheckReply, setVoiceStockCheckReply] = useState<string | null>(null);

  // 2. Invoice Scan State
  const [invFileName, setInvFileName] = useState('');
  const [invBase64, setInvBase64] = useState<string | undefined>();
  const [invMime, setInvMime] = useState<string | undefined>();
  const [invText, setInvText] = useState('');
  const [invSourceType, setInvSourceType] = useState<'image' | 'pdf' | 'spreadsheet'>('image');
  const [extracting, setExtracting] = useState(false);
  const [draftInvoice, setDraftInvoice] = useState<ExtractedInvoicePayload | null>(null);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [extractNotice, setExtractNotice] = useState<string | null>(null);

  // 3. Barcode Scan State
  const [barcodeInput, setBarcodeInput] = useState('');
  const [matchedCatalogue, setMatchedCatalogue] =
    useState<ReturnType<typeof lookupCatalogueByBarcode>>(null);
  const [bcBatch, setBcBatch] = useState('');
  const [bcExpiry, setBcExpiry] = useState('2028-05-30');
  const [bcQty, setBcQty] = useState(15);
  const [bcCost, setBcCost] = useState(24);
  const [bcSupplier, setBcSupplier] = useState('Kaveri Pharma Distributors');

  // 4. Update / Edit Stock State
  const [selectedMedId, setSelectedMedId] = useState<string>(
    preselectedMedicineId || medicines[0]?.id || ''
  );
  const medBatches = batches.filter((b) => b.medicineId === selectedMedId);
  const [selectedBatchId, setSelectedBatchId] = useState<string>(() => {
    if (
      preselectedBatchId &&
      medBatches.some((b) => b.id === preselectedBatchId)
    ) {
      return preselectedBatchId;
    }
    return medBatches[0]?.id || '';
  });

  useEffect(() => {
    if (preselectedMedicineId) {
      setSelectedMedId(preselectedMedicineId);
      setAction('edit');
      if (preselectedBatchId) {
        const match = batches.find(
          (b) => b.id === preselectedBatchId && b.medicineId === preselectedMedicineId
        );
        if (match) {
          setSelectedBatchId(match.id);
        }
      }
    }
  }, [preselectedMedicineId, preselectedBatchId, selectionNonce, batches]);

  useEffect(() => {
    const validCurrent = batches.find(
      (b) => b.id === selectedBatchId && b.medicineId === selectedMedId
    );
    if (validCurrent) return;
    if (preselectedBatchId) {
      const requested = batches.find(
        (b) => b.id === preselectedBatchId && b.medicineId === selectedMedId
      );
      if (requested) {
        setSelectedBatchId(requested.id);
        return;
      }
    }
    const first = batches.find((b) => b.medicineId === selectedMedId);
    setSelectedBatchId(first?.id || '');
  }, [selectedMedId, selectedBatchId, preselectedBatchId, batches]);

  const activeBatch = batches.find((b) => b.id === selectedBatchId) || null;
  const [editQty, setEditQty] = useState<number>(activeBatch?.quantity ?? 0);
  const [editBatchNo, setEditBatchNo] = useState<string>(activeBatch?.batchNumber ?? '');
  const [editExpiry, setEditExpiry] = useState<string>(activeBatch?.expiryDate ?? '');
  const [editCost, setEditCost] = useState<number>(activeBatch?.purchasePrice ?? 0);
  const [editMrp, setEditMrp] = useState<number>(activeBatch?.mrp ?? 0);
  const [editReasonType, setEditReasonType] = useState<
    'sale' | 'return' | 'damage' | 'correction' | 'edit'
  >('sale');
  const [editNote, setEditNote] = useState('Updated at pharmacy counter');
  const [confirmEditOpen, setConfirmEditOpen] = useState(false);

  useEffect(() => {
    if (activeBatch) {
      setEditQty(activeBatch.quantity);
      setEditBatchNo(activeBatch.batchNumber);
      setEditExpiry(activeBatch.expiryDate);
      setEditCost(activeBatch.purchasePrice);
      setEditMrp(activeBatch.mrp);
      onSelectContext?.({
        medicineName: activeBatch.brandName,
        batchNumber: activeBatch.batchNumber,
      });
    }
  }, [activeBatch, onSelectContext]);

  // Voice interpretation handler
  const handleInterpretVoice = async (textToParse: string) => {
    const clean = textToParse.trim();
    if (!clean) return;
    setVoiceTranscript(clean);
    setVoiceParsing(true);
    setVoiceError(null);
    setVoiceResult(null);
    setVoiceStockCheckReply(null);

    try {
      const parsed = await postJson<VoiceStockInterpretation>('/api/ai/voice-stock', {
        transcript: clean,
        languageHint: lang,
      });
      setVoiceResult(parsed);

      if (parsed.intent === 'check_stock' && !parsed.needsClarification) {
        const q = (parsed.brandName || clean).toLowerCase();
        const found = medicines.filter(
          (m) => m.brandName.toLowerCase().includes(q) || m.composition.toLowerCase().includes(q)
        );
        if (found.length === 0) {
          setVoiceStockCheckReply(`No matching stock record found for "${parsed.brandName || clean}".`);
        } else {
          setVoiceStockCheckReply(
            found
              .map((m) => `${m.brandName}: ${m.totalQty} units (Reorder threshold: ${m.reorderThreshold})`)
              .join(' | ')
          );
        }
      }
    } catch (err) {
      setVoiceError(err instanceof Error ? err.message : 'Voice interpretation failed.');
    } finally {
      setVoiceParsing(false);
    }
  };

  const handleApplyVoicePrefill = () => {
    if (!voiceResult || voiceResult.needsClarification) return;
    const cat = findCatalogueMatches(voiceResult.brandName)[0];
    if (voiceResult.intent === 'add_stock') {
      setBrandName(cat?.brandName || voiceResult.brandName);
      setComposition(cat?.composition || voiceResult.composition || 'Standard Composition');
      setStrength(cat?.strength || voiceResult.strength || '');
      setDosageForm(cat?.dosageForm || voiceResult.dosageForm || 'Tablet');
      setPackSizeNote(cat?.packSize || voiceResult.packSize || '');
      setManufacturer(cat?.manufacturer || '');
      if (voiceResult.batchNumber) setBatchNumber(voiceResult.batchNumber);
      if (voiceResult.expiryDate) setExpiryDate(voiceResult.expiryDate);
      if (typeof voiceResult.quantity === 'number' && voiceResult.quantity > 0) {
        setQuantity(voiceResult.quantity);
      }
      if (typeof voiceResult.mrp === 'number' && voiceResult.mrp > 0) {
        setMrp(voiceResult.mrp);
      } else if (cat?.mrp) {
        setMrp(cat.mrp);
      }
      if (typeof voiceResult.purchasePrice === 'number' && voiceResult.purchasePrice > 0) {
        setPurchasePrice(voiceResult.purchasePrice);
      }
      if (voiceResult.supplierName) setSupplierName(voiceResult.supplierName);
      setPrefillBanner(
        `Prefilled from voice command ("${voiceResult.transcript}"). Verify batch number & expiry before saving.`
      );
      setAction('add');
      setVoiceResult(null);
      return;
    }

    if (voiceResult.intent === 'record_sale' || voiceResult.intent === 'update_expiry') {
      const targetMed = medicines.find(
        (m) =>
          m.brandName.toLowerCase().includes(voiceResult.brandName.toLowerCase()) ||
          m.composition.toLowerCase().includes(voiceResult.brandName.toLowerCase())
      );
      if (targetMed) {
        setSelectedMedId(targetMed.id);
        const batch = batches.find((b) => b.medicineId === targetMed.id);
        if (batch) {
          setSelectedBatchId(batch.id);
          if (voiceResult.intent === 'record_sale' && typeof voiceResult.quantity === 'number') {
            setEditReasonType('sale');
            setEditQty(Math.max(0, batch.quantity - voiceResult.quantity));
            setEditNote(`Voice sale entry: ${voiceResult.transcript}`);
          } else if (voiceResult.intent === 'update_expiry' && voiceResult.expiryDate) {
            setEditReasonType('edit');
            setEditExpiry(voiceResult.expiryDate);
            setEditNote(`Voice expiry update: ${voiceResult.transcript}`);
          }
        }
      }
      setAction('edit');
      setVoiceResult(null);
    }
  };

  // Handlers
  const submitConfirmedAdd = async () => {
    setBusy(true);
    try {
      await onAddNewStock({
        brandName,
        composition,
        strength,
        dosageForm,
        manufacturer,
        batchNumber,
        quantity: Number(quantity),
        purchasePrice: Number(purchasePrice),
        mrp: Number(mrp),
        expiryDate,
        supplierName,
        sourceLabel: packSizeNote ? `Manual entry (${packSizeNote})` : undefined,
      });
      setConfirmAddOpen(false);
      setPrefillBanner(null);
      onClearPrefill?.();
      setFeedback(`Added ${quantity} units of ${brandName} (Batch ${batchNumber}) to stock.`);
      setBrandName('');
      setComposition('');
      setStrength('');
      setPackSizeNote('');
      setBatchNumber('');
    } finally {
      setBusy(false);
    }
  };

  const handleInvoiceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setInvFileName(f.name);
    setExtractNotice(null);
    setExtractError(null);
    if (f.name.endsWith('.csv') || f.type.startsWith('text/')) {
      setInvSourceType('spreadsheet');
      setInvText(await f.text());
      setInvBase64(undefined);
      setInvMime(undefined);
    } else {
      setInvSourceType(f.type === 'application/pdf' ? 'pdf' : 'image');
      setInvMime(f.type || 'image/jpeg');
      const r = new FileReader();
      r.onload = () => {
        const s = String(r.result || '');
        setInvBase64(s.includes(',') ? s.split(',')[1] : s);
      };
      r.readAsDataURL(f);
    }
  };

  const handleRunInvoiceExtraction = async () => {
    setExtracting(true);
    setExtractNotice(null);
    setExtractError(null);
    try {
      const data = await postJson<ExtractedInvoicePayload>('/api/ai/extract-invoice', {
        fileBase64: invBase64,
        mimeType: invMime,
        textContent: invText || undefined,
        filename: invFileName || 'invoice',
      });
      if (!Array.isArray(data.items) || data.items.length === 0) {
        throw new Error(
          'No medicine line items could be read clearly from this file. Please upload a clearer image, paste CSV text, or load the demonstration sample.'
        );
      }
      setDraftInvoice(data);
    } catch (err) {
      setExtractError(
        err instanceof Error
          ? err.message
          : 'Live AI extraction failed. Please check the uploaded file or try again.'
      );
    } finally {
      setExtracting(false);
    }
  };

  const handleLoadDemoInvoice = () => {
    setExtractError(null);
    setDraftInvoice(DEMO_INVOICE_EXTRACTION);
    setExtractNotice(
      'Demonstration Mode: Sample invoice extraction loaded. Review and edit any field below before approving.'
    );
  };

  const handleLoadDuplicateDemoInvoice = () => {
    setExtractError(null);
    setDraftInvoice(DEMO_DUPLICATE_MISMATCH_INVOICE);
    setExtractNotice(
      'Demonstration Validation Example: Duplicate bill number (KVR-2041), MRP mismatch vs catalogue, and batch conflict checks loaded for review.'
    );
  };

  // Invoice Validation Summary (duplicate invoice, missing fields, catalogue match, batch conflict)
  const invoiceValidation = useMemo(() => {
    if (!draftInvoice) return null;
    const isDuplicateInvoice =
      draftInvoice.invoiceNumber.trim().length > 0 &&
      invoices.some(
        (i) => i.invoiceNumber.trim().toLowerCase() === draftInvoice.invoiceNumber.trim().toLowerCase()
      );

    const itemChecks = draftInvoice.items.map((it) => {
      const uncertain = new Set(it.uncertainFields || []);
      const missingFields: string[] = [];
      if (!it.brandName.trim()) missingFields.push('brandName');
      if (!it.batchNumber.trim()) missingFields.push('batchNumber');
      if (!it.expiryDate.trim()) missingFields.push('expiryDate');
      if (!it.quantity || it.quantity <= 0) missingFields.push('quantity');
      if (!it.purchasePrice || it.purchasePrice <= 0) missingFields.push('purchasePrice');

      const catalogueMatch = findCatalogueMatches(it.brandName)[0] || null;
      const mrpMismatch =
        catalogueMatch && it.mrp > 0 && Math.abs(catalogueMatch.mrp - it.mrp) > 2;

      const batchConflict =
        it.batchNumber.trim().length > 0 &&
        batches.find(
          (b) =>
            b.batchNumber.trim().toLowerCase() === it.batchNumber.trim().toLowerCase() &&
            (b.brandName.toLowerCase() !== it.brandName.trim().toLowerCase() ||
              (it.expiryDate && b.expiryDate !== it.expiryDate))
        );

      return {
        uncertain,
        missingFields,
        catalogueMatch,
        mrpMismatch,
        batchConflict,
      };
    });

    const hasBlockingMissing = itemChecks.some((c) => c.missingFields.length > 0);
    return { isDuplicateInvoice, itemChecks, hasBlockingMissing };
  }, [draftInvoice, invoices, batches]);

  const handleConfirmInvoice = async () => {
    if (!draftInvoice || draftInvoice.items.length === 0) return;
    if (invoiceValidation?.hasBlockingMissing) {
      setExtractError(
        'Please complete all missing required fields (Brand, Batch No, Expiry Date, Qty, and Purchase Cost) before approving.'
      );
      return;
    }
    setBusy(true);
    try {
      await onApproveInvoiceItems({
        invoiceNumber: draftInvoice.invoiceNumber,
        supplierName: draftInvoice.supplierName,
        invoiceDate: draftInvoice.invoiceDate,
        totalAmount: draftInvoice.totalAmount,
        sourceType: invSourceType,
        items: draftInvoice.items,
      });
      setFeedback(
        `Invoice #${draftInvoice.invoiceNumber} approved — ${draftInvoice.items.length} line item(s) added to My Stock.`
      );
      setDraftInvoice(null);
      setInvText('');
      setInvFileName('');
      setExtractNotice(null);
    } finally {
      setBusy(false);
    }
  };

  const handleLookupBarcode = (code: string) => {
    setBarcodeInput(code);
    setMatchedCatalogue(lookupCatalogueByBarcode(code));
  };

  const handleSaveBarcodeStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchedCatalogue || !bcBatch.trim()) return;
    setBusy(true);
    try {
      await onAddNewStock({
        brandName: matchedCatalogue.brandName,
        composition: matchedCatalogue.composition,
        strength: matchedCatalogue.strength,
        dosageForm: matchedCatalogue.dosageForm,
        manufacturer: matchedCatalogue.manufacturer,
        batchNumber: bcBatch.trim(),
        quantity: Number(bcQty),
        purchasePrice: Number(bcCost),
        mrp: matchedCatalogue.mrp,
        expiryDate: bcExpiry,
        supplierName: bcSupplier,
        sourceLabel: `Barcode ${matchedCatalogue.barcode} scan`,
      });
      setFeedback(
        `Added ${bcQty} units of ${matchedCatalogue.brandName} (Batch ${bcBatch}) from barcode lookup.`
      );
      setBcBatch('');
      setBarcodeInput('');
      setMatchedCatalogue(null);
    } finally {
      setBusy(false);
    }
  };

  const handleConfirmBatchUpdate = async () => {
    if (!activeBatch) return;
    setBusy(true);
    try {
      await onUpdateBatch({
        batchId: activeBatch.id,
        medicineId: activeBatch.medicineId,
        newQuantity: Number(editQty),
        newBatchNumber: editBatchNo.trim(),
        newExpiryDate: editExpiry,
        newPurchasePrice: Number(editCost),
        newMrp: Number(editMrp),
        actionType: editReasonType,
        reason: editNote,
      });
      setConfirmEditOpen(false);
      setFeedback(`Updated batch ${editBatchNo} for ${activeBatch.brandName}.`);
    } finally {
      setBusy(false);
    }
  };

  return (
    <div className="space-y-6">
      <div className="pb-4 border-b border-[#DDD5C7] flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[#30342F]">{txt.stockMgmtTitle}</h1>
          <p className="text-sm text-[#5A6056] mt-1">{txt.stockMgmtDesc}</p>
        </div>

        <button
          type="button"
          onClick={() => setVoiceInputOpen((v) => !v)}
          className={`min-h-[42px] px-4 py-2 rounded-lg border text-xs font-medium inline-flex items-center gap-2 self-start whitespace-nowrap transition-colors ${
            voiceInputOpen
              ? 'bg-[#315B4B] text-white border-[#315B4B]'
              : 'bg-[#FFFCF6] hover:bg-[#A7B5A0]/20 text-[#315B4B] border-[#CFC6B6]'
          }`}
        >
          <Mic className="w-4 h-4" />
          <span>{lang === 'hi' ? 'वॉइस स्टॉक अपडेट' : 'Voice Stock Input (HI / Hinglish / EN)'}</span>
        </button>
      </div>

      {feedback && (
        <div className="bg-[#A7B5A0]/25 border border-[#A7B5A0] text-[#315B4B] px-4 py-3 rounded-lg text-sm flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            {feedback}
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="text-xs underline">
            Dismiss
          </button>
        </div>
      )}

      {/* Voice Stock Command Assistant Panel */}
      {voiceInputOpen && (
        <section className="bg-[#FFFCF6] border border-[#CFC6B6] rounded-lg p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[#30342F]">
                {lang === 'hi'
                  ? 'हिंदी / हिंग्लिश / अंग्रेज़ी में बोलें या लिखें'
                  : 'Speak or Type a Stock Command'}
              </h2>
              <p className="text-xs text-[#5A6056]">
                Supports Hindi, English & Hinglish (e.g. "Do Dolo 650 ki strips add kar do", "Is batch ki expiry March 2027 hai", "Paracetamol ka stock kitna bacha hai?"). Stock updates only after your confirmation.
              </p>
            </div>
            <VoiceCaptureButton
              compact
              label={lang === 'hi' ? 'माइक से बोलें' : 'Record Voice'}
              onTranscript={handleInterpretVoice}
              onError={(msg) => setVoiceError(msg)}
            />
          </div>

          <div className="flex flex-col sm:flex-row gap-2">
            <input
              type="text"
              value={voiceTranscript}
              onChange={(e) => setVoiceTranscript(e.target.value)}
              placeholder='Try: "Do Dolo 650 ki strips add kar do" or "Crocin ke 10 strips stock mein hain"'
              className="flex-1 min-h-[44px] px-3.5 bg-[#FFFCF6] border border-[#CFC6B6] rounded-lg text-sm"
            />
            <button
              type="button"
              onClick={() => handleInterpretVoice(voiceTranscript)}
              disabled={voiceParsing || !voiceTranscript.trim()}
              className="min-h-[44px] px-5 py-2 bg-[#315B4B] hover:bg-[#26483B] text-white text-xs font-medium rounded-lg inline-flex items-center justify-center gap-1.5 disabled:opacity-50"
            >
              {voiceParsing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{voiceParsing ? 'Interpreting...' : 'Interpret Command'}</span>
            </button>
          </div>

          {voiceError && (
            <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#9E2A2B] px-3.5 py-2.5 rounded-md text-xs">
              {voiceError}
            </div>
          )}

          {voiceStockCheckReply && (
            <div className="bg-[#A7B5A0]/22 border border-[#A7B5A0] text-[#315B4B] px-4 py-3 rounded-lg text-xs font-medium">
              Stock Check Result: {voiceStockCheckReply}
            </div>
          )}

          {voiceResult && (
            <div className="bg-[#F3EDE2] border border-[#DDD5C7] rounded-lg p-4 space-y-3 text-xs">
              {voiceResult.needsClarification || voiceResult.intent === 'unclear' ? (
                <div className="bg-[#D0B17B]/18 border border-[#D0B17B] text-[#6D5020] p-3 rounded space-y-1">
                  <p className="font-semibold">Clarification Needed Before Changing Stock</p>
                  <p>{voiceResult.clarificationPrompt || 'Please repeat with the medicine name and quantity.'}</p>
                </div>
              ) : (
                voiceResult.intent !== 'check_stock' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-[#30342F] text-sm">
                        Confirm Voice Interpretation
                      </p>
                      <span className="font-mono text-[#315B4B] font-medium uppercase">
                        {voiceResult.intent.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-[#30342F]">
                      {lang === 'hi' ? voiceResult.confirmationHi : voiceResult.confirmationEn}
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-[#FFFCF6] border border-[#DDD5C7] p-2.5 rounded font-mono">
                      <span>Medicine: {voiceResult.brandName || '—'}</span>
                      <span>Qty: {voiceResult.quantity ?? '—'}</span>
                      <span>Batch: {voiceResult.batchNumber || 'Verify'}</span>
                      <span>Expiry: {voiceResult.expiryDate || 'Verify'}</span>
                    </div>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        onClick={handleApplyVoicePrefill}
                        className="min-h-[38px] px-4 py-1.5 bg-[#315B4B] hover:bg-[#26483B] text-white font-medium rounded-md"
                      >
                        Review & Prefill Form
                      </button>
                      <button
                        type="button"
                        onClick={() => setVoiceResult(null)}
                        className="min-h-[38px] px-3.5 py-1.5 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )
              )}
            </div>
          )}
        </section>
      )}

      {/* Five Clearly Distinguishable Actions */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-5 gap-2.5">
        {(
          [
            ['add', txt.actAdd, PackagePlus],
            ['invoice', txt.actInvoice, FileUp],
            ['barcode', txt.actBarcode, Barcode],
            ['edit', txt.actEdit, SlidersHorizontal],
            ['activity', txt.actActivity, History],
          ] as const
        ).map(([key, label, Icon]) => {
          const active = action === key;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setAction(key)}
              className={`min-h-[50px] px-3 py-2.5 rounded-lg border text-sm font-medium flex items-center justify-center gap-2 transition-colors text-center leading-tight ${
                active
                  ? 'bg-[#315B4B] text-white border-[#315B4B]'
                  : 'bg-[#FFFCF6] text-[#30342F] border-[#CFC6B6] hover:bg-[#EAE3D7]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span>{label}</span>
            </button>
          );
        })}
      </div>

      {/* 1. ADD NEW STOCK */}
      {action === 'add' && (
        <section className="bg-[#FFFCF6] border border-[#DDD5C7] rounded-lg p-6 max-w-3xl space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-[#30342F]">{txt.actAdd}</h2>
            <p className="text-xs text-[#5A6056] mt-0.5">
              Catalogue fields (brand, salt, strength, MRP) can be autofilled from our central catalogue, while batch number, expiry, and quantity are confirmed per physical strip/box.
            </p>
          </div>

          {prefillBanner && (
            <div className="bg-[#D0B17B]/18 border border-[#D0B17B] text-[#6D5020] px-3.5 py-2.5 rounded-md text-xs flex items-center justify-between gap-2">
              <span>{prefillBanner}</span>
              <button
                type="button"
                onClick={() => {
                  setPrefillBanner(null);
                  onClearPrefill?.();
                }}
                className="underline shrink-0"
              >
                Dismiss
              </button>
            </div>
          )}

          {/* Live Catalogue Suggestion Bar when typing brand name */}
          {addCatalogueSuggestions.length > 0 && (
            <div className="bg-[#F3EDE2] border border-[#DDD5C7] rounded-md p-3 space-y-2">
              <p className="text-xs font-medium text-[#5A6056]">
                Autofill catalogue details (salt, strength, form, MRP):
              </p>
              <div className="flex flex-wrap gap-2">
                {addCatalogueSuggestions.map((cat) => (
                  <button
                    key={cat.barcode}
                    type="button"
                    onClick={() => applyCatalogueToAddForm(cat)}
                    className="px-3 py-1.5 bg-[#FFFCF6] hover:bg-[#A7B5A0]/20 border border-[#CFC6B6] rounded text-xs font-medium text-[#30342F]"
                  >
                    {cat.brandName} · {cat.packSize} · ₹{cat.mrp}
                  </button>
                ))}
              </div>
            </div>
          )}

          <form
            onSubmit={(e) => {
              e.preventDefault();
              setConfirmAddOpen(true);
            }}
            className="grid grid-cols-1 sm:grid-cols-2 gap-4 text-sm"
          >
            <label className="block">
              <span className="text-xs font-medium text-[#30342F]">Medicine / Brand Name *</span>
              <input
                required
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                placeholder="e.g. Dolo 650 Tablet"
                className="mt-1 w-full min-h-[44px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#30342F]">Salt / Composition *</span>
              <input
                required
                value={composition}
                onChange={(e) => setComposition(e.target.value)}
                placeholder="e.g. Paracetamol IP"
                className="mt-1 w-full min-h-[44px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#30342F]">Strength</span>
              <input
                value={strength}
                onChange={(e) => setStrength(e.target.value)}
                placeholder="e.g. 650 mg"
                className="mt-1 w-full min-h-[44px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#30342F]">Dosage Form</span>
              <select
                value={dosageForm}
                onChange={(e) => setDosageForm(e.target.value)}
                className="mt-1 w-full min-h-[44px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md"
              >
                <option value="Tablet">Tablet</option>
                <option value="Capsule">Capsule</option>
                <option value="Syrup">Syrup</option>
                <option value="Injection">Injection</option>
                <option value="Gel">Gel / Ointment</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#30342F]">Batch Number *</span>
              <input
                required
                value={batchNumber}
                onChange={(e) => setBatchNumber(e.target.value)}
                placeholder="e.g. DL2604B"
                className="mt-1 w-full min-h-[44px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md font-mono"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#30342F]">Expiry Date *</span>
              <input
                type="date"
                required
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="mt-1 w-full min-h-[44px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md font-mono"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#30342F]">Quantity (Strips / Units) *</span>
              <input
                type="number"
                min={1}
                required
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                className="mt-1 w-full min-h-[44px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md font-mono"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#30342F]">Supplier</span>
              <input
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                className="mt-1 w-full min-h-[44px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#30342F]">Purchase Cost (₹)</span>
              <input
                type="number"
                step="0.01"
                min={0}
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(Number(e.target.value))}
                className="mt-1 w-full min-h-[44px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md font-mono"
              />
            </label>
            <label className="block">
              <span className="text-xs font-medium text-[#30342F]">MRP (₹) *</span>
              <input
                type="number"
                step="0.01"
                min={0}
                required
                value={mrp}
                onChange={(e) => setMrp(Number(e.target.value))}
                className="mt-1 w-full min-h-[44px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md font-mono"
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="text-xs font-medium text-[#30342F]">Manufacturer</span>
              <input
                value={manufacturer}
                onChange={(e) => setManufacturer(e.target.value)}
                placeholder="e.g. Micro Labs Ltd"
                className="mt-1 w-full min-h-[44px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md"
              />
            </label>

            <div className="sm:col-span-2 pt-2">
              <button
                type="submit"
                className="min-h-[48px] px-6 py-2.5 bg-[#315B4B] hover:bg-[#26483B] text-white text-sm font-medium rounded-lg"
              >
                Review & Save Stock
              </button>
            </div>
          </form>

          {confirmAddOpen && (
            <div className="bg-[#D0B17B]/18 border border-[#D0B17B] rounded-lg p-4 space-y-3">
              <p className="text-sm font-semibold text-[#30342F]">
                Confirm adding {quantity} units of {brandName} (Batch {batchNumber}, Exp {expiryDate})?
              </p>
              <div className="flex gap-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={submitConfirmedAdd}
                  className="min-h-[42px] px-4 py-2 bg-[#315B4B] text-white text-xs font-medium rounded-md"
                >
                  {busy ? 'Saving...' : 'Confirm & Save'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAddOpen(false)}
                  className="min-h-[42px] px-4 py-2 bg-[#FFFCF6] border border-[#CFC6B6] text-xs font-medium rounded-md"
                >
                  Go Back
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* 2. SCAN / UPLOAD INVOICE */}
      {action === 'invoice' && (
        <div className="space-y-6">
          <section className="bg-[#FFFCF6] border border-[#DDD5C7] rounded-lg p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-[#30342F]">{txt.actInvoice}</h2>
                <p className="text-xs text-[#5A6056]">
                  Upload an invoice photo, PDF, or CSV spreadsheet. Uncertain fields, duplicate bills, and batch mismatches are flagged before you approve.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2">
                <button
                  type="button"
                  onClick={handleLoadDemoInvoice}
                  className="min-h-[40px] px-3.5 py-2 bg-[#EAE3D7] hover:bg-[#E1D8C8] border border-[#CFC6B6] text-xs font-medium text-[#30342F] rounded-md whitespace-nowrap"
                >
                  Load Sample Demonstration Bill
                </button>
                <button
                  type="button"
                  onClick={handleLoadDuplicateDemoInvoice}
                  className="min-h-[40px] px-3.5 py-2 bg-[#FFF6EA] hover:bg-[#F7E8D0] border border-[#D0B17B] text-xs font-medium text-[#7A5B22] rounded-md whitespace-nowrap"
                >
                  Test Duplicate & Mismatch Check
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <label
                className="border-2 border-dashed border-[#A7B5A0] hover:border-[#315B4B] rounded-2xl p-6 flex flex-col items-center justify-center text-center cursor-pointer transition-all hover:shadow-sm"
                style={{
                  background:
                    'linear-gradient(155deg, var(--fm-surface) 0%, var(--fm-bg) 65%, rgba(167,181,160,0.22) 100%)',
                }}
              >
                <UploadMotifIllustration variant="invoice" />
                <span className="text-sm font-medium text-[#30342F] mt-2">
                  {invFileName || 'Choose Invoice Photo, PDF, or CSV'}
                </span>
                <span className="text-xs text-[#5A6056] mt-1">Camera photo, JPG, PNG, PDF, CSV</span>
                <input
                  type="file"
                  accept="image/*,.pdf,.csv,text/csv,text/plain"
                  capture="environment"
                  onChange={handleInvoiceFile}
                  className="hidden"
                />
              </label>

              <textarea
                rows={4}
                value={invText}
                onChange={(e) => setInvText(e.target.value)}
                placeholder="Or paste invoice text / spreadsheet rows here..."
                className="w-full p-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-lg text-sm font-mono"
              />
            </div>

            <button
              type="button"
              onClick={handleRunInvoiceExtraction}
              disabled={extracting || (!invBase64 && !invText.trim())}
              className="min-h-[46px] px-5 py-2.5 bg-[#315B4B] hover:bg-[#26483B] text-white text-sm font-medium rounded-lg disabled:opacity-50 inline-flex items-center gap-2"
            >
              {extracting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{extracting ? 'Reading invoice...' : 'Extract Details for Review'}</span>
            </button>
          </section>

          {extractError && (
            <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#9E2A2B] px-4 py-3 rounded-lg text-xs flex items-center justify-between gap-2">
              <span>{extractError}</span>
              <button type="button" onClick={() => setExtractError(null)} className="underline">
                Dismiss
              </button>
            </div>
          )}

          {extractNotice && (
            <div className="bg-[#D0B17B]/18 border border-[#D0B17B] text-[#6D5020] px-4 py-3 rounded-lg text-xs">
              {extractNotice}
            </div>
          )}

          {draftInvoice && invoiceValidation && (
            <section className="bg-[#FFFCF6] border border-[#315B4B] rounded-lg p-6 space-y-4">
              <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
                <div>
                  <h3 className="text-base font-semibold text-[#30342F]">
                    Review & Correct Extracted Items{' '}
                    {draftInvoice.isDemoExtraction ? '(Demonstration Sample)' : ''}
                  </h3>
                  <p className="text-xs text-[#5A6056]">
                    Invoice #{draftInvoice.invoiceNumber || 'Missing'} · {draftInvoice.supplierName || 'Supplier'} · Stock changes ONLY after approval.
                  </p>
                </div>
                <button
                  type="button"
                  disabled={busy || draftInvoice.items.length === 0 || invoiceValidation.hasBlockingMissing}
                  onClick={handleConfirmInvoice}
                  className="min-h-[44px] px-5 py-2 bg-[#315B4B] hover:bg-[#26483B] text-white text-sm font-medium rounded-lg whitespace-nowrap disabled:opacity-50"
                >
                  {busy ? 'Saving...' : 'Approve & Update Stock'}
                </button>
              </div>

              {/* Validation Warnings */}
              <div className="space-y-2">
                {invoiceValidation.isDuplicateInvoice && (
                  <div className="bg-[#FEF2F2] border border-[#FECACA] text-[#9E2A2B] px-3.5 py-2 rounded text-xs flex items-center gap-2 font-medium">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      Duplicate Invoice Warning: Invoice #{draftInvoice.invoiceNumber} is already recorded in your invoice history.
                    </span>
                  </div>
                )}

                {invoiceValidation.hasBlockingMissing && (
                  <div className="bg-[#D0B17B]/18 border border-[#D0B17B] text-[#6D5020] px-3.5 py-2 rounded text-xs flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>
                      Some required fields (amber border) are missing or illegible. Please fill them before approving.
                    </span>
                  </div>
                )}
              </div>

              <div className="overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[#DDD5C7] bg-[#EAE3D7] text-xs text-[#5A6056]">
                      <th className="py-2 px-2">Medicine & Validation</th>
                      <th className="py-2 px-2">Batch No.</th>
                      <th className="py-2 px-2">Expiry</th>
                      <th className="py-2 px-2">Qty</th>
                      <th className="py-2 px-2">Cost (₹)</th>
                      <th className="py-2 px-2">MRP (₹)</th>
                      <th className="py-2 px-2" />
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[#EAE3D7]">
                    {draftInvoice.items.map((it, idx) => {
                      const check = invoiceValidation.itemChecks[idx];
                      const warnCls = (field: string) =>
                        check.uncertain.has(field) || check.missingFields.includes(field)
                          ? 'border-[#B96F58] bg-[#D0B17B]/18'
                          : 'border-[#CFC6B6] bg-[#FFFCF6]';

                      return (
                        <tr key={idx}>
                          <td className="py-2 px-2 space-y-1">
                            <input
                              value={it.brandName}
                              onChange={(e) => {
                                const next = [...draftInvoice.items];
                                next[idx] = { ...next[idx], brandName: e.target.value };
                                setDraftInvoice({ ...draftInvoice, items: next });
                              }}
                              className={`w-44 px-2 py-1.5 border rounded ${warnCls('brandName')}`}
                            />
                            {check.catalogueMatch && check.mrpMismatch && (
                              <button
                                type="button"
                                onClick={() => {
                                  const next = [...draftInvoice.items];
                                  next[idx] = {
                                    ...next[idx],
                                    brandName: check.catalogueMatch!.brandName,
                                    composition: check.catalogueMatch!.composition,
                                    strength: check.catalogueMatch!.strength,
                                    dosageForm: check.catalogueMatch!.dosageForm,
                                    mrp: check.catalogueMatch!.mrp,
                                  };
                                  setDraftInvoice({ ...draftInvoice, items: next });
                                }}
                                className="block text-[0.6875rem] text-[#854532] underline"
                              >
                                Catalogue MRP is ₹{check.catalogueMatch.mrp.toFixed(2)} — apply catalogue match?
                              </button>
                            )}
                            {check.batchConflict && (
                              <p className="text-[0.6875rem] text-[#9E2A2B]">
                                Batch conflict: {check.batchConflict.batchNumber} already linked to{' '}
                                {check.batchConflict.brandName} ({check.batchConflict.expiryDate})
                              </p>
                            )}
                          </td>
                          <td className="py-2 px-2 align-top">
                            <input
                              value={it.batchNumber}
                              onChange={(e) => {
                                const next = [...draftInvoice.items];
                                next[idx] = { ...next[idx], batchNumber: e.target.value };
                                setDraftInvoice({ ...draftInvoice, items: next });
                              }}
                              className={`w-28 px-2 py-1.5 border rounded font-mono ${warnCls('batchNumber')}`}
                            />
                          </td>
                          <td className="py-2 px-2 align-top">
                            <input
                              value={it.expiryDate}
                              placeholder="YYYY-MM-DD"
                              onChange={(e) => {
                                const next = [...draftInvoice.items];
                                next[idx] = { ...next[idx], expiryDate: e.target.value };
                                setDraftInvoice({ ...draftInvoice, items: next });
                              }}
                              className={`w-32 px-2 py-1.5 border rounded font-mono ${warnCls('expiryDate')}`}
                            />
                          </td>
                          <td className="py-2 px-2 align-top">
                            <input
                              type="number"
                              value={it.quantity}
                              onChange={(e) => {
                                const next = [...draftInvoice.items];
                                next[idx] = { ...next[idx], quantity: Number(e.target.value) };
                                setDraftInvoice({ ...draftInvoice, items: next });
                              }}
                              className={`w-20 px-2 py-1.5 border rounded font-mono ${warnCls('quantity')}`}
                            />
                          </td>
                          <td className="py-2 px-2 align-top">
                            <input
                              type="number"
                              step="0.01"
                              value={it.purchasePrice}
                              onChange={(e) => {
                                const next = [...draftInvoice.items];
                                next[idx] = {
                                  ...next[idx],
                                  purchasePrice: Number(e.target.value),
                                };
                                setDraftInvoice({ ...draftInvoice, items: next });
                              }}
                              className={`w-24 px-2 py-1.5 border rounded font-mono ${warnCls('purchasePrice')}`}
                            />
                          </td>
                          <td className="py-2 px-2 align-top">
                            <input
                              type="number"
                              step="0.01"
                              value={it.mrp}
                              onChange={(e) => {
                                const next = [...draftInvoice.items];
                                next[idx] = { ...next[idx], mrp: Number(e.target.value) };
                                setDraftInvoice({ ...draftInvoice, items: next });
                              }}
                              className={`w-24 px-2 py-1.5 border rounded font-mono ${warnCls('mrp')}`}
                            />
                          </td>
                          <td className="py-2 px-2 text-right align-top">
                            <button
                              type="button"
                              onClick={() =>
                                setDraftInvoice({
                                  ...draftInvoice,
                                  items: draftInvoice.items.filter((_, i) => i !== idx),
                                })
                              }
                              className="p-1.5 text-[#9E2A2B]"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </td>
                        </tr>
                      );
                    })}
                  </tbody>
                </table>
              </div>
            </section>
          )}

          <section className="bg-[#FFFCF6] border border-[#DDD5C7] rounded-lg p-5 space-y-3">
            <h3 className="text-sm font-semibold text-[#30342F]">Recent & Pending Invoices</h3>
            <div className="divide-y divide-[#EAE3D7] text-sm">
              {invoices.map((inv) => (
                <div key={inv.id} className="py-3 flex items-center justify-between gap-3">
                  <div>
                    <p className="font-medium text-[#30342F]">
                      #{inv.invoiceNumber} · {inv.supplierName}
                    </p>
                    <p className="text-xs text-[#5A6056]">
                      {inv.invoiceDate} · ₹{inv.totalAmount.toLocaleString('en-IN')} · {inv.notes}
                    </p>
                  </div>
                  {inv.status === 'approved' ? (
                    <span className="text-xs font-medium text-[#315B4B]">Approved</span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onApprovePendingInvoice(inv.id)}
                      className="min-h-[38px] px-3.5 py-1.5 bg-[#315B4B] text-white text-xs font-medium rounded-md"
                    >
                      Approve
                    </button>
                  )}
                </div>
              ))}
            </div>
          </section>
        </div>
      )}

      {/* 3. BARCODE SCANNING */}
      {action === 'barcode' && (
        <section className="bg-[#FFFCF6] border border-[#DDD5C7] rounded-lg p-6 max-w-2xl space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-[#30342F]">{txt.actBarcode}</h2>
            <p className="text-xs text-[#5A6056] mt-0.5">
              Catalogue Barcode Lookup: Scan or enter a product barcode to fetch catalogue details. Camera hardware integration requires native/HTTPS scanner permissions.
            </p>
          </div>

          <div className="space-y-2">
            <label className="block text-xs font-medium text-[#30342F]">
              Enter or Scan Product Barcode (EAN-13)
            </label>
            <input
              value={barcodeInput}
              onChange={(e) => handleLookupBarcode(e.target.value)}
              placeholder="e.g. 8901234560012"
              className="w-full min-h-[44px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md font-mono text-sm"
            />
            <div className="flex flex-wrap gap-2 pt-1">
              {CENTRAL_MEDICINE_CATALOGUE.slice(0, 4).map((c) => (
                <button
                  key={c.barcode}
                  type="button"
                  onClick={() => handleLookupBarcode(c.barcode)}
                  className="px-3 py-1.5 bg-[#EAE3D7] hover:bg-[#EAE3D7] border border-[#CFC6B6] rounded text-xs text-[#30342F]"
                >
                  Sample: {c.brandName} ({c.barcode})
                </button>
              ))}
            </div>
          </div>

          {matchedCatalogue ? (
            <form onSubmit={handleSaveBarcodeStock} className="space-y-4 pt-3 border-t border-[#EAE3D7]">
              <div className="bg-[#A7B5A0]/22 border border-[#A7B5A0] rounded-lg p-4 text-sm space-y-1">
                <p className="font-semibold text-[#30342F]">{matchedCatalogue.brandName}</p>
                <p className="text-xs text-[#315B4B]">
                  {matchedCatalogue.composition} · {matchedCatalogue.strength} · {matchedCatalogue.packSize} ·{' '}
                  {matchedCatalogue.manufacturer} · MRP ₹{matchedCatalogue.mrp.toFixed(2)}
                </p>
              </div>

              <p className="text-xs text-[#6D5020] bg-[#D0B17B]/18 border border-[#D0B17B] px-3 py-2 rounded">
                Product barcodes do not contain batch number, expiry date, or purchase cost. Please enter those batch details below:
              </p>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
                <label className="block">
                  <span className="text-xs font-medium text-[#30342F]">Batch Number *</span>
                  <input
                    required
                    value={bcBatch}
                    onChange={(e) => setBcBatch(e.target.value)}
                    placeholder="e.g. BC2026A"
                    className="mt-1 w-full min-h-[42px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md font-mono"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#30342F]">Expiry Date *</span>
                  <input
                    type="date"
                    required
                    value={bcExpiry}
                    onChange={(e) => setBcExpiry(e.target.value)}
                    className="mt-1 w-full min-h-[42px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md font-mono"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#30342F]">Quantity *</span>
                  <input
                    type="number"
                    min={1}
                    required
                    value={bcQty}
                    onChange={(e) => setBcQty(Number(e.target.value))}
                    className="mt-1 w-full min-h-[42px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md font-mono"
                  />
                </label>
                <label className="block">
                  <span className="text-xs font-medium text-[#30342F]">Purchase Cost (₹)</span>
                  <input
                    type="number"
                    step="0.01"
                    value={bcCost}
                    onChange={(e) => setBcCost(Number(e.target.value))}
                    className="mt-1 w-full min-h-[42px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md font-mono"
                  />
                </label>
                <label className="block sm:col-span-2">
                  <span className="text-xs font-medium text-[#30342F]">Supplier</span>
                  <input
                    value={bcSupplier}
                    onChange={(e) => setBcSupplier(e.target.value)}
                    className="mt-1 w-full min-h-[42px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md"
                  />
                </label>
              </div>

              <button
                type="submit"
                disabled={busy}
                className="min-h-[46px] px-5 py-2.5 bg-[#315B4B] hover:bg-[#26483B] text-white text-sm font-medium rounded-lg"
              >
                {busy ? 'Saving...' : 'Confirm & Add Batch to Stock'}
              </button>
            </form>
          ) : (
            barcodeInput.trim().length > 0 && (
              <p className="text-sm text-[#5A6056]">
                Barcode not found in demo catalogue. Use one of the sample barcodes above or enter the medicine under Add New Stock.
              </p>
            )
          )}
        </section>
      )}

      {/* 4. UPDATE / EDIT STOCK & EXPIRING BATCH RESCUE */}
      {action === 'edit' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-7 bg-[#FFFCF6] border border-[#DDD5C7] rounded-lg p-6 space-y-4">
            <h2 className="text-lg font-semibold text-[#30342F]">{txt.actEdit}</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
              <label className="block">
                <span className="text-xs font-medium text-[#30342F]">Select Medicine</span>
                <select
                  value={selectedMedId}
                  onChange={(e) => setSelectedMedId(e.target.value)}
                  className="mt-1 w-full min-h-[44px] px-3 border border-[#CFC6B6] rounded-md bg-[#FFFCF6]"
                >
                  {medicines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.brandName} (Total: {m.totalQty})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-medium text-[#30342F]">Select Batch</span>
                <select
                  value={selectedBatchId}
                  onChange={(e) => setSelectedBatchId(e.target.value)}
                  className="mt-1 w-full min-h-[44px] px-3 border border-[#CFC6B6] rounded-md bg-[#FFFCF6] font-mono"
                >
                  {medBatches.map((b) => (
                    <option key={b.id} value={b.id}>
                      {b.batchNumber} · Exp {b.expiryDate} ({b.quantity} qty)
                    </option>
                  ))}
                </select>
              </label>
            </div>

            {activeBatch ? (
              <div className="space-y-4 pt-2 border-t border-[#EAE3D7] text-sm">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <label className="block">
                    <span className="text-xs font-medium text-[#30342F]">Reason for Change</span>
                    <select
                      value={editReasonType}
                      onChange={(e) => setEditReasonType(e.target.value as typeof editReasonType)}
                      className="mt-1 w-full min-h-[42px] px-3 border border-[#CFC6B6] rounded-md bg-[#FFFCF6]"
                    >
                      <option value="sale">Counter Sale</option>
                      <option value="return">Customer Return</option>
                      <option value="damage">Damaged / Spoiled Stock</option>
                      <option value="correction">Stock Count Adjustment</option>
                      <option value="edit">Edit Batch Details</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-[#30342F]">New Quantity *</span>
                    <input
                      type="number"
                      min={0}
                      value={editQty}
                      onChange={(e) => setEditQty(Number(e.target.value))}
                      className="mt-1 w-full min-h-[42px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md font-mono"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-[#30342F]">Batch Number</span>
                    <input
                      value={editBatchNo}
                      onChange={(e) => setEditBatchNo(e.target.value)}
                      className="mt-1 w-full min-h-[42px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md font-mono"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-[#30342F]">Expiry Date</span>
                    <input
                      type="date"
                      value={editExpiry}
                      onChange={(e) => setEditExpiry(e.target.value)}
                      className="mt-1 w-full min-h-[42px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md font-mono"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-[#30342F]">Purchase Cost (₹)</span>
                    <input
                      type="number"
                      step="0.01"
                      value={editCost}
                      onChange={(e) => setEditCost(Number(e.target.value))}
                      className="mt-1 w-full min-h-[42px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md font-mono"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-medium text-[#30342F]">MRP (₹)</span>
                    <input
                      type="number"
                      step="0.01"
                      value={editMrp}
                      onChange={(e) => setEditMrp(Number(e.target.value))}
                      className="mt-1 w-full min-h-[42px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md font-mono"
                    />
                  </label>
                  <label className="block sm:col-span-2">
                    <span className="text-xs font-medium text-[#30342F]">Note</span>
                    <input
                      value={editNote}
                      onChange={(e) => setEditNote(e.target.value)}
                      className="mt-1 w-full min-h-[42px] px-3 bg-[#FFFCF6] border border-[#CFC6B6] rounded-md"
                    />
                  </label>
                </div>

                {!confirmEditOpen ? (
                  <button
                    type="button"
                    onClick={() => setConfirmEditOpen(true)}
                    className="min-h-[46px] px-5 py-2.5 bg-[#315B4B] hover:bg-[#26483B] text-white text-sm font-medium rounded-lg"
                  >
                    Save Stock Changes
                  </button>
                ) : (
                  <div className="bg-[#D0B17B]/18 border border-[#D0B17B] rounded-lg p-4 space-y-2.5">
                    <p className="text-sm font-medium text-[#30342F]">
                      Confirm updating {activeBatch.brandName} batch {editBatchNo} to quantity {editQty}?
                    </p>
                    <div className="flex gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleConfirmBatchUpdate}
                        className="min-h-[40px] px-4 py-1.5 bg-[#315B4B] text-white text-xs font-medium rounded-md"
                      >
                        {busy ? 'Saving...' : 'Confirm Change'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmEditOpen(false)}
                        className="min-h-[40px] px-4 py-1.5 bg-[#FFFCF6] border border-[#CFC6B6] text-xs font-medium rounded-md"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-sm text-[#5A6056]">Select a medicine with batches to edit.</p>
            )}
          </section>

          <section className="lg:col-span-5 bg-[#FFFCF6] border border-[#DDD5C7] rounded-lg p-5 space-y-3">
            <h3 className="text-base font-semibold text-[#30342F]">
              Expiring Soon — Rescue Actions
            </h3>
            <p className="text-xs text-[#5A6056]">
              Prevent expiry losses by logging a supplier credit return or transfer before expiry.
            </p>
            <div className="divide-y divide-[#EAE3D7]">
              {batches
                .filter((b) => classifyBatchExpiry(b).isAtRisk)
                .map((b) => {
                  const riskVal = Math.round(b.purchasePrice * b.quantity);
                  const cls = classifyBatchExpiry(b);
                  return (
                    <div key={b.id} className="py-3 space-y-2">
                      <div className="flex justify-between text-sm">
                        <span className="font-medium text-[#30342F]">{b.brandName}</span>
                        <span
                          className={`font-mono text-xs font-medium ${
                            cls.bucket === 'expired' || cls.daysLeft <= 15
                              ? 'text-[#9E2A2B]'
                              : cls.bucket === 'expiring_30'
                              ? 'text-[#854532]'
                              : 'text-[#7A5B22]'
                          }`}
                        >
                          {b.expiryDate} (
                          {cls.bucket === 'expired'
                            ? `Expired ${Math.abs(cls.daysLeft)}d ago`
                            : `${cls.daysLeft}d`}
                          )
                        </span>
                      </div>
                      <p className="text-xs text-[#5A6056] font-mono">
                        Batch {b.batchNumber} · {b.quantity} units · Cost at risk ₹{riskVal}
                      </p>
                      <div className="flex flex-wrap gap-2">
                        <button
                          type="button"
                          onClick={() => onRecordRescue(b, 'supplier_return', Math.round(riskVal * 0.9))}
                          className="min-h-[36px] px-3 py-1 bg-[#A7B5A0]/25 hover:bg-[#A7B5A0]/40 text-[#315B4B] text-xs font-medium rounded"
                        >
                          Supplier Return (~90%)
                        </button>
                        <button
                          type="button"
                          onClick={() =>
                            onRecordRescue(b, 'inter_pharmacy_transfer', Math.round(riskVal * 0.8))
                          }
                          className="min-h-[36px] px-3 py-1 bg-[#EAE3D7] hover:bg-[#EAE3D7] border border-[#CFC6B6] text-[#30342F] text-xs font-medium rounded"
                        >
                          Transfer Stock (~80%)
                        </button>
                      </div>
                    </div>
                  );
                })}
            </div>
          </section>
        </div>
      )}

      {/* 5. STOCK ACTIVITY */}
      {action === 'activity' && (
        <section className="bg-[#FFFCF6] border border-[#DDD5C7] rounded-lg overflow-hidden">
          <div className="overflow-x-auto">
            <table className="w-full text-left border-collapse text-sm">
              <thead>
                <tr className="border-b border-[#DDD5C7] bg-[#EAE3D7] text-xs font-medium text-[#5A6056]">
                  <th className="py-3 px-4">Date & Time</th>
                  <th className="py-3 px-4">Medicine</th>
                  <th className="py-3 px-4">Batch</th>
                  <th className="py-3 px-4">Action</th>
                  <th className="py-3 px-4 text-right">Change</th>
                  <th className="py-3 px-4">Details</th>
                </tr>
              </thead>
              <tbody className="divide-y divide-[#EAE3D7]">
                {stockLogs.map((log) => (
                  <tr key={log.id}>
                    <td className="py-3 px-4 font-mono text-xs text-[#5A6056]">
                      {log.timestampLabel || 'Recent'}
                    </td>
                    <td className="py-3 px-4 font-medium text-[#30342F]">{log.brandName}</td>
                    <td className="py-3 px-4 font-mono text-xs text-[#5A6056]">{log.batchNumber}</td>
                    <td className="py-3 px-4 text-xs uppercase text-[#5A6056]">{log.actionType}</td>
                    <td
                      className={`py-3 px-4 text-right font-mono tabular-nums font-medium ${
                        log.deltaQty >= 0 ? 'text-[#315B4B]' : 'text-[#854532]'
                      }`}
                    >
                      {log.deltaQty >= 0 ? `+${log.deltaQty}` : log.deltaQty}
                    </td>
                    <td className="py-3 px-4 text-xs text-[#5A6056]">
                      {log.reason} · {log.performedBy}
                    </td>
                  </tr>
                ))}
              </tbody>
            </table>
          </div>
        </section>
      )}
    </div>
  );
};
