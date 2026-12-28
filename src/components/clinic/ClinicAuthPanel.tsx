import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  LogOut,
  MailCheck,
  RefreshCw,
  ShieldCheck,
  Stethoscope,
} from 'lucide-react';
import { validateEmailAddress, validateNewPassword } from '../../lib/firebase';
import type { AuthSessionState } from '../../hooks/useAuthSession';
import type { Language } from '../../types/fairmeds';
import {
  CLINIC_BTN_PRIMARY,
  CLINIC_BTN_SECONDARY,
  CLINIC_CARD,
  CLINIC_INPUT,
  CLINIC_LABEL,
  CLINIC_SURFACE_SOFT,
} from './clinicUi';

type AuthTab = 'signin' | 'register' | 'reset' | 'link';

interface ClinicAuthPanelProps {
  lang: Language;
  authSession: AuthSessionState;
  onBack: () => void;
  onStartEmailPasswordSetup?: () => void;
  onCancelEmailPasswordSetup?: () => void;
}

export const ClinicAuthPanel: React.FC<ClinicAuthPanelProps> = ({
  lang,
  authSession,
  onBack,
  onStartEmailPasswordSetup,
  onCancelEmailPasswordSetup,
}) => {
  const hi = lang === 'hi';
  const [tab, setTab] = useState<AuthTab>('signin');
  const [fullName, setFullName] = useState('');
  const [email, setEmail] = useState('');
  const [password, setPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirmPassword, setShowConfirmPassword] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [successNotice, setSuccessNotice] = useState<string | null>(null);
  const [resetBusy, setResetBusy] = useState(false);

  const { clearEmailAuthError, clearGoogleAuthError } = authSession;

  // Clear stale cross-workspace errors when entering the Clinic sign-in panel so a prior
  // Google sign-in failure elsewhere never masquerades as an email/password error.
  useEffect(() => {
    clearEmailAuthError();
    clearGoogleAuthError();
  }, [clearEmailAuthError, clearGoogleAuthError]);

  const switchTab = (next: AuthTab) => {
    setTab(next);
    setLocalError(null);
    setSuccessNotice(null);
    clearEmailAuthError();
    clearGoogleAuthError();
    if (next !== 'link') {
      onCancelEmailPasswordSetup?.();
    }
  };

  const handleSignIn = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setSuccessNotice(null);
    clearEmailAuthError();
    clearGoogleAuthError();

    const emailErr = validateEmailAddress(email);
    if (!emailErr.valid) {
      setLocalError(hi ? emailErr.messageHi || emailErr.messageEn || null : emailErr.messageEn || null);
      return;
    }
    if (!password) {
      setLocalError(hi ? 'कृपया अपना पासवर्ड दर्ज करें।' : 'Please enter your password.');
      return;
    }

    await authSession.signInWithEmail(email.trim(), password);
  };

  const handleRegister = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setSuccessNotice(null);
    clearEmailAuthError();
    clearGoogleAuthError();

    if (fullName.trim().length < 2) {
      setLocalError(
        hi
          ? 'कृपया अपना पूरा नाम दर्ज करें (कम से कम 2 अक्षर)।'
          : 'Please enter your full name (at least 2 characters).'
      );
      return;
    }

    const emailErr = validateEmailAddress(email);
    if (!emailErr.valid) {
      setLocalError(hi ? emailErr.messageHi || emailErr.messageEn || null : emailErr.messageEn || null);
      return;
    }

    const pwErr = validateNewPassword(password, confirmPassword);
    if (!pwErr.valid) {
      setLocalError(hi ? pwErr.messageHi || pwErr.messageEn || null : pwErr.messageEn || null);
      return;
    }

    const res = await authSession.registerWithEmail(email.trim(), password, fullName.trim());
    if (res.user) {
      setSuccessNotice(
        res.verificationEmailSent
          ? hi
            ? 'खाता बन गया है। हमने आपके ईमेल पर सत्यापन लिंक भेजा है।'
            : 'Account created. We sent a verification link to your email address.'
          : hi
          ? 'खाता बन गया है। जारी रखने के लिए कृपया अपना ईमेल सत्यापित करें।'
          : 'Account created. Please request a verification email on the next screen to continue.'
      );
    }
  };

  const handleReset = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setSuccessNotice(null);
    clearEmailAuthError();
    clearGoogleAuthError();

    const emailErr = validateEmailAddress(email);
    if (!emailErr.valid) {
      setLocalError(hi ? emailErr.messageHi || emailErr.messageEn || null : emailErr.messageEn || null);
      return;
    }

    setResetBusy(true);
    try {
      const ok = await authSession.resetPassword(email.trim());
      if (ok) {
        setSuccessNotice(
          hi
            ? 'यदि इस ईमेल से कोई खाता जुड़ा है, तो हमने पासवर्ड रीसेट लिंक भेज दिया है। कृपया इनबॉक्स और स्पैम फ़ोल्डर देखें।'
            : 'If an account exists for this email, a password reset link has been sent. Check your inbox and spam folder.'
        );
      }
    } finally {
      setResetBusy(false);
    }
  };

  const displayedError =
    localError ||
    (authSession.emailAuthError
      ? hi
        ? authSession.emailAuthError.userMessageHi
        : authSession.emailAuthError.userMessage
      : null);

  const googleError = authSession.googleAuthError
    ? hi
      ? authSession.googleAuthError.userMessageHi
      : authSession.googleAuthError.userMessage
    : null;

  const isCredentialMismatch =
    tab === 'signin' &&
    !localError &&
    ['auth/invalid-credential', 'auth/invalid-login-credentials', 'auth/wrong-password', 'auth/user-not-found'].includes(
      authSession.emailAuthError?.code || ''
    );

  const handleStartGoogleLink = async () => {
    setLocalError(null);
    setSuccessNotice(null);
    clearEmailAuthError();
    clearGoogleAuthError();
    onStartEmailPasswordSetup?.();
    const signedIn = await authSession.signInWithGoogle();
    if (!signedIn) {
      onCancelEmailPasswordSetup?.();
    }
  };

  return (
    <div className="max-w-md mx-auto py-8 px-4 space-y-5 fm-enter">
      <div className="text-center space-y-2">
        <div className="w-12 h-12 rounded-2xl mx-auto bg-[var(--fm-info-bg)] border border-[var(--fm-info-border)] flex items-center justify-center">
          <Stethoscope className="w-6 h-6 text-[var(--fm-info-fg)]" />
        </div>
        <h1 className="font-display text-2xl sm:text-3xl font-semibold tracking-tight text-[var(--fm-text)]">
          {hi ? 'क्लिनिक कार्यस्थान में प्रवेश' : 'Clinic Workspace'}
        </h1>
        <p className="text-sm text-[var(--fm-muted)]">
          {hi
            ? 'निजी डिस्पेंसरी इन्वेंटरी, बैच एक्सपायरी, आवश्यकताएँ और आपूर्तिकर्ता ऑर्डर।'
            : 'Private dispensary inventory, batch expiry, requisitions, and supplier orders.'}
        </p>
      </div>

      <div className={`${CLINIC_CARD} p-6 space-y-5`}>
        {tab !== 'reset' && tab !== 'link' && (
          <div
            className="grid grid-cols-2 p-1 rounded-xl bg-[var(--fm-surface-2)] border border-[var(--fm-border)]"
            role="tablist"
          >
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'signin'}
              onClick={() => switchTab('signin')}
              className={`min-h-[38px] rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                tab === 'signin'
                  ? 'bg-[var(--fm-surface)] text-[var(--fm-text)] shadow-sm border border-[var(--fm-border)]'
                  : 'text-[var(--fm-muted)] hover:text-[var(--fm-text)]'
              }`}
            >
              {hi ? 'साइन इन' : 'Sign in'}
            </button>
            <button
              type="button"
              role="tab"
              aria-selected={tab === 'register'}
              onClick={() => switchTab('register')}
              className={`min-h-[38px] rounded-lg text-sm font-medium transition-colors cursor-pointer ${
                tab === 'register'
                  ? 'bg-[var(--fm-surface)] text-[var(--fm-text)] shadow-sm border border-[var(--fm-border)]'
                  : 'text-[var(--fm-muted)] hover:text-[var(--fm-text)]'
              }`}
            >
              {hi ? 'नया क्लिनिक' : 'Register owner'}
            </button>
          </div>
        )}

        {tab === 'reset' && (
          <div className="flex items-center justify-between gap-2 pb-1 border-b border-[var(--fm-border)]">
            <h2 className="text-base font-semibold text-[var(--fm-text)]">
              {hi ? 'पासवर्ड रीसेट करें' : 'Reset password'}
            </h2>
            <button
              type="button"
              onClick={() => switchTab('signin')}
              className="text-xs font-medium text-[var(--fm-accent)] hover:underline cursor-pointer"
            >
              {hi ? 'साइन इन पर लौटें' : 'Back to sign in'}
            </button>
          </div>
        )}

        {tab === 'link' && (
          <div className="flex items-center justify-between gap-2 pb-1 border-b border-[var(--fm-border)]">
            <h2 className="text-base font-semibold text-[var(--fm-text)]">
              {hi ? 'ईमेल/पासवर्ड साइन-इन सेट करें' : 'Set up email/password login'}
            </h2>
            <button
              type="button"
              onClick={() => switchTab('signin')}
              className="text-xs font-medium text-[var(--fm-accent)] hover:underline cursor-pointer"
            >
              {hi ? 'साइन इन पर लौटें' : 'Back to sign in'}
            </button>
          </div>
        )}

        {displayedError && (
          <div
            role="alert"
            className="rounded-xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] p-3 space-y-1.5 text-sm font-medium text-[var(--fm-danger-fg)]"
          >
            <div className="flex items-start gap-2.5">
              <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
              <span>{displayedError}</span>
            </div>
            {isCredentialMismatch && (
              <button
                type="button"
                onClick={() => switchTab('link')}
                className="ml-6 text-xs font-semibold underline cursor-pointer text-left"
              >
                {hi
                  ? 'क्या आपका खाता केवल Google से बना है? ईमेल/पासवर्ड साइन-इन सेट करें →'
                  : 'Signed up with Google only? Set up email/password login →'}
              </button>
            )}
          </div>
        )}

        {successNotice && (
          <div
            role="status"
            className="rounded-xl border border-[var(--fm-success-border)] bg-[var(--fm-success-bg)] p-3 flex items-start gap-2.5 text-sm font-medium text-[var(--fm-success-fg)]"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{successNotice}</span>
          </div>
        )}

        {tab === 'signin' && (
          <form onSubmit={handleSignIn} className="space-y-4" noValidate>
            <div>
              <label htmlFor="clinic-signin-email" className={CLINIC_LABEL}>
                {hi ? 'ईमेल पता' : 'Email address'}
              </label>
              <input
                id="clinic-signin-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="doctor@clinic.example"
                className={CLINIC_INPUT}
              />
            </div>

            <div>
              <div className="flex items-center justify-between mb-1.5">
                <label htmlFor="clinic-signin-password" className="text-xs font-medium text-[var(--fm-text-soft)]">
                  {hi ? 'पासवर्ड' : 'Password'}
                </label>
                <button
                  type="button"
                  onClick={() => switchTab('reset')}
                  className="text-xs font-medium text-[var(--fm-accent)] hover:underline cursor-pointer"
                >
                  {hi ? 'पासवर्ड भूल गए?' : 'Forgot password?'}
                </button>
              </div>
              <div className="relative">
                <input
                  id="clinic-signin-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="current-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className={`${CLINIC_INPUT} pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? (hi ? 'पासवर्ड छिपाएँ' : 'Hide password') : (hi ? 'पासवर्ड दिखाएँ' : 'Show password')}
                  className="absolute inset-y-0 right-0 px-3 flex items-center text-[var(--fm-muted)] hover:text-[var(--fm-text)] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={authSession.signingInEmail}
              className={`${CLINIC_BTN_PRIMARY} w-full`}
            >
              {authSession.signingInEmail && <Loader2 className="w-4 h-4 animate-spin" />}
              {authSession.signingInEmail
                ? hi
                  ? 'साइन इन हो रहा है…'
                  : 'Signing in…'
                : hi
                ? 'ईमेल से साइन इन करें'
                : 'Sign in with Email'}
            </button>

            <div className="text-center pt-0.5">
              <button
                type="button"
                onClick={() => switchTab('link')}
                className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--fm-accent)] hover:underline cursor-pointer"
              >
                <KeyRound className="w-3.5 h-3.5" />
                {hi
                  ? 'Google-only खाता है? ईमेल/पासवर्ड साइन-इन सेट करें'
                  : 'Using Google only? Set up email/password login'}
              </button>
            </div>
          </form>
        )}

        {tab === 'register' && (
          <form onSubmit={handleRegister} className="space-y-4" noValidate>
            <div>
              <label htmlFor="clinic-reg-name" className={CLINIC_LABEL}>
                {hi ? 'स्वामी / मुख्य चिकित्सक का नाम' : 'Owner full name'}
              </label>
              <input
                id="clinic-reg-name"
                type="text"
                autoComplete="name"
                value={fullName}
                onChange={(e) => setFullName(e.target.value)}
                placeholder={hi ? 'डॉ. अनन्या शर्मा' : 'Dr. Ananya Sharma'}
                className={CLINIC_INPUT}
              />
            </div>

            <div>
              <label htmlFor="clinic-reg-email" className={CLINIC_LABEL}>
                {hi ? 'ईमेल पता' : 'Email address'}
              </label>
              <input
                id="clinic-reg-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@clinic.example"
                className={CLINIC_INPUT}
              />
            </div>

            <div>
              <label htmlFor="clinic-reg-password" className={CLINIC_LABEL}>
                {hi ? 'पासवर्ड (कम से कम 8 अक्षर, अक्षर + अंक)' : 'Password (min 8 chars, letters + numbers)'}
              </label>
              <div className="relative">
                <input
                  id="clinic-reg-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={password}
                  onChange={(e) => setPassword(e.target.value)}
                  placeholder="••••••••"
                  className={`${CLINIC_INPUT} pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowPassword((v) => !v)}
                  aria-label={showPassword ? 'Hide password' : 'Show password'}
                  className="absolute inset-y-0 right-0 px-3 flex items-center text-[var(--fm-muted)] hover:text-[var(--fm-text)] cursor-pointer"
                >
                  {showPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <div>
              <label htmlFor="clinic-reg-confirm" className={CLINIC_LABEL}>
                {hi ? 'पासवर्ड की पुष्टि करें' : 'Confirm password'}
              </label>
              <div className="relative">
                <input
                  id="clinic-reg-confirm"
                  type={showConfirmPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className={`${CLINIC_INPUT} pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirmPassword((v) => !v)}
                  aria-label={showConfirmPassword ? 'Hide confirm password' : 'Show confirm password'}
                  className="absolute inset-y-0 right-0 px-3 flex items-center text-[var(--fm-muted)] hover:text-[var(--fm-text)] cursor-pointer"
                >
                  {showConfirmPassword ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>

            <button
              type="submit"
              disabled={authSession.signingInEmail}
              className={`${CLINIC_BTN_PRIMARY} w-full`}
            >
              {authSession.signingInEmail && <Loader2 className="w-4 h-4 animate-spin" />}
              {hi ? 'खाता बनाएँ और ईमेल सत्यापित करें' : 'Create owner account'}
            </button>
          </form>
        )}

        {tab === 'reset' && (
          <form onSubmit={handleReset} className="space-y-4" noValidate>
            <p className="text-xs text-[var(--fm-muted)] leading-relaxed">
              {hi
                ? 'अपने पंजीकृत ईमेल पते को दर्ज करें। यदि खाता मौजूद है, तो हम पासवर्ड रीसेट लिंक भेजेंगे।'
                : 'Enter your registered email address and we will send a password reset link if an account exists.'}
            </p>
            <div>
              <label htmlFor="clinic-reset-email" className={CLINIC_LABEL}>
                {hi ? 'ईमेल पता' : 'Email address'}
              </label>
              <input
                id="clinic-reset-email"
                type="email"
                autoComplete="email"
                value={email}
                onChange={(e) => setEmail(e.target.value)}
                placeholder="owner@clinic.example"
                className={CLINIC_INPUT}
              />
            </div>
            <button type="submit" disabled={resetBusy} className={`${CLINIC_BTN_PRIMARY} w-full`}>
              {resetBusy && <Loader2 className="w-4 h-4 animate-spin" />}
              {hi ? 'रीसेट लिंक भेजें' : 'Send reset link'}
            </button>
          </form>
        )}

        {tab === 'link' && (
          <div className="space-y-4">
            <p className="text-xs text-[var(--fm-muted)] leading-relaxed">
              {hi
                ? 'यदि आपका FairMeds खाता पहले से Google से बना है, तो कोई नया खाता न बनाएँ। उसी UID, क्लिनिक स्वामित्व और अनुमतियों को सुरक्षित रखते हुए ईमेल/पासवर्ड साइन-इन जोड़ने के लिए ये 2 चरण पूरे करें:'
                : 'If your existing account was created with Google only, do not register a duplicate account. Link email/password login to the same Firebase user in 2 steps:'}
            </p>
            <ol className="space-y-2 text-xs text-[var(--fm-text-soft)] list-decimal list-inside bg-[var(--fm-surface-alt)] border border-[var(--fm-border)] rounded-xl p-3.5">
              <li>
                {hi
                  ? 'पहले अपने मौजूदा Google खाते से साइन इन करें।'
                  : 'Sign in with your existing Google account first.'}
              </li>
              <li>
                {hi
                  ? 'अगली स्क्रीन पर FairMeds के लिए एक नया पासवर्ड चुनें और जोड़ें।'
                  : 'On the next step, choose a new FairMeds password to link to that same account.'}
              </li>
            </ol>
            <div className={`${CLINIC_SURFACE_SOFT} p-3 text-[11px] text-[var(--fm-muted)] leading-relaxed`}>
              {hi
                ? 'सुरक्षा सूचना: कभी भी अपना Google पासवर्ड साझा या दर्ज न करें।'
                : 'Security note: Never enter or share your Google account password. You will set a separate FairMeds password after signing in with Google.'}
            </div>
            <button
              type="button"
              disabled={authSession.signingInGoogle}
              onClick={() => void handleStartGoogleLink()}
              className={`${CLINIC_BTN_PRIMARY} w-full`}
            >
              {authSession.signingInGoogle ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ShieldCheck className="w-4 h-4" />
              )}
              {authSession.signingInGoogle
                ? hi
                  ? 'Google खुल रहा है…'
                  : 'Opening Google…'
                : hi
                ? 'चरण 1: मौजूदा Google खाते से जारी रखें'
                : 'Step 1: Continue with existing Google account'}
            </button>
            {googleError && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] p-3 flex items-start gap-2.5 text-xs font-medium text-[var(--fm-danger-fg)]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <span>{googleError}</span>
              </div>
            )}
          </div>
        )}

        {tab !== 'reset' && tab !== 'link' && (
          <div className="space-y-3">
            <div className="flex items-center gap-3">
              <div className="h-px flex-1 bg-[var(--fm-border)]" />
              <span className="text-xs text-[var(--fm-muted)]">
                {hi ? 'या (वैकल्पिक)' : 'or (optional)'}
              </span>
              <div className="h-px flex-1 bg-[var(--fm-border)]" />
            </div>

            <button
              type="button"
              disabled={authSession.signingInGoogle}
              onClick={() => {
                onCancelEmailPasswordSetup?.();
                void authSession.signInWithGoogle();
              }}
              className={`${CLINIC_BTN_SECONDARY} w-full`}
            >
              {authSession.signingInGoogle ? (
                <Loader2 className="w-4 h-4 animate-spin" />
              ) : (
                <ShieldCheck className="w-4 h-4 text-[var(--fm-accent)]" />
              )}
              {authSession.signingInGoogle
                ? hi
                  ? 'Google खुल रहा है…'
                  : 'Opening Google…'
                : hi
                ? 'Google से जारी रखें'
                : 'Continue with Google'}
            </button>

            {googleError && (
              <div
                role="alert"
                className="rounded-xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] p-3 flex items-start gap-2.5 text-xs font-medium text-[var(--fm-danger-fg)]"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p>{googleError}</p>
                  {authSession.googleAuthError?.code === 'auth/unauthorized-domain' && (
                    <p className="opacity-90">
                      {hi
                        ? 'आप ऊपर ईमेल और पासवर्ड से सीधे साइन इन कर सकते हैं।'
                        : 'You can still sign in with Email and Password above.'}
                    </p>
                  )}
                </div>
              </div>
            )}
          </div>
        )}

        <div className={`${CLINIC_SURFACE_SOFT} p-3 text-[11px] text-[var(--fm-muted)] leading-relaxed`}>
          {hi
            ? 'आपके पासवर्ड सीधे Firebase Authentication में सुरक्षित रहते हैं और कभी भी Firestore या ब्राउज़र स्टोरेज में सहेजे नहीं जाते।'
            : 'Passwords are handled solely by Firebase Authentication and are never stored in Firestore or browser storage.'}
        </div>
      </div>

      <div className="text-center">
        <button
          type="button"
          onClick={onBack}
          className="inline-flex items-center gap-1.5 text-sm font-medium text-[var(--fm-muted)] hover:text-[var(--fm-text)] cursor-pointer"
        >
          <ArrowLeft className="w-4 h-4" />
          {hi ? 'कार्यस्थान चुनें' : 'Back to workspaces'}
        </button>
      </div>
    </div>
  );
};

interface ClinicEmailVerificationGateProps {
  lang: Language;
  email: string;
  authSession: AuthSessionState;
  onBack: () => void;
}

export const ClinicEmailVerificationGate: React.FC<ClinicEmailVerificationGateProps> = ({
  lang,
  email,
  authSession,
  onBack,
}) => {
  const hi = lang === 'hi';
  const [busy, setBusy] = useState<'check' | 'resend' | null>(null);
  const [notice, setNotice] = useState<string | null>(null);
  const [errorMsg, setErrorMsg] = useState<string | null>(null);

  const handleCheck = async () => {
    setBusy('check');
    setNotice(null);
    setErrorMsg(null);
    try {
      const refreshed = await authSession.refreshAuthUser();
      if (refreshed && !refreshed.emailVerified) {
        setNotice(
          hi
            ? 'ईमेल अभी सत्यापित नहीं हुआ है। कृपया इनबॉक्स में लिंक पर क्लिक करें और फिर से जाँचें।'
            : 'Your email is not verified yet. Click the link in your inbox, then check again.'
        );
      }
    } finally {
      setBusy(null);
    }
  };

  const handleResend = async () => {
    setBusy('resend');
    setNotice(null);
    setErrorMsg(null);
    try {
      const ok = await authSession.resendVerificationEmail();
      if (ok) {
        setNotice(
          hi
            ? 'नया सत्यापन ईमेल भेज दिया गया है। कृपया अपना इनबॉक्स और स्पैम फ़ोल्डर जाँचें।'
            : 'A fresh verification email has been sent. Check your inbox and spam folder.'
        );
      } else if (authSession.emailAuthError) {
        setErrorMsg(
          hi ? authSession.emailAuthError.userMessageHi : authSession.emailAuthError.userMessage
        );
      }
    } finally {
      setBusy(null);
    }
  };

  return (
    <div className="max-w-lg mx-auto py-12 px-4 fm-enter">
      <div className={`${CLINIC_CARD} p-6 sm:p-7 space-y-5`}>
        <div className="w-12 h-12 rounded-2xl bg-[var(--fm-warn-bg)] border border-[var(--fm-warn-border)] flex items-center justify-center">
          <MailCheck className="w-6 h-6 text-[var(--fm-warn-fg)]" />
        </div>
        <div className="space-y-1.5">
          <h1 className="font-display text-2xl font-semibold text-[var(--fm-text)]">
            {hi ? 'अपना ईमेल सत्यापित करें' : 'Verify your email address'}
          </h1>
          <p className="text-sm text-[var(--fm-muted)] leading-relaxed">
            {hi ? (
              <>
                सुरक्षा नियमों के अनुसार क्लिनिक रिकॉर्ड बनाने या बदलने से पहले{' '}
                <strong className="text-[var(--fm-text)]">{email}</strong> का सत्यापन आवश्यक है।
              </>
            ) : (
              <>
                Clinic security rules require a verified email address before creating or editing records. Open the link sent to{' '}
                <strong className="text-[var(--fm-text)]">{email}</strong>.
              </>
            )}
          </p>
        </div>

        {notice && (
          <div role="status" className="rounded-xl border border-[var(--fm-success-border)] bg-[var(--fm-success-bg)] p-3 text-sm font-medium text-[var(--fm-success-fg)]">
            {notice}
          </div>
        )}
        {(errorMsg || authSession.emailAuthError) && (
          <div role="alert" className="rounded-xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] p-3 text-sm font-medium text-[var(--fm-danger-fg)]">
            {errorMsg ||
              (hi
                ? authSession.emailAuthError?.userMessageHi
                : authSession.emailAuthError?.userMessage)}
          </div>
        )}

        <div className="flex flex-wrap gap-2.5">
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleCheck}
            className={CLINIC_BTN_PRIMARY}
          >
            {busy === 'check' ? (
              <Loader2 className="w-4 h-4 animate-spin" />
            ) : (
              <RefreshCw className="w-4 h-4" />
            )}
            {hi ? 'मैंने सत्यापित कर लिया' : "I've verified — check again"}
          </button>
          <button
            type="button"
            disabled={busy !== null}
            onClick={handleResend}
            className={CLINIC_BTN_SECONDARY}
          >
            {busy === 'resend' && <Loader2 className="w-4 h-4 animate-spin" />}
            {hi ? 'लिंक पुनः भेजें' : 'Resend verification email'}
          </button>
        </div>

        <div className="pt-3 border-t border-[var(--fm-border)] flex items-center justify-between gap-2">
          <button
            type="button"
            onClick={onBack}
            className="text-xs font-medium text-[var(--fm-muted)] hover:text-[var(--fm-text)] cursor-pointer"
          >
            {hi ? '← कार्यस्थान' : '← Workspaces'}
          </button>
          <button
            type="button"
            onClick={() => void authSession.signOutUser()}
            className="inline-flex items-center gap-1.5 text-xs font-medium text-[var(--fm-danger)] hover:underline cursor-pointer"
          >
            <LogOut className="w-3.5 h-3.5" />
            {hi ? 'साइन आउट' : 'Sign out'}
          </button>
        </div>
      </div>
    </div>
  );
};
