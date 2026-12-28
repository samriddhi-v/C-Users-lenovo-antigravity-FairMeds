import { useCallback, useEffect, useRef, useState } from 'react';
import type { Language } from '../types/fairmeds';

export type CameraStatus =
  | 'idle'
  | 'requesting'
  | 'active'
  | 'error'
  | 'stopped';

export type CameraErrorKind =
  | 'permission_denied'
  | 'not_found'
  | 'not_readable'
  | 'overconstrained'
  | 'insecure_context'
  | 'unsupported'
  | 'unknown';

export interface CameraErrorInfo {
  kind: CameraErrorKind;
  title: string;
  message: string;
}

export interface CameraDeviceOption {
  deviceId: string;
  label: string;
  facingHint: 'environment' | 'user' | 'unknown';
}

export interface CapturedPhotoResult {
  dataUrl: string;
  base64: string;
  mimeType: 'image/jpeg';
  fileName: string;
  width: number;
  height: number;
  sizeBytes: number;
}

export interface UseCameraStreamOptions {
  lang?: Language;
  /** Initial facing-mode preference (defaults to rear camera on mobile). */
  preferredFacingMode?: 'environment' | 'user';
  /** Ideal video resolution for clear document/barcode capture. */
  idealWidth?: number;
  idealHeight?: number;
}

function isLocalhostHostname(hostname: string): boolean {
  return (
    hostname === 'localhost' ||
    hostname === '127.0.0.1' ||
    hostname === '::1' ||
    hostname.endsWith('.localhost')
  );
}

export function isCameraEnvironmentSupported(): {
  supported: boolean;
  reason?: 'insecure_context' | 'unsupported';
} {
  if (typeof window === 'undefined' || typeof navigator === 'undefined') {
    return { supported: false, reason: 'unsupported' };
  }
  const hostname = window.location?.hostname || '';
  const isSecure = window.isSecureContext || isLocalhostHostname(hostname);
  if (!isSecure) {
    return { supported: false, reason: 'insecure_context' };
  }
  if (!navigator.mediaDevices || typeof navigator.mediaDevices.getUserMedia !== 'function') {
    return { supported: false, reason: 'unsupported' };
  }
  return { supported: true };
}

export function classifyCameraError(err: unknown, lang: Language = 'en'): CameraErrorInfo {
  const hi = lang === 'hi';
  const name =
    err && typeof err === 'object' && 'name' in err
      ? String((err as { name?: unknown }).name || '')
      : '';
  const rawMessage =
    err instanceof Error ? err.message : typeof err === 'string' ? err : '';

  if (name === 'NotAllowedError' || name === 'PermissionDeniedError') {
    return {
      kind: 'permission_denied',
      title: hi ? 'कैमरा अनुमति अस्वीकृत' : 'Camera permission blocked',
      message: hi
        ? 'ब्राउज़र सेटिंग में इस साइट के लिए कैमरा अनुमति दें, या डिवाइस से फ़ोटो अपलोड करें।'
        : 'Camera access was denied. Allow camera permission in your browser settings, or upload a file from your device instead.',
    };
  }

  if (name === 'NotFoundError' || name === 'DevicesNotFoundError') {
    return {
      kind: 'not_found',
      title: hi ? 'कोई कैमरा नहीं मिला' : 'No camera detected',
      message: hi
        ? 'इस डिवाइस पर कोई सक्रिय कैमरा उपलब्ध नहीं है। कृपया डिवाइस से मौजूदा फ़ोटो अपलोड करें।'
        : 'No camera was found on this device. You can upload an existing photo or file from your device instead.',
    };
  }

  if (name === 'NotReadableError' || name === 'TrackStartError') {
    return {
      kind: 'not_readable',
      title: hi ? 'कैमरा अभी व्यस्त है' : 'Camera is unavailable',
      message: hi
        ? 'कैमरा किसी अन्य ऐप या टैब में उपयोग हो रहा है। उसे बंद करके पुनः प्रयास करें।'
        : 'The camera could not start because it may be in use by another app or tab. Close it and try again, or upload a file.',
    };
  }

  if (name === 'OverconstrainedError' || name === 'ConstraintNotSatisfiedError') {
    return {
      kind: 'overconstrained',
      title: hi ? 'कैमरा मोड समर्थित नहीं' : 'Requested camera not available',
      message: hi
        ? 'चुना गया कैमरा इस डिवाइस पर उपलब्ध नहीं है। दूसरा कैमरा चुनें या फ़ाइल अपलोड करें।'
        : 'The requested camera is not available on this device. Try switching cameras or uploading a file.',
    };
  }

  if (name === 'InsecureContextError') {
    return {
      kind: 'insecure_context',
      title: hi ? 'सुरक्षित HTTPS कनेक्शन आवश्यक' : 'HTTPS required for camera',
      message: hi
        ? 'कैमरा केवल HTTPS या localhost पर काम करता है। अभी के लिए फ़ाइल अपलोड का उपयोग करें।'
        : 'Browser camera access requires HTTPS or localhost. Please upload a file from your device instead.',
    };
  }

  if (name === 'UnsupportedCameraError') {
    return {
      kind: 'unsupported',
      title: hi ? 'कैमरा समर्थित नहीं है' : 'Camera not supported',
      message: hi
        ? 'यह ब्राउज़र लाइव कैमरा कैप्चर का समर्थन नहीं करता। कृपया फ़ाइल अपलोड करें।'
        : 'This browser does not support live camera capture. Please upload an image or PDF from your device instead.',
    };
  }

  return {
    kind: 'unknown',
    title: hi ? 'कैमरा शुरू नहीं हो सका' : 'Could not start camera',
    message:
      rawMessage ||
      (hi
        ? 'कैमरा खोलते समय समस्या आई। कृपया पुनः प्रयास करें या फ़ाइल अपलोड करें।'
        : 'An unexpected error occurred while starting the camera. Please try again or upload a file.'),
  };
}

