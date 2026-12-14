import type { AdminAuditLogRepositoryPort } from '../modules/auth/ports.js';
import type { AdminStaffRecord } from '../modules/auth/types.js';

const SENSITIVE_AUDIT_KEYS = new Set([
  'password',
  'newPassword',
  'currentPassword',
  'token',
  'refreshToken',
  'accessToken',
  'secret',
  'apiSecret',
  'webhookSecret',
  'clientSecret',
  'otp',
  'otpCode',
  'codeHash',
  'tokenHash',
  'costPriceInr',
  'cost_price_inr',
  'unitCostInr',
  'unit_cost_inr',
  'productCostInr',
]);

/**
 * Redacts credentials, tokens, OTPs, and owner-only cost fields before persisting audit records.
 */
export function redactAuditSnapshot(value: unknown, depth = 0): unknown {
  if (value === null || value === undefined) return value;
  if (depth > 5) return '[TRUNCATED]';
  if (Array.isArray(value)) {
    return value.map((item) => redactAuditSnapshot(item, depth + 1));
  }
  if (typeof value === 'object') {
    const out: Record<string, unknown> = {};
    for (const [key, val] of Object.entries(value as Record<string, unknown>)) {
      if (SENSITIVE_AUDIT_KEYS.has(key)) {
        out[key] = '[REDACTED]';
      } else {
        out[key] = redactAuditSnapshot(val, depth + 1);
      }
    }
    return out;
  }
  return value;
}

/**
 * Appends a structured Admin audit log entry with verified server-derived actor attribution and requestId.
 */
export async function recordAdminMutationLog(params: {
  auditRepo: AdminAuditLogRepositoryPort;
  staff: AdminStaffRecord;
  action: string;
  resourceType: string;
  resourceLabel: string;
  requestId?: string;
  beforeValue?: unknown;
  afterValue?: unknown;
  metadataJson?: Record<string, unknown>;
}): Promise<void> {
  await params.auditRepo.appendLog({
    adminId: params.staff.id,
    adminName: params.staff.name,
    adminRole: params.staff.role,
    action: params.action,
    resourceType: params.resourceType,
    resourceLabel: params.resourceLabel,
    beforeValue:
      params.beforeValue !== undefined ? redactAuditSnapshot(params.beforeValue) : undefined,
    afterValue:
      params.afterValue !== undefined ? redactAuditSnapshot(params.afterValue) : undefined,
    metadataJson: {
      ...(params.requestId ? { requestId: params.requestId } : {}),
      ...(params.metadataJson ? (redactAuditSnapshot(params.metadataJson) as Record<string, unknown>) : {}),
    },
  });
}
