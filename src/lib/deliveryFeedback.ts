import {
  DELIVERY_FEEDBACK_MAX_ISSUES,
  DELIVERY_FEEDBACK_NOTE_MAX_LENGTH,
  DELIVERY_FEEDBACK_REVIEW_REASON_MAX_LENGTH,
  type DeliveryFeedbackIssueCategory,
  type DeliveryFeedbackOutcome,
  type DeliveryFeedbackRecord,
  type DeliveryFeedbackReviewStatus,
  type SupplierOrder,
} from '../types/fairmeds';

export const DELIVERY_FEEDBACK_OUTCOMES: DeliveryFeedbackOutcome[] = [
  'on_time',
  'late',
  'received_with_issues',
  'not_yet_received',
];

export const DELIVERY_FEEDBACK_ISSUE_CATEGORIES: DeliveryFeedbackIssueCategory[] = [
  'late_delivery',
  'missing_items',
  'damaged_packaging',
  'incorrect_products',
  'quality_concern',
  'other',
];

export const DELIVERY_FEEDBACK_REVIEW_STATUSES: DeliveryFeedbackReviewStatus[] = [
  'pending',
  'confirmed',
  'rejected',
  'resolved',
];

export const TERMINAL_REVIEW_STATUSES: ReadonlySet<DeliveryFeedbackReviewStatus> = new Set([
  'confirmed',
  'rejected',
  'resolved',
]);

const VALID_ID_RE = /^[a-zA-Z0-9_-]{1,128}$/;
const OUTCOME_SET = new Set<string>(DELIVERY_FEEDBACK_OUTCOMES);
const ISSUE_SET = new Set<string>(DELIVERY_FEEDBACK_ISSUE_CATEGORIES);
const REVIEW_STATUS_SET = new Set<string>(DELIVERY_FEEDBACK_REVIEW_STATUSES);

export function isValidFeedbackEntityId(id: unknown): id is string {
  return typeof id === 'string' && VALID_ID_RE.test(id);
}

/**
 * Deterministic ID enforcing at most one delivery feedback record per pharmacy order.
 * Matches firestore.rules: feedbackId == pharmacyId + '__' + orderId.
 */
export function buildDeliveryFeedbackId(pharmacyId: string, orderId: string): string | null {
  if (!isValidFeedbackEntityId(pharmacyId) || !isValidFeedbackEntityId(orderId)) {
    return null;
  }
  const combined = `${pharmacyId}__${orderId}`;
  return VALID_ID_RE.test(combined) ? combined : null;
}

export function sanitizeFeedbackText(raw: string | undefined, maxLen: number): string {
  return (raw || '').trim().replace(/\s+/g, ' ').slice(0, maxLen);
}

export function normalizeIssueCategories(
  categories: readonly DeliveryFeedbackIssueCategory[] | undefined,
  outcome: DeliveryFeedbackOutcome
): DeliveryFeedbackIssueCategory[] {
  if (outcome === 'on_time') return [];
  const seen = new Set<DeliveryFeedbackIssueCategory>();
  for (const cat of categories || []) {
    if (ISSUE_SET.has(cat)) {
      seen.add(cat);
      if (seen.size >= DELIVERY_FEEDBACK_MAX_ISSUES) break;
    }
  }
  if (outcome === 'late' && !seen.has('late_delivery')) {
    seen.add('late_delivery');
  }
  return Array.from(seen).slice(0, DELIVERY_FEEDBACK_MAX_ISSUES);
}

export interface DeliveryFeedbackSubmissionInput {
  pharmacyId: string;
  order: SupplierOrder | null | undefined;
  submitterId: string;
  outcome: DeliveryFeedbackOutcome;
  issueCategories?: DeliveryFeedbackIssueCategory[];
  note?: string;
  existingFeedback?: readonly DeliveryFeedbackRecord[];
  supplierOwnerId?: string;
  isDemo?: boolean;
  submittedAtLabel?: string;
}

export type ValidationResult<T> =
  | { ok: true; value: T }
  | { ok: false; error: string };

/**
 * Strictly validates delivery feedback creation before persisting in demo storage or Firestore.
 */
