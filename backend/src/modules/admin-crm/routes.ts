import type { SupabaseClient } from '@supabase/supabase-js';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AuthGuards } from '../../middleware/auth.js';
import { recordAdminMutationLog } from '../../utils/adminAudit.js';
import {
  InternalServerError,
  NotFoundError,
  ServiceUnavailableError,
  ValidationError,
} from '../../utils/errors.js';
import { buildSuccessEnvelope } from '../../utils/response.js';
import type { AdminAuditLogRepositoryPort } from '../auth/ports.js';

export interface AdminCrmRoutesOptions {
  supabaseAdminClient: SupabaseClient | null;
  guards: AuthGuards;
  auditRepo: AdminAuditLogRepositoryPort;
}

function requireDb(client: SupabaseClient | null): SupabaseClient {
  if (!client) {
    throw new ServiceUnavailableError(
      'Database integration is not configured yet.',
      'DATABASE_SERVICE_UNCONFIGURED'
    );
  }
  return client;
}

function isValidCalendarDate(dateStr: string): boolean {
  if (!/^\d{4}-\d{2}-\d{2}$/.test(dateStr)) return false;
  const [y, m, d] = dateStr.split('-').map(Number);
  if (y === undefined || m === undefined || d === undefined) return false;
  if (m < 1 || m > 12 || d < 1 || d > 31) return false;
  const dt = new Date(Date.UTC(y, m - 1, d));
  return (
    dt.getUTCFullYear() === y &&
    dt.getUTCMonth() === m - 1 &&
    dt.getUTCDate() === d
  );
}

/**
 * Registers QA-107 (OWNER Customer CRM), QA-121 (Admin Loyalty Summary),
 * and QA-122 (Customer & Admin Credit Notes) APIs.
 * Never exposes passwords, OTP hashes, session tokens, or internal keys.
 */
