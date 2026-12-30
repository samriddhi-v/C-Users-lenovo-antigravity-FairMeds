import React, { useEffect, useRef, useState } from 'react';
import { Loader2, Mic, Square } from 'lucide-react';
import { postJson } from '../lib/apiClient';
import type { Language } from '../types/fairmeds';

export interface VoiceTranscriptMeta {
  detectedLanguage?: string;
  languageLabel?: string;
  isMixedLanguage?: boolean;
}

interface VoiceCaptureButtonProps {
  label?: string;
  lang?: Language;
  compact?: boolean;
  onTranscript: (transcript: string, meta?: VoiceTranscriptMeta) => void;
  onError?: (errMsg: string) => void;
  onStateChange?: (state: { recording: boolean; transcribing: boolean }) => void;
}

export const VoiceCaptureButton: React.FC<VoiceCaptureButtonProps> = ({
  label,
  lang = 'en',
  compact = false,
  onTranscript,
  onError,
  onStateChange,
}) => {
  const hi = lang === 'hi';
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);
  const mountedRef = useRef(true);

  const defaultLabel =
    label !== undefined
      ? label
      : hi
      ? 'बोलें (अपनी भाषा में)'
      : 'Speak (Auto language)';

  const updateStatus = (nextRec: boolean, nextTrans: boolean) => {
    if (!mountedRef.current) return;
    setRecording(nextRec);
    setTranscribing(nextTrans);
    onStateChange?.({ recording: nextRec, transcribing: nextTrans });
  };

  const stopTracks = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  useEffect(() => {
    mountedRef.current = true;
    return () => {
      mountedRef.current = false;
      const rec = recorderRef.current;
      recorderRef.current = null;
      if (rec && rec.state !== 'inactive') {
        try {
          rec.onstop = null;
          rec.stop();
        } catch {
          // ignore recorder stop errors on unmount
        }
      }
      stopTracks();
    };
  }, []);

  const handleToggle = async () => {
    if (transcribing) return;

    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      updateStatus(false, transcribing);
      return;
    }

    if (typeof navigator === 'undefined' || !navigator.mediaDevices?.getUserMedia || typeof MediaRecorder === 'undefined') {
      onError?.(
        hi
          ? 'इस ब्राउज़र में वॉइस रिकॉर्डिंग उपलब्ध नहीं है। कृपया सीधे टाइप करें।'
          : 'Voice recording is unavailable in this browser. Please type your message directly.'
      );
      return;
    }

    try {
      const stream = await navigator.mediaDevices.getUserMedia({ audio: true });
      streamRef.current = stream;
      const mimeType = MediaRecorder.isTypeSupported('audio/webm')
        ? 'audio/webm'
        : MediaRecorder.isTypeSupported('audio/mp4')
        ? 'audio/mp4'
        : 'audio/ogg';
      const rec = new MediaRecorder(stream, { mimeType });
      chunksRef.current = [];

      rec.ondataavailable = (ev) => {
        if (ev.data.size > 0) chunksRef.current.push(ev.data);
      };

      rec.onstop = async () => {
        stopTracks();
        if (!mountedRef.current) return;
        const blob = new Blob(chunksRef.current, { type: mimeType });
        if (blob.size < 200) {
          onError?.(
            hi
              ? 'रिकॉर्डिंग बहुत छोटी थी। कृपया फिर से बोलें।'
              : 'Recording was too short. Please try speaking again.'
          );
          updateStatus(false, false);
          return;
        }
        updateStatus(false, true);
        try {
          const base64 = await new Promise<string>((resolve, reject) => {
            const r = new FileReader();
            r.onload = () => {
              const s = String(r.result || '');
              resolve(s.includes(',') ? s.split(',')[1] : s);
            };
            r.onerror = () => reject(new Error('Audio read failed'));
            r.readAsDataURL(blob);
          });

          const data = await postJson<{
            transcript?: string;
            detectedLanguage?: string;
            languageLabel?: string;
            isMixedLanguage?: boolean;
          }>('/api/ai/transcribe-audio', {
            audioBase64: base64,
            mimeType,
          });
          if (!mountedRef.current) return;
          if (!data.transcript) {
            throw new Error(
              hi
                ? 'आवाज़ स्पष्ट नहीं सुनी जा सकी। कृपया फिर से प्रयास करें।'
                : 'Could not transcribe voice recording clearly.'
            );
          }
          onTranscript(data.transcript, {
            detectedLanguage: data.detectedLanguage,
            languageLabel: data.languageLabel,
            isMixedLanguage: data.isMixedLanguage,
          });
        } catch (err) {
          if (!mountedRef.current) return;
          onError?.(
            err instanceof Error
              ? err.message
              : hi
              ? 'वॉइस ट्रांसक्रिप्शन अभी उपलब्ध नहीं है।'
              : 'Voice transcription is unavailable right now.'
          );
        } finally {
          updateStatus(false, false);
        }
      };

      recorderRef.current = rec;
      rec.start();
      updateStatus(true, false);
    } catch {
      stopTracks();
      updateStatus(false, false);
      onError?.(
        hi
          ? 'माइक्रोफ़ोन एक्सेस उपलब्ध नहीं है। आप अपनी पसंदीदा भाषा में सीधे टाइप कर सकते हैं।'
          : 'Microphone access is unavailable here. You can type directly in your preferred language.'
      );
    }
  };

  const buttonText = transcribing
    ? compact && defaultLabel === ''
      ? ''
      : hi
      ? 'लिखा जा रहा है…'
      : 'Transcribing…'
    : recording
    ? compact && defaultLabel === ''
      ? ''
      : hi
      ? 'रोकें'
      : 'Stop Recording'
    : defaultLabel;

  return (
    <button
      type="button"
      onClick={handleToggle}
      disabled={transcribing}
      title={
        recording
          ? hi
            ? 'रिकॉर्डिंग रोकें'
            : 'Stop recording'
          : transcribing
          ? hi
            ? 'आवाज़ पढ़ी जा रही है…'
            : 'Transcribing…'
          : hi
          ? 'अपनी पसंदीदा भाषा में बोलकर संदेश भेजें'
          : 'Speak in your preferred language'
      }
      aria-label={
        recording
          ? hi
            ? 'रिकॉर्डिंग रोकें'
            : 'Stop voice recording'
          : defaultLabel || (hi ? 'अपनी पसंदीदा भाषा में बोलें' : 'Speak message in your preferred language')
      }
      data-fm-listening={recording ? 'true' : 'false'}
      className={`${
        compact ? 'min-h-[40px] px-2.5 py-1.5 text-xs' : 'min-h-[44px] px-4 py-2 text-sm'
      } rounded-lg border font-medium inline-flex items-center justify-center gap-2 transition-colors whitespace-nowrap cursor-pointer focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fm-focus-ring)] ${
        recording
          ? 'fm-mic-listening bg-[#9E2A2B] text-[#FFFCF6] border-[#9E2A2B]'
          : 'bg-[var(--fm-surface)] hover:bg-[var(--fm-surface-2)] text-[var(--fm-accent)] border-[var(--fm-border-strong)]'
      } disabled:opacity-60`}
    >
      {transcribing ? (
        <Loader2 className="w-4 h-4 animate-spin shrink-0" />
      ) : recording ? (
        <Square className="w-3.5 h-3.5 fill-current shrink-0" />
      ) : (
        <Mic className="w-4 h-4 shrink-0" />
      )}
      {buttonText && <span>{buttonText}</span>}
    </button>
  );
};