export function validateDeliveryFeedbackInput(
  input: DeliveryFeedbackSubmissionInput
): ValidationResult<DeliveryFeedbackRecord> {
  const {
    pharmacyId,
    order,
    submitterId,
    outcome,
    note,
    existingFeedback = [],
    supplierOwnerId,
    isDemo = false,
  } = input;

  if (!isValidFeedbackEntityId(pharmacyId)) {
    return { ok: false, error: 'Invalid pharmacy identifier.' };
  }
  if (!isValidFeedbackEntityId(submitterId)) {
    return { ok: false, error: 'Invalid submitter identifier.' };
  }
  if (!order) {
    return { ok: false, error: 'Referenced order does not exist.' };
  }
  if (!isValidFeedbackEntityId(order.id) || !isValidFeedbackEntityId(order.supplierId)) {
    return { ok: false, error: 'Order or supplier identifier is invalid.' };
  }
  if (order.pharmacyId !== pharmacyId) {
    return { ok: false, error: 'Cannot submit feedback for another pharmacy’s order.' };
  }
  if (supplierOwnerId && supplierOwnerId === submitterId) {
    return { ok: false, error: 'Suppliers cannot submit delivery feedback for themselves.' };
  }
  if (!OUTCOME_SET.has(outcome)) {
    return { ok: false, error: 'Unsupported delivery feedback outcome.' };
  }

  const feedbackId = buildDeliveryFeedbackId(pharmacyId, order.id);
  if (!feedbackId) {
    return { ok: false, error: 'Unable to construct a valid feedback record identifier.' };
  }

  const duplicate = existingFeedback.some(
    (fb) =>
      fb.id === feedbackId || (fb.pharmacyId === pharmacyId && fb.orderId === order.id)
  );
  if (duplicate) {
    return { ok: false, error: 'Feedback has already been submitted for this order.' };
  }

  const rawNote = typeof note === 'string' ? note.trim().replace(/\s+/g, ' ') : '';
  if (rawNote.length > DELIVERY_FEEDBACK_NOTE_MAX_LENGTH) {
    return {
      ok: false,
      error: `Feedback note must be ${DELIVERY_FEEDBACK_NOTE_MAX_LENGTH} characters or fewer.`,
    };
  }

  const rawCategories = input.issueCategories || [];
  if (rawCategories.length > DELIVERY_FEEDBACK_MAX_ISSUES) {
    return {
      ok: false,
      error: `At most ${DELIVERY_FEEDBACK_MAX_ISSUES} issue categories are allowed.`,
    };
  }
  for (const cat of rawCategories) {
    if (!ISSUE_SET.has(cat)) {
      return { ok: false, error: `Unsupported issue category: ${String(cat)}.` };
    }
  }

  const issueCategories = normalizeIssueCategories(rawCategories, outcome);
  if (outcome === 'received_with_issues' && issueCategories.length === 0 && !rawNote) {
    return {
      ok: false,
      error: 'Select at least one issue category or describe the delivery issue.',
    };
  }

  const submittedAt =
    input.submittedAtLabel || new Date().toISOString().slice(0, 16).replace('T', ' ');

  return {
    ok: true,
    value: {
      id: feedbackId,
      pharmacyId,
      supplierId: order.supplierId,
      orderId: order.id,
      submitterId,
      submittedAt,
      outcome,
      issueCategories,
      ...(rawNote ? { note: rawNote } : {}),
      reviewStatus: 'pending',
      ...(isDemo ? { isDemo: true } : {}),
    },
  };
}

export interface DeliveryFeedbackReviewInput {
  existing: DeliveryFeedbackRecord | null | undefined;
  nextReviewStatus: DeliveryFeedbackReviewStatus;
  actorUid: string;
  isAuthorizedReviewer: boolean;
  supplierOwnerId?: string;
  reviewReason?: string;
  reviewedAtLabel?: string;
}

/**
 * Validates a review decision transition strictly:
 * - Only authorized reviewers can review.
 * - Submitters cannot review their own feedback.
 * - Supplier owners cannot review feedback about themselves.
 * - Terminal states (confirmed / rejected / resolved) cannot be changed.
 */
export function validateDeliveryFeedbackTransition(
  input: DeliveryFeedbackReviewInput
): ValidationResult<{
  reviewStatus: DeliveryFeedbackReviewStatus;
  reviewerId: string;
  reviewedAt: string;
  reviewReason: string;
}> {
  const {
    existing,
    nextReviewStatus,
    actorUid,
    isAuthorizedReviewer,
    supplierOwnerId,
    reviewReason,
  } = input;

  if (!existing) {
    return { ok: false, error: 'Delivery feedback record not found.' };
  }
  if (!isAuthorizedReviewer) {
    return { ok: false, error: 'Only authorized reviewers can review delivery feedback.' };
  }
  if (!isValidFeedbackEntityId(actorUid)) {
    return { ok: false, error: 'Invalid reviewer identifier.' };
  }
  if (existing.submitterId === actorUid) {
    return { ok: false, error: 'Submitters cannot review or confirm their own feedback.' };
  }
  if (supplierOwnerId && supplierOwnerId === actorUid) {
    return { ok: false, error: 'Suppliers cannot review feedback submitted about themselves.' };
  }
  if (TERMINAL_REVIEW_STATUSES.has(existing.reviewStatus)) {
    return {
      ok: false,
      error: `This feedback decision (${existing.reviewStatus}) is final and cannot be changed.`,
    };
  }
  if (
    nextReviewStatus !== 'confirmed' &&
    nextReviewStatus !== 'rejected' &&
    nextReviewStatus !== 'resolved'
  ) {
    return { ok: false, error: 'Review decision must be confirmed, rejected, or resolved.' };
  }

  const cleanReason = typeof reviewReason === 'string' ? reviewReason.trim().replace(/\s+/g, ' ') : '';
  if (cleanReason.length > DELIVERY_FEEDBACK_REVIEW_REASON_MAX_LENGTH) {
    return {
      ok: false,
      error: `Review reason must be ${DELIVERY_FEEDBACK_REVIEW_REASON_MAX_LENGTH} characters or fewer.`,
    };
  }
  if ((nextReviewStatus === 'rejected' || nextReviewStatus === 'resolved') && !cleanReason) {
    return {
      ok: false,
      error: `Please provide a short reason before marking feedback as ${nextReviewStatus}.`,
    };
  }

  return {
    ok: true,
    value: {
      reviewStatus: nextReviewStatus,
      reviewerId: actorUid,
      reviewedAt: input.reviewedAtLabel || new Date().toISOString().slice(0, 16).replace('T', ' '),
      reviewReason: cleanReason,
    },
  };
}

