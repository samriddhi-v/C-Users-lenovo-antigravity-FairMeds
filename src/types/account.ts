import type { StockMgmtAction } from '../components/pages/HomePage';
import type { Language, WorkspaceSection } from './fairmeds';

export type ThemeMode = 'light' | 'dark' | 'system';

export type FontScale = 'smaller' | 'default' | 'larger';

export type AccountModalSection =
  | 'registration'
  | 'profile'
  | 'staff'
  | 'notifications'
  | 'settings'
  | 'help';

export type SettingsCategory =
  | 'pharmacy'
  | 'staff'
  | 'notifications'
  | 'accessibility'
  | 'security'
  | 'help';

export type StaffRoleId =
  | 'owner'
  | 'pharmacist'
  | 'inventory_manager'
  | 'staff_member';

export type VerificationStatus = 'verified' | 'pending' | 'incomplete';

export interface StaffMember {
  id: string;
  name: string;
  phone: string;
  email: string;
  role: StaffRoleId;
  active: boolean;
  addedAt: string;
}

export type NotificationCategory =
  | 'stock'
  | 'inventory'
  | 'suppliers'
  | 'account';

export type NotificationDestination =
  | {
      kind: 'workspace';
      section: WorkspaceSection;
      subAction?: StockMgmtAction;
      myStockFilter?: 'all' | 'low' | 'expiring' | 'out';
    }
  | {
      kind: 'account';
      tab: AccountModalSection;
    };

export interface NotificationItem {
  id: string;
  category: NotificationCategory;
  title: string;
  detail: string;
  timestampLabel: string;
  unread: boolean;
  severity: 'urgent' | 'warning' | 'info';
  actionLabel: string;
  destination: NotificationDestination;
}

export interface ExtendedAccountState {
  ownerName: string;
  email: string;
  state: string;
  pinCode: string;
  pharmacyType: string;
  licenceType: string;
  licenceValidity: string;
  licenceFileName: string;
  licenceStatus: VerificationStatus;
  gstApplicable: boolean;
  gstFileName: string;
  gstStatus: VerificationStatus;
  registrationStep: 1 | 2 | 3 | 4 | 5;
  registrationStatus: 'draft' | 'submitted' | 'verified';
  staff: StaffMember[];
  notifPrefs: {
    stock: boolean;
    inventory: boolean;
    suppliers: boolean;
    account: boolean;
  };
  readNotificationIds: string[];
  largeTextMode: boolean;
  fontScale?: FontScale;
  reduceMotionMode: boolean;
  themeMode?: ThemeMode;
}

export const STAFF_ROLE_INFO: Record<
  StaffRoleId,
  {
    en: { title: string; summary: string; permissions: string[] };
    hi: { title: string; summary: string; permissions: string[] };
  }
> = {
  owner: {
    en: {
      title: 'Owner / Administrator',
      summary: 'Full access to pharmacy details, staff, approvals, and reports.',
      permissions: [
        'Manage pharmacy licence, GST, and registration',
        'Add or remove staff and change permissions',
        'Approve invoices, group orders, and financial reports',
      ],
    },
    hi: {
      title: 'मालिक / एडमिनिस्ट्रेटर',
      summary: 'दुकान की जानकारी, स्टाफ, बिल स्वीकृति और रिपोर्ट का पूरा अधिकार।',
      permissions: [
        'ड्रग लाइसेंस, GST और पंजीकरण संपादित करें',
        'स्टाफ जोड़ें, हटाएँ और अनुमतियाँ बदलें',
        'बिल, ग्रुप ऑर्डर और वित्तीय रिपोर्ट स्वीकृत करें',
      ],
    },
  },
  pharmacist: {
    en: {
      title: 'Pharmacist',
      summary: 'Daily medicine dispensing, batch verification, and rescue actions.',
      permissions: [
        'Verify invoices, batches, and patient medicine availability',
        'Update stock quantities and handle near-expiry rescues',
        'Place direct orders with verified suppliers',
      ],
    },
    hi: {
      title: 'फार्मासिस्ट',
      summary: 'दैनिक दवा वितरण, बैच जांच और एक्सपायरी बचाव कार्य।',
      permissions: [
        'बिल, बैच और मरीज़ उपलब्धता की पुष्टि करें',
        'स्टॉक मात्रा अपडेट करें और नजदीकी एक्सपायरी संभालें',
        'सत्यापित सप्लायर को ऑर्डर भेजें',
      ],
    },
  },
  inventory_manager: {
    en: {
      title: 'Inventory Manager',
      summary: 'Focused on incoming stock, barcode scanning, and supplier orders.',
      permissions: [
        'Add new stock via form, invoice scan, or barcode',
        'Track low-stock thresholds and join group order pools',
        'Monitor batch expiry alerts and stock logs',
      ],
    },
    hi: {
      title: 'इन्वेंटरी मैनेजर',
      summary: 'नया स्टॉक जोड़ना, बारकोड स्कैन और सप्लायर ऑर्डर प्रबंधन।',
      permissions: [
        'फॉर्म, बिल स्कैन या बारकोड से नया स्टॉक जोड़ें',
        'कम स्टॉक सीमा देखें और ग्रुप ऑर्डर में जुड़ें',
        'बैच एक्सपायरी और स्टॉक गतिविधि की निगरानी करें',
      ],
    },
  },
  staff_member: {
    en: {
      title: 'Staff Member',
      summary: 'Counter support to look up stock and help patients find medicines.',
      permissions: [
        'Search available stock, rack details, and MRP',
        'Check patient availability and alternatives',
        'View daily alerts without modifying store settings',
      ],
    },
    hi: {
      title: 'स्टाफ सदस्य',
      summary: 'काउंटर सहायता: स्टॉक खोजना और मरीज़ों को दवा की जानकारी देना।',
      permissions: [
        'उपलब्ध स्टॉक, बैच और MRP खोजें',
        'मरीज़ उपलब्धता और विकल्प देखें',
        'दुकान की सेटिंग बदले बिना अलर्ट देखें',
      ],
    },
  },
};

export interface AccountUiLocaleProps {
  lang: Language;
}
