import { ConflictError } from '../../utils/errors.js';
import type { ReturnStatus } from './types.js';

const ALLOWED_RETURN_TRANSITIONS: Readonly<Record<ReturnStatus, ReadonlyArray<ReturnStatus>>> = {
  Requested: ['Approved', 'Rejected', 'Cancelled'],
  Approved: ['Pickup Scheduled', 'Received', 'Cancelled'],
  Rejected: [],
  'Pickup Scheduled': ['In Transit', 'Received', 'Cancelled'],
  'In Transit': ['Received'],
  Received: ['Inspection Pending'],
  'Inspection Pending': ['Inspection Passed', 'Inspection Failed'],
  'Inspection Passed': ['Refund Pending', 'Refunded', 'Closed'],
  'Inspection Failed': ['Closed'],
  'Refund Pending': ['Refunded', 'Inspection Passed'],
  Refunded: ['Closed'],
  Closed: [],
  Cancelled: [],
};

export function isValidReturnTransition(fromStatus: ReturnStatus, toStatus: ReturnStatus): boolean {
  return ALLOWED_RETURN_TRANSITIONS[fromStatus].includes(toStatus);
}

/**
 * Guards every return request mutation against arbitrary or invalid lifecycle jumps.
 */
export function assertValidReturnTransition(fromStatus: ReturnStatus, toStatus: ReturnStatus): void {
  if (!isValidReturnTransition(fromStatus, toStatus)) {
    throw new ConflictError(
      `Invalid return transition from "${fromStatus}" to "${toStatus}".`,
      'INVALID_RETURN_TRANSITION',
      { fromStatus, toStatus }
    );
  }
}

export const ACTIVE_NON_TERMINAL_RETURN_STATUSES: ReadonlySet<ReturnStatus> = new Set([
  'Requested',
  'Approved',
  'Pickup Scheduled',
  'In Transit',
  'Received',
  'Inspection Pending',
  'Inspection Passed',
  'Refund Pending',
  'Refunded',
]);
