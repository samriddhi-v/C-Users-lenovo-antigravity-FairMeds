import React, { useCallback, useEffect, useState } from 'react';
import {
  AlertTriangle,
  Camera,
  Check,
  Loader2,
  RefreshCw,
  RotateCcw,
  SwitchCamera,
  Upload,
  X,
} from 'lucide-react';
import {
  useCameraStream,
  type CapturedPhotoResult,
} from '../../hooks/useCameraStream';
import type { Language } from '../../types/fairmeds';

export interface CameraCapturePanelProps {
  /** Whether the camera panel is visible. Permission is only requested when true / user retries. */
  isOpen: boolean;
  /** Accessible title (e.g., "Capture Invoice Photo"). */
  title: string;
  /** Short guidance displayed under the title. */
  subtitle: string;
  /** File name prefix for captured JPEG images. */
  filePrefix: string;
  /** Label for the optional device-file upload fallback button. */
  uploadFallbackLabel?: string;
  /** Optional privacy/local-only note shown in the preview step. */
  privacyNote?: string;
  lang?: Language;
  /** Called only after the user captures, previews, and explicitly confirms the photo. */
  onConfirmPhoto: (photo: CapturedPhotoResult) => void;
  /** Called when the user cancels/closes the panel. Stops camera tracks first. */
  onClose: () => void;
  /** Optional fallback handler to open the device file picker. */
  onUploadFallback?: () => void;
}

/**
 * Reusable live camera capture panel shared across Pharmacy invoice capture and
 * Patient prescription capture.
 *
 * Lifecycle:
 * - Requests camera permission only when opened by an explicit user action.
 * - Prefers the rear camera on mobile devices and allows switching when multiple cameras exist.
 * - Capture -> preview -> retake or confirm workflow.
 * - Releases all hardware camera tracks immediately upon capture, close, or unmount.
 */
