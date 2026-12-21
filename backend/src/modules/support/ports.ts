import type { SupportCategory } from './validators.js';

export interface CreateSupportTicketRecordInput {
  ticketReference: string;
  customerId?: string | null;
  name: string;
  email: string;
  category: SupportCategory;
  subject: string;
  message: string;
  orderNumber?: string | null;
  ackSentAt?: string | null;
  alertSentAt?: string | null;
}

export interface PersistSupportTicketResult {
  persisted: boolean;
  ticketId?: string;
  unsupportedBySchema?: boolean;
}

/**
 * Integration boundary for Sadar's future `support_tickets` migration.
 * Never reports `persisted: true` unless the database insert genuinely succeeds.
 */
export interface SupportTicketRepositoryPort {
  isConfigured(): boolean;
  createTicket(input: CreateSupportTicketRecordInput): Promise<PersistSupportTicketResult>;
}

export function createUnconfiguredSupportTicketRepository(): SupportTicketRepositoryPort {
  return {
    isConfigured: () => false,
    createTicket: async () => ({ persisted: false }),
  };
}
