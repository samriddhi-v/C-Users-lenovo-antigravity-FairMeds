import React, { useEffect, useState } from 'react';
import {
  AlertCircle,
  Bell,
  Building2,
  Check,
  CheckCheck,
  CheckCircle2,
  ChevronRight,
  ClipboardCheck,
  Download,
  FileUp,
  HelpCircle,
  Languages,
  LogIn,
  LogOut,
  Plus,
  RotateCcw,
  Settings,
  ShieldCheck,
  Trash2,
  Users,
  X,
} from 'lucide-react';
import { getText } from '../../lib/i18n';
import {
  STAFF_ROLE_INFO,
  type AccountModalSection,
  type ExtendedAccountState,
  type FontScale,
  type NotificationCategory,
  type NotificationDestination,
  type NotificationItem,
  type SettingsCategory,
  type StaffMember,
  type StaffRoleId,
  type ThemeMode,
  type VerificationStatus,
} from '../../types/account';
import type { Language, PharmacyProfile } from '../../types/fairmeds';
import { FontScaleControl } from '../FontScaleControl';
import { ThemeSwitcher } from '../ThemeSwitcher';

interface AccountUtilitiesModalProps {
  open: boolean;
  initialSection: AccountModalSection;
  lang: Language;
  isCloud: boolean;
  pharmacy: PharmacyProfile;
  ext: ExtendedAccountState;
  notifications: NotificationItem[];
  themeMode: ThemeMode;
  fontScale: FontScale;
  onChangeTheme: (next: ThemeMode) => void;
  onChangeFontScale: (next: FontScale) => void;
  onClose: () => void;
  onChangeLang: (next: Language) => void;
  onUpdatePharmacy: (patch: Partial<PharmacyProfile>) => Promise<void>;
  onUpdateExt: (patch: Partial<ExtendedAccountState>) => void;
  onAddStaff: (member: Omit<StaffMember, 'id' | 'addedAt'>) => void;
  onUpdateStaff: (id: string, patch: Partial<StaffMember>) => void;
  onRemoveStaff: (id: string) => void;
  onMarkAsRead: (id: string) => void;
  onMarkAllAsRead: () => void;
  onNavigateDestination: (dest: NotificationDestination) => void;
  onExportCsv: () => void;
  onResetDemo: () => void;
  onSignIn: () => void;
  onSignOut: () => void;
}

const ROLE_OPTIONS: StaffRoleId[] = [
  'owner',
  'pharmacist',
  'inventory_manager',
  'staff_member',
];

function StatusBadge({
  status,
  lang,
}: {
  status: VerificationStatus | 'draft' | 'submitted';
  lang: Language;
}) {
  const isHi = lang === 'hi';
  if (status === 'verified') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#A7B5A0]/25 border border-[#A7B5A0] text-[#315B4B]">
        <CheckCircle2 className="w-3.5 h-3.5" />
        <span>{isHi ? 'सत्यापित' : 'Verified'}</span>
      </span>
    );
  }
  if (status === 'pending' || status === 'submitted') {
    return (
      <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#D0B17B]/20 border border-[#D0B17B] text-[#7A5B22]">
        <AlertCircle className="w-3.5 h-3.5" />
        <span>{isHi ? 'समीक्षा में' : 'Under Review'}</span>
      </span>
    );
  }
  return (
    <span className="inline-flex items-center gap-1 px-2.5 py-0.5 rounded-full text-xs font-medium bg-[#B96F58]/15 border border-[#B96F58]/40 text-[#854532]">
      <AlertCircle className="w-3.5 h-3.5" />
      <span>{isHi ? 'अधूरा' : 'Incomplete'}</span>
    </span>
  );
}

