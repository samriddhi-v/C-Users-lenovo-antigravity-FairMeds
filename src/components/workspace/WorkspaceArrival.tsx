import React from 'react';
import { ArrowLeft, Languages } from 'lucide-react';
import type { ThemeMode } from '../../types/account';
import type { Language } from '../../types/fairmeds';
import { FairMedsLogoMark } from '../BotanicalGraphics';
import { ThemeSwitcher } from '../ThemeSwitcher';
import { ClinicWorkspaceArt, PatientWorkspaceArt } from './WorkspaceIllustrations';

interface ArrivalFrameProps {
  lang: Language;
  themeMode?: ThemeMode;
  reduceMotion?: boolean;
  kicker: string;
  title: string;
  onChangeLang: (next: Language) => void;
  onChangeTheme?: (next: ThemeMode) => void;
  onBack: () => void;
  children: React.ReactNode;
  art: React.ReactNode;
}

const ArrivalFrame: React.FC<ArrivalFrameProps> = ({
  lang,
  themeMode,
  reduceMotion = false,
  kicker,
  title,
  onChangeLang,
  onChangeTheme,
  onBack,
  children,
  art,
}) => {
  const hi = lang === 'hi';
  return (
    <div className={`min-h-screen fm-texture text-[var(--fm-text)] ${reduceMotion ? 'motion-reduce' : ''}`}>
      <header className="sticky top-0 z-30 border-b border-[var(--fm-border)] bg-[var(--fm-header)] backdrop-blur-sm">
        <div className="max-w-[960px] mx-auto px-4 sm:px-6 min-h-[64px] py-2 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="fm-focus inline-flex items-center gap-2 min-w-0"
          >
            <FairMedsLogoMark className="w-8 h-8 shrink-0" />
            <span className="font-display text-xl font-bold text-[var(--fm-heading)]">FairMeds</span>
          </button>
          <div className="flex items-center gap-2 shrink-0">
            {themeMode && onChangeTheme && (
              <ThemeSwitcher themeMode={themeMode} onChange={onChangeTheme} lang={lang} compact />
            )}
            <button
              type="button"
              onClick={() => onChangeLang(hi ? 'en' : 'hi')}
              className="fm-focus min-h-[40px] px-3 rounded-md border border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)] hover:bg-[var(--fm-hover)] text-[var(--fm-text)] text-xs font-medium inline-flex items-center gap-1.5 transition-colors"
            >
              <Languages className="w-3.5 h-3.5 text-[var(--fm-accent)]" />
              <span>{hi ? 'English' : 'हिन्दी'}</span>
            </button>
          </div>
        </div>
      </header>
      <main className="max-w-[960px] mx-auto px-4 sm:px-6 py-10">
        <button
          type="button"
          onClick={onBack}
          className="fm-focus inline-flex items-center gap-1.5 text-sm font-medium text-[var(--fm-accent)] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          {hi ? 'सभी कार्यस्थान' : 'All workspaces'}
        </button>
        <div className="mt-6 grid gap-8 lg:grid-cols-[1.2fr_0.8fr] items-start">
          <section className="fm-enter">
            <p className="text-xs font-semibold tracking-[0.16em] uppercase text-[var(--fm-accent)]">{kicker}</p>
            <h1 className="font-display text-4xl text-[var(--fm-heading)] mt-2">{title}</h1>
            <div className="mt-5 space-y-4 text-sm leading-relaxed text-[var(--fm-muted)]">{children}</div>
          </section>
          <div className="fm-enter rounded-3xl border border-[var(--fm-border)] bg-[var(--fm-surface)] p-4 shadow-[var(--fm-shadow)]">
            {art}
          </div>
        </div>
      </main>
    </div>
  );
};

interface PatientArrivalProps {
  lang: Language;
  themeMode?: ThemeMode;
  reduceMotion?: boolean;
  onChangeLang: (next: Language) => void;
  onChangeTheme?: (next: ThemeMode) => void;
  onBack: () => void;
}

