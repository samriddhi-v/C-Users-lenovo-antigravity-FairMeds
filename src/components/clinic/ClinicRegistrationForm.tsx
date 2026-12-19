import React, { useState } from 'react';
import {
  AlertCircle,
  Building2,
  CheckCircle2,
  Loader2,
  MapPin,
  ReceiptText,
  Settings2,
  ShieldCheck,
} from 'lucide-react';
import {
  ClinicStoreError,
  validateCreateClinicInput,
  type CreateClinicInput,
} from '../../lib/clinicStore';
import { classifyClinicError, type ClinicErrorKind } from '../../hooks/useClinicStore';
import type { ClinicRegistrationStatus, ClinicType } from '../../types/clinic';
import type { Language } from '../../types/fairmeds';

interface ClinicRegistrationFormProps {
  lang: Language;
  defaultEmail?: string | null;
  defaultOwnerName?: string | null;
  onRegister: (input: CreateClinicInput) => Promise<void>;
  onRefreshExisting: () => void;
}

const CLINIC_TYPE_OPTIONS: Array<{
  value: ClinicType;
  labelEn: string;
  labelHi: string;
}> = [
  { value: 'general', labelEn: 'General clinic', labelHi: 'सामान्य क्लिनिक' },
  { value: 'specialty', labelEn: 'Specialty clinic', labelHi: 'विशेषज्ञ क्लिनिक' },
  { value: 'polyclinic', labelEn: 'Polyclinic', labelHi: 'पॉलीक्लिनिक' },
  { value: 'nursing_home', labelEn: 'Nursing home', labelHi: 'नर्सिंग होम' },
  { value: 'community_health', labelEn: 'Community health centre', labelHi: 'सामुदायिक स्वास्थ्य केंद्र' },
];

