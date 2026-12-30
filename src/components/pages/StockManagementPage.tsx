import React, { useEffect, useMemo, useRef, useState } from 'react';
import {
  AlertTriangle,
  ArrowRight,
  Barcode,
  Camera,
  CheckCircle2,
  Clock,
  FileUp,
  History,
  LifeBuoy,
  Loader2,
  Mic,
  PackagePlus,
  RotateCcw,
  Search,
  SlidersHorizontal,
  Trash2,
} from 'lucide-react';
import { postJson } from '../../lib/apiClient';
import {
  lookupAndValidateCatalogueBarcode,
  type BarcodeValidationResult,
} from '../../lib/barcode';
import {
  CENTRAL_MEDICINE_CATALOGUE,
  findCatalogueMatches,
} from '../../lib/catalogue';
import { DEMO_SUPPLIERS } from '../../lib/demoEcosystem';
import { getText } from '../../lib/i18n';
import { classifyBatchExpiry, getBatchDaysUntil } from '../../lib/pharmacyMetrics';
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
import type { CapturedPhotoResult } from '../../hooks/useCameraStream';
import { UploadMotifIllustration } from '../BotanicalGraphics';
import { BarcodeScannerPanel, type DecodedBarcodeEvent } from '../camera/BarcodeScannerPanel';
import { CameraCapturePanel } from '../camera/CameraCapturePanel';
import { InvoiceExtractionReview } from '../invoice/InvoiceExtractionReview';
import { VoiceCaptureButton } from '../VoiceCaptureButton';
import type { InvoiceExtractionResult, InvoiceLineItem } from '../../lib/extractionTypes';
import { validateAndNormalizeInvoiceResult } from '../../lib/extractionValidation';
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
  invoiceNumber: 'RTH-3089',
  supplierName: DEMO_SUPPLIERS[0].name,
  invoiceDate: new Date().toISOString().slice(0, 10),
  totalAmount: 5252,
  notes: 'Demo Sample Invoice (Clean): Review and confirm batch details before approving. Not processed by live AI.',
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

