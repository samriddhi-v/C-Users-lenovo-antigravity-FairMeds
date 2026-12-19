import React, { useState } from 'react';
import {
  AlertCircle,
  ArrowLeft,
  Building2,
  CheckCircle2,
  ClipboardList,
  Languages,
  Loader2,
  LogOut,
  PackageSearch,
  RefreshCw,
  ShieldAlert,
  ShieldCheck,
  Truck,
  UserCheck,
  UserX,
} from 'lucide-react';
import type { AuthSessionState } from '../../hooks/useAuthSession';
import { classifyClinicError, type UseClinicStoreResult } from '../../hooks/useClinicStore';
import type { ThemeMode } from '../../types/account';
import type { ClinicRegistrationStatus, ClinicType } from '../../types/clinic';
import type { Language } from '../../types/fairmeds';
import { FairMedsLogoMark } from '../BotanicalGraphics';
import { ThemeSwitcher } from '../ThemeSwitcher';
import { ClinicWorkspaceArt } from '../workspace/WorkspaceIllustrations';
import { ClinicRegistrationForm } from './ClinicRegistrationForm';

interface ClinicWorkspaceProps {
  lang: Language;
  themeMode?: ThemeMode;
  reduceMotion?: boolean;
  authSession: AuthSessionState;
  clinic: UseClinicStoreResult;
  requestedClinicId?: string;
  onChangeLang: (next: Language) => void;
  onChangeTheme?: (next: ThemeMode) => void;
  onBack: () => void;
}

const CLINIC_TYPE_LABELS: Record<ClinicType, { en: string; hi: string }> = {
  general: { en: 'General clinic', hi: 'सामान्य क्लिनिक' },
  specialty: { en: 'Specialty clinic', hi: 'विशेषज्ञ क्लिनिक' },
  polyclinic: { en: 'Polyclinic', hi: 'पॉलीक्लिनिक' },
  nursing_home: { en: 'Nursing home', hi: 'नर्सिंग होम' },
  community_health: { en: 'Community health centre', hi: 'सामुदायिक स्वास्थ्य केंद्र' },
};

function statusPresentation(status: ClinicRegistrationStatus, hi: boolean) {
  switch (status) {
    case 'verified':
      return {
        label: hi ? 'सत्यापित (Verified)' : 'Verified',
        detail: hi
          ? 'यह क्लिनिक व्यवस्थापक द्वारा सत्यापित है।'
          : 'This clinic has been verified by platform review.',
        cls: 'bg-[var(--fm-success-bg)] border-[var(--fm-success-border)] text-[var(--fm-success-fg)]',
      };
    case 'submitted':
      return {
        label: hi ? 'जमा किया गया · सत्यापन लंबित' : 'Submitted · Pending verification',
        detail: hi
          ? 'आपका पंजीकरण जमा है। समीक्षा होने तक यह सत्यापित (Verified) नहीं है।'
          : 'Your registration has been submitted and awaits verification. It is not verified yet.',
        cls: 'bg-[var(--fm-warn-bg)] border-[var(--fm-warn-border)] text-[var(--fm-warn-fg)]',
      };
    case 'draft':
    default:
      return {
        label: hi ? 'ड्राफ़्ट · सत्यापन लंबित' : 'Draft · Not submitted',
        detail: hi
          ? 'आपका क्लिनिक रिकॉर्ड ड्राफ़्ट में सहेजा गया है। समीक्षा के लिए पंजीकरण जमा करें।'
          : 'Saved as a draft. Submit registration when you are ready for verification review.',
        cls: 'bg-[var(--fm-surface-alt)] border-[var(--fm-border-strong)] text-[var(--fm-heading)]',
      };
  }
}

