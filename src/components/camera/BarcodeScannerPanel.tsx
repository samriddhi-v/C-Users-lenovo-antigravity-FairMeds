import React, { useCallback, useEffect, useRef, useState } from 'react';
import { BrowserMultiFormatReader, type IScannerControls } from '@zxing/browser';
import { BarcodeFormat, DecodeHintType } from '@zxing/library';
import {
  AlertTriangle,
  Barcode,
  Keyboard,
  Loader2,
  RefreshCw,
  SwitchCamera,
  X,
} from 'lucide-react';
import { useCameraStream } from '../../hooks/useCameraStream';
import type { Language } from '../../types/fairmeds';

export interface DecodedBarcodeEvent {
  rawText: string;
  formatName: string;
}

export interface BarcodeScannerPanelProps {
  /** Whether the scanner dialog is open. Camera permission is requested only when opened. */
  isOpen: boolean;
  lang?: Language;
  /** Fired exactly once per scan session immediately after stopping the camera stream. */
  onDetected: (event: DecodedBarcodeEvent) => void;
  /** Fired when user closes or cancels scanning. Stops camera tracks first. */
  onClose: () => void;
  /** Optional shortcut to focus the manual barcode input instead of using the camera. */
  onUseManualEntry?: () => void;
}

function mapZxingFormatLabel(format: BarcodeFormat | undefined): string {
  switch (format) {
    case BarcodeFormat.EAN_13:
      return 'EAN-13';
    case BarcodeFormat.EAN_8:
      return 'EAN-8';
    case BarcodeFormat.UPC_A:
      return 'UPC-A';
    case BarcodeFormat.CODE_128:
      return 'CODE-128';
    default:
      return 'UNKNOWN';
  }
}

/**
 * Real browser-based barcode scanner built on the shared `useCameraStream` hook
 * and `@zxing/browser` (`BrowserMultiFormatReader`).
 *
 * Guarantees:
 * - Requests camera access only when opened by the user.
 * - Prefers rear camera on mobile devices and supports switching cameras.
 * - Prioritizes EAN-13 medicine barcodes (also supports EAN-8, UPC-A, and Code-128).
 * - Uses a synchronous scan-lock ref so duplicate scans never fire in one session.
 * - Stops both the ZXing decode loop and all MediaStream tracks immediately after
 *   a scan succeeds, on cancel, or on unmount.
 */