/**
 * Runtime guard used by demo persistence validation so corrupted localStorage entries
 * are rejected cleanly without crashing the workspace.
 */
export function isValidDeliveryFeedbackRecord(value: unknown): value is DeliveryFeedbackRecord {
  if (!value || typeof value !== 'object' || Array.isArray(value)) return false;
  const r = value as Record<string, unknown>;
  if (
    !isValidFeedbackEntityId(r.id) ||
    !isValidFeedbackEntityId(r.pharmacyId) ||
    !isValidFeedbackEntityId(r.supplierId) ||
    !isValidFeedbackEntityId(r.orderId) ||
    !isValidFeedbackEntityId(r.submitterId)
  ) {
    return false;
  }
  if (typeof r.submittedAt !== 'string' || r.submittedAt.length < 4 || r.submittedAt.length > 40) {
    return false;
  }
  if (typeof r.outcome !== 'string' || !OUTCOME_SET.has(r.outcome)) {
    return false;
  }
  if (typeof r.reviewStatus !== 'string' || !REVIEW_STATUS_SET.has(r.reviewStatus)) {
    return false;
  }
  if (!Array.isArray(r.issueCategories) || r.issueCategories.length > DELIVERY_FEEDBACK_MAX_ISSUES) {
    return false;
  }
  if (!r.issueCategories.every((c) => typeof c === 'string' && ISSUE_SET.has(c))) {
    return false;
  }
  if (
    r.note !== undefined &&
    (typeof r.note !== 'string' || r.note.length > DELIVERY_FEEDBACK_NOTE_MAX_LENGTH)
  ) {
    return false;
  }
  if (r.reviewerId !== undefined && !isValidFeedbackEntityId(r.reviewerId)) {
    return false;
  }
  if (
    r.reviewedAt !== undefined &&
    (typeof r.reviewedAt !== 'string' || r.reviewedAt.length > 40)
  ) {
    return false;
  }
  if (
    r.reviewReason !== undefined &&
    (typeof r.reviewReason !== 'string' ||
      r.reviewReason.length > DELIVERY_FEEDBACK_REVIEW_REASON_MAX_LENGTH)
  ) {
    return false;
  }
  if (r.isDemo !== undefined && typeof r.isDemo !== 'boolean') {
    return false;
  }
  return true;
}

/**
 * Checks whether a feedback record is eligible to influence FairReach reliability ranking.
 * Strict rules:
 * - Only `confirmed` feedback is eligible (pending, rejected, and resolved do not penalise/credit).
 * - Must reference a genuine order matching pharmacyId, supplierId, and orderId.
 */
export function isFeedbackEligibleForRanking(
  fb: DeliveryFeedbackRecord,
  orderById: ReadonlyMap<string, SupplierOrder>,
  supplierId: string
): boolean {
  if (!fb || fb.reviewStatus !== 'confirmed') return false;
  if (fb.supplierId !== supplierId) return false;
  const order = orderById.get(fb.orderId);
  if (!order) return false;
  return order.pharmacyId === fb.pharmacyId && order.supplierId === fb.supplierId;
}

export function formatFeedbackOutcomeLabel(outcome: DeliveryFeedbackOutcome): string {
  switch (outcome) {
    case 'on_time':
      return 'On Time';
    case 'late':
      return 'Received Late';
    case 'received_with_issues':
      return 'Received with Issues';
    case 'not_yet_received':
      return 'Not Yet Received';
  }
}

export function formatIssueCategoryLabel(cat: DeliveryFeedbackIssueCategory): string {
  switch (cat) {
    case 'late_delivery':
      return 'Late delivery';
    case 'missing_items':
      return 'Missing items';
    case 'damaged_packaging':
      return 'Damaged packaging';
    case 'incorrect_products':
      return 'Incorrect products';
    case 'quality_concern':
      return 'Quality concern';
    case 'other':
      return 'Other issue';
  }
}

export function formatReviewStatusLabel(status: DeliveryFeedbackReviewStatus): string {
  switch (status) {
    case 'pending':
      return 'Pending Review';
    case 'confirmed':
      return 'Confirmed';
    case 'rejected':
      return 'Rejected';
    case 'resolved':
      return 'Resolved';
  }
}
