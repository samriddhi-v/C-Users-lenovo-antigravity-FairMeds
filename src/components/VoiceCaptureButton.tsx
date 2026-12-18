import React, { useRef, useState } from 'react';
import { Loader2, Mic, Square } from 'lucide-react';

interface VoiceCaptureButtonProps {
  label?: string;
  compact?: boolean;
  onTranscript: (transcript: string) => void;
  onError?: (errMsg: string) => void;
  onStateChange?: (state: { recording: boolean; transcribing: boolean }) => void;
}

export const VoiceCaptureButton: React.FC<VoiceCaptureButtonProps> = ({
  label = 'Speak (Hindi / Hinglish / EN)',
  compact = false,
  onTranscript,
  onError,
  onStateChange,
}) => {
  const [recording, setRecording] = useState(false);
  const [transcribing, setTranscribing] = useState(false);
  const recorderRef = useRef<MediaRecorder | null>(null);
  const chunksRef = useRef<BlobPart[]>([]);
  const streamRef = useRef<MediaStream | null>(null);

  const updateStatus = (nextRec: boolean, nextTrans: boolean) => {
    setRecording(nextRec);
    setTranscribing(nextTrans);
    onStateChange?.({ recording: nextRec, transcribing: nextTrans });
  };

  const stopTracks = () => {
    streamRef.current?.getTracks().forEach((t) => t.stop());
    streamRef.current = null;
  };

  const handleToggle = async () => {
    if (transcribing) return;

    if (recording && recorderRef.current) {
      recorderRef.current.stop();
      updateStatus(false, transcribing);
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
        const blob = new Blob(chunksRef.current, { type: mimeType });
        if (blob.size < 200) {
          onError?.('Recording was too short. Please try speaking again.');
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

          const resp = await fetch('/api/ai/transcribe-audio', {
            method: 'POST',
            headers: { 'Content-Type': 'application/json' },
            body: JSON.stringify({ audioBase64: base64, mimeType }),
          });
          const data = await resp.json();
          if (!resp.ok || !data.transcript) {
            throw new Error(data.error || 'Could not transcribe voice recording.');
          }
          onTranscript(data.transcript);
        } catch (err) {
          onError?.(err instanceof Error ? err.message : 'Transcription failed.');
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
        'Microphone access is unavailable here. You can type or paste your Hindi/Hinglish command directly.'
      );
    }
  };

  return (
    <button
      type="button"
      onClick={handleToggle}
      disabled={transcribing}
      aria-label={label}
      className={`${
        compact ? 'min-h-[38px] px-3 py-1.5 text-xs' : 'min-h-[44px] px-4 py-2 text-sm'
      } rounded-lg border font-medium inline-flex items-center gap-2 transition-colors whitespace-nowrap ${
        recording
          ? 'bg-[#9E2A2B] text-[#FFFCF6] border-[#9E2A2B]'
          : 'bg-[#FFFCF6] hover:bg-[#EAE3D7] text-[#315B4B] border-[#CFC6B6]'
      } disabled:opacity-60`}
    >
      {transcribing ? (
        <Loader2 className="w-4 h-4 animate-spin" />
      ) : recording ? (
        <Square className="w-3.5 h-3.5 fill-current" />
      ) : (
        <Mic className="w-4 h-4" />
      )}
      <span>
        {transcribing ? 'Transcribing...' : recording ? 'Stop Recording' : label}
      </span>
    </button>
  );
};
