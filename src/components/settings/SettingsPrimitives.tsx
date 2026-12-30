import React from 'react';
import { Bell, Globe, Palette, SlidersHorizontal } from 'lucide-react';
import { FontScaleControl } from '../FontScaleControl';
import { ThemeSwitcher } from '../ThemeSwitcher';
import type { FontScale, SettingsCategory, ThemeMode } from '../../types/account';
import type { Language } from '../../types/fairmeds';

export const STANDARD_SETTINGS_TABS: Array<{
  id: SettingsCategory;
  en: string;
  hi: string;
  icon: React.ComponentType<{ className?: string }>;
}> = [
  { id: 'general', en: 'General', hi: 'सामान्य', icon: SlidersHorizontal },
  { id: 'alerts', en: 'Alerts & Reminders', hi: 'अलर्ट व अनुस्मारक', icon: Bell },
  { id: 'appearance', en: 'Appearance & Accessibility', hi: 'रूप व सहजता', icon: Palette },
  { id: 'language', en: 'Language', hi: 'भाषा', icon: Globe },
];

export const SettingsTabBar: React.FC<{
  active: SettingsCategory;
  onChange: (next: SettingsCategory) => void;
  lang: Language;
}> = ({ active, onChange, lang }) => {
  const hi = lang === 'hi';
  return (
    <div
      role="tablist"
      aria-label={hi ? 'सेटिंग्स श्रेणियाँ' : 'Settings categories'}
      className="flex flex-wrap gap-1.5 border-b border-[var(--fm-border)] pb-3"
    >
      {STANDARD_SETTINGS_TABS.map((tab) => {
        const Icon = tab.icon;
        const isActive = active === tab.id;
        return (
          <button
            key={tab.id}
            type="button"
            role="tab"
            aria-selected={isActive}
            onClick={() => onChange(tab.id)}
            className={`fm-focus min-h-[38px] px-3 py-1.5 rounded-lg text-xs font-medium inline-flex items-center gap-1.5 transition-colors whitespace-nowrap cursor-pointer ${
              isActive
                ? 'bg-[var(--fm-primary-bg)] text-[var(--fm-primary-fg)]'
                : 'bg-[var(--fm-surface-alt)] text-[var(--fm-text-soft)] hover:bg-[var(--fm-hover)] hover:text-[var(--fm-heading)]'
            }`}
          >
            <Icon className="w-3.5 h-3.5 shrink-0" />
            <span>{hi ? tab.hi : tab.en}</span>
          </button>
        );
      })}
    </div>
  );
};

export const SettingCard: React.FC<{
  children: React.ReactNode;
  className?: string;
}> = ({ children, className = '' }) => (
  <div
    className={`rounded-xl border border-[var(--fm-border)] bg-[var(--fm-surface-2)] p-4 ${className}`}
  >
    {children}
  </div>
);