function inferFacingHint(label: string): CameraDeviceOption['facingHint'] {
  const lower = label.toLowerCase();
  if (/(back|rear|environment|world|traseira|arrière)/i.test(lower)) return 'environment';
  if (/(front|user|facetime|selfie|avant)/i.test(lower)) return 'user';
  return 'unknown';
}

function estimateBase64Bytes(base64: string): number {
  const padding = base64.endsWith('==') ? 2 : base64.endsWith('=') ? 1 : 0;
  return Math.max(0, Math.floor((base64.length * 3) / 4) - padding);
}

/**
 * Reusable browser camera stream hook for FairMeds Pharmacy and Patient workflows.
 *
 * Guarantees:
 * - Never requests camera permission on mount — only when `startCamera()` is called.
 * - Prefers the rear camera (`facingMode: { ideal: 'environment' }`) on mobile devices.
 * - Supports switching between available cameras where multiple video inputs exist.
 * - Always stops all media tracks on cancel, close, camera switch, or unmount,
 *   including aborting in-flight `getUserMedia` requests that resolve after teardown.
 * - Never persists raw camera streams or captured images to localStorage.
 */
export function useCameraStream(options: UseCameraStreamOptions = {}) {
  const {
    lang = 'en',
    preferredFacingMode = 'environment',
    idealWidth = 1280,
    idealHeight = 720,
  } = options;

  const videoRef = useRef<HTMLVideoElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const requestEpochRef = useRef(0);
  const mountedRef = useRef(true);

  const [status, setStatus] = useState<CameraStatus>('idle');
  const [error, setError] = useState<CameraErrorInfo | null>(null);
  const [cameras, setCameras] = useState<CameraDeviceOption[]>([]);
  const [activeDeviceId, setActiveDeviceId] = useState<string | null>(null);
  const [activeFacingMode, setActiveFacingMode] = useState<'environment' | 'user'>(
    preferredFacingMode
  );
  const [streamVersion, setStreamVersion] = useState(0);

  const detachAndStopTracks = useCallback((stream: MediaStream | null) => {
    if (!stream) return;
    try {
      stream.getTracks().forEach((track) => {
        try {
          track.stop();
        } catch {
          // Ignore track stop errors during teardown.
        }
      });
    } catch {
      // Ignore stream teardown errors.
    }
  }, []);

  const stopCamera = useCallback(() => {
    // Invalidate any pending getUserMedia promise so late streams stop immediately.
    requestEpochRef.current += 1;
    const current = streamRef.current;
    streamRef.current = null;
    detachAndStopTracks(current);

    if (videoRef.current) {
      try {
        videoRef.current.pause();
        videoRef.current.srcObject = null;
      } catch {
        // Ignore video element cleanup errors.
      }
    }

    if (mountedRef.current) {
      setStatus((prev) => (prev === 'idle' ? 'idle' : 'stopped'));
      setStreamVersion((v) => v + 1);
    }
  }, [detachAndStopTracks]);

  const attachStreamToVideo = useCallback(async (stream: MediaStream) => {
    const el = videoRef.current;
    if (!el) return;
    el.srcObject = stream;
    el.playsInline = true;
    el.muted = true;
    try {
      await el.play();
    } catch {
      // Some browsers resolve play() only after metadata loads; autoPlay attribute handles it.
    }
  }, []);

  const refreshCameraList = useCallback(async (currentTrack?: MediaStreamTrack) => {
    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.enumerateDevices) {
      return;
    }
    try {
      const devices = await navigator.mediaDevices.enumerateDevices();
      const videoInputs: CameraDeviceOption[] = devices
        .filter((d) => d.kind === 'videoinput')
        .map((d, idx) => ({
          deviceId: d.deviceId,
          label: d.label || `Camera ${idx + 1}`,
          facingHint: inferFacingHint(d.label || ''),
        }));
      if (!mountedRef.current) return;
      setCameras(videoInputs);

      const activeSettings = currentTrack?.getSettings?.();
      if (activeSettings?.deviceId) {
        setActiveDeviceId(activeSettings.deviceId);
      } else if (videoInputs.length > 0) {
        setActiveDeviceId((prev) => prev || videoInputs[0].deviceId);
      }
      if (activeSettings?.facingMode === 'user' || activeSettings?.facingMode === 'environment') {
        setActiveFacingMode(activeSettings.facingMode);
      }
    } catch {
      // Non-fatal: camera still works without device enumeration.
    }
  }, []);

  const startCamera = useCallback(
    async (opts?: { deviceId?: string; facingMode?: 'environment' | 'user' }) => {
      const envCheck = isCameraEnvironmentSupported();
      if (!envCheck.supported) {
        const fakeErr = new Error();
        fakeErr.name =
          envCheck.reason === 'insecure_context'
            ? 'InsecureContextError'
            : 'UnsupportedCameraError';
        const classified = classifyCameraError(fakeErr, lang);
        setError(classified);
        setStatus('error');
        return null;
      }

      // Stop any existing stream first and bump epoch to race-proof async opens.
      if (streamRef.current) {
        detachAndStopTracks(streamRef.current);
        streamRef.current = null;
      }
      const epoch = ++requestEpochRef.current;

      setError(null);
      setStatus('requesting');

      const targetFacing = opts?.facingMode ?? preferredFacingMode;
      const baseVideoConstraints: MediaTrackConstraints = {
        width: { ideal: idealWidth },
        height: { ideal: idealHeight },
      };

      const constraintCandidates: MediaStreamConstraints[] = opts?.deviceId
        ? [
            { video: { ...baseVideoConstraints, deviceId: { exact: opts.deviceId } }, audio: false },
            { video: true, audio: false },
          ]
        : [
            {
              video: { ...baseVideoConstraints, facingMode: { ideal: targetFacing } },
              audio: false,
            },
            { video: true, audio: false },
          ];

      let lastErr: unknown = null;
      let acquiredStream: MediaStream | null = null;

      for (const constraints of constraintCandidates) {
        try {
          acquiredStream = await navigator.mediaDevices.getUserMedia(constraints);
          break;
        } catch (err) {
          lastErr = err;
          const errName =
            err && typeof err === 'object' && 'name' in err
              ? String((err as { name?: unknown }).name || '')
              : '';
          // Never retry after user denied permission or camera is physically missing/busy.
          if (
            errName === 'NotAllowedError' ||
            errName === 'PermissionDeniedError' ||
            errName === 'NotFoundError' ||
            errName === 'DevicesNotFoundError' ||
            errName === 'NotReadableError' ||
            errName === 'TrackStartError'
          ) {
            break;
          }
        }
      }

      // User closed, cancelled, or switched cameras while permission prompt was open.
      if (!mountedRef.current || epoch !== requestEpochRef.current) {
        detachAndStopTracks(acquiredStream);
        return null;
      }

      if (!acquiredStream) {
        const classified = classifyCameraError(lastErr, lang);
        setError(classified);
        setStatus('error');
        return null;
      }

      streamRef.current = acquiredStream;
      setActiveFacingMode(targetFacing);
      await attachStreamToVideo(acquiredStream);

      const primaryTrack = acquiredStream.getVideoTracks()[0];
      await refreshCameraList(primaryTrack);

      if (!mountedRef.current || epoch !== requestEpochRef.current) {
        detachAndStopTracks(acquiredStream);
        streamRef.current = null;
        return null;
      }

      setStatus('active');
      setStreamVersion((v) => v + 1);
      return acquiredStream;
    },
    [
      attachStreamToVideo,
      detachAndStopTracks,
      idealHeight,
      idealWidth,
      lang,
      preferredFacingMode,
      refreshCameraList,
    ]
  );

  // Re-attach active stream if the <video> node mounts slightly after startCamera resolves.
  useEffect(() => {
    const stream = streamRef.current;
    const el = videoRef.current;
    if (status === 'active' && stream && el && el.srcObject !== stream) {
      void attachStreamToVideo(stream);
    }
  }, [status, streamVersion, attachStreamToVideo]);

  const switchCamera = useCallback(async () => {
    if (cameras.length >= 2) {
      const currentIdx = cameras.findIndex((c) => c.deviceId === activeDeviceId);
      const next = cameras[(currentIdx + 1) % cameras.length];
      await startCamera({ deviceId: next.deviceId });
      return;
    }
    const nextFacing = activeFacingMode === 'environment' ? 'user' : 'environment';
    await startCamera({ facingMode: nextFacing });
  }, [activeDeviceId, activeFacingMode, cameras, startCamera]);

  const captureFrame = useCallback(
    (captureOpts?: { filePrefix?: string; maxDimension?: number; quality?: number }): CapturedPhotoResult | null => {
      const video = videoRef.current;
      if (!video || !streamRef.current) return null;
      const srcWidth = video.videoWidth;
      const srcHeight = video.videoHeight;
      if (!srcWidth || !srcHeight) return null;

      const maxDim = captureOpts?.maxDimension ?? 1600;
      const quality = captureOpts?.quality ?? 0.86;
      const scale = Math.min(1, maxDim / Math.max(srcWidth, srcHeight));
      const width = Math.max(1, Math.round(srcWidth * scale));
      const height = Math.max(1, Math.round(srcHeight * scale));

      const canvas = document.createElement('canvas');
      canvas.width = width;
      canvas.height = height;
      const ctx = canvas.getContext('2d');
      if (!ctx) return null;

      ctx.drawImage(video, 0, 0, width, height);
      const dataUrl = canvas.toDataURL('image/jpeg', quality);
      const base64 = dataUrl.includes(',') ? dataUrl.split(',')[1] : dataUrl;
      const stamp = new Date().toISOString().replace(/[:.]/g, '-').slice(0, 19);
      const prefix = (captureOpts?.filePrefix || 'fairmeds-photo').replace(/[^a-z0-9-_]/gi, '-');

      return {
        dataUrl,
        base64,
        mimeType: 'image/jpeg',
        fileName: `${prefix}-${stamp}.jpg`,
        width,
        height,
        sizeBytes: estimateBase64Bytes(base64),
      };
    },
    []
  );

  // Guaranteed cleanup on unmount so hardware camera indicator always turns off.
  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      requestEpochRef.current += 1;
      detachAndStopTracks(streamRef.current);
      streamRef.current = null;
    };
  }, [detachAndStopTracks]);

  const canSwitchCamera = cameras.length >= 2;

  return {
    videoRef,
    streamRef,
    status,
    error,
    cameras,
    activeDeviceId,
    activeFacingMode,
    canSwitchCamera,
    streamVersion,
    startCamera,
    stopCamera,
    switchCamera,
    captureFrame,
  };
}
