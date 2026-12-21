import React, { useState } from 'react';
import {
  AlertCircle,
  CheckCircle2,
  HelpCircle,
  Loader2,
  Lock,
  Plus,
  RotateCcw,
  ShieldCheck,
  UserCheck,
  UserX,
  X,
} from 'lucide-react';
import {
  ALL_CLINIC_PERMISSIONS,
  DEFAULT_CLINIC_ROLE_PERMISSIONS,
} from '../../lib/clinicStore';
import { classifyClinicError, type UseClinicStoreResult } from '../../hooks/useClinicStore';
import type { AuthSessionState } from '../../hooks/useAuthSession';
import { FontScaleControl } from '../FontScaleControl';
import { ThemeSwitcher } from '../ThemeSwitcher';
import { ClinicLinkPasswordCard } from './ClinicLinkPasswordCard';
import type {
  ClinicMemberRole,
  ClinicPermission,
  ClinicType,
} from '../../types/clinic';
import type { Language } from '../../types/fairmeds';
import type { FontScale, ThemeMode } from '../../types/account';
import {
  CLINIC_PERMISSION_LABELS,
  CLINIC_ROLE_LABELS,
  CLINIC_TYPE_LABELS,
} from '../../lib/clinicUtils';
import {
  CLINIC_BTN_DANGER,
  CLINIC_BTN_PRIMARY,
  CLINIC_BTN_SECONDARY,
  CLINIC_CARD,
  CLINIC_INPUT,
  CLINIC_LABEL,
  CLINIC_SECTION_HEADING,
  CLINIC_SURFACE_SOFT,
  CLINIC_TABLE_TD,
  CLINIC_TABLE_TH,
  statusChipClass,
} from './clinicUi';

interface ClinicAccountSectionProps {
  mode: 'profile' | 'staff' | 'settings' | 'help';
  lang: Language;
  themeMode: ThemeMode;
  fontScale?: FontScale;
  clinic: UseClinicStoreResult;
  isPreviewMode?: boolean;
  onResetDemo?: () => void;
  authSession?: AuthSessionState;
  onChangeLang: (lang: Language) => void;
  onChangeTheme: (mode: ThemeMode) => void;
  onChangeFontScale?: (next: FontScale) => void;
}

const CLINIC_TYPE_LIST: ClinicType[] = [
  'general',
  'specialty',
  'polyclinic',
  'nursing_home',
  'community_health',
];