const DEMO_DUPLICATE_MISMATCH_INVOICE: ExtractedInvoicePayload = {
  invoiceNumber: 'RTH-3041',
  supplierName: DEMO_SUPPLIERS[0].name,
  invoiceDate: new Date().toISOString().slice(0, 10),
  totalAmount: 1940,
  notes: 'Demo Validation Example: Triggers duplicate bill number (RTH-3041), catalogue MRP mismatch, and batch conflict checks. Not processed by live AI.',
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
      mrp: 48.0,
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

const DEMO_SHORT_SUPPLY_INVOICE: ExtractedInvoicePayload = {
  invoiceNumber: 'MWR-124',
  supplierName: DEMO_SUPPLIERS[1].name,
  invoiceDate: new Date().toISOString().slice(0, 10),
  totalAmount: 2410,
  notes: 'Demo Short-Supply / Partial Invoice: 2 strips short vs challan and 1 blurred batch/expiry reading flagged for manual review. Not processed by live AI.',
  isDemoExtraction: true,
  items: [
    {
      brandName: 'Telma 40 Tablet',
      composition: 'Telmisartan IP',
      strength: '40 mg',
      dosageForm: 'Tablet',
      packSize: '15 Tablets / Strip',
      manufacturer: 'Glenmark Pharma',
      batchNumber: 'TL48??M',
      expiryDate: '2027-09-30',
      quantity: 8,
      purchasePrice: 141.0,
      mrp: 196.5,
      confidenceNote: 'Billed 10 strips, 8 received; batch digit smudged.',
      uncertainFields: ['batchNumber', 'quantity'],
    },
    {
      brandName: 'Electral ORS Powder',
      composition: 'Oral Rehydration Salts IP (WHO Formula)',
      strength: '21.8 g',
      dosageForm: 'Sachet',
      packSize: '21.8 g Sachet',
      manufacturer: 'FDC Limited',
      batchNumber: 'EL8950K',
      expiryDate: '2027-12-31',
      quantity: 25,
      purchasePrice: 15.8,
      mrp: 22.0,
      uncertainFields: [],
    },
  ],
};

interface RescueDraft {
  batchId: string;
  actionType: RescueCase['actionType'];
  estimatedAmount: number;
  suggestedPct: number;
}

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
  const hi = lang === 'hi';
  const [action, setAction] = useState<StockMgmtAction>(initialAction);
  const [feedback, setFeedback] = useState<string | null>(null);
  const [busy, setBusy] = useState(false);

  useEffect(() => {
    setAction(initialAction);
  }, [initialAction, selectionNonce]);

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
  const [supplierName, setSupplierName] = useState(DEMO_SUPPLIERS[0].name);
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

  // 2. Invoice Scan & Camera State (captured photos stay strictly in React memory)
  const invFileInputRef = useRef<HTMLInputElement | null>(null);
  const invoiceSubmittingRef = useRef(false);
  const [invCameraOpen, setInvCameraOpen] = useState(false);
  const [invFileName, setInvFileName] = useState('');
  const [invBase64, setInvBase64] = useState<string | undefined>();
  const [invMime, setInvMime] = useState<string | undefined>();
  const [invPreviewUrl, setInvPreviewUrl] = useState<string | null>(null);
  const [invCapturedFromCamera, setInvCapturedFromCamera] = useState(false);
  const [invText, setInvText] = useState('');
  const [invSourceType, setInvSourceType] = useState<'image' | 'pdf' | 'spreadsheet'>('image');
  const [extracting, setExtracting] = useState(false);
  const [draftInvoice, setDraftInvoice] = useState<InvoiceExtractionResult | null>(null);
  const [extractError, setExtractError] = useState<string | null>(null);
  const [extractNotice, setExtractNotice] = useState<string | null>(null);

  // 3. Barcode Scan & Lookup State
  const barcodeInputRef = useRef<HTMLInputElement | null>(null);
  const barcodeSubmittingRef = useRef(false);
  const [barcodeScannerOpen, setBarcodeScannerOpen] = useState(false);
  const [barcodeInput, setBarcodeInput] = useState('');
  const [barcodeValidation, setBarcodeValidation] = useState<BarcodeValidationResult | null>(null);
  const [lastDecodedFormat, setLastDecodedFormat] = useState<string | null>(null);
  const [matchedCatalogue, setMatchedCatalogue] = useState<CatalogueMedicine | null>(null);
  const [barcodeMatchConfirmed, setBarcodeMatchConfirmed] = useState(false);
  const [barcodeCatalogueQuery, setBarcodeCatalogueQuery] = useState('');
  const [bcBatch, setBcBatch] = useState('');
  const [bcExpiry, setBcExpiry] = useState('2028-05-30');
  const [bcQty, setBcQty] = useState(15);
  const [bcCost, setBcCost] = useState(24);
  const [bcSupplier, setBcSupplier] = useState(DEMO_SUPPLIERS[0].name);
  const barcodeFallbackMatches = useMemo(
    () => findCatalogueMatches(barcodeCatalogueQuery),
    [barcodeCatalogueQuery]
  );

  // 4. Update / Edit Stock State
  const [selectedMedId, setSelectedMedId] = useState<string>(
    preselectedMedicineId || medicines[0]?.id || ''
  );
  const medBatches = batches.filter((b) => b.medicineId === selectedMedId);
  const [selectedBatchId, setSelectedBatchId] = useState<string>(() => {
    if (preselectedBatchId && medBatches.some((b) => b.id === preselectedBatchId)) {
      return preselectedBatchId;
    }
    return medBatches[0]?.id || '';
  });

  useEffect(() => {
    if (preselectedMedicineId) {
      setSelectedMedId(preselectedMedicineId);
      if (initialAction !== 'rescue') {
        setAction('edit');
      }
      if (preselectedBatchId) {
        const match = batches.find(
          (b) => b.id === preselectedBatchId && b.medicineId === preselectedMedicineId
        );
        if (match) {
          setSelectedBatchId(match.id);
        }
      }
    }
  }, [preselectedMedicineId, preselectedBatchId, selectionNonce, batches, initialAction]);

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

  // 5. Dedicated Rescue Draft State (explicit confirmation & editable Estimated recovery)
  const [rescueDraft, setRescueDraft] = useState<RescueDraft | null>(null);
  const [rescueError, setRescueError] = useState<string | null>(null);

  const rescueGroups = useMemo(() => {
    const expired: MedicineBatch[] = [];
    const within30: MedicineBatch[] = [];
    const within90: MedicineBatch[] = [];

    for (const b of batches) {
      const cls = classifyBatchExpiry(b);
      if (!cls.isAtRisk) continue;
      if (cls.bucket === 'expired') expired.push(b);
      else if (cls.bucket === 'expiring_30') within30.push(b);
      else if (cls.bucket === 'expiring_90') within90.push(b);
    }

    const byAsc = (a: MedicineBatch, b: MedicineBatch) =>
      getBatchDaysUntil(a.expiryDate) - getBatchDaysUntil(b.expiryDate);

    expired.sort(byAsc);
    within30.sort(byAsc);
    within90.sort(byAsc);

    const all = [...expired, ...within30, ...within90];
    const totalCostAtRisk = all.reduce((acc, b) => acc + b.purchasePrice * b.quantity, 0);

    return { expired, within30, within90, all, totalCostAtRisk };
  }, [batches]);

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

  const clearInvoiceAttachment = () => {
    setInvFileName('');
    setInvBase64(undefined);
    setInvMime(undefined);
    setInvPreviewUrl(null);
    setInvCapturedFromCamera(false);
    if (invFileInputRef.current) {
      invFileInputRef.current.value = '';
    }
  };

  const handleInvoicePhotoConfirmed = (photo: CapturedPhotoResult) => {
    setInvCameraOpen(false);
    setInvFileName(photo.fileName);
    setInvMime(photo.mimeType);
    setInvBase64(photo.base64);
    setInvPreviewUrl(photo.dataUrl);
    setInvSourceType('image');
    setInvCapturedFromCamera(true);
    setExtractError(null);
    setExtractNotice(
      'Invoice photo captured locally for preview. No AI extraction has been run yet — review the photo or click "Extract Details for Review" when ready.'
    );
  };

  const handleInvoiceFile = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const f = e.target.files?.[0];
    if (!f) return;
    setInvFileName(f.name);
    setInvCapturedFromCamera(false);
    setExtractNotice(null);
    setExtractError(null);
    if (f.name.endsWith('.csv') || f.type.startsWith('text/')) {
      setInvSourceType('spreadsheet');
      setInvText(await f.text());
      setInvBase64(undefined);
      setInvMime(undefined);
      setInvPreviewUrl(null);
    } else {
      const mime = f.type || 'image/jpeg';
      setInvSourceType(mime === 'application/pdf' ? 'pdf' : 'image');
      setInvMime(mime);
      const r = new FileReader();
      r.onload = () => {
        const s = String(r.result || '');
        setInvBase64(s.includes(',') ? s.split(',')[1] : s);
        setInvPreviewUrl(mime.startsWith('image/') ? s : null);
      };
      r.readAsDataURL(f);
    }
  };

  const handleRunInvoiceExtraction = async () => {
    setExtracting(true);
    setExtractNotice(null);
    setExtractError(null);
    try {
      const data = await postJson<InvoiceExtractionResult>('/api/ai/extract-invoice', {
        fileBase64: invBase64,
        mimeType: invMime,
        textContent: invText || undefined,
        filename: invFileName || 'invoice',
      });
      if (!data || !Array.isArray(data.items) || data.items.length === 0) {
        throw new Error(
          'No medicine line items could be read clearly from this file. Please upload a clearer image/PDF, paste CSV text, or load a demonstration sample.'
        );
      }
      setDraftInvoice(data);
      setExtractNotice(
        `Live AI extraction completed (${data.modelUsed || 'Gemini'}). Review every header, barcode, batch, expiry, pack/unit, and rate before approving — no stock has been updated yet.`
      );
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

  const toDemoExtractionResult = (fixture: ExtractedInvoicePayload): InvoiceExtractionResult =>
    validateAndNormalizeInvoiceResult(
      {
        header: {
          invoiceNumber: fixture.invoiceNumber,
          supplierName: fixture.supplierName,
          invoiceDate: fixture.invoiceDate,
          totalAmount: fixture.totalAmount,
        },
        notes: fixture.notes,
        items: fixture.items.map((it) => ({
          rawPrintedName: it.brandName,
          brandName: it.brandName,
          genericComposition: it.composition,
          strength: it.strength,
          dosageForm: it.dosageForm,
          packSize: it.packSize || null,
          unit: it.unit || null,
          manufacturer: it.manufacturer,
          printedBarcode: it.printedBarcode || null,
          batchNumber: it.batchNumber,
          expiryDate: it.expiryDate,
          quantity: it.quantity,
          freeQuantity: it.freeQuantity ?? null,
          purchasePrice: it.purchasePrice,
          mrp: it.mrp,
          uncertainFields: it.uncertainFields || [],
          confidence: { level: (it.uncertainFields?.length || 0) > 0 ? 'low' : 'high', score: null },
        })),
        confidence: { level: 'high', score: null },
      },
      { sourceKind: 'demo', isDemoExtraction: true, modelUsed: null }
    );

  const handleLoadDemoInvoice = () => {
    setExtractError(null);
    setDraftInvoice(toDemoExtractionResult(DEMO_INVOICE_EXTRACTION));
    setExtractNotice(
      'Demonstration Mode (not live AI): Clean sample invoice loaded. Review and edit any field below before approving.'
    );
  };

  const handleLoadDuplicateDemoInvoice = () => {
    setExtractError(null);
    setDraftInvoice(toDemoExtractionResult(DEMO_DUPLICATE_MISMATCH_INVOICE));
    setExtractNotice(
      'Demonstration Validation Example (not live AI): Duplicate bill number (RTH-3041), MRP mismatch vs catalogue, and batch conflict checks loaded for review.'
    );
  };

  const handleLoadShortSupplyDemoInvoice = () => {
    setExtractError(null);
    setDraftInvoice(toDemoExtractionResult(DEMO_SHORT_SUPPLY_INVOICE));
    setExtractNotice(
      'Demonstration Short-Supply Example (not live AI): Partial delivery and uncertain batch reading flagged for manual review before approving.'
    );
  };

  const invoiceStep = useMemo(() => {
    if (!draftInvoice) {
      if (extracting || invBase64 || invText.trim()) return 2;
      return 1;
    }
    const active = draftInvoice.items.filter((it) => !it.excluded);
    const hasBlocking =
      active.length === 0 ||
      active.some(
        (it) =>
          !it.brandName.trim() ||
          !it.batchNumber?.trim() ||
          !it.expiryDate?.trim() ||
          it.quantity === null ||
          it.quantity <= 0 ||
          it.purchasePrice === null ||
          it.purchasePrice <= 0 ||
          it.catalogueMatch.barcodeAiConflict
      );
    return hasBlocking ? 3 : 4;
  }, [draftInvoice, extracting, invBase64, invText]);

  const handleConfirmInvoice = async (includedItems: InvoiceLineItem[]) => {
    if (!draftInvoice || includedItems.length === 0) return;
    if (invoiceSubmittingRef.current || busy) return;
    const hasInvalid = includedItems.some(
      (it) =>
        !it.brandName.trim() ||
        !it.batchNumber?.trim() ||
        !it.expiryDate?.trim() ||
        it.quantity === null ||
        it.quantity <= 0 ||
        it.purchasePrice === null ||
        it.purchasePrice <= 0 ||
        it.catalogueMatch.barcodeAiConflict
    );
    if (hasInvalid) {
      setExtractError(
        'Please complete all required fields and resolve any barcode conflicts (or exclude invalid lines) before approving.'
      );
      return;
    }
    invoiceSubmittingRef.current = true;
    setBusy(true);
    setExtractError(null);
    try {
      const mappedItems: ExtractedInvoiceItem[] = includedItems.map((it) => ({
        brandName: it.brandName.trim(),
        composition: (it.genericComposition || '').trim(),
        strength: (it.strength || '').trim(),
        dosageForm: (it.dosageForm || 'Tablet').trim(),
        packSize: it.packSize || undefined,
        unit: it.unit || undefined,
        manufacturer: (it.manufacturer || '').trim(),
        printedBarcode: it.printedBarcode || undefined,
        catalogueId: it.catalogueMatch.catalogueId || undefined,
        batchNumber: (it.batchNumber || '').trim(),
        expiryDate: (it.expiryDate || '').trim(),
        quantity: Number(it.quantity),
        freeQuantity: it.freeQuantity ?? undefined,
        purchasePrice: Number(it.purchasePrice),
        mrp: Number(it.mrp ?? 0),
        discountPercent: it.discountPercent ?? undefined,
        gstPercent: it.gstPercent ?? undefined,
        lineTotal: it.lineTotal ?? undefined,
        uncertainFields: it.uncertainFields,
      }));
      const invNo = (draftInvoice.header.invoiceNumber || `INV-${Date.now().toString().slice(-6)}`).trim();
      const supName = (draftInvoice.header.supplierName || DEMO_SUPPLIERS[0].name).trim();
      const invDate = (draftInvoice.header.invoiceDate || new Date().toISOString().slice(0, 10)).trim();
      const total = draftInvoice.header.totalAmount ?? draftInvoice.computedItemsSum ?? 0;

      await onApproveInvoiceItems({
        invoiceNumber: invNo,
        supplierName: supName,
        invoiceDate: invDate,
        totalAmount: total,
        sourceType: draftInvoice.sourceKind === 'demo' ? 'manual' : invSourceType,
        items: mappedItems,
      });
      setFeedback(
        `Invoice #${invNo} approved — ${mappedItems.length} line item(s) added to My Stock.`
      );
      setDraftInvoice(null);
      setInvText('');
      clearInvoiceAttachment();
      setExtractNotice(null);
    } catch (err) {
      setExtractError(
        err instanceof Error ? err.message : 'Unable to save approved invoice items.'
      );
    } finally {
      invoiceSubmittingRef.current = false;
      setBusy(false);
    }
  };

  const resetBarcodeFlow = () => {
    setBarcodeInput('');
    setBarcodeValidation(null);
    setLastDecodedFormat(null);
    setMatchedCatalogue(null);
    setBarcodeMatchConfirmed(false);
    setBarcodeCatalogueQuery('');
    setBcBatch('');
  };

  const handleLookupBarcode = (code: string, decodedFormat?: string | null) => {
    setBarcodeInput(code);
    setLastDecodedFormat(decodedFormat ?? null);
    setBarcodeMatchConfirmed(false);
    if (!code.trim()) {
      setBarcodeValidation(null);
      setMatchedCatalogue(null);
      return;
    }
    const { validation, match } = lookupAndValidateCatalogueBarcode(code);
    setBarcodeValidation(validation);
    setMatchedCatalogue(match);
  };

  const handleBarcodeDetected = (event: DecodedBarcodeEvent) => {
    setBarcodeScannerOpen(false);
    handleLookupBarcode(event.rawText, event.formatName);
    setFeedback(`Decoded ${event.formatName} barcode ${event.rawText}. Review lookup result below.`);
  };

  const handleUseCatalogueInAddForm = (cat: CatalogueMedicine) => {
    applyCatalogueToAddForm(cat);
    setPrefillBanner(
      `Selected ${cat.brandName} (${cat.barcode}) from barcode lookup. Verify batch number, expiry date, quantity, and cost before saving.`
    );
    setAction('add');
  };

  const handleSaveBarcodeStock = async (e: React.FormEvent) => {
    e.preventDefault();
    if (!matchedCatalogue || !barcodeMatchConfirmed || !bcBatch.trim()) return;
    if (barcodeSubmittingRef.current || busy) return;
    barcodeSubmittingRef.current = true;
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
        `Added ${bcQty} units of ${matchedCatalogue.brandName} (Batch ${bcBatch.trim()}) from confirmed barcode lookup.`
      );
      resetBarcodeFlow();
    } finally {
      barcodeSubmittingRef.current = false;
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

  const handleOpenRescueDraft = (
    batch: MedicineBatch,
    actionType: RescueCase['actionType'],
    suggestedPct: number
  ) => {
    const riskVal = Math.round(batch.purchasePrice * batch.quantity);
    setRescueError(null);
    setRescueDraft({
      batchId: batch.id,
      actionType,
      estimatedAmount: Math.max(0, Math.round((riskVal * suggestedPct) / 100)),
      suggestedPct,
    });
  };

  const handleConfirmRescue = async (batch: MedicineBatch) => {
    if (!rescueDraft || rescueDraft.batchId !== batch.id) return;
    const amt = Number(rescueDraft.estimatedAmount);
    if (!Number.isFinite(amt) || amt < 0) {
      setRescueError('Please enter a valid non-negative recovery amount (₹).');
      return;
    }
    setBusy(true);
    setRescueError(null);
    try {
      await onRecordRescue(batch, rescueDraft.actionType, Math.round(amt));
      setFeedback(
        `Rescue recorded for ${batch.brandName} (Batch ${batch.batchNumber}) — ₹${Math.round(amt).toLocaleString('en-IN')} (${
          rescueDraft.actionType === 'supplier_return' ? 'Supplier Return' : 'Inter-Pharmacy Transfer'
        }).`
      );
      setRescueDraft(null);
    } catch (err) {
      setRescueError(err instanceof Error ? err.message : 'Unable to save rescue action.');
    } finally {
      setBusy(false);
    }
  };

  const handleDiscardInvoiceDraft = () => {
    setDraftInvoice(null);
    setExtractNotice(null);
    setExtractError(null);
  };

  const renderRescueBatchCard = (
    b: MedicineBatch,
    tier: 'expired' | 'within30' | 'within90'
  ) => {
    const cls = classifyBatchExpiry(b);
    const riskVal = Math.round(b.purchasePrice * b.quantity);
    const isSelected = preselectedBatchId === b.id;
    const isDraftOpen = rescueDraft?.batchId === b.id;

    const tierCardCls =
      tier === 'expired'
        ? 'bg-[var(--fm-danger-bg)]/55 border-[var(--fm-danger-border)] border-l-4 border-l-[var(--fm-danger-fg)]'
        : tier === 'within30'
        ? 'bg-[var(--fm-danger-bg)]/28 border-[var(--fm-danger-border)] border-l-4 border-l-[var(--fm-danger-dot)]'
        : 'bg-[var(--fm-warn-bg)]/50 border-[var(--fm-warn-border)] border-l-4 border-l-[var(--fm-warn-border)]';

    const urgencyTextCls =
      tier === 'within90' ? 'text-[var(--fm-warn-fg)]' : 'text-[var(--fm-danger-fg)]';

    return (
      <article
        key={b.id}
        className={`rounded-xl border p-4 space-y-3 transition-shadow ${tierCardCls} ${
          isSelected ? 'ring-2 ring-[var(--fm-focus-ring)]' : ''
        }`}
      >
        <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
          <div className="min-w-0">
            <p className="text-sm font-semibold text-[var(--fm-heading)]">{b.brandName}</p>
            <p className="text-xs text-[var(--fm-text-soft)] font-mono tabular-nums mt-0.5 break-words">
              Batch {b.batchNumber} · {b.quantity} units · Cost at risk{' '}
              <strong className="text-[var(--fm-heading)]">₹{riskVal.toLocaleString('en-IN')}</strong>
            </p>
            <p className="text-[0.6875rem] text-[var(--fm-muted)] mt-0.5">
              Supplier: {b.supplierName}
            </p>
          </div>
          <span
            className={`text-xs font-mono font-semibold tabular-nums shrink-0 ${urgencyTextCls}`}
          >
            {b.expiryDate} ·{' '}
            {cls.bucket === 'expired'
              ? `Expired ${Math.abs(cls.daysLeft)}d ago`
              : `${cls.daysLeft}d left`}
          </span>
        </div>

        {!isDraftOpen ? (
          <div className="flex flex-wrap items-center gap-2 pt-0.5">
            <button
              type="button"
              onClick={() => handleOpenRescueDraft(b, 'supplier_return', 90)}
              className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-[var(--fm-success-border)] bg-[var(--fm-success-bg)] text-[var(--fm-success-fg)] hover:brightness-95 text-xs font-semibold cursor-pointer"
            >
              Supplier Return (Est. 90%)
            </button>
            <button
              type="button"
              onClick={() => handleOpenRescueDraft(b, 'inter_pharmacy_transfer', 80)}
              className="min-h-[38px] px-3.5 py-1.5 rounded-lg border border-[var(--fm-info-border)] bg-[var(--fm-info-bg)] text-[var(--fm-info-fg)] hover:brightness-95 text-xs font-semibold cursor-pointer"
            >
              Transfer Stock (Est. 80%)
            </button>
            <button
              type="button"
              onClick={() => {
                setSelectedMedId(b.medicineId);
                setSelectedBatchId(b.id);
                setAction('edit');
              }}
              className="min-h-[38px] px-3 py-1.5 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] text-[var(--fm-text)] hover:bg-[var(--fm-hover)] text-xs font-medium cursor-pointer"
            >
              Open in Edit
            </button>
          </div>
        ) : (
          <div className="bg-[var(--fm-surface)] border border-[var(--fm-border-strong)] rounded-lg p-3.5 space-y-3">
            <div className="flex flex-wrap items-center justify-between gap-2 text-xs">
              <p className="font-semibold text-[var(--fm-heading)]">
                Confirm{' '}
                {rescueDraft.actionType === 'supplier_return'
                  ? 'Supplier Return'
                  : 'Inter-Pharmacy Transfer'}
              </p>
              <span className="px-2 py-0.5 rounded border border-[var(--fm-warn-border)] bg-[var(--fm-warn-bg)] text-[var(--fm-warn-fg)] font-semibold">
                Estimated ({rescueDraft.suggestedPct}% baseline)
              </span>
            </div>

            <p className="text-xs text-[var(--fm-muted)]">
              ₹{Math.round((riskVal * rescueDraft.suggestedPct) / 100).toLocaleString('en-IN')} is an{' '}
              <strong>estimated</strong> recovery figure. Confirm or edit the actual credit/transfer amount before saving.
            </p>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3 items-end">
              <label className="block text-xs">
                <span className="font-semibold text-[var(--fm-heading)]">
                  Estimated Recovery Amount (₹)
                </span>
                <input
                  type="number"
                  min={0}
                  step="1"
                  value={rescueDraft.estimatedAmount}
                  onChange={(e) =>
                    setRescueDraft({
                      ...rescueDraft,
                      estimatedAmount: Number(e.target.value),
                    })
                  }
                  className="mt-1 w-full min-h-[42px] px-3 border border-[var(--fm-border-strong)] rounded-lg font-mono text-sm tabular-nums"
                />
              </label>

              <div className="flex flex-wrap gap-2">
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => handleConfirmRescue(b)}
                  className="min-h-[42px] px-4 py-2 fm-btn-primary text-xs font-semibold rounded-lg disabled:opacity-50 cursor-pointer"
                >
                  {busy ? 'Saving...' : 'Confirm & Record Rescue'}
                </button>
                <button
                  type="button"
                  onClick={() => {
                    setRescueDraft(null);
                    setRescueError(null);
                  }}
                  className="min-h-[42px] px-3.5 py-2 fm-btn-secondary text-xs font-medium rounded-lg cursor-pointer"
                >
                  Cancel
                </button>
              </div>
            </div>

            {rescueError && (
              <p className="text-xs text-[var(--fm-danger-fg)] font-medium">{rescueError}</p>
            )}
          </div>
        )}
      </article>
    );
  };

  return (
    <div className="space-y-6">
      {/* Header */}
      <div className="pb-4 border-b border-[var(--fm-border)] flex flex-col sm:flex-row sm:items-end justify-between gap-3">
        <div>
          <h1 className="text-2xl font-semibold text-[var(--fm-heading)] font-display">
            {txt.stockMgmtTitle}
          </h1>
          <p className="text-sm text-[var(--fm-text-soft)] mt-1">{txt.stockMgmtDesc}</p>
        </div>

        <button
          type="button"
          onClick={() => setVoiceInputOpen((v) => !v)}
          className={`min-h-[42px] px-4 py-2 rounded-lg border text-xs font-semibold inline-flex items-center gap-2 self-start whitespace-nowrap transition-colors cursor-pointer ${
            voiceInputOpen
              ? 'bg-[var(--fm-primary-bg)] text-[var(--fm-primary-fg)] border-[var(--fm-primary-bg)]'
              : 'bg-[var(--fm-cyan-bg)] hover:brightness-95 text-[var(--fm-accent)] border-[var(--fm-cyan-border)]'
          }`}
        >
          <Mic className="w-4 h-4 shrink-0" />
          <span>{hi ? 'वॉइस स्टॉक अपडेट' : 'Voice Stock Input (HI / Hinglish / EN)'}</span>
        </button>
      </div>

      {feedback && (
        <div className="bg-[var(--fm-success-bg)] border border-[var(--fm-success-border)] text-[var(--fm-success-fg)] px-4 py-3 rounded-xl text-sm flex items-center justify-between gap-2">
          <span className="flex items-center gap-2 font-medium">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>{feedback}</span>
          </span>
          <button type="button" onClick={() => setFeedback(null)} className="text-xs underline shrink-0 cursor-pointer">
            Dismiss
          </button>
        </div>
      )}

      {/* Voice Stock Command Assistant Panel */}
      {voiceInputOpen && (
        <section className="rounded-2xl border border-[var(--fm-cyan-border)] bg-[var(--fm-surface)] shadow-[var(--fm-shadow)] p-5 space-y-4">
          <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-2">
            <div>
              <h2 className="text-base font-semibold text-[var(--fm-heading)]">
                {hi
                  ? 'हिंदी / हिंग्लिश / अंग्रेज़ी में बोलें या लिखें'
                  : 'Speak or Type a Stock Command'}
              </h2>
              <p className="text-xs text-[var(--fm-text-soft)] mt-0.5">
                Supports Hindi, English & Hinglish (e.g. "Do Dolo 650 ki strips add kar do", "Is batch ki expiry March 2027 hai"). Stock updates only after your confirmation.
              </p>
            </div>
            <VoiceCaptureButton
              compact
              label={hi ? 'माइक से बोलें' : 'Record Voice'}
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
              className="flex-1 min-h-[44px] px-3.5 border border-[var(--fm-border-strong)] rounded-lg text-sm"
            />
            <button
              type="button"
              onClick={() => handleInterpretVoice(voiceTranscript)}
              disabled={voiceParsing || !voiceTranscript.trim()}
              className="min-h-[44px] px-5 py-2 fm-btn-primary text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 disabled:opacity-50 cursor-pointer"
            >
              {voiceParsing && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
              <span>{voiceParsing ? 'Interpreting...' : 'Interpret Command'}</span>
            </button>
          </div>

          {voiceError && (
            <div className="bg-[var(--fm-danger-bg)] border border-[var(--fm-danger-border)] text-[var(--fm-danger-fg)] px-3.5 py-2.5 rounded-lg text-xs">
              {voiceError}
            </div>
          )}

          {voiceStockCheckReply && (
            <div className="bg-[var(--fm-success-bg)] border border-[var(--fm-success-border)] text-[var(--fm-success-fg)] px-4 py-3 rounded-lg text-xs font-medium">
              Stock Check Result: {voiceStockCheckReply}
            </div>
          )}

          {voiceResult && (
            <div className="bg-[var(--fm-surface-2)] border border-[var(--fm-border)] rounded-xl p-4 space-y-3 text-xs">
              {voiceResult.needsClarification || voiceResult.intent === 'unclear' ? (
                <div className="bg-[var(--fm-warn-bg)] border border-[var(--fm-warn-border)] text-[var(--fm-warn-fg)] p-3 rounded-lg space-y-1">
                  <p className="font-semibold">Clarification Needed Before Changing Stock</p>
                  <p>{voiceResult.clarificationPrompt || 'Please repeat with the medicine name and quantity.'}</p>
                </div>
              ) : (
                voiceResult.intent !== 'check_stock' && (
                  <div className="space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-2">
                      <p className="font-semibold text-[var(--fm-heading)] text-sm">
                        Confirm Voice Interpretation
                      </p>
                      <span className="font-mono text-[var(--fm-accent)] font-semibold uppercase">
                        {voiceResult.intent.replace('_', ' ')}
                      </span>
                    </div>
                    <p className="text-[var(--fm-text)]">
                      {hi ? voiceResult.confirmationHi : voiceResult.confirmationEn}
                    </p>
                    <div className="grid grid-cols-2 sm:grid-cols-4 gap-2 bg-[var(--fm-surface)] border border-[var(--fm-border)] p-2.5 rounded-lg font-mono">
                      <span>Medicine: {voiceResult.brandName || '—'}</span>
                      <span>Qty: {voiceResult.quantity ?? '—'}</span>
                      <span>Batch: {voiceResult.batchNumber || 'Verify'}</span>
                      <span>Expiry: {voiceResult.expiryDate || 'Verify'}</span>
                    </div>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        onClick={handleApplyVoicePrefill}
                        className="min-h-[38px] px-4 py-1.5 fm-btn-primary font-semibold rounded-lg cursor-pointer"
                      >
                        Review & Prefill Form
                      </button>
                      <button
                        type="button"
                        onClick={() => setVoiceResult(null)}
                        className="min-h-[38px] px-3.5 py-1.5 fm-btn-secondary rounded-lg cursor-pointer"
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

      {/* Six Clearly Distinguishable Actions (including dedicated 6th Rescue Center) */}
      <div className="grid grid-cols-2 sm:grid-cols-3 lg:grid-cols-6 gap-2.5">
        {(
          [
            ['add', txt.actAdd, PackagePlus, 0],
            ['invoice', txt.actInvoice, FileUp, 0],
            ['barcode', txt.actBarcode, Barcode, 0],
            ['edit', txt.actEdit, SlidersHorizontal, 0],
            ['rescue', hi ? 'एक्सपायरी बचाव' : 'Rescue', LifeBuoy, rescueGroups.all.length],
            ['activity', txt.actActivity, History, 0],
          ] as const
        ).map(([key, label, Icon, badgeCount]) => {
          const active = action === key;
          const isUrgentRescue = key === 'rescue' && !active && rescueGroups.all.length > 0;
          return (
            <button
              key={key}
              type="button"
              onClick={() => setAction(key)}
              className={`min-h-[50px] px-3 py-2.5 rounded-xl border text-xs sm:text-sm font-semibold flex items-center justify-center gap-1.5 transition-colors text-center leading-tight cursor-pointer ${
                active
                  ? key === 'rescue'
                    ? 'bg-[#912529] text-white border-[#912529] dark:bg-[#962d32] dark:border-[#e88686] shadow-sm'
                    : 'bg-[var(--fm-primary-bg)] text-[var(--fm-primary-fg)] border-[var(--fm-primary-bg)] shadow-sm'
                  : isUrgentRescue
                  ? 'bg-[var(--fm-danger-bg)] text-[var(--fm-danger-fg)] border-[var(--fm-danger-border)] hover:brightness-95'
                  : 'bg-[var(--fm-surface)] text-[var(--fm-text)] border-[var(--fm-border)] hover:bg-[var(--fm-hover)] hover:border-[var(--fm-accent)]'
              }`}
            >
              <Icon className="w-4 h-4 shrink-0" />
              <span className="truncate">{label}</span>
              {badgeCount > 0 && (
                <span
                  className={`font-mono text-[0.6875rem] px-1.5 py-0.5 rounded tabular-nums shrink-0 ${
                    active
                      ? 'bg-white/20 text-white'
                      : 'bg-[var(--fm-surface)] text-[var(--fm-danger-fg)] border border-[var(--fm-danger-border)]'
                  }`}
                >
                  {badgeCount}
                </span>
              )}
            </button>
          );
        })}
      </div>

      {/* 1. ADD NEW STOCK */}
      {action === 'add' && (
        <section className="fm-card rounded-2xl p-5 sm:p-6 max-w-3xl space-y-5">
          <div>
            <h2 className="text-lg font-semibold text-[var(--fm-heading)]">{txt.actAdd}</h2>
            <p className="text-xs text-[var(--fm-text-soft)] mt-0.5">
              Catalogue fields (brand, salt, strength, MRP) can be autofilled from our central catalogue, while batch number, expiry, and quantity are confirmed per physical strip/box.
            </p>
          </div>

          {prefillBanner && (
            <div className="bg-[var(--fm-warn-bg)] border border-[var(--fm-warn-border)] text-[var(--fm-warn-fg)] px-3.5 py-2.5 rounded-lg text-xs flex items-center justify-between gap-2">
              <span>{prefillBanner}</span>
              <button
                type="button"
                onClick={() => {
                  setPrefillBanner(null);
                  onClearPrefill?.();
                }}
                className="underline shrink-0 cursor-pointer"
              >
                Dismiss
              </button>
            </div>
          )}

          {addCatalogueSuggestions.length > 0 && (
            <div className="bg-[var(--fm-info-bg)]/55 border border-[var(--fm-info-border)] rounded-xl p-3.5 space-y-2">
              <p className="text-xs font-semibold text-[var(--fm-info-fg)]">
                Autofill catalogue details (salt, strength, form, MRP):
              </p>
              <div className="flex flex-wrap gap-2">
                {addCatalogueSuggestions.map((cat) => (
                  <button
                    key={cat.barcode}
                    type="button"
                    onClick={() => applyCatalogueToAddForm(cat)}
                    className="px-3 py-1.5 bg-[var(--fm-surface)] hover:bg-[var(--fm-hover)] border border-[var(--fm-info-border)] rounded-lg text-xs font-medium text-[var(--fm-heading)] cursor-pointer transition-colors"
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
              <span className="text-xs font-semibold text-[var(--fm-text)]">Medicine / Brand Name *</span>
              <input
                required
                value={brandName}
                onChange={(e) => setBrandName(e.target.value)}
                placeholder="e.g. Dolo 650 Tablet"
                className="mt-1 w-full min-h-[44px] px-3 border border-[var(--fm-border-strong)] rounded-lg"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-[var(--fm-text)]">Salt / Composition *</span>
              <input
                required
                value={composition}
                onChange={(e) => setComposition(e.target.value)}
                placeholder="e.g. Paracetamol IP"
                className="mt-1 w-full min-h-[44px] px-3 border border-[var(--fm-border-strong)] rounded-lg"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-[var(--fm-text)]">Strength</span>
              <input
                value={strength}
                onChange={(e) => setStrength(e.target.value)}
                placeholder="e.g. 650 mg"
                className="mt-1 w-full min-h-[44px] px-3 border border-[var(--fm-border-strong)] rounded-lg"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-[var(--fm-text)]">Dosage Form</span>
              <select
                value={dosageForm}
                onChange={(e) => setDosageForm(e.target.value)}
                className="mt-1 w-full min-h-[44px] px-3 border border-[var(--fm-border-strong)] rounded-lg"
              >
                <option value="Tablet">Tablet</option>
                <option value="Capsule">Capsule</option>
                <option value="Syrup">Syrup</option>
                <option value="Injection">Injection</option>
                <option value="Gel">Gel / Ointment</option>
              </select>
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-[var(--fm-text)]">Batch Number *</span>
              <input
                required
                value={batchNumber}
                onChange={(e) => setBatchNumber(e.target.value)}
                placeholder="e.g. DL2604B"
                className="mt-1 w-full min-h-[44px] px-3 border border-[var(--fm-border-strong)] rounded-lg font-mono"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-[var(--fm-text)]">Expiry Date *</span>
              <input
                type="date"
                required
                value={expiryDate}
                onChange={(e) => setExpiryDate(e.target.value)}
                className="mt-1 w-full min-h-[44px] px-3 border border-[var(--fm-border-strong)] rounded-lg font-mono"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-[var(--fm-text)]">Quantity (Strips / Units) *</span>
              <input
                type="number"
                min={1}
                required
                value={quantity}
                onChange={(e) => setQuantity(Number(e.target.value))}
                className="mt-1 w-full min-h-[44px] px-3 border border-[var(--fm-border-strong)] rounded-lg font-mono tabular-nums"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-[var(--fm-text)]">Supplier</span>
              <input
                value={supplierName}
                onChange={(e) => setSupplierName(e.target.value)}
                className="mt-1 w-full min-h-[44px] px-3 border border-[var(--fm-border-strong)] rounded-lg"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-[var(--fm-text)]">Purchase Cost (₹)</span>
              <input
                type="number"
                step="0.01"
                min={0}
                value={purchasePrice}
                onChange={(e) => setPurchasePrice(Number(e.target.value))}
                className="mt-1 w-full min-h-[44px] px-3 border border-[var(--fm-border-strong)] rounded-lg font-mono tabular-nums"
              />
            </label>
            <label className="block">
              <span className="text-xs font-semibold text-[var(--fm-text)]">MRP (₹) *</span>
              <input
                type="number"
                step="0.01"
                min={0}
                required
                value={mrp}
                onChange={(e) => setMrp(Number(e.target.value))}
                className="mt-1 w-full min-h-[44px] px-3 border border-[var(--fm-border-strong)] rounded-lg font-mono tabular-nums"
              />
            </label>
            <label className="block sm:col-span-2">
              <span className="text-xs font-semibold text-[var(--fm-text)]">Manufacturer</span>
              <input
                value={manufacturer}
                onChange={(e) => setManufacturer(e.target.value)}
                placeholder="e.g. Micro Labs Ltd"
                className="mt-1 w-full min-h-[44px] px-3 border border-[var(--fm-border-strong)] rounded-lg"
              />
            </label>

            <div className="sm:col-span-2 pt-2">
              <button
                type="submit"
                className="min-h-[46px] px-6 py-2.5 fm-btn-primary text-sm font-semibold rounded-lg cursor-pointer"
              >
                Review & Save Stock
              </button>
            </div>
          </form>

          {confirmAddOpen && (
            <div className="bg-[var(--fm-warn-bg)] border border-[var(--fm-warn-border)] rounded-xl p-4 space-y-3">
              <p className="text-sm font-semibold text-[var(--fm-heading)]">
                Confirm adding {quantity} units of {brandName} (Batch {batchNumber}, Exp {expiryDate})?
              </p>
              <div className="flex flex-wrap gap-2.5">
                <button
                  type="button"
                  disabled={busy}
                  onClick={submitConfirmedAdd}
                  className="min-h-[42px] px-4 py-2 fm-btn-primary text-xs font-semibold rounded-lg cursor-pointer"
                >
                  {busy ? 'Saving...' : 'Confirm & Save'}
                </button>
                <button
                  type="button"
                  onClick={() => setConfirmAddOpen(false)}
                  className="min-h-[42px] px-4 py-2 fm-btn-secondary text-xs font-semibold rounded-lg cursor-pointer"
                >
                  Go Back
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* 2. STEP-GUIDED INVOICE CAPTURE AI */}
      {action === 'invoice' && (
        <div className="space-y-6">
          {/* 4-Step Progress Bar */}
          <div className="grid grid-cols-2 sm:grid-cols-4 gap-2">
            {[
              { step: 1, label: '1. Upload / Capture' },
              { step: 2, label: '2. Extract' },
              { step: 3, label: '3. Review & Correct' },
              { step: 4, label: '4. Confirm & Save' },
            ].map((item) => {
              const reached = invoiceStep >= item.step;
              const current = invoiceStep === item.step;
              return (
                <div
                  key={item.step}
                  className={`rounded-xl border px-3 py-2.5 text-xs font-semibold text-center transition-colors ${
                    current
                      ? 'bg-[var(--fm-info-bg)] border-[var(--fm-blue)] text-[var(--fm-info-fg)]'
                      : reached
                      ? 'bg-[var(--fm-success-bg)] border-[var(--fm-success-border)] text-[var(--fm-success-fg)]'
                      : 'bg-[var(--fm-surface)] border-[var(--fm-border)] text-[var(--fm-muted)]'
                  }`}
                >
                  {item.label}
                </div>
              );
            })}
          </div>

          <section className="fm-card rounded-2xl p-5 sm:p-6 space-y-4">
            <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
              <div>
                <h2 className="text-lg font-semibold text-[var(--fm-heading)]">{txt.actInvoice}</h2>
                <p className="text-xs text-[var(--fm-text-soft)] mt-0.5">
                  Upload an invoice photo, PDF, or CSV spreadsheet. Uncertain fields, duplicate bills, and batch mismatches are flagged before you approve.
                </p>
              </div>
              <div className="flex flex-wrap items-center gap-2 shrink-0">
                <button
                  type="button"
                  onClick={handleLoadDemoInvoice}
                  className="min-h-[38px] px-3 py-1.5 bg-[var(--fm-surface-alt)] hover:bg-[var(--fm-hover)] border border-[var(--fm-border)] text-xs font-medium text-[var(--fm-text)] rounded-lg whitespace-nowrap cursor-pointer"
                >
                  Load Clean Sample (Demo)
                </button>
                <button
                  type="button"
                  onClick={handleLoadDuplicateDemoInvoice}
                  className="min-h-[38px] px-3 py-1.5 bg-[var(--fm-warn-bg)] hover:brightness-95 border border-[var(--fm-warn-border)] text-xs font-semibold text-[var(--fm-warn-fg)] rounded-lg whitespace-nowrap cursor-pointer"
                >
                  Duplicate & MRP Check (Demo)
                </button>
                <button
                  type="button"
                  onClick={handleLoadShortSupplyDemoInvoice}
                  className="min-h-[38px] px-3 py-1.5 bg-[var(--fm-surface-alt)] hover:bg-[var(--fm-hover)] border border-[var(--fm-border-strong)] text-xs font-medium text-[var(--fm-text)] rounded-lg whitespace-nowrap cursor-pointer"
                >
                  Short-Supply Sample (Demo)
                </button>
              </div>
            </div>

            <div className="grid grid-cols-1 md:grid-cols-2 gap-4">
              <div
                className="border-2 border-dashed border-[var(--fm-border-strong)] rounded-2xl p-5 flex flex-col items-center justify-center text-center gap-3"
                style={{ background: 'var(--fm-gradient-card-tinted)' }}
              >
                {invPreviewUrl ? (
                  <div className="w-full flex flex-col items-center gap-2.5">
                    <img
                      src={invPreviewUrl}
                      alt="Selected invoice photo preview"
                      className="max-h-40 w-auto rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] object-contain"
                    />
                    <div className="space-y-0.5 max-w-full">
                      <p className="text-xs font-semibold text-[var(--fm-heading)] truncate max-w-[260px]">
                        {invFileName}
                      </p>
                      <p className="text-[11px] text-[var(--fm-muted)]">
                        {invCapturedFromCamera
                          ? 'Captured locally in memory — no AI extraction run yet.'
                          : 'Selected locally for review.'}
                      </p>
                    </div>
                    <div className="flex flex-wrap items-center justify-center gap-2">
                      <button
                        type="button"
                        onClick={() => setInvCameraOpen(true)}
                        className="fm-focus min-h-[36px] px-3 py-1.5 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] hover:bg-[var(--fm-hover)] text-xs font-semibold text-[var(--fm-heading)] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <RotateCcw className="w-3.5 h-3.5 text-[var(--fm-accent)]" />
                        <span>Retake Photo</span>
                      </button>
                      <button
                        type="button"
                        onClick={clearInvoiceAttachment}
                        className="fm-focus min-h-[36px] px-3 py-1.5 rounded-lg border border-[var(--fm-border)] bg-[var(--fm-surface-alt)] hover:bg-[var(--fm-hover)] text-xs font-medium text-[var(--fm-text)] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Trash2 className="w-3.5 h-3.5" />
                        <span>Remove</span>
                      </button>
                    </div>
                  </div>
                ) : (
                  <>
                    <UploadMotifIllustration variant="invoice" />
                    <div>
                      <p className="text-sm font-semibold text-[var(--fm-heading)]">
                        {invFileName || 'Capture or Upload Supplier Invoice'}
                      </p>
                      <p className="text-xs text-[var(--fm-muted)] mt-0.5">
                        Live camera photo, or upload JPG, PNG, PDF, CSV
                      </p>
                    </div>
                  </>
                )}

                <div className="flex flex-wrap items-center justify-center gap-2.5 pt-1">
                  <button
                    type="button"
                    onClick={() => setInvCameraOpen(true)}
                    className="fm-focus fm-btn-primary min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-2 cursor-pointer"
                  >
                    <Camera className="w-4 h-4" />
                    <span>{invPreviewUrl ? 'Open Camera Again' : 'Open Camera'}</span>
                  </button>
                  <label className="fm-focus min-h-[42px] px-4 py-2 rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] hover:bg-[var(--fm-hover)] text-xs font-semibold text-[var(--fm-heading)] inline-flex items-center gap-2 cursor-pointer transition-colors">
                    <FileUp className="w-4 h-4 text-[var(--fm-accent)]" />
                    <span>{invFileName ? 'Replace File' : 'Upload File'}</span>
                    <input
                      ref={invFileInputRef}
                      type="file"
                      accept="image/*,.pdf,.csv,text/csv,text/plain"
                      onChange={handleInvoiceFile}
                      className="sr-only"
                    />
                  </label>
                </div>
              </div>

              <textarea
                rows={4}
                value={invText}
                onChange={(e) => setInvText(e.target.value)}
                placeholder="Or paste invoice text / spreadsheet rows here..."
                className="w-full p-3.5 border border-[var(--fm-border-strong)] rounded-xl text-sm font-mono"
              />
            </div>

            <CameraCapturePanel
              isOpen={invCameraOpen}
              title={hi ? 'इनवॉइस फ़ोटो कैप्चर करें' : 'Capture supplier invoice photo'}
              subtitle={
                hi
                  ? 'बिल को स्पष्ट रोशनी में फ़्रेम के भीतर रखें ताकि दवा के नाम व बैच साफ़ दिखें।'
                  : 'Frame the bill in clear lighting so brand names, batch numbers, and MRP are legible.'
              }
              filePrefix="fairmeds-invoice"
              uploadFallbackLabel={hi ? 'डिवाइस से फ़ाइल चुनें' : 'Upload file instead'}
              privacyNote={
                hi
                  ? 'यह फ़ोटो केवल अस्थायी पूर्वावलोकन के रूप में रखी जाएगी; अभी कोई AI एक्सट्रैक्शन नहीं चलाया गया है।'
                  : 'Captured locally in session memory only (never stored in browser storage). No AI extraction runs automatically.'
              }
              lang={lang}
              onConfirmPhoto={handleInvoicePhotoConfirmed}
              onClose={() => setInvCameraOpen(false)}
              onUploadFallback={() => invFileInputRef.current?.click()}
            />

            <button
              type="button"
              onClick={handleRunInvoiceExtraction}
              disabled={extracting || (!invBase64 && !invText.trim())}
              className="min-h-[46px] px-5 py-2.5 fm-btn-primary text-sm font-semibold rounded-lg disabled:opacity-50 inline-flex items-center gap-2 cursor-pointer"
            >
              {extracting && <Loader2 className="w-4 h-4 animate-spin" />}
              <span>{extracting ? 'Reading invoice...' : 'Extract Details for Review'}</span>
            </button>
          </section>

          {extractError && (
            <div className="bg-[var(--fm-danger-bg)] border border-[var(--fm-danger-border)] text-[var(--fm-danger-fg)] px-4 py-3 rounded-xl text-xs flex items-center justify-between gap-2">
              <span>{extractError}</span>
              <button type="button" onClick={() => setExtractError(null)} className="underline shrink-0 cursor-pointer">
                Dismiss
              </button>
            </div>
          )}

          {extractNotice && (
            <div className="bg-[var(--fm-warn-bg)] border border-[var(--fm-warn-border)] text-[var(--fm-warn-fg)] px-4 py-3 rounded-xl text-xs">
              {extractNotice}
            </div>
          )}

          {draftInvoice && (
            <InvoiceExtractionReview
              extraction={draftInvoice}
              invoicePreviewUrl={invPreviewUrl}
              invoiceFileName={invFileName}
              existingInvoices={invoices}
              existingBatches={batches}
              busy={busy}
              onChange={setDraftInvoice}
              onDiscard={handleDiscardInvoiceDraft}
              onApprove={handleConfirmInvoice}
            />
          )}

          <section className="fm-card rounded-2xl p-5 space-y-3">
            <h3 className="text-sm font-semibold text-[var(--fm-heading)]">Recent & Pending Invoices</h3>
            <div className="divide-y divide-[var(--fm-border-soft)] text-sm">
              {invoices.map((inv) => (
                <div key={inv.id} className="py-3 flex flex-col sm:flex-row sm:items-center justify-between gap-2.5">
                  <div className="min-w-0">
                    <p className="font-semibold text-[var(--fm-heading)]">
                      #{inv.invoiceNumber} · {inv.supplierName}
                    </p>
                    <p className="text-xs text-[var(--fm-muted)] font-mono tabular-nums mt-0.5">
                      {inv.invoiceDate} · ₹{inv.totalAmount.toLocaleString('en-IN')} · {inv.notes}
                    </p>
                  </div>
                  {inv.status === 'approved' ? (
                    <span className="text-xs font-semibold px-2.5 py-1 rounded-md border border-[var(--fm-success-border)] bg-[var(--fm-success-bg)] text-[var(--fm-success-fg)] self-start sm:self-auto shrink-0">
                      Approved
                    </span>
                  ) : (
                    <button
                      type="button"
                      onClick={() => onApprovePendingInvoice(inv.id)}
                      className="min-h-[38px] px-3.5 py-1.5 fm-btn-primary text-xs font-semibold rounded-lg self-start sm:self-auto shrink-0 cursor-pointer"
                    >
                      Approve
                    </button>
                  )}
                </div>
              ))}
              {invoices.length === 0 && (
                <p className="py-4 text-xs text-[var(--fm-muted)]">No invoices recorded yet.</p>
              )}
            </div>
          </section>
        </div>
      )}

      {/* 3. BARCODE SCANNING (Real ZXing Decoder + Validation + Explicit Match Confirmation) */}
      {action === 'barcode' && (
        <section className="fm-card rounded-2xl p-5 sm:p-6 max-w-2xl space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-3">
            <div>
              <h2 className="text-lg font-semibold text-[var(--fm-heading)]">{txt.actBarcode}</h2>
              <p className="text-xs text-[var(--fm-text-soft)] mt-0.5 leading-relaxed">
                Scan an EAN-13 medicine pack barcode with your camera (also supports EAN-8, UPC-A, and Code-128), or enter a barcode manually to look up the structured catalogue.
              </p>
            </div>
            <button
              type="button"
              onClick={() => setBarcodeScannerOpen(true)}
              className="fm-focus fm-btn-primary min-h-[44px] px-4 py-2 rounded-xl text-xs sm:text-sm font-semibold inline-flex items-center gap-2 shrink-0 cursor-pointer self-start sm:self-auto"
            >
              <Barcode className="w-4 h-4" />
              <span>{hi ? 'कैमरा से स्कैन करें' : 'Scan Barcode'}</span>
            </button>
          </div>

          <BarcodeScannerPanel
            isOpen={barcodeScannerOpen}
            lang={lang}
            onDetected={handleBarcodeDetected}
            onClose={() => setBarcodeScannerOpen(false)}
            onUseManualEntry={() => barcodeInputRef.current?.focus()}
          />

          <div className="space-y-2.5">
            <label htmlFor="fm-manual-barcode-input" className="block text-xs font-semibold text-[var(--fm-text)]">
              Manual Barcode Input (EAN-13 preferred)
            </label>
            <div className="flex flex-col sm:flex-row gap-2">
              <input
                id="fm-manual-barcode-input"
                ref={barcodeInputRef}
                value={barcodeInput}
                onChange={(e) => handleLookupBarcode(e.target.value)}
                placeholder="e.g. 8901234560012"
                inputMode="text"
                autoComplete="off"
                className="flex-1 min-h-[44px] px-3.5 border border-[var(--fm-border-strong)] rounded-lg font-mono text-sm"
              />
              {barcodeInput.trim().length > 0 && (
                <button
                  type="button"
                  onClick={resetBarcodeFlow}
                  className="fm-focus min-h-[44px] px-3.5 rounded-lg border border-[var(--fm-border)] bg-[var(--fm-surface-alt)] hover:bg-[var(--fm-hover)] text-xs font-semibold text-[var(--fm-text)] cursor-pointer shrink-0"
                >
                  Clear
                </button>
              )}
            </div>
            <div className="flex flex-wrap gap-2 pt-1">
              {CENTRAL_MEDICINE_CATALOGUE.slice(0, 4).map((c) => (
                <button
                  key={c.barcode}
                  type="button"
                  onClick={() => handleLookupBarcode(c.barcode)}
                  className="px-3 py-1.5 bg-[var(--fm-surface-alt)] hover:bg-[var(--fm-hover)] border border-[var(--fm-border)] hover:border-[var(--fm-accent)] rounded-lg text-xs font-medium text-[var(--fm-text)] cursor-pointer transition-colors"
                >
                  Sample: {c.brandName} ({c.barcode})
                </button>
              ))}
            </div>
          </div>

          {/* Decoded barcode readout + validation result */}
          {barcodeValidation && (
            <div
              className={`rounded-xl border px-4 py-3 text-xs space-y-1 ${
                !barcodeValidation.isValidForLookup
                  ? 'bg-[var(--fm-danger-bg)] border-[var(--fm-danger-border)] text-[var(--fm-danger-fg)]'
                  : matchedCatalogue
                  ? 'bg-[var(--fm-info-bg)] border-[var(--fm-info-border)] text-[var(--fm-info-fg)]'
                  : 'bg-[var(--fm-warn-bg)] border-[var(--fm-warn-border)] text-[var(--fm-warn-fg)]'
              }`}
            >
              <div className="flex flex-wrap items-center justify-between gap-2">
                <p className="font-semibold flex items-center gap-1.5">
                  {!barcodeValidation.isValidForLookup || !matchedCatalogue ? (
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                  ) : (
                    <CheckCircle2 className="w-4 h-4 shrink-0" />
                  )}
                  <span>
                    Decoded barcode:{' '}
                    <span className="font-mono">{barcodeValidation.normalized || barcodeInput}</span>
                  </span>
                </p>
                <span className="font-mono text-[11px] font-semibold opacity-90">
                  {lastDecodedFormat || barcodeValidation.format}
                </span>
              </div>
              <p className="leading-relaxed">{barcodeValidation.message}</p>
            </div>
          )}

          {/* Step 1: Structured catalogue match review & explicit pharmacist confirmation */}
          {matchedCatalogue && (
            <div className="space-y-4 pt-3 border-t border-[var(--fm-border-soft)]">
              <div className="rounded-xl border border-[var(--fm-success-border)] bg-[var(--fm-success-bg)] p-4 space-y-3">
                <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-2">
                  <div>
                    <p className="text-[11px] font-semibold uppercase tracking-wide text-[var(--fm-success-fg)]">
                      {barcodeMatchConfirmed ? 'Confirmed Catalogue Match' : 'Review Catalogue Match'}
                    </p>
                    <h3 className="text-base font-semibold text-[var(--fm-heading)] mt-0.5">
                      {matchedCatalogue.brandName}
                    </h3>
                  </div>
                  <span className="text-xs font-mono font-semibold text-[var(--fm-heading)] bg-[var(--fm-surface)] border border-[var(--fm-success-border)] px-2.5 py-1 rounded-lg self-start">
                    ID: {matchedCatalogue.barcode}
                  </span>
                </div>

                <dl className="grid grid-cols-1 sm:grid-cols-2 gap-x-4 gap-y-2 text-xs">
                  <div>
                    <dt className="text-[var(--fm-muted)] font-medium">Generic composition</dt>
                    <dd className="text-[var(--fm-heading)] font-semibold">{matchedCatalogue.composition}</dd>
                  </div>
                  <div>
                    <dt className="text-[var(--fm-muted)] font-medium">Strength</dt>
                    <dd className="text-[var(--fm-heading)] font-semibold">{matchedCatalogue.strength}</dd>
                  </div>
                  <div>
                    <dt className="text-[var(--fm-muted)] font-medium">Dosage form</dt>
                    <dd className="text-[var(--fm-heading)] font-semibold">{matchedCatalogue.dosageForm}</dd>
                  </div>
                  <div>
                    <dt className="text-[var(--fm-muted)] font-medium">Pack size</dt>
                    <dd className="text-[var(--fm-heading)] font-semibold">{matchedCatalogue.packSize}</dd>
                  </div>
                  <div>
                    <dt className="text-[var(--fm-muted)] font-medium">MRP</dt>
                    <dd className="text-[var(--fm-heading)] font-mono font-semibold tabular-nums">
                      ₹{matchedCatalogue.mrp.toFixed(2)}
                    </dd>
                  </div>
                  <div>
                    <dt className="text-[var(--fm-muted)] font-medium">Manufacturer</dt>
                    <dd className="text-[var(--fm-heading)] font-semibold">{matchedCatalogue.manufacturer}</dd>
                  </div>
                </dl>

                {!barcodeMatchConfirmed && (
                  <div className="flex flex-wrap items-center gap-2.5 pt-2 border-t border-[var(--fm-success-border)]/60">
                    <button
                      type="button"
                      onClick={() => setBarcodeMatchConfirmed(true)}
                      className="fm-focus fm-btn-primary min-h-[42px] px-4 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <CheckCircle2 className="w-4 h-4" />
                      <span>Confirm Match & Continue</span>
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUseCatalogueInAddForm(matchedCatalogue)}
                      className="fm-focus min-h-[42px] px-3.5 py-2 rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] hover:bg-[var(--fm-hover)] text-xs font-semibold text-[var(--fm-heading)] inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <span>Open in Add New Stock</span>
                      <ArrowRight className="w-3.5 h-3.5" />
                    </button>
                    <button
                      type="button"
                      onClick={() => setBarcodeScannerOpen(true)}
                      className="fm-focus min-h-[42px] px-3.5 py-2 rounded-xl border border-[var(--fm-border)] bg-[var(--fm-surface-alt)] hover:bg-[var(--fm-hover)] text-xs font-medium text-[var(--fm-text)] cursor-pointer"
                    >
                      Scan Again
                    </button>
                  </div>
                )}
              </div>

              {/* Step 2: Shown ONLY after pharmacist explicitly confirms the catalogue match */}
              {barcodeMatchConfirmed && (
                <form onSubmit={handleSaveBarcodeStock} className="space-y-4">
                  <p className="text-xs text-[var(--fm-warn-fg)] bg-[var(--fm-warn-bg)] border border-[var(--fm-warn-border)] px-3.5 py-2.5 rounded-lg">
                    Product barcodes do not contain batch number, expiry date, or purchase cost. Enter those physical pack details below before adding stock:
                  </p>

                  <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
                    <label className="block">
                      <span className="text-xs font-semibold text-[var(--fm-text)]">Batch Number *</span>
                      <input
                        required
                        value={bcBatch}
                        onChange={(e) => setBcBatch(e.target.value)}
                        placeholder="e.g. BC2026A"
                        className="mt-1 w-full min-h-[42px] px-3 border border-[var(--fm-border-strong)] rounded-lg font-mono"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold text-[var(--fm-text)]">Expiry Date *</span>
                      <input
                        type="date"
                        required
                        value={bcExpiry}
                        onChange={(e) => setBcExpiry(e.target.value)}
                        className="mt-1 w-full min-h-[42px] px-3 border border-[var(--fm-border-strong)] rounded-lg font-mono"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold text-[var(--fm-text)]">Quantity *</span>
                      <input
                        type="number"
                        min={1}
                        required
                        value={bcQty}
                        onChange={(e) => setBcQty(Number(e.target.value))}
                        className="mt-1 w-full min-h-[42px] px-3 border border-[var(--fm-border-strong)] rounded-lg font-mono tabular-nums"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-semibold text-[var(--fm-text)]">Purchase Cost (₹)</span>
                      <input
                        type="number"
                        step="0.01"
                        value={bcCost}
                        onChange={(e) => setBcCost(Number(e.target.value))}
                        className="mt-1 w-full min-h-[42px] px-3 border border-[var(--fm-border-strong)] rounded-lg font-mono tabular-nums"
                      />
                    </label>
                    <label className="block sm:col-span-2">
                      <span className="text-xs font-semibold text-[var(--fm-text)]">Supplier</span>
                      <input
                        value={bcSupplier}
                        onChange={(e) => setBcSupplier(e.target.value)}
                        className="mt-1 w-full min-h-[42px] px-3 border border-[var(--fm-border-strong)] rounded-lg"
                      />
                    </label>
                  </div>

                  <div className="flex flex-wrap items-center gap-2.5">
                    <button
                      type="submit"
                      disabled={busy || !bcBatch.trim()}
                      className="fm-focus fm-btn-primary min-h-[46px] px-5 py-2.5 text-sm font-semibold rounded-lg disabled:opacity-50 cursor-pointer"
                    >
                      {busy ? 'Saving...' : 'Confirm & Add Batch to Stock'}
                    </button>
                    <button
                      type="button"
                      onClick={() => handleUseCatalogueInAddForm(matchedCatalogue)}
                      className="fm-focus min-h-[46px] px-4 py-2.5 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)] hover:bg-[var(--fm-hover)] text-xs font-semibold text-[var(--fm-heading)] cursor-pointer"
                    >
                      Edit Full Details in Add New Stock
                    </button>
                  </div>
                </form>
              )}
            </div>
          )}

          {/* Unknown or Invalid barcode fallback: manual catalogue selection (never invents medicine info) */}
          {!matchedCatalogue && barcodeValidation && (
            <div className="pt-3 border-t border-[var(--fm-border-soft)] space-y-3">
              {barcodeValidation.isValidForLookup ? (
                <p className="text-xs text-[var(--fm-text-soft)] leading-relaxed">
                  Barcode <span className="font-mono font-semibold">{barcodeValidation.normalized}</span> is not in the current FairMeds reference catalogue. No medicine details were invented. Search the catalogue manually below or add it under <strong>Add New Stock</strong>.
                </p>
              ) : (
                <p className="text-xs text-[var(--fm-text-soft)] leading-relaxed">
                  Correct the barcode above, scan again, or search the medicine catalogue manually below.
                </p>
              )}

              <div className="relative">
                <Search className="w-4 h-4 text-[var(--fm-muted)] absolute left-3 top-1/2 -translate-y-1/2 pointer-events-none" />
                <input
                  value={barcodeCatalogueQuery}
                  onChange={(e) => setBarcodeCatalogueQuery(e.target.value)}
                  placeholder="Search catalogue by brand or generic composition…"
                  className="w-full min-h-[42px] pl-9 pr-3.5 border border-[var(--fm-border-strong)] rounded-lg text-xs sm:text-sm"
                />
              </div>

              {barcodeFallbackMatches.length > 0 && (
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-2">
                  {barcodeFallbackMatches.map((cat) => (
                    <button
                      key={cat.barcode}
                      type="button"
                      onClick={() => handleUseCatalogueInAddForm(cat)}
                      className="text-left px-3.5 py-2.5 rounded-xl border border-[var(--fm-border)] bg-[var(--fm-surface-2)] hover:border-[var(--fm-accent)] hover:bg-[var(--fm-hover)] transition-colors cursor-pointer space-y-0.5"
                    >
                      <p className="text-xs font-semibold text-[var(--fm-heading)]">{cat.brandName}</p>
                      <p className="text-[11px] text-[var(--fm-muted)] truncate">
                        {cat.composition} · {cat.strength} · {cat.dosageForm} · ₹{cat.mrp.toFixed(2)}
                      </p>
                    </button>
                  ))}
                </div>
              )}

              <div className="flex flex-wrap items-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => setBarcodeScannerOpen(true)}
                  className="fm-focus min-h-[40px] px-3.5 py-2 rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] hover:bg-[var(--fm-hover)] text-xs font-semibold text-[var(--fm-heading)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Barcode className="w-3.5 h-3.5 text-[var(--fm-accent)]" />
                  <span>Scan Again</span>
                </button>
                <button
                  type="button"
                  onClick={() => setAction('add')}
                  className="fm-focus min-h-[40px] px-3.5 py-2 rounded-lg border border-[var(--fm-border)] bg-[var(--fm-surface-alt)] hover:bg-[var(--fm-hover)] text-xs font-semibold text-[var(--fm-text)] inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <PackagePlus className="w-3.5 h-3.5 text-[var(--fm-accent)]" />
                  <span>Open Add New Stock</span>
                </button>
              </div>
            </div>
          )}
        </section>
      )}

      {/* 4. UPDATE / EDIT STOCK (Focused, with compact shortcut to dedicated Rescue tab) */}
      {action === 'edit' && (
        <div className="grid grid-cols-1 lg:grid-cols-12 gap-6 items-start">
          <section className="lg:col-span-8 fm-card rounded-2xl p-5 sm:p-6 space-y-4">
            <h2 className="text-lg font-semibold text-[var(--fm-heading)]">{txt.actEdit}</h2>

            <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5 text-sm">
              <label className="block">
                <span className="text-xs font-semibold text-[var(--fm-text)]">Select Medicine</span>
                <select
                  value={selectedMedId}
                  onChange={(e) => setSelectedMedId(e.target.value)}
                  className="mt-1 w-full min-h-[44px] px-3 border border-[var(--fm-border-strong)] rounded-lg"
                >
                  {medicines.map((m) => (
                    <option key={m.id} value={m.id}>
                      {m.brandName} (Total: {m.totalQty})
                    </option>
                  ))}
                </select>
              </label>

              <label className="block">
                <span className="text-xs font-semibold text-[var(--fm-text)]">Select Batch</span>
                <select
                  value={selectedBatchId}
                  onChange={(e) => setSelectedBatchId(e.target.value)}
                  className="mt-1 w-full min-h-[44px] px-3 border border-[var(--fm-border-strong)] rounded-lg font-mono"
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
              <div className="space-y-4 pt-3 border-t border-[var(--fm-border-soft)] text-sm">
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                  <label className="block">
                    <span className="text-xs font-semibold text-[var(--fm-text)]">Reason for Change</span>
                    <select
                      value={editReasonType}
                      onChange={(e) => setEditReasonType(e.target.value as typeof editReasonType)}
                      className="mt-1 w-full min-h-[42px] px-3 border border-[var(--fm-border-strong)] rounded-lg"
                    >
                      <option value="sale">Counter Sale</option>
                      <option value="return">Customer Return</option>
                      <option value="damage">Damaged / Spoiled Stock</option>
                      <option value="correction">Stock Count Adjustment</option>
                      <option value="edit">Edit Batch Details</option>
                    </select>
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-[var(--fm-text)]">New Quantity *</span>
                    <input
                      type="number"
                      min={0}
                      value={editQty}
                      onChange={(e) => setEditQty(Number(e.target.value))}
                      className="mt-1 w-full min-h-[42px] px-3 border border-[var(--fm-border-strong)] rounded-lg font-mono tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-[var(--fm-text)]">Batch Number</span>
                    <input
                      value={editBatchNo}
                      onChange={(e) => setEditBatchNo(e.target.value)}
                      className="mt-1 w-full min-h-[42px] px-3 border border-[var(--fm-border-strong)] rounded-lg font-mono"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-[var(--fm-text)]">Expiry Date</span>
                    <input
                      type="date"
                      value={editExpiry}
                      onChange={(e) => setEditExpiry(e.target.value)}
                      className="mt-1 w-full min-h-[42px] px-3 border border-[var(--fm-border-strong)] rounded-lg font-mono"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-[var(--fm-text)]">Purchase Cost (₹)</span>
                    <input
                      type="number"
                      step="0.01"
                      value={editCost}
                      onChange={(e) => setEditCost(Number(e.target.value))}
                      className="mt-1 w-full min-h-[42px] px-3 border border-[var(--fm-border-strong)] rounded-lg font-mono tabular-nums"
                    />
                  </label>
                  <label className="block">
                    <span className="text-xs font-semibold text-[var(--fm-text)]">MRP (₹)</span>
                    <input
                      type="number"
                      step="0.01"
                      value={editMrp}
                      onChange={(e) => setEditMrp(Number(e.target.value))}
                      className="mt-1 w-full min-h-[42px] px-3 border border-[var(--fm-border-strong)] rounded-lg font-mono tabular-nums"
                    />
                  </label>
                  <label className="block sm:col-span-2">
                    <span className="text-xs font-semibold text-[var(--fm-text)]">Note</span>
                    <input
                      value={editNote}
                      onChange={(e) => setEditNote(e.target.value)}
                      className="mt-1 w-full min-h-[42px] px-3 border border-[var(--fm-border-strong)] rounded-lg"
                    />
                  </label>
                </div>

                {!confirmEditOpen ? (
                  <button
                    type="button"
                    onClick={() => setConfirmEditOpen(true)}
                    className="min-h-[46px] px-5 py-2.5 fm-btn-primary text-sm font-semibold rounded-lg cursor-pointer"
                  >
                    Save Stock Changes
                  </button>
                ) : (
                  <div className="bg-[var(--fm-warn-bg)] border border-[var(--fm-warn-border)] rounded-xl p-4 space-y-2.5">
                    <p className="text-sm font-semibold text-[var(--fm-heading)]">
                      Confirm updating {activeBatch.brandName} batch {editBatchNo} to quantity {editQty}?
                    </p>
                    <div className="flex flex-wrap gap-2">
                      <button
                        type="button"
                        disabled={busy}
                        onClick={handleConfirmBatchUpdate}
                        className="min-h-[40px] px-4 py-1.5 fm-btn-primary text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        {busy ? 'Saving...' : 'Confirm Change'}
                      </button>
                      <button
                        type="button"
                        onClick={() => setConfirmEditOpen(false)}
                        className="min-h-[40px] px-4 py-1.5 fm-btn-secondary text-xs font-semibold rounded-lg cursor-pointer"
                      >
                        Cancel
                      </button>
                    </div>
                  </div>
                )}
              </div>
            ) : (
              <p className="text-sm text-[var(--fm-muted)]">Select a medicine with batches to edit.</p>
            )}
          </section>

          {/* Compact link card pointing to the dedicated 6th Rescue Center */}
          <section className="lg:col-span-4 rounded-2xl border border-[var(--fm-warn-border)] bg-[var(--fm-surface)] shadow-[var(--fm-shadow)] p-5 space-y-3">
            <div className="flex items-center gap-2">
              <LifeBuoy className="w-4 h-4 text-[var(--fm-danger-fg)] shrink-0" />
              <h3 className="text-base font-semibold text-[var(--fm-heading)]">
                {hi ? 'एक्सपायरी बचाव केंद्र' : 'Expiry Rescue Center'}
              </h3>
            </div>
            <p className="text-xs text-[var(--fm-text-soft)]">
              Handle expired, ≤30-day, and 31–90-day batches with editable estimated recovery amounts before saving.
            </p>
            <div className="grid grid-cols-3 gap-2 text-center text-xs font-mono tabular-nums">
              <div className="rounded-lg p-2 bg-[var(--fm-danger-bg)] border border-[var(--fm-danger-border)]">
                <p className="text-lg font-semibold text-[var(--fm-danger-fg)]">{rescueGroups.expired.length}</p>
                <p className="text-[0.6875rem] text-[var(--fm-danger-fg)]">Expired</p>
              </div>
              <div className="rounded-lg p-2 bg-[var(--fm-danger-bg)]/55 border border-[var(--fm-danger-border)]">
                <p className="text-lg font-semibold text-[var(--fm-danger-fg)]">{rescueGroups.within30.length}</p>
                <p className="text-[0.6875rem] text-[var(--fm-danger-fg)]">≤30d</p>
              </div>
              <div className="rounded-lg p-2 bg-[var(--fm-warn-bg)] border border-[var(--fm-warn-border)]">
                <p className="text-lg font-semibold text-[var(--fm-warn-fg)]">{rescueGroups.within90.length}</p>
                <p className="text-[0.6875rem] text-[var(--fm-warn-fg)]">31–90d</p>
              </div>
            </div>
            <button
              type="button"
              onClick={() => setAction('rescue')}
              className="w-full min-h-[42px] px-4 py-2 fm-btn-primary text-xs font-semibold rounded-lg inline-flex items-center justify-center gap-1.5 cursor-pointer"
            >
              <span>{hi ? 'बचाव केंद्र खोलें' : 'Open Rescue Center'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </section>
        </div>
      )}

      {/* 5. DEDICATED 6th ACTION: EXPIRY RESCUE CENTER */}
      {action === 'rescue' && (
        <div className="space-y-5">
          {/* Summary Strip */}
          <div className="grid grid-cols-2 lg:grid-cols-5 gap-3">
            <div className="rounded-xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] p-4">
              <p className="text-xs font-semibold text-[var(--fm-danger-fg)]">Expired</p>
              <p className="text-2xl font-semibold text-[var(--fm-danger-fg)] tabular-nums mt-1">
                {rescueGroups.expired.length}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)]/55 p-4">
              <p className="text-xs font-semibold text-[var(--fm-danger-fg)]">Expiring ≤ 30d</p>
              <p className="text-2xl font-semibold text-[var(--fm-danger-fg)] tabular-nums mt-1">
                {rescueGroups.within30.length}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--fm-warn-border)] bg-[var(--fm-warn-bg)] p-4">
              <p className="text-xs font-semibold text-[var(--fm-warn-fg)]">Expiring 31–90d</p>
              <p className="text-2xl font-semibold text-[var(--fm-warn-fg)] tabular-nums mt-1">
                {rescueGroups.within90.length}
              </p>
            </div>
            <div className="rounded-xl border border-[var(--fm-border)] bg-[var(--fm-surface)] p-4">
              <p className="text-xs font-semibold text-[var(--fm-muted)]">Total At-Risk</p>
              <p className="text-2xl font-semibold text-[var(--fm-heading)] tabular-nums mt-1">
                {rescueGroups.all.length}
              </p>
            </div>
            <div className="col-span-2 lg:col-span-1 rounded-xl border border-[var(--fm-info-border)] bg-[var(--fm-info-bg)]/70 p-4">
              <p className="text-xs font-semibold text-[var(--fm-info-fg)]">Cost Value at Risk</p>
              <p className="text-2xl font-semibold text-[var(--fm-heading)] tabular-nums mt-1">
                ₹{Math.round(rescueGroups.totalCostAtRisk).toLocaleString('en-IN')}
              </p>
            </div>
          </div>

          <div className="bg-[var(--fm-info-bg)]/50 border border-[var(--fm-info-border)] text-[var(--fm-info-fg)] px-4 py-3 rounded-xl text-xs">
            <strong>Note on recovery amounts:</strong> Baseline percentages (90% supplier return, 80% inter-pharmacy transfer) are <strong>estimated</strong> starting values only. Confirm or edit the actual recovery amount before saving each rescue record.
          </div>

          {rescueGroups.all.length === 0 ? (
            <section className="fm-card rounded-2xl p-8 text-center space-y-2">
              <CheckCircle2 className="w-8 h-8 text-[var(--fm-success-fg)] mx-auto" />
              <h3 className="text-base font-semibold text-[var(--fm-heading)]">
                No expired or expiring batches within 90 days
              </h3>
              <p className="text-xs text-[var(--fm-muted)]">
                All active stock batches have more than 90 days of shelf life remaining.
              </p>
            </section>
          ) : (
            <div className="space-y-6">
              {rescueGroups.expired.length > 0 && (
                <section className="space-y-3">
                  <h2 className="text-sm font-semibold text-[var(--fm-danger-fg)] flex items-center gap-2">
                    <AlertTriangle className="w-4 h-4 shrink-0" />
                    <span>Expired Batches — Immediate Action ({rescueGroups.expired.length})</span>
                  </h2>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {rescueGroups.expired.map((b) => renderRescueBatchCard(b, 'expired'))}
                  </div>
                </section>
              )}

              {rescueGroups.within30.length > 0 && (
                <section className="space-y-3">
                  <h2 className="text-sm font-semibold text-[var(--fm-danger-fg)] flex items-center gap-2">
                    <Clock className="w-4 h-4 shrink-0" />
                    <span>Critical: Expiring in ≤ 30 Days ({rescueGroups.within30.length})</span>
                  </h2>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {rescueGroups.within30.map((b) => renderRescueBatchCard(b, 'within30'))}
                  </div>
                </section>
              )}

              {rescueGroups.within90.length > 0 && (
                <section className="space-y-3">
                  <h2 className="text-sm font-semibold text-[var(--fm-warn-fg)] flex items-center gap-2">
                    <Clock className="w-4 h-4 shrink-0" />
                    <span>Upcoming: Expiring in 31–90 Days ({rescueGroups.within90.length})</span>
                  </h2>
                  <div className="grid grid-cols-1 lg:grid-cols-2 gap-3">
                    {rescueGroups.within90.map((b) => renderRescueBatchCard(b, 'within90'))}
                  </div>
                </section>
              )}
            </div>
          )}
        </div>
      )}

      {/* 6. STOCK ACTIVITY LOG */}
      {action === 'activity' && (
        <section className="fm-card rounded-2xl overflow-hidden">
          {stockLogs.length === 0 ? (
            <p className="px-5 py-10 text-center text-sm text-[var(--fm-muted)]">
              {hi ? 'अभी तक कोई स्टॉक गतिविधि दर्ज नहीं है।' : 'No stock activity recorded yet.'}
            </p>
          ) : (
            <>
              <div className="hidden md:block overflow-x-auto">
                <table className="w-full text-left border-collapse text-sm">
                  <thead>
                    <tr className="border-b border-[var(--fm-border)] bg-[var(--fm-surface-alt)] text-xs font-semibold text-[var(--fm-text-soft)]">
                      <th className="py-3 px-4">Date & Time</th>
                      <th className="py-3 px-4">Medicine</th>
                      <th className="py-3 px-4">Batch</th>
                      <th className="py-3 px-4">Action</th>
                      <th className="py-3 px-4 text-right">Change</th>
                      <th className="py-3 px-4">Details</th>
                    </tr>
                  </thead>
                  <tbody className="divide-y divide-[var(--fm-border-soft)]">
                    {stockLogs.map((log) => (
                      <tr key={log.id}>
                        <td className="py-3 px-4 font-mono text-xs text-[var(--fm-muted)] tabular-nums">
                          {log.timestampLabel || 'Recent'}
                        </td>
                        <td className="py-3 px-4 font-semibold text-[var(--fm-heading)]">{log.brandName}</td>
                        <td className="py-3 px-4 font-mono text-xs text-[var(--fm-text-soft)]">{log.batchNumber}</td>
                        <td className="py-3 px-4 text-xs uppercase font-medium text-[var(--fm-text-soft)]">
                          {log.actionType}
                        </td>
                        <td
                          className={`py-3 px-4 text-right font-mono tabular-nums font-semibold ${
                            log.deltaQty >= 0 ? 'text-[var(--fm-success-fg)]' : 'text-[var(--fm-danger-fg)]'
                          }`}
                        >
                          {log.deltaQty >= 0 ? `+${log.deltaQty}` : log.deltaQty}
                        </td>
                        <td className="py-3 px-4 text-xs text-[var(--fm-muted)]">
                          {log.reason} · {log.performedBy}
                        </td>
                      </tr>
                    ))}
                  </tbody>
                </table>
              </div>

              {/* Mobile Activity Cards (Zero horizontal scroll at 360px) */}
              <div className="md:hidden divide-y divide-[var(--fm-border-soft)]">
                {stockLogs.map((log) => (
                  <div key={log.id} className="p-4 space-y-1 text-xs">
                    <div className="flex items-start justify-between gap-2">
                      <p className="font-semibold text-[var(--fm-heading)] text-sm">{log.brandName}</p>
                      <span
                        className={`font-mono font-semibold tabular-nums px-2 py-0.5 rounded shrink-0 ${
                          log.deltaQty >= 0
                            ? 'bg-[var(--fm-success-bg)] text-[var(--fm-success-fg)]'
                            : 'bg-[var(--fm-danger-bg)] text-[var(--fm-danger-fg)]'
                        }`}
                      >
                        {log.deltaQty >= 0 ? `+${log.deltaQty}` : log.deltaQty}
                      </span>
                    </div>
                    <p className="font-mono text-[var(--fm-text-soft)] tabular-nums">
                      Batch {log.batchNumber} · <span className="uppercase">{log.actionType}</span> ·{' '}
                      {log.timestampLabel || 'Recent'}
                    </p>
                    <p className="text-[var(--fm-muted)]">
                      {log.reason} · {log.performedBy}
                    </p>
                  </div>
                ))}
              </div>
            </>
          )}
        </section>
      )}
    </div>
  );
};