export const PatientArrival: React.FC<PatientArrivalProps> = (props) => {
  const hi = props.lang === 'hi';
  return (
    <ArrivalFrame
      {...props}
      kicker={hi ? 'मरीज़' : 'Patient'}
      title={hi ? 'दवा खोज और सार्वजनिक उपलब्धता' : 'Medicine search and public availability'}
      art={<PatientWorkspaceArt reduceMotion={props.reduceMotion} className="w-full h-auto" />}
    >
      <p>
        {hi
          ? 'यह कार्यस्थान मरीज़ों के लिए है। अगली स्क्रीन दवा का नाम, नुस्खे से पढ़ा गया पाठ, और उन फार्मेसियों की सार्वजनिक पुष्टि दिखाएगी।'
          : 'This workspace is for patients. The next screen will show medicine names, text read from a prescription, and public pharmacy confirmations.'}
      </p>
      <p>
        {hi
          ? 'अभी यहाँ कोई दुकान या स्टॉक सूची नहीं है। नमूना फार्मेसियों को असली उपलब्धता नहीं माना जाता। स्थान केवल आपकी अनुमति से माँगा जाएगा।'
          : 'No stores or stock quantities are listed yet. Sample pharmacies are not treated as real availability. Location will be requested only with your permission.'}
      </p>
      <div className="rounded-2xl border border-[var(--fm-border)] bg-[var(--fm-surface)] p-4 text-[var(--fm-text)]">
        <p className="font-semibold text-[var(--fm-heading)]">
          {hi ? 'पहुँच' : 'Access'}
        </p>
        <p className="mt-1">
          {hi
            ? 'सार्वजनिक खोज के लिए साइन-इन ज़रूरी नहीं है। यह स्क्रीन आपकी पहचान की पुष्टि नहीं करती, और निजी फार्मेसी रिकॉर्ड यहाँ नहीं खुलते।'
            : 'Public search does not require sign-in. This screen does not verify your identity, and private pharmacy records do not open here.'}
        </p>
      </div>
    </ArrivalFrame>
  );
};

interface ClinicArrivalProps {
  lang: Language;
  themeMode?: ThemeMode;
  reduceMotion?: boolean;
  authReady: boolean;
  signedInLabel: string | null;
  onChangeLang: (next: Language) => void;
  onChangeTheme?: (next: ThemeMode) => void;
  onBack: () => void;
  onSignIn: () => void;
}

export const ClinicArrival: React.FC<ClinicArrivalProps> = ({
  authReady,
  signedInLabel,
  onSignIn,
  ...frame
}) => {
  const hi = frame.lang === 'hi';
  return (
    <ArrivalFrame
      {...frame}
      kicker={hi ? 'क्लिनिक' : 'Clinic'}
      title={hi ? 'क्लिनिक डिस्पेंसरी' : 'Clinic dispensary'}
      art={<ClinicWorkspaceArt reduceMotion={frame.reduceMotion} className="w-full h-auto" />}
    >
      <p>
        {hi
          ? 'क्लिनिक कार्यस्थान फॉर्मूलरी, दवा की आवश्यकता, रसीद और एक्सपायरी निगरानी के लिए है। यह फार्मेसी काउंटर की प्रति नहीं है, और फार्मेसी का स्टॉक यहाँ नहीं दिखता।'
          : 'The clinic workspace is for formulary, medicine requirements, receipts, and expiry watch. It is a dispensary workflow, and pharmacy stock is not shown here.'}
      </p>
      <div className="rounded-2xl border border-[var(--fm-border)] bg-[var(--fm-surface)] p-4 text-[var(--fm-text)]">
        <p className="font-semibold text-[var(--fm-heading)]">
          {hi ? 'पहुँच' : 'Access'}
        </p>
        {!authReady ? (
          <p className="mt-1">{hi ? 'Google सत्र जाँचा जा रहा है।' : 'Checking your Google session.'}</p>
        ) : signedInLabel ? (
          <p className="mt-1">
            {hi
              ? `${signedInLabel} से साइन इन है। क्लिनिक रिकॉर्ड केवल तभी खुलेगा जब यही खाता उसका मालिक हो। अभी कोई क्लिनिक रिकॉर्ड नहीं बनाया गया है, इसलिए कोई इन्वेंटरी नहीं दिखाई जा रही।`
              : `Signed in as ${signedInLabel}. A clinic record opens only when this account owns it. No clinic record has been created, so no inventory is shown.`}
          </p>
        ) : (
          <>
            <p className="mt-1">
              {hi
                ? 'क्लिनिक रिकॉर्ड Google साइन-इन के बाद उसी खाते के लिए खुलता है जो उसका मालिक है। कार्यस्थान चुनना पहचान की पुष्टि नहीं है।'
                : 'A clinic record opens after Google sign-in, and only for the account that owns it. Choosing this workspace does not verify your identity.'}
            </p>
            <button
              type="button"
              onClick={onSignIn}
              className="fm-focus mt-4 min-h-[44px] px-4 rounded-xl text-sm font-semibold bg-[var(--fm-primary-bg)] hover:bg-[var(--fm-primary-hover)] text-[var(--fm-primary-fg)] transition-colors"
            >
              {hi ? 'Google से साइन इन' : 'Sign in with Google'}
            </button>
          </>
        )}
      </div>
    </ArrivalFrame>
  );
};
