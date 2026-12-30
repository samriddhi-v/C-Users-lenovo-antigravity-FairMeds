import { useCallback, useEffect, useMemo, useState } from 'react';
import {
  DEMO_PHARMACIES,
  DEMO_PHARMACY_STAFF,
  DEMO_REGION,
  normalizePrimaryDemoFileName,
} from '../lib/demoEcosystem';
import { daysUntil } from '../lib/demoStore';
import { normalizeFontScale } from './useTheme';
import type {
  ExtendedAccountState,
  NotificationItem,
  StaffMember,
} from '../types/account';
import type {
  InvoiceRecord,
  Language,
  MedicineBatch,
  MedicineItem,
  PharmacyProfile,
  ProcurementPoolItem,
  SupplierOrder,
} from '../types/fairmeds';

const STORAGE_PREFIX = 'fairmeds_account_ext_v1_';
const DEMO_ACCOUNT_EXT_KEY = `${STORAGE_PREFIX}demo`;
const DEMO_ACCOUNT_RESET_EVENT = 'fairmeds:demo-account-reset';

/**
 * Resets ONLY the demo account extension record (`fairmeds_account_ext_v1_demo`)
 * and notifies any mounted preview account hook to reload defaults.
 * Never touches live user account extension keys (`fairmeds_account_ext_v1_<realUid>`).
 */
export function resetDemoAccountExtension(): void {
  try {
    if (typeof window !== 'undefined' && window.localStorage) {
      window.localStorage.removeItem(DEMO_ACCOUNT_EXT_KEY);
      window.dispatchEvent(new CustomEvent(DEMO_ACCOUNT_RESET_EVENT));
    }
  } catch {
    // Ignore restricted storage errors.
  }
}

function createDefaultExtendedState(
  pharmacy: PharmacyProfile,
  userEmail?: string | null,
  userDisplayName?: string | null,
  isDemoUser = false
): ExtendedAccountState {
  const demoStore = DEMO_PHARMACIES[0];
  const ownerStaff = DEMO_PHARMACY_STAFF[0];
  return {
    ownerName: userDisplayName || (isDemoUser ? ownerStaff.name : ''),
    email: userEmail || (isDemoUser ? ownerStaff.email : ''),
    state: isDemoUser ? DEMO_REGION.state : '',
    pinCode: isDemoUser ? demoStore.pinCode : '',
    pharmacyType: 'Retail Pharmacy',
    licenceType: 'Form 20 & 21 Retail Drug Licence',
    licenceValidity: '2028-03-31',
    licenceFileName: isDemoUser ? 'DEMO_Form20_21_SwastikaPharmacy.pdf' : '',
    licenceStatus: pharmacy.drugLicenceNo ? 'verified' : 'incomplete',
    gstApplicable: Boolean(pharmacy.gstin && pharmacy.gstin !== 'EXEMPT'),
    gstFileName: isDemoUser ? 'DEMO_GST_SwastikaPharmacy.pdf' : '',
    gstStatus: pharmacy.gstin ? 'verified' : 'incomplete',
    registrationStep: 1,
    registrationStatus:
      pharmacy.drugLicenceNo && pharmacy.name ? 'verified' : 'draft',
    staff: isDemoUser
      ? DEMO_PHARMACY_STAFF.map((member) => ({ ...member }))
      : userDisplayName || userEmail
      ? [
          {
            id: 'staff-owner',
            name: userDisplayName || 'Owner',
            phone: pharmacy.phone || '',
            email: userEmail || '',
            role: 'owner',
            active: true,
            addedAt: new Date().toISOString().slice(0, 10),
          },
        ]
      : [],
    notifPrefs: {
      stock: true,
      inventory: true,
      suppliers: true,
      account: true,
    },
    readNotificationIds: [],
    largeTextMode: false,
    fontScale: 'md',
    reduceMotionMode: false,
  };
}