export const ClinicWorkspace: React.FC<ClinicWorkspaceProps> = ({
  lang,
  themeMode,
  reduceMotion = false,
  authSession,
  clinic,
  requestedClinicId,
  onChangeLang,
  onChangeTheme,
  onBack,
}) => {
  const hi = lang === 'hi';
  const [justRegisteredStatus, setJustRegisteredStatus] = useState<'draft' | 'submitted' | null>(
    null
  );
  const [submittingDraft, setSubmittingDraft] = useState(false);
  const [actionError, setActionError] = useState<string | null>(null);

  const { user, authReady, signingIn, signingOut, signInError, signOutError, authListenerError } =
    authSession;

  const signedInLabel = user?.email || user?.displayName || null;
  const isViewingOwnTenant = !requestedClinicId || requestedClinicId === user?.uid;

  const handleRegister = async (input: Parameters<UseClinicStoreResult['createClinic']>[0]) => {
    setActionError(null);
    const created = await clinic.createClinic(input);
    const status = created.clinic.registrationStatus;
    if (status === 'draft' || status === 'submitted') {
      setJustRegisteredStatus(status);
    }
  };

  const handleSubmitDraft = async () => {
    if (submittingDraft || !clinic.clinicProfile || clinic.clinicProfile.registrationStatus !== 'draft') {
      return;
    }
    setActionError(null);
    setSubmittingDraft(true);
    try {
      await clinic.updateClinicProfile({ registrationStatus: 'submitted' });
      setJustRegisteredStatus('submitted');
    } catch (err) {
      setActionError(classifyClinicError(err).message);
    } finally {
      setSubmittingDraft(false);
    }
  };

  const handleSignOut = async () => {
    setJustRegisteredStatus(null);
    setActionError(null);
    await authSession.signOutUser();
  };

  const accountBar = user ? (
    <div className="rounded-2xl border border-[var(--fm-border)] bg-[var(--fm-surface)] p-4 flex flex-col sm:flex-row sm:items-center justify-between gap-3">
      <div className="min-w-0">
        <p className="text-[0.6875rem] uppercase tracking-[0.14em] font-semibold text-[var(--fm-accent)]">
          {hi ? 'साइन-इन खाता' : 'Signed-in account'}
        </p>
        <p className="text-sm font-semibold text-[var(--fm-heading)] truncate mt-0.5">
          {user.displayName || user.email || (hi ? 'Google उपयोगकर्ता' : 'Google user')}
        </p>
        {user.email && user.displayName && (
          <p className="text-xs text-[var(--fm-muted)] truncate">{user.email}</p>
        )}
      </div>
      <div className="flex flex-wrap items-center gap-2 shrink-0">
        <button
          type="button"
          onClick={clinic.retry}
          disabled={clinic.loading}
          className="fm-focus min-h-[38px] px-3 rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)] hover:bg-[var(--fm-hover)] text-xs font-medium text-[var(--fm-heading)] inline-flex items-center gap-1.5 disabled:opacity-60"
        >
          <RefreshCw className={`w-3.5 h-3.5 ${clinic.loading ? 'animate-spin' : ''}`} />
          <span>{hi ? 'ताज़ा करें' : 'Refresh'}</span>
        </button>
        <button
          type="button"
          onClick={() => void handleSignOut()}
          disabled={signingOut}
          className="fm-focus min-h-[38px] px-3 rounded-xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] text-xs font-semibold text-[var(--fm-danger-fg)] inline-flex items-center gap-1.5 disabled:opacity-60"
        >
          {signingOut ? (
            <Loader2 className="w-3.5 h-3.5 animate-spin" />
          ) : (
            <LogOut className="w-3.5 h-3.5" />
          )}
          <span>{hi ? 'साइन आउट' : 'Sign out'}</span>
        </button>
      </div>
    </div>
  ) : null;

  const renderBody = () => {
    // 1. Waiting for Firebase Auth readiness
    if (!authReady) {
      return (
        <div className="rounded-2xl border border-[var(--fm-border)] bg-[var(--fm-surface)] p-8 text-center space-y-3">
          <Loader2 className="w-6 h-6 animate-spin mx-auto text-[var(--fm-accent)]" />
          <p className="text-sm font-medium text-[var(--fm-heading)]">
            {hi ? 'आपका Google सत्र जाँचा जा रहा है…' : 'Checking your Google session…'}
          </p>
        </div>
      );
    }

    // 2. Signed out — Clinic Entry + Google Sign-In
    if (!user) {
      return (
        <div className="grid gap-8 lg:grid-cols-[1.2fr_0.8fr] items-start">
          <section className="fm-enter space-y-5">
            <div>
              <p className="text-xs font-semibold tracking-[0.16em] uppercase text-[var(--fm-accent)]">
                {hi ? 'क्लिनिक' : 'Clinic'}
              </p>
              <h1 className="font-display text-4xl text-[var(--fm-heading)] mt-2">
                {hi ? 'क्लिनिक डिस्पेंसरी' : 'Clinic dispensary'}
              </h1>
              <p className="mt-4 text-sm leading-relaxed text-[var(--fm-muted)]">
                {hi
                  ? 'क्लिनिक कार्यस्थान फॉर्मूलरी, दवा की आवश्यकता, रसीद और एक्सपायरी निगरानी के लिए है। यह फार्मेसी से पूरी तरह अलग है—यहाँ साइन इन करने से कोई फार्मेसी खाता नहीं बनता।'
                  : 'The clinic workspace is for formulary, department requirements, receipts, and expiry watch. It is separate from Pharmacy—signing in here does not create a demo Pharmacy record.'}
              </p>
            </div>

            {(authListenerError || signInError) && (
              <div
                role="alert"
                className="rounded-2xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] p-4 text-xs text-[var(--fm-danger-fg)] flex items-start gap-2.5"
              >
                <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
                <div className="space-y-1">
                  <p className="font-semibold">
                    {signInError?.isCancelled
                      ? hi
                        ? 'साइन-इन रद्द हुआ'
                        : 'Sign-in cancelled'
                      : hi
                      ? 'Google साइन-इन पूरा नहीं हुआ'
                      : 'Google sign-in failed'}
                  </p>
                  <p>
                    {authListenerError ||
                      (hi ? signInError?.userMessageHi : signInError?.userMessage)}
                  </p>
                </div>
              </div>
            )}

            <div className="rounded-2xl border border-[var(--fm-border)] bg-[var(--fm-surface)] p-5 space-y-4">
              <div>
                <p className="font-semibold text-[var(--fm-heading)] text-sm">
                  {hi ? 'पहुँच' : 'Access'}
                </p>
                <p className="mt-1 text-sm text-[var(--fm-muted)] leading-relaxed">
                  {hi
                    ? 'अपना क्लिनिक रिकॉर्ड खोलने या नया क्लिनिक पंजीकृत करने के लिए Google से साइन इन करें।'
                    : 'Sign in with Google to open your Clinic record or register a new Clinic. Authentication alone does not verify a clinic.'}
                </p>
              </div>
              <button
                type="button"
                disabled={signingIn}
                onClick={() => void authSession.signInWithGoogle()}
                className="fm-focus min-h-[44px] px-5 rounded-xl text-sm font-semibold bg-[var(--fm-primary-bg)] hover:bg-[var(--fm-primary-hover)] text-[var(--fm-primary-fg)] inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
              >
                {signingIn && <Loader2 className="w-4 h-4 animate-spin" />}
                <span>
                  {signingIn
                    ? hi
                      ? 'Google से जोड़ा जा रहा है…'
                      : 'Signing in with Google…'
                    : hi
                    ? 'Google से साइन इन करें'
                    : 'Sign in with Google'}
                </span>
              </button>
            </div>
          </section>

          <div className="fm-enter rounded-3xl border border-[var(--fm-border)] bg-[var(--fm-surface)] p-4 shadow-[var(--fm-shadow)]">
            <ClinicWorkspaceArt reduceMotion={reduceMotion} className="w-full h-auto" />
          </div>
        </div>
      );
    }

    // 3. Signed in — checking Clinic profile and membership
    if (clinic.loading) {
      return (
        <div className="space-y-4">
          {accountBar}
          <div className="rounded-2xl border border-[var(--fm-border)] bg-[var(--fm-surface)] p-8 text-center space-y-3">
            <Loader2 className="w-6 h-6 animate-spin mx-auto text-[var(--fm-accent)]" />
            <p className="text-sm font-semibold text-[var(--fm-heading)]">
              {hi ? 'क्लिनिक रिकॉर्ड और सदस्यता जाँची जा रही है…' : 'Checking your Clinic profile and membership…'}
            </p>
            <p className="text-xs text-[var(--fm-muted)]">
              {hi
                ? `${signedInLabel} के रूप में साइन-इन सफल है।`
                : `Signed in successfully as ${signedInLabel}.`}
            </p>
          </div>
        </div>
      );
    }

    // 4. Signed in — Error loading Clinic profile / membership
    if (clinic.error && !clinic.clinicProfile) {
      const isPermissionDenied = clinic.errorKind === 'permission_denied';
      return (
        <div className="space-y-5">
          {accountBar}

          <div className="rounded-2xl border border-[var(--fm-success-border)] bg-[var(--fm-success-bg)] p-4 text-xs text-[var(--fm-success-fg)] flex items-center gap-2.5">
            <CheckCircle2 className="w-4 h-4 shrink-0" />
            <span>
              {hi
                ? `Google साइन-इन सफल (${signedInLabel})। यह लॉगिन विफलता नहीं है।`
                : `Google sign-in succeeded (${signedInLabel}). This error is from loading Clinic data, not from login.`}
            </span>
          </div>

          <section
            role="alert"
            className="rounded-2xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] p-6 space-y-4 text-[var(--fm-danger-fg)]"
          >
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="space-y-2 text-sm">
                <h1 className="font-display text-2xl font-semibold">
                  {isPermissionDenied
                    ? hi
                      ? 'क्लिनिक रिकॉर्ड तक पहुँच अस्वीकृत'
                      : 'Unable to access Clinic record'
                    : hi
                    ? 'क्लिनिक रिकॉर्ड लोड नहीं हो सका'
                    : 'Could not load Clinic record'}
                </h1>
                <p className="text-xs leading-relaxed">
                  {clinic.errorMessage ||
                    (hi
                      ? 'क्लिनिक डेटा लोड करते समय समस्या आई। कृपया पुनः प्रयास करें।'
                      : 'An error occurred while reading your Clinic record. Please try again.')}
                </p>
                {isPermissionDenied && (
                  <p className="text-xs leading-relaxed opacity-90">
                    {isViewingOwnTenant
                      ? hi
                        ? 'ध्यान दें: लाइव Firebase प्रोजेक्ट में Section 9 के क्लिनिक सुरक्षा नियम अभी डिप्लॉय नहीं किए गए हैं, इसलिए क्लिनिक प्रोफ़ाइल और सदस्यता लाइव पढ़ी या बनाई नहीं जा सकती। स्थानीय जाँच के लिए Firestore Emulator का उपयोग करें।'
                        : 'Note: Section 9 Clinic security rules have not been deployed to the live Firebase project yet, so Clinic profile lookups and registration are blocked by Firestore. Use the local Firestore Emulator to test Clinic registration and access control without weakening live security.'
                      : hi
                      ? 'यह खाता इस क्लिनिक का सक्रिय सदस्य नहीं हो सकता, या क्लिनिक नियम अभी डिप्लॉय नहीं हैं।'
                      : 'This account may not be an active member of the requested Clinic, or the Clinic security rules may not be deployed yet.'}
                  </p>
                )}
              </div>
            </div>

            <div className="flex flex-wrap items-center gap-2.5">
              <button
                type="button"
                onClick={clinic.retry}
                className="fm-focus min-h-[40px] px-4 rounded-xl bg-[var(--fm-primary-bg)] hover:bg-[var(--fm-primary-hover)] text-[var(--fm-primary-fg)] text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{hi ? 'पुनः प्रयास करें' : 'Retry'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                disabled={signingOut}
                className="fm-focus min-h-[40px] px-4 rounded-xl border border-current/30 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{hi ? 'साइन आउट' : 'Sign out'}</span>
              </button>
            </div>
          </section>
        </div>
      );
    }

    // 5. Signed in — No Clinic profile exists (explicit registration flow)
    if (clinic.profileLoaded && clinic.memberLoaded && !clinic.clinicProfile) {
      if (!isViewingOwnTenant) {
        return (
          <div className="space-y-5">
            {accountBar}
            <section className="rounded-2xl border border-[var(--fm-border)] bg-[var(--fm-surface)] p-6 space-y-3">
              <div className="flex items-start gap-3">
                <UserX className="w-5 h-5 text-[var(--fm-terracotta)] shrink-0 mt-0.5" />
                <div className="space-y-1.5">
                  <h1 className="font-display text-2xl text-[var(--fm-heading)]">
                    {hi ? 'क्लिनिक नहीं मिला या सदस्यता नहीं है' : 'Clinic not found or access unavailable'}
                  </h1>
                  <p className="text-sm text-[var(--fm-muted)]">
                    {hi
                      ? 'अनुरोधित क्लिनिक रिकॉर्ड इस खाते के लिए उपलब्ध नहीं है।'
                      : 'The requested Clinic record is not available for this account.'}
                  </p>
                </div>
              </div>
              <button
                type="button"
                onClick={onBack}
                className="fm-focus min-h-[40px] px-4 rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)] text-xs font-semibold text-[var(--fm-heading)]"
              >
                {hi ? 'सभी कार्यस्थान' : 'All workspaces'}
              </button>
            </section>
          </div>
        );
      }

      return (
        <div className="space-y-6">
          {accountBar}

          <div className="space-y-2">
            <p className="text-xs font-semibold tracking-[0.16em] uppercase text-[var(--fm-accent)]">
              {hi ? 'क्लिनिक पंजीकरण' : 'Clinic registration'}
            </p>
            <h1 className="font-display text-3xl sm:text-4xl text-[var(--fm-heading)]">
              {hi ? 'अपना क्लिनिक पंजीकृत करें' : 'Register your Clinic'}
            </h1>
            <p className="text-sm text-[var(--fm-muted)] max-w-2xl leading-relaxed">
              {hi
                ? `${signedInLabel} से साइन-इन सफल है, लेकिन इस खाते से अभी कोई क्लिनिक जुड़ा नहीं है। शुरुआत करने के लिए नीचे विवरण भरें।`
                : `You are signed in as ${signedInLabel}, and no Clinic record exists for this account yet. Complete the form below to create your Clinic profile.`}
            </p>
          </div>

          <ClinicRegistrationForm
            lang={lang}
            defaultEmail={user.email}
            defaultOwnerName={user.displayName}
            onRegister={handleRegister}
            onRefreshExisting={clinic.retry}
          />
        </div>
      );
    }

    const profile = clinic.clinicProfile;
    const member = clinic.currentMember;

    // 6. Signed in — Clinic exists, but user is neither owner nor a member
    if (profile && !clinic.isOwner && !member) {
      return (
        <div className="space-y-5">
          {accountBar}
          <section className="rounded-2xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] p-6 space-y-3 text-[var(--fm-danger-fg)]">
            <div className="flex items-start gap-3">
              <UserX className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="space-y-1">
                <h1 className="font-display text-2xl font-semibold">
                  {hi ? 'इस क्लिनिक की सदस्यता नहीं है' : 'Not a member of this Clinic'}
                </h1>
                <p className="text-xs leading-relaxed">
                  {hi
                    ? `${signedInLabel} इस क्लिनिक के सक्रिय सदस्यों में शामिल नहीं है। कृपया क्लिनिक मालिक से पहुँच का अनुरोध करें या सही खाते से साइन इन करें।`
                    : `${signedInLabel} is not listed as a member of this Clinic. Ask the Clinic owner for access or sign out and switch accounts.`}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={clinic.retry}
                className="fm-focus min-h-[38px] px-3.5 rounded-xl border border-current/30 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{hi ? 'फिर जाँचें' : 'Check again'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="fm-focus min-h-[38px] px-3.5 rounded-xl bg-[var(--fm-primary-bg)] text-[var(--fm-primary-fg)] text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{hi ? 'साइन आउट' : 'Sign out'}</span>
              </button>
            </div>
          </section>
        </div>
      );
    }

    // 7. Signed in — Member exists, but membership is inactive
    if (profile && member && !member.active) {
      return (
        <div className="space-y-5">
          {accountBar}
          <section className="rounded-2xl border border-[var(--fm-warn-border)] bg-[var(--fm-warn-bg)] p-6 space-y-4 text-[var(--fm-warn-fg)]">
            <div className="flex items-start gap-3">
              <ShieldAlert className="w-5 h-5 shrink-0 mt-0.5" />
              <div className="space-y-1.5">
                <h1 className="font-display text-2xl font-semibold">
                  {hi ? 'क्लिनिक सदस्यता निष्क्रिय है' : 'Clinic membership inactive'}
                </h1>
                <p className="text-sm leading-relaxed">
                  {hi
                    ? `${profile.name} में आपकी सदस्यता (${member.role}) अभी निष्क्रिय कर दी गई है। इसलिए डिस्पेंसरी रिकॉर्ड बंद हैं।`
                    : `Your membership (${member.role}${member.department ? ` · ${member.department}` : ''}) at ${profile.name} has been deactivated. Access to Clinic records is paused until an owner reactivates your account.`}
                </p>
              </div>
            </div>
            <div className="flex flex-wrap gap-2">
              <button
                type="button"
                onClick={clinic.retry}
                className="fm-focus min-h-[38px] px-4 rounded-xl border border-current/30 text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <RefreshCw className="w-3.5 h-3.5" />
                <span>{hi ? 'स्थिति पुनः जाँचें' : 'Check status again'}</span>
              </button>
              <button
                type="button"
                onClick={() => void handleSignOut()}
                className="fm-focus min-h-[38px] px-4 rounded-xl bg-[var(--fm-primary-bg)] text-[var(--fm-primary-fg)] text-xs font-semibold inline-flex items-center gap-1.5"
              >
                <LogOut className="w-3.5 h-3.5" />
                <span>{hi ? 'साइन आउट' : 'Sign out'}</span>
              </button>
            </div>
          </section>
        </div>
      );
    }

    // 8. Signed in — Active Owner or Active Member -> Clinic Overview / Dashboard Entry
    if (!profile) {
      return null;
    }

    const statusInfo = statusPresentation(profile.registrationStatus, hi);
    const typeLabel = hi
      ? CLINIC_TYPE_LABELS[profile.clinicType].hi
      : CLINIC_TYPE_LABELS[profile.clinicType].en;
    const roleLabel = clinic.isOwner ? 'Owner' : member?.role || 'Member';

    return (
      <div className="space-y-6">
        {accountBar}

        {signOutError && (
          <div className="rounded-xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] p-3 text-xs text-[var(--fm-danger-fg)]">
            {signOutError}
          </div>
        )}

        {justRegisteredStatus && (
          <div
            role="status"
            className="rounded-2xl border border-[var(--fm-success-border)] bg-[var(--fm-success-bg)] p-4 text-xs text-[var(--fm-success-fg)] flex items-start gap-2.5"
          >
            <CheckCircle2 className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-0.5">
              <p className="font-semibold">
                {justRegisteredStatus === 'submitted'
                  ? hi
                    ? 'क्लिनिक पंजीकरण जमा हो गया'
                    : 'Clinic registration submitted'
                  : hi
                  ? 'क्लिनिक ड्राफ़्ट सहेजा गया'
                  : 'Clinic draft saved'}
              </p>
              <p>
                {hi
                  ? `वर्तमान सत्यापन स्थिति: ${statusInfo.label}। सत्यापन पूर्ण होने से पहले इसे Verified नहीं माना जाता।`
                  : `Current verification status: ${statusInfo.label}. Registration does not automatically verify a clinic.`}
              </p>
            </div>
          </div>
        )}

        {(actionError || (clinic.error && clinic.errorMessage)) && (
          <div
            role="alert"
            className="rounded-2xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] p-4 text-xs text-[var(--fm-danger-fg)] flex items-start gap-2.5"
          >
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <span>{actionError || clinic.errorMessage}</span>
          </div>
        )}

        {/* Clinic Hero Profile Summary */}
        <section className="rounded-3xl border border-[var(--fm-border)] bg-[var(--fm-surface)] p-6 shadow-[var(--fm-shadow)] space-y-5">
          <div className="flex flex-col sm:flex-row sm:items-start justify-between gap-4">
            <div className="space-y-1.5 min-w-0">
              <p className="text-xs font-semibold tracking-[0.16em] uppercase text-[var(--fm-accent)]">
                {hi ? 'क्लिनिक कार्यस्थान' : 'Clinic workspace'}
              </p>
              <h1 className="font-display text-3xl sm:text-4xl text-[var(--fm-heading)] break-words">
                {profile.name}
              </h1>
              <p className="text-sm text-[var(--fm-muted)]">
                {typeLabel}
                {profile.specialty ? ` · ${profile.specialty}` : ''} · {profile.city}
                {profile.state ? `, ${profile.state}` : ''}
              </p>
            </div>

            <div className={`rounded-2xl border px-3.5 py-2 text-xs font-semibold inline-flex items-center gap-2 shrink-0 ${statusInfo.cls}`}>
              {profile.registrationStatus === 'verified' ? (
                <ShieldCheck className="w-4 h-4 shrink-0" />
              ) : (
                <Building2 className="w-4 h-4 shrink-0" />
              )}
              <span>{statusInfo.label}</span>
            </div>
          </div>

          <p className="text-xs text-[var(--fm-muted)] leading-relaxed">{statusInfo.detail}</p>

          <dl className="grid gap-4 sm:grid-cols-2 lg:grid-cols-4 pt-3 border-t border-[var(--fm-border)] text-xs">
            <div>
              <dt className="text-[var(--fm-muted)]">
                {hi ? 'पंजीकरण संख्या' : 'Registration No.'}
              </dt>
              <dd className="mt-0.5 font-mono font-semibold text-[var(--fm-heading)]">
                {profile.registrationNo}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--fm-muted)]">GST</dt>
              <dd className="mt-0.5 font-medium text-[var(--fm-heading)]">
                {profile.gstExempt
                  ? hi
                    ? 'GST मुक्त (Exempt)'
                    : 'GST Exempt'
                  : profile.gstin || (hi ? 'उपलब्ध नहीं' : 'Not provided')}
              </dd>
            </div>
            <div>
              <dt className="text-[var(--fm-muted)]">
                {hi ? 'आपकी भूमिका' : 'Your role'}
              </dt>
              <dd className="mt-0.5 inline-flex items-center gap-1.5 font-semibold text-[var(--fm-heading)] capitalize">
                <UserCheck className="w-3.5 h-3.5 text-[var(--fm-accent)]" />
                <span>{roleLabel}</span>
              </dd>
            </div>
            <div>
              <dt className="text-[var(--fm-muted)]">
                {hi ? 'सदस्यता स्थिति' : 'Membership'}
              </dt>
              <dd className="mt-0.5 font-semibold text-[var(--fm-success-fg)]">
                {hi ? 'सक्रिय (Active)' : 'Active'}
              </dd>
            </div>
          </dl>

          <div className="grid gap-3 sm:grid-cols-2 text-xs text-[var(--fm-muted)] pt-2 border-t border-[var(--fm-border)]">
            <p>
              <strong className="text-[var(--fm-heading)]">{hi ? 'पता:' : 'Address:'}</strong>{' '}
              {profile.address}, {profile.city}
              {profile.state ? `, ${profile.state}` : ''}
              {profile.pinCode ? ` – ${profile.pinCode}` : ''}
            </p>
            <p>
              <strong className="text-[var(--fm-heading)]">{hi ? 'संपर्क:' : 'Contact:'}</strong>{' '}
              {profile.phone}
              {profile.email ? ` · ${profile.email}` : ''}
            </p>
          </div>

          {clinic.isOwner && profile.registrationStatus === 'draft' && (
            <div className="pt-2">
              <button
                type="button"
                disabled={submittingDraft}
                onClick={() => void handleSubmitDraft()}
                className="fm-focus min-h-[42px] px-5 rounded-xl bg-[var(--fm-primary-bg)] hover:bg-[var(--fm-primary-hover)] text-[var(--fm-primary-fg)] text-xs font-semibold inline-flex items-center gap-2 disabled:opacity-60"
              >
                {submittingDraft ? (
                  <Loader2 className="w-4 h-4 animate-spin" />
                ) : (
                  <CheckCircle2 className="w-4 h-4" />
                )}
                <span>{hi ? 'सत्यापन के लिए पंजीकरण जमा करें' : 'Submit registration for review'}</span>
              </button>
            </div>
          )}
        </section>

        {/* Next Phase Overview (Strictly no mock inventory / no Pharmacy leakage) */}
        <section className="space-y-3">
          <div className="flex items-center justify-between gap-2">
            <h2 className="font-display text-xl font-semibold text-[var(--fm-heading)]">
              {hi ? 'डिस्पेंसरी मॉड्यूल' : 'Dispensary modules'}
            </h2>
            <span className="text-xs text-[var(--fm-muted)]">
              {hi ? 'Phase C1-B में उपलब्ध होंगे' : 'Scheduled for Phase C1-B'}
            </span>
          </div>

          <div className="grid gap-4 md:grid-cols-3">
            {[
              {
                icon: PackageSearch,
                title: hi ? 'फॉर्मूलरी और बैच' : 'Formulary & batches',
                desc: hi
                  ? 'क्लिनिक की आंतरिक दवा सूची, बैच मात्रा और एक्सपायरी निगरानी।'
                  : 'Internal clinic medicine list, batch quantities, and expiry tracking.',
              },
              {
                icon: ClipboardList,
                title: hi ? 'विभाग आवश्यकताएँ' : 'Department requisitions',
                desc: hi
                  ? 'OPD, आपातकाल और अन्य विभागों से दवा अनुरोध और स्वीकृति।'
                  : 'Medicine indents by department with urgency levels and approvals.',
              },
              {
                icon: Truck,
                title: hi ? 'सप्लायर ऑर्डर व रसीद' : 'Supplier orders & receipts',
                desc: hi
                  ? 'खरीद ऑर्डर, आंशिक प्राप्ति (line-item receiving) और विवाद रिकॉर्ड।'
                  : 'Purchase orders, line-item receiving, and delivery confirmation.',
              },
            ].map((item) => {
              const Icon = item.icon;
              return (
                <div
                  key={item.title}
                  className="rounded-2xl border border-[var(--fm-border)] bg-[var(--fm-surface)] p-5 space-y-2"
                >
                  <Icon className="w-5 h-5 text-[var(--fm-accent)]" />
                  <h3 className="font-display text-lg font-semibold text-[var(--fm-heading)]">
                    {item.title}
                  </h3>
                  <p className="text-xs text-[var(--fm-muted)] leading-relaxed">{item.desc}</p>
                </div>
              );
            })}
          </div>
        </section>
      </div>
    );
  };

  return (
    <div
      className={`min-h-screen fm-texture text-[var(--fm-text)] ${
        reduceMotion ? 'motion-reduce' : ''
      }`}
    >
      <header className="sticky top-0 z-30 border-b border-[var(--fm-border)] bg-[var(--fm-header)] backdrop-blur-sm">
        <div className="max-w-[1040px] mx-auto px-4 sm:px-6 min-h-[64px] py-2 flex items-center justify-between gap-3">
          <button
            type="button"
            onClick={onBack}
            className="fm-focus inline-flex items-center gap-2 min-w-0"
          >
            <FairMedsLogoMark className="w-8 h-8 shrink-0" />
            <span className="font-display text-xl font-bold text-[var(--fm-heading)]">
              FairMeds
            </span>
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

      <main className="max-w-[1040px] mx-auto px-4 sm:px-6 py-8 sm:py-10 space-y-6">
        <button
          type="button"
          onClick={onBack}
          className="fm-focus inline-flex items-center gap-1.5 text-sm font-medium text-[var(--fm-accent)] hover:underline"
        >
          <ArrowLeft className="w-4 h-4" />
          {hi ? 'सभी कार्यस्थान' : 'All workspaces'}
        </button>

        {renderBody()}
      </main>
    </div>
  );
};