export const ClinicAccountSection: React.FC<ClinicAccountSectionProps> = ({
  mode,
  lang,
  themeMode,
  fontScale = 'default',
  clinic,
  isPreviewMode = false,
  onResetDemo,
  authSession,
  onChangeLang,
  onChangeTheme,
  onChangeFontScale,
}) => {
  const hi = lang === 'hi';
  const profile = clinic.clinicProfile!;
  const canEditProfile = clinic.isOwner || clinic.hasPermission('manage_clinic');

  // Profile state
  const [name, setName] = useState(profile.name);
  const [clinicType, setClinicType] = useState<ClinicType>(profile.clinicType);
  const [specialty, setSpecialty] = useState(profile.specialty || '');
  const [registrationNo, setRegistrationNo] = useState(profile.registrationNo);
  const [gstExempt, setGstExempt] = useState(profile.gstExempt);
  const [gstin, setGstin] = useState(profile.gstin || '');
  const [address, setAddress] = useState(profile.address);
  const [city, setCity] = useState(profile.city);
  const [stateName, setStateName] = useState(profile.state || '');
  const [pinCode, setPinCode] = useState(profile.pinCode || '');
  const [phone, setPhone] = useState(profile.phone);
  const [email, setEmail] = useState(profile.email || '');

  // Settings state
  const [expiryAlertDays, setExpiryAlertDays] = useState(String(profile.expiryAlertDays));
  const [lowStockDefault, setLowStockDefault] = useState(String(profile.lowStockDefault));
  const [notificationsEnabled, setNotificationsEnabled] = useState(profile.notificationsEnabled);

  // Add staff modal state
  const [staffModalOpen, setStaffModalOpen] = useState(false);
  const [mUid, setMUid] = useState('');
  const [mName, setMName] = useState('');
  const [mEmail, setMEmail] = useState('');
  const [mPhone, setMPhone] = useState('');
  const [mDept, setMDept] = useState('');
  const [mRole, setMRole] = useState<Exclude<ClinicMemberRole, 'owner'>>('pharmacist');
  const [mPerms, setMPerms] = useState<ClinicPermission[]>(
    DEFAULT_CLINIC_ROLE_PERMISSIONS.pharmacist
  );

  const [busy, setBusy] = useState(false);
  const [confirmResetOpen, setConfirmResetOpen] = useState(false);
  const [feedback, setFeedback] = useState<{ type: 'ok' | 'err'; msg: string } | null>(null);

  const handleSaveProfile = async (submitForReview = false) => {
    setBusy(true);
    setFeedback(null);
    try {
      await clinic.updateClinicProfile({
        name: name.trim(),
        clinicType,
        specialty: specialty.trim() || null,
        registrationNo: registrationNo.trim(),
        gstExempt,
        gstin: gstExempt ? null : gstin.trim() || null,
        address: address.trim(),
        city: city.trim(),
        state: stateName.trim() || null,
        pinCode: pinCode.trim() || null,
        phone: phone.trim(),
        email: email.trim() || null,
        ...(submitForReview && profile.registrationStatus === 'draft'
          ? { registrationStatus: 'submitted' as const }
          : {}),
      });
      setFeedback({
        type: 'ok',
        msg: submitForReview
          ? hi
            ? 'प्रोफ़ाइल समीक्षा के लिए प्रस्तुत कर दी गई है।'
            : 'Profile submitted for verification review.'
          : hi
          ? 'क्लिनिक प्रोफ़ाइल सहेजी गई।'
          : 'Clinic profile saved.',
      });
    } catch (err) {
      setFeedback({ type: 'err', msg: classifyClinicError(err).message });
    } finally {
      setBusy(false);
    }
  };

  const handleSaveSettings = async (e: React.FormEvent) => {
    e.preventDefault();
    const exp = Number(expiryAlertDays);
    const low = Number(lowStockDefault);
    if (!Number.isFinite(exp) || exp < 7 || exp > 365 || !Number.isFinite(low) || low < 0) {
      setFeedback({
        type: 'err',
        msg: hi
          ? 'एक्सपायरी अलर्ट 7–365 दिन के बीच और कम स्टॉक ≥ 0 होना चाहिए।'
          : 'Expiry alert window must be 7–365 days and default low stock must be 0 or higher.',
      });
      return;
    }
    setBusy(true);
    setFeedback(null);
    try {
      await clinic.updateClinicProfile({
        expiryAlertDays: Math.round(exp),
        lowStockDefault: Math.round(low),
        notificationsEnabled,
        language: lang,
      });
      setFeedback({ type: 'ok', msg: hi ? 'सेटिंग्स सहेजी गईं।' : 'Clinic settings saved.' });
    } catch (err) {
      setFeedback({ type: 'err', msg: classifyClinicError(err).message });
    } finally {
      setBusy(false);
    }
  };

  const handleAddStaff = async (e: React.FormEvent) => {
    e.preventDefault();
    setBusy(true);
    setFeedback(null);
    try {
      await clinic.addClinicMember({
        uid: mUid.trim(),
        name: mName.trim(),
        email: mEmail.trim(),
        phone: mPhone.trim() || undefined,
        department: mDept.trim() || undefined,
        role: mRole,
        permissions: mPerms,
      });
      setStaffModalOpen(false);
      setMUid('');
      setMName('');
      setMEmail('');
      setMPhone('');
      setMDept('');
      setFeedback({ type: 'ok', msg: hi ? 'सदस्य जोड़ा गया।' : 'Team member added.' });
    } catch (err) {
      setFeedback({ type: 'err', msg: classifyClinicError(err).message });
    } finally {
      setBusy(false);
    }
  };

  const handleToggleActive = async (memberUid: string, active: boolean) => {
    setBusy(true);
    setFeedback(null);
    try {
      if (active) {
        await clinic.deactivateClinicMember(memberUid);
        setFeedback({ type: 'ok', msg: hi ? 'सदस्य निष्क्रिय किया गया।' : 'Member deactivated.' });
      } else {
        await clinic.updateClinicMember(memberUid, { active: true });
        setFeedback({ type: 'ok', msg: hi ? 'सदस्य पुनः सक्रिय किया गया।' : 'Member reactivated.' });
      }
    } catch (err) {
      setFeedback({ type: 'err', msg: classifyClinicError(err).message });
    } finally {
      setBusy(false);
    }
  };

  const banner = feedback && (
    <div
      role={feedback.type === 'err' ? 'alert' : 'status'}
      className={`rounded-xl border p-3 flex items-center gap-2.5 text-sm ${
        feedback.type === 'err'
          ? 'border-[var(--fm-danger)]/35 bg-[var(--fm-danger)]/10 text-[var(--fm-danger)]'
          : 'border-[var(--fm-accent)]/35 bg-[var(--fm-accent)]/10 text-[var(--fm-accent)]'
      }`}
    >
      {feedback.type === 'err' ? (
        <AlertCircle className="w-4 h-4 shrink-0" />
      ) : (
        <CheckCircle2 className="w-4 h-4 shrink-0" />
      )}
      <span className="flex-1">{feedback.msg}</span>
      <button type="button" onClick={() => setFeedback(null)} className="cursor-pointer">
        <X className="w-4 h-4" />
      </button>
    </div>
  );

  if (mode === 'profile') {
    return (
      <div className="space-y-6 max-w-3xl fm-enter">
        <div className="flex flex-wrap items-center justify-between gap-2">
          <div>
            <h1 className={CLINIC_SECTION_HEADING}>
              {hi ? 'क्लिनिक प्रोफ़ाइल' : 'Clinic profile'}
            </h1>
            <p className="text-sm text-[var(--fm-muted)] mt-1">
              {hi ? 'पंजीकरण विवरण और संपर्क जानकारी।' : 'Registration identity and contact details.'}
            </p>
          </div>
          <span
            className={`px-2.5 py-1 rounded-md text-xs font-medium ${statusChipClass(
              profile.registrationStatus === 'verified'
                ? 'sage'
                : profile.registrationStatus === 'submitted'
                ? 'amber'
                : 'neutral'
            )}`}
          >
            {profile.registrationStatus === 'verified'
              ? hi
                ? 'सत्यापित'
                : 'Verified'
              : profile.registrationStatus === 'submitted'
              ? hi
                ? 'समीक्षा में'
                : 'Submitted for review'
              : hi
              ? 'ड्राफ्ट'
              : 'Draft'}
          </span>
        </div>

        {banner}

        <div className={`${CLINIC_CARD} p-6 space-y-4`}>
          <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
            <div className="sm:col-span-2">
              <label className={CLINIC_LABEL}>{hi ? 'क्लिनिक का नाम' : 'Clinic name'}</label>
              <input disabled={!canEditProfile} type="text" value={name} onChange={(e) => setName(e.target.value)} className={CLINIC_INPUT} />
            </div>
            <div>
              <label className={CLINIC_LABEL}>{hi ? 'प्रकार' : 'Clinic type'}</label>
              <select disabled={!canEditProfile} value={clinicType} onChange={(e) => setClinicType(e.target.value as ClinicType)} className={CLINIC_INPUT}>
                {CLINIC_TYPE_LIST.map((t) => (
                  <option key={t} value={t}>
                    {CLINIC_TYPE_LABELS[t][lang]}
                  </option>
                ))}
              </select>
            </div>
            <div>
              <label className={CLINIC_LABEL}>{hi ? 'विशेषज्ञता' : 'Specialty'}</label>
              <input disabled={!canEditProfile} type="text" value={specialty} onChange={(e) => setSpecialty(e.target.value)} className={CLINIC_INPUT} />
            </div>
            <div>
              <label className={CLINIC_LABEL}>{hi ? 'पंजीकरण संख्या' : 'Registration number'}</label>
              <input disabled={!canEditProfile} type="text" value={registrationNo} onChange={(e) => setRegistrationNo(e.target.value)} className={CLINIC_INPUT} />
            </div>
            <div>
              <label className={CLINIC_LABEL}>{hi ? 'फ़ोन' : 'Phone'}</label>
              <input disabled={!canEditProfile} type="tel" value={phone} onChange={(e) => setPhone(e.target.value)} className={CLINIC_INPUT} />
            </div>
            <div>
              <label className={CLINIC_LABEL}>{hi ? 'ईमेल' : 'Email'}</label>
              <input disabled={!canEditProfile} type="email" value={email} onChange={(e) => setEmail(e.target.value)} className={CLINIC_INPUT} />
            </div>
            <div>
              <label className="inline-flex items-center gap-2 text-sm mt-6 cursor-pointer">
                <input disabled={!canEditProfile} type="checkbox" checked={gstExempt} onChange={(e) => setGstExempt(e.target.checked)} />
                {hi ? 'GST से छूट' : 'GST exempt'}
              </label>
            </div>
            {!gstExempt && (
              <div className="sm:col-span-2">
                <label className={CLINIC_LABEL}>GSTIN</label>
                <input disabled={!canEditProfile} type="text" value={gstin} onChange={(e) => setGstin(e.target.value)} className={`${CLINIC_INPUT} font-mono`} />
              </div>
            )}
            <div className="sm:col-span-2">
              <label className={CLINIC_LABEL}>{hi ? 'पता' : 'Address'}</label>
              <input disabled={!canEditProfile} type="text" value={address} onChange={(e) => setAddress(e.target.value)} className={CLINIC_INPUT} />
            </div>
            <div>
              <label className={CLINIC_LABEL}>{hi ? 'शहर' : 'City'}</label>
              <input disabled={!canEditProfile} type="text" value={city} onChange={(e) => setCity(e.target.value)} className={CLINIC_INPUT} />
            </div>
            <div>
              <label className={CLINIC_LABEL}>{hi ? 'राज्य' : 'State'}</label>
              <input disabled={!canEditProfile} type="text" value={stateName} onChange={(e) => setStateName(e.target.value)} className={CLINIC_INPUT} />
            </div>
            <div>
              <label className={CLINIC_LABEL}>{hi ? 'पिन कोड' : 'PIN code'}</label>
              <input disabled={!canEditProfile} type="text" value={pinCode} onChange={(e) => setPinCode(e.target.value)} className={`${CLINIC_INPUT} tabular-nums`} />
            </div>
          </div>

          <div className={`${CLINIC_SURFACE_SOFT} p-3 text-xs text-[var(--fm-muted)] flex items-start gap-2`}>
            <ShieldCheck className="w-4 h-4 text-[var(--fm-accent)] shrink-0 mt-0.5" />
            <span>
              {hi
                ? 'सत्यापन स्थिति (Verified) केवल प्लेटफ़ॉर्म व्यवस्थापक द्वारा तय की जाती है।'
                : 'Verification status is strictly controlled by platform reviewers and cannot be self-approved.'}
            </span>
          </div>

          {canEditProfile && (
            <div className="flex flex-wrap justify-end gap-2 pt-2">
              {profile.registrationStatus === 'draft' && (
                <button
                  type="button"
                  disabled={busy}
                  onClick={() => void handleSaveProfile(true)}
                  className={CLINIC_BTN_SECONDARY}
                >
                  {hi ? 'समीक्षा के लिए प्रस्तुत करें' : 'Submit for verification'}
                </button>
              )}
              <button
                type="button"
                disabled={busy}
                onClick={() => void handleSaveProfile(false)}
                className={CLINIC_BTN_PRIMARY}
              >
                {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                {hi ? 'बदलाव सहेजें' : 'Save profile'}
              </button>
            </div>
          )}
        </div>
      </div>
    );
  }

  if (mode === 'staff') {
    return (
      <div className="space-y-6 fm-enter">
        <div className="flex flex-col sm:flex-row sm:items-end justify-between gap-3">
          <div>
            <h1 className={CLINIC_SECTION_HEADING}>
              {hi ? 'टीम व एक्सेस प्रबंधन' : 'Staff & access'}
            </h1>
            <p className="text-sm text-[var(--fm-muted)] mt-1">
              {hi
                ? 'भूमिका-आधारित अनुमतियाँ — डॉक्टर व नर्स स्वतः इन्वेंटरी प्रबंधन प्राप्त नहीं करते।'
                : 'Role-based permissions strictly enforced by Firestore security rules.'}
            </p>
          </div>
          {clinic.isOwner && (
            <button type="button" onClick={() => setStaffModalOpen(true)} className={CLINIC_BTN_PRIMARY}>
              <Plus className="w-4 h-4" />
              {hi ? 'सदस्य जोड़ें' : 'Add member'}
            </button>
          )}
        </div>

        {banner}

        {!clinic.isOwner ? (
          <div className={`${CLINIC_CARD} p-6 space-y-3`}>
            <div className="flex items-center gap-2 text-sm font-semibold">
              <Lock className="w-4 h-4 text-[var(--fm-muted)]" />
              {hi ? 'आपकी वर्तमान सदस्यता' : 'Your membership'}
            </div>
            {clinic.currentMember ? (
              <div className="space-y-2 text-sm">
                <p>
                  <strong>{clinic.currentMember.name}</strong> ·{' '}
                  {CLINIC_ROLE_LABELS[clinic.currentMember.role][lang]}
                </p>
                <p className="text-xs text-[var(--fm-muted)]">{clinic.currentMember.email}</p>
                <div className="flex flex-wrap gap-1.5 pt-2">
                  {clinic.currentMember.permissions.map((p) => (
                    <span key={p} className="px-2 py-0.5 rounded-md border border-[var(--fm-border)] bg-[var(--fm-surface-2)] text-xs">
                      {CLINIC_PERMISSION_LABELS[p][lang]}
                    </span>
                  ))}
                </div>
              </div>
            ) : null}
          </div>
        ) : (
          <div className={`${CLINIC_CARD} overflow-hidden`}>
            <div className="overflow-x-auto">
              <table className="w-full border-collapse">
                <thead>
                  <tr className="bg-[var(--fm-surface-2)]/60">
                    <th className={CLINIC_TABLE_TH}>{hi ? 'सदस्य' : 'Member'}</th>
                    <th className={CLINIC_TABLE_TH}>{hi ? 'भूमिका' : 'Role'}</th>
                    <th className={CLINIC_TABLE_TH}>{hi ? 'अनुमतियाँ' : 'Permissions'}</th>
                    <th className={CLINIC_TABLE_TH}>{hi ? 'स्थिति' : 'Status'}</th>
                    <th className={`${CLINIC_TABLE_TH} text-right`}>{hi ? 'कार्रवाई' : 'Actions'}</th>
                  </tr>
                </thead>
                <tbody>
                  {clinic.members.map((m) => (
                    <tr key={m.uid}>
                      <td className={CLINIC_TABLE_TD}>
                        <p className="font-medium text-[var(--fm-text)]">{m.name}</p>
                        <p className="text-xs text-[var(--fm-muted)]">{m.email}</p>
                      </td>
                      <td className={CLINIC_TABLE_TD}>{CLINIC_ROLE_LABELS[m.role][lang]}</td>
                      <td className={`${CLINIC_TABLE_TD} text-xs text-[var(--fm-muted)]`}>
                        {m.permissions.length} {hi ? 'अनुमतियाँ' : 'assigned'}
                      </td>
                      <td className={CLINIC_TABLE_TD}>
                        <span className={`px-2 py-0.5 rounded-md text-xs font-medium ${statusChipClass(m.active ? 'sage' : 'danger')}`}>
                          {m.active ? (hi ? 'सक्रिय' : 'Active') : hi ? 'निष्क्रिय' : 'Inactive'}
                        </span>
                      </td>
                      <td className={`${CLINIC_TABLE_TD} text-right`}>
                        {m.role !== 'owner' ? (
                          <button
                            type="button"
                            disabled={busy}
                            onClick={() => void handleToggleActive(m.uid, m.active)}
                            className={m.active ? `${CLINIC_BTN_DANGER} min-h-[32px] text-xs` : `${CLINIC_BTN_SECONDARY} min-h-[32px] text-xs`}
                          >
                            {m.active ? (
                              <>
                                <UserX className="w-3.5 h-3.5" /> {hi ? 'निष्क्रिय करें' : 'Deactivate'}
                              </>
                            ) : (
                              <>
                                <UserCheck className="w-3.5 h-3.5" /> {hi ? 'सक्रिय करें' : 'Reactivate'}
                              </>
                            )}
                          </button>
                        ) : (
                          <span className="text-xs text-[var(--fm-muted)]">{hi ? 'स्वामी' : 'Owner'}</span>
                        )}
                      </td>
                    </tr>
                  ))}
                </tbody>
              </table>
            </div>
          </div>
        )}

        {staffModalOpen && (
          <div className="fixed inset-0 z-50 bg-black/50 flex items-center justify-center p-4" role="dialog" aria-modal="true">
            <form onSubmit={handleAddStaff} className={`${CLINIC_CARD} w-full max-w-lg max-h-[90vh] overflow-y-auto p-6 space-y-4`}>
              <div className="flex items-center justify-between">
                <h2 className="text-lg font-semibold">{hi ? 'नया क्लिनिक सदस्य जोड़ें' : 'Add team member'}</h2>
                <button type="button" onClick={() => setStaffModalOpen(false)} className="cursor-pointer">
                  <X className="w-4 h-4" />
                </button>
              </div>
              <div className="grid grid-cols-1 sm:grid-cols-2 gap-3.5">
                <div className="sm:col-span-2">
                  <label className={CLINIC_LABEL}>{hi ? 'Firebase Auth UID *' : 'Firebase Auth UID *'}</label>
                  <input type="text" required value={mUid} onChange={(e) => setMUid(e.target.value)} className={`${CLINIC_INPUT} font-mono text-xs`} placeholder="User UID from Firebase Auth" />
                </div>
                <div>
                  <label className={CLINIC_LABEL}>{hi ? 'नाम *' : 'Full name *'}</label>
                  <input type="text" required value={mName} onChange={(e) => setMName(e.target.value)} className={CLINIC_INPUT} />
                </div>
                <div>
                  <label className={CLINIC_LABEL}>{hi ? 'ईमेल *' : 'Email *'}</label>
                  <input type="email" required value={mEmail} onChange={(e) => setMEmail(e.target.value)} className={CLINIC_INPUT} />
                </div>
                <div>
                  <label className={CLINIC_LABEL}>{hi ? 'भूमिका *' : 'Role *'}</label>
                  <select
                    value={mRole}
                    onChange={(e) => {
                      const next = e.target.value as Exclude<ClinicMemberRole, 'owner'>;
                      setMRole(next);
                      setMPerms([...DEFAULT_CLINIC_ROLE_PERMISSIONS[next]]);
                    }}
                    className={CLINIC_INPUT}
                  >
                    {(['pharmacist', 'doctor', 'nurse', 'staff'] as const).map((r) => (
                      <option key={r} value={r}>
                        {CLINIC_ROLE_LABELS[r][lang]}
                      </option>
                    ))}
                  </select>
                </div>
                <div>
                  <label className={CLINIC_LABEL}>{hi ? 'विभाग' : 'Department'}</label>
                  <input type="text" value={mDept} onChange={(e) => setMDept(e.target.value)} placeholder="Dispensary" className={CLINIC_INPUT} />
                </div>
              </div>

              <div className="space-y-2">
                <label className={CLINIC_LABEL}>{hi ? 'अनुमतियाँ' : 'Permissions'}</label>
                <div className="grid grid-cols-1 sm:grid-cols-2 gap-1.5 text-xs">
                  {ALL_CLINIC_PERMISSIONS.map((perm) => {
                    const checked = mPerms.includes(perm);
                    return (
                      <label key={perm} className="inline-flex items-center gap-2 py-1 cursor-pointer">
                        <input
                          type="checkbox"
                          checked={checked}
                          onChange={() =>
                            setMPerms((prev) =>
                              checked ? prev.filter((p) => p !== perm) : [...prev, perm]
                            )
                          }
                        />
                        <span>{CLINIC_PERMISSION_LABELS[perm][lang]}</span>
                      </label>
                    );
                  })}
                </div>
              </div>

              <div className="flex justify-end gap-2 pt-2">
                <button type="button" onClick={() => setStaffModalOpen(false)} className={CLINIC_BTN_SECONDARY}>
                  {hi ? 'रद्द करें' : 'Cancel'}
                </button>
                <button type="submit" disabled={busy} className={CLINIC_BTN_PRIMARY}>
                  {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                  {hi ? 'सदस्य जोड़ें' : 'Add member'}
                </button>
              </div>
            </form>
          </div>
        )}
      </div>
    );
  }

  if (mode === 'settings') {
    return (
      <div className="space-y-6 max-w-2xl fm-enter">
        <div>
          <h1 className={CLINIC_SECTION_HEADING}>{hi ? 'सेटिंग्स' : 'Settings'}</h1>
          <p className="text-sm text-[var(--fm-muted)] mt-1">
            {hi ? 'प्रदर्शन थीम, भाषा और अलर्ट सीमाएँ।' : 'Appearance, language, and inventory alert thresholds.'}
          </p>
        </div>

        {banner}

        {authSession && (
          <ClinicLinkPasswordCard lang={lang} authSession={authSession} />
        )}

        <div className={`${CLINIC_CARD} p-6 space-y-5`}>
          <div className="space-y-2">
            <label className={CLINIC_LABEL}>{hi ? 'थीम मोड' : 'Theme'}</label>
            <ThemeSwitcher themeMode={themeMode} onChange={onChangeTheme} lang={lang} />
          </div>

          {onChangeFontScale && (
            <div className="space-y-2">
              <label className={CLINIC_LABEL}>
                {hi ? 'फ़ॉन्ट आकार (छोटा 16px · डिफ़ॉल्ट 18px · बड़ा 20px)' : 'Font size (Small 16px · Default 18px · Larger 20px)'}
              </label>
              <FontScaleControl fontScale={fontScale} onChange={onChangeFontScale} lang={lang} />
            </div>
          )}

          <div className="space-y-2">
            <label className={CLINIC_LABEL}>{hi ? 'भाषा' : 'Display language'}</label>
            <div className="flex gap-2">
              {(['en', 'hi'] as const).map((code) => (
                <button
                  key={code}
                  type="button"
                  onClick={() => onChangeLang(code)}
                  className={lang === code ? CLINIC_BTN_PRIMARY : CLINIC_BTN_SECONDARY}
                >
                  {code === 'en' ? 'English' : 'हिन्दी'}
                </button>
              ))}
            </div>
          </div>

          <form onSubmit={handleSaveSettings} className="space-y-4 pt-4 border-t border-[var(--fm-border)]">
            <div className="grid grid-cols-1 sm:grid-cols-2 gap-4">
              <div>
                <label className={CLINIC_LABEL}>{hi ? 'एक्सपायरी अलर्ट विंडो (दिन)' : 'Expiry alert window (days)'}</label>
                <input
                  disabled={!canEditProfile}
                  type="number"
                  min={7}
                  max={365}
                  value={expiryAlertDays}
                  onChange={(e) => setExpiryAlertDays(e.target.value)}
                  className={`${CLINIC_INPUT} tabular-nums`}
                />
              </div>
              <div>
                <label className={CLINIC_LABEL}>{hi ? 'डिफ़ॉल्ट कम-स्टॉक स्तर' : 'Default low-stock threshold'}</label>
                <input
                  disabled={!canEditProfile}
                  type="number"
                  min={0}
                  max={100000}
                  value={lowStockDefault}
                  onChange={(e) => setLowStockDefault(e.target.value)}
                  className={`${CLINIC_INPUT} tabular-nums`}
                />
              </div>
            </div>
            <label className="inline-flex items-center gap-2 text-sm cursor-pointer">
              <input
                disabled={!canEditProfile}
                type="checkbox"
                checked={notificationsEnabled}
                onChange={(e) => setNotificationsEnabled(e.target.checked)}
              />
              {hi ? 'क्लिनिक अलर्ट व सूचनाएँ सक्षम रखें' : 'Enable clinic stock & expiry alerts'}
            </label>
            {canEditProfile && (
              <div className="flex justify-end">
                <button type="submit" disabled={busy} className={CLINIC_BTN_PRIMARY}>
                  {busy && <Loader2 className="w-4 h-4 animate-spin" />}
                  {hi ? 'सेटिंग्स सहेजें' : 'Save settings'}
                </button>
              </div>
            )}
          </form>
        </div>

        {isPreviewMode && onResetDemo && (
          <div className={`${CLINIC_CARD} p-6 space-y-3 border-[var(--fm-warn-border)]`}>
            <div className="flex flex-wrap items-start justify-between gap-3">
              <div className="space-y-1 max-w-md">
                <h2 className="text-sm font-semibold text-[var(--fm-heading)]">
                  {hi ? 'डेमो डेटा रीसेट करें' : 'Reset Demo Data'}
                </h2>
                <p className="text-xs text-[var(--fm-muted)]">
                  {hi
                    ? 'यह केवल आपके ब्राउज़र में सहेजे गए क्लिनिक डेमो बदलावों को हटाएगा और डिफ़ॉल्ट सैंपल डेटा वापस लाएगा। असली Firebase डेटा प्रभावित नहीं होगा।'
                    : 'Discards local Clinic demo changes in this browser and restores default sample records. Real Firebase data is never affected.'}
                </p>
              </div>
              {!confirmResetOpen && (
                <button
                  type="button"
                  onClick={() => setConfirmResetOpen(true)}
                  className={CLINIC_BTN_SECONDARY}
                >
                  <RotateCcw className="w-4 h-4" />
                  {hi ? 'डेमो रीसेट करें' : 'Reset Demo Data'}
                </button>
              )}
            </div>

            {confirmResetOpen && (
              <div className="rounded-lg border border-[var(--fm-danger)]/35 bg-[var(--fm-danger)]/8 p-3.5 flex flex-wrap items-center justify-between gap-3">
                <p className="text-xs text-[var(--fm-danger)] font-medium">
                  {hi
                    ? 'क्या आप वाकई सभी क्लिनिक डेमो बदलाव हटाना चाहते हैं?'
                    : 'Discard all Clinic demo changes and restore defaults?'}
                </p>
                <div className="flex items-center gap-2">
                  <button
                    type="button"
                    onClick={() => setConfirmResetOpen(false)}
                    className={`${CLINIC_BTN_SECONDARY} min-h-[34px] text-xs`}
                  >
                    {hi ? 'रद्द करें' : 'Cancel'}
                  </button>
                  <button
                    type="button"
                    onClick={() => {
                      onResetDemo();
                      setConfirmResetOpen(false);
                      setFeedback({
                        type: 'ok',
                        msg: hi
                          ? 'क्लिनिक डेमो डेटा डिफ़ॉल्ट स्थिति में रीसेट हो गया।'
                          : 'Clinic demo data restored to defaults.',
                      });
                    }}
                    className={`${CLINIC_BTN_DANGER} min-h-[34px] text-xs`}
                  >
                    <RotateCcw className="w-3.5 h-3.5" />
                    {hi ? 'हाँ, रीसेट करें' : 'Confirm reset'}
                  </button>
                </div>
              </div>
            )}
          </div>
        )}
      </div>
    );
  }

  return (
    <div className="space-y-6 max-w-2xl fm-enter">
      <div>
        <h1 className={CLINIC_SECTION_HEADING}>{hi ? 'सहायता व सुरक्षा' : 'Help & support'}</h1>
        <p className="text-sm text-[var(--fm-muted)] mt-1">
          {hi ? 'क्लिनिक कार्यस्थान उपयोग और सुरक्षा दिशानिर्देश।' : 'Guidance for managing your private Clinic dispensary.'}
        </p>
      </div>

      <div className={`${CLINIC_CARD} p-6 space-y-4 text-sm text-[var(--fm-text-soft)] leading-relaxed`}>
        <div className="flex items-start gap-3">
          <HelpCircle className="w-5 h-5 text-[var(--fm-accent)] shrink-0 mt-0.5" />
          <div>
            <h2 className="font-semibold text-[var(--fm-text)]">
              {hi ? 'निजी डेटा अलगाव' : 'Strict workspace isolation'}
            </h2>
            <p className="text-xs text-[var(--fm-muted)] mt-1">
              {hi
                ? 'आपके क्लिनिक की दवाइयाँ, बैच, स्टॉक लॉग और ऑर्डर पूरी तरह निजी हैं। ये कभी भी रोगी खोज या फ़ार्मेसी सूची में नहीं दिखते।'
                : 'All Clinic medicines, batches, logs, requirements, and orders live under your isolated /clinics tenant and are never exposed to Pharmacy or Patient discovery.'}
            </p>
          </div>
        </div>
        <div className="flex items-start gap-3 pt-3 border-t border-[var(--fm-border)]">
          <ShieldCheck className="w-5 h-5 text-[var(--fm-accent)] shrink-0 mt-0.5" />
          <div>
            <h2 className="font-semibold text-[var(--fm-text)]">
              {hi ? 'अपरिवर्तनीय स्टॉक ऑडिट' : 'Append-only audit trail'}
            </h2>
            <p className="text-xs text-[var(--fm-muted)] mt-1">
              {hi
                ? 'हर स्टॉक प्राप्ति, वितरण, वापसी और एक्सपायरी राइट-ऑफ एक अपरिवर्तनीय लॉग में दर्ज होता है।'
                : 'Every stock receipt, dispense, adjustment, return, and expiry write-off creates an immutable stockLogs record that cannot be edited or deleted.'}
            </p>
          </div>
        </div>
        <div className="pt-3 border-t border-[var(--fm-border)] text-xs text-[var(--fm-muted)]">
          <p>
            {hi ? 'सहायता संपर्क:' : 'Clinic support:'}{' '}
            <span className="font-medium text-[var(--fm-text)]">support@fairmeds.app</span>
          </p>
          <p className="mt-1">
            {hi ? 'क्लिनिक आईडी:' : 'Clinic ID:'}{' '}
            <code className="font-mono text-[var(--fm-text)]">{profile.id}</code>
          </p>
        </div>
      </div>
    </div>
  );
};
