import type { Language, WorkspaceSection } from '../types/fairmeds';

export const NAV_LABELS: Record<WorkspaceSection, { en: string; hi: string }> = {
  home: { en: 'Home', hi: 'होम' },
  my_stock: { en: 'My Stock', hi: 'मेरा स्टॉक' },
  stock_management: { en: 'Stock Management', hi: 'स्टॉक प्रबंधन' },
  find_medicines: { en: 'Find Medicines', hi: 'दवा खोजें' },
  suppliers_orders: { en: 'Suppliers & Orders', hi: 'सप्लायर व ऑर्डर' },
  reports: { en: 'Reports', hi: 'रिपोर्ट्स' },
};

export const TEXT = {
  en: {
    // Utility & Shell
    demoBadge: 'Sample Demo Data',
    cloudBadge: 'Cloud Synced',
    notifications: 'Alerts',
    profileSettings: 'Settings & Profile',
    signInSync: 'Sign in with Google',
    signOut: 'Sign Out',
    resetDemo: 'Reset Sample Data',

    // Home
    welcomePrefix: 'Good day,',
    welcomeHelper: 'Here is what needs your attention at the counter today.',
    importantAlerts: 'Needs Your Attention',
    noAlerts: 'All stock levels and expiry dates look healthy today.',
    quickActions: 'Quick Actions',
    qaAddStock: '+ Add Stock',
    qaScanInvoice: 'Scan Invoice',
    qaUpdateStock: 'Update Stock',
    qaFindMedicine: 'Find a Medicine',
    overviewHeading: 'Store Snapshot',
    totalMedicines: 'Medicines in Stock',
    lowStockItems: 'Low Stock',
    expiring90Days: 'Expiring in 90 Days',
    valueSaved: 'Value Saved',

    // My Stock
    myStockTitle: 'My Stock',
    myStockDesc: 'Search and check available medicines, quantities, and batch expiry dates.',
    searchStockPlaceholder: 'Search by medicine name, brand, or salt...',
    filterAll: 'All Stock',
    filterLow: 'Low Stock',
    filterExpiring: 'Expiring Soon',
    filterOut: 'Out of Stock',
    openToEdit: 'Update in Stock Management',

    // Stock Management
    stockMgmtTitle: 'Stock Management',
    stockMgmtDesc: 'Add new stock, scan bills or barcodes, edit batches, and review stock changes.',
    actAdd: 'Add New Stock',
    actInvoice: 'Scan / Upload Invoice',
    actBarcode: 'Barcode Scan',
    actEdit: 'Update / Edit Stock',
    actActivity: 'Stock Activity',

    // Find Medicines
    findTitle: 'Find Medicines',
    findDesc: 'Search the medicine catalogue, check verified availability, or scan a prescription. The separate patient-facing portal is available at /patient.',
    patientViewBtn: 'Availability Lookup',
    pharmacistViewBtn: 'Manage My Store',

    // Suppliers & Orders
    supTitle: 'Suppliers & Orders',
    supDesc: 'Find verified suppliers and join 5-pharmacy group orders for better rates.',
    tabSuppliers: 'Find Suppliers (FairReach)',
    tabGroupOrders: 'Group Orders (Pool)',

    // Reports
    repTitle: 'Reports',
    repDesc: 'Clear summary of your current stock value, expiring items, and savings.',

    // Account & Utilities (Stage 3)
    menuRegistration: 'Pharmacy Registration',
    menuProfile: 'Pharmacy Profile',
    menuStaff: 'Staff & Access',
    menuNotifications: 'Notifications',
    menuSettings: 'Settings',
    menuHelp: 'Help & Support',
    markAllRead: 'Mark all as read',
    markAsRead: 'Mark as read',
    viewAll: 'View all',
    allCaughtUp: 'You are all caught up. No notifications in this category.',
    catAll: 'All',
    catStock: 'Stock',
    catInventory: 'Inventory',
    catSuppliers: 'Suppliers & Orders',
    catAccount: 'Account',
    saveContinueLater: 'Save & Continue Later',
  },
  hi: {
    // Utility & Shell
    demoBadge: 'सैंपल डेमो डेटा',
    cloudBadge: 'क्लाउड सिंक',
    notifications: 'सूचनाएँ',
    profileSettings: 'खाता व सेटिंग्स',
    signInSync: 'Google से साइन इन',
    signOut: 'साइन आउट',
    resetDemo: 'डेमो डेटा रीसेट करें',

    // Home
    welcomePrefix: 'नमस्ते,',
    welcomeHelper: 'आज काउंटर पर इन बातों पर ध्यान देना ज़रूरी है।',
    importantAlerts: 'आज के ज़रूरी अलर्ट',
    noAlerts: 'आज सभी दवाइयों का स्टॉक और एक्सपायरी संतुलित है।',
    quickActions: 'त्वरित कार्य',
    qaAddStock: '+ स्टॉक जोड़ें',
    qaScanInvoice: 'बिल स्कैन करें',
    qaUpdateStock: 'स्टॉक बदलें',
    qaFindMedicine: 'दवा खोजें',
    overviewHeading: 'दुकान सारांश',
    totalMedicines: 'स्टॉक में दवाइयाँ',
    lowStockItems: 'कम स्टॉक',
    expiring90Days: '90 दिन में एक्सपायरी',
    valueSaved: 'बचाई गई राशि',

    // My Stock
    myStockTitle: 'मेरा स्टॉक',
    myStockDesc: 'उपलब्ध दवाइयाँ, मात्रा और बैच एक्सपायरी तिथि देखें व खोजें।',
    searchStockPlaceholder: 'दवा, ब्रांड या साल्ट से खोजें...',
    filterAll: 'सभी स्टॉक',
    filterLow: 'कम स्टॉक',
    filterExpiring: 'जल्द एक्सपायर',
    filterOut: 'स्टॉक समाप्त',
    openToEdit: 'स्टॉक प्रबंधन में बदलें',

    // Stock Management
    stockMgmtTitle: 'स्टॉक प्रबंधन',
    stockMgmtDesc: 'नया स्टॉक जोड़ें, बिल या बारकोड स्कैन करें, बैच सुधारें और इतिहास देखें।',
    actAdd: 'नया स्टॉक जोड़ें',
    actInvoice: 'बिल स्कैन / अपलोड',
    actBarcode: 'बारकोड स्कैन',
    actEdit: 'स्टॉक सुधारें / बदलें',
    actActivity: 'स्टॉक गतिविधि',

    // Find Medicines
    findTitle: 'दवा खोजें',
    findDesc: 'दवा कैटलॉग खोजें, सत्यापित उपलब्धता देखें या पर्चा स्कैन करें। अलग मरीज़ पोर्टल /patient पर उपलब्ध है।',
    patientViewBtn: 'उपलब्धता खोज',
    pharmacistViewBtn: 'अपनी दुकान संभालें',

    // Suppliers & Orders
    supTitle: 'सप्लायर व ऑर्डर',
    supDesc: 'सत्यापित सप्लायर खोजें और बेहतर दरों के लिए 5-फार्मेसी ग्रुप ऑर्डर में जुड़ें।',
    tabSuppliers: 'सप्लायर खोजें (FairReach)',
    tabGroupOrders: 'ग्रुप ऑर्डर (Pool)',

    // Reports
    repTitle: 'रिपोर्ट्स',
    repDesc: 'मौजूदा स्टॉक मूल्य, एक्सपायर होने वाली दवाइयों और बचत का सरल सारांश।',

    // Account & Utilities (Stage 3)
    menuRegistration: 'फार्मेसी पंजीकरण',
    menuProfile: 'फार्मेसी प्रोफ़ाइल',
    menuStaff: 'स्टाफ और एक्सेस',
    menuNotifications: 'सूचनाएँ',
    menuSettings: 'सेटिंग्स',
    menuHelp: 'सहायता व गाइड',
    markAllRead: 'सभी पढ़ा हुआ चिह्नित करें',
    markAsRead: 'पढ़ा हुआ चिह्नित करें',
    viewAll: 'सभी देखें',
    allCaughtUp: 'इस श्रेणी में कोई नई सूचना नहीं है।',
    catAll: 'सभी',
    catStock: 'स्टॉक',
    catInventory: 'इन्वेंटरी',
    catSuppliers: 'सप्लायर व ऑर्डर',
    catAccount: 'खाता',
    saveContinueLater: 'सहेजें और बाद में जारी रखें',
  },
} as const;

export function getText(lang: Language) {
  return TEXT[lang];
}