export const AppearanceSettingsSection: React.FC<{
  lang: Language;
  themeMode: ThemeMode;
  fontScale: FontScale;
  reduceMotion?: boolean;
  onChangeTheme: (next: ThemeMode) => void;
  onChangeFontScale: (next: FontScale) => void;
  onChangeReduceMotion?: (next: boolean) => void;
}> = ({
  lang,
  themeMode,
  fontScale,
  reduceMotion,
  onChangeTheme,
  onChangeFontScale,
  onChangeReduceMotion,
}) => {
  const hi = lang === 'hi';
  return (
    <div className="space-y-3">
      <SettingCard className="flex flex-wrap items-center justify-between gap-3">
        <div className="min-w-0">
          <p className="text-sm font-semibold text-[var(--fm-heading)]">
            {hi ? 'रंग थीम' : 'Theme'}
          </p>
          <p className="text-xs text-[var(--fm-muted)] mt-0.5">
            {hi
              ? 'लाइट, डार्क या अपने डिवाइस की सिस्टम सेटिंग चुनें।'
              : 'Choose Light, Dark, or follow your device System setting.'}
          </p>
        </div>
        <ThemeSwitcher themeMode={themeMode} onChange={onChangeTheme} lang={lang} />
      </SettingCard>

      <SettingCard className="space-y-2.5">
        <div>
          <p className="text-sm font-semibold text-[var(--fm-heading)]">
            {hi ? 'फ़ॉन्ट आकार' : 'Text size'}
          </p>
          <p className="text-xs text-[var(--fm-muted)] mt-0.5">
            {hi
              ? 'फ़ार्मेसी, मरीज़ और क्लिनिक — तीनों कार्यस्थानों पर तुरंत लागू होता है।'
              : 'Scales body text, forms, tables, navigation, and labels across all three workspaces.'}
          </p>
        </div>
        <FontScaleControl fontScale={fontScale} onChange={onChangeFontScale} lang={lang} />
      </SettingCard>

      {onChangeReduceMotion && (
        <SettingCard>
          <label className="flex items-center justify-between gap-4 cursor-pointer">
            <div className="min-w-0">
              <p className="text-sm font-semibold text-[var(--fm-heading)]">
                {hi ? 'कम एनिमेशन (Reduce Motion)' : 'Reduce Motion'}
              </p>
              <p className="text-xs text-[var(--fm-muted)] mt-0.5">
                {hi
                  ? 'संक्रमण और मित्र के एनिमेशन शांत रखें।'
                  : 'Minimize motion and keep transitions calm across FairMeds.'}
              </p>
            </div>
            <input
              type="checkbox"
              checked={Boolean(reduceMotion)}
              onChange={(e) => onChangeReduceMotion(e.target.checked)}
              className="w-4.5 h-4.5 shrink-0 cursor-pointer"
            />
          </label>
        </SettingCard>
      )}
    </div>
  );
};

export const LanguageSettingsSection: React.FC<{
  lang: Language;
  onChangeLang: (next: Language) => void;
}> = ({ lang, onChangeLang }) => {
  const hi = lang === 'hi';
  return (
    <div className="space-y-3">
      <SettingCard className="space-y-3">
        <div>
          <p className="text-sm font-semibold text-[var(--fm-heading)]">
            {hi ? 'इंटरफ़ेस भाषा' : 'Interface language'}
          </p>
          <p className="text-xs text-[var(--fm-muted)] mt-0.5">
            {hi
              ? 'मेनू, लेबल और फ़ॉर्म की भाषा चुनें।'
              : 'Choose the display language for menus, labels, and forms.'}
          </p>
        </div>

        <div className="grid grid-cols-2 gap-2 max-w-sm">
          {(
            [
              { code: 'en' as const, label: 'English', sub: 'Default interface' },
              { code: 'hi' as const, label: 'हिन्दी', sub: 'देवनागरी इंटरफ़ेस' },
            ]
          ).map((opt) => {
            const active = lang === opt.code;
            return (
              <button
                key={opt.code}
                type="button"
                onClick={() => onChangeLang(opt.code)}
                aria-pressed={active}
                className={`fm-focus min-h-[56px] px-3.5 py-2.5 rounded-lg border text-left transition-colors cursor-pointer ${
                  active
                    ? 'border-[var(--fm-primary-bg)] bg-[var(--fm-primary-bg)] text-[var(--fm-primary-fg)]'
                    : 'border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)] text-[var(--fm-text)] hover:bg-[var(--fm-hover)]'
                }`}
              >
                <span className="block text-sm font-semibold">{opt.label}</span>
                <span
                  className={`block text-[11px] mt-0.5 ${
                    active ? 'text-[var(--fm-primary-fg)]/80' : 'text-[var(--fm-muted)]'
                  }`}
                >
                  {opt.sub}
                </span>
              </button>
            );
          })}
        </div>
      </SettingCard>

      <div className="rounded-xl border border-[var(--fm-info-border)] bg-[var(--fm-info-bg)] px-4 py-3 text-xs text-[var(--fm-info-fg)] leading-relaxed">
        {hi
          ? 'नोट: पूरा FairMeds इंटरफ़ेस वर्तमान में English और हिन्दी में उपलब्ध है। मित्र सहायक अलग से English, हिन्दी और Hinglish बातचीत समझता है।'
          : 'Note: The FairMeds interface currently supports English and Hindi. The Mitra assistant separately supports English, Hindi, and Hinglish conversation.'}
      </div>
    </div>
  );
};