export const BarcodeScannerPanel: React.FC<BarcodeScannerPanelProps> = ({
  isOpen,
  lang = 'en',
  onDetected,
  onClose,
  onUseManualEntry,
}) => {
  const hi = lang === 'hi';
  const camera = useCameraStream({
    lang,
    preferredFacingMode: 'environment',
    idealWidth: 1280,
    idealHeight: 720,
  });

  const controlsRef = useRef<IScannerControls | null>(null);
  const scanLockedRef = useRef(false);
  const [decoderError, setDecoderError] = useState<string | null>(null);
  const [isDecoding, setIsDecoding] = useState(false);

  const stopDecoder = useCallback(() => {
    const active = controlsRef.current;
    controlsRef.current = null;
    if (active) {
      try {
        active.stop();
      } catch {
        // Ignore teardown errors if the loop already stopped.
      }
    }
    setIsDecoding(false);
  }, []);

  const stopAll = useCallback(() => {
    scanLockedRef.current = true;
    stopDecoder();
    camera.stopCamera();
  }, [camera, stopDecoder]);

  const handleClose = useCallback(() => {
    stopAll();
    setDecoderError(null);
    onClose();
  }, [onClose, stopAll]);

  const handleManualFallback = useCallback(() => {
    stopAll();
    setDecoderError(null);
    onClose();
    onUseManualEntry?.();
  }, [onClose, onUseManualEntry, stopAll]);

  // Open camera only when user opens the scanner dialog.
  useEffect(() => {
    if (!isOpen) {
      stopAll();
      setDecoderError(null);
      return;
    }
    scanLockedRef.current = false;
    setDecoderError(null);
    void camera.startCamera();
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Attach ZXing MultiFormat reader whenever a live MediaStream is active.
  useEffect(() => {
    if (!isOpen || camera.status !== 'active') {
      stopDecoder();
      return;
    }
    const stream = camera.streamRef.current;
    const videoEl = camera.videoRef.current;
    if (!stream || !videoEl || scanLockedRef.current) return;

    let cancelled = false;
    setDecoderError(null);
    setIsDecoding(true);

    const hints = new Map<DecodeHintType, unknown>();
    // EAN-13 first (standard retail medicine pack barcode), with secondary fallback formats.
    hints.set(DecodeHintType.POSSIBLE_FORMATS, [
      BarcodeFormat.EAN_13,
      BarcodeFormat.EAN_8,
      BarcodeFormat.UPC_A,
      BarcodeFormat.CODE_128,
    ]);
    hints.set(DecodeHintType.TRY_HARDER, true);

    const reader = new BrowserMultiFormatReader(hints, {
      delayBetweenScanAttempts: 160,
      delayBetweenScanSuccess: 1500,
    });

    reader
      .decodeFromStream(stream, videoEl, (result) => {
        if (cancelled || scanLockedRef.current || !result) return;
        const text = result.getText()?.trim();
        if (!text) return;

        // Lock synchronously so subsequent frames in the same tick cannot duplicate.
        scanLockedRef.current = true;
        const formatName = mapZxingFormatLabel(result.getBarcodeFormat());
        stopDecoder();
        camera.stopCamera();
        onDetected({ rawText: text, formatName });
      })
      .then((controls) => {
        if (cancelled || scanLockedRef.current) {
          try {
            controls.stop();
          } catch {
            // Ignore cleanup error.
          }
          return;
        }
        controlsRef.current = controls;
      })
      .catch(() => {
        if (cancelled || scanLockedRef.current) return;
        setIsDecoding(false);
        setDecoderError(
          hi
            ? 'बारकोड डिकोडर शुरू नहीं हो सका। कृपया मैन्युअल बारकोड दर्ज करें।'
            : 'The barcode decoder could not start on this browser. Please enter the barcode manually.'
        );
      });

    return () => {
      cancelled = true;
      stopDecoder();
    };
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen, camera.status, camera.streamVersion]);

  // Escape key closes and immediately releases hardware tracks.
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') handleClose();
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [handleClose, isOpen]);

  // Extra safety cleanup on unmount.
  useEffect(() => {
    return () => {
      scanLockedRef.current = true;
      if (controlsRef.current) {
        try {
          controlsRef.current.stop();
        } catch {
          // Ignore unmount teardown errors.
        }
        controlsRef.current = null;
      }
    };
  }, []);

  if (!isOpen) return null;

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={hi ? 'बारकोड स्कैनर' : 'Barcode Scanner'}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/70 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-xl rounded-2xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--fm-border)] bg-[var(--fm-surface-2)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-semibold font-display text-[var(--fm-heading)] flex items-center gap-2">
              <Barcode className="w-4 h-4 text-[var(--fm-accent)] shrink-0" />
              <span>{hi ? 'दवा बारकोड स्कैन करें' : 'Scan medicine barcode'}</span>
            </h3>
            <p className="text-xs text-[var(--fm-muted)] mt-0.5 leading-relaxed">
              {hi
                ? 'EAN-13 बारकोड (या EAN-8 / UPC-A / Code-128) को फ़्रेम के भीतर स्थिर रखें। स्कैन होते ही कैमरा अपने-आप बंद हो जाएगा।'
                : 'Align an EAN-13 barcode (also supports EAN-8, UPC-A, and Code-128) inside the frame. The camera stops automatically once decoded.'}
            </p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label={hi ? 'स्कैनर बंद करें' : 'Close scanner'}
            className="fm-focus p-2 rounded-lg border border-[var(--fm-border)] bg-[var(--fm-surface)] hover:bg-[var(--fm-hover)] text-[var(--fm-text)] shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Camera Viewport */}
        <div className="relative bg-[#07191f] aspect-[4/3] sm:aspect-[16/10] w-full overflow-hidden flex items-center justify-center">
          <video
            ref={camera.videoRef}
            autoPlay
            playsInline
            muted
            aria-label={hi ? 'बारकोड स्कैनर कैमरा प्रीव्यू' : 'Barcode scanner camera preview'}
            className={`w-full h-full object-cover transition-opacity duration-200 ${
              camera.status === 'active' ? 'opacity-100' : 'opacity-0'
            }`}
          />

          {/* Compact EAN-13 reticle overlay */}
          {camera.status === 'active' && (
            <div
              aria-hidden="true"
              className="pointer-events-none absolute inset-0 flex flex-col items-center justify-center px-6"
            >
              <div className="relative w-full max-w-[300px] h-28 sm:h-32 rounded-xl border border-[var(--fm-brass-bg)]/70 shadow-[0_0_0_9999px_rgba(7,25,31,0.38)]">
                <div className="absolute -top-px -left-px w-5 h-5 border-t-2 border-l-2 border-[var(--fm-brass-bg)] rounded-tl-xl" />
                <div className="absolute -top-px -right-px w-5 h-5 border-t-2 border-r-2 border-[var(--fm-brass-bg)] rounded-tr-xl" />
                <div className="absolute -bottom-px -left-px w-5 h-5 border-b-2 border-l-2 border-[var(--fm-brass-bg)] rounded-bl-xl" />
                <div className="absolute -bottom-px -right-px w-5 h-5 border-b-2 border-r-2 border-[var(--fm-brass-bg)] rounded-br-xl" />
                <div className="absolute left-3 right-3 top-1/2 -translate-y-1/2 h-px bg-[var(--fm-brass-bg)]/85" />
              </div>
              <p className="relative z-10 mt-3 text-[11px] font-medium tracking-wide text-[#f4faf9]/90">
                {isDecoding
                  ? hi
                    ? 'बारकोड खोजा जा रहा है…'
                    : 'Looking for EAN-13 barcode…'
                  : hi
                  ? 'बारकोड फ़्रेम में रखें'
                  : 'Center barcode in frame'}
              </p>
            </div>
          )}

          {camera.status === 'requesting' && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center text-[#f4faf9]">
              <Loader2 className="w-7 h-7 animate-spin text-[var(--fm-brass-bg)]" />
              <div className="space-y-1">
                <p className="text-sm font-semibold">
                  {hi ? 'कैमरा शुरू हो रहा है…' : 'Starting camera…'}
                </p>
                <p className="text-xs text-[#cbe0e4] max-w-sm">
                  {hi
                    ? 'ब्राउज़र पॉपअप में कैमरा एक्सेस की अनुमति दें।'
                    : 'Allow camera permission when prompted by your browser to scan barcodes.'}
                </p>
              </div>
            </div>
          )}

          {camera.status === 'error' && camera.error && (
            <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center text-[#f4faf9]">
              <div className="w-11 h-11 rounded-full bg-white/10 border border-[var(--fm-brass-bg)]/50 flex items-center justify-center">
                <AlertTriangle className="w-5 h-5 text-[var(--fm-brass-bg)]" />
              </div>
              <div className="space-y-1 max-w-md">
                <p className="text-sm font-semibold">{camera.error.title}</p>
                <p className="text-xs text-[#cbe0e4] leading-relaxed">{camera.error.message}</p>
              </div>
              <div className="flex flex-wrap items-center justify-center gap-2 pt-1">
                <button
                  type="button"
                  onClick={() => {
                    scanLockedRef.current = false;
                    void camera.startCamera();
                  }}
                  className="fm-focus min-h-[40px] px-4 py-2 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <RefreshCw className="w-3.5 h-3.5" />
                  <span>{hi ? 'पुनः प्रयास करें' : 'Try again'}</span>
                </button>
                {onUseManualEntry && (
                  <button
                    type="button"
                    onClick={handleManualFallback}
                    className="fm-focus min-h-[40px] px-4 py-2 rounded-lg bg-[var(--fm-brass-bg)] hover:bg-[var(--fm-brass-hover)] text-xs font-semibold text-[var(--fm-brass-fg)] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Keyboard className="w-3.5 h-3.5" />
                    <span>{hi ? 'मैन्युअल दर्ज करें' : 'Enter manually'}</span>
                  </button>
                )}
              </div>
            </div>
          )}
        </div>

        {decoderError && (
          <div className="px-4 sm:px-5 py-2.5 border-t border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] text-xs font-medium text-[var(--fm-danger-fg)] flex items-center gap-2">
            <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
            <span>{decoderError}</span>
          </div>
        )}

        {/* Footer Controls */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-[var(--fm-border)] bg-[var(--fm-surface)] flex flex-wrap items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            {onUseManualEntry && (
              <button
                type="button"
                onClick={handleManualFallback}
                className="fm-focus min-h-[42px] px-3.5 py-2 rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)] hover:bg-[var(--fm-hover)] text-xs font-medium text-[var(--fm-text)] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <Keyboard className="w-3.5 h-3.5 text-[var(--fm-accent)]" />
                <span>{hi ? 'मैन्युअल बारकोड' : 'Enter manually'}</span>
              </button>
            )}
            {camera.status === 'active' && camera.canSwitchCamera && (
              <button
                type="button"
                onClick={() => void camera.switchCamera()}
                aria-label={hi ? 'कैमरा बदलें' : 'Switch camera'}
                className="fm-focus min-h-[42px] px-3.5 py-2 rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] hover:bg-[var(--fm-hover)] text-xs font-medium text-[var(--fm-text)] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <SwitchCamera className="w-4 h-4 text-[var(--fm-accent)]" />
                <span>{hi ? 'कैमरा बदलें' : 'Switch camera'}</span>
              </button>
            )}
          </div>

          <button
            type="button"
            onClick={handleClose}
            className="fm-focus min-h-[42px] px-4 py-2 rounded-xl border border-[var(--fm-border)] hover:bg-[var(--fm-hover)] text-xs font-semibold text-[var(--fm-text-soft)] cursor-pointer ml-auto"
          >
            {hi ? 'रद्द करें' : 'Cancel'}
          </button>
        </div>
      </div>
    </div>
  );
};
