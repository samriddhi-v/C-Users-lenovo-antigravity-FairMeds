import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  Eye,
  EyeOff,
  KeyRound,
  Loader2,
  ShieldCheck,
} from 'lucide-react';
import { validateNewPassword } from '../../lib/firebase';
import type { AuthSessionState } from '../../hooks/useAuthSession';
import type { Language } from '../../types/fairmeds';
import {
  CLINIC_BTN_PRIMARY,
  CLINIC_BTN_SECONDARY,
  CLINIC_CARD,
  CLINIC_INPUT,
  CLINIC_LABEL,
  CLINIC_SURFACE_SOFT,
  statusChipClass,
} from './clinicUi';

interface ClinicLinkPasswordCardProps {
  lang: Language;
  authSession: AuthSessionState;
  /** Optional continuation button rendered in standalone post-Google setup mode. */
  onContinue?: () => void;
  continueLabel?: string;
  /** When true, wraps card cleanly for standalone centered flow after Google sign-in. */
  standalone?: boolean;
}

/**
 * Allows an authenticated Google-only Firebase user to link an Email/Password
 * credential to their EXISTING account (preserving UID, email, Clinic ownership,
 * member records, and permissions). Never creates a duplicate account.
 */
export const ClinicLinkPasswordCard: React.FC<ClinicLinkPasswordCardProps> = ({
  lang,
  authSession,
  onContinue,
  continueLabel,
  standalone = false,
}) => {
  const hi = lang === 'hi';
  const email = authSession.user?.email || '';
  const hasGoogle = authSession.hasGoogleProvider;
  const hasPassword = authSession.hasPasswordProvider;

  const [newPassword, setNewPassword] = useState('');
  const [confirmPassword, setConfirmPassword] = useState('');
  const [showPassword, setShowPassword] = useState(false);
  const [showConfirm, setShowConfirm] = useState(false);
  const [localError, setLocalError] = useState<string | null>(null);
  const [needsReauth, setNeedsReauth] = useState(false);
  const [reauthVerified, setReauthVerified] = useState(false);
  const [successMsg, setSuccessMsg] = useState<string | null>(null);

  const handleLink = async (e: React.FormEvent) => {
    e.preventDefault();
    setLocalError(null);
    setSuccessMsg(null);
    authSession.clearEmailAuthError();
    authSession.clearGoogleAuthError();

    const pwErr = validateNewPassword(newPassword, confirmPassword);
    if (!pwErr.valid) {
      setLocalError(hi ? pwErr.messageHi || pwErr.messageEn || null : pwErr.messageEn || null);
      return;
    }

    const res = await authSession.linkEmailPassword(newPassword);
    if (res.ok) {
      setNewPassword('');
      setConfirmPassword('');
      setNeedsReauth(false);
      setReauthVerified(false);
      setSuccessMsg(
        hi
          ? 'ईमेल/पासवर्ड साइन-इन आपके मौजूदा Google खाते से सफलतापूर्वक जुड़ गया है। अब आप उसी खाते में ईमेल और पासवर्ड या Google — दोनों से साइन इन कर सकते हैं।'
          : 'Email/password login is now linked to your existing account. You can sign in with either email/password or Google using the same account.'
      );
      return;
    }

    if (res.requiresRecentLogin) {
      setNeedsReauth(true);
      setReauthVerified(false);
    }

    if (res.error) {
      setLocalError(hi ? res.error.userMessageHi : res.error.userMessage);
    }
  };

  const handleReauth = async () => {
    setLocalError(null);
    authSession.clearGoogleAuthError();
    const res = await authSession.reauthenticateWithGoogle();
    if (res.ok) {
      setNeedsReauth(false);
      setReauthVerified(true);
      setSuccessMsg(
        hi
          ? 'Google पहचान पुनः सत्यापित हो गई है। अब पासवर्ड जोड़ने के लिए नीचे बटन दबाएँ।'
          : 'Google account re-verified. Click "Link email/password login" below to finish.'
      );
    } else if (res.error) {
      setLocalError(hi ? res.error.userMessageHi : res.error.userMessage);
    }
  };

  const content = (
    <div className={`${CLINIC_CARD} p-6 space-y-5`}>
      <div className="flex flex-wrap items-start justify-between gap-3">
        <div className="flex items-start gap-3 min-w-0">
          <div className="w-10 h-10 rounded-xl bg-[var(--fm-info-bg)] border border-[var(--fm-info-border)] flex items-center justify-center shrink-0">
            <KeyRound className="w-5 h-5 text-[var(--fm-info-fg)]" />
          </div>
          <div className="min-w-0">
            <h2 className="text-base font-semibold text-[var(--fm-text)]">
              {hi ? 'साइन-इन तरीके और ईमेल/पासवर्ड सेटअप' : 'Set up email/password login'}
            </h2>
            <p className="text-xs text-[var(--fm-muted)] mt-0.5 leading-relaxed">
              {hi
                ? 'उसी मौजूदा Firebase खाते (UID, क्लिनिक स्वामित्व और अनुमतियाँ सुरक्षित रखते हुए) में पासवर्ड जोड़ें।'
                : 'Link a FairMeds password to your existing account while preserving your UID, Clinic ownership, and permissions.'}
            </p>
          </div>
        </div>
      </div>

      <div className="flex flex-wrap items-center gap-2 text-xs">
        <span className={`px-2.5 py-1 rounded-md font-medium ${statusChipClass(hasGoogle ? 'sage' : 'neutral')}`}>
          {hasGoogle ? (hi ? 'Google: जुड़ा है' : 'Google: Linked') : hi ? 'Google: जुड़ा नहीं' : 'Google: Not linked'}
        </span>
        <span className={`px-2.5 py-1 rounded-md font-medium ${statusChipClass(hasPassword ? 'sage' : 'amber')}`}>
          {hasPassword
            ? hi
              ? 'ईमेल/पासवर्ड: जुड़ा है'
              : 'Email & password: Linked'
            : hi
            ? 'ईमेल/पासवर्ड: सेट नहीं'
            : 'Email & password: Not set up'}
        </span>
      </div>

      {successMsg && (
        <div
          role="status"
          className="rounded-xl border border-[var(--fm-success-border)] bg-[var(--fm-success-bg)] p-3 flex items-start gap-2.5 text-sm font-medium text-[var(--fm-success-fg)]"
        >
          <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{successMsg}</span>
        </div>
      )}

      {localError && (
        <div
          role="alert"
          className="rounded-xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] p-3 flex items-start gap-2.5 text-sm font-medium text-[var(--fm-danger-fg)]"
        >
          <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
          <span>{localError}</span>
        </div>
      )}

      {hasPassword ? (
        <div className="space-y-4">
          <div className={`${CLINIC_SURFACE_SOFT} p-3.5 text-xs text-[var(--fm-text-soft)] leading-relaxed flex items-start gap-2.5`}>
            <ShieldCheck className="w-4 h-4 text-[var(--fm-accent)] shrink-0 mt-0.5" />
            <span>
              {hi ? (
                <>
                  <strong>{email}</strong> के लिए ईमेल/पासवर्ड साइन-इन पहले से सक्रिय है। कोई डुप्लिकेट खाता नहीं बनाया गया।
                </>
              ) : (
                <>
                  Email/password login is already linked for <strong>{email}</strong>. You can sign in using your email and password or Google.
                </>
              )}
            </span>
          </div>
          {onContinue && (
            <div className="flex justify-end">
              <button type="button" onClick={onContinue} className={CLINIC_BTN_PRIMARY}>
                {continueLabel || (hi ? 'क्लिनिक में जाएँ' : 'Continue to Clinic')}
              </button>
            </div>
          )}
        </div>
      ) : !hasGoogle ? (
        <div className={`${CLINIC_SURFACE_SOFT} p-3.5 text-xs text-[var(--fm-muted)] leading-relaxed`}>
          {hi
            ? 'इस खाते से Google जुड़ा नहीं है। ईमेल/पासवर्ड जोड़ने के लिए पहले अपने Google खाते से साइन इन करें।'
            : 'This session is not authenticated via Google. Sign in with your existing Google account first to link an email/password credential.'}
        </div>
      ) : (
        <form onSubmit={handleLink} className="space-y-4" noValidate>
          <div>
            <label className={CLINIC_LABEL}>{hi ? 'खाते का ईमेल (अपरिवर्तनीय)' : 'Account email (existing account)'}</label>
            <input
              type="email"
              value={email}
              disabled
              readOnly
              className={`${CLINIC_INPUT} opacity-80 cursor-not-allowed`}
            />
          </div>

          <div className={`${CLINIC_SURFACE_SOFT} p-3 text-xs text-[var(--fm-muted)] leading-relaxed`}>
            {hi
              ? 'महत्वपूर्ण: यहाँ अपना Google पासवर्ड दर्ज न करें। FairMeds में साइन इन करने के लिए एक नया, अलग पासवर्ड चुनें।'
              : 'Important: Do NOT enter your Google account password. Choose a new, separate password for signing in to FairMeds.'}
          </div>

          <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
            <div>
              <label htmlFor="clinic-link-password" className={CLINIC_LABEL}>
                {hi ? 'नया पासवर्ड' : 'New FairMeds password'}
              </label>
              <div className="relative">
                <input
                  id="clinic-link-password"
                  type={showPassword ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={newPassword}
                  onChange={(e) => setNewPassword(e.target.value)}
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
              <label htmlFor="clinic-link-confirm" className={CLINIC_LABEL}>
                {hi ? 'पासवर्ड की पुष्टि करें' : 'Confirm password'}
              </label>
              <div className="relative">
                <input
                  id="clinic-link-confirm"
                  type={showConfirm ? 'text' : 'password'}
                  autoComplete="new-password"
                  value={confirmPassword}
                  onChange={(e) => setConfirmPassword(e.target.value)}
                  placeholder="••••••••"
                  className={`${CLINIC_INPUT} pr-10`}
                />
                <button
                  type="button"
                  onClick={() => setShowConfirm((v) => !v)}
                  aria-label={showConfirm ? 'Hide confirm password' : 'Show confirm password'}
                  className="absolute inset-y-0 right-0 px-3 flex items-center text-[var(--fm-muted)] hover:text-[var(--fm-text)] cursor-pointer"
                >
                  {showConfirm ? <EyeOff className="w-4 h-4" /> : <Eye className="w-4 h-4" />}
                </button>
              </div>
            </div>
          </div>

          <p className="text-[11px] text-[var(--fm-muted)]">
            {hi
              ? 'कम से कम 8 अक्षर, जिसमें कम से कम एक अक्षर और एक अंक शामिल हो।'
              : 'Use at least 8 characters with at least one letter and one number.'}
          </p>

          {needsReauth && !reauthVerified && (
            <div className="rounded-xl border border-[var(--fm-warn-border)] bg-[var(--fm-warn-bg)] p-3 flex flex-wrap items-center justify-between gap-2 text-xs">
              <span className="font-medium text-[var(--fm-warn-fg)]">
                {hi
                  ? 'आगे बढ़ने से पहले कृपया Google पहचान की पुनः पुष्टि करें।'
                  : 'Re-verify your Google session to continue linking.'}
              </span>
              <button
                type="button"
                disabled={authSession.reauthenticatingGoogle}
                onClick={() => void handleReauth()}
                className={`${CLINIC_BTN_SECONDARY} min-h-[36px] text-xs`}
              >
                {authSession.reauthenticatingGoogle && <Loader2 className="w-3.5 h-3.5 animate-spin" />}
                {hi ? 'Google से पुनः पुष्टि करें' : 'Verify with Google'}
              </button>
            </div>
          )}

          <div className="flex flex-wrap items-center justify-end gap-2 pt-1">
            {onContinue && (
              <button type="button" onClick={onContinue} className={CLINIC_BTN_SECONDARY}>
                {hi ? 'अभी छोड़ें' : 'Skip for now'}
              </button>
            )}
            <button
              type="submit"
              disabled={authSession.linkingEmailPassword || authSession.reauthenticatingGoogle}
              className={CLINIC_BTN_PRIMARY}
            >
              {authSession.linkingEmailPassword && <Loader2 className="w-4 h-4 animate-spin" />}
              {authSession.linkingEmailPassword
                ? hi
                  ? 'पासवर्ड जोड़ा जा रहा है…'
                  : 'Linking password…'
                : hi
                ? 'ईमेल/पासवर्ड साइन-इन जोड़ें'
                : 'Link email/password login'}
            </button>
          </div>
        </form>
      )}
    </div>
  );

  if (standalone) {
    return (
      <div className="max-w-lg mx-auto py-10 px-4 space-y-5 fm-enter">
        <div className="text-center space-y-1.5">
          <h1 className="font-display text-2xl sm:text-3xl font-semibold text-[var(--fm-text)]">
            {hi ? 'ईमेल/पासवर्ड साइन-इन सेट करें' : 'Set up email/password login'}
          </h1>
          <p className="text-sm text-[var(--fm-muted)]">
            {hi
              ? 'चरण 2 / 2 — अपने Google खाते के लिए एक FairMeds पासवर्ड चुनें।'
              : 'Step 2 of 2 — Choose a FairMeds password for your existing Google account.'}
          </p>
        </div>
        {content}
      </div>
    );
  }

  return content;
};
