import React, { useEffect, useRef, useState } from 'react';
import { Volume2, VolumeX } from 'lucide-react';
import { speakMitraReply, stopMitraSpeech } from '../lib/mitraLanguage';

interface MitraSpeakButtonProps {
  text: string;
  langCode?: string;
  className?: string;
}

export const MitraSpeakButton: React.FC<MitraSpeakButtonProps> = ({
  text,
  langCode,
  className = '',
}) => {
  const [speaking, setSpeaking] = useState(false);
  const [notice, setNotice] = useState<string | null>(null);
  const speakingRef = useRef(false);

  useEffect(() => {
    speakingRef.current = speaking;
  }, [speaking]);

  useEffect(() => {
    setNotice(null);
  }, [text, langCode]);

  useEffect(() => {
    if (typeof window !== 'undefined' && 'speechSynthesis' in window) {
      const synth = window.speechSynthesis;
      const warmVoices = () => {
        try {
          synth.getVoices();
        } catch {
          // ignore browser voice query errors
        }
      };
      warmVoices();
      synth.addEventListener?.('voiceschanged', warmVoices);
      return () => {
        synth.removeEventListener?.('voiceschanged', warmVoices);
        if (speakingRef.current) stopMitraSpeech();
      };
    }
    return () => {
      if (speakingRef.current) stopMitraSpeech();
    };
  }, []);

  const supported = typeof window !== 'undefined' && 'speechSynthesis' in window;
  if (!supported) return null;

  const handleToggle = () => {
    setNotice(null);
    if (speaking) {
      stopMitraSpeech();
      setSpeaking(false);
      return;
    }

    const res = speakMitraReply(text, langCode, () => setSpeaking(false));
    if (res.started) {
      setSpeaking(true);
    } else if (res.error) {
      setNotice(res.error);
      setSpeaking(false);
    }
  };

  return (
    <span className={`inline-flex items-center gap-1.5 flex-wrap ${className}`}>
      <button
        type="button"
        onClick={handleToggle}
        aria-pressed={speaking}
        title={speaking ? 'Stop reading aloud' : 'Read aloud (browser voice)'}
        aria-label={speaking ? 'Stop reading aloud' : 'Read aloud'}
        className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--fm-muted)] hover:text-[var(--fm-accent)] transition-colors cursor-pointer rounded focus-visible:outline-none focus-visible:ring-2 focus-visible:ring-[var(--fm-focus-ring)]"
      >
        {speaking ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
        <span>{speaking ? 'Stop' : 'Listen'}</span>
      </button>
      {notice && (
        <span
          role="status"
          aria-live="polite"
          className="text-[10px] text-[var(--fm-warn)] leading-tight"
        >
          {notice}
        </span>
      )}
    </span>
  );
};
