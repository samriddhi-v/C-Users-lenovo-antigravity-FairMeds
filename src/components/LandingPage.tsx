import React from 'react';
import { ArrowRight, Check, Languages, Mail, ShieldCheck } from 'lucide-react';
import type { ThemeMode } from '../types/account';
import type { Language } from '../types/fairmeds';
import {
  FairMedsLogoMark,
  FeatureMotifGraphic,
  LandingHeroIllustration,
} from './BotanicalGraphics';
import { MitraCharacter } from './MitraCharacter';
import { ThemeSwitcher } from './ThemeSwitcher';

interface LandingPageProps {
  lang: Language;
  isCloud: boolean;
  themeMode?: ThemeMode;
  reduceMotion?: boolean;
  onChangeLang: (next: Language) => void;
  onChangeTheme?: (next: ThemeMode) => void;
  onEnterWorkspace: () => void;
  onOpenRegistration: () => void;
  onLogin: () => void;
  onBackToWorkspaces?: () => void;
}

export const LandingPage: React.FC<LandingPageProps> = ({
  lang,
  isCloud,
  themeMode,
  reduceMotion = false,
  onChangeLang,
  onChangeTheme,
  onEnterWorkspace,
  onOpenRegistration,
  onLogin,
  onBackToWorkspaces,
}) => {
  const isHi = lang === 'hi';

  const features: Array<{
    kind: 'stock' | 'rescue' | 'discovery' | 'suppliers' | 'pool';
    title: string;
    desc: string;
    wide?: boolean;
  }> = isHi
    ? [
        {
          kind: 'stock',
          title: 'स्मार्ट स्टॉक प्रबंधन',
          desc: 'खरीद बिल की फोटो, PDF या बोलकर स्टॉक दर्ज करें। आपकी पुष्टि के बिना कोई बदलाव नहीं होता।',
          wide: true,
        },
        {
          kind: 'rescue',
          title: 'एक्सपायरी बचाव (Expiry Rescue)',
          desc: '90 दिन पहले ही नजदीकी एक्सपायरी बैच पहचानें और सप्लायर रिटर्न या ट्रांसफर से नुकसान बचाएँ।',
          wide: true,
        },
        {
          kind: 'discovery',
          title: 'दवा खोज और सत्यापित उपलब्धता',
          desc: 'मरीज़ों और काउंटर स्टाफ के लिए साल्ट, ब्रांड और आस-पास की दुकानों की ताज़ा उपलब्धता देखें।',
        },
        {
          kind: 'suppliers',
          title: 'निष्पक्ष सप्लायर नेटवर्क',
          desc: 'छोटे और विश्वसनीय डिस्ट्रीब्यूटर्स को वास्तविक समय पर डिलीवरी रिकॉर्ड के साथ चुनें।',
        },
        {
          kind: 'pool',
          title: 'सामूहिक खरीद (Collective Purchasing)',
          desc: '5 स्वतंत्र फार्मेसियाँ मिलकर ऑर्डर करें और बेहतर थोक दरें प्राप्त करें।',
        },
      ]
    : [
        {
          kind: 'stock',
          title: 'Smarter Stock Management',
          desc: 'Capture stock from purchase bills, barcodes, spreadsheets, or voice—always reviewed by you before saving.',
          wide: true,
        },
        {
          kind: 'rescue',
          title: 'Expiry Rescue',
          desc: 'Spot slow-moving and near-expiry batches 90 days ahead so stock can be returned or cleared before shelf loss.',
          wide: true,
        },
        {
          kind: 'discovery',
          title: 'Medicine Discovery',
          desc: 'Search verified medicine availability, generic compositions, and prescriptions clearly at the counter.',
        },
        {
          kind: 'suppliers',
          title: 'Fair Supplier Network',
          desc: 'Give reliable smaller distributors an equal opportunity based on verified licences and delivery consistency.',
        },
        {
          kind: 'pool',
          title: 'Collective Purchasing',
          desc: 'Combine everyday demand across five independent pharmacies to unlock better unit margins.',
        },
      ];

  const steps = isHi
    ? [
        {
          num: '01',
          title: 'अपना स्टॉक और बिल जोड़ें',
          desc: 'बिल स्कैन करें या मैनुअल एंट्री से बैच, मात्रा और एक्सपायरी तिथि सुरक्षित रखें।',
        },
        {
          num: '02',
          title: 'अलर्ट और कम स्टॉक जल्दी पकड़ें',
          desc: 'काउंटर खोलते ही आज किन दवाइयों पर ध्यान देना है, यह एक नज़र में देखें।',
        },
        {
          num: '03',
          title: 'सत्यापित सप्लायर्स से जुड़ें',
          desc: 'सीधे विश्वसनीय सप्लायर को ऑर्डर भेजें या 5-फार्मेसी ग्रुप ऑर्डर में शामिल हों।',
        },
      ]
    : [
        {
          num: '01',
          title: 'Capture Bills & Shelf Batches',
          desc: 'Scan purchase invoices, barcodes, or speak entries in Hinglish—every batch detail waits for your confirmation.',
        },
        {
          num: '02',
          title: 'Act Early on Alerts & Expiries',
          desc: 'Start each morning with clear reminders for low-stock medicines, pending bills, and approaching expiries.',
        },
        {
          num: '03',
          title: 'Source Fairly & Pool Together',
          desc: 'Order directly from verified suppliers or combine demand with nearby pharmacies for cleaner purchasing.',
        },
      ];

  return (
    <div
      className={`min-h-screen bg-[#F3EDE2] text-[#30342F] flex flex-col ${
        reduceMotion ? 'motion-reduce' : ''
      }`}
    >
      {/* Top Bar */}
      <header className="sticky top-0 z-30 bg-[#FFFCF6]/95 backdrop-blur-sm border-b border-[#DDD5C7]">
        <div className="max-w-[1220px] mx-auto px-4 sm:px-6 h-16 flex items-center justify-between gap-6">
          <a
            href="#top"
            className="flex items-center gap-2.5 shrink-0 whitespace-nowrap"
          >
            <FairMedsLogoMark className="w-8 h-8" />
            <span className="text-xl font-bold tracking-tight text-[#244536] font-display">
              FairMeds
            </span>
          </a>

          <nav className="hidden lg:flex items-center gap-7 text-sm font-medium text-[#5A6056]">
            <a
              href="#features"
              className="hover:text-[#315B4B] transition-colors whitespace-nowrap shrink-0"
            >
              {isHi ? 'सुविधाएँ' : 'Features'}
            </a>
            <a
              href="#how-it-works"
              className="hover:text-[#315B4B] transition-colors whitespace-nowrap shrink-0"
            >
              {isHi ? 'यह कैसे काम करता है' : 'How It Works'}
            </a>
            <a
              href="#network"
              className="hover:text-[#315B4B] transition-colors whitespace-nowrap shrink-0"
            >
              {isHi ? 'नेटवर्क व मित्र' : 'Network & Mitra'}
            </a>
            <a
              href="#support"
              className="hover:text-[#315B4B] transition-colors whitespace-nowrap shrink-0"
            >
              {isHi ? 'सहायता' : 'Support'}
            </a>
          </nav>

          <div className="flex items-center gap-2 shrink-0">
            {onBackToWorkspaces && (
              <button
                type="button"
                onClick={onBackToWorkspaces}
                className="min-h-[40px] px-3 py-1.5 rounded-md text-xs font-medium text-[var(--fm-accent)] hover:bg-[var(--fm-hover)] whitespace-nowrap transition-colors"
              >
                {isHi ? 'कार्यस्थान' : 'Workspaces'}
              </button>
            )}
            {themeMode && onChangeTheme && (
              <ThemeSwitcher themeMode={themeMode} onChange={onChangeTheme} lang={lang} compact />
            )}
            <button
              type="button"
              onClick={() => onChangeLang(isHi ? 'en' : 'hi')}
              className="min-h-[40px] px-3 py-1.5 rounded-md border border-[#CFC6B6] bg-[#F3EDE2] hover:bg-[#EAE3D7] text-xs font-medium text-[#30342F] inline-flex items-center gap-1.5 whitespace-nowrap"
            >
              <Languages className="w-3.5 h-3.5 text-[#315B4B]" />
              <span>{isHi ? 'English' : 'हिन्दी'}</span>
            </button>

            {!isCloud && (
              <button
                type="button"
                onClick={onLogin}
                className="hidden sm:inline-flex min-h-[40px] px-3.5 py-1.5 rounded-md border border-[#CFC6B6] bg-[#FFFCF6] hover:bg-[#F3EDE2] text-xs font-medium text-[#30342F] items-center whitespace-nowrap"
              >
                {isHi ? 'लॉगिन' : 'Login'}
              </button>
            )}

            <button
              type="button"
              onClick={onOpenRegistration}
              className="hidden sm:inline-flex min-h-[40px] px-3.5 py-1.5 rounded-md border border-[#315B4B]/40 bg-[#FFFCF6] hover:bg-[#A7B5A0]/20 text-xs font-semibold text-[#315B4B] items-center whitespace-nowrap"
            >
              {isHi ? 'पंजीकरण' : 'Register'}
            </button>

            <button
              type="button"
              onClick={onEnterWorkspace}
              className="min-h-[40px] px-4 py-2 rounded-md text-xs font-semibold text-[#FFFCF6] inline-flex items-center gap-1.5 whitespace-nowrap transition-transform active:scale-[0.98]"
              style={{
                background: 'linear-gradient(135deg, #244536 0%, #315B4B 100%)',
              }}
            >
              <span>{isHi ? 'कार्यक्षेत्र खोलें' : 'Enter Workspace'}</span>
              <ArrowRight className="w-3.5 h-3.5" />
            </button>
          </div>
        </div>
      </header>

      {/* Editorial Hero Section */}
      <section
        id="top"
        className="border-b border-[#DDD5C7]"
        style={{
          background:
            'linear-gradient(180deg, var(--fm-surface) 0%, var(--fm-bg) 62%, var(--fm-surface-alt) 100%)',
        }}
      >
        <div className="max-w-[1220px] mx-auto px-4 sm:px-6 py-12 sm:py-16 lg:py-20 grid lg:grid-cols-12 gap-10 items-center">
          <div className="lg:col-span-6 space-y-6 fm-enter">
            <p className="text-xs font-semibold tracking-wide text-[#315B4B]">
              {isHi
                ? 'स्वतंत्र भारतीय फार्मेसियों के लिए निर्मित'
                : 'Built for Independent Pharmacies Across India'}
            </p>

            <h1 className="text-4xl sm:text-5xl font-semibold leading-[1.12] tracking-tight text-[#244536] font-display">
              {isHi
                ? 'बेहतर जुड़ी फार्मेसियाँ। आसान और सुरक्षित दवा पहुँच।'
                : 'Better connected pharmacies. Smarter medicine access.'}
            </h1>

            <p className="text-base sm:text-lg text-[#5A6056] leading-relaxed max-w-xl">
              {isHi
                ? 'FairMeds फार्मेसियों को स्टॉक संभालने, एक्सपायरी नुकसान कम करने, दवाइयाँ खोजने और विश्वसनीय सप्लायर्स से जुड़ने में मदद करता है — सब कुछ एक शांत स्थान पर।'
                : 'FairMeds helps pharmacies manage stock, reduce expiry losses, find medicines and connect with reliable suppliers — all in one place.'}
            </p>

            <div className="flex flex-wrap items-center gap-3 pt-2">
              <button
                type="button"
                onClick={onEnterWorkspace}
                className="min-h-[50px] px-6 py-3 rounded-lg text-sm font-semibold text-[#FFFCF6] inline-flex items-center gap-2 shadow-sm hover:opacity-95 transition-all active:scale-[0.99]"
                style={{
                  background: 'linear-gradient(135deg, #244536 0%, #315B4B 60%, #46705F 100%)',
                }}
              >
                <span>
                  {isHi ? 'फार्मेसी कार्यक्षेत्र में जाएँ' : 'Enter Pharmacy Workspace'}
                </span>
                <ArrowRight className="w-4 h-4" />
              </button>

              <button
                type="button"
                onClick={onOpenRegistration}
                className="min-h-[50px] px-5 py-3 rounded-lg border border-[#CFC6B6] bg-[#FFFCF6] hover:bg-[#EAE3D7] text-sm font-medium text-[#30342F] transition-colors"
              >
                {isHi ? 'फार्मेसी पंजीकृत करें' : 'Register Pharmacy'}
              </button>
            </div>

            <div className="flex flex-wrap items-center gap-x-5 gap-y-2 pt-2 text-xs text-[#5A6056]">
              <span>{isHi ? 'English व हिन्दी सहायता' : 'English & Hindi Interface'}</span>
              <span aria-hidden="true">·</span>
              <span>{isHi ? 'पुष्टि के बाद ही स्टॉक बदलाव' : 'Pharmacist-Confirmed Changes'}</span>
              <span aria-hidden="true">·</span>
              <span>{isHi ? 'मित्र AI साथी' : 'Guided by Mitra Companion'}</span>
            </div>
          </div>

          <div className="lg:col-span-6">
            <div className="rounded-2xl bg-[#FFFCF6]/65 border border-[#DDD5C7] p-3 sm:p-5">
              <LandingHeroIllustration reduceMotion={reduceMotion} />
            </div>
          </div>
        </div>
      </section>

      {/* Five Feature Highlights (Asymmetric Editorial Rhythm) */}
      <section id="features" className="py-14 sm:py-18 bg-[#FFFCF6] border-b border-[#DDD5C7]">
        <div className="max-w-[1220px] mx-auto px-4 sm:px-6 space-y-8">
          <div className="max-w-2xl space-y-2">
            <h2 className="text-2xl sm:text-3xl font-semibold text-[#244536] font-display">
              {isHi
                ? 'व्यस्त काउंटर के लिए पाँच मुख्य प्रणालियाँ'
                : 'Five thoughtful systems built for busy pharmacy counters'}
            </h2>
            <p className="text-sm sm:text-base text-[#5A6056]">
              {isHi
                ? 'बिना जटिल मेनू या अनावश्यक झंझट के रोज़मर्रा के काम को सरल बनाएँ।'
                : 'Designed so every owner and counter staff member can work calmly without cluttered menus.'}
            </p>
          </div>

          <div className="grid md:grid-cols-6 gap-4">
            {features.map((feat) => (
              <div
                key={feat.kind}
                className={`${
                  feat.wide ? 'md:col-span-3' : 'md:col-span-2'
                } rounded-xl border border-[#DDD5C7] p-6 transition-transform duration-200 hover:-translate-y-0.5 flex flex-col justify-between gap-4`}
                style={{
                  background:
                    'linear-gradient(160deg, var(--fm-surface) 0%, var(--fm-bg) 100%)',
                }}
              >
                <div className="flex items-start justify-between gap-4">
                  <FeatureMotifGraphic kind={feat.kind} />
                </div>
                <div className="space-y-1.5">
                  <h3 className="text-base font-semibold text-[#30342F]">{feat.title}</h3>
                  <p className="text-sm text-[#5A6056] leading-relaxed">{feat.desc}</p>
                </div>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* How FairMeds Works */}
      <section
        id="how-it-works"
        className="py-14 sm:py-18 border-b border-[#DDD5C7]"
        style={{
          background: 'linear-gradient(180deg, var(--fm-bg) 0%, var(--fm-surface-alt) 100%)',
        }}
      >
        <div className="max-w-[1220px] mx-auto px-4 sm:px-6 space-y-8">
          <div className="max-w-xl space-y-2">
            <h2 className="text-2xl sm:text-3xl font-semibold text-[#244536] font-display">
              {isHi ? 'FairMeds कैसे काम करता है' : 'How FairMeds works day to day'}
            </h2>
            <p className="text-sm text-[#5A6056]">
              {isHi
                ? 'तीन सरल चरण जो आपकी दुकान के समय और पूँजी दोनों की रक्षा करते हैं।'
                : 'Three straightforward steps from shelf capture to fair procurement.'}
            </p>
          </div>

          <div className="grid md:grid-cols-3 gap-5">
            {steps.map((s) => (
              <div
                key={s.num}
                className="rounded-xl bg-[#FFFCF6] border border-[#DDD5C7] p-6 space-y-3"
              >
                <span className="text-sm font-mono font-semibold text-[#B96F58]">
                  {s.num}.
                </span>
                <h3 className="text-base font-semibold text-[#30342F]">{s.title}</h3>
                <p className="text-sm text-[#5A6056] leading-relaxed">{s.desc}</p>
              </div>
            ))}
          </div>
        </div>
      </section>

      {/* Independent Pharmacies + Network + Mitra Visual Spotlight */}
      <section id="network" className="py-14 sm:py-18 bg-[#FFFCF6] border-b border-[#DDD5C7]">
        <div className="max-w-[1220px] mx-auto px-4 sm:px-6 grid lg:grid-cols-12 gap-8 items-stretch">
          {/* Why Independent Pharmacies + Network Overview */}
          <div className="lg:col-span-7 rounded-2xl border border-[#DDD5C7] p-6 sm:p-8 flex flex-col justify-between gap-6 bg-[#F3EDE2]/65">
            <div className="space-y-4">
              <h2 className="text-2xl sm:text-3xl font-semibold text-[#244536] font-display">
                {isHi
                  ? 'स्वतंत्र फार्मेसियों और छोटे सप्लायर्स के लिए समान अवसर'
                  : 'Built to strengthen independent pharmacies and reliable local suppliers'}
              </h2>
              <p className="text-sm sm:text-base text-[#5A6056] leading-relaxed">
                {isHi
                  ? 'आस-पास की फार्मेसियाँ सत्यापित उपलब्धता साझा कर सकती हैं ताकि मरीज़ को सही दवा जल्दी मिले, और छोटे सप्लायर समय पर डिलीवरी के आधार पर निष्पक्ष ऑर्डर पा सकें।'
                  : 'Neighborhood stores keep verified shelf visibility for local patients while transparent delivery records let smaller, dependable distributors earn orders on merit.'}
              </p>

              <ul className="space-y-2.5 pt-2 text-sm text-[#30342F]">
                {[
                  isHi
                    ? 'काउंटर-अनुकूल बड़े बटन और स्पष्ट हिंदी/अंग्रेज़ी विकल्प'
                    : 'Readable typography and calm counter-ready layouts',
                  isHi
                    ? 'ड्रग लाइसेंस और GST सत्यापन के साथ पारदर्शी Trust Passport'
                    : 'Licence and GST transparency through structured Trust Passports',
                  isHi
                    ? 'दैनिक कार्यों में आपका नियंत्रण — कोई अनचाहा ऑटो-बदलाव नहीं'
                    : 'You review and approve every invoice extraction or stock update',
                ].map((line) => (
                  <li key={line} className="flex items-start gap-2.5">
                    <Check className="w-4 h-4 text-[#315B4B] shrink-0 mt-1" />
                    <span>{line}</span>
                  </li>
                ))}
              </ul>
            </div>

            <div className="pt-2">
              <button
                type="button"
                onClick={onEnterWorkspace}
                className="min-h-[44px] px-5 py-2.5 rounded-lg bg-[#315B4B] hover:bg-[#244536] text-[#FFFCF6] text-xs font-semibold inline-flex items-center gap-2 transition-colors"
              >
                <span>{isHi ? 'कार्यक्षेत्र देखें' : 'Explore Live Workspace'}</span>
                <ArrowRight className="w-4 h-4" />
              </button>
            </div>
          </div>

          {/* Bigger Mitra Botanical Firefly Showcase */}
          <div
            className="lg:col-span-5 rounded-2xl border border-[#DDD5C7] p-6 sm:p-8 flex flex-col items-center text-center justify-between gap-5"
            style={{
              background:
                'linear-gradient(155deg, rgba(167,181,160,0.34) 0%, rgba(208,177,123,0.22) 55%, var(--fm-surface) 100%)',
            }}
          >
            <div className={reduceMotion ? '' : 'fm-float-slow'}>
              <MitraCharacter expression="responding" size="xl" reduceMotion={reduceMotion} />
            </div>

            <div className="space-y-2">
              <p className="text-xs font-semibold tracking-wide text-[#315B4B]">
                {isHi ? 'आपका AI साथी — मित्र' : 'Meet Mitra — Your Botanical AI Companion'}
              </p>
              <h3 className="text-xl font-semibold text-[#244536] font-display">
                “{isHi
                  ? 'नमस्ते! मैं मित्र हूँ। आज आपकी क्या मदद कर सकता हूँ?'
                  : "Namaste! I'm Mitra. What can I help you with today?"}”
              </h3>
              <p className="text-sm text-[#5A6056]">
                {isHi
                  ? 'अंग्रेज़ी, हिन्दी और हिंग्लिश में पूछें—बोलकर स्टॉक लिखवाएँ, बिल की जांच करें या कम स्टॉक दवाइयाँ ढूँढें।'
                  : 'Speak or type in English, Hindi, or Hinglish to check expiries, prepare stock drafts, or find suppliers.'}
              </p>
            </div>

            <button
              type="button"
              onClick={onEnterWorkspace}
              className="min-h-[42px] px-4 py-2 rounded-lg border border-[#315B4B] bg-[#FFFCF6] hover:bg-[#F3EDE2] text-xs font-semibold text-[#315B4B] inline-flex items-center gap-1.5"
            >
              <ShieldCheck className="w-4 h-4" />
              <span>{isHi ? 'मित्र के साथ शुरू करें' : 'Open Workspace with Mitra'}</span>
            </button>
          </div>
        </div>
      </section>

      {/* Registration CTA Band */}
      <section className="py-12 sm:py-16 bg-[#F3EDE2]">
        <div className="max-w-[1220px] mx-auto px-4 sm:px-6">
          <div
            className="rounded-2xl p-8 sm:p-10 text-[#FFFCF6] flex flex-col md:flex-row items-start md:items-center justify-between gap-6"
            style={{
              background:
                'linear-gradient(135deg, #244536 0%, #315B4B 60%, #4E7262 100%)',
            }}
          >
            <div className="space-y-2 max-w-xl">
              <h2 className="text-2xl sm:text-3xl font-semibold text-[#FFFCF6] font-display">
                {isHi
                  ? 'अपनी फार्मेसी को कुछ मिनटों में तैयार करें'
                  : 'Set up your pharmacy store in a few calm steps'}
              </h2>
              <p className="text-sm text-[#EAE3D7]">
                {isHi
                  ? 'पहले कार्यक्षेत्र का अनुभव देखें या ड्रग लाइसेंस और स्टाफ के साथ अपनी दुकान पंजीकृत करें।'
                  : 'Explore the sample store workspace immediately, or complete your pharmacy registration right away.'}
              </p>
            </div>

            <div className="flex flex-wrap items-center gap-3 shrink-0">
              <button
                type="button"
                onClick={onOpenRegistration}
                className="min-h-[48px] px-5 py-2.5 rounded-lg bg-[var(--fm-brass-bg)] hover:bg-[var(--fm-brass-hover)] text-[var(--fm-brass-fg)] text-sm font-semibold transition-colors whitespace-nowrap"
              >
                {isHi ? 'पंजीकरण शुरू करें' : 'Start Registration'}
              </button>
              <button
                type="button"
                onClick={onEnterWorkspace}
                className="min-h-[48px] px-5 py-2.5 rounded-lg border border-[#FFFCF6]/40 bg-transparent hover:bg-[#FFFCF6]/10 text-[#FFFCF6] text-sm font-medium transition-colors whitespace-nowrap"
              >
                {isHi ? 'कार्यक्षेत्र खोलें' : 'Enter Workspace'}
              </button>
            </div>
          </div>
        </div>
      </section>

      {/* Quiet Support Footer */}
      <footer
        id="support"
        className="mt-auto bg-[#EAE3D7] border-t border-[#DDD5C7] py-8 text-xs text-[#5A6056]"
      >
        <div className="max-w-[1220px] mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-4">
          <div className="flex items-center gap-2.5">
            <FairMedsLogoMark className="w-6 h-6" />
            <span className="font-semibold text-[#30342F]">FairMeds</span>
            <span aria-hidden="true">·</span>
            <span>
              {isHi
                ? 'फार्मेसी स्टॉक और सप्लायर सहयोग मंच'
                : 'Medicine Stock & Supplier Platform'}
            </span>
          </div>

          <div className="flex flex-wrap items-center gap-4">
            <a
              href="mailto:support@fairmeds.in"
              className="inline-flex items-center gap-1.5 hover:text-[#315B4B]"
            >
              <Mail className="w-3.5 h-3.5" />
              <span>support@fairmeds.in</span>
            </a>
            <span aria-hidden="true">·</span>
            <span>{isHi ? 'सोम–शनि, सुबह 9 से शाम 7' : 'Mon–Sat, 9 AM – 7 PM IST'}</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
