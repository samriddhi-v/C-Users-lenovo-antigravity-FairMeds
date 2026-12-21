import React, { useEffect, useState } from 'react';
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

  useEffect(() => {
    return () => {
      if (speaking) stopMitraSpeech();
    };
  }, [speaking]);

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
        title={speaking ? 'Stop reading aloud' : 'Read aloud (browser voice)'}
        aria-label={speaking ? 'Stop reading aloud' : 'Read aloud'}
        className="inline-flex items-center gap-1 text-[11px] font-medium text-[var(--fm-muted)] hover:text-[var(--fm-accent)] transition-colors cursor-pointer"
      >
        {speaking ? <VolumeX className="w-3.5 h-3.5" /> : <Volume2 className="w-3.5 h-3.5" />}
        <span>{speaking ? 'Stop' : 'Listen'}</span>
      </button>
      {notice && (
        <span className="text-[10px] text-[var(--fm-warn)] leading-tight">{notice}</span>
      )}
    </span>
  );
};