export const CameraCapturePanel: React.FC<CameraCapturePanelProps> = ({
  isOpen,
  title,
  subtitle,
  filePrefix,
  uploadFallbackLabel,
  privacyNote,
  lang = 'en',
  onConfirmPhoto,
  onClose,
  onUploadFallback,
}) => {
  const hi = lang === 'hi';
  const camera = useCameraStream({
    lang,
    preferredFacingMode: 'environment',
    idealWidth: 1600,
    idealHeight: 1200,
  });

  const [captured, setCaptured] = useState<CapturedPhotoResult | null>(null);
  const [captureError, setCaptureError] = useState<string | null>(null);

  const handleClose = useCallback(() => {
    camera.stopCamera();
    setCaptured(null);
    setCaptureError(null);
    onClose();
  }, [camera, onClose]);

  useEffect(() => {
    if (!isOpen) {
      camera.stopCamera();
      setCaptured(null);
      setCaptureError(null);
      return;
    }
    setCaptured(null);
    setCaptureError(null);
    void camera.startCamera();
    // Intentionally keyed only on `isOpen` so permission starts strictly when user opens panel.
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isOpen]);

  // Escape key closes and immediately releases camera tracks.
  useEffect(() => {
    if (!isOpen) return;
    const onKeyDown = (event: KeyboardEvent) => {
      if (event.key === 'Escape') {
        handleClose();
      }
    };
    window.addEventListener('keydown', onKeyDown);
    return () => window.removeEventListener('keydown', onKeyDown);
  }, [isOpen, handleClose]);

  if (!isOpen) return null;

  const handleCapture = () => {
    setCaptureError(null);
    const frame = camera.captureFrame({
      filePrefix,
      maxDimension: 1600,
      quality: 0.86,
    });
    if (!frame) {
      setCaptureError(
        hi
          ? 'कैमरा फ़्रेम अभी तैयार नहीं है। एक क्षण रुकें और पुनः प्रयास करें।'
          : 'Camera preview is still warming up. Wait a moment and try capturing again.'
      );
      return;
    }
    camera.stopCamera();
    setCaptured(frame);
  };

  const handleRetake = () => {
    setCaptured(null);
    setCaptureError(null);
    void camera.startCamera(
      camera.activeDeviceId
        ? { deviceId: camera.activeDeviceId }
        : { facingMode: camera.activeFacingMode }
    );
  };

  const handleConfirm = () => {
    if (!captured) return;
    const photo = captured;
    camera.stopCamera();
    setCaptured(null);
    setCaptureError(null);
    onConfirmPhoto(photo);
  };

  const handleFallbackUpload = () => {
    camera.stopCamera();
    setCaptured(null);
    setCaptureError(null);
    onClose();
    onUploadFallback?.();
  };

  return (
    <div
      role="dialog"
      aria-modal="true"
      aria-label={title}
      className="fixed inset-0 z-50 flex items-center justify-center p-3 sm:p-5 bg-black/70 backdrop-blur-[2px]"
    >
      <div className="w-full max-w-2xl rounded-2xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] shadow-2xl overflow-hidden flex flex-col max-h-[92dvh]">
        {/* Header */}
        <div className="px-4 sm:px-5 py-3.5 border-b border-[var(--fm-border)] bg-[var(--fm-surface-2)] flex items-start justify-between gap-3">
          <div className="min-w-0">
            <h3 className="text-sm sm:text-base font-semibold font-display text-[var(--fm-heading)] flex items-center gap-2">
              <Camera className="w-4 h-4 text-[var(--fm-accent)] shrink-0" />
              <span className="truncate">{title}</span>
            </h3>
            <p className="text-xs text-[var(--fm-muted)] mt-0.5 leading-relaxed">{subtitle}</p>
          </div>
          <button
            type="button"
            onClick={handleClose}
            aria-label={hi ? 'कैमरा बंद करें' : 'Close camera'}
            className="fm-focus p-2 rounded-lg border border-[var(--fm-border)] bg-[var(--fm-surface)] hover:bg-[var(--fm-hover)] text-[var(--fm-text)] shrink-0 cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        {/* Viewport: Captured Preview OR Live Camera Feed OR Error/Loading */}
        <div className="relative bg-[#07191f] aspect-[4/3] sm:aspect-[16/10] w-full overflow-hidden flex items-center justify-center">
          {captured ? (
            <img
              src={captured.dataUrl}
              alt={hi ? 'कैप्चर की गई फ़ोटो का पूर्वावलोकन' : 'Captured photo preview'}
              className="w-full h-full object-contain bg-[#07191f]"
            />
          ) : (
            <>
              <video
                ref={camera.videoRef}
                autoPlay
                playsInline
                muted
                aria-label={hi ? 'लाइव कैमरा प्रीव्यू' : 'Live camera preview'}
                className={`w-full h-full object-cover transition-opacity duration-200 ${
                  camera.status === 'active' ? 'opacity-100' : 'opacity-0'
                }`}
              />

              {/* Subtle document framing corners while camera is active */}
              {camera.status === 'active' && (
                <div
                  aria-hidden="true"
                  className="pointer-events-none absolute inset-5 sm:inset-8 rounded-xl border border-[var(--fm-brass-bg)]/55"
                >
                  <div className="absolute -top-px -left-px w-6 h-6 border-t-2 border-l-2 border-[var(--fm-brass-bg)] rounded-tl-xl" />
                  <div className="absolute -top-px -right-px w-6 h-6 border-t-2 border-r-2 border-[var(--fm-brass-bg)] rounded-tr-xl" />
                  <div className="absolute -bottom-px -left-px w-6 h-6 border-b-2 border-l-2 border-[var(--fm-brass-bg)] rounded-bl-xl" />
                  <div className="absolute -bottom-px -right-px w-6 h-6 border-b-2 border-r-2 border-[var(--fm-brass-bg)] rounded-br-xl" />
                </div>
              )}

              {camera.status === 'requesting' && (
                <div className="absolute inset-0 flex flex-col items-center justify-center gap-3 px-6 text-center text-[#f4faf9]">
                  <Loader2 className="w-7 h-7 animate-spin text-[var(--fm-brass-bg)]" />
                  <div className="space-y-1">
                    <p className="text-sm font-semibold">
                      {hi ? 'कैमरा अनुमति की प्रतीक्षा…' : 'Starting camera…'}
                    </p>
                    <p className="text-xs text-[#cbe0e4] max-w-sm">
                      {hi
                        ? 'कृपया ब्राउज़र के पॉपअप में कैमरा एक्सेस की अनुमति दें।'
                        : 'If prompted by your browser, allow camera access to take a photo.'}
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
                      onClick={() => void camera.startCamera()}
                      className="fm-focus min-h-[40px] px-4 py-2 rounded-lg bg-white/15 hover:bg-white/25 text-xs font-semibold text-white inline-flex items-center gap-1.5 cursor-pointer"
                    >
                      <RefreshCw className="w-3.5 h-3.5" />
                      <span>{hi ? 'पुनः प्रयास करें' : 'Try again'}</span>
                    </button>
                    {onUploadFallback && (
                      <button
                        type="button"
                        onClick={handleFallbackUpload}
                        className="fm-focus min-h-[40px] px-4 py-2 rounded-lg bg-[var(--fm-brass-bg)] hover:bg-[var(--fm-brass-hover)] text-xs font-semibold text-[var(--fm-brass-fg)] inline-flex items-center gap-1.5 cursor-pointer"
                      >
                        <Upload className="w-3.5 h-3.5" />
                        <span>
                          {uploadFallbackLabel || (hi ? 'डिवाइस से चुनें' : 'Upload from device')}
                        </span>
                      </button>
                    )}
                  </div>
                </div>
              )}
            </>
          )}
        </div>

        {/* Status / Capture Error / Privacy Notice */}
        {(captureError || privacyNote) && (
          <div className="px-4 sm:px-5 py-2.5 border-t border-[var(--fm-border-soft)] bg-[var(--fm-surface-2)] text-xs space-y-1">
            {captureError && (
              <p className="font-medium text-[var(--fm-danger-fg)] flex items-center gap-1.5">
                <AlertTriangle className="w-3.5 h-3.5 shrink-0" />
                <span>{captureError}</span>
              </p>
            )}
            {privacyNote && (
              <p className="text-[var(--fm-muted)] leading-relaxed">{privacyNote}</p>
            )}
          </div>
        )}

        {/* Controls Footer */}
        <div className="px-4 sm:px-5 py-3.5 border-t border-[var(--fm-border)] bg-[var(--fm-surface)] flex flex-wrap items-center justify-between gap-2.5">
          {captured ? (
            <>
              <button
                type="button"
                onClick={handleRetake}
                className="fm-focus min-h-[42px] px-4 py-2 rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)] hover:bg-[var(--fm-hover)] text-xs font-semibold text-[var(--fm-text)] inline-flex items-center gap-1.5 cursor-pointer"
              >
                <RotateCcw className="w-4 h-4" />
                <span>{hi ? 'दोबारा लें' : 'Retake photo'}</span>
              </button>
              <div className="flex items-center gap-2">
                <button
                  type="button"
                  onClick={handleClose}
                  className="fm-focus min-h-[42px] px-3.5 py-2 rounded-xl border border-[var(--fm-border)] hover:bg-[var(--fm-hover)] text-xs font-medium text-[var(--fm-text-soft)] cursor-pointer"
                >
                  {hi ? 'रद्द करें' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={handleConfirm}
                  className="fm-focus fm-btn-primary min-h-[42px] px-5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 cursor-pointer"
                >
                  <Check className="w-4 h-4" />
                  <span>{hi ? 'इस फ़ोटो का उपयोग करें' : 'Use this photo'}</span>
                </button>
              </div>
            </>
          ) : (
            <>
              <div className="flex flex-wrap items-center gap-2">
                {onUploadFallback && (
                  <button
                    type="button"
                    onClick={handleFallbackUpload}
                    className="fm-focus min-h-[42px] px-3.5 py-2 rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)] hover:bg-[var(--fm-hover)] text-xs font-medium text-[var(--fm-text)] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <Upload className="w-3.5 h-3.5 text-[var(--fm-accent)]" />
                    <span>
                      {uploadFallbackLabel || (hi ? 'डिवाइस से चुनें' : 'Upload file instead')}
                    </span>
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

              <div className="flex items-center gap-2 ml-auto">
                <button
                  type="button"
                  onClick={handleClose}
                  className="fm-focus min-h-[42px] px-3.5 py-2 rounded-xl border border-[var(--fm-border)] hover:bg-[var(--fm-hover)] text-xs font-medium text-[var(--fm-text-soft)] cursor-pointer"
                >
                  {hi ? 'रद्द करें' : 'Cancel'}
                </button>
                <button
                  type="button"
                  onClick={handleCapture}
                  disabled={camera.status !== 'active'}
                  className="fm-focus fm-btn-primary min-h-[42px] px-5 py-2 rounded-xl text-xs font-semibold inline-flex items-center gap-1.5 disabled:opacity-45 cursor-pointer disabled:cursor-not-allowed"
                >
                  <Camera className="w-4 h-4" />
                  <span>{hi ? 'फ़ोटो खींचें' : 'Capture photo'}</span>
                </button>
              </div>
            </>
          )}
        </div>
      </div>
    </div>
  );
};