export async function adminCrmRoutes(
  app: FastifyInstance,
  options: AdminCrmRoutesOptions
): Promise<void> {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  // ---------------------------------------------------------------------------
  // 1. QA-107: Customer Directory Summary
  // ---------------------------------------------------------------------------
  typed.get(
    '/admin/customers/summary',
    {
      preHandler: [
        options.guards.requireAdminAuth,
        options.guards.requireAdminPermission('customers:read'),
      ],
    },
    async (_request, reply) => {
      const db = requireDb(options.supabaseAdminClient);
      const { data: rows, error } = await db
        .from('customers')
        .select('id, status, email_verified, mobile_verified');
      if (error) throw new InternalServerError('Failed to fetch customer summary.');

      const list = rows ?? [];
      return reply.code(200).send(
        buildSuccessEnvelope({
          totalCustomers: list.length,
          activeCustomers: list.filter((c) => c.status === 'active').length,
          suspendedCustomers: list.filter((c) => c.status === 'suspended').length,
          emailVerifiedCount: list.filter((c) => Boolean(c.email_verified)).length,
          mobileVerifiedCount: list.filter((c) => Boolean(c.mobile_verified)).length,
        })
      );
    }
  );

  // ---------------------------------------------------------------------------
  // 2. QA-107: Paginated Customer Directory
  // ---------------------------------------------------------------------------
  typed.get(
    '/admin/customers',
    {
      preHandler: [
        options.guards.requireAdminAuth,
        options.guards.requireAdminPermission('customers:read'),
      ],
      schema: {
        querystring: z.object({
          search: z.string().trim().max(120).optional(),
          status: z.enum(['active', 'suspended']).optional(),
          mobileVerified: z.enum(['true', 'false']).optional(),
          emailVerified: z.enum(['true', 'false']).optional(),
          sort: z
            .enum(['newest', 'oldest', 'name', 'highest_spend', 'most_orders', 'latest_purchase'])
            .default('newest'),
          tier: z.enum(['Regular', 'Loyal', 'Elite', 'VIP']).optional(),
          start: z
            .string()
            .refine(isValidCalendarDate, 'Invalid start calendar date (expected YYYY-MM-DD).')
            .optional(),
          end: z
            .string()
            .refine(isValidCalendarDate, 'Invalid end calendar date (expected YYYY-MM-DD).')
            .optional(),
          page: z.coerce.number().int().min(1).default(1),
          limit: z.coerce.number().int().min(1).max(100).default(25),
        }),
      },
    },
    async (request, reply) => {
      const db = requireDb(options.supabaseAdminClient);
      const q = request.query;
      if (q.start && q.end && q.start > q.end) {
        throw new ValidationError(
          'Date range is invalid: start date must be on or before end date.',
          { code: 'INVALID_DATE_RANGE' }
        );
      }
      let query = db
        .from('customers')
        .select(
          'id, full_name, email, mobile, email_verified, mobile_verified, status, created_at, updated_at',
          { count: 'exact' }
        );

      if (q.status) query = query.eq('status', q.status);
      if (q.start) query = query.gte('created_at', `${q.start}T00:00:00+05:30`);
      if (q.end) query = query.lte('created_at', `${q.end}T23:59:59.999+05:30`);
      if (q.mobileVerified) query = query.eq('mobile_verified', q.mobileVerified === 'true');
      if (q.emailVerified) query = query.eq('email_verified', q.emailVerified === 'true');
      if (q.search) {
        const s = q.search.replace(/[%_]/g, '');
        query = query.or(`full_name.ilike.%${s}%,email.ilike.%${s}%,mobile.ilike.%${s}%`);
      }

      if (q.sort === 'oldest') {
        query = query.order('created_at', { ascending: true });
      } else if (q.sort === 'name') {
        query = query.order('full_name', { ascending: true });
      } else {
        query = query.order('created_at', { ascending: false });
      }

      const isGlobalAggregateSort =
        q.sort === 'highest_spend' || q.sort === 'most_orders' || q.sort === 'latest_purchase' || Boolean(q.tier);

      let customers;
      let error;
      let count;
      if (isGlobalAggregateSort) {
        const res = await query;
        customers = res.data;
        error = res.error;
        count = res.count;
      } else {
        const from = (q.page - 1) * q.limit;
        const to = from + q.limit - 1;
        const res = await query.range(from, to);
        customers = res.data;
        error = res.error;
        count = res.count;
      }
      if (error) throw new InternalServerError('Failed to list customers.');

      const items = customers ?? [];
      const customerIds = items.map((c) => String(c.id));

      const loyaltyMap = new Map<string, { qualifyingOrderCount: number; tier: string }>();
      const orderStatsMap = new Map<
        string,
        {
          totalOrders: number;
          deliveredOrders: number;
          cancelledOrders: number;
          paidPaise: number;
          lastOrderAt: string | null;
        }
      >();

      if (customerIds.length > 0) {
        const [{ data: loyaltyRows }, { data: orderRows }] = await Promise.all([
          db
            .from('loyalty_accounts')
            .select('customer_id, qualifying_order_count, tier')
            .in('customer_id', customerIds),
          db
            .from('orders')
            .select('id, customer_id, order_status, payment_status, created_at')
            .in('customer_id', customerIds),
        ]);

        for (const lr of loyaltyRows ?? []) {
          loyaltyMap.set(String(lr.customer_id), {
            qualifyingOrderCount: Number(lr.qualifying_order_count ?? 0),
            tier: String(lr.tier ?? 'Regular'),
          });
        }

        const orderIds = (orderRows ?? []).map((o) => String(o.id));
        const payableByOrder = new Map<string, number>();
        if (orderIds.length > 0) {
          const { data: bills } = await db
            .from('gst_tax_breakdowns')
            .select('order_id, final_payable_paise')
            .in('order_id', orderIds);
          for (const b of bills ?? []) {
            payableByOrder.set(String(b.order_id), Number(b.final_payable_paise ?? 0));
          }
        }

        for (const o of orderRows ?? []) {
          const cid = String(o.customer_id);
          const stat = orderStatsMap.get(cid) ?? {
            totalOrders: 0,
            deliveredOrders: 0,
            cancelledOrders: 0,
            paidPaise: 0,
            lastOrderAt: null,
          };
          stat.totalOrders += 1;
          if (o.order_status === 'delivered') stat.deliveredOrders += 1;
          if (o.order_status === 'cancelled') stat.cancelledOrders += 1;
          if (o.payment_status === 'paid') {
            stat.paidPaise += payableByOrder.get(String(o.id)) ?? 0;
          }
          const createdAt = o.created_at ? String(o.created_at) : null;
          if (createdAt && (!stat.lastOrderAt || createdAt > stat.lastOrderAt)) {
            stat.lastOrderAt = createdAt;
          }
          orderStatsMap.set(cid, stat);
        }
      }

      let enriched = items.map((c) => {
        const cid = String(c.id);
        const stats = orderStatsMap.get(cid) ?? {
          totalOrders: 0,
          deliveredOrders: 0,
          cancelledOrders: 0,
          paidPaise: 0,
          lastOrderAt: null,
        };
        const loyalty = loyaltyMap.get(cid) ?? { qualifyingOrderCount: 0, tier: 'Regular' };
        return {
          id: cid,
          fullName: String(c.full_name),
          email: String(c.email),
          mobile: String(c.mobile),
          emailVerified: Boolean(c.email_verified),
          mobileVerified: Boolean(c.mobile_verified),
          status: String(c.status),
          createdAt: String(c.created_at),
          updatedAt: String(c.updated_at),
          lastOrderAt: stats.lastOrderAt,
          ordersSummary: {
            totalOrders: stats.totalOrders,
            deliveredOrders: stats.deliveredOrders,
            cancelledOrders: stats.cancelledOrders,
            capturedPaymentsPaise: stats.paidPaise,
          },
          loyalty,
        };
      });

      if (q.tier) {
        enriched = enriched.filter((c) => c.loyalty.tier === q.tier);
      }

      if (q.sort === 'highest_spend') {
        enriched.sort(
          (a, b) => b.ordersSummary.capturedPaymentsPaise - a.ordersSummary.capturedPaymentsPaise
        );
      } else if (q.sort === 'most_orders') {
        enriched.sort((a, b) => b.ordersSummary.totalOrders - a.ordersSummary.totalOrders);
      } else if (q.sort === 'latest_purchase') {
        enriched.sort((a, b) => (b.lastOrderAt ?? '').localeCompare(a.lastOrderAt ?? ''));
      }

      const total = isGlobalAggregateSort ? enriched.length : (count ?? enriched.length);
      if (isGlobalAggregateSort) {
        const from = (q.page - 1) * q.limit;
        enriched = enriched.slice(from, from + q.limit);
      }
      return reply.code(200).send(
        buildSuccessEnvelope({ items: enriched }, {
          page: q.page,
          limit: q.limit,
          total,
          total_pages: Math.max(1, Math.ceil(total / q.limit)),
        })
      );
    }
  );

  // ---------------------------------------------------------------------------
  // 3. QA-107: Customer Detail Profile (OWNER / customers:read)
  // ---------------------------------------------------------------------------
  typed.get(
    '/admin/customers/:customerId',
    {
      preHandler: [
        options.guards.requireAdminAuth,
        options.guards.requireAdminPermission('customers:read'),
      ],
      schema: { params: z.object({ customerId: z.string().trim().min(1).max(120) }) },
    },
    async (request, reply) => {
      const db = requireDb(options.supabaseAdminClient);
      const cid = request.params.customerId;
      const { data: customer, error } = await db
        .from('customers')
        .select(
          'id, full_name, email, mobile, email_verified, mobile_verified, status, created_at, updated_at'
        )
        .eq('id', cid)
        .maybeSingle();

      if (error) throw new InternalServerError('Failed to fetch customer detail.');
      if (!customer) throw new NotFoundError('Customer was not found.');

      const [
        { data: orders },
        { data: loyalty },
        { data: reviews },
        { data: tickets },
        { data: addresses },
        { data: returns },
      ] = await Promise.all([
        db
          .from('orders')
          .select('id, order_number, order_status, payment_status, payment_method, invoice_available, created_at')
          .eq('customer_id', cid)
          .order('created_at', { ascending: false })
          .limit(50),
        db
          .from('loyalty_accounts')
          .select('qualifying_order_count, tier, updated_at')
          .eq('customer_id', cid)
          .maybeSingle(),
        db.from('product_reviews').select('id, rating, moderation_status, admin_status, created_at').eq('customer_id', cid),
        db.from('support_tickets').select('id, ticket_reference, status, created_at').eq('customer_id', cid),
        db
          .from('customer_addresses')
          .select('id, full_name, city, state, pin_code, address_type, is_default')
          .eq('customer_id', cid),
        db
          .from('return_requests')
          .select('id, return_number, order_number, status, created_at')
          .eq('customer_id', cid),
      ]);

      return reply.code(200).send(
        buildSuccessEnvelope({
          customer: {
            id: String(customer.id),
            fullName: String(customer.full_name),
            email: String(customer.email),
            mobile: String(customer.mobile),
            emailVerified: Boolean(customer.email_verified),
            mobileVerified: Boolean(customer.mobile_verified),
            status: String(customer.status),
            createdAt: String(customer.created_at),
            updatedAt: String(customer.updated_at),
          },
          loyalty: loyalty
            ? {
                qualifyingOrderCount: Number(loyalty.qualifying_order_count ?? 0),
                tier: String(loyalty.tier ?? 'Regular'),
                updatedAt: String(loyalty.updated_at),
              }
            : { qualifyingOrderCount: 0, tier: 'Regular', updatedAt: null },
          orders: orders ?? [],
          reviews: reviews ?? [],
          supportTickets: tickets ?? [],
          savedAddresses: addresses ?? [],
          returns: returns ?? [],
        })
      );
    }
  );

  // ---------------------------------------------------------------------------
  // 4. QA-107: OWNER-Only Suspend / Reactivate Customer Account
  // ---------------------------------------------------------------------------
  typed.patch(
    '/admin/customers/:customerId/status',
    {
      preHandler: [options.guards.requireAdminAuth, options.guards.requireAdminRole('OWNER')],
      schema: {
        params: z.object({ customerId: z.string().trim().min(1).max(120) }),
        body: z.object({
          status: z.enum(['active', 'suspended']),
          reason: z.string().trim().min(3).max(500),
        }),
      },
    },
    async (request, reply) => {
      const db = requireDb(options.supabaseAdminClient);
      const cid = request.params.customerId;
      const { data: existing } = await db
        .from('customers')
        .select('id, status, email')
        .eq('id', cid)
        .maybeSingle();
      if (!existing) throw new NotFoundError('Customer was not found.');

      const { data: updated, error } = await db
        .from('customers')
        .update({ status: request.body.status, updated_at: new Date().toISOString() })
        .eq('id', cid)
        .select('id, status, updated_at')
        .single();
      if (error) throw new InternalServerError('Failed to update customer status.');

      if (request.body.status === 'suspended') {
        await db
          .from('user_sessions')
          .update({ revoked_at: new Date().toISOString() })
          .eq('principal_type', 'customer')
          .eq('principal_id', cid)
          .is('revoked_at', null);
      }

      await recordAdminMutationLog({
        auditRepo: options.auditRepo,
        staff: request.adminAuth!.staff,
        action: `customer.${request.body.status}`,
        resourceType: 'customer',
        resourceLabel: cid,
        requestId: request.id,
        beforeValue: { status: existing.status },
        afterValue: { status: updated.status, reason: request.body.reason },
      });

      return reply.code(200).send(buildSuccessEnvelope(updated));
    }
  );

  // ---------------------------------------------------------------------------
  // 5. QA-121: Admin Loyalty Distribution Summary
  // ---------------------------------------------------------------------------
  typed.get(
    '/admin/loyalty/summary',
    {
      preHandler: [
        options.guards.requireAdminAuth,
        options.guards.requireAdminPermission('customers:read'),
      ],
    },
    async (_request, reply) => {
      const db = requireDb(options.supabaseAdminClient);
      const { data, error } = await db
        .from('loyalty_accounts')
        .select('customer_id, qualifying_order_count, tier');
      if (error) throw new InternalServerError('Failed to fetch loyalty summary.');

      const distribution = { Regular: 0, Loyal: 0, Elite: 0, VIP: 0 };
      for (const row of data ?? []) {
        const tier = String(row.tier) as keyof typeof distribution;
        if (tier in distribution) distribution[tier] += 1;
      }

      return reply.code(200).send(
        buildSuccessEnvelope({
          totalAccounts: (data ?? []).length,
          thresholds: { Regular: '1-4', Loyal: '5-9', Elite: '10-19', VIP: '20+' },
          distribution,
        })
      );
    }
  );

  // ---------------------------------------------------------------------------
  // 6. QA-122: Credit Notes Retrieval (Customer & Admin)
  // ---------------------------------------------------------------------------
  typed.get(
    '/admin/credit-notes',
    {
      preHandler: [
        options.guards.requireAdminAuth,
        options.guards.requireAdminPermission('finance:read'),
      ],
    },
    async (_request, reply) => {
      const db = requireDb(options.supabaseAdminClient);
      const { data, error } = await db
        .from('credit_notes')
        .select(
          'id, credit_note_number, order_id, return_id, refund_id, invoice_number, taxable_reversal_paise, cgst_reversal_paise, sgst_reversal_paise, igst_reversal_paise, issued_at'
        )
        .order('issued_at', { ascending: false })
        .limit(100);
      if (error) throw new InternalServerError('Failed to list credit notes.');
      return reply.code(200).send(buildSuccessEnvelope({ items: data ?? [] }));
    }
  );

  typed.get(
    '/customer/orders/:orderId/credit-notes',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: { params: z.object({ orderId: z.string().trim().min(1).max(120) }) },
    },
    async (request, reply) => {
      const db = requireDb(options.supabaseAdminClient);
      const { data: order } = await db
        .from('orders')
        .select('id')
        .eq('id', request.params.orderId)
        .eq('customer_id', request.customerAuth!.customer.id)
        .maybeSingle();
      if (!order) throw new NotFoundError('Order was not found.');

      const { data, error } = await db
        .from('credit_notes')
        .select(
          'id, credit_note_number, order_id, return_id, refund_id, invoice_number, taxable_reversal_paise, cgst_reversal_paise, sgst_reversal_paise, igst_reversal_paise, issued_at'
        )
        .eq('order_id', order.id)
        .order('issued_at', { ascending: false });
      if (error) throw new InternalServerError('Failed to fetch order credit notes.');
      return reply.code(200).send(buildSuccessEnvelope({ items: data ?? [] }));
    }
  );

  // ---------------------------------------------------------------------------
  // 7. QA-131: Personalized Customer Notifications Producer (OWNER / MANAGER)
  // ---------------------------------------------------------------------------
  typed.post(
    '/admin/notifications/send',
    {
      preHandler: [
        options.guards.requireAdminAuth,
        options.guards.requireAdminRole('OWNER', 'MANAGER'),
      ],
      schema: {
        body: z.object({
          customerIds: z.array(z.string().trim().min(1).max(120)).max(200).optional(),
          tier: z.enum(['Regular', 'Loyal', 'Elite', 'VIP']).optional(),
          eventType: z.string().trim().min(2).max(80).default('personalized_message'),
          title: z.string().trim().min(2).max(160),
          body: z.string().trim().min(2).max(1200),
          dryRun: z.boolean().default(false),
        }),
      },
    },
    async (request, reply) => {
      const db = requireDb(options.supabaseAdminClient);
      const { customerIds, tier, eventType, title, body, dryRun } = request.body;

      let targetIds: string[] = [];
      if (customerIds && customerIds.length > 0) {
        targetIds = Array.from(new Set(customerIds));
      } else if (tier) {
        const { data: loyaltyRows, error } = await db
          .from('loyalty_accounts')
          .select('customer_id')
          .eq('tier', tier);
        if (error) throw new InternalServerError('Failed to resolve tier recipients.');
        targetIds = (loyaltyRows ?? []).map((r) => String(r.customer_id));
      } else {
        const { data: activeRows, error } = await db
          .from('customers')
          .select('id')
          .eq('status', 'active')
          .limit(500);
        if (error) throw new InternalServerError('Failed to resolve active customer recipients.');
        targetIds = (activeRows ?? []).map((r) => String(r.id));
      }

      if (dryRun || targetIds.length === 0) {
        return reply.code(200).send(
          buildSuccessEnvelope({
            dryRun,
            recipientCount: targetIds.length,
            sentCount: 0,
            preview: { eventType, title, body },
          })
        );
      }

      const rows = targetIds.map((recipientId) => ({
        recipient_type: 'customer',
        recipient_id: recipientId,
        event_type: eventType,
        title,
        body,
        metadata_json: { sentByAdminId: request.adminAuth!.staff.id },
      }));

      const { error: insertErr } = await db.from('notifications').insert(rows);
      if (insertErr) throw new InternalServerError('Failed to persist customer notifications.');

      await recordAdminMutationLog({
        auditRepo: options.auditRepo,
        staff: request.adminAuth!.staff,
        action: 'notification.personalized_sent',
        resourceType: 'notification',
        resourceLabel: `${eventType}:${targetIds.length}`,
        requestId: request.id,
        afterValue: { eventType, recipientCount: targetIds.length, tier: tier ?? null },
      });

      return reply.code(201).send(
        buildSuccessEnvelope({
          dryRun: false,
          recipientCount: targetIds.length,
          sentCount: targetIds.length,
        })
      );
    }
  );
}