export const ClinicRegistrationForm: React.FC<ClinicRegistrationFormProps> = ({
  lang,
  defaultEmail,
  defaultOwnerName,
  onRegister,
  onRefreshExisting,
}) => {
  const hi = lang === 'hi';

  const [name, setName] = useState('');
  const [clinicType, setClinicType] = useState<ClinicType>('general');
  const [specialty, setSpecialty] = useState('');
  const [registrationNo, setRegistrationNo] = useState('');

  const [gstExempt, setGstExempt] = useState(false);
  const [gstin, setGstin] = useState('');

  const [address, setAddress] = useState('');
  const [city, setCity] = useState('');
  const [state, setState] = useState('');
  const [pinCode, setPinCode] = useState('');
  const [phone, setPhone] = useState('');
  const [email, setEmail] = useState(defaultEmail || '');

  const [ownerName, setOwnerName] = useState(defaultOwnerName || '');
  const [ownerPhone, setOwnerPhone] = useState('');
  const [ownerDepartment, setOwnerDepartment] = useState('');
  const [preferredLang, setPreferredLang] = useState<Language>(lang);
  const [notificationsEnabled, setNotificationsEnabled] = useState(true);
  const [expiryAlertDays, setExpiryAlertDays] = useState('90');
  const [lowStockDefault, setLowStockDefault] = useState('10');

  const [submittingStatus, setSubmittingStatus] = useState<'draft' | 'submitted' | null>(null);
  const [formError, setFormError] = useState<{ kind: ClinicErrorKind; message: string } | null>(null);

  const isSubmitting = submittingStatus !== null;

  const handleSubmit = async (targetStatus: Extract<ClinicRegistrationStatus, 'draft' | 'submitted'>) => {
    if (isSubmitting) return;
    setFormError(null);

    const parsedExpiry = Number(expiryAlertDays);
    const parsedLowStock = Number(lowStockDefault);

    const payload: CreateClinicInput = {
      name,
      clinicType,
      registrationNo,
      gstExempt,
      gstin: gstExempt ? undefined : gstin || undefined,
      specialty: specialty.trim() ? specialty : undefined,
      address,
      city,
      state: state.trim() || undefined,
      pinCode: pinCode.trim() || undefined,
      phone,
      email: email.trim() || undefined,
      language: preferredLang,
      notificationsEnabled,
      expiryAlertDays: Number.isFinite(parsedExpiry) ? parsedExpiry : 90,
      lowStockDefault: Number.isFinite(parsedLowStock) ? parsedLowStock : 10,
      registrationStatus: targetStatus,
      ownerName: ownerName.trim() || undefined,
      ownerPhone: ownerPhone.trim() || undefined,
      ownerDepartment: ownerDepartment.trim() || undefined,
    };

    try {
      validateCreateClinicInput(payload);
    } catch (err) {
      if (err instanceof ClinicStoreError) {
        setFormError({ kind: 'validation', message: err.message });
      } else {
        setFormError(classifyClinicError(err));
      }
      return;
    }

    setSubmittingStatus(targetStatus);
    try {
      await onRegister(payload);
    } catch (err) {
      const classified = classifyClinicError(err);
      setFormError(classified);
    } finally {
      setSubmittingStatus(null);
    }
  };

  const fieldClass =
    'mt-1 w-full min-h-[42px] px-3 py-2 rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface)] text-sm text-[var(--fm-text)] focus:outline-none focus:ring-2 focus:ring-[var(--fm-accent)] disabled:opacity-60';
  const labelClass = 'block text-xs font-medium text-[var(--fm-heading)]';

  return (
    <form
      onSubmit={(e) => {
        e.preventDefault();
        void handleSubmit('submitted');
      }}
      className="space-y-6"
      noValidate
    >
      {/* Honest verification notice */}
      <div className="rounded-2xl border border-[#D0B17B]/55 bg-[var(--fm-honey-wash)] p-4 text-xs leading-relaxed text-[var(--fm-text)] flex items-start gap-3">
        <ShieldCheck className="w-4 h-4 text-[var(--fm-accent)] shrink-0 mt-0.5" />
        <p>
          {hi
            ? 'पंजीकरण से केवल आपका क्लिनिक रिकॉर्ड (Draft या Submitted) बनता है। सत्यापन (Verification) व्यवस्थापक द्वारा अलग से जाँचा जाता है—यह स्वतः Verified नहीं होता और इससे कोई फार्मेसी खाता नहीं बनता।'
            : 'Registration creates your Clinic record only (Draft or Submitted) and allows one Clinic per owner account. Verification is reviewed separately—registration does not mark your clinic as Verified or create a Pharmacy account.'}
        </p>
      </div>

      {formError && (
        <div
          role="alert"
          className="rounded-2xl border border-[var(--fm-danger-border)] bg-[var(--fm-danger-bg)] p-4 text-xs text-[var(--fm-danger-fg)] space-y-2"
        >
          <div className="flex items-start gap-2.5">
            <AlertCircle className="w-4 h-4 shrink-0 mt-0.5" />
            <div className="space-y-1">
              <p className="font-semibold">
                {formError.kind === 'permission_denied'
                  ? hi
                    ? 'क्लिनिक पंजीकरण की अनुमति नहीं मिली'
                    : 'Unable to save Clinic registration (permission denied)'
                  : formError.kind === 'conflict'
                  ? hi
                    ? 'इस खाते पर पहले से एक क्लिनिक मौजूद है'
                    : 'A Clinic already exists for this account'
                  : hi
                  ? 'कृपया विवरण जाँचें'
                  : 'Could not complete registration'}
              </p>
              <p>{formError.message}</p>
              {formError.kind === 'permission_denied' && (
                <p className="opacity-90">
                  {hi
                    ? 'यदि लाइव प्रोजेक्ट में क्लिनिक सुरक्षा नियम (Section 9) अभी डिप्लॉय नहीं हैं, तो पंजीकरण लाइव सहेजा नहीं जा सकता। कृपया एम्युलेटर में जाँचें या पहले नियम डिप्लॉय करें।'
                    : 'If Section 9 Clinic security rules are not yet deployed on the live Firebase project, registration cannot be saved live. Verify using the Firestore Emulator or deploy the approved rules first.'}
                </p>
              )}
            </div>
          </div>
          {formError.kind === 'conflict' && (
            <button
              type="button"
              onClick={onRefreshExisting}
              className="fm-focus min-h-[34px] px-3 rounded-lg border border-current/30 text-xs font-semibold hover:bg-black/5"
            >
              {hi ? 'मौजूदा क्लिनिक लोड करें' : 'Load existing Clinic'}
            </button>
          )}
        </div>
      )}

      {/* Section 1: Clinic Identity */}
      <section className="rounded-2xl border border-[var(--fm-border)] bg-[var(--fm-surface)] p-5 space-y-4">
        <div className="flex items-center gap-2 text-[var(--fm-heading)]">
          <Building2 className="w-4 h-4 text-[var(--fm-accent)]" />
          <h3 className="font-display text-lg font-semibold">
            {hi ? 'क्लिनिक की पहचान' : 'Clinic identity'}
          </h3>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="clinic-name" className={labelClass}>
              {hi ? 'क्लिनिक का नाम *' : 'Clinic name *'}
            </label>
            <input
              id="clinic-name"
              type="text"
              required
              minLength={2}
              maxLength={140}
              value={name}
              onChange={(e) => setName(e.target.value)}
              disabled={isSubmitting}
              placeholder={hi ? 'जैसे: आशा हेल्थ क्लिनिक' : 'e.g. Asha Health Clinic'}
              className={fieldClass}
            />
          </div>

          <div>
            <label htmlFor="clinic-type" className={labelClass}>
              {hi ? 'क्लिनिक प्रकार *' : 'Clinic type *'}
            </label>
            <select
              id="clinic-type"
              value={clinicType}
              onChange={(e) => setClinicType(e.target.value as ClinicType)}
              disabled={isSubmitting}
              className={fieldClass}
            >
              {CLINIC_TYPE_OPTIONS.map((opt) => (
                <option key={opt.value} value={opt.value}>
                  {hi ? opt.labelHi : opt.labelEn}
                </option>
              ))}
            </select>
          </div>

          <div>
            <label htmlFor="clinic-specialty" className={labelClass}>
              {hi ? 'विशेषज्ञता (वैकल्पिक)' : 'Specialty (optional)'}
            </label>
            <input
              id="clinic-specialty"
              type="text"
              maxLength={100}
              value={specialty}
              onChange={(e) => setSpecialty(e.target.value)}
              disabled={isSubmitting}
              placeholder={hi ? 'जैसे: बाल रोग, सामान्य चिकित्सा' : 'e.g. Pediatrics, General Medicine'}
              className={fieldClass}
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="clinic-reg-no" className={labelClass}>
              {hi ? 'क्लिनिक पंजीकरण संख्या *' : 'Clinical registration number *'}
            </label>
            <input
              id="clinic-reg-no"
              type="text"
              required
              minLength={3}
              maxLength={60}
              value={registrationNo}
              onChange={(e) => setRegistrationNo(e.target.value)}
              disabled={isSubmitting}
              placeholder={hi ? 'जैसे: KA-CLN-2025-1042' : 'e.g. KA-CLN-2025-1042'}
              className={fieldClass}
            />
          </div>
        </div>
      </section>

      {/* Section 2: GST Information */}
      <section className="rounded-2xl border border-[var(--fm-border)] bg-[var(--fm-surface)] p-5 space-y-4">
        <div className="flex items-center gap-2 text-[var(--fm-heading)]">
          <ReceiptText className="w-4 h-4 text-[var(--fm-accent)]" />
          <h3 className="font-display text-lg font-semibold">
            {hi ? 'GST जानकारी' : 'GST details'}
          </h3>
        </div>

        <label className="flex items-start gap-2.5 text-sm text-[var(--fm-text)] cursor-pointer select-none">
          <input
            type="checkbox"
            checked={gstExempt}
            onChange={(e) => {
              const checked = e.target.checked;
              setGstExempt(checked);
              if (checked) setGstin('');
            }}
            disabled={isSubmitting}
            className="mt-1 h-4 w-4 rounded border-[var(--fm-border-strong)] accent-[var(--fm-accent)]"
          />
          <span>
            <span className="font-medium text-[var(--fm-heading)]">
              {hi ? 'यह क्लिनिक GST से मुक्त है (GST Exempt)' : 'This clinic is GST exempt'}
            </span>
            <span className="block text-xs text-[var(--fm-muted)]">
              {hi
                ? 'यदि आपके पास GSTIN नहीं है या स्वास्थ्य सेवाएँ मुक्त हैं तो इसे चुनें।'
                : 'Select this if your clinic operates under healthcare GST exemption or does not hold a GSTIN.'}
            </span>
          </span>
        </label>

        {!gstExempt && (
          <div>
            <label htmlFor="clinic-gstin" className={labelClass}>
              {hi ? 'GSTIN (वैकल्पिक, 5–20 अक्षर)' : 'GSTIN (optional, 5–20 characters)'}
            </label>
            <input
              id="clinic-gstin"
              type="text"
              maxLength={20}
              value={gstin}
              onChange={(e) => setGstin(e.target.value.toUpperCase())}
              disabled={isSubmitting}
              placeholder="29ABCDE1234F1Z5"
              className={`${fieldClass} font-mono`}
            />
          </div>
        )}
      </section>

      {/* Section 3: Location & Contact */}
      <section className="rounded-2xl border border-[var(--fm-border)] bg-[var(--fm-surface)] p-5 space-y-4">
        <div className="flex items-center gap-2 text-[var(--fm-heading)]">
          <MapPin className="w-4 h-4 text-[var(--fm-accent)]" />
          <h3 className="font-display text-lg font-semibold">
            {hi ? 'पता और संपर्क' : 'Location & contact'}
          </h3>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div className="sm:col-span-2">
            <label htmlFor="clinic-address" className={labelClass}>
              {hi ? 'सड़क पता *' : 'Street address *'}
            </label>
            <input
              id="clinic-address"
              type="text"
              required
              minLength={3}
              maxLength={240}
              value={address}
              onChange={(e) => setAddress(e.target.value)}
              disabled={isSubmitting}
              placeholder={hi ? 'मकान संख्या, मार्ग, क्षेत्र' : 'Building, street, locality'}
              className={fieldClass}
            />
          </div>

          <div>
            <label htmlFor="clinic-city" className={labelClass}>
              {hi ? 'शहर *' : 'City *'}
            </label>
            <input
              id="clinic-city"
              type="text"
              required
              minLength={2}
              maxLength={80}
              value={city}
              onChange={(e) => setCity(e.target.value)}
              disabled={isSubmitting}
              placeholder={hi ? 'जैसे: बेंगलुरु' : 'e.g. Bengaluru'}
              className={fieldClass}
            />
          </div>

          <div>
            <label htmlFor="clinic-state" className={labelClass}>
              {hi ? 'राज्य (वैकल्पिक)' : 'State (optional)'}
            </label>
            <input
              id="clinic-state"
              type="text"
              maxLength={80}
              value={state}
              onChange={(e) => setState(e.target.value)}
              disabled={isSubmitting}
              placeholder={hi ? 'जैसे: कर्नाटक' : 'e.g. Karnataka'}
              className={fieldClass}
            />
          </div>

          <div>
            <label htmlFor="clinic-pin" className={labelClass}>
              {hi ? 'पिन कोड (वैकल्पिक, 6 अंक)' : 'PIN code (optional, 6 digits)'}
            </label>
            <input
              id="clinic-pin"
              type="text"
              inputMode="numeric"
              maxLength={6}
              value={pinCode}
              onChange={(e) => setPinCode(e.target.value.replace(/\D/g, '').slice(0, 6))}
              disabled={isSubmitting}
              placeholder="560038"
              className={`${fieldClass} font-mono`}
            />
          </div>

          <div>
            <label htmlFor="clinic-phone" className={labelClass}>
              {hi ? 'क्लिनिक फ़ोन नंबर *' : 'Clinic phone *'}
            </label>
            <input
              id="clinic-phone"
              type="tel"
              required
              minLength={6}
              maxLength={24}
              value={phone}
              onChange={(e) => setPhone(e.target.value)}
              disabled={isSubmitting}
              placeholder="+91 98450 00000"
              className={fieldClass}
            />
          </div>

          <div className="sm:col-span-2">
            <label htmlFor="clinic-email" className={labelClass}>
              {hi ? 'क्लिनिक ईमेल (वैकल्पिक)' : 'Clinic email (optional)'}
            </label>
            <input
              id="clinic-email"
              type="email"
              maxLength={160}
              value={email}
              onChange={(e) => setEmail(e.target.value)}
              disabled={isSubmitting}
              placeholder="clinic@example.in"
              className={fieldClass}
            />
          </div>
        </div>
      </section>

      {/* Section 4: Owner & Preferences */}
      <section className="rounded-2xl border border-[var(--fm-border)] bg-[var(--fm-surface)] p-5 space-y-4">
        <div className="flex items-center gap-2 text-[var(--fm-heading)]">
          <Settings2 className="w-4 h-4 text-[var(--fm-accent)]" />
          <h3 className="font-display text-lg font-semibold">
            {hi ? 'मालिक विवरण व प्राथमिकताएँ' : 'Owner details & preferences'}
          </h3>
        </div>

        <div className="grid gap-4 sm:grid-cols-2">
          <div>
            <label htmlFor="clinic-owner-name" className={labelClass}>
              {hi ? 'आपका नाम (वैकल्पिक)' : 'Your name (optional)'}
            </label>
            <input
              id="clinic-owner-name"
              type="text"
              maxLength={100}
              value={ownerName}
              onChange={(e) => setOwnerName(e.target.value)}
              disabled={isSubmitting}
              placeholder={hi ? 'डॉ. / प्रभारी का नाम' : 'Owner / Lead name'}
              className={fieldClass}
            />
          </div>

          <div>
            <label htmlFor="clinic-owner-dept" className={labelClass}>
              {hi ? 'विभाग (वैकल्पिक)' : 'Department (optional)'}
            </label>
            <input
              id="clinic-owner-dept"
              type="text"
              maxLength={80}
              value={ownerDepartment}
              onChange={(e) => setOwnerDepartment(e.target.value)}
              disabled={isSubmitting}
              placeholder={hi ? 'जैसे: प्रशासन, OPD' : 'e.g. Administration, OPD'}
              className={fieldClass}
            />
          </div>

          <div>
            <label htmlFor="clinic-owner-phone" className={labelClass}>
              {hi ? 'व्यक्तिगत संपर्क (वैकल्पिक)' : 'Direct phone (optional)'}
            </label>
            <input
              id="clinic-owner-phone"
              type="tel"
              maxLength={24}
              value={ownerPhone}
              onChange={(e) => setOwnerPhone(e.target.value)}
              disabled={isSubmitting}
              placeholder="+91 98450 00001"
              className={fieldClass}
            />
          </div>

          <div>
            <label htmlFor="clinic-lang" className={labelClass}>
              {hi ? 'पसंदीदा भाषा' : 'Preferred language'}
            </label>
            <select
              id="clinic-lang"
              value={preferredLang}
              onChange={(e) => setPreferredLang(e.target.value as Language)}
              disabled={isSubmitting}
              className={fieldClass}
            >
              <option value="en">English</option>
              <option value="hi">हिन्दी (Hindi)</option>
            </select>
          </div>

          <div>
            <label htmlFor="clinic-expiry-days" className={labelClass}>
              {hi ? 'एक्सपायरी अलर्ट (दिन)' : 'Expiry alert window (days)'}
            </label>
            <input
              id="clinic-expiry-days"
              type="number"
              min={1}
              max={365}
              value={expiryAlertDays}
              onChange={(e) => setExpiryAlertDays(e.target.value)}
              disabled={isSubmitting}
              className={`${fieldClass} font-mono`}
            />
          </div>

          <div>
            <label htmlFor="clinic-low-stock" className={labelClass}>
              {hi ? 'डिफ़ॉल्ट कम स्टॉक सीमा' : 'Default low-stock threshold'}
            </label>
            <input
              id="clinic-low-stock"
              type="number"
              min={0}
              max={10000}
              value={lowStockDefault}
              onChange={(e) => setLowStockDefault(e.target.value)}
              disabled={isSubmitting}
              className={`${fieldClass} font-mono`}
            />
          </div>

          <div className="sm:col-span-2">
            <label className="flex items-center gap-2.5 text-sm text-[var(--fm-text)] cursor-pointer select-none">
              <input
                type="checkbox"
                checked={notificationsEnabled}
                onChange={(e) => setNotificationsEnabled(e.target.checked)}
                disabled={isSubmitting}
                className="h-4 w-4 rounded border-[var(--fm-border-strong)] accent-[var(--fm-accent)]"
              />
              <span>
                {hi
                  ? 'एक्सपायरी और कम स्टॉक सूचनाएँ सक्षम रखें'
                  : 'Enable expiry and low-stock notifications'}
              </span>
            </label>
          </div>
        </div>
      </section>

      {/* Submit Controls */}
      <div className="flex flex-col sm:flex-row sm:items-center justify-end gap-3">
        <button
          type="button"
          onClick={() => void handleSubmit('draft')}
          disabled={isSubmitting}
          className="fm-focus min-h-[44px] px-5 rounded-xl border border-[var(--fm-border-strong)] bg-[var(--fm-surface-alt)] hover:bg-[var(--fm-hover)] text-sm font-semibold text-[var(--fm-heading)] inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
        >
          {submittingStatus === 'draft' && <Loader2 className="w-4 h-4 animate-spin" />}
          <span>{hi ? 'ड्राफ़्ट सहेजें' : 'Save as draft'}</span>
        </button>

        <button
          type="submit"
          disabled={isSubmitting}
          className="fm-focus min-h-[44px] px-5 rounded-xl bg-[var(--fm-primary-bg)] hover:bg-[var(--fm-primary-hover)] text-sm font-semibold text-[var(--fm-primary-fg)] inline-flex items-center justify-center gap-2 disabled:opacity-60 transition-colors"
        >
          {submittingStatus === 'submitted' ? (
            <Loader2 className="w-4 h-4 animate-spin" />
          ) : (
            <CheckCircle2 className="w-4 h-4" />
          )}
          <span>{hi ? 'पंजीकरण जमा करें' : 'Submit registration'}</span>
        </button>
      </div>
    </form>
  );
};
