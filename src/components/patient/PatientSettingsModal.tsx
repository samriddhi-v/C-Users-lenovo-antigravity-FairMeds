import React, { useEffect, useState } from 'react';
import { BellOff, LogIn, LogOut, RotateCcw, X } from 'lucide-react';
import {
  AppearanceSettingsSection,
  LanguageSettingsSection,
  SettingCard,
  SettingsTabBar,
} from '../settings/SettingsPrimitives';
import type { FontScale, SettingsCategory, ThemeMode } from '../../types/account';
import type { Language } from '../../types/fairmeds';

interface PatientSettingsModalProps {
  open: boolean;
  initialTab?: SettingsCategory;
  lang: Language;
  themeMode: ThemeMode;
  fontScale: FontScale;
  reduceMotion?: boolean;
  signedInLabel: string | null;
  isPreviewMode?: boolean;
  onClose: () => void;
  onChangeLang: (next: Language) => void;
  onChangeTheme: (next: ThemeMode) => void;
  onChangeFontScale: (next: FontScale) => void;
  onChangeReduceMotion?: (next: boolean) => void;
  onSignIn: () => void;
  onSignOut: () => void;
  onRequestResetDemo?: () => void;
}

export const PatientSettingsModal: React.FC<PatientSettingsModalProps> = ({
  open,
  initialTab = 'appearance',
  lang,
  themeMode,
  fontScale,
  reduceMotion,
  signedInLabel,
  isPreviewMode = false,
  onClose,
  onChangeLang,
  onChangeTheme,
  onChangeFontScale,
  onChangeReduceMotion,
  onSignIn,
  onSignOut,
  onRequestResetDemo,
}) => {
  const hi = lang === 'hi';
  const [activeTab, setActiveTab] = useState<SettingsCategory>(initialTab);

  useEffect(() => {
    if (open) setActiveTab(initialTab);
  }, [open, initialTab]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  return (
    <div
      className="fixed inset-0 z-[60] bg-[var(--fm-overlay)] flex items-center justify-center p-3 sm:p-5"
      role="dialog"
      aria-modal="true"
      aria-label={hi ? 'मरीज़ पोर्टल सेटिंग्स' : 'Patient settings'}
      onClick={(e) => {
        if (e.target === e.currentTarget) onClose();
      }}
    >
      <div
        style={{ boxShadow: 'var(--fm-shadow-modal)' }}
        className="w-full max-w-2xl max-h-[88vh] flex flex-col rounded-2xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface-elevated)] overflow-hidden fm-modal-in"
      >
        <div className="px-5 py-4 bg-[var(--fm-sidebar-bg)] border-b border-[var(--fm-border)] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[var(--fm-heading)]">
              {hi ? 'सेटिंग्स' : 'Settings'}
            </h2>
            <p className="text-xs text-[var(--fm-muted)] truncate">
              {hi ? 'मरीज़ खोज पोर्टल प्राथमिकताएँ' : 'Patient discovery preferences'}
            </p>
          </div>
          <button
            type="button"
            onClick={onClose}
            aria-label={hi ? 'सेटिंग्स बंद करें' : 'Close settings'}
            className="fm-focus min-h-[38px] min-w-[38px] rounded-lg border border-[var(--fm-border-strong)] bg-[var(--fm-surface-2)] text-[var(--fm-heading)] hover:bg-[var(--fm-hover)] flex items-center justify-center cursor-pointer"
          >
            <X className="w-4 h-4" />
          </button>
        </div>

        <div className="flex-1 overflow-y-auto p-5 space-y-5">
          <SettingsTabBar active={activeTab} onChange={setActiveTab} lang={lang} />

          {activeTab === 'general' && (
            <div className="space-y-3">
              <SettingCard className="flex flex-wrap items-center justify-between gap-3">
                <div className="min-w-0">
                  <p className="text-sm font-semibold text-[var(--fm-heading)]">
                    {hi ? 'खाता सत्र' : 'Account session'}
                  </p>
                  <p className="text-xs text-[var(--fm-muted)] mt-0.5">
                    {signedInLabel
                      ? hi
                        ? `साइन इन: ${signedInLabel}`
                        : `Signed in as ${signedInLabel}`
                      : hi
                      ? 'मरीज़ खोज के लिए साइन इन वैकल्पिक है।'
                      : 'Sign-in is optional to search nearby medicine availability.'}
                  </p>
                </div>
                {signedInLabel ? (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onSignOut();
                    }}
                    className="fm-btn-secondary min-h-[38px] px-3.5 rounded-lg text-xs font-medium text-[var(--fm-danger-fg)] inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogOut className="w-3.5 h-3.5" />
                    <span>{hi ? 'साइन आउट' : 'Sign out'}</span>
                  </button>
                ) : (
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onSignIn();
                    }}
                    className="fm-btn-primary min-h-[38px] px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <LogIn className="w-3.5 h-3.5" />
                    <span>{hi ? 'साइन इन' : 'Sign in'}</span>
                  </button>
                )}
              </SettingCard>

              {isPreviewMode && onRequestResetDemo && (
                <SettingCard className="flex flex-wrap items-center justify-between gap-3">
                  <div className="min-w-0">
                    <p className="text-sm font-semibold text-[var(--fm-heading)]">
                      {hi ? 'डेमो खोज रीसेट करें' : 'Reset demo preferences'}
                    </p>
                    <p className="text-xs text-[var(--fm-muted)] mt-0.5">
                      {hi
                        ? 'सहेजे गए खोज फ़िल्टर हटाएँ और डिफ़ॉल्ट सैंपल सूचियाँ दिखाएँ।'
                        : 'Clear saved demo search filters and restore sample listings.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      onClose();
                      onRequestResetDemo();
                    }}
                    className="fm-btn-secondary min-h-[38px] px-3.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 cursor-pointer"
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    <span>{hi ? 'रीसेट करें' : 'Reset demo'}</span>
                  </button>
                </SettingCard>
              )}
            </div>
          )}

          {activeTab === 'alerts' && (
            <SettingCard className="flex items-start gap-3">
              <span className="w-9 h-9 rounded-lg bg-[var(--fm-surface-alt)] border border-[var(--fm-border)] flex items-center justify-center shrink-0">
                <BellOff className="w-4 h-4 text-[var(--fm-muted)]" />
              </span>
              <div className="space-y-1">
                <p className="text-sm font-semibold text-[var(--fm-heading)]">
                  {hi ? 'मरीज़ सूचनाएँ अभी उपलब्ध नहीं हैं' : 'Notifications are not available for Patients yet'}
                </p>
                <p className="text-xs text-[var(--fm-muted)] leading-relaxed">
                  {hi
                    ? 'मरीज़ पोर्टल में अभी कोई सूचना फ़ीड या अलर्ट बैकएंड नहीं है। इसलिए यहाँ कोई नकली टॉगल नहीं जोड़ा गया है।'
                    : 'The Patient workspace does not currently have a notification feed or alert preference backend, so no placeholder toggles are shown here.'}
                </p>
              </div>
            </SettingCard>
          )}

          {activeTab === 'appearance' && (
            <AppearanceSettingsSection
              lang={lang}
              themeMode={themeMode}
              fontScale={fontScale}
              reduceMotion={reduceMotion}
              onChangeTheme={onChangeTheme}
              onChangeFontScale={onChangeFontScale}
              onChangeReduceMotion={onChangeReduceMotion}
            />
          )}

          {activeTab === 'language' && (
            <LanguageSettingsSection lang={lang} onChangeLang={onChangeLang} />
          )}
        </div>
      </div>
    </div>
  );
};
