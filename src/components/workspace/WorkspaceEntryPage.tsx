import React from 'react';
import {
  ArrowRight,
  Check,
  Languages,
  Mail,
  Stethoscope,
  Store,
  Users,
} from 'lucide-react';
import type { ThemeMode } from '../../types/account';
import type { Language } from '../../types/fairmeds';
import {
  ApothecaryMortarDivider,
  FairMedsLogoMark,
  FeatureMotifGraphic,
  GreetingBotanicalBackdrop,
} from '../BotanicalGraphics';
import { MitraCharacter } from '../MitraCharacter';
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
  onPreviewPharmacy?: () => void;
  onPreviewPatient?: () => void;
  onPreviewClinic?: () => void;
  onOpenAbout?: () => void;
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
  onPreviewPharmacy,
  onPreviewPatient,
  onPreviewClinic,
}) => {
  const hi = lang === 'hi';

  const domains = [
    {
      id: 'pharmacy' as const,
      icon: Store,
      title: hi ? 'फार्मेसी' : 'Pharmacy',
      audience: hi ? 'फार्मासिस्ट व मालिक' : 'Owners & pharmacists',
      description: hi
        ? 'स्टॉक, एक्सपायरी बैच और सत्यापित सप्लायर ऑर्डर संभालें।'
        : 'Track stock, catch expiring batches and order from verified suppliers.',
      action: hi ? 'फार्मेसी खोलें' : 'Enter pharmacy',
      onClick: onEnterPharmacy,
      onPreview: onPreviewPharmacy,
      previewLabel: hi ? 'डेमो प्रीव्यू खोलें (सैंपल डेटा)' : 'Open demo preview',
      art: (
        <PharmacyWorkspaceArt
          reduceMotion={reduceMotion}
          className="h-[108px] xl:h-[124px] w-auto mx-auto"
        />
      ),
      artWrapClass: 'bg-[radial-gradient(ellipse_at_50%_10%,rgba(245,223,176,0.22),rgba(255,252,246,0.06)_72%)] border border-[#F5DFB0]/18',
      surfaceClass:
        'bg-[radial-gradient(circle_at_92%_8%,rgba(227,191,114,0.22),transparent_48%),linear-gradient(155deg,var(--fm-hero-bg)_0%,var(--fm-hero-bg-2)_100%)] text-[var(--fm-hero-fg)] border-[#D0B17B]/42',
      metaClass: 'text-[#F5DFB0]',
      titleClass: 'text-[var(--fm-hero-fg)]',
      bodyClass: 'text-[var(--fm-hero-muted)]',
      buttonClass:
        'bg-[var(--fm-brass-bg)] text-[var(--fm-brass-fg)] hover:bg-[var(--fm-brass-hover)]',
    },
    {
      id: 'patient' as const,
      icon: Users,
      title: hi ? 'मरीज़' : 'Patient',
      audience: hi ? 'मरीज़ व परिवार' : 'Individuals & families',
      description: hi
        ? 'सत्यापित उपलब्धता के साथ दवाएँ खोजें और नुस्खे समझें।'
        : 'Find medicines with verified availability and read prescriptions clearly.',
      action: hi ? 'मरीज़ के रूप में जाएँ' : 'Enter patient',
      onClick: onEnterPatient,
      onPreview: onPreviewPatient,
      previewLabel: hi ? 'डेमो प्रीव्यू खोलें (सैंपल डेटा)' : 'Open demo preview',
      art: (
        <PatientWorkspaceArt
          reduceMotion={reduceMotion}
          className="h-[108px] xl:h-[124px] w-auto mx-auto"
        />
      ),
      artWrapClass: 'bg-[radial-gradient(ellipse_at_50%_15%,rgba(227,191,114,0.22),rgba(185,111,88,0.1)_78%)] border border-[#B96F58]/18',
      surfaceClass:
        'bg-[linear-gradient(158deg,var(--fm-surface)_0%,var(--fm-surface)_42%,var(--fm-terracotta-wash)_100%)] text-[var(--fm-text)] border-[#B96F58]/38',
      metaClass: 'text-[var(--fm-terracotta-fg)]',
      titleClass: 'text-[var(--fm-heading)]',
      bodyClass: 'text-[var(--fm-muted)]',
      buttonClass:
        'bg-[var(--fm-primary-bg)] text-[var(--fm-primary-fg)] hover:bg-[var(--fm-primary-hover)]',
    },
    {
      id: 'clinic' as const,
      icon: Stethoscope,
      title: hi ? 'क्लिनिक' : 'Clinic',
      audience: hi ? 'क्लिनिक व स्वास्थ्य टीमें' : 'Clinics & care teams',
      description: hi
        ? 'डिस्पेंसरी स्टॉक, एक्सपायरी और दवा ऑर्डर व्यवस्थित रखें।'
        : 'Organise dispensary stock, monitor expiry and plan medicine orders.',
      action: hi ? 'क्लिनिक खोलें' : 'Enter clinic',
      onClick: onEnterClinic,
      onPreview: onPreviewClinic,
      previewLabel: hi ? 'डेमो प्रीव्यू खोलें (सैंपल डेटा)' : 'Open demo preview',
      art: (
        <ClinicWorkspaceArt
          reduceMotion={reduceMotion}
          className="h-[108px] xl:h-[124px] w-auto mx-auto"
        />
      ),
      artWrapClass: 'bg-[radial-gradient(ellipse_at_50%_12%,var(--fm-cyan-bg),var(--fm-sage-wash)_80%)] border border-[var(--fm-border-strong)]',
      surfaceClass:
        'bg-[linear-gradient(155deg,var(--fm-sage-wash)_0%,var(--fm-surface)_52%,var(--fm-honey-wash)_100%)] text-[var(--fm-text)] border-[var(--fm-sage)]',
      metaClass: 'text-[var(--fm-accent)]',
      titleClass: 'text-[var(--fm-heading)]',
      bodyClass: 'text-[var(--fm-muted)]',
      buttonClass:
        'bg-[var(--fm-primary-bg)] text-[var(--fm-primary-fg)] hover:bg-[var(--fm-primary-hover)]',
    },
  ];

  const features: Array<{
    kind: 'stock' | 'rescue' | 'discovery' | 'suppliers' | 'pool';
    name: string;
    desc: string;
    tileClass: string;
    plateClass: string;
    titleClass: string;
    descClass: string;
    accentLine: string;
  }> = [
    {
      kind: 'stock',
      name: 'Capture',
      desc: hi
        ? 'बिल, बारकोड या आवाज़ से स्टॉक ड्राफ्ट बनाएँ और जाँचकर सेव करें।'
        : 'Turn bills, barcodes and voice notes into stock drafts you confirm before saving.',
      tileClass:
        'bg-[linear-gradient(145deg,var(--fm-surface)_0%,var(--fm-sage-wash)_100%)] border-[var(--fm-sage)]/70',
      plateClass: 'bg-[#F7F1E6] border-[#D0B17B]/45',
      titleClass: 'text-[var(--fm-heading)]',
      descClass: 'text-[var(--fm-muted)]',
      accentLine: 'bg-[#315B4B]',
    },
    {
      kind: 'rescue',
      name: 'Rescue',
      desc: hi
        ? 'नज़दीकी एक्सपायरी बैच पहले पहचानें और बचाया गया मूल्य ट्रैक करें।'
        : 'Spot near-expiry batches early and track the stock value you save.',
      tileClass:
        'bg-[linear-gradient(145deg,var(--fm-surface)_0%,var(--fm-terracotta-wash)_75%,var(--fm-honey-wash)_100%)] border-[#B96F58]/40',
      plateClass: 'bg-[#FBF3EC] border-[#B96F58]/30',
      titleClass: 'text-[var(--fm-heading)]',
      descClass: 'text-[var(--fm-muted)]',
      accentLine: 'bg-[#B96F58]',
    },
    {
      kind: 'discovery',
      name: 'Find',
      desc: hi
        ? 'स्पष्ट अंतिम-सत्यापन समय के साथ दवा की उपलब्धता खोजें।'
        : 'Search medicines alongside timestamps showing when stock was last verified.',
      tileClass:
        'bg-[linear-gradient(155deg,var(--fm-surface)_0%,var(--fm-honey-wash)_100%)] border-[#D0B17B]/55',
      plateClass: 'bg-[#FAF4E5] border-[#D0B17B]/45',
      titleClass: 'text-[var(--fm-heading)]',
      descClass: 'text-[var(--fm-muted)]',
      accentLine: 'bg-[#D0B17B]',
    },
    {
      kind: 'suppliers',
      name: 'FairReach',
      desc: hi
        ? 'सत्यापित सप्लायर को डिलीवरी भरोसे पर देखें, विज्ञापन पर नहीं।'
        : 'Rank verified suppliers on delivery reliability—never paid placement.',
      tileClass:
        'bg-[radial-gradient(circle_at_90%_12%,rgba(227,191,114,0.26),transparent_52%),linear-gradient(155deg,var(--fm-hero-bg)_0%,var(--fm-hero-bg-2)_100%)] border-[#D0B17B]/40',
      plateClass: 'bg-[#F7F1E6] border-[#F5DFB0]/40',
      titleClass: 'text-[var(--fm-hero-fg)]',
      descClass: 'text-[var(--fm-hero-muted)]',
      accentLine: 'bg-[#E3BF72]',
    },
    {
      kind: 'pool',
      name: 'Pool',
      desc: hi
        ? 'माँग निजी रखते हुए समूह में बेहतर सप्लायर कोटेशन मँगाएँ।'
        : 'Combine demand privately to request fairer supplier quotes.',
      tileClass:
        'bg-[linear-gradient(155deg,var(--fm-sage-wash)_0%,var(--fm-surface)_65%,var(--fm-terracotta-wash)_100%)] border-[var(--fm-border-strong)]',
      plateClass: 'bg-[#F7F1E6] border-[#A7B5A0]/55',
      titleClass: 'text-[var(--fm-heading)]',
      descClass: 'text-[var(--fm-muted)]',
      accentLine: 'bg-[#A7B5A0]',
    },
  ];

  const trustPoints = hi
    ? [
        {
          title: 'सत्यापित जानकारी',
          desc: 'स्टॉक की तारीख़ और लाइसेंस स्थिति साफ़ दिखती है।',
        },
        {
          title: 'पारदर्शी सप्लायर दृश्यता',
          desc: 'सप्लायर क्रम डिलीवरी रिकॉर्ड से तय होता है, प्रचार से नहीं।',
        },
        {
          title: 'डिफ़ॉल्ट रूप से निजी',
          desc: 'निजी रिकॉर्ड केवल संबंधित खाते के लिए ही खुलते हैं।',
        },
        {
          title: 'मानव-पुष्ट निर्णय',
          desc: 'सॉफ़्टवेयर केवल ड्राफ्ट बनाता है; अंतिम फ़ैसला हमेशा आपका।',
        },
      ]
    : [
        {
          title: 'Verified information',
          desc: 'Freshness dates and licence details stay visible.',
        },
        {
          title: 'Transparent visibility',
          desc: 'Supplier ranking reflects real delivery history, not ads.',
        },
        {
          title: 'Private by default',
          desc: 'Account records stay private to the people who own them.',
        },
        {
          title: 'Human-confirmed decisions',
          desc: 'Software drafts; people approve every stock and order change.',
        },
      ];

  const primaryFeatures = features.slice(0, 2);
  const secondaryFeatures = features.slice(2);

  return (
    <div
      id="top"
      lang={hi ? 'hi' : 'en'}
      className={`min-h-screen bg-[var(--fm-bg)] text-[var(--fm-text)] overflow-x-clip flex flex-col ${
        reduceMotion ? 'motion-reduce' : ''
      }`}
    >
      {/* Compact Sticky Header */}
      <header className="sticky top-0 z-30 border-b border-[var(--fm-brass)]/35 bg-[var(--fm-header)] backdrop-blur-sm">
        <div className="max-w-[1200px] mx-auto px-3 sm:px-6 min-h-[56px] py-2 flex items-center justify-between gap-2 sm:gap-6">
          <a
            href="#top"
            className="fm-focus inline-flex items-center gap-2 min-w-0 shrink-0 whitespace-nowrap"
          >
            <FairMedsLogoMark className="w-7 h-7 shrink-0" />
            <span className="fm-wordmark-sm text-[1.1875rem] text-[var(--fm-heading)]">
              FairMeds
            </span>
          </a>

          <nav
            aria-label={hi ? 'पृष्ठ अनुभाग' : 'Page sections'}
            className="hidden md:flex items-center gap-6 text-sm font-medium text-[#E0EFF2]"
          >
            <a
              href="#why"
              className="fm-focus hover:text-[#A3E4E8] transition-colors whitespace-nowrap shrink-0"
            >
              {hi ? 'क्यों FairMeds' : 'Why FairMeds'}
            </a>
            <a
              href="#features"
              className="fm-focus hover:text-[#A3E4E8] transition-colors whitespace-nowrap shrink-0"
            >
              {hi ? 'सुविधाएँ' : 'Features'}
            </a>
            <a
              href="#trust"
              className="fm-focus hover:text-[#A3E4E8] transition-colors whitespace-nowrap shrink-0"
            >
              {hi ? 'विश्वास' : 'Trust'}
            </a>
          </nav>

          <div className="flex items-center gap-1.5 sm:gap-2 shrink-0">
            {signedInLabel && (
              <span className="hidden xl:inline max-w-[180px] truncate text-xs text-[var(--fm-muted)] mr-1">
                {signedInLabel}
              </span>
            )}
            <ThemeSwitcher themeMode={themeMode} onChange={onChangeTheme} lang={lang} compact />
            <button
              type="button"
              onClick={() => onChangeLang(hi ? 'en' : 'hi')}
              className="fm-focus min-h-[34px] px-2 sm:px-2.5 rounded-md border border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)] hover:bg-[var(--fm-hover)] text-[var(--fm-text)] text-xs font-medium inline-flex items-center gap-1 sm:gap-1.5 whitespace-nowrap shrink-0 transition-colors"
            >
              <Languages className="w-3.5 h-3.5 text-[var(--fm-accent)] shrink-0" aria-hidden="true" />
              <span>{hi ? 'EN' : 'हिन्दी'}</span>
            </button>
          </div>
        </div>
      </header>

      <main className="flex-1">
        {/* First Viewport: Sunlit Typography-Led Hero + 3 Distinct Workspace Cards */}
        <section
          aria-label={hi ? 'FairMeds कार्यस्थान' : 'FairMeds workspaces'}
          className="relative overflow-hidden"
          style={{ background: 'var(--fm-sun-hero)' }}
        >
          {/* Layered organic botanical corner accents (subtle, zero competition with hero title) */}
          <div
            aria-hidden="true"
            className="pointer-events-none select-none absolute -top-2 -right-10 h-44 sm:h-52 opacity-50"
          >
            <GreetingBotanicalBackdrop />
          </div>
          <svg
            aria-hidden="true"
            viewBox="0 0 220 180"
            fill="none"
            className="pointer-events-none select-none hidden sm:block absolute -top-4 -left-10 w-52 h-44 opacity-35"
          >
            <circle cx="62" cy="54" r="68" fill="var(--fm-champagne)" fillOpacity="0.48" />
            <path
              d="M22 146 C52 94, 84 62, 134 22"
              stroke="var(--fm-sage)"
              strokeWidth="2"
              strokeLinecap="round"
            />
            <path
              d="M68 90 C38 80, 22 96, 36 116 C56 118, 66 106, 68 90 Z"
              fill="var(--fm-sage)"
              fillOpacity="0.45"
            />
            <path
              d="M96 58 C122 50, 138 66, 126 84 C106 86, 98 74, 96 58 Z"
              fill="var(--fm-honey)"
              fillOpacity="0.42"
            />
          </svg>

          {/* Subtle non-interactive doodles in unused whitespace flanking the heading */}
          <svg
            aria-hidden="true"
            viewBox="0 0 92 74"
            fill="none"
            className="pointer-events-none select-none hidden md:block absolute left-[6%] lg:left-[10%] xl:left-[15%] top-[62px] lg:top-[76px] w-[84px] lg:w-[92px] h-[68px] lg:h-[74px] text-[var(--fm-accent)] opacity-45"
          >
            {/* Delicate tilted capsule */}
            <g transform="translate(16, 24) rotate(-28)">
              <rect x="0" y="0" width="26" height="12" rx="6" stroke="currentColor" strokeWidth="1.25" />
              <line x1="13" y1="0.5" x2="13" y2="11.5" stroke="currentColor" strokeWidth="1.25" />
              <path d="M5 4 H9" stroke="var(--fm-brass)" strokeWidth="1.15" strokeLinecap="round" />
            </g>
            {/* Tiny botanical sprig */}
            <path d="M55 54 C59 42, 65 32, 74 23" stroke="var(--fm-sage)" strokeWidth="1.2" strokeLinecap="round" />
            <path d="M63 41 C56 39, 55 33, 62 32 C65 34, 65 38, 63 41 Z" stroke="var(--fm-sage)" strokeWidth="1.1" fill="var(--fm-sage)" fillOpacity="0.16" />
            <path d="M67 34 C73 32, 75 27, 70 24 C67 27, 66 31, 67 34 Z" stroke="var(--fm-sage)" strokeWidth="1.1" fill="var(--fm-sage)" fillOpacity="0.16" />
            {/* Delicate sparkles */}
            <path d="M44 13 L45.3 16.7 L49 18 L45.3 19.3 L44 23 L42.7 19.3 L39 18 L42.7 16.7 Z" fill="var(--fm-brass)" fillOpacity="0.78" />
            <circle cx="14" cy="54" r="1.4" fill="var(--fm-brass)" fillOpacity="0.6" />
          </svg>

          <svg
            aria-hidden="true"
            viewBox="0 0 96 76"
            fill="none"
            className="pointer-events-none select-none hidden md:block absolute right-[6%] lg:right-[10%] xl:right-[15%] top-[60px] lg:top-[72px] w-[88px] lg:w-[96px] h-[70px] lg:h-[76px] text-[var(--fm-accent)] opacity-45"
          >
            {/* Delicate firefly flight curl */}
            <path d="M12 54 C26 51, 35 37, 49 35 C59 33, 65 27, 69 21" stroke="var(--fm-brass)" strokeWidth="1.15" strokeDasharray="2.5 3.5" strokeLinecap="round" />
            {/* Tiny Mitra firefly with subtle warm glowing lantern */}
            <g transform="translate(65, 10)">
              <circle cx="7" cy="14" r="9" fill="var(--fm-brass)" fillOpacity="0.16" />
              <ellipse cx="7" cy="10" rx="3.2" ry="4.6" stroke="currentColor" strokeWidth="1.1" fill="var(--fm-brass)" fillOpacity="0.24" />
              <path d="M4 9 C0 4.5, -1 1.5, 3 3.5" stroke="currentColor" strokeWidth="1.05" strokeLinecap="round" />
              <path d="M10 9 C14 4.5, 15 1.5, 11 3.5" stroke="currentColor" strokeWidth="1.05" strokeLinecap="round" />
              <circle cx="7" cy="13.5" r="2" fill="var(--fm-brass)" fillOpacity="0.88" />
            </g>
            {/* Tiny apothecary sparkles */}
            <path d="M26 20 L27.1 22.9 L30 24 L27.1 25.1 L26 28 L24.9 25.1 L22 24 L24.9 22.9 Z" fill="var(--fm-brass)" fillOpacity="0.72" />
            <circle cx="42" cy="52" r="1.4" fill="var(--fm-sage)" fillOpacity="0.78" />
            <circle cx="52" cy="18" r="1.2" fill="var(--fm-terracotta)" fillOpacity="0.62" />
          </svg>

          <svg
            aria-hidden="true"
            viewBox="0 0 56 40"
            fill="none"
            className="pointer-events-none select-none hidden lg:block absolute left-5 bottom-3 w-14 h-10 text-[var(--fm-sage)] opacity-30"
          >
            <path d="M12 30 C16 20, 22 14, 30 9" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            <path d="M20 19 C13 17, 13 11, 20 12 C22 14, 22 17, 20 19 Z" stroke="currentColor" strokeWidth="1.1" fill="currentColor" fillOpacity="0.14" />
            <path d="M25 14 C31 13, 33 8, 28 6 C25 8, 24 11, 25 14 Z" stroke="currentColor" strokeWidth="1.1" fill="currentColor" fillOpacity="0.14" />
            <circle cx="40" cy="24" r="1.4" fill="var(--fm-brass)" fillOpacity="0.75" />
          </svg>

          <svg
            aria-hidden="true"
            viewBox="0 0 56 40"
            fill="none"
            className="pointer-events-none select-none hidden lg:block absolute right-5 bottom-3 w-14 h-10 text-[var(--fm-accent)] opacity-30"
          >
            {/* Delicate rounded medical plus */}
            <path d="M32 14 V26 M26 20 H38" stroke="currentColor" strokeWidth="1.4" strokeLinecap="round" />
            <circle cx="32" cy="20" r="9.5" stroke="currentColor" strokeWidth="1.1" strokeDasharray="3 2.5" />
            <path d="M14 23 L14.9 25.1 L17 26 L14.9 26.9 L14 29 L13.1 26.9 L11 26 L13.1 25.1 Z" fill="var(--fm-brass)" fillOpacity="0.75" />
          </svg>

          <div className="relative max-w-[1200px] mx-auto px-4 sm:px-6 pt-6 sm:pt-7 pb-10 sm:pb-11 lg:min-h-[calc(100svh-57px)] flex flex-col justify-center">
            <div className="fm-enter text-center flex flex-col items-center">
              <h1 className="fm-wordmark text-[70px] font-bold text-[var(--fm-heading)]">
                FairMeds
              </h1>

              {/* Delicate warm-brass apothecary divider */}
              <div className="mt-3 mb-2.5 flex items-center gap-3" aria-hidden="true">
                <span className="h-px w-12 bg-[var(--fm-honey)]/75" />
                <svg viewBox="0 0 18 14" fill="none" className="w-4 h-3.5 text-[var(--fm-honey)]">
                  <path
                    d="M9 1 C5.5 4.2, 5.5 9.2, 9 12.5 C12.5 9.2, 12.5 4.2, 9 1 Z"
                    fill="currentColor"
                    fillOpacity="0.72"
                  />
                  <path
                    d="M2 8.2 C4.2 5.4, 7 5.8, 9 12.2 C6 12, 3.2 10.6, 2 8.2 Z"
                    fill="var(--fm-sage)"
                    fillOpacity="0.82"
                  />
                  <path
                    d="M16 8.2 C13.8 5.4, 11 5.8, 9 12.2 C12 12, 14.8 10.6, 16 8.2 Z"
                    fill="var(--fm-terracotta)"
                    fillOpacity="0.6"
                  />
                </svg>
                <span className="h-px w-12 bg-[var(--fm-honey)]/75" />
              </div>

              <p className="fm-editorial-heading text-[clamp(1.08rem,1.7vw,1.32rem)] font-medium text-[var(--fm-text-soft)] leading-[1.35] max-w-[42ch]">
                {hi
                  ? 'एक प्लेटफ़ॉर्म। तीन जुड़े हुए अनुभव।'
                  : 'One platform. Three connected experiences.'}
              </p>
              <p className="mt-1.5 text-[0.9375rem] text-[var(--fm-muted)] leading-[1.55] max-w-[46ch] text-balance">
                {hi
                  ? 'दवा की पहुँच को सरल, स्मार्ट और निष्पक्ष बनाना।'
                  : 'Making medicine access simpler, smarter and fairer.'}
              </p>
            </div>

            <div className="mt-7 sm:mt-8 grid gap-4 sm:gap-5 lg:grid-cols-3 items-stretch">
              {domains.map((domain, index) => {
                const Icon = domain.icon;
                return (
                  <article
                    key={domain.id}
                    className={`fm-enter rounded-3xl border p-4 sm:p-5 flex flex-col shadow-[var(--fm-shadow)] transition-transform duration-200 hover:-translate-y-0.5 ${domain.surfaceClass}`}
                    style={{ animationDelay: reduceMotion ? undefined : `${50 + index * 50}ms` }}
                  >
                    <div className={`rounded-2xl overflow-hidden px-3 py-2 ${domain.artWrapClass}`}>
                      {domain.art}
                    </div>

                    <div className="mt-4 flex items-center justify-between gap-2">
                      <h2
                        className={`fm-editorial-heading text-[1.375rem] sm:text-[1.55rem] font-semibold leading-[1.15] ${domain.titleClass}`}
                      >
                        {domain.title}
                      </h2>
                      <Icon className={`w-4 h-4 shrink-0 ${domain.metaClass}`} aria-hidden="true" />
                    </div>

                    <p className={`text-xs font-semibold tracking-[0.015em] mt-1 ${domain.metaClass}`}>
                      {domain.audience}
                    </p>

                    <p className={`mt-2.5 text-sm leading-[1.52] flex-1 ${domain.bodyClass}`}>
                      {domain.description}
                    </p>

                    <button
                      type="button"
                      onClick={domain.onClick}
                      className={`fm-focus mt-4 min-h-[44px] w-full rounded-xl px-4 py-2 text-sm font-semibold tracking-[0.005em] inline-flex items-center justify-between gap-3 transition-colors whitespace-nowrap ${domain.buttonClass}`}
                    >
                      <span>{domain.action}</span>
                      <ArrowRight className="w-4 h-4 shrink-0" aria-hidden="true" />
                    </button>
                    {domain.onPreview && (
                      <button
                        type="button"
                        onClick={domain.onPreview}
                        className={`fm-focus mt-2.5 text-xs font-medium underline underline-offset-4 opacity-85 hover:opacity-100 self-center transition-opacity ${domain.metaClass}`}
                      >
                        {domain.previewLabel}
                      </button>
                    )}
                  </article>
                );
              })}
            </div>
          </div>
        </section>

        {/* Section 1: Why FairMeds? — Sunlit Ivory Editorial Statement */}
        <section
          id="why"
          className="scroll-mt-16 relative overflow-hidden border-y border-[var(--fm-brass)]/35 py-11 sm:py-14"
          style={{ background: 'var(--fm-sun-band)' }}
        >
          <div
            aria-hidden="true"
            className="pointer-events-none select-none absolute -bottom-16 -right-12 w-64 h-64 rounded-full"
            style={{
              background:
                'radial-gradient(circle, var(--fm-honey-wash) 0%, transparent 70%)',
            }}
          />
          <svg
            aria-hidden="true"
            viewBox="0 0 68 44"
            fill="none"
            className="pointer-events-none select-none hidden md:block absolute bottom-3 right-7 w-16 h-11 text-[var(--fm-sage)] opacity-30"
          >
            <path d="M16 34 C24 26, 36 20, 50 14" stroke="currentColor" strokeWidth="1.2" strokeLinecap="round" />
            <path d="M30 25 C25 19, 28 14, 34 17 C34 21, 33 23, 30 25 Z" stroke="currentColor" strokeWidth="1.1" fill="currentColor" fillOpacity="0.14" />
            <path d="M40 20 C44 25, 49 24, 48 18 C45 17, 42 18, 40 20 Z" stroke="currentColor" strokeWidth="1.1" fill="currentColor" fillOpacity="0.14" />
            <path d="M56 10 L56.8 12.2 L59 13 L56.8 13.8 L56 16 L55.2 13.8 L53 13 L55.2 12.2 Z" fill="var(--fm-brass)" fillOpacity="0.7" />
          </svg>
          <div className="relative max-w-[1200px] mx-auto px-4 sm:px-6 grid lg:grid-cols-12 gap-6 lg:gap-10 items-center">
            <div className="lg:col-span-4 flex items-center gap-3.5">
              <div className="rounded-2xl bg-[#FAF2E0] border border-[#D0B17B]/50 p-1.5 shrink-0">
                <ApothecaryMortarDivider className="w-10 h-10" />
              </div>
              <div>
                <span className="block h-0.5 w-8 rounded-full bg-[var(--fm-honey)] mb-2" aria-hidden="true" />
                <h2 className="fm-editorial-heading text-2xl sm:text-[1.95rem] font-semibold text-[var(--fm-heading)] leading-[1.15]">
                  {hi ? 'FairMeds क्यों?' : 'Why FairMeds?'}
                </h2>
              </div>
            </div>

            <div className="lg:col-span-8">
              <p className="text-base sm:text-[1.0625rem] text-[var(--fm-text-soft)] leading-[1.7] max-w-[60ch]">
                {hi
                  ? 'दवा की जानकारी हाथ से लिखे रजिस्टर, छूटी हुई एक्सपायरी और अंदाज़ों में नहीं खोनी चाहिए। FairMeds फार्मेसियों, मरीज़ों और क्लिनिकों को साझा व सत्यापित रिकॉर्ड पर जोड़ता है—ताकि सही स्टॉक बर्बाद न हो, छोटी दुकानें पीछे न छूटें और मरीज़ों को पुरानी सूचियों के पीछे न भागना पड़े।'
                  : 'Medicine shouldn’t get lost between handwritten registers, missed expiry dates and guesswork. FairMeds brings pharmacies, patients and clinics onto shared, verified records—so good stock isn’t wasted, smaller shops aren’t overlooked, and patients find what they need without chasing outdated listings.'}
              </p>
            </div>
          </div>
        </section>

        {/* Section 2: What makes FairMeds different? — Five Visually Distinct Botanical Tiles */}
        <section
          id="features"
          className="scroll-mt-16 relative overflow-hidden py-11 sm:py-14 border-b border-[var(--fm-border)]"
          style={{
            background:
              'radial-gradient(ellipse 65% 50% at 15% 15%, var(--fm-honey-wash) 0%, transparent 65%), radial-gradient(ellipse 55% 45% at 88% 85%, var(--fm-sage-wash) 0%, transparent 68%), var(--fm-bg)',
          }}
        >
          <div className="relative max-w-[1200px] mx-auto px-4 sm:px-6 space-y-6">
            <div className="flex items-end justify-between gap-4">
              <div>
                <span className="block h-0.5 w-8 rounded-full bg-[var(--fm-terracotta)]/75 mb-2" aria-hidden="true" />
                <h2 className="fm-editorial-heading text-2xl sm:text-[1.95rem] font-semibold text-[var(--fm-heading)] leading-[1.15]">
                  {hi ? 'FairMeds को क्या अलग बनाता है?' : 'What makes FairMeds different?'}
                </h2>
              </div>
              <svg
                aria-hidden="true"
                viewBox="0 0 64 38"
                fill="none"
                className="pointer-events-none select-none hidden md:block shrink-0 w-16 h-10 text-[var(--fm-accent)] opacity-30"
              >
                <g transform="translate(22, 16) rotate(-18)">
                  <rect x="0" y="0" width="22" height="10" rx="5" stroke="currentColor" strokeWidth="1.2" />
                  <line x1="11" y1="0.5" x2="11" y2="9.5" stroke="currentColor" strokeWidth="1.2" />
                </g>
                <path d="M12 12 L13 14.5 L15.5 15.5 L13 16.5 L12 19 L11 16.5 L8.5 15.5 L11 14.5 Z" fill="var(--fm-brass)" fillOpacity="0.72" />
                <circle cx="52" cy="11" r="1.4" fill="var(--fm-terracotta)" fillOpacity="0.6" />
              </svg>
            </div>

            <div className="space-y-4">
              {/* Top Row: 2 horizontal marquee features with distinct palettes */}
              <div className="grid grid-cols-1 lg:grid-cols-2 gap-4">
                {primaryFeatures.map((feat) => (
                  <div
                    key={feat.kind}
                    className={`rounded-3xl border p-5 sm:p-6 flex items-center gap-4 sm:gap-5 transition-transform duration-200 hover:-translate-y-0.5 ${feat.tileClass}`}
                  >
                    <div className={`rounded-2xl border px-1.5 py-1 shrink-0 ${feat.plateClass}`}>
                      <FeatureMotifGraphic kind={feat.kind} />
                    </div>
                    <div className="space-y-1.5 min-w-0">
                      <span className={`block h-0.5 w-6 rounded-full ${feat.accentLine}`} aria-hidden="true" />
                      <h3 className={`fm-editorial-heading text-[1.3rem] font-semibold leading-[1.2] pt-0.5 ${feat.titleClass}`}>
                        {feat.name}
                      </h3>
                      <p className={`text-sm leading-[1.52] max-w-[44ch] ${feat.descClass}`}>
                        {feat.desc}
                      </p>
                    </div>
                  </div>
                ))}
              </div>

              {/* Bottom Row: 3 compact varied features (including deep-forest FairReach anchor) */}
              <div className="grid grid-cols-1 md:grid-cols-3 gap-4">
                {secondaryFeatures.map((feat) => (
                  <div
                    key={feat.kind}
                    className={`rounded-3xl border p-5 flex flex-row md:flex-col items-center md:items-start gap-4 md:gap-3 transition-transform duration-200 hover:-translate-y-0.5 ${feat.tileClass}`}
                  >
                    <div className={`rounded-2xl border px-1.5 py-1 shrink-0 ${feat.plateClass}`}>
                      <FeatureMotifGraphic kind={feat.kind} />
                    </div>
                    <div className="space-y-1.5 min-w-0">
                      <span className={`block h-0.5 w-6 rounded-full ${feat.accentLine}`} aria-hidden="true" />
                      <h3 className={`fm-editorial-heading text-[1.15rem] font-semibold leading-[1.2] pt-0.5 ${feat.titleClass}`}>
                        {feat.name}
                      </h3>
                      <p className={`text-sm leading-[1.5] ${feat.descClass}`}>
                        {feat.desc}
                      </p>
                    </div>
                  </div>
                ))}
              </div>
            </div>
          </div>
        </section>

        {/* Section 3: Built on trust. — Sunlit Deep Forest Band with Compact Mitra Cameo */}
        <section
          id="trust"
          className="scroll-mt-16 relative overflow-hidden py-11 sm:py-14 text-[var(--fm-hero-fg)]"
          style={{
            background:
              'radial-gradient(ellipse 46% 85% at 8% 50%, rgba(227, 191, 114, 0.16) 0%, transparent 65%), radial-gradient(ellipse 52% 70% at 96% 18%, rgba(167, 181, 160, 0.14) 0%, transparent 60%), linear-gradient(155deg, var(--fm-hero-bg) 0%, var(--fm-hero-bg-2) 100%)',
          }}
        >
          <div className="relative max-w-[1200px] mx-auto px-4 sm:px-6 grid lg:grid-cols-12 gap-7 lg:gap-10 items-center">
            <div className="lg:col-span-4 flex items-center gap-3.5">
              <div className={reduceMotion ? 'shrink-0' : 'fm-float-slow shrink-0'}>
                <MitraCharacter expression="idle" size="md" reduceMotion={reduceMotion} />
              </div>
              <div>
                <h2 className="fm-editorial-heading text-2xl sm:text-[1.95rem] font-semibold text-[var(--fm-hero-fg)] leading-[1.15]">
                  {hi ? 'विश्वास पर निर्मित।' : 'Built on trust.'}
                </h2>
                <p className="text-xs font-medium tracking-[0.02em] text-[#F5DFB0] mt-1">
                  {hi ? 'मित्र · FairMeds साथी' : 'Mitra · FairMeds guide'}
                </p>
              </div>
            </div>

            <div className="lg:col-span-8 grid sm:grid-cols-2 gap-x-8 gap-y-5">
              {trustPoints.map((pt) => (
                <div key={pt.title} className="flex items-start gap-3">
                  <span
                    className="w-6 h-6 rounded-full bg-[#F5DFB0]/14 border border-[#F5DFB0]/35 inline-flex items-center justify-center shrink-0 mt-0.5"
                    aria-hidden="true"
                  >
                    <Check className="w-3.5 h-3.5 text-[#F5DFB0]" />
                  </span>
                  <div className="space-y-0.5 min-w-0">
                    <h3 className="text-sm font-semibold text-[var(--fm-hero-fg)] tracking-[-0.005em]">
                      {pt.title}
                    </h3>
                    <p className="text-xs sm:text-sm text-[var(--fm-hero-muted)] leading-[1.5]">
                      {pt.desc}
                    </p>
                  </div>
                </div>
              ))}
            </div>
          </div>
        </section>
      </main>

      {/* Quiet Warm Footer */}
      <footer
        className="border-t border-[var(--fm-brass)]/40 py-5 text-xs text-[var(--fm-muted)]"
        style={{ background: 'var(--fm-sun-band)' }}
      >
        <div className="max-w-[1200px] mx-auto px-4 sm:px-6 flex flex-col sm:flex-row items-start sm:items-center justify-between gap-2.5">
          <div className="flex flex-wrap items-center gap-2">
            <FairMedsLogoMark className="w-5 h-5 shrink-0" />
            <span className="fm-wordmark-sm text-sm text-[var(--fm-heading)]">FairMeds</span>
            <span aria-hidden="true">·</span>
            <span>
              {hi
                ? 'सरल, स्मार्ट और निष्पक्ष दवा पहुँच।'
                : 'Simpler, smarter, fairer medicine access.'}
            </span>
          </div>
          <div className="flex flex-wrap items-center gap-3">
            <a
              href="mailto:support@fairmeds.in"
              className="fm-focus inline-flex items-center gap-1.5 hover:text-[var(--fm-accent)] transition-colors"
            >
              <Mail className="w-3.5 h-3.5 shrink-0" aria-hidden="true" />
              <span>support@fairmeds.in</span>
            </a>
            <span aria-hidden="true">·</span>
            <span>{hi ? 'सोम–शनि, सुबह 9–शाम 7' : 'Mon–Sat, 9 AM – 7 PM IST'}</span>
          </div>
        </div>
      </footer>
    </div>
  );
};
