import type { SupplierOrder } from '../types/fairmeds';

export type DeliveryUpdateStatus =
  | 'received_on_time'
  | 'received_late'
  | 'received_with_issues'
  | 'not_yet_received'
  | 'disputed';

export interface DeliveryStatusMeta {
  value: DeliveryUpdateStatus;
  label: string;
  baseStatus: SupplierOrder['status'];
  onTimeAndAccurate: boolean;
  tone: 'success' | 'warn' | 'danger' | 'info';
}

export const DELIVERY_STATUS_OPTIONS: DeliveryStatusMeta[] = [
  {
    value: 'received_on_time',
    label: 'Received on Time',
    baseStatus: 'delivered',
    onTimeAndAccurate: true,
    tone: 'success',
  },
  {
    value: 'received_late',
    label: 'Received Late',
    baseStatus: 'delivered',
    onTimeAndAccurate: false,
    tone: 'warn',
  },
  {
    value: 'received_with_issues',
    label: 'Received with Issues',
    baseStatus: 'disputed',
    onTimeAndAccurate: false,
    tone: 'warn',
  },
  {
    value: 'not_yet_received',
    label: 'Not Yet Received',
    baseStatus: 'ordered',
    onTimeAndAccurate: false,
    tone: 'info',
  },
  {
    value: 'disputed',
    label: 'Disputed',
    baseStatus: 'disputed',
    onTimeAndAccurate: false,
    tone: 'danger',
  },
];

export const DELIVERY_ISSUE_SUGGESTIONS: string[] = [
  'Late delivery',
  'Missing items',
  'Damaged packaging',
  'Incorrect products',
];

const STATUS_META_MAP: Record<DeliveryUpdateStatus, DeliveryStatusMeta> =
  DELIVERY_STATUS_OPTIONS.reduce(
    (acc, item) => {
      acc[item.value] = item;
      return acc;
    },
    {} as Record<DeliveryUpdateStatus, DeliveryStatusMeta>
  );

export function getDeliveryStatusMeta(status: DeliveryUpdateStatus): DeliveryStatusMeta {
  return STATUS_META_MAP[status];
}

function stripKnownPrefix(raw: string, prefix: string): string | null {
  const lower = raw.toLowerCase();
  const p = prefix.toLowerCase();
  if (lower === p) return '';
  if (lower.startsWith(`${p}:`)) return raw.slice(prefix.length + 1).trim();
  if (lower.startsWith(`${p} -`)) return raw.slice(prefix.length + 2).trim();
  if (lower.startsWith(`${p} —`)) return raw.slice(prefix.length + 2).trim();
  return null;
}

/**
 * Parses an existing SupplierOrder into a rich delivery status and clean note
 * without requiring schema migrations or breaking existing Firestore rules.
 */
export function parseOrderDelivery(order: SupplierOrder): {
  deliveryStatus: DeliveryUpdateStatus;
  note: string;
  meta: DeliveryStatusMeta;
} {
  const rawReason = (order.disputeReason || '').trim();

  if (order.status === 'ordered') {
    const note = stripKnownPrefix(rawReason, 'Not yet received');
    const deliveryStatus: DeliveryUpdateStatus = 'not_yet_received';
    return {
      deliveryStatus,
      note: note !== null ? note : rawReason,
      meta: STATUS_META_MAP[deliveryStatus],
    };
  }

  if (order.status === 'delivered') {
    const lateNote = stripKnownPrefix(rawReason, 'Received late');
    if (lateNote !== null) {
      return {
        deliveryStatus: 'received_late',
        note: lateNote,
        meta: STATUS_META_MAP.received_late,
      };
    }
    const onTimeNote = stripKnownPrefix(rawReason, 'Received on time');
    return {
      deliveryStatus: 'received_on_time',
      note: onTimeNote !== null ? onTimeNote : rawReason,
      meta: STATUS_META_MAP.received_on_time,
    };
  }

  // order.status === 'disputed'
  const issuesNote = stripKnownPrefix(rawReason, 'Received with issues');
  if (issuesNote !== null) {
    return {
      deliveryStatus: 'received_with_issues',
      note: issuesNote,
      meta: STATUS_META_MAP.received_with_issues,
    };
  }
  const disputedNote = stripKnownPrefix(rawReason, 'Disputed');
  return {
    deliveryStatus: 'disputed',
    note: disputedNote !== null ? disputedNote : rawReason,
    meta: STATUS_META_MAP.disputed,
  };
}

/**
 * Encodes a rich delivery status update strictly into SupplierOrder's existing
 * `status` ('ordered' | 'delivered' | 'disputed') and `disputeReason` (<= 300 chars)
 * so existing cloud Firestore rules and metrics remain 100% compatible.
 */
export function encodeOrderDeliveryUpdate(
  deliveryStatus: DeliveryUpdateStatus,
  note?: string
): {
  status: SupplierOrder['status'];
  onTimeAndAccurate: boolean;
  disputeReason: string;
  label: string;
} {
  const meta = STATUS_META_MAP[deliveryStatus];
  const cleanNote = (note || '').trim().replace(/\s+/g, ' ');

  let disputeReason = '';
  if (deliveryStatus === 'received_on_time') {
    disputeReason = cleanNote ? `Received on time: ${cleanNote}` : '';
  } else if (deliveryStatus === 'received_late') {
    disputeReason = cleanNote ? `Received late: ${cleanNote}` : 'Received late';
  } else if (deliveryStatus === 'received_with_issues') {
    disputeReason = cleanNote ? `Received with issues: ${cleanNote}` : 'Received with issues';
  } else if (deliveryStatus === 'not_yet_received') {
    disputeReason = cleanNote ? `Not yet received: ${cleanNote}` : '';
  } else {
    disputeReason = cleanNote ? `Disputed: ${cleanNote}` : 'Disputed';
  }

  return {
    status: meta.baseStatus,
    onTimeAndAccurate: meta.onTimeAndAccurate,
    disputeReason: disputeReason.slice(0, 300),
    label: meta.label,
  };
}

/**
 * Pure order workflow status helpers (decoupled from reviewable DeliveryFeedbackRecord).
 * SupplierOrder.status strictly represents fulfillment lifecycle: ordered | delivered | disputed.
 */
export const ORDER_WORKFLOW_STATUSES: ReadonlyArray<SupplierOrder['status']> = [
  'ordered',
  'delivered',
  'disputed',
];

export function isValidOrderWorkflowStatus(
  status: unknown
): status is SupplierOrder['status'] {
  return status === 'ordered' || status === 'delivered' || status === 'disputed';
}

export function getOrderWorkflowStatusMeta(status: SupplierOrder['status']): {
  label: string;
  tone: 'info' | 'success' | 'danger';
} {
  switch (status) {
    case 'ordered':
      return { label: 'Ordered', tone: 'info' };
    case 'delivered':
      return { label: 'Delivered', tone: 'success' };
    case 'disputed':
      return { label: 'Disputed', tone: 'danger' };
  }
}