export const AccountUtilitiesModal: React.FC<AccountUtilitiesModalProps> = ({
  open,
  initialSection,
  lang,
  isCloud,
  pharmacy,
  ext,
  notifications,
  themeMode,
  fontScale,
  onChangeTheme,
  onChangeFontScale,
  onClose,
  onChangeLang,
  onUpdatePharmacy,
  onUpdateExt,
  onAddStaff,
  onUpdateStaff,
  onRemoveStaff,
  onMarkAsRead,
  onMarkAllAsRead,
  onNavigateDestination,
  onExportCsv,
  onResetDemo,
  onSignIn,
  onSignOut,
}) => {
  const [section, setSection] = useState<AccountModalSection>(initialSection);
  const [settingsCat, setSettingsCat] = useState<SettingsCategory>('pharmacy');
  const [savedNotice, setSavedNotice] = useState('');
  const [confirmResetDemo, setConfirmResetDemo] = useState(false);

  // Registration 5-step local state
  const [regStep, setRegStep] = useState<1 | 2 | 3 | 4 | 5>(ext.registrationStep);
  const [regError, setRegError] = useState('');
  const [regForm, setRegForm] = useState({
    name: pharmacy.name,
    ownerName: ext.ownerName,
    phone: pharmacy.phone,
    email: ext.email,
    address: pharmacy.address,
    city: pharmacy.city,
    state: ext.state,
    pinCode: ext.pinCode,
    pharmacyType: ext.pharmacyType,
    licenceType: ext.licenceType,
    drugLicenceNo: pharmacy.drugLicenceNo,
    licenceValidity: ext.licenceValidity,
    licenceFileName: ext.licenceFileName,
    gstApplicable: ext.gstApplicable,
    gstin: pharmacy.gstin === 'EXEMPT' ? '' : pharmacy.gstin,
    gstFileName: ext.gstFileName,
    preferredLang: pharmacy.language || lang,
    notifStock: ext.notifPrefs.stock,
    notifExpiry: pharmacy.notificationsEnabled,
    quickStaffName: '',
    quickStaffPhone: '',
    quickStaffRole: 'pharmacist' as StaffRoleId,
    confirmAccurate: false,
  });

  // Profile section-level editor
  const [editProfileBlock, setEditProfileBlock] = useState<
    null | 'pharmacy' | 'owner' | 'licence' | 'gst'
  >(null);
  const [profileDraft, setProfileDraft] = useState({
    name: pharmacy.name,
    pharmacyType: ext.pharmacyType,
    address: pharmacy.address,
    city: pharmacy.city,
    state: ext.state,
    pinCode: ext.pinCode,
    ownerName: ext.ownerName,
    phone: pharmacy.phone,
    email: ext.email,
    licenceType: ext.licenceType,
    drugLicenceNo: pharmacy.drugLicenceNo,
    licenceValidity: ext.licenceValidity,
    gstApplicable: ext.gstApplicable,
    gstin: pharmacy.gstin === 'EXEMPT' ? '' : pharmacy.gstin,
  });

  // Staff modal state
  const [newStaffOpen, setNewStaffOpen] = useState(false);
  const [editingStaffId, setEditingStaffId] = useState<string | null>(null);
  const [staffForm, setStaffForm] = useState({
    name: '',
    phone: '',
    email: '',
    role: 'pharmacist' as StaffRoleId,
  });
  const [staffError, setStaffError] = useState('');

  // Notifications full view category
  const [notifCategory, setNotifCategory] = useState<'all' | NotificationCategory>('all');

  useEffect(() => {
    if (open) {
      setSection(initialSection);
      setRegStep(ext.registrationStep);
      setRegError('');
      setEditProfileBlock(null);
      setSavedNotice('');
      setRegForm({
        name: pharmacy.name,
        ownerName: ext.ownerName,
        phone: pharmacy.phone,
        email: ext.email,
        address: pharmacy.address,
        city: pharmacy.city,
        state: ext.state,
        pinCode: ext.pinCode,
        pharmacyType: ext.pharmacyType,
        licenceType: ext.licenceType,
        drugLicenceNo: pharmacy.drugLicenceNo,
        licenceValidity: ext.licenceValidity,
        licenceFileName: ext.licenceFileName,
        gstApplicable: ext.gstApplicable,
        gstin: pharmacy.gstin === 'EXEMPT' ? '' : pharmacy.gstin,
        gstFileName: ext.gstFileName,
        preferredLang: pharmacy.language || lang,
        notifStock: ext.notifPrefs.stock,
        notifExpiry: pharmacy.notificationsEnabled,
        quickStaffName: '',
        quickStaffPhone: '',
        quickStaffRole: 'pharmacist',
        confirmAccurate: ext.registrationStatus === 'verified',
      });
      setProfileDraft({
        name: pharmacy.name,
        pharmacyType: ext.pharmacyType,
        address: pharmacy.address,
        city: pharmacy.city,
        state: ext.state,
        pinCode: ext.pinCode,
        ownerName: ext.ownerName,
        phone: pharmacy.phone,
        email: ext.email,
        licenceType: ext.licenceType,
        drugLicenceNo: pharmacy.drugLicenceNo,
        licenceValidity: ext.licenceValidity,
        gstApplicable: ext.gstApplicable,
        gstin: pharmacy.gstin === 'EXEMPT' ? '' : pharmacy.gstin,
      });
    }
  }, [open, initialSection, pharmacy, ext, lang]);

  useEffect(() => {
    if (!open) return;
    const onKey = (e: KeyboardEvent) => {
      if (e.key === 'Escape') onClose();
    };
    document.addEventListener('keydown', onKey);
    return () => document.removeEventListener('keydown', onKey);
  }, [open, onClose]);

  if (!open) return null;

  const isHi = lang === 'hi';
  const txt = getText(lang);

  const flashSaved = (msg: string) => {
    setSavedNotice(msg);
    setTimeout(() => setSavedNotice(''), 3000);
  };

  const navItems: Array<{
    id: AccountModalSection;
    label: string;
    icon: React.ComponentType<{ className?: string }>;
  }> = [
    { id: 'registration', label: txt.menuRegistration, icon: ClipboardCheck },
    { id: 'profile', label: txt.menuProfile, icon: Building2 },
    { id: 'staff', label: txt.menuStaff, icon: Users },
    { id: 'notifications', label: txt.menuNotifications, icon: Bell },
    { id: 'settings', label: txt.menuSettings, icon: Settings },
    { id: 'help', label: txt.menuHelp, icon: HelpCircle },
  ];

  // Registration Step Validation & Save
  const validateRegStep = (step: number): string => {
    if (step === 1) {
      if (regForm.name.trim().length < 2) {
        return isHi ? 'कृपया फार्मेसी का नाम दर्ज करें।' : 'Please enter your pharmacy name.';
      }
      if (regForm.ownerName.trim().length < 2) {
        return isHi ? 'कृपया मालिक का नाम दर्ज करें।' : 'Please enter the owner name.';
      }
      if (regForm.phone.trim().length < 6) {
        return isHi ? 'कृपया मान्य फ़ोन नंबर दर्ज करें।' : 'Please enter a valid contact phone number.';
      }
      if (regForm.city.trim().length < 2) {
        return isHi ? 'कृपया शहर का नाम दर्ज करें।' : 'Please enter your city.';
      }
    }
    if (step === 2) {
      if (regForm.drugLicenceNo.trim().length < 3) {
        return isHi
          ? 'कृपया कम से कम 3 अक्षरों का ड्रग लाइसेंस नंबर दर्ज करें।'
          : 'Please enter a valid Drug Licence Number (at least 3 characters).';
      }
    }
    if (step === 3 && regForm.gstApplicable) {
      if (regForm.gstin.trim().length < 5) {
        return isHi
          ? 'कृपया मान्य GSTIN दर्ज करें या नीचे "GST लागू नहीं" चुनें।'
          : 'Please enter a valid GSTIN or turn off GST Applicable below.';
      }
    }
    return '';
  };

  const persistRegistrationDraft = async (
    nextStep: 1 | 2 | 3 | 4 | 5,
    submitFinal = false
  ) => {
    const safeGstin = regForm.gstApplicable
      ? regForm.gstin.trim() || 'PENDING'
      : 'EXEMPT';
    const safeDl = regForm.drugLicenceNo.trim() || pharmacy.drugLicenceNo || 'PENDING-DL';

    await onUpdatePharmacy({
      name: regForm.name.trim() || pharmacy.name,
      phone: regForm.phone.trim() || pharmacy.phone,
      address: regForm.address.trim() || pharmacy.address,
      city: regForm.city.trim() || pharmacy.city,
      drugLicenceNo: safeDl,
      gstin: safeGstin,
      language: regForm.preferredLang,
      notificationsEnabled: regForm.notifExpiry,
    });

    if (regForm.quickStaffName.trim().length >= 2 && regForm.quickStaffPhone.trim().length >= 6) {
      onAddStaff({
        name: regForm.quickStaffName.trim(),
        phone: regForm.quickStaffPhone.trim(),
        email: '',
        role: regForm.quickStaffRole,
        active: true,
      });
      setRegForm((f) => ({ ...f, quickStaffName: '', quickStaffPhone: '' }));
    }

    onUpdateExt({
      ownerName: regForm.ownerName.trim() || ext.ownerName,
      email: regForm.email.trim() || ext.email,
      state: regForm.state.trim() || ext.state,
      pinCode: regForm.pinCode.trim() || ext.pinCode,
      pharmacyType: regForm.pharmacyType,
      licenceType: regForm.licenceType,
      licenceValidity: regForm.licenceValidity,
      licenceFileName: regForm.licenceFileName,
      licenceStatus: safeDl.length >= 3 ? (submitFinal ? 'verified' : 'pending') : 'incomplete',
      gstApplicable: regForm.gstApplicable,
      gstFileName: regForm.gstFileName,
      gstStatus: regForm.gstApplicable
        ? regForm.gstin.trim().length >= 5
          ? submitFinal
            ? 'verified'
            : 'pending'
          : 'incomplete'
        : 'verified',
      registrationStep: nextStep,
      registrationStatus: submitFinal ? 'verified' : 'draft',
      notifPrefs: {
        ...ext.notifPrefs,
        stock: regForm.notifStock,
      },
    });

    if (regForm.preferredLang !== lang) {
      onChangeLang(regForm.preferredLang);
    }
  };

  const handleSaveProfileSection = async (block: 'pharmacy' | 'owner' | 'licence' | 'gst') => {
    if (block === 'pharmacy') {
      await onUpdatePharmacy({
        name: profileDraft.name.trim() || pharmacy.name,
        address: profileDraft.address.trim() || pharmacy.address,
        city: profileDraft.city.trim() || pharmacy.city,
      });
      onUpdateExt({
        pharmacyType: profileDraft.pharmacyType,
        state: profileDraft.state.trim(),
        pinCode: profileDraft.pinCode.trim(),
      });
    } else if (block === 'owner') {
      await onUpdatePharmacy({
        phone: profileDraft.phone.trim() || pharmacy.phone,
      });
      onUpdateExt({
        ownerName: profileDraft.ownerName.trim() || ext.ownerName,
        email: profileDraft.email.trim(),
      });
    } else if (block === 'licence') {
      const dl = profileDraft.drugLicenceNo.trim();
      if (dl.length < 3) return;
      await onUpdatePharmacy({ drugLicenceNo: dl });
      onUpdateExt({
        licenceType: profileDraft.licenceType,
        licenceValidity: profileDraft.licenceValidity,
        licenceStatus: 'verified',
      });
    } else if (block === 'gst') {
      const gst = profileDraft.gstApplicable ? profileDraft.gstin.trim() : 'EXEMPT';
      if (profileDraft.gstApplicable && gst.length < 5) return;
      await onUpdatePharmacy({ gstin: gst });
      onUpdateExt({
        gstApplicable: profileDraft.gstApplicable,
        gstStatus: 'verified',
      });
    }
    setEditProfileBlock(null);
    flashSaved(isHi ? 'जानकारी सुरक्षित हो गई।' : 'Changes saved cleanly.');
  };

  const handleStaffSubmit = (e: React.FormEvent) => {
    e.preventDefault();
    if (staffForm.name.trim().length < 2) {
      setStaffError(isHi ? 'कृपया सदस्य का नाम लिखें।' : 'Please enter the staff member name.');
      return;
    }
    if (staffForm.phone.trim().length < 6) {
      setStaffError(isHi ? 'कृपया मान्य फ़ोन नंबर लिखें।' : 'Please enter a valid phone number.');
      return;
    }
    setStaffError('');
    if (editingStaffId) {
      onUpdateStaff(editingStaffId, {
        name: staffForm.name.trim(),
        phone: staffForm.phone.trim(),
        email: staffForm.email.trim(),
        role: staffForm.role,
      });
      flashSaved(isHi ? 'स्टाफ विवरण अपडेट हुआ।' : 'Staff member updated.');
    } else {
      onAddStaff({
        name: staffForm.name.trim(),
        phone: staffForm.phone.trim(),
        email: staffForm.email.trim(),
        role: staffForm.role,
        active: true,
      });
      flashSaved(isHi ? 'नया स्टाफ जोड़ा गया।' : 'Staff member added.');
    }
    setNewStaffOpen(false);
    setEditingStaffId(null);
    setStaffForm({ name: '', phone: '', email: '', role: 'pharmacist' });
  };

  const filteredNotifs =
    notifCategory === 'all'
      ? notifications
      : notifications.filter((n) => n.category === notifCategory);

  const regStepLabels = isHi
    ? ['दुकान विवरण', 'ड्रग लाइसेंस', 'GST विवरण', 'खाता सेटअप', 'समीक्षा']
    : ['Pharmacy', 'Licence', 'GST', 'Account', 'Review'];

  return (
    <div className="fixed inset-0 z-50 bg-black/40 flex items-center justify-center p-2 sm:p-5">
      <div className="bg-[#FFFCF6] border border-[#DDD5C7] rounded-xl shadow-xl w-full max-w-[980px] h-[90vh] max-h-[760px] flex flex-col overflow-hidden">
        {/* Top Modal Header */}
        <div className="px-5 py-4 bg-[#F3EDE2] border-b border-[#DDD5C7] flex items-center justify-between gap-3 shrink-0">
          <div className="min-w-0">
            <h2 className="text-base sm:text-lg font-bold text-[#30342F] truncate">
              {navItems.find((i) => i.id === section)?.label}
            </h2>
            <p className="text-xs text-[#5A6056] truncate">
              {pharmacy.name} · {ext.ownerName}
            </p>
          </div>
          <div className="flex items-center gap-3 shrink-0">
            {savedNotice && (
              <span className="hidden sm:inline-flex items-center gap-1 px-2.5 py-1 rounded bg-[#A7B5A0]/25 text-xs font-medium text-[#315B4B]">
                <Check className="w-3.5 h-3.5" />
                {savedNotice}
              </span>
            )}
            <button
              type="button"
              onClick={onClose}
              aria-label="Close modal"
              className="min-h-[38px] min-w-[38px] flex items-center justify-center rounded-md border border-[#CFC6B6] bg-[#FFFCF6] text-[#30342F] hover:bg-[#EAE3D7]"
            >
              <X className="w-4 h-4" />
            </button>
          </div>
        </div>

        {/* Body: Left Category Bar + Calm Right Workspace */}
        <div className="flex-1 flex flex-col md:flex-row min-h-0">
          {/* Secondary Navigation */}
          <nav className="md:w-[220px] shrink-0 bg-[#F3EDE2]/65 border-b md:border-b-0 md:border-r border-[#DDD5C7] p-2.5 flex md:flex-col gap-1 overflow-x-auto">
            {navItems.map(({ id, label, icon: Icon }) => {
              const active = section === id;
              return (
                <button
                  key={id}
                  type="button"
                  onClick={() => setSection(id)}
                  className={`min-h-[40px] px-3 py-2 rounded-lg text-xs font-medium flex items-center gap-2.5 whitespace-nowrap transition-colors ${
                    active
                      ? 'bg-[#315B4B] text-[#FFFCF6]'
                      : 'text-[#30342F] hover:bg-[#EAE3D7]'
                  }`}
                >
                  <Icon className="w-4 h-4 shrink-0" />
                  <span>{label}</span>
                </button>
              );
            })}
          </nav>

          {/* Content Pane */}
          <div className="flex-1 overflow-y-auto p-5 sm:p-7 space-y-6">
            {savedNotice && (
              <div className="sm:hidden px-3 py-2 rounded bg-[#A7B5A0]/25 text-xs font-medium text-[#315B4B] flex items-center gap-1.5">
                <Check className="w-4 h-4" />
                <span>{savedNotice}</span>
              </div>
            )}

            {/* ==================== A. PHARMACY REGISTRATION (5-STEP) ==================== */}
            {section === 'registration' && (
              <div className="space-y-6 max-w-2xl">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div>
                    <h3 className="text-base font-semibold text-[#30342F]">
                      {isHi ? 'चरणबद्ध फार्मेसी पंजीकरण' : 'Guided Pharmacy Onboarding'}
                    </h3>
                    <p className="text-xs text-[#5A6056]">
                      {isHi
                        ? 'अपनी दुकान की जानकारी सुरक्षित रखें — कभी भी अधूरा सहेजकर बाद में पूरा करें।'
                        : 'Complete these 5 simple steps at your own pace. You can save and continue later anytime.'}
                    </p>
                  </div>
                  <StatusBadge status={ext.registrationStatus} lang={lang} />
                </div>

                {/* Progress Stepper */}
                <div className="grid grid-cols-5 gap-1.5">
                  {regStepLabels.map((lbl, idx) => {
                    const stepNum = (idx + 1) as 1 | 2 | 3 | 4 | 5;
                    const active = regStep === stepNum;
                    const done = regStep > stepNum || ext.registrationStatus === 'verified';
                    return (
                      <button
                        key={lbl}
                        type="button"
                        onClick={() => {
                          setRegError('');
                          setRegStep(stepNum);
                        }}
                        className={`p-2 rounded-md border text-left transition-colors ${
                          active
                            ? 'bg-[#315B4B] border-[#315B4B] text-[#FFFCF6]'
                            : done
                            ? 'bg-[#A7B5A0]/20 border-[#A7B5A0] text-[#315B4B]'
                            : 'bg-[#F3EDE2] border-[#DDD5C7] text-[#5A6056]'
                        }`}
                      >
                        <div className="text-[0.625rem] font-mono">0{stepNum}</div>
                        <div className="text-[0.6875rem] font-semibold truncate">{lbl}</div>
                      </button>
                    );
                  })}
                </div>

                {regError && (
                  <div className="p-3 rounded-md bg-[#B96F58]/15 border border-[#B96F58]/40 text-xs text-[#854532]">
                    {regError}
                  </div>
                )}

                {/* Step 1: Pharmacy Details */}
                {regStep === 1 && (
                  <div className="grid sm:grid-cols-2 gap-4 text-sm">
                    <label className="block sm:col-span-2">
                      <span className="text-xs font-medium text-[#30342F]">
                        {isHi ? 'फार्मेसी / दुकान का नाम *' : 'Pharmacy Name *'}
                      </span>
                      <input
                        value={regForm.name}
                        onChange={(e) => setRegForm({ ...regForm, name: e.target.value })}
                        className="mt-1 w-full min-h-[42px] px-3 bg-white border border-[#CFC6B6] rounded-md"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-medium text-[#30342F]">
                        {isHi ? 'मालिक / प्रमुख फार्मासिस्ट *' : 'Owner / Chief Pharmacist *'}
                      </span>
                      <input
                        value={regForm.ownerName}
                        onChange={(e) => setRegForm({ ...regForm, ownerName: e.target.value })}
                        className="mt-1 w-full min-h-[42px] px-3 bg-white border border-[#CFC6B6] rounded-md"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-medium text-[#30342F]">
                        {isHi ? 'दुकान का प्रकार' : 'Pharmacy Type'}
                      </span>
                      <select
                        value={regForm.pharmacyType}
                        onChange={(e) => setRegForm({ ...regForm, pharmacyType: e.target.value })}
                        className="mt-1 w-full min-h-[42px] px-3 bg-white border border-[#CFC6B6] rounded-md"
                      >
                        <option value="Retail Pharmacy">Retail Pharmacy</option>
                        <option value="Retail + Surgical">Retail + Surgical</option>
                        <option value="Clinic Dispensary">Clinic Dispensary</option>
                        <option value="Wholesale & Retail">Wholesale & Retail</option>
                      </select>
                    </label>
                    <label className="block">
                      <span className="text-xs font-medium text-[#30342F]">
                        {isHi ? 'फ़ोन नंबर *' : 'Contact Phone *'}
                      </span>
                      <input
                        value={regForm.phone}
                        onChange={(e) => setRegForm({ ...regForm, phone: e.target.value })}
                        className="mt-1 w-full min-h-[42px] px-3 bg-white border border-[#CFC6B6] rounded-md font-mono"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-medium text-[#30342F]">
                        {isHi ? 'ईमेल (वैकल्पिक)' : 'Email Address (Optional)'}
                      </span>
                      <input
                        value={regForm.email}
                        onChange={(e) => setRegForm({ ...regForm, email: e.target.value })}
                        className="mt-1 w-full min-h-[42px] px-3 bg-white border border-[#CFC6B6] rounded-md"
                      />
                    </label>
                    <label className="block sm:col-span-2">
                      <span className="text-xs font-medium text-[#30342F]">
                        {isHi ? 'पूरा पता' : 'Store Street Address'}
                      </span>
                      <input
                        value={regForm.address}
                        onChange={(e) => setRegForm({ ...regForm, address: e.target.value })}
                        className="mt-1 w-full min-h-[42px] px-3 bg-white border border-[#CFC6B6] rounded-md"
                      />
                    </label>
                    <label className="block">
                      <span className="text-xs font-medium text-[#30342F]">
                        {isHi ? 'शहर *' : 'City *'}
                      </span>
                      <input
                        value={regForm.city}
                        onChange={(e) => setRegForm({ ...regForm, city: e.target.value })}
                        className="mt-1 w-full min-h-[42px] px-3 bg-white border border-[#CFC6B6] rounded-md"
                      />
                    </label>
                    <div className="grid grid-cols-2 gap-3">
                      <label className="block">
                        <span className="text-xs font-medium text-[#30342F]">
                          {isHi ? 'राज्य' : 'State'}
                        </span>
                        <input
                          value={regForm.state}
                          onChange={(e) => setRegForm({ ...regForm, state: e.target.value })}
                          className="mt-1 w-full min-h-[42px] px-3 bg-white border border-[#CFC6B6] rounded-md"
                        />
                      </label>
                      <label className="block">
                        <span className="text-xs font-medium text-[#30342F]">
                          {isHi ? 'पिन कोड' : 'PIN Code'}
                        </span>
                        <input
                          value={regForm.pinCode}
                          onChange={(e) => setRegForm({ ...regForm, pinCode: e.target.value })}
                          className="mt-1 w-full min-h-[42px] px-3 bg-white border border-[#CFC6B6] rounded-md font-mono"
                        />
                      </label>
                    </div>
                  </div>
                )}

                {/* Step 2: Drug Licence */}
                {regStep === 2 && (
                  <div className="space-y-4 text-sm">
                    <div className="p-4 rounded-lg bg-[#F3EDE2] border border-[#DDD5C7] flex items-center justify-between gap-2">
                      <div>
                        <p className="text-xs font-semibold text-[#30342F]">
                          {isHi ? 'ड्रग लाइसेंस सत्यापन स्थिति' : 'Drug Licence Verification Status'}
                        </p>
                        <p className="text-xs text-[#5A6056]">
                          {isHi
                            ? 'सप्लायर्स से जुड़ने और मरीज़ खोज के लिए ज़रूरी'
                            : 'Required for verified supplier ordering and public medicine listings'}
                        </p>
                      </div>
                      <StatusBadge status={ext.licenceStatus} lang={lang} />
                    </div>

                    <div className="grid sm:grid-cols-2 gap-4">
                      <label className="block sm:col-span-2">
                        <span className="text-xs font-medium text-[#30342F]">
                          {isHi ? 'लाइसेंस श्रेणी' : 'Licence Type'}
                        </span>
                        <select
                          value={regForm.licenceType}
                          onChange={(e) => setRegForm({ ...regForm, licenceType: e.target.value })}
                          className="mt-1 w-full min-h-[42px] px-3 bg-white border border-[#CFC6B6] rounded-md"
                        >
                          <option value="Form 20 & 21 Retail Drug Licence">
                            Form 20 & 21 (Retail Drug Licence)
                          </option>
                          <option value="Form 20B & 21B Wholesale">
                            Form 20B & 21B (Wholesale)
                          </option>
                          <option value="Form 20C Homoeopathic">Form 20C (Homoeopathic)</option>
                        </select>
                      </label>
                      <label className="block">
                        <span className="text-xs font-medium text-[#30342F]">
                          {isHi ? 'ड्रग लाइसेंस नंबर *' : 'Drug Licence Number *'}
                        </span>
                        <input
                          value={regForm.drugLicenceNo}
                          onChange={(e) =>
                            setRegForm({ ...regForm, drugLicenceNo: e.target.value })
                          }
                          placeholder="e.g. MH-PUN-2023-44128"
                          className="mt-1 w-full min-h-[42px] px-3 bg-white border border-[#CFC6B6] rounded-md font-mono"
                        />
                      </label>
                      <label className="block">
                        <span className="text-xs font-medium text-[#30342F]">
                          {isHi ? 'वैधता तिथि' : 'Valid Until'}
                        </span>
                        <input
                          type="date"
                          value={regForm.licenceValidity}
                          onChange={(e) =>
                            setRegForm({ ...regForm, licenceValidity: e.target.value })
                          }
                          className="mt-1 w-full min-h-[42px] px-3 bg-white border border-[#CFC6B6] rounded-md font-mono"
                        />
                      </label>
                    </div>

                    <label className="block p-4 border border-dashed border-[#A7B5A0] rounded-lg bg-[#F3EDE2]/60 cursor-pointer hover:bg-[#F3EDE2]">
                      <div className="flex items-center justify-between gap-3">
                        <div className="flex items-center gap-2.5">
                          <FileUp className="w-5 h-5 text-[#315B4B]" />
                          <div>
                            <p className="text-xs font-semibold text-[#30342F]">
                              {isHi ? 'लाइसेंस प्रति अपलोड करें (PDF/फोटो)' : 'Upload Drug Licence Copy (PDF / Image)'}
                            </p>
                            <p className="text-[0.6875rem] text-[#5A6056]">
                              {regForm.licenceFileName || (isHi ? 'कोई फ़ाइल नहीं चुनी गई' : 'No file selected')}
                            </p>
                          </div>
                        </div>
                        <span className="text-xs font-medium text-[#315B4B]">
                          {isHi ? 'फ़ाइल चुनें' : 'Choose File'}
                        </span>
                      </div>
                      <input
                        type="file"
                        accept=".pdf,image/*"
                        className="sr-only"
                        onChange={(e) => {
                          const f = e.target.files?.[0];
                          if (f) setRegForm({ ...regForm, licenceFileName: f.name });
                        }}
                      />
                    </label>
                  </div>
                )}

                {/* Step 3: GST Details */}
                {regStep === 3 && (
                  <div className="space-y-4 text-sm">
                    <div className="p-4 rounded-lg bg-[#F3EDE2] border border-[#DDD5C7] flex items-center justify-between">
                      <div>
                        <p className="text-xs font-semibold text-[#30342F]">
                          {isHi ? 'क्या आपकी फार्मेसी GST में पंजीकृत है?' : 'GST Registration Applicable?'}
                        </p>
                        <p className="text-xs text-[#5A6056]">
                          {isHi
                            ? 'छोटी दुकानें GST छूट चुन सकती हैं।'
                            : 'Smaller medical stores below threshold can toggle this off.'}
                        </p>
                      </div>
                      <button
                        type="button"
                        onClick={() =>
                          setRegForm({ ...regForm, gstApplicable: !regForm.gstApplicable })
                        }
                        className={`min-h-[36px] px-3 rounded-md text-xs font-semibold border ${
                          regForm.gstApplicable
                            ? 'bg-[#315B4B] border-[#315B4B] text-[#FFFCF6]'
                            : 'bg-[#FFFCF6] border-[#CFC6B6] text-[#30342F]'
                        }`}
                      >
                        {regForm.gstApplicable
                          ? isHi
                            ? 'हाँ, GST लागू है'
                            : 'Yes, Registered'
                          : isHi
                          ? 'छूट प्राप्त (Exempt)'
                          : 'Exempt / Not Registered'}
                      </button>
                    </div>

                    {regForm.gstApplicable && (
                      <>
                        <label className="block">
                          <span className="text-xs font-medium text-[#30342F]">
                            {isHi ? 'GSTIN नंबर *' : '15-Digit GSTIN *'}
                          </span>
                          <input
                            value={regForm.gstin}
                            onChange={(e) =>
                              setRegForm({ ...regForm, gstin: e.target.value.toUpperCase() })
                            }
                            placeholder="27AABCS1429B1Z5"
                            className="mt-1 w-full min-h-[42px] px-3 bg-white border border-[#CFC6B6] rounded-md font-mono"
                          />
                        </label>

                        <label className="block p-4 border border-dashed border-[#A7B5A0] rounded-lg bg-[#F3EDE2]/60 cursor-pointer hover:bg-[#F3EDE2]">
                          <div className="flex items-center justify-between gap-3">
                            <div className="flex items-center gap-2.5">
                              <FileUp className="w-5 h-5 text-[#315B4B]" />
                              <div>
                                <p className="text-xs font-semibold text-[#30342F]">
                                  {isHi ? 'GST प्रमाणपत्र अपलोड करें' : 'Upload GST Certificate (Optional)'}
                                </p>
                                <p className="text-[0.6875rem] text-[#5A6056]">
                                  {regForm.gstFileName || (isHi ? 'कोई फ़ाइल नहीं चुनी गई' : 'No file selected')}
                                </p>
                              </div>
                            </div>
                            <span className="text-xs font-medium text-[#315B4B]">
                              {isHi ? 'फ़ाइल चुनें' : 'Choose File'}
                            </span>
                          </div>
                          <input
                            type="file"
                            accept=".pdf,image/*"
                            className="sr-only"
                            onChange={(e) => {
                              const f = e.target.files?.[0];
                              if (f) setRegForm({ ...regForm, gstFileName: f.name });
                            }}
                          />
                        </label>
                      </>
                    )}
                  </div>
                )}

                {/* Step 4: Account Setup & Quick Staff */}
                {regStep === 4 && (
                  <div className="space-y-4 text-sm">
                    <div className="grid sm:grid-cols-2 gap-4">
                      <label className="block">
                        <span className="text-xs font-medium text-[#30342F]">
                          {isHi ? 'पसंदीदा भाषा' : 'Preferred App Language'}
                        </span>
                        <select
                          value={regForm.preferredLang}
                          onChange={(e) =>
                            setRegForm({
                              ...regForm,
                              preferredLang: e.target.value as Language,
                            })
                          }
                          className="mt-1 w-full min-h-[42px] px-3 bg-white border border-[#CFC6B6] rounded-md"
                        >
                          <option value="en">English</option>
                          <option value="hi">हिन्दी (Hindi)</option>
                        </select>
                      </label>
                      <div className="p-3 rounded-lg bg-[#F3EDE2] border border-[#DDD5C7] flex flex-col justify-center">
                        <label className="flex items-center gap-2 text-xs text-[#30342F] cursor-pointer">
                          <input
                            type="checkbox"
                            checked={regForm.notifExpiry}
                            onChange={(e) =>
                              setRegForm({ ...regForm, notifExpiry: e.target.checked })
                            }
                            className="accent-[#315B4B]"
                          />
                          <span>
                            {isHi ? 'दैनिक एक्सपायरी व कम स्टॉक सूचनाएँ चालू रखें' : 'Enable daily expiry & low-stock alerts'}
                          </span>
                        </label>
                      </div>
                    </div>

                    <div className="p-4 rounded-lg border border-[#DDD5C7] bg-[#F3EDE2]/50 space-y-3">
                      <p className="text-xs font-semibold text-[#30342F]">
                        {isHi
                          ? 'त्वरित स्टाफ जोड़ें (वैकल्पिक — बाद में भी जोड़ सकते हैं)'
                          : 'Quick Staff Setup (Optional — can add later under Staff & Access)'}
                      </p>
                      <div className="grid sm:grid-cols-3 gap-3">
                        <input
                          placeholder={isHi ? 'स्टाफ का नाम' : 'Staff Name'}
                          value={regForm.quickStaffName}
                          onChange={(e) =>
                            setRegForm({ ...regForm, quickStaffName: e.target.value })
                          }
                          className="min-h-[40px] px-3 bg-white border border-[#CFC6B6] rounded-md text-xs"
                        />
                        <input
                          placeholder={isHi ? 'फ़ोन नंबर' : 'Phone Number'}
                          value={regForm.quickStaffPhone}
                          onChange={(e) =>
                            setRegForm({ ...regForm, quickStaffPhone: e.target.value })
                          }
                          className="min-h-[40px] px-3 bg-white border border-[#CFC6B6] rounded-md text-xs font-mono"
                        />
                        <select
                          value={regForm.quickStaffRole}
                          onChange={(e) =>
                            setRegForm({
                              ...regForm,
                              quickStaffRole: e.target.value as StaffRoleId,
                            })
                          }
                          className="min-h-[40px] px-3 bg-white border border-[#CFC6B6] rounded-md text-xs"
                        >
                          {ROLE_OPTIONS.map((r) => (
                            <option key={r} value={r}>
                              {STAFF_ROLE_INFO[r][lang].title}
                            </option>
                          ))}
                        </select>
                      </div>
                    </div>
                  </div>
                )}

                {/* Step 5: Review & Submit */}
                {regStep === 5 && (
                  <div className="space-y-4 text-xs">
                    <div className="p-4 rounded-lg bg-[#F3EDE2] border border-[#DDD5C7] grid sm:grid-cols-2 gap-3">
                      <div>
                        <span className="text-[#5A6056]">{isHi ? 'फार्मेसी' : 'Pharmacy'}</span>
                        <p className="font-semibold text-[#30342F] text-sm">{regForm.name}</p>
                        <p className="text-[#5A6056] mt-0.5">
                          {regForm.city}, {regForm.state} {regForm.pinCode}
                        </p>
                      </div>
                      <div>
                        <span className="text-[#5A6056]">{isHi ? 'मालिक / फ़ोन' : 'Owner & Phone'}</span>
                        <p className="font-semibold text-[#30342F] text-sm">{regForm.ownerName}</p>
                        <p className="font-mono text-[#5A6056] mt-0.5">{regForm.phone}</p>
                      </div>
                      <div>
                        <span className="text-[#5A6056]">{isHi ? 'ड्रग लाइसेंस' : 'Drug Licence'}</span>
                        <p className="font-mono font-semibold text-[#30342F]">
                          {regForm.drugLicenceNo}
                        </p>
                        <p className="text-[#5A6056]">{regForm.licenceType}</p>
                      </div>
                      <div>
                        <span className="text-[#5A6056]">GSTIN</span>
                        <p className="font-mono font-semibold text-[#30342F]">
                          {regForm.gstApplicable ? regForm.gstin || 'Pending' : 'Exempt'}
                        </p>
                        <p className="text-[#5A6056]">
                          {isHi ? 'भाषा' : 'Language'}: {regForm.preferredLang === 'hi' ? 'हिन्दी' : 'English'}
                        </p>
                      </div>
                    </div>

                    <label className="flex items-start gap-2.5 p-3 rounded-lg border border-[#DDD5C7] cursor-pointer">
                      <input
                        type="checkbox"
                        checked={regForm.confirmAccurate}
                        onChange={(e) =>
                          setRegForm({ ...regForm, confirmAccurate: e.target.checked })
                        }
                        className="mt-0.5 accent-[#315B4B]"
                      />
                      <span className="text-xs text-[#30342F]">
                        {isHi
                          ? 'मैं पुष्टि करता/करती हूँ कि दी गई फार्मेसी और ड्रग लाइसेंस जानकारी सही है।'
                          : 'I confirm that the pharmacy details, drug licence, and GST information provided above are accurate.'}
                      </span>
                    </label>
                  </div>
                )}

                {/* Navigation Footer */}
                <div className="pt-4 border-t border-[#EAE3D7] flex flex-wrap items-center justify-between gap-3">
                  <button
                    type="button"
                    onClick={async () => {
                      await persistRegistrationDraft(regStep, false);
                      flashSaved(isHi ? 'ड्राफ्ट सुरक्षित हो गया।' : 'Progress saved.');
                    }}
                    className="min-h-[40px] px-3.5 py-2 border border-[#CFC6B6] rounded-md text-xs font-medium text-[#30342F] hover:bg-[#F3EDE2]"
                  >
                    {txt.saveContinueLater}
                  </button>

                  <div className="flex items-center gap-2">
                    {regStep > 1 && (
                      <button
                        type="button"
                        onClick={() => {
                          setRegError('');
                          setRegStep((s) => (s > 1 ? ((s - 1) as 1 | 2 | 3 | 4 | 5) : s));
                        }}
                        className="min-h-[40px] px-4 py-2 border border-[#CFC6B6] rounded-md text-xs font-medium text-[#30342F] hover:bg-[#F3EDE2]"
                      >
                        {isHi ? 'पिछला' : 'Back'}
                      </button>
                    )}

                    {regStep < 5 ? (
                      <button
                        type="button"
                        onClick={async () => {
                          const err = validateRegStep(regStep);
                          if (err) {
                            setRegError(err);
                            return;
                          }
                          setRegError('');
                          const next = (regStep + 1) as 1 | 2 | 3 | 4 | 5;
                          await persistRegistrationDraft(next, false);
                          setRegStep(next);
                        }}
                        className="min-h-[40px] px-5 py-2 bg-[#315B4B] hover:bg-[#26483B] text-[#FFFCF6] rounded-md text-xs font-semibold"
                      >
                        {isHi ? 'आगे बढ़ें →' : 'Save & Next →'}
                      </button>
                    ) : (
                      <button
                        type="button"
                        onClick={async () => {
                          if (!regForm.confirmAccurate) {
                            setRegError(
                              isHi
                                ? 'कृपया जानकारी सही होने के बॉक्स पर टिक करें।'
                                : 'Please tick the confirmation box before submitting.'
                            );
                            return;
                          }
                          setRegError('');
                          await persistRegistrationDraft(5, true);
                          flashSaved(
                            isHi ? 'पंजीकरण सफलतापूर्वक पूरा हुआ।' : 'Registration completed and verified.'
                          );
                        }}
                        className="min-h-[40px] px-5 py-2 bg-[#315B4B] hover:bg-[#26483B] text-[#FFFCF6] rounded-md text-xs font-semibold"
                      >
                        {isHi ? 'पंजीकरण जमा करें' : 'Complete Registration'}
                      </button>
                    )}
                  </div>
                </div>
              </div>
            )}

            {/* ==================== B. PHARMACY PROFILE (6 ORGANIZED SECTIONS) ==================== */}
            {section === 'profile' && (
              <div className="space-y-4 max-w-2xl">
                {/* 1. Verification Status Summary */}
                <div className="p-4 rounded-lg bg-[#F3EDE2] border border-[#DDD5C7] flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <p className="text-xs font-semibold text-[#30342F]">
                      {isHi ? 'सत्यापन सारांश' : 'Verification Status Summary'}
                    </p>
                    <p className="text-xs text-[#5A6056] mt-0.5">
                      {isHi ? 'ड्रग लाइसेंस' : 'Drug Licence'}: {ext.licenceStatus} · GST:{' '}
                      {ext.gstStatus}
                    </p>
                  </div>
                  <div className="flex items-center gap-2">
                    <StatusBadge status={ext.registrationStatus} lang={lang} />
                    <button
                      type="button"
                      onClick={() => setSection('registration')}
                      className="text-xs font-medium text-[#315B4B] hover:underline"
                    >
                      {isHi ? 'पंजीकरण खोलें' : 'Open Wizard'}
                    </button>
                  </div>
                </div>

                {/* 2. Pharmacy Information */}
                <section className="p-4 rounded-lg border border-[#DDD5C7] bg-[#FFFCF6] space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-[#30342F]">
                      {isHi ? '1. फार्मेसी जानकारी' : '1. Pharmacy Information'}
                    </h4>
                    <button
                      type="button"
                      onClick={() =>
                        setEditProfileBlock(editProfileBlock === 'pharmacy' ? null : 'pharmacy')
                      }
                      className="text-xs font-medium text-[#315B4B] hover:underline"
                    >
                      {editProfileBlock === 'pharmacy'
                        ? isHi
                          ? 'रद्द करें'
                          : 'Cancel'
                        : isHi
                        ? 'संपादित करें'
                        : 'Edit'}
                    </button>
                  </div>

                  {editProfileBlock === 'pharmacy' ? (
                    <div className="grid sm:grid-cols-2 gap-3 text-xs">
                      <input
                        value={profileDraft.name}
                        onChange={(e) => setProfileDraft({ ...profileDraft, name: e.target.value })}
                        placeholder="Pharmacy Name"
                        className="min-h-[38px] px-3 bg-white border border-[#CFC6B6] rounded-md"
                      />
                      <input
                        value={profileDraft.pharmacyType}
                        onChange={(e) =>
                          setProfileDraft({ ...profileDraft, pharmacyType: e.target.value })
                        }
                        placeholder="Type"
                        className="min-h-[38px] px-3 bg-white border border-[#CFC6B6] rounded-md"
                      />
                      <input
                        value={profileDraft.address}
                        onChange={(e) =>
                          setProfileDraft({ ...profileDraft, address: e.target.value })
                        }
                        placeholder="Address"
                        className="sm:col-span-2 min-h-[38px] px-3 bg-white border border-[#CFC6B6] rounded-md"
                      />
                      <input
                        value={profileDraft.city}
                        onChange={(e) => setProfileDraft({ ...profileDraft, city: e.target.value })}
                        placeholder="City"
                        className="min-h-[38px] px-3 bg-white border border-[#CFC6B6] rounded-md"
                      />
                      <div className="grid grid-cols-2 gap-2">
                        <input
                          value={profileDraft.state}
                          onChange={(e) =>
                            setProfileDraft({ ...profileDraft, state: e.target.value })
                          }
                          placeholder="State"
                          className="min-h-[38px] px-3 bg-white border border-[#CFC6B6] rounded-md"
                        />
                        <input
                          value={profileDraft.pinCode}
                          onChange={(e) =>
                            setProfileDraft({ ...profileDraft, pinCode: e.target.value })
                          }
                          placeholder="PIN"
                          className="min-h-[38px] px-3 bg-white border border-[#CFC6B6] rounded-md font-mono"
                        />
                      </div>
                      <div className="sm:col-span-2 flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleSaveProfileSection('pharmacy')}
                          className="min-h-[36px] px-4 bg-[#315B4B] text-[#FFFCF6] rounded-md font-medium"
                        >
                          {isHi ? 'सहेजें' : 'Save Section'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid sm:grid-cols-2 gap-2 text-xs text-[#5A6056]">
                      <p>
                        <strong className="text-[#30342F]">{pharmacy.name}</strong> ({ext.pharmacyType})
                      </p>
                      <p>
                        {pharmacy.address}, {pharmacy.city}, {ext.state} {ext.pinCode}
                      </p>
                    </div>
                  )}
                </section>

                {/* 3. Owner & Contact Details */}
                <section className="p-4 rounded-lg border border-[#DDD5C7] bg-[#FFFCF6] space-y-3">
                  <div className="flex items-center justify-between">
                    <h4 className="text-sm font-semibold text-[#30342F]">
                      {isHi ? '2. मालिक व संपर्क विवरण' : '2. Owner & Contact Details'}
                    </h4>
                    <button
                      type="button"
                      onClick={() =>
                        setEditProfileBlock(editProfileBlock === 'owner' ? null : 'owner')
                      }
                      className="text-xs font-medium text-[#315B4B] hover:underline"
                    >
                      {editProfileBlock === 'owner'
                        ? isHi
                          ? 'रद्द करें'
                          : 'Cancel'
                        : isHi
                        ? 'संपादित करें'
                        : 'Edit'}
                    </button>
                  </div>

                  {editProfileBlock === 'owner' ? (
                    <div className="grid sm:grid-cols-3 gap-3 text-xs">
                      <input
                        value={profileDraft.ownerName}
                        onChange={(e) =>
                          setProfileDraft({ ...profileDraft, ownerName: e.target.value })
                        }
                        placeholder="Owner Name"
                        className="min-h-[38px] px-3 bg-white border border-[#CFC6B6] rounded-md"
                      />
                      <input
                        value={profileDraft.phone}
                        onChange={(e) =>
                          setProfileDraft({ ...profileDraft, phone: e.target.value })
                        }
                        placeholder="Phone"
                        className="min-h-[38px] px-3 bg-white border border-[#CFC6B6] rounded-md font-mono"
                      />
                      <input
                        value={profileDraft.email}
                        onChange={(e) =>
                          setProfileDraft({ ...profileDraft, email: e.target.value })
                        }
                        placeholder="Email"
                        className="min-h-[38px] px-3 bg-white border border-[#CFC6B6] rounded-md"
                      />
                      <div className="sm:col-span-3 flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleSaveProfileSection('owner')}
                          className="min-h-[36px] px-4 bg-[#315B4B] text-[#FFFCF6] rounded-md font-medium"
                        >
                          {isHi ? 'सहेजें' : 'Save Section'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid sm:grid-cols-3 gap-2 text-xs text-[#5A6056]">
                      <p className="text-[#30342F] font-medium">{ext.ownerName}</p>
                      <p className="font-mono">{pharmacy.phone}</p>
                      <p className="truncate">{ext.email}</p>
                    </div>
                  )}
                </section>

                {/* 4. Drug Licence Details */}
                <section className="p-4 rounded-lg border border-[#DDD5C7] bg-[#FFFCF6] space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-semibold text-[#30342F]">
                        {isHi ? '3. ड्रग लाइसेंस विवरण' : '3. Drug Licence Details'}
                      </h4>
                      <StatusBadge status={ext.licenceStatus} lang={lang} />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setEditProfileBlock(editProfileBlock === 'licence' ? null : 'licence')
                      }
                      className="text-xs font-medium text-[#315B4B] hover:underline"
                    >
                      {editProfileBlock === 'licence'
                        ? isHi
                          ? 'रद्द करें'
                          : 'Cancel'
                        : isHi
                        ? 'संपादित करें'
                        : 'Edit'}
                    </button>
                  </div>

                  {editProfileBlock === 'licence' ? (
                    <div className="grid sm:grid-cols-3 gap-3 text-xs">
                      <input
                        value={profileDraft.licenceType}
                        onChange={(e) =>
                          setProfileDraft({ ...profileDraft, licenceType: e.target.value })
                        }
                        className="min-h-[38px] px-3 bg-white border border-[#CFC6B6] rounded-md"
                      />
                      <input
                        value={profileDraft.drugLicenceNo}
                        onChange={(e) =>
                          setProfileDraft({ ...profileDraft, drugLicenceNo: e.target.value })
                        }
                        className="min-h-[38px] px-3 bg-white border border-[#CFC6B6] rounded-md font-mono"
                      />
                      <input
                        type="date"
                        value={profileDraft.licenceValidity}
                        onChange={(e) =>
                          setProfileDraft({ ...profileDraft, licenceValidity: e.target.value })
                        }
                        className="min-h-[38px] px-3 bg-white border border-[#CFC6B6] rounded-md font-mono"
                      />
                      <div className="sm:col-span-3 flex justify-end">
                        <button
                          type="button"
                          onClick={() => handleSaveProfileSection('licence')}
                          className="min-h-[36px] px-4 bg-[#315B4B] text-[#FFFCF6] rounded-md font-medium"
                        >
                          {isHi ? 'सहेजें' : 'Save Section'}
                        </button>
                      </div>
                    </div>
                  ) : (
                    <div className="grid sm:grid-cols-3 gap-2 text-xs text-[#5A6056]">
                      <p>{ext.licenceType}</p>
                      <p className="font-mono text-[#30342F]">{pharmacy.drugLicenceNo}</p>
                      <p>
                        {isHi ? 'वैध:' : 'Valid until:'} {ext.licenceValidity}
                      </p>
                    </div>
                  )}
                </section>

                {/* 5. GST Details */}
                <section className="p-4 rounded-lg border border-[#DDD5C7] bg-[#FFFCF6] space-y-3">
                  <div className="flex items-center justify-between">
                    <div className="flex items-center gap-2">
                      <h4 className="text-sm font-semibold text-[#30342F]">
                        {isHi ? '4. GST विवरण' : '4. GST Details'}
                      </h4>
                      <StatusBadge status={ext.gstStatus} lang={lang} />
                    </div>
                    <button
                      type="button"
                      onClick={() =>
                        setEditProfileBlock(editProfileBlock === 'gst' ? null : 'gst')
                      }
                      className="text-xs font-medium text-[#315B4B] hover:underline"
                    >
                      {editProfileBlock === 'gst'
                        ? isHi
                          ? 'रद्द करें'
                          : 'Cancel'
                        : isHi
                        ? 'संपादित करें'
                        : 'Edit'}
                    </button>
                  </div>

                  {editProfileBlock === 'gst' ? (
                    <div className="flex flex-wrap items-center gap-3 text-xs">
                      <label className="inline-flex items-center gap-2">
                        <input
                          type="checkbox"
                          checked={profileDraft.gstApplicable}
                          onChange={(e) =>
                            setProfileDraft({ ...profileDraft, gstApplicable: e.target.checked })
                          }
                          className="accent-[#315B4B]"
                        />
                        <span>{isHi ? 'GST लागू' : 'GST Registered'}</span>
                      </label>
                      {profileDraft.gstApplicable && (
                        <input
                          value={profileDraft.gstin}
                          onChange={(e) =>
                            setProfileDraft({ ...profileDraft, gstin: e.target.value.toUpperCase() })
                          }
                          placeholder="GSTIN"
                          className="min-h-[38px] px-3 bg-white border border-[#CFC6B6] rounded-md font-mono"
                        />
                      )}
                      <button
                        type="button"
                        onClick={() => handleSaveProfileSection('gst')}
                        className="ml-auto min-h-[36px] px-4 bg-[#315B4B] text-[#FFFCF6] rounded-md font-medium"
                      >
                        {isHi ? 'सहेजें' : 'Save Section'}
                      </button>
                    </div>
                  ) : (
                    <div className="text-xs text-[#5A6056]">
                      <span className="font-mono text-[#30342F]">
                        {ext.gstApplicable ? pharmacy.gstin : isHi ? 'छूट प्राप्त (Exempt)' : 'Exempt'}
                      </span>{' '}
                      · {ext.gstFileName}
                    </div>
                  )}
                </section>

                {/* 6. Account Details */}
                <section className="p-4 rounded-lg border border-[#DDD5C7] bg-[#F3EDE2]/60 flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h4 className="text-sm font-semibold text-[#30342F]">
                      {isHi ? '5. खाता विवरण' : '5. Account Details'}
                    </h4>
                    <p className="text-xs text-[#5A6056] mt-0.5">
                      {isCloud
                        ? isHi
                          ? `Google क्लाउड से जुड़ा (${ext.email})`
                          : `Connected via Google (${ext.email})`
                        : isHi
                        ? 'स्थानीय डेमो मोड (साइन इन करके क्लाउड सिंक करें)'
                        : 'Local demo mode (sign in anytime to sync)'}
                    </p>
                  </div>
                  {isCloud ? (
                    <button
                      type="button"
                      onClick={onSignOut}
                      className="min-h-[36px] px-3.5 border border-[#CFC6B6] bg-[#FFFCF6] rounded-md text-xs font-medium text-[#854532]"
                    >
                      {txt.signOut}
                    </button>
                  ) : (
                    <button
                      type="button"
                      onClick={onSignIn}
                      className="min-h-[36px] px-3.5 bg-[#315B4B] text-[#FFFCF6] rounded-md text-xs font-medium"
                    >
                      {txt.signInSync}
                    </button>
                  )}
                </section>
              </div>
            )}

            {/* ==================== C. STAFF & ACCESS (4 ROLES) ==================== */}
            {section === 'staff' && (
              <div className="space-y-6 max-w-2xl">
                <div className="flex flex-wrap items-center justify-between gap-3">
                  <div>
                    <h3 className="text-base font-semibold text-[#30342F]">
                      {isHi ? 'स्टाफ सदस्य और भूमिकाएँ' : 'Staff Members & Access'}
                    </h3>
                    <p className="text-xs text-[#5A6056]">
                      {isHi
                        ? 'सरल भाषा में 4 भूमिकाएँ चुनें।'
                        : 'Assign clear store access using 4 simple roles.'}
                    </p>
                  </div>
                  <button
                    type="button"
                    onClick={() => {
                      setEditingStaffId(null);
                      setStaffForm({ name: '', phone: '', email: '', role: 'pharmacist' });
                      setStaffError('');
                      setNewStaffOpen(true);
                    }}
                    className="min-h-[38px] px-3.5 py-2 bg-[#315B4B] hover:bg-[#26483B] text-[#FFFCF6] rounded-md text-xs font-semibold inline-flex items-center gap-1.5"
                  >
                    <Plus className="w-4 h-4" />
                    <span>{isHi ? 'स्टाफ जोड़ें' : 'Add Staff Member'}</span>
                  </button>
                </div>

                {newStaffOpen && (
                  <form
                    onSubmit={handleStaffSubmit}
                    className="p-4 rounded-lg bg-[#F3EDE2] border border-[#DDD5C7] space-y-3 text-xs"
                  >
                    <p className="font-semibold text-[#30342F]">
                      {editingStaffId
                        ? isHi
                          ? 'स्टाफ विवरण बदलें'
                          : 'Edit Staff Member'
                        : isHi
                        ? 'नया स्टाफ सदस्य जोड़ें'
                        : 'Add New Staff Member'}
                    </p>
                    {staffError && <p className="text-[#854532]">{staffError}</p>}
                    <div className="grid sm:grid-cols-2 gap-3">
                      <input
                        placeholder={isHi ? 'पूरा नाम *' : 'Full Name *'}
                        value={staffForm.name}
                        onChange={(e) => setStaffForm({ ...staffForm, name: e.target.value })}
                        className="min-h-[38px] px-3 bg-white border border-[#CFC6B6] rounded-md"
                      />
                      <input
                        placeholder={isHi ? 'फ़ोन नंबर *' : 'Phone Number *'}
                        value={staffForm.phone}
                        onChange={(e) => setStaffForm({ ...staffForm, phone: e.target.value })}
                        className="min-h-[38px] px-3 bg-white border border-[#CFC6B6] rounded-md font-mono"
                      />
                      <input
                        placeholder={isHi ? 'ईमेल (वैकल्पिक)' : 'Email (Optional)'}
                        value={staffForm.email}
                        onChange={(e) => setStaffForm({ ...staffForm, email: e.target.value })}
                        className="min-h-[38px] px-3 bg-white border border-[#CFC6B6] rounded-md"
                      />
                      <select
                        value={staffForm.role}
                        onChange={(e) =>
                          setStaffForm({ ...staffForm, role: e.target.value as StaffRoleId })
                        }
                        className="min-h-[38px] px-3 bg-white border border-[#CFC6B6] rounded-md"
                      >
                        {ROLE_OPTIONS.map((r) => (
                          <option key={r} value={r}>
                            {STAFF_ROLE_INFO[r][lang].title}
                          </option>
                        ))}
                      </select>
                    </div>
                    <div className="flex justify-end gap-2">
                      <button
                        type="button"
                        onClick={() => setNewStaffOpen(false)}
                        className="min-h-[36px] px-3 border border-[#CFC6B6] bg-[#FFFCF6] rounded-md"
                      >
                        {isHi ? 'रद्द करें' : 'Cancel'}
                      </button>
                      <button
                        type="submit"
                        className="min-h-[36px] px-4 bg-[#315B4B] text-[#FFFCF6] rounded-md font-medium"
                      >
                        {isHi ? 'सहेजें' : 'Save Member'}
                      </button>
                    </div>
                  </form>
                )}

                {/* Staff List */}
                <div className="divide-y divide-[#EAE3D7] border border-[#DDD5C7] rounded-lg bg-[#FFFCF6]">
                  {ext.staff.map((m) => (
                    <div
                      key={m.id}
                      className="p-4 flex flex-wrap items-center justify-between gap-3"
                    >
                      <div>
                        <div className="flex items-center gap-2">
                          <span className="text-sm font-semibold text-[#30342F]">{m.name}</span>
                          <span className="px-2 py-0.5 rounded bg-[#EAE3D7] text-[0.6875rem] font-medium text-[#30342F]">
                            {STAFF_ROLE_INFO[m.role][lang].title}
                          </span>
                          {!m.active && (
                            <span className="px-2 py-0.5 rounded bg-[#B96F58]/15 text-[0.6875rem] text-[#854532]">
                              {isHi ? 'निष्क्रिय' : 'Paused'}
                            </span>
                          )}
                        </div>
                        <p className="text-xs text-[#5A6056] font-mono mt-0.5">
                          {m.phone} {m.email ? `· ${m.email}` : ''}
                        </p>
                      </div>

                      <div className="flex items-center gap-2 text-xs">
                        <button
                          type="button"
                          onClick={() => {
                            setEditingStaffId(m.id);
                            setStaffForm({
                              name: m.name,
                              phone: m.phone,
                              email: m.email,
                              role: m.role,
                            });
                            setNewStaffOpen(true);
                          }}
                          className="px-2.5 py-1.5 border border-[#CFC6B6] rounded hover:bg-[#F3EDE2]"
                        >
                          {isHi ? 'बदलें' : 'Edit'}
                        </button>
                        {m.role !== 'owner' && (
                          <>
                            <button
                              type="button"
                              onClick={() => onUpdateStaff(m.id, { active: !m.active })}
                              className="px-2.5 py-1.5 border border-[#CFC6B6] rounded hover:bg-[#F3EDE2]"
                            >
                              {m.active
                                ? isHi
                                  ? 'रोकें'
                                  : 'Pause'
                                : isHi
                                ? 'चालू करें'
                                : 'Activate'}
                            </button>
                            <button
                              type="button"
                              onClick={() => onRemoveStaff(m.id)}
                              aria-label="Remove staff"
                              className="p-1.5 text-[#854532] hover:bg-[#B96F58]/15 rounded"
                            >
                              <Trash2 className="w-4 h-4" />
                            </button>
                          </>
                        )}
                      </div>
                    </div>
                  ))}
                </div>

                {/* Role Permissions Plain-Language Guide */}
                <div className="space-y-3">
                  <h4 className="text-sm font-semibold text-[#30342F]">
                    {isHi ? 'भूमिका अनुमति गाइड' : 'Role Permissions Guide'}
                  </h4>
                  <div className="grid sm:grid-cols-2 gap-3">
                    {ROLE_OPTIONS.map((r) => {
                      const info = STAFF_ROLE_INFO[r][lang];
                      return (
                        <div
                          key={r}
                          className="p-3.5 rounded-lg bg-[#F3EDE2]/70 border border-[#DDD5C7] space-y-1.5"
                        >
                          <p className="text-xs font-semibold text-[#315B4B]">{info.title}</p>
                          <p className="text-[0.6875rem] text-[#5A6056]">{info.summary}</p>
                          <ul className="space-y-1 pt-1">
                            {info.permissions.map((perm) => (
                              <li
                                key={perm}
                                className="text-[0.6875rem] text-[#30342F] flex items-start gap-1.5"
                              >
                                <Check className="w-3 h-3 text-[#315B4B] shrink-0 mt-0.5" />
                                <span>{perm}</span>
                              </li>
                            ))}
                          </ul>
                        </div>
                      );
                    })}
                  </div>
                </div>
              </div>
            )}

            {/* ==================== D. NOTIFICATIONS (FULL VIEW) ==================== */}
            {section === 'notifications' && (
              <div className="space-y-4 max-w-2xl">
                <div className="flex flex-wrap items-center justify-between gap-2">
                  <div className="flex flex-wrap gap-1.5">
                    {(
                      [
                        { id: 'all', label: txt.catAll },
                        { id: 'stock', label: txt.catStock },
                        { id: 'inventory', label: txt.catInventory },
                        { id: 'suppliers', label: txt.catSuppliers },
                        { id: 'account', label: txt.catAccount },
                      ] as const
                    ).map((cat) => (
                      <button
                        key={cat.id}
                        type="button"
                        onClick={() => setNotifCategory(cat.id)}
                        className={`px-3 py-1.5 rounded-md text-xs font-medium transition-colors ${
                          notifCategory === cat.id
                            ? 'bg-[#315B4B] text-[#FFFCF6]'
                            : 'bg-[#F3EDE2] text-[#30342F] hover:bg-[#EAE3D7]'
                        }`}
                      >
                        {cat.label}
                      </button>
                    ))}
                  </div>

                  <button
                    type="button"
                    onClick={onMarkAllAsRead}
                    className="text-xs font-semibold text-[#315B4B] hover:underline inline-flex items-center gap-1"
                  >
                    <CheckCheck className="w-4 h-4" />
                    <span>{txt.markAllRead}</span>
                  </button>
                </div>

                {filteredNotifs.length === 0 ? (
                  <div className="p-8 text-center rounded-lg border border-[#DDD5C7] bg-[#F3EDE2]/50 text-xs text-[#5A6056]">
                    {txt.allCaughtUp}
                  </div>
                ) : (
                  <div className="divide-y divide-[#EAE3D7] border border-[#DDD5C7] rounded-lg bg-[#FFFCF6]">
                    {filteredNotifs.map((n) => (
                      <div
                        key={n.id}
                        className={`p-4 flex flex-wrap items-start justify-between gap-3 ${
                          n.unread ? 'bg-[#FFFCF6]' : 'bg-[#F3EDE2]/45'
                        }`}
                      >
                        <div className="flex items-start gap-2.5 min-w-0 flex-1">
                          <span
                            className={`mt-1.5 w-2.5 h-2.5 rounded-full shrink-0 ${
                              n.unread
                                ? n.severity === 'urgent'
                                  ? 'bg-[#B96F58]'
                                  : 'bg-[#315B4B]'
                                : 'bg-[#CFC6B6]/50'
                            }`}
                          />
                          <div className="min-w-0">
                            <p className="text-sm font-semibold text-[#30342F]">{n.title}</p>
                            <p className="text-xs text-[#5A6056] mt-0.5">{n.detail}</p>
                            <div className="flex flex-wrap items-center gap-3 mt-2">
                              <button
                                type="button"
                                onClick={() => {
                                  onMarkAsRead(n.id);
                                  onClose();
                                  onNavigateDestination(n.destination);
                                }}
                                className="text-xs font-semibold text-[#315B4B] hover:underline inline-flex items-center gap-1"
                              >
                                <span>{n.actionLabel}</span>
                                <ChevronRight className="w-3.5 h-3.5" />
                              </button>
                              {n.unread && (
                                <button
                                  type="button"
                                  onClick={() => onMarkAsRead(n.id)}
                                  className="text-xs text-[#5A6056] hover:text-[#30342F]"
                                >
                                  {txt.markAsRead}
                                </button>
                              )}
                            </div>
                          </div>
                        </div>
                        <span className="text-xs text-[#5A6056] shrink-0">{n.timestampLabel}</span>
                      </div>
                    ))}
                  </div>
                )}
              </div>
            )}

            {/* ==================== E. SETTINGS (6 CLEAN CATEGORIES) ==================== */}
            {section === 'settings' && (
              <div className="space-y-5 max-w-2xl">
                <div className="flex flex-wrap gap-1.5 border-b border-[#EAE3D7] pb-3">
                  {(
                    [
                      {
                        id: 'pharmacy',
                        label: isHi ? 'फार्मेसी जानकारी' : 'Pharmacy info',
                      },
                      {
                        id: 'staff',
                        label: isHi ? 'स्टाफ व अनुमति' : 'Staff & permissions',
                      },
                      {
                        id: 'notifications',
                        label: isHi ? 'सूचनाएँ' : 'Notifications',
                      },
                      {
                        id: 'accessibility',
                        label: isHi ? 'रूप व सहजता' : 'Appearance & accessibility',
                      },
                      {
                        id: 'security',
                        label: isHi ? 'सुरक्षा व डेटा' : 'Privacy & security',
                      },
                      {
                        id: 'help',
                        label: isHi ? 'सहायता' : 'Help & support',
                      },
                    ] as Array<{ id: SettingsCategory; label: string }>
                  ).map((cat) => (
                    <button
                      key={cat.id}
                      type="button"
                      onClick={() => setSettingsCat(cat.id)}
                      className={`px-3 py-1.5 rounded-md text-xs font-medium ${
                        settingsCat === cat.id
                          ? 'bg-[#315B4B] text-[#FFFCF6]'
                          : 'bg-[#F3EDE2] text-[#30342F] hover:bg-[#EAE3D7]'
                      }`}
                    >
                      {cat.label}
                    </button>
                  ))}
                </div>

                {settingsCat === 'pharmacy' && (
                  <div className="p-4 rounded-lg bg-[#F3EDE2]/60 border border-[#DDD5C7] space-y-3 text-xs">
                    <p className="text-sm font-semibold text-[#30342F]">
                      {pharmacy.name} · {pharmacy.city}
                    </p>
                    <p className="text-[#5A6056]">
                      DL: <span className="font-mono">{pharmacy.drugLicenceNo}</span> · GSTIN:{' '}
                      <span className="font-mono">{pharmacy.gstin}</span>
                    </p>
                    <button
                      type="button"
                      onClick={() => setSection('profile')}
                      className="min-h-[36px] px-4 bg-[#315B4B] text-[#FFFCF6] rounded-md font-medium"
                    >
                      {isHi ? 'प्रोफ़ाइल संपादित करें →' : 'Edit in Pharmacy Profile →'}
                    </button>
                  </div>
                )}

                {settingsCat === 'staff' && (
                  <div className="p-4 rounded-lg bg-[#F3EDE2]/60 border border-[#DDD5C7] space-y-3 text-xs">
                    <p className="text-sm font-semibold text-[#30342F]">
                      {ext.staff.length}{' '}
                      {isHi ? 'सदस्य जुड़े हुए हैं' : 'active/configured staff member(s)'}
                    </p>
                    <button
                      type="button"
                      onClick={() => setSection('staff')}
                      className="min-h-[36px] px-4 bg-[#315B4B] text-[#FFFCF6] rounded-md font-medium"
                    >
                      {isHi ? 'स्टाफ व भूमिकाएँ खोलें →' : 'Manage Staff & Permissions →'}
                    </button>
                  </div>
                )}

                {settingsCat === 'notifications' && (
                  <div className="space-y-3 text-xs">
                    {(
                      [
                        {
                          key: 'stock',
                          label: isHi
                            ? 'स्टॉक व एक्सपायरी अलर्ट'
                            : 'Stock & expiry alerts',
                        },
                        {
                          key: 'inventory',
                          label: isHi
                            ? 'बिल व इन्वेंटरी जाँच'
                            : 'Invoice & inventory verifications',
                        },
                        {
                          key: 'suppliers',
                          label: isHi
                            ? 'सप्लायर और ग्रुप ऑर्डर अपडेट'
                            : 'Supplier & group order updates',
                        },
                        {
                          key: 'account',
                          label: isHi
                            ? 'खाता व लाइसेंस अनुस्मारक'
                            : 'Account & licence reminders',
                        },
                      ] as const
                    ).map((row) => (
                      <label
                        key={row.key}
                        className="p-3.5 rounded-lg border border-[#DDD5C7] bg-[#FFFCF6] flex items-center justify-between cursor-pointer"
                      >
                        <span className="font-medium text-[#30342F]">{row.label}</span>
                        <input
                          type="checkbox"
                          checked={ext.notifPrefs[row.key]}
                          onChange={(e) => {
                            onUpdateExt({
                              notifPrefs: {
                                ...ext.notifPrefs,
                                [row.key]: e.target.checked,
                              },
                            });
                            flashSaved(isHi ? 'सूचना प्राथमिकता सहेजी गई।' : 'Alert preference updated.');
                          }}
                          className="w-4 h-4 accent-[#315B4B]"
                        />
                      </label>
                    ))}

                    <div className="p-3.5 rounded-lg border border-[#DDD5C7] bg-[#FFFCF6] flex flex-wrap items-center justify-between gap-3">
                      <span className="font-medium text-[#30342F]">
                        {isHi ? 'एक्सपायरी अलर्ट समय सीमा (दिन)' : 'Near-expiry warning window (days)'}
                      </span>
                      <select
                        value={pharmacy.expiryAlertDays}
                        onChange={async (e) => {
                          await onUpdatePharmacy({ expiryAlertDays: Number(e.target.value) });
                          flashSaved(isHi ? 'अवधि सहेजी गई।' : 'Warning window updated.');
                        }}
                        className="min-h-[36px] px-3 bg-white border border-[#CFC6B6] rounded-md font-mono"
                      >
                        <option value={30}>30 days</option>
                        <option value={60}>60 days</option>
                        <option value={90}>90 days</option>
                        <option value={120}>120 days</option>
                      </select>
                    </div>
                  </div>
                )}

                {settingsCat === 'accessibility' && (
                  <div className="space-y-3 text-xs">
                    <div className="p-4 rounded-lg border border-[#DDD5C7] bg-[#FFFCF6] flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-[#30342F]">
                          {isHi ? 'रंग थीम (Theme)' : 'Appearance Theme'}
                        </p>
                        <p className="text-[#5A6056]">
                          {isHi
                            ? 'लाइट, डार्क या डिवाइस सिस्टम के अनुसार चुनें'
                            : 'Choose Light, Dark, or follow your device System setting'}
                        </p>
                      </div>
                      <ThemeSwitcher themeMode={themeMode} onChange={onChangeTheme} lang={lang} />
                    </div>

                    <div className="p-4 rounded-lg border border-[#DDD5C7] bg-[#FFFCF6] flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <Languages className="w-4 h-4 text-[#315B4B]" />
                        <div>
                          <p className="font-semibold text-[#30342F]">
                            {isHi ? 'ऐप की भाषा' : 'Interface Language'}
                          </p>
                          <p className="text-[#5A6056]">
                            {isHi ? 'English और हिन्दी के बीच चुनें' : 'Switch workspace between English and Hindi'}
                          </p>
                        </div>
                      </div>
                      <div className="flex gap-1.5">
                        <button
                          type="button"
                          onClick={() => onChangeLang('en')}
                          className={`min-h-[36px] px-3 rounded-md font-medium border ${
                            lang === 'en'
                              ? 'bg-[#315B4B] border-[#315B4B] text-[#FFFCF6]'
                              : 'bg-[#F3EDE2] border-[#CFC6B6]'
                          }`}
                        >
                          English
                        </button>
                        <button
                          type="button"
                          onClick={() => onChangeLang('hi')}
                          className={`min-h-[36px] px-3 rounded-md font-medium border ${
                            lang === 'hi'
                              ? 'bg-[#315B4B] border-[#315B4B] text-[#FFFCF6]'
                              : 'bg-[#F3EDE2] border-[#CFC6B6]'
                          }`}
                        >
                          हिन्दी
                        </button>
                      </div>
                    </div>

                    <div className="p-4 rounded-lg border border-[#DDD5C7] bg-[#FFFCF6] flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-[#30342F]">
                          {isHi ? 'फ़ॉन्ट आकार' : 'Font Size'}
                        </p>
                        <p className="text-[#5A6056]">
                          {isHi
                            ? 'सभी कार्यस्थानों, तालिकाओं, फ़ॉर्म और मित्र के लिए अक्षरों का आकार चुनें'
                            : 'Adjust text scale across all workspaces, tables, forms, modals, and Mitra'}
                        </p>
                      </div>
                      <FontScaleControl
                        fontScale={fontScale}
                        onChange={(next) => {
                          onChangeFontScale(next);
                          onUpdateExt({
                            fontScale: next,
                            largeTextMode: next === 'larger',
                          });
                          flashSaved(isHi ? 'फ़ॉन्ट आकार सहेजा गया।' : 'Font size updated.');
                        }}
                        lang={lang}
                      />
                    </div>

                    <label className="p-4 rounded-lg border border-[#DDD5C7] bg-[#FFFCF6] flex items-center justify-between cursor-pointer">
                      <div>
                        <p className="font-semibold text-[#30342F]">
                          {isHi ? 'कम एनिमेशन (Reduce Motion)' : 'Reduce Motion'}
                        </p>
                        <p className="text-[#5A6056]">
                          {isHi ? 'मित्र और स्क्रीन की हलचल शांत रखें' : 'Keep Mitra and transitions calm and still'}
                        </p>
                      </div>
                      <input
                        type="checkbox"
                        checked={ext.reduceMotionMode}
                        onChange={(e) => onUpdateExt({ reduceMotionMode: e.target.checked })}
                        className="w-4 h-4 accent-[#315B4B]"
                      />
                    </label>
                  </div>
                )}

                {settingsCat === 'security' && (
                  <div className="space-y-3 text-xs">
                    <div className="p-4 rounded-lg border border-[#DDD5C7] bg-[#FFFCF6] flex flex-wrap items-center justify-between gap-3">
                      <div className="flex items-center gap-2.5">
                        <ShieldCheck className="w-4 h-4 text-[#315B4B]" />
                        <div>
                          <p className="font-semibold text-[#30342F]">
                            {isHi ? 'स्टॉक डेटा डाउनलोड (CSV)' : 'Download Inventory Backup (CSV)'}
                          </p>
                          <p className="text-[#5A6056]">
                            {isHi ? 'अपने सभी दवाइयों के स्टॉक की कॉपी सेव करें' : 'Export current medicine stock and reorder limits'}
                          </p>
                        </div>
                      </div>
                      <button
                        type="button"
                        onClick={() => {
                          onExportCsv();
                          flashSaved(isHi ? 'CSV डाउनलोड शुरू हुआ।' : 'CSV exported.');
                        }}
                        className="min-h-[36px] px-3.5 border border-[#CFC6B6] bg-[#F3EDE2] hover:bg-[#EAE3D7] rounded-md font-medium inline-flex items-center gap-1.5"
                      >
                        <Download className="w-3.5 h-3.5" />
                        <span>{isHi ? 'CSV डाउनलोड' : 'Export CSV'}</span>
                      </button>
                    </div>

                    <div className="p-4 rounded-lg border border-[#DDD5C7] bg-[#FFFCF6] flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="font-semibold text-[#30342F]">
                          {isHi ? 'क्लाउड खाता सत्र' : 'Account Session'}
                        </p>
                        <p className="text-[#5A6056]">
                          {isCloud
                            ? isHi
                              ? 'Google खाते से साइन इन है'
                              : 'Signed in with Google cloud backup'
                            : isHi
                            ? 'लोकल डेमो मोड सक्रिय है'
                            : 'Running in local sample mode'}
                        </p>
                      </div>
                      {isCloud ? (
                        <button
                          type="button"
                          onClick={onSignOut}
                          className="min-h-[36px] px-3.5 border border-[#CFC6B6] rounded-md font-medium text-[#854532] inline-flex items-center gap-1.5"
                        >
                          <LogOut className="w-3.5 h-3.5" />
                          <span>{txt.signOut}</span>
                        </button>
                      ) : (
                        <button
                          type="button"
                          onClick={onSignIn}
                          className="min-h-[36px] px-3.5 bg-[#315B4B] text-[#FFFCF6] rounded-md font-medium inline-flex items-center gap-1.5"
                        >
                          <LogIn className="w-3.5 h-3.5" />
                          <span>{txt.signInSync}</span>
                        </button>
                      )}
                    </div>
                  </div>
                )}

                {settingsCat === 'help' && (
                  <div className="p-4 rounded-lg bg-[#F3EDE2]/60 border border-[#DDD5C7] space-y-3 text-xs">
                    <p className="text-sm font-semibold text-[#30342F]">
                      {isHi ? 'सहायता व त्वरित गाइड' : 'Counter Guides & Demo Controls'}
                    </p>
                    <button
                      type="button"
                      onClick={() => setSection('help')}
                      className="min-h-[36px] px-4 bg-[#315B4B] text-[#FFFCF6] rounded-md font-medium"
                    >
                      {isHi ? 'पूर्ण सहायता पेज खोलें →' : 'Open Help & Support →'}
                    </button>
                  </div>
                )}
              </div>
            )}

            {/* ==================== F. HELP & SUPPORT ==================== */}
            {section === 'help' && (
              <div className="space-y-5 max-w-2xl">
                <div>
                  <h3 className="text-base font-semibold text-[#30342F]">
                    {isHi ? 'काउंटर सहायता और त्वरित गाइड' : 'Counter Quick-Start & Support'}
                  </h3>
                  <p className="text-xs text-[#5A6056]">
                    {isHi
                      ? 'व्यस्त काउंटर के लिए सरल निर्देश — या आप नीचे दाईं ओर मित्र से पूछ सकते हैं।'
                      : 'Simple steps for daily store work — or ask Mitra anytime in English, Hindi, or Hinglish.'}
                  </p>
                </div>

                <div className="grid sm:grid-cols-2 gap-3 text-xs">
                  <div className="p-4 rounded-lg border border-[#DDD5C7] bg-[#F3EDE2]/60 space-y-1.5">
                    <p className="font-semibold text-[#315B4B]">
                      {isHi ? '1. नया स्टॉक और बिल स्कैन' : '1. Adding Stock & Scanning Bills'}
                    </p>
                    <p className="text-[#5A6056]">
                      {isHi
                        ? 'स्टॉक प्रबंधन में जाकर फोटो/PDF अपलोड करें या बोलकर स्टॉक दर्ज करें। आपकी पुष्टि के बिना कुछ नहीं बदलता।'
                        : 'Open Stock Management to scan purchase bills or speak entries. Nothing changes until you approve.'}
                    </p>
                  </div>
                  <div className="p-4 rounded-lg border border-[#DDD5C7] bg-[#F3EDE2]/60 space-y-1.5">
                    <p className="font-semibold text-[#315B4B]">
                      {isHi ? '2. एक्सपायरी से नुकसान रोकें' : '2. Preventing Expiry Losses'}
                    </p>
                    <p className="text-[#5A6056]">
                      {isHi
                        ? '90 दिन के भीतर एक्सपायर होने वाले बैच होम और अलर्ट में दिखते हैं ताकि आप उन्हें समय पर वापस या ट्रांसफर कर सकें।'
                        : 'Near-expiry batches appear on Home and Stock Management so you can return or rescue them early.'}
                    </p>
                  </div>
                  <div className="p-4 rounded-lg border border-[#DDD5C7] bg-[#F3EDE2]/60 space-y-1.5">
                    <p className="font-semibold text-[#315B4B]">
                      {isHi ? '3. सप्लायर और ग्रुप ऑर्डर' : '3. Suppliers & 5-Pharmacy Group Orders'}
                    </p>
                    <p className="text-[#5A6056]">
                      {isHi
                        ? 'सत्यापित छोटे सप्लायर देखें या बेहतर दर के लिए 5 दुकानों के साथ मिलकर ऑर्डर करें।'
                        : 'Discover reliable smaller distributors or combine requirements with 5 pharmacies for better margins.'}
                    </p>
                  </div>
                  <div className="p-4 rounded-lg border border-[#DDD5C7] bg-[#F3EDE2]/60 space-y-1.5">
                    <p className="font-semibold text-[#315B4B]">
                      {isHi ? '4. फार्मेसी सहायता डेस्क' : '4. Pharmacy Support Desk'}
                    </p>
                    <p className="text-[#5A6056]">
                      {isHi
                        ? 'ईमेल: support@fairmeds.in · समय: सोम–शनि, सुबह 9 से शाम 7'
                        : 'Email: support@fairmeds.in · Mon–Sat, 9 AM to 7 PM IST'}
                    </p>
                  </div>
                </div>

                {!isCloud && (
                  <div className="p-4 rounded-lg border border-[#DDD5C7] bg-[#FFFCF6] space-y-3">
                    <div className="flex flex-wrap items-center justify-between gap-3">
                      <div>
                        <p className="text-xs font-semibold text-[#30342F]">
                          {isHi ? 'सैंपल डेमो डेटा रीसेट करें' : 'Reset Demo Data'}
                        </p>
                        <p className="text-xs text-[#5A6056]">
                          {isHi
                            ? 'केवल इस ब्राउज़र में सहेजे गए डेमो बदलाव हटेंगे; असली Firebase डेटा सुरक्षित रहेगा।'
                            : 'Discards local Pharmacy demo changes in this browser and restores default sample records. Real Firebase data is never affected.'}
                        </p>
                      </div>
                      {!confirmResetDemo && (
                        <button
                          type="button"
                          onClick={() => setConfirmResetDemo(true)}
                          className="min-h-[38px] px-3.5 border border-[#CFC6B6] rounded-md text-xs font-medium text-[#30342F] hover:bg-[#F3EDE2] inline-flex items-center gap-1.5"
                        >
                          <RotateCcw className="w-3.5 h-3.5" />
                          <span>{txt.resetDemo}</span>
                        </button>
                      )}
                    </div>
                    {confirmResetDemo && (
                      <div className="rounded-md border border-[#C94B4B]/40 bg-[#C94B4B]/8 p-3 flex flex-wrap items-center justify-between gap-2.5">
                        <span className="text-xs font-medium text-[#8C2626]">
                          {isHi
                            ? 'क्या आप वाकई सभी डेमो बदलाव हटाकर डिफ़ॉल्ट डेटा वापस लाना चाहते हैं?'
                            : 'Discard all Pharmacy demo changes and restore defaults?'}
                        </span>
                        <div className="flex items-center gap-2">
                          <button
                            type="button"
                            onClick={() => setConfirmResetDemo(false)}
                            className="min-h-[34px] px-3 border border-[#CFC6B6] rounded-md text-xs font-medium text-[#30342F] bg-[#FFFCF6] hover:bg-[#F3EDE2]"
                          >
                            {isHi ? 'रद्द करें' : 'Cancel'}
                          </button>
                          <button
                            type="button"
                            onClick={() => {
                              onResetDemo();
                              setConfirmResetDemo(false);
                              flashSaved(isHi ? 'डेमो डेटा रीसेट हो गया।' : 'Demo data reset to defaults.');
                            }}
                            className="min-h-[34px] px-3 border border-[#C94B4B] rounded-md text-xs font-semibold text-[#FFFCF6] bg-[#B43B3B] hover:bg-[#992F2F] inline-flex items-center gap-1.5"
                          >
                            <RotateCcw className="w-3.5 h-3.5" />
                            <span>{isHi ? 'हाँ, रीसेट करें' : 'Confirm Reset'}</span>
                          </button>
                        </div>
                      </div>
                    )}
                  </div>
                )}
              </div>
            )}
          </div>
        </div>
      </div>
    </div>
  );
};
