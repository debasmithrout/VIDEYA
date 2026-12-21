import type { SupabaseClient } from '@supabase/supabase-js';
import { InternalServerError } from '../../utils/errors.js';
import type {
  CreateSupportTicketRecordInput,
  PersistSupportTicketResult,
  SupportTicketRepositoryPort,
} from './ports.js';

/**
 * Supabase adapter for Sadar's future `support_tickets` table.
 * If the table has not yet been deployed (`42P01` / `PGRST205`), cleanly returns
 * `{ persisted: false, unsupportedBySchema: true }` instead of failing or faking persistence.
 */
export class SupabaseSupportTicketRepository implements SupportTicketRepositoryPort {
  constructor(private readonly client: SupabaseClient) {}

  public isConfigured(): boolean {
    return true;
  }

  public async createTicket(
    input: CreateSupportTicketRecordInput
  ): Promise<PersistSupportTicketResult> {
    const { data, error } = await this.client
      .from('support_tickets')
      .insert({
        ticket_reference: input.ticketReference,
        customer_id: input.customerId ?? null,
        name: input.name,
        email: input.email,
        category: input.category,
        subject: input.subject,
        message: input.message,
        order_number: input.orderNumber ?? null,
        status: 'open',
        ack_sent_at: input.ackSentAt ?? null,
        alert_sent_at: input.alertSentAt ?? null,
      })
      .select('id')
      .single<{ id: string }>();

    if (error) {
      const code = (error as { code?: string }).code ?? '';
      const msg = error.message ?? '';
      if (code === '42P01' || code === 'PGRST205' || /support_tickets|schema cache/i.test(msg)) {
        return { persisted: false, unsupportedBySchema: true };
      }
      throw new InternalServerError('Failed to persist customer support ticket.');
    }

    return {
      persisted: true,
      ticketId: data.id,
    };
  }
}
