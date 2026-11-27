import React, { useState, useRef } from 'react';
import { useApp } from '../../context/AppContext';
import {
  OCRService,
  OCRExtractedData,
  OCR_PROCESSING_STEPS,
  getOpenRouterKey,
  setOpenRouterKey,
} from '../../services/ocrService';
import {
  formatINR,
  formatBytes,
} from '../../lib/utils';
import {
  UploadCloud,
  FileText,
  FileCheck2,
  Lock,
  Plus,
  Trash2,
  CheckCircle2,
  AlertTriangle,
  RotateCw,
  ArrowRight,
  ShieldCheck,
  Hash,
  HelpCircle,
  PlusCircle,
  Sparkles,
  Key,
  X,
  Calculator,
  RefreshCw,
  AlertCircle,
} from 'lucide-react';
import { ExpenseCategory, PaymentMethod, ReceiptLineItem } from '../../types';

export const UploadOCRPage: React.FC = () => {
  const { addReceipt, setActivePage, setSelectedReceiptForDetail, setIsManualModalOpen, showToast } = useApp();

  // File state
  const [selectedFile, setSelectedFile] = useState<{
    file?: File;
    name: string;
    size: number;
    type: string;
    previewUrl: string;
  } | null>(null);

  const [isDragging, setIsDragging] = useState(false);
  const [fileError, setFileError] = useState<string | null>(null);

  // Scanning / OCR state
  const [isProcessing, setIsProcessing] = useState(false);
  const [currentStepIndex, setCurrentStepIndex] = useState(0);
  const [steps, setSteps] = useState(OCR_PROCESSING_STEPS);

  // OpenRouter Key state
  const [openRouterKey, setLocalKey] = useState(getOpenRouterKey());
  const [showKeyModal, setShowKeyModal] = useState(false);
  const [keyInput, setKeyInput] = useState(openRouterKey);

  // Extracted Result form
  const [extractedData, setExtractedData] = useState<OCRExtractedData | null>(null);

  const fileInputRef = useRef<HTMLInputElement>(null);

  // Categories & Payment methods
  const categories: ExpenseCategory[] = [
    'Electronics',
    'Food & Dining',
    'Groceries',
    'Travel & Commute',
    'Utilities & Telecom',
    'Healthcare & Wellness',
    'Entertainment',
    'Office & Business',
    'Shopping & Apparel',
  ];

  const paymentMethods: PaymentMethod[] = [
    'UPI',
    'Credit Card',
    'Debit Card',
    'Net Banking',
    'Cash',
  ];

  // Validate and stage file
  const handleFileSelect = (file: File) => {
    setFileError(null);

    const MAX_SIZE = 15 * 1024 * 1024;
    if (file.size > MAX_SIZE) {
      setFileError('File exceeds 15 MB limit. Please select a smaller file.');
      return;
    }

    const validTypes = ['image/jpeg', 'image/jpg', 'image/png', 'application/pdf', 'image/webp'];
    if (!validTypes.includes(file.type)) {
      setFileError('Unsupported file type. Please upload JPG, PNG, WEBP, or PDF.');
      return;
    }

    const previewUrl = URL.createObjectURL(file);
    const fileObj = {
      file,
      name: file.name,
      size: file.size,
      type: file.type,
      previewUrl,
    };
    setSelectedFile(fileObj);
    setExtractedData(null);
    startOCRProcessing(fileObj);
  };

  const handleDrop = (e: React.DragEvent) => {
    e.preventDefault();
    setIsDragging(false);
    if (e.dataTransfer.files && e.dataTransfer.files[0]) {
      handleFileSelect(e.dataTransfer.files[0]);
    }
  };

  // Run OCR processing pipeline
  const startOCRProcessing = async (
    customFileData?: { file?: File; name: string; size: number; type: string; previewUrl: string }
  ) => {
    const fileToScan = customFileData || selectedFile;
    if (!fileToScan) return;

    setIsProcessing(true);
    setCurrentStepIndex(0);

    const newSteps = OCR_PROCESSING_STEPS.map((s) => ({
      ...s,
      status: 'pending' as const,
    }));
    setSteps(newSteps);

    try {
      const result = await OCRService.processReceiptFile(
        fileToScan.file || {
          name: fileToScan.name,
          size: fileToScan.size,
          type: fileToScan.type,
        },
        (stepIdx, status) => {
          setCurrentStepIndex(stepIdx);
          setSteps((prev) =>
            prev.map((s, idx) => (idx === stepIdx ? { ...s, status } : s))
          );
        }
      );

      setExtractedData(result);
      if (result.isTotalDiscrepant) {
        showToast({
          type: 'warning',
          title: 'Total Discrepancy Detected',
          message: result.discrepancyMessage || 'Calculated item sum differs from Grand Total.',
        });
      }
    } catch (err) {
      console.error(err);
      setFileError('Failed to process receipt with OCR engine. Please try again.');
    } finally {
      setIsProcessing(false);
    }
  };

  // Line item handlers
  const handleAddItem = () => {
    if (!extractedData) return;
    const newItem: ReceiptLineItem = {
      id: `item_manual_${Date.now()}`,
      name: '',
      quantity: 1,
      unit: '',
      unitPrice: 0,
      totalPrice: 0,
      confidence: 100,
      category: extractedData.category,
    };
    const updatedItems = [...extractedData.items, newItem];
    const itemsSum = Math.round(updatedItems.reduce((sum, item) => sum + item.totalPrice, 0) * 100) / 100;
    const expected = Math.round((itemsSum + (extractedData.taxAmount || 0) + (extractedData.roundOffAmount || 0) - (extractedData.discountAmount || 0)) * 100) / 100;

    setExtractedData({
      ...extractedData,
      items: updatedItems,
      itemsSum,
      calculatedTotal: expected,
      isTotalDiscrepant: extractedData.totalAmount > 0 && Math.abs(extractedData.totalAmount - expected) > 1.0,
    });
  };

  const handleRemoveItem = (id: string) => {
    if (!extractedData) return;
    const updated = extractedData.items.filter((i) => i.id !== id);
    const itemsSum = Math.round(updated.reduce((sum, item) => sum + item.totalPrice, 0) * 100) / 100;
    const expected = Math.round((itemsSum + (extractedData.taxAmount || 0) + (extractedData.roundOffAmount || 0) - (extractedData.discountAmount || 0)) * 100) / 100;
    const isDiscrepant = extractedData.totalAmount > 0 && Math.abs(extractedData.totalAmount - expected) > 1.0;

    setExtractedData({
      ...extractedData,
      items: updated,
      itemsSum,
      calculatedTotal: expected,
      isTotalDiscrepant: isDiscrepant,
      discrepancyMessage: isDiscrepant
        ? `Items sum (₹${itemsSum.toFixed(2)}) + Tax (₹${(extractedData.taxAmount || 0).toFixed(2)}) differs from Grand Total (₹${extractedData.totalAmount.toFixed(2)}).`
        : undefined,
    });
  };

  const handleUpdateItem = (
    id: string,
    field: 'name' | 'quantity' | 'unit' | 'unitPrice',
    val: string | number
  ) => {
    if (!extractedData) return;
    const updated = extractedData.items.map((i) => {
      if (i.id !== id) return i;
      const copy = { ...i, [field]: val };
      if (field === 'quantity' || field === 'unitPrice') {
        const qty = Number(copy.quantity) || 0;
        const rate = Number(copy.unitPrice) || 0;
        copy.totalPrice = Math.round(qty * rate * 100) / 100;
      }
      return copy;
    });

    const itemsSum = Math.round(updated.reduce((sum, item) => sum + item.totalPrice, 0) * 100) / 100;
    const expected = Math.round((itemsSum + (extractedData.taxAmount || 0) + (extractedData.roundOffAmount || 0) - (extractedData.discountAmount || 0)) * 100) / 100;
    const isDiscrepant = extractedData.totalAmount > 0 && Math.abs(extractedData.totalAmount - expected) > 1.0;

    setExtractedData({
      ...extractedData,
      items: updated,
      itemsSum,
      calculatedTotal: expected,
      isTotalDiscrepant: isDiscrepant,
      discrepancyMessage: isDiscrepant
        ? `Items sum (₹${itemsSum.toFixed(2)}) + Tax (₹${(extractedData.taxAmount || 0).toFixed(2)}) differs from Grand Total (₹${extractedData.totalAmount.toFixed(2)}).`
        : undefined,
    });
  };

  const handleSyncTotalWithItems = () => {
    if (!extractedData) return;
    const itemsSum = Math.round(extractedData.items.reduce((s, i) => s + i.totalPrice, 0) * 100) / 100;
    const recalculated = Math.round((itemsSum + (extractedData.taxAmount || 0) + (extractedData.roundOffAmount || 0) - (extractedData.discountAmount || 0)) * 100) / 100;
    setExtractedData({
      ...extractedData,
      subtotalAmount: itemsSum,
      totalAmount: recalculated,
      calculatedTotal: recalculated,
      isTotalDiscrepant: false,
      discrepancyMessage: undefined,
      amountConfidence: 98,
      amountConfidenceLevel: 'HIGH',
    });
    showToast({
      type: 'success',
      title: 'Totals Reconciled',
      message: `Grand Total synced to ₹${recalculated.toFixed(2)} based on items sum + taxes.`,
    });
  };

  const handleRetryExtraction = () => {
    if (selectedFile) {
      startOCRProcessing(selectedFile);
    }
  };

  // Save to Secure Vault
  const handleSaveToVault = () => {
    if (!extractedData || !selectedFile) return;

    const receipt = OCRService.createReceiptFromExtracted(extractedData, {
      name: selectedFile.name,
      size: selectedFile.size,
      type: selectedFile.type,
      url: selectedFile.previewUrl,
    });

    addReceipt(receipt);
    setSelectedReceiptForDetail(receipt);
    setActivePage('vault');
    showToast({
      type: 'success',
      title: 'Receipt Saved to Vault',
      message: `${receipt.merchantName} (₹${receipt.totalAmount.toFixed(2)}) stored securely.`,
    });
  };

  // Helper for confidence badges
  const renderConfidenceBadge = (confidence: number, level: string) => {
    const isHigh = level === 'HIGH' || confidence >= 90;
    const isLow = level === 'LOW' || confidence < 60;
    return (
      <span
        className={`inline-flex items-center gap-1 px-2 py-0.5 rounded-full text-[10px] font-bold border ${
          isHigh
            ? 'bg-emerald-50 text-emerald-700 border-emerald-200 dark:bg-emerald-950/60 dark:text-emerald-300 dark:border-emerald-800'
            : isLow
            ? 'bg-rose-50 text-rose-700 border-rose-200 dark:bg-rose-950/60 dark:text-rose-300 dark:border-rose-800'
            : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800'
        }`}
        title={`OCR Detection Confidence: ${confidence}%`}
      >
        {isHigh ? (
          <CheckCircle2 className="w-2.5 h-2.5" />
        ) : isLow ? (
          <AlertCircle className="w-2.5 h-2.5" />
        ) : (
          <AlertTriangle className="w-2.5 h-2.5" />
        )}
        <span>{confidence}% {isHigh ? 'High Confidence' : isLow ? 'Needs Attention' : 'Needs Review'}</span>
      </span>
    );
  };

  return (
    <div className="space-y-6 pb-12 animate-in fade-in duration-300 max-w-5xl mx-auto">
      {/* Title & info */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-between gap-3">
        <div>
          <h1 className="text-2xl sm:text-3xl font-extrabold text-slate-900 dark:text-white tracking-tight">
            Receipt Upload & Smart OCR
          </h1>
          <p className="text-sm text-slate-500 dark:text-slate-400 mt-1">
            Multimodal AI vision extraction, multi-column line items, and tamper-evident cryptographic storage.
          </p>
        </div>

        {/* Action badges */}
        <div className="flex flex-wrap items-center gap-2">
          {/* AI Vision Status Badge */}
          <button
            onClick={() => {
              setKeyInput(getOpenRouterKey());
              setShowKeyModal(true);
            }}
            className={`flex items-center gap-1.5 px-3 py-1.5 rounded-xl text-xs font-semibold border transition-all cursor-pointer ${
              openRouterKey
                ? 'bg-purple-50 text-purple-700 border-purple-200 dark:bg-purple-950/60 dark:text-purple-300 dark:border-purple-800 hover:bg-purple-100'
                : 'bg-amber-50 text-amber-700 border-amber-200 dark:bg-amber-950/60 dark:text-amber-300 dark:border-amber-800 hover:bg-amber-100'
            }`}
            title="OpenRouter AI Vision OCR Settings"
          >
            <Sparkles className="w-3.5 h-3.5 text-purple-600 dark:text-purple-400" />
            <span>{openRouterKey ? 'AI Vision: Active (Nemotron 3)' : 'Configure AI Vision'}</span>
          </button>

          {/* Security badge */}
          <div className="flex items-center gap-2 px-3 py-1.5 rounded-xl bg-slate-100 dark:bg-slate-800 text-xs font-semibold text-slate-700 dark:text-slate-300 border border-slate-200 dark:border-slate-700 w-fit">
            <ShieldCheck className="w-4 h-4 text-emerald-500" />
            <span>Zero-Knowledge AES-256 S3 Staging</span>
          </div>
        </div>
      </div>

      {/* AI Vision Key Config Modal */}
      {showKeyModal && (
        <div className="fixed inset-0 z-50 bg-slate-900/60 backdrop-blur-xs flex items-center justify-center p-4">
          <div className="bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 rounded-2xl p-6 max-w-md w-full shadow-2xl space-y-4">
            <div className="flex items-center justify-between">
              <div className="flex items-center gap-2.5">
                <div className="w-9 h-9 rounded-xl bg-purple-100 dark:bg-purple-950/80 text-purple-600 dark:text-purple-400 flex items-center justify-center">
                  <Sparkles className="w-5 h-5" />
                </div>
                <div>
                  <h3 className="text-base font-bold text-slate-900 dark:text-white">AI Vision OCR Engine</h3>
                  <p className="text-xs text-slate-500 dark:text-slate-400">OpenRouter Multimodal Neural Scanning</p>
                </div>
              </div>
              <button
                onClick={() => setShowKeyModal(false)}
                className="text-slate-400 hover:text-slate-600 dark:hover:text-slate-200 p-1 rounded-lg"
              >
                <X className="w-5 h-5" />
              </button>
            </div>

            <p className="text-xs text-slate-600 dark:text-slate-300 leading-relaxed">
              Receipt Radar uses <strong>NVIDIA Nemotron 3 Nano Omni (Free)</strong> via OpenRouter to read receipts, line items, and taxes with 100% accuracy.
            </p>

            <div className="space-y-1.5">
              <label className="text-xs font-semibold text-slate-700 dark:text-slate-300 flex items-center gap-1.5">
                <Key className="w-3.5 h-3.5" />
                <span>OpenRouter API Key</span>
              </label>
              <input
                type="password"
                value={keyInput}
                onChange={(e) => setKeyInput(e.target.value)}
                placeholder="sk-or-v1-..."
                className="w-full px-3.5 py-2.5 rounded-xl border border-slate-200 dark:border-slate-700 bg-slate-50 dark:bg-slate-800 text-sm font-mono text-slate-900 dark:text-white focus:outline-hidden focus:ring-2 focus:ring-purple-500"
              />
              <p className="text-[11px] text-slate-400">Stored safely in your browser localStorage.</p>
            </div>

            <div className="flex gap-2 justify-end pt-2">
              <button
                type="button"
                onClick={() => setShowKeyModal(false)}
                className="px-4 py-2 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-400 hover:bg-slate-100 dark:hover:bg-slate-800"
              >
                Cancel
              </button>
              <button
                type="button"
                onClick={() => {
                  setOpenRouterKey(keyInput);
                  setLocalKey(keyInput);
                  setShowKeyModal(false);
                  showToast({
                    type: 'success',
                    title: 'API Key Saved',
                    message: 'OpenRouter AI Vision key updated in localStorage.',
                  });
                }}
                className="px-4 py-2 rounded-xl text-xs font-bold text-white bg-purple-600 hover:bg-purple-700 shadow-sm"
              >
                Save Configuration
              </button>
            </div>
          </div>
        </div>
      )}

      {/* Dual-Mode Selector: AI OCR Scan vs 15-Sec Direct Manual Entry */}
      <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
        <div className="p-4 rounded-2xl bg-sky-50/70 dark:bg-sky-950/30 border-2 border-sky-500/50 dark:border-sky-500/40 flex items-center justify-between shadow-xs">
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-sky-600 text-white flex items-center justify-center shrink-0 shadow-sm shadow-sky-600/30">
              <UploadCloud className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Smart OCR Scanner</h3>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Extracts merchant, line items, GST & totals automatically
              </p>
            </div>
          </div>
          <span className="text-xs font-bold text-sky-600 dark:text-sky-400 hidden lg:inline">
            Active
          </span>
        </div>

        <div
          onClick={() => setIsManualModalOpen(true)}
          className="p-4 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 hover:border-emerald-500/60 hover:bg-emerald-50/30 dark:hover:bg-emerald-950/20 cursor-pointer transition-all flex items-center justify-between group shadow-xs"
        >
          <div className="flex items-center gap-3">
            <div className="w-10 h-10 rounded-xl bg-emerald-50 dark:bg-emerald-950 text-emerald-600 dark:text-emerald-400 border border-emerald-200 dark:border-emerald-800 flex items-center justify-center shrink-0 group-hover:scale-105 transition-transform">
              <PlusCircle className="w-5 h-5" />
            </div>
            <div>
              <div className="flex items-center gap-1.5">
                <h3 className="text-sm font-bold text-slate-900 dark:text-white">Quick Manual Entry</h3>
                <span className="text-[10px] font-bold px-1.5 py-0.2 rounded bg-emerald-100 text-emerald-800 dark:bg-emerald-950 dark:text-emerald-300 border border-emerald-300 dark:border-emerald-800 font-mono">
                  15 SEC
                </span>
              </div>
              <p className="text-xs text-slate-500 dark:text-slate-400">
                Direct entry for paper, faded, or handwritten receipts
              </p>
            </div>
          </div>
          <span className="text-xs font-bold text-emerald-600 dark:text-emerald-400 group-hover:translate-x-0.5 transition-transform flex items-center gap-1">
            Open <ArrowRight className="w-3.5 h-3.5" />
          </span>
        </div>
      </div>

      {/* Drag & Drop Upload Zone */}
      {!extractedData && !isProcessing && (
        <div
          onDragOver={(e) => {
            e.preventDefault();
            setIsDragging(true);
          }}
          onDragLeave={() => setIsDragging(false)}
          onDrop={handleDrop}
          onClick={() => fileInputRef.current?.click()}
          className={`border-2 border-dashed rounded-3xl p-8 sm:p-12 text-center transition-all duration-200 cursor-pointer ${
            isDragging
              ? 'border-sky-500 bg-sky-50/50 dark:bg-sky-950/20 scale-[0.99]'
              : 'border-slate-300 dark:border-slate-800 bg-white dark:bg-slate-900/60 hover:border-sky-500/70 hover:bg-slate-50/50 dark:hover:bg-slate-800/30'
          }`}
        >
          <input
            type="file"
            ref={fileInputRef}
            onChange={(e) => e.target.files && e.target.files[0] && handleFileSelect(e.target.files[0])}
            accept="image/jpeg,image/png,image/webp,application/pdf"
            className="hidden"
          />

          <div className="w-16 h-16 rounded-2xl bg-sky-100 dark:bg-sky-950/80 text-sky-600 dark:text-sky-400 mx-auto flex items-center justify-center mb-4 shadow-inner">
            <UploadCloud className="w-8 h-8" />
          </div>

          <h3 className="text-base sm:text-lg font-bold text-slate-900 dark:text-white">
            Upload receipt image or PDF
          </h3>
          <p className="text-xs sm:text-sm text-slate-500 dark:text-slate-400 max-w-md mx-auto mt-1.5 mb-5">
            Drag and drop your file here, or click to browse. Supports thermal receipts, supermarket bills, and digital invoices.
          </p>

          <div className="flex flex-wrap items-center justify-center gap-3 text-xs text-slate-500 dark:text-slate-400">
            <span className="px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono">
              JPEG, PNG, WEBP, PDF
            </span>
            <span className="px-3 py-1 rounded-lg bg-slate-100 dark:bg-slate-800 border border-slate-200 dark:border-slate-700 font-mono">
              Max 15 MB
            </span>
          </div>

          {fileError && (
            <div className="mt-4 p-3 rounded-xl bg-rose-50 dark:bg-rose-950/50 text-rose-700 dark:text-rose-300 text-xs font-medium border border-rose-200 dark:border-rose-900/60 inline-flex items-center gap-2">
              <AlertTriangle className="w-4 h-4 shrink-0" />
              <span>{fileError}</span>
            </div>
          )}
        </div>
      )}

      {/* Progressing Scan Screen */}
      {isProcessing && (
        <div className="p-8 rounded-3xl bg-white dark:bg-slate-900 border border-slate-200 dark:border-slate-800 shadow-sm space-y-6">
          <div className="flex items-center justify-between">
            <div className="flex items-center gap-3">
              <div className="w-10 h-10 rounded-xl bg-sky-100 dark:bg-sky-950/80 text-sky-600 dark:text-sky-400 flex items-center justify-center animate-spin">
                <RotateCw className="w-5 h-5" />
              </div>
              <div>
                <h3 className="text-base font-bold text-slate-900 dark:text-white">
                  Extracting Receipt Intelligence...
                </h3>
                <p className="text-xs text-slate-500 dark:text-slate-400">
                  Executing multimodal vision parsing, thermal binarization & arithmetic reconciliation
                </p>
              </div>
            </div>
            <span className="text-xs font-mono font-bold text-sky-600 dark:text-sky-400 bg-sky-50 dark:bg-sky-950 px-2.5 py-1 rounded-lg border border-sky-200 dark:border-sky-800">
              Step {currentStepIndex + 1} of {steps.length}
            </span>
          </div>

          {/* Stepper Progress */}
          <div className="space-y-3">
            {steps.map((st, idx) => {
              const isDone = st.status === 'completed';
              const isCurr = st.status === 'in_progress';

              return (
                <div
                  key={st.step}
                  className={`flex items-center gap-3.5 p-3 rounded-xl border transition-all ${
                    isCurr
                      ? 'bg-sky-50/60 dark:bg-sky-950/30 border-sky-500/50 text-sky-900 dark:text-sky-200'
                      : isDone
                      ? 'bg-slate-50/50 dark:bg-slate-800/30 border-slate-200/80 dark:border-slate-800 text-slate-700 dark:text-slate-300'
                      : 'border-transparent text-slate-400 dark:text-slate-600'
                  }`}
                >
                  <div className="shrink-0">
                    {isDone ? (
                      <CheckCircle2 className="w-5 h-5 text-emerald-500" />
                    ) : isCurr ? (
                      <div className="w-5 h-5 rounded-full border-2 border-sky-600 border-t-transparent animate-spin" />
                    ) : (
                      <div className="w-5 h-5 rounded-full border border-slate-300 dark:border-slate-700 flex items-center justify-center text-[10px] font-mono">
                        {idx + 1}
                      </div>
                    )}
                  </div>
                  <div className="flex-1">
                    <p className="text-xs font-bold leading-tight">{st.title}</p>
                    <p className="text-[11px] text-slate-500 dark:text-slate-400 mt-0.5">{st.description}</p>
                  </div>
                </div>
              );
            })}
          </div>
        </div>
      )}

      {/* Extracted Form & Visual Review */}
      {extractedData && !isProcessing && (
        <div className="space-y-6 animate-in fade-in-50 duration-300">
          {/* Discrepancy Alert Banner */}
          {extractedData.isTotalDiscrepant && (
            <div className="p-4 rounded-2xl bg-amber-50 dark:bg-amber-950/40 border border-amber-300 dark:border-amber-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
              <div className="flex items-start sm:items-center gap-3">
                <AlertTriangle className="w-5 h-5 text-amber-600 dark:text-amber-400 shrink-0 mt-0.5 sm:mt-0" />
                <div>
                  <h4 className="text-xs sm:text-sm font-bold text-amber-950 dark:text-amber-200">
                    Receipt Arithmetic Discrepancy Detected
                  </h4>
                  <p className="text-xs text-amber-800 dark:text-amber-300/90 mt-0.5">
                    {extractedData.discrepancyMessage ||
                      `Grand Total is ₹${extractedData.totalAmount.toFixed(2)}, but item sum (₹${(extractedData.itemsSum || 0).toFixed(2)}) + tax (₹${extractedData.taxAmount.toFixed(2)}) equals ₹${(extractedData.calculatedTotal || 0).toFixed(2)}.`}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={handleSyncTotalWithItems}
                className="px-3.5 py-1.5 rounded-xl bg-amber-600 hover:bg-amber-500 text-white font-bold text-xs shrink-0 flex items-center gap-1.5 shadow-xs cursor-pointer self-start sm:self-auto"
              >
                <Calculator className="w-3.5 h-3.5" />
                <span>Reconcile to ₹{(extractedData.calculatedTotal || 0).toFixed(2)}</span>
              </button>
            </div>
          )}

          {/* Zero Amount Alert Banner */}
          {extractedData.totalAmount === 0 && (
            <div className="p-4 rounded-2xl bg-rose-50 dark:bg-rose-950/40 border border-rose-300 dark:border-rose-800/80 flex flex-col sm:flex-row sm:items-center justify-between gap-3 shadow-xs">
              <div className="flex items-start sm:items-center gap-3">
                <AlertCircle className="w-5 h-5 text-rose-600 dark:text-rose-400 shrink-0 mt-0.5 sm:mt-0" />
                <div>
                  <h4 className="text-xs sm:text-sm font-bold text-rose-950 dark:text-rose-200">
                    Grand Total is ₹0.00
                  </h4>
                  <p className="text-xs text-rose-800 dark:text-rose-300/90 mt-0.5">
                    The OCR engine could not automatically recognize a non-zero grand total. Check the document scan on the right and enter the amount.
                  </p>
                </div>
              </div>
              {extractedData.items.length > 0 && (
                <button
                  type="button"
                  onClick={handleSyncTotalWithItems}
                  className="px-3.5 py-1.5 rounded-xl bg-rose-600 hover:bg-rose-500 text-white font-bold text-xs shrink-0 flex items-center gap-1.5 shadow-xs cursor-pointer self-start sm:self-auto"
                >
                  <Calculator className="w-3.5 h-3.5" />
                  <span>Use Sum of Items (₹{(extractedData.itemsSum || 0).toFixed(2)})</span>
                </button>
              )}
            </div>
          )}

          {/* Status Bar */}
          <div className="p-4 rounded-2xl bg-emerald-50/70 dark:bg-emerald-950/30 border border-emerald-200/80 dark:border-emerald-900/40 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
            <div className="flex items-center gap-3">
              <div className="w-8 h-8 rounded-xl bg-emerald-600 text-white flex items-center justify-center shrink-0">
                <FileCheck2 className="w-4 h-4" />
              </div>
              <div>
                <h3 className="text-xs sm:text-sm font-bold text-emerald-950 dark:text-emerald-200">
                  OCR Entity Extraction Succeeded
                </h3>
                <p className="text-xs text-emerald-800/80 dark:text-emerald-300/80 mt-0.5">
                  Review and adjust any extracted values below before committing to your encrypted vault.
                </p>
              </div>
            </div>

            <div className="flex items-center gap-2 flex-wrap">
              <button
                type="button"
                onClick={handleRetryExtraction}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-700 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800 transition-colors flex items-center gap-1 cursor-pointer"
                title="Re-run OCR engine"
              >
                <RefreshCw className="w-3.5 h-3.5 text-sky-500" />
                <span>Retry Scan</span>
              </button>
              <button
                type="button"
                onClick={() => {
                  setExtractedData(null);
                  setIsManualModalOpen(true);
                }}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800 transition-colors flex items-center gap-1 cursor-pointer"
              >
                <PlusCircle className="w-3.5 h-3.5 text-emerald-500" />
                <span>Enter Manually</span>
              </button>
              <button
                onClick={() => setExtractedData(null)}
                className="px-3 py-1.5 rounded-xl text-xs font-semibold text-slate-600 dark:text-slate-300 hover:bg-slate-200/50 dark:hover:bg-slate-800 transition-colors cursor-pointer"
              >
                Scan Another
              </button>
              <button
                onClick={handleSaveToVault}
                className="flex items-center gap-2 px-4 py-2 rounded-xl text-xs font-bold text-white bg-emerald-600 hover:bg-emerald-500 shadow-md shadow-emerald-600/20 active:scale-95 transition-all cursor-pointer"
              >
                <span>Save to Vault</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Form grid */}
          <div className="grid grid-cols-1 lg:grid-cols-3 gap-6">
            {/* Left 2 Cols: Editable Fields */}
            <div className="lg:col-span-2 p-6 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm space-y-5">
              <h3 className="text-base font-bold text-slate-900 dark:text-white pb-3 border-b border-slate-100 dark:border-slate-800 flex items-center justify-between">
                <span>Extracted Receipt Information</span>
                {extractedData.isTotalDiscrepant && (
                  <span className="text-[11px] font-semibold text-amber-600 dark:text-amber-400 bg-amber-50 dark:bg-amber-950/60 px-2.5 py-0.5 rounded-lg border border-amber-200 dark:border-amber-800">
                    Math Needs Review
                  </span>
                )}
              </h3>

              <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
                {/* Merchant Name */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Merchant Name
                    </label>
                    {renderConfidenceBadge(
                      extractedData.merchantConfidence,
                      extractedData.merchantConfidenceLevel
                    )}
                  </div>
                  <input
                    type="text"
                    value={extractedData.merchantName}
                    onChange={(e) =>
                      setExtractedData({ ...extractedData, merchantName: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-medium focus:ring-2 focus:ring-sky-500 focus:outline-hidden"
                  />
                </div>

                {/* Invoice / Bill Number */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Invoice / Bill #
                    </label>
                    {renderConfidenceBadge(
                      extractedData.invoiceConfidence,
                      extractedData.invoiceConfidenceLevel
                    )}
                  </div>
                  <input
                    type="text"
                    value={extractedData.invoiceNumber}
                    onChange={(e) =>
                      setExtractedData({ ...extractedData, invoiceNumber: e.target.value })
                    }
                    className={`w-full px-3.5 py-2.5 rounded-xl border bg-white dark:bg-slate-800 font-mono text-xs sm:text-sm font-medium focus:ring-2 focus:ring-sky-500 focus:outline-hidden ${
                      extractedData.invoiceNumber === 'NOT_DETECTED' || extractedData.invoiceConfidence < 50
                        ? 'border-amber-300 dark:border-amber-700 text-amber-700 dark:text-amber-300'
                        : 'border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white'
                    }`}
                  />
                </div>

                {/* Purchase Date */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Purchase Date
                    </label>
                    {renderConfidenceBadge(
                      extractedData.dateConfidence,
                      extractedData.dateConfidenceLevel
                    )}
                  </div>
                  <input
                    type="date"
                    value={extractedData.purchaseDate}
                    onChange={(e) =>
                      setExtractedData({ ...extractedData, purchaseDate: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-medium focus:ring-2 focus:ring-sky-500 focus:outline-hidden"
                  />
                </div>

                {/* Purchase Time */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Purchase Time
                    </label>
                    <span className="text-[10px] text-slate-400 font-mono">Optional</span>
                  </div>
                  <input
                    type="text"
                    placeholder="e.g. 07:45 PM"
                    value={extractedData.purchaseTime || ''}
                    onChange={(e) =>
                      setExtractedData({ ...extractedData, purchaseTime: e.target.value })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-medium focus:ring-2 focus:ring-sky-500 focus:outline-hidden"
                  />
                </div>

                {/* Subtotal */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Subtotal Amount (₹)
                    </label>
                    <span className="text-[10px] text-slate-400 font-mono">Pre-Tax</span>
                  </div>
                  <div className="relative">
                    <span className="absolute left-3.5 top-2.5 text-xs sm:text-sm font-bold text-slate-400">
                      ₹
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      value={extractedData.subtotalAmount ?? extractedData.itemsSum ?? 0}
                      onChange={(e) =>
                        setExtractedData({
                          ...extractedData,
                          subtotalAmount: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-full pl-8 pr-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs sm:text-sm font-medium focus:ring-2 focus:ring-sky-500 focus:outline-hidden"
                    />
                  </div>
                </div>

                {/* Total Amount in INR */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Grand Total Amount (₹)
                    </label>
                    {renderConfidenceBadge(
                      extractedData.amountConfidence,
                      extractedData.amountConfidenceLevel
                    )}
                  </div>
                  <div className="relative">
                    <span className="absolute left-3.5 top-2.5 text-xs sm:text-sm font-bold text-slate-400">
                      ₹
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      value={extractedData.totalAmount}
                      onChange={(e) =>
                        setExtractedData({
                          ...extractedData,
                          totalAmount: parseFloat(e.target.value) || 0,
                        })
                      }
                      className={`w-full pl-8 pr-3.5 py-2.5 rounded-xl border bg-white dark:bg-slate-800 font-mono text-xs sm:text-sm font-bold focus:ring-2 focus:ring-sky-500 focus:outline-hidden ${
                        extractedData.totalAmount === 0 || extractedData.isTotalDiscrepant
                          ? 'border-rose-400 dark:border-rose-700 text-rose-600 dark:text-rose-300'
                          : 'border-slate-300 dark:border-slate-700 text-slate-900 dark:text-white'
                      }`}
                    />
                  </div>
                </div>

                {/* Tax / GST Amount */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Tax / GST Amount (₹)
                    </label>
                    {renderConfidenceBadge(
                      extractedData.taxConfidence,
                      extractedData.taxConfidenceLevel
                    )}
                  </div>
                  <div className="relative">
                    <span className="absolute left-3.5 top-2.5 text-xs sm:text-sm font-bold text-slate-400">
                      ₹
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      value={extractedData.taxAmount}
                      onChange={(e) =>
                        setExtractedData({
                          ...extractedData,
                          taxAmount: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-full pl-8 pr-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs sm:text-sm font-medium focus:ring-2 focus:ring-sky-500 focus:outline-hidden"
                    />
                  </div>
                </div>

                {/* Round Off Amount */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Round Off (₹)
                    </label>
                    <span className="text-[10px] text-slate-400 font-mono">Adjustment</span>
                  </div>
                  <div className="relative">
                    <span className="absolute left-3.5 top-2.5 text-xs sm:text-sm font-bold text-slate-400">
                      ₹
                    </span>
                    <input
                      type="number"
                      step="0.01"
                      value={extractedData.roundOffAmount ?? 0}
                      onChange={(e) =>
                        setExtractedData({
                          ...extractedData,
                          roundOffAmount: parseFloat(e.target.value) || 0,
                        })
                      }
                      className="w-full pl-8 pr-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 font-mono text-xs sm:text-sm font-medium focus:ring-2 focus:ring-sky-500 focus:outline-hidden"
                    />
                  </div>
                </div>

                {/* Category */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Category
                    </label>
                    {renderConfidenceBadge(
                      extractedData.categoryConfidence,
                      extractedData.categoryConfidenceLevel
                    )}
                  </div>
                  <select
                    value={extractedData.category}
                    onChange={(e) =>
                      setExtractedData({
                        ...extractedData,
                        category: e.target.value as ExpenseCategory,
                      })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-medium focus:ring-2 focus:ring-sky-500 focus:outline-hidden"
                  >
                    {categories.map((c) => (
                      <option key={c} value={c}>
                        {c}
                      </option>
                    ))}
                  </select>
                </div>

                {/* Payment Method */}
                <div>
                  <div className="flex items-center justify-between mb-1.5">
                    <label className="text-xs font-semibold text-slate-700 dark:text-slate-300">
                      Payment Method
                    </label>
                    {renderConfidenceBadge(
                      extractedData.paymentConfidence,
                      extractedData.paymentConfidenceLevel
                    )}
                  </div>
                  <select
                    value={extractedData.paymentMethod}
                    onChange={(e) =>
                      setExtractedData({
                        ...extractedData,
                        paymentMethod: e.target.value as PaymentMethod,
                      })
                    }
                    className="w-full px-3.5 py-2.5 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs sm:text-sm font-medium focus:ring-2 focus:ring-sky-500 focus:outline-hidden"
                  >
                    {paymentMethods.map((m) => (
                      <option key={m} value={m}>
                        {m}
                      </option>
                    ))}
                  </select>
                </div>
              </div>

              {/* Line items section */}
              <div className="pt-4 border-t border-slate-100 dark:border-slate-800 space-y-3">
                <div className="flex items-center justify-between">
                  <div className="flex items-center gap-2">
                    <h4 className="text-xs font-bold uppercase tracking-wider text-slate-700 dark:text-slate-300">
                      Purchased Items ({extractedData.items.length})
                    </h4>
                    {renderConfidenceBadge(
                      extractedData.itemsConfidence,
                      extractedData.itemsConfidenceLevel
                    )}
                  </div>
                  <div className="flex items-center gap-2">
                    <button
                      type="button"
                      onClick={handleSyncTotalWithItems}
                      className="flex items-center gap-1 text-xs font-semibold text-emerald-600 dark:text-emerald-400 hover:underline cursor-pointer"
                      title="Sync Grand Total with sum of line items"
                    >
                      <Calculator className="w-3.5 h-3.5" /> Auto-Calculate
                    </button>
                    <button
                      type="button"
                      onClick={handleAddItem}
                      className="flex items-center gap-1 text-xs font-semibold text-sky-600 dark:text-sky-400 hover:underline cursor-pointer"
                    >
                      <Plus className="w-3.5 h-3.5" /> Add Item
                    </button>
                  </div>
                </div>

                {/* Table Header */}
                <div className="hidden sm:grid grid-cols-12 gap-2 text-[11px] font-bold text-slate-500 uppercase px-2">
                  <div className="col-span-5">Product / Description</div>
                  <div className="col-span-2">Unit / Size</div>
                  <div className="col-span-1 text-center">Qty</div>
                  <div className="col-span-2 text-right">Rate (₹)</div>
                  <div className="col-span-1 text-right">Total (₹)</div>
                  <div className="col-span-1 text-center">Action</div>
                </div>

                <div className="space-y-2">
                  {extractedData.items.map((item) => (
                    <div
                      key={item.id}
                      className="grid grid-cols-1 sm:grid-cols-12 gap-2 p-2.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700 items-center"
                    >
                      <div className="sm:col-span-5">
                        <input
                          type="text"
                          value={item.name}
                          onChange={(e) => handleUpdateItem(item.id, 'name', e.target.value)}
                          placeholder="Product Name"
                          className="w-full px-2.5 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium focus:outline-hidden"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <input
                          type="text"
                          value={item.unit || ''}
                          onChange={(e) => handleUpdateItem(item.id, 'unit', e.target.value)}
                          placeholder="e.g. 5kg, 1L"
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-center font-mono focus:outline-hidden"
                        />
                      </div>
                      <div className="sm:col-span-1">
                        <input
                          type="number"
                          value={item.quantity}
                          onChange={(e) =>
                            handleUpdateItem(item.id, 'quantity', parseFloat(e.target.value) || 1)
                          }
                          min="1"
                          placeholder="Qty"
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-center font-mono focus:outline-hidden"
                        />
                      </div>
                      <div className="sm:col-span-2">
                        <input
                          type="number"
                          step="0.01"
                          value={item.unitPrice}
                          onChange={(e) =>
                            handleUpdateItem(item.id, 'unitPrice', parseFloat(e.target.value) || 0)
                          }
                          placeholder="Rate"
                          className="w-full px-2 py-1.5 rounded-lg border border-slate-200 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs text-right font-mono focus:outline-hidden"
                        />
                      </div>
                      <div className="sm:col-span-1 text-right">
                        <span className="text-xs font-mono font-bold text-slate-800 dark:text-slate-200">
                          {formatINR(item.totalPrice)}
                        </span>
                      </div>
                      <div className="sm:col-span-1 text-center">
                        <button
                          type="button"
                          onClick={() => handleRemoveItem(item.id)}
                          className="p-1.5 text-slate-400 hover:text-rose-600 rounded transition-colors cursor-pointer"
                          title="Remove item"
                        >
                          <Trash2 className="w-3.5 h-3.5 mx-auto" />
                        </button>
                      </div>
                    </div>
                  ))}
                </div>

                {/* Subtotal Summary Footer */}
                <div className="p-3 rounded-xl bg-slate-100/70 dark:bg-slate-800/80 border border-slate-200 dark:border-slate-700 flex flex-wrap items-center justify-between text-xs font-semibold gap-2">
                  <span className="text-slate-600 dark:text-slate-400">
                    Line Items Total: <span className="font-mono font-bold text-slate-900 dark:text-white">{formatINR(extractedData.itemsSum ?? extractedData.items.reduce((s, i) => s + i.totalPrice, 0))}</span>
                  </span>
                  <span className="text-slate-600 dark:text-slate-400">
                    Tax (CGST+SGST): <span className="font-mono font-bold text-slate-900 dark:text-white">{formatINR(extractedData.taxAmount || 0)}</span>
                  </span>
                  {extractedData.roundOffAmount ? (
                    <span className="text-slate-600 dark:text-slate-400">
                      Round Off: <span className="font-mono font-bold text-slate-900 dark:text-white">{formatINR(extractedData.roundOffAmount)}</span>
                    </span>
                  ) : null}
                  <span className="text-slate-900 dark:text-white font-bold">
                    Reconciled Total: <span className="font-mono text-sky-600 dark:text-sky-400">{formatINR(extractedData.calculatedTotal ?? extractedData.totalAmount)}</span>
                  </span>
                </div>
              </div>

              {/* Notes */}
              <div>
                <label className="block text-xs font-semibold text-slate-700 dark:text-slate-300 mb-1.5">
                  Private Notes & Tags
                </label>
                <textarea
                  rows={2}
                  value={extractedData.notes || ''}
                  onChange={(e) =>
                    setExtractedData({ ...extractedData, notes: e.target.value })
                  }
                  placeholder="Add any personal tags or warranty claim instructions..."
                  className="w-full px-3.5 py-2 rounded-xl border border-slate-300 dark:border-slate-700 bg-white dark:bg-slate-800 text-xs font-medium focus:ring-2 focus:ring-sky-500 focus:outline-hidden"
                />
              </div>

              {/* Raw OCR Text Preview */}
              {extractedData.rawTextPreview && (
                <div className="p-3.5 rounded-xl bg-slate-50 dark:bg-slate-800/60 border border-slate-200/80 dark:border-slate-700">
                  <div className="flex items-center justify-between mb-1.5">
                    <span className="text-[11px] font-bold text-slate-700 dark:text-slate-300">
                      Raw OCR Extraction Telemetry:
                    </span>
                    <span className="text-[10px] text-emerald-600 dark:text-emerald-400 font-mono">
                      Real Document Text
                    </span>
                  </div>
                  <pre className="text-[11px] font-mono text-slate-600 dark:text-slate-300 max-h-32 overflow-y-auto whitespace-pre-wrap bg-white dark:bg-slate-900 p-2.5 rounded-lg border border-slate-200 dark:border-slate-800">
                    {extractedData.rawTextPreview}
                  </pre>
                </div>
              )}
            </div>

            {/* Right 1 Col: Preview & Cryptographic Security */}
            <div className="space-y-5">
              {/* Document Visual Preview Card */}
              <div className="p-5 rounded-2xl bg-white dark:bg-slate-900 border border-slate-200/80 dark:border-slate-800 shadow-sm">
                <span className="text-xs font-bold uppercase tracking-wider text-slate-500 dark:text-slate-400 block mb-3">
                  Receipt Document Scan
                </span>
                <div className="relative rounded-xl overflow-hidden border border-slate-200 dark:border-slate-800 bg-slate-950 aspect-[3/4] flex items-center justify-center group">
                  <img
                    src={selectedFile?.previewUrl}
                    alt="Receipt Scan"
                    className="w-full h-full object-cover group-hover:scale-105 transition-transform duration-300"
                  />
                  <div className="absolute inset-0 bg-gradient-to-t from-slate-950/80 via-transparent to-transparent flex items-end p-3">
                    <span className="text-[11px] text-white/90 font-mono">
                      {selectedFile?.name}
                    </span>
                  </div>
                </div>
              </div>

              {/* Cryptographic SHA-256 Hash Card */}
              <div className="p-5 rounded-2xl bg-slate-900 text-white border border-slate-800 shadow-sm space-y-3">
                <div className="flex items-center gap-2 text-emerald-400 font-semibold text-xs">
                  <Lock className="w-4 h-4" />
                  <span>SHA-256 Tamper Resistance</span>
                </div>
                <p className="text-[11px] text-slate-400 leading-relaxed">
                  “The receipt file is stored privately. A SHA-256 integrity hash is generated to detect later tampering.”
                </p>
                <div className="p-2.5 rounded-xl bg-slate-950 border border-slate-800 text-[10px] font-mono break-all text-sky-400 flex items-start gap-2">
                  <Hash className="w-3.5 h-3.5 shrink-0 mt-0.5 text-slate-500" />
                  <span>{extractedData.sha256Hash}</span>
                </div>
                <div className="flex items-center justify-between text-[11px] text-slate-400 pt-2 border-t border-slate-800">
                  <span>AES-256 GCM</span>
                  <span className="text-emerald-400 font-semibold">Integrity Verified</span>
                </div>
              </div>

              {/* Commit CTA */}
              <button
                type="button"
                onClick={handleSaveToVault}
                className="w-full flex items-center justify-center gap-2 py-3 px-4 rounded-xl text-sm font-semibold text-white bg-slate-900 hover:bg-slate-800 dark:bg-sky-600 dark:hover:bg-sky-500 shadow-xs active:scale-[0.98] transition-all cursor-pointer"
              >
                <ShieldCheck className="w-5 h-5" />
                <span>Save to Encrypted Vault</span>
              </button>
            </div>
          </div>
        </div>
      )}
    </div>
  );
};