export function useAccountUtilities(params: {
  uid: string | null | undefined;
  userEmail: string | null | undefined;
  userDisplayName: string | null | undefined;
  lang: Language;
  pharmacy: PharmacyProfile;
  medicines: MedicineItem[];
  batches: MedicineBatch[];
  invoices: InvoiceRecord[];
  pools: ProcurementPoolItem[];
  supplierOrders: SupplierOrder[];
}) {
  const {
    uid,
    userEmail,
    userDisplayName,
    lang,
    pharmacy,
    medicines,
    batches,
    invoices,
    pools,
    supplierOrders,
  } = params;

  const isDemoUser = !uid || uid === 'demo_pharmacy';
  const storageKey = `${STORAGE_PREFIX}${uid || 'demo'}`;

  const parseStoredExt = (
    raw: string,
    defaults: ExtendedAccountState
  ): ExtendedAccountState => {
    const parsed = JSON.parse(raw) as Partial<ExtendedAccountState>;
    const merged: ExtendedAccountState = {
      ...defaults,
      ...parsed,
      fontScale: normalizeFontScale(parsed.fontScale, parsed.largeTextMode),
    };
    if (!isDemoUser) return merged;
    return {
      ...merged,
      licenceFileName: normalizePrimaryDemoFileName(merged.licenceFileName),
      gstFileName: normalizePrimaryDemoFileName(merged.gstFileName),
    };
  };

  const [ext, setExt] = useState<ExtendedAccountState>(() => {
    const defaults = createDefaultExtendedState(pharmacy, userEmail, userDisplayName, isDemoUser);
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        return parseStoredExt(raw, defaults);
      }
    } catch {
      // fallback to defaults
    }
    return defaults;
  });

  // Reload if signed-in uid changes
  useEffect(() => {
    const defaults = createDefaultExtendedState(pharmacy, userEmail, userDisplayName, isDemoUser);
    try {
      const raw = localStorage.getItem(storageKey);
      if (raw) {
        setExt(parseStoredExt(raw, defaults));
      } else {
        setExt(defaults);
      }
    } catch {
      setExt(defaults);
    }
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [storageKey]);

  // Reset mounted demo account state when Pharmacy demo reset runs (never affects live UID keys).
  useEffect(() => {
    if (!isDemoUser || typeof window === 'undefined') return;
    const onDemoReset = () => {
      setExt(createDefaultExtendedState(pharmacy, userEmail, userDisplayName, true));
    };
    window.addEventListener(DEMO_ACCOUNT_RESET_EVENT, onDemoReset);
    return () => window.removeEventListener(DEMO_ACCOUNT_RESET_EVENT, onDemoReset);
    // eslint-disable-next-line react-hooks/exhaustive-deps
  }, [isDemoUser]);

  // Persist to localStorage
  useEffect(() => {
    try {
      localStorage.setItem(storageKey, JSON.stringify(ext));
    } catch {
      // ignore storage quota errors
    }
  }, [ext, storageKey]);

  const updateExt = useCallback(
    (patch: Partial<ExtendedAccountState>) => {
      setExt((prev) => ({ ...prev, ...patch }));
    },
    []
  );

  const addStaffMember = useCallback(
    (member: Omit<StaffMember, 'id' | 'addedAt'>) => {
      const next: StaffMember = {
        ...member,
        id: `staff-${Date.now()}`,
        addedAt: new Date().toISOString().slice(0, 10),
      };
      setExt((prev) => ({ ...prev, staff: [...prev.staff, next] }));
    },
    []
  );

  const updateStaffMember = useCallback(
    (id: string, patch: Partial<StaffMember>) => {
      setExt((prev) => ({
        ...prev,
        staff: prev.staff.map((m) => (m.id === id ? { ...m, ...patch } : m)),
      }));
    },
    []
  );

  const removeStaffMember = useCallback((id: string) => {
    setExt((prev) => ({
      ...prev,
      staff: prev.staff.filter((m) => m.id !== id),
    }));
  }, []);

  const notifications = useMemo<NotificationItem[]>(() => {
    const isHi = lang === 'hi';
    const items: NotificationItem[] = [];
    const readSet = new Set(ext.readNotificationIds);
    const alertDays = pharmacy.expiryAlertDays || 90;

    // Stock category: near-expiry and low/out-of-stock batches
    const urgentBatches = batches.filter(
      (b) =>
        b.quantity > 0 &&
        b.status !== 'rescued' &&
        daysUntil(b.expiryDate) <= Math.min(45, alertDays)
    );
    const expiringBatches = batches.filter(
      (b) =>
        b.quantity > 0 &&
        b.status !== 'rescued' &&
        daysUntil(b.expiryDate) <= alertDays
    );

    if (ext.notifPrefs.stock) {
      if (urgentBatches.length > 0) {
        const first = urgentBatches[0];
        items.push({
          id: `stock-urgent-${urgentBatches.length}-${first.id}`,
          category: 'stock',
          title: isHi
            ? `${urgentBatches.length} बैच 45 दिनों में एक्सपायर हो रहे हैं`
            : `${urgentBatches.length} batch(es) expiring within 45 days`,
          detail: isHi
            ? `${first.brandName} (बैच ${first.batchNumber}) की एक्सपायरी ${first.expiryDate} है।`
            : `${first.brandName} (Batch ${first.batchNumber}) expires ${first.expiryDate}. Rescue or return early.`,
          timestampLabel: isHi ? 'आज' : 'Today',
          unread: !readSet.has(`stock-urgent-${urgentBatches.length}-${first.id}`),
          severity: 'urgent',
          actionLabel: isHi ? 'बैच संभालें' : 'Review Batches',
          destination: {
            kind: 'workspace',
            section: 'stock_management',
            subAction: 'edit',
          },
        });
      } else if (expiringBatches.length > 0) {
        items.push({
          id: `stock-exp-${expiringBatches.length}`,
          category: 'stock',
          title: isHi
            ? `${expiringBatches.length} बैच ${alertDays} दिनों में एक्सपायर`
            : `${expiringBatches.length} batch(es) nearing expiry (${alertDays}d)`,
          detail: isHi
            ? 'मेरा स्टॉक में जल्द एक्सपायर होने वाले बैच देखें।'
            : 'Check near-expiry stock to avoid shelf losses.',
          timestampLabel: isHi ? 'आज' : 'Today',
          unread: !readSet.has(`stock-exp-${expiringBatches.length}`),
          severity: 'warning',
          actionLabel: isHi ? 'स्टॉक देखें' : 'View Expiring',
          destination: {
            kind: 'workspace',
            section: 'my_stock',
            myStockFilter: 'expiring',
          },
        });
      }

      const outMeds = medicines.filter((m) => m.totalQty === 0);
      const lowMeds = medicines.filter(
        (m) => m.totalQty > 0 && m.totalQty <= m.reorderThreshold
      );

      if (outMeds.length > 0) {
        items.push({
          id: `stock-out-${outMeds.length}`,
          category: 'stock',
          title: isHi
            ? `${outMeds.length} दवाई का स्टॉक समाप्त है`
            : `${outMeds.length} medicine(s) out of stock`,
          detail: outMeds
            .slice(0, 2)
            .map((m) => m.brandName)
            .join(', '),
          timestampLabel: isHi ? 'काउंटर अलर्ट' : 'Counter Alert',
          unread: !readSet.has(`stock-out-${outMeds.length}`),
          severity: 'urgent',
          actionLabel: isHi ? 'कम स्टॉक देखें' : 'View Low Stock',
          destination: {
            kind: 'workspace',
            section: 'my_stock',
            myStockFilter: 'out',
          },
        });
      }

      if (lowMeds.length > 0) {
        items.push({
          id: `stock-low-${lowMeds.length}`,
          category: 'stock',
          title: isHi
            ? `${lowMeds.length} दवाइयों का स्टॉक कम है`
            : `${lowMeds.length} medicine(s) below reorder level`,
          detail: lowMeds
            .slice(0, 3)
            .map((m) => m.brandName)
            .join(', '),
          timestampLabel: isHi ? 'आज' : 'Today',
          unread: !readSet.has(`stock-low-${lowMeds.length}`),
          severity: 'warning',
          actionLabel: isHi ? 'रीऑर्डर देखें' : 'Check Stock',
          destination: {
            kind: 'workspace',
            section: 'my_stock',
            myStockFilter: 'low',
          },
        });
      }
    }

    // Inventory category: pending invoices & catalog checks
    if (ext.notifPrefs.inventory) {
      const pendingInvoices = invoices.filter(
        (i) => i.status === 'pending_verification'
      );
      if (pendingInvoices.length > 0) {
        items.push({
          id: `inv-pending-${pendingInvoices.length}`,
          category: 'inventory',
          title: isHi
            ? `${pendingInvoices.length} खरीद बिल आपकी पुष्टि की प्रतीक्षा में हैं`
            : `${pendingInvoices.length} purchase invoice(s) awaiting approval`,
          detail: `${pendingInvoices[0].invoiceNumber} · ${pendingInvoices[0].supplierName}`,
          timestampLabel: pendingInvoices[0].invoiceDate,
          unread: !readSet.has(`inv-pending-${pendingInvoices.length}`),
          severity: 'warning',
          actionLabel: isHi ? 'बिल जाँचें' : 'Verify Invoice',
          destination: {
            kind: 'workspace',
            section: 'stock_management',
            subAction: 'invoice',
          },
        });
      }
    }

    // Suppliers & Orders category
    if (ext.notifPrefs.suppliers) {
      const readyPools = pools.filter((p) => p.status === 'quotes_ready');
      if (readyPools.length > 0) {
        items.push({
          id: `sup-pool-${readyPools[0].id}`,
          category: 'suppliers',
          title: isHi
            ? `ग्रुप ऑर्डर कोटेशन तैयार: ${readyPools[0].medicineName}`
            : `Group order quotes ready for ${readyPools[0].medicineName}`,
          detail: isHi
            ? `सर्वोत्तम दर ₹${readyPools[0].bestQuotePrice}/यूनिट (${readyPools[0].bestSupplierName})`
            : `Best rate ₹${readyPools[0].bestQuotePrice}/unit via ${readyPools[0].bestSupplierName}`,
          timestampLabel: isHi ? 'ग्रुप पूल' : 'Pool Update',
          unread: !readSet.has(`sup-pool-${readyPools[0].id}`),
          severity: 'info',
          actionLabel: isHi ? 'कोटेशन देखें' : 'Review Quotes',
          destination: {
            kind: 'workspace',
            section: 'suppliers_orders',
          },
        });
      }

      const activeOrders = supplierOrders.filter((o) => o.status === 'ordered');
      if (activeOrders.length > 0) {
        items.push({
          id: `sup-order-${activeOrders[0].id}`,
          category: 'suppliers',
          title: isHi
            ? `ऑर्डर रास्ते में: ${activeOrders[0].supplierName}`
            : `Delivery pending from ${activeOrders[0].supplierName}`,
          detail: activeOrders[0].itemsSummary,
          timestampLabel: activeOrders[0].dateLabel,
          unread: !readSet.has(`sup-order-${activeOrders[0].id}`),
          severity: 'info',
          actionLabel: isHi ? 'ऑर्डर खोलें' : 'Open Orders',
          destination: {
            kind: 'workspace',
            section: 'suppliers_orders',
          },
        });
      }
    }

    // Account category
    if (ext.notifPrefs.account) {
      if (ext.registrationStatus !== 'verified' || ext.licenceStatus !== 'verified') {
        items.push({
          id: 'acct-reg-pending',
          category: 'account',
          title: isHi
            ? 'फार्मेसी पंजीकरण सत्यापन पूरा करें'
            : 'Complete pharmacy registration verification',
          detail: isHi
            ? 'दुकान सत्यापन पूरा करने के लिए ड्रग लाइसेंस और GST विवरण जाँचें।'
            : 'Review drug licence and GST details to mark your store verified.',
          timestampLabel: isHi ? 'खाता' : 'Account',
          unread: !readSet.has('acct-reg-pending'),
          severity: 'warning',
          actionLabel: isHi ? 'पंजीकरण खोलें' : 'Finish Setup',
          destination: {
            kind: 'account',
            tab: 'registration',
          },
        });
      } else {
        items.push({
          id: 'acct-licence-ok',
          category: 'account',
          title: isHi
            ? 'फार्मेसी प्रोफ़ाइल और ड्रग लाइसेंस सक्रिय'
            : 'Pharmacy licence & store profile active',
          detail: `${pharmacy.name} · DL ${pharmacy.drugLicenceNo}`,
          timestampLabel: isHi ? 'सत्यापित' : 'Verified',
          unread: !readSet.has('acct-licence-ok'),
          severity: 'info',
          actionLabel: isHi ? 'प्रोफ़ाइल देखें' : 'View Profile',
          destination: {
            kind: 'account',
            tab: 'profile',
          },
        });
      }
    }

    return items;
  }, [
    lang,
    ext.readNotificationIds,
    ext.notifPrefs,
    ext.registrationStatus,
    ext.licenceStatus,
    pharmacy.expiryAlertDays,
    pharmacy.name,
    pharmacy.drugLicenceNo,
    batches,
    medicines,
    invoices,
    pools,
    supplierOrders,
  ]);

  const unreadCount = useMemo(
    () => notifications.filter((n) => n.unread).length,
    [notifications]
  );

  const markAsRead = useCallback((id: string) => {
    setExt((prev) =>
      prev.readNotificationIds.includes(id)
        ? prev
        : { ...prev, readNotificationIds: [...prev.readNotificationIds, id] }
    );
  }, []);

  const markAllAsRead = useCallback(() => {
    setExt((prev) => ({
      ...prev,
      readNotificationIds: Array.from(
        new Set([...prev.readNotificationIds, ...notifications.map((n) => n.id)])
      ),
    }));
  }, [notifications]);

  const exportInventoryCsv = useCallback(() => {
    const header = [
      'Brand Name',
      'Composition',
      'Strength',
      'Dosage Form',
      'Total Qty',
      'Reorder Threshold',
      'MRP (INR)',
      'Last Verified',
    ].join(',');
    const rows = medicines.map((m) =>
      [
        `"${m.brandName.replace(/"/g, '""')}"`,
        `"${m.composition.replace(/"/g, '""')}"`,
        `"${m.strength}"`,
        `"${m.dosageForm}"`,
        m.totalQty,
        m.reorderThreshold,
        m.mrp,
        `"${m.lastVerifiedAt}"`,
      ].join(',')
    );
    const csv = [header, ...rows].join('\n');
    const blob = new Blob([csv], { type: 'text/csv;charset=utf-8;' });
    const url = URL.createObjectURL(blob);
    const link = document.createElement('a');
    link.href = url;
    link.download = `fairmeds-inventory-${new Date().toISOString().slice(0, 10)}.csv`;
    document.body.appendChild(link);
    link.click();
    document.body.removeChild(link);
    URL.revokeObjectURL(url);
  }, [medicines]);

  return {
    ext,
    updateExt,
    addStaffMember,
    updateStaffMember,
    removeStaffMember,
    notifications,
    unreadCount,
    markAsRead,
    markAllAsRead,
    exportInventoryCsv,
  };
}
