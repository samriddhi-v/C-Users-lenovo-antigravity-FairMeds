import React from 'react';
import { ArrowRight, Languages } from 'lucide-react';
import type { ThemeMode } from '../../types/account';
import type { Language } from '../../types/fairmeds';
import { FairMedsLogoMark } from '../BotanicalGraphics';
import { ThemeSwitcher } from '../ThemeSwitcher';
import {
  ClinicWorkspaceArt,
  PatientWorkspaceArt,
  PharmacyWorkspaceArt,
} from './WorkspaceIllustrations';

interface WorkspaceEntryPageProps {
  lang: Language;
  themeMode: ThemeMode;
  signedInLabel: string | null;
  reduceMotion?: boolean;
  onChangeLang: (next: Language) => void;
  onChangeTheme: (next: ThemeMode) => void;
  onEnterPharmacy: () => void;
  onEnterPatient: () => void;
  onEnterClinic: () => void;
  onOpenAbout: () => void;
}

export const WorkspaceEntryPage: React.FC<WorkspaceEntryPageProps> = ({
  lang,
  themeMode,
  signedInLabel,
  reduceMotion = false,
  onChangeLang,
  onChangeTheme,
  onEnterPharmacy,
  onEnterPatient,
  onEnterClinic,
  onOpenAbout,
}) => {
  const hi = lang === 'hi';

  const choices = [
    {
      id: 'pharmacy',
      kicker: hi ? 'दुकान' : 'Pharmacy',
      title: hi ? 'फार्मेसी कार्यस्थान' : 'Pharmacy workspace',
      body: hi
        ? 'स्टॉक, बिल, बैच, एक्सपायरी बचाव, सप्लायर और रिपोर्ट। यह Google खाता जिस फार्मेसी का मालिक है, वही रिकॉर्ड खुलेंगे। अन्यथा लेबल किया हुआ नमूना स्टोर दिखेगा।'
        : 'Stock, invoices, batches, Expiry Rescue, suppliers, and reports. This opens the pharmacy owned by the signed-in Google account. Otherwise you see the labeled sample store.',
      action: hi ? 'फार्मेसी खोलें' : 'Enter pharmacy',
      onClick: onEnterPharmacy,
      art: <PharmacyWorkspaceArt reduceMotion={reduceMotion} className="w-full h-auto" />,
      card: 'bg-[var(--fm-deep-forest)] text-[var(--fm-ivory)] border-transparent',
      bodyTone: 'text-[#E4EBE4]',
      button: 'bg-[var(--fm-ivory)] text-[var(--fm-deep-forest)]',
    },
    {
      id: 'patient',
      kicker: hi ? 'मरीज़' : 'Patient',
      title: hi ? 'मरीज़ कार्यस्थान' : 'Patient workspace',
      body: hi
        ? 'दवा का नाम खोजें और उन फार्मेसियों को देखें जिन्होंने उपलब्धता हाल में पुष्टि की है। सूची में दिखना स्टॉक की गारंटी नहीं है। यहाँ नमूना दुकानें असली उपलब्धता की तरह नहीं दिखाई जातीं।'
        : 'Search a medicine and see pharmacies that recently confirmed availability. A listing is not a guarantee of stock. Sample stores are not shown here as real availability.',
      action: hi ? 'मरीज़ के रूप में जाएँ' : 'Enter as a patient',
      onClick: onEnterPatient,
      art: <PatientWorkspaceArt reduceMotion={reduceMotion} className="w-full h-auto" />,
      card: 'bg-[var(--fm-ivory)] text-[var(--fm-charcoal)] border-[var(--fm-sage)]',
      bodyTone: 'text-[var(--fm-muted)]',
      button: 'text-[var(--fm-ivory)]',
    },
    {
      id: 'clinic',
      kicker: hi ? 'क्लिनिक' : 'Clinic',
      title: hi ? 'क्लिनिक कार्यस्थान' : 'Clinic workspace',
      body: hi
        ? 'क्लिनिक डिस्पेंसरी के लिए फॉर्मूलरी, दवा की ज़रूरत, रसीद और एक्सपायरी निगरानी। क्लिनिक के रिकॉर्ड फार्मेसी के रिकॉर्ड से अलग रहते हैं, और केवल मालिक खाते के लिए खुलते हैं।'
        : 'A clinic dispensary for formulary, medicine requirements, receipts, and expiry watch. Clinic records stay separate from pharmacy records and open only for the owning account.',
      action: hi ? 'क्लिनिक खोलें' : 'Enter clinic',
      onClick: onEnterClinic,
      art: <ClinicWorkspaceArt reduceMotion={reduceMotion} className="w-full h-auto" />,
      card: 'bg-[linear-gradient(160deg,var(--fm-ivory),var(--fm-oat)_55%,rgba(167,181,160,0.55))] text-[var(--fm-charcoal)] border-[var(--fm-border)]',
      bodyTone: 'text-[var(--fm-muted)]',
      button: 'text-[var(--fm-ivory)]',
    },
  ];

  return (
    <div className={`min-h-screen fm-texture text-[var(--fm-text)] ${reduceMotion ? 'motion-reduce' : ''}`}>
      <header className="sticky top-0 z-30 border-b border-[var(--fm-border)] bg-[var(--fm-header)] backdrop-blur-sm">
        <div className="max-w-[1120px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-3">
          <div className="inline-flex items-center gap-2.5 min-w-0">
            <FairMedsLogoMark className="w-8 h-8 shrink-0" />
            <span className="font-display text-xl font-bold tracking-tight text-[var(--fm-deep-forest)]">
              FairMeds
            </span>
          </div>
          <div className="flex items-center gap-2 shrink-0">
            {signedInLabel && (
              <span className="hidden md:inline max-w-[220px] truncate text-xs text-[var(--fm-muted)]">
                {signedInLabel}
              </span>
            )}
            <ThemeSwitcher themeMode={themeMode} onChange={onChangeTheme} lang={lang} compact />
            <button
              type="button"
              onClick={() => onChangeLang(hi ? 'en' : 'hi')}
              className="fm-focus min-h-[40px] px-3 rounded-md border border-[var(--fm-border-strong)] bg-[var(--fm-oat)] text-xs font-medium inline-flex items-center gap-1.5"
            >
              <Languages className="w-3.5 h-3.5 text-[var(--fm-forest)]" />
              <span>{hi ? 'English' : 'हिन्दी'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="max-w-[1120px] mx-auto px-4 sm:px-6 py-10 sm:py-14">
        <div className="max-w-[680px] fm-enter">
          <p className="text-xs font-semibold tracking-[0.16em] uppercase text-[var(--fm-forest)]">
            {hi ? 'एक ब्रांड, तीन कार्यस्थान' : 'One brand, three workspaces'}
          </p>
          <h1 className="font-display text-4xl sm:text-5xl text-[var(--fm-deep-forest)] mt-3 leading-[1.15]">
            {hi ? 'आप FairMeds किस रूप में खोलना चाहते हैं?' : 'How would you like to open FairMeds?'}
          </h1>
          <p className="mt-4 text-[0.9375rem] leading-relaxed text-[var(--fm-muted)]">
            {hi
              ? 'फार्मेसी, मरीज़ और क्लिनिक एक ही देखभाल नेटवर्क का हिस्सा हैं। कार्यस्थान चुनना पहचान की पुष्टि नहीं है।'
              : 'Pharmacy, patient, and clinic belong to the same care network. Choosing a workspace does not verify who you are.'}
          </p>
        </div>

        <div className="mt-10 grid gap-5 lg:grid-cols-3">
          {choices.map((choice, index) => (
            <article
              key={choice.id}
              className={`fm-enter rounded-3xl border p-5 sm:p-6 flex flex-col min-h-[420px] shadow-[0_18px_40px_rgba(36,69,54,0.06)] ${choice.card}`}
              style={{ animationDelay: reduceMotion ? undefined : `${80 + index * 70}ms` }}
            >
              <div className="rounded-2xl overflow-hidden bg-black/5">{choice.art}</div>
              <p className="mt-5 text-[0.6875rem] font-semibold tracking-[0.14em] uppercase opacity-80">
                {choice.kicker}
              </p>
              <h2 className="font-display text-2xl mt-1">{choice.title}</h2>
              <p className={`mt-3 text-sm leading-relaxed flex-1 ${choice.bodyTone}`}>{choice.body}</p>
              <button
                type="button"
                onClick={choice.onClick}
                className={`fm-focus mt-6 min-h-[48px] rounded-xl px-4 text-sm font-semibold inline-flex items-center justify-between gap-3 ${choice.button}`}
                style={
                  choice.id === 'pharmacy'
                    ? undefined
                    : { background: 'linear-gradient(135deg, var(--fm-deep-forest), var(--fm-forest))' }
                }
              >
                <span>{choice.action}</span>
                <ArrowRight className="w-4 h-4 shrink-0" />
              </button>
            </article>
          ))}
        </div>

        <div className="mt-10 flex flex-col sm:flex-row sm:items-center sm:justify-between gap-4 text-sm text-[var(--fm-muted)]">
          <p className="max-w-[640px] leading-relaxed">
            {hi
              ? 'फार्मेसी और क्लिनिक के निजी रिकॉर्ड केवल उसी Google खाते के लिए खुलते हैं जो उनका मालिक है। मरीज़ खोज सार्वजनिक पुष्टि का उपयोग करती है।'
              : 'Private pharmacy and clinic records open only for the Google account that owns them. Patient search uses public confirmations only.'}
          </p>
          <button
            type="button"
            onClick={onOpenAbout}
            className="fm-focus shrink-0 text-[var(--fm-forest)] font-semibold underline-offset-4 hover:underline text-left"
          >
            {hi ? 'FairMeds कैसे काम करता है' : 'How FairMeds works'}
          </button>
        </div>
      </main>
    </div>
  );
};
