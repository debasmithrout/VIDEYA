import type { SupabaseClient } from '@supabase/supabase-js';
import type { FastifyInstance } from 'fastify';
import type { ZodTypeProvider } from 'fastify-type-provider-zod';
import { z } from 'zod';
import type { AuthGuards } from '../../middleware/auth.js';
import {
  ConflictError,
  ForbiddenError,
  InternalServerError,
  NotFoundError,
  ServiceUnavailableError,
} from '../../utils/errors.js';
import { buildSuccessEnvelope } from '../../utils/response.js';

export interface PlatformExtensionsRoutesOptions {
  supabaseAdminClient: SupabaseClient | null;
  guards: AuthGuards;
}

function requireClient(client: SupabaseClient | null): SupabaseClient {
  if (!client) {
    throw new ServiceUnavailableError(
      'Database integration is not configured yet.',
      'DATABASE_SERVICE_UNCONFIGURED'
    );
  }
  return client;
}

/**
 * Registers Phase 6 consolidated database module APIs:
 * - Customer Wishlist (`/customer/wishlist`)
 * - Customer Notifications (`/customer/notifications`)
 * - Customer Loyalty Milestones (`/customer/loyalty`)
 * - Order-Aware Customer Support Conversations & Callback Queue
 * - Admin Support Management (`/admin/support/*`, `support:read` / `support:write`)
 * - Homepage Draft/Publish Configs (`/homepage/published`, `/admin/homepage-configs`)
 * - Application Settings (`/admin/settings`, sensitive keys protected)
 */
export async function platformExtensionsRoutes(
  app: FastifyInstance,
  options: PlatformExtensionsRoutesOptions
): Promise<void> {
  const typed = app.withTypeProvider<ZodTypeProvider>();

  // ---------------------------------------------------------------------------
  // 1. Customer Wishlist
  // ---------------------------------------------------------------------------
  typed.get(
    '/customer/wishlist',
    { preHandler: [options.guards.requireCustomerAuth] },
    async (request, reply) => {
      const db = requireClient(options.supabaseAdminClient);
      const { data, error } = await db
        .from('wishlists')
        .select('id, product_id, created_at')
        .eq('customer_id', request.customerAuth!.customer.id)
        .order('created_at', { ascending: false });
      if (error) throw new InternalServerError('Failed to fetch wishlist.');
      return reply.code(200).send(buildSuccessEnvelope(data ?? []));
    }
  );

  typed.post(
    '/customer/wishlist',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: { body: z.object({ productId: z.string().trim().min(1).max(160) }) },
    },
    async (request, reply) => {
      const db = requireClient(options.supabaseAdminClient);
      const { data, error } = await db
        .from('wishlists')
        .upsert(
          {
            customer_id: request.customerAuth!.customer.id,
            product_id: request.body.productId,
          },
          { onConflict: 'customer_id,product_id' }
        )
        .select('id, product_id, created_at')
        .single();
      if (error) throw new InternalServerError('Failed to save product to wishlist.');
      return reply.code(201).send(buildSuccessEnvelope(data));
    }
  );

  typed.delete(
    '/customer/wishlist/:productId',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: { params: z.object({ productId: z.string().trim().min(1).max(160) }) },
    },
    async (request, reply) => {
      const db = requireClient(options.supabaseAdminClient);
      const { error } = await db
        .from('wishlists')
        .delete()
        .eq('customer_id', request.customerAuth!.customer.id)
        .eq('product_id', request.params.productId);
      if (error) throw new InternalServerError('Failed to remove product from wishlist.');
      return reply.code(200).send(buildSuccessEnvelope({ removed: true }));
    }
  );

  // ---------------------------------------------------------------------------
  // 2. Customer Notifications
  // ---------------------------------------------------------------------------
  typed.get(
    '/customer/notifications',
    { preHandler: [options.guards.requireCustomerAuth] },
    async (request, reply) => {
      const db = requireClient(options.supabaseAdminClient);
      const { data, error } = await db
        .from('notifications')
        .select('id, event_type, title, body, metadata_json, is_read, read_at, created_at')
        .eq('recipient_type', 'customer')
        .eq('recipient_id', request.customerAuth!.customer.id)
        .order('created_at', { ascending: false })
        .limit(50);
      if (error) throw new InternalServerError('Failed to fetch notifications.');
      return reply.code(200).send(buildSuccessEnvelope(data ?? []));
    }
  );

  typed.patch(
    '/customer/notifications/:notificationId/read',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: { params: z.object({ notificationId: z.string().uuid() }) },
    },
    async (request, reply) => {
      const db = requireClient(options.supabaseAdminClient);
      const { data, error } = await db
        .from('notifications')
        .update({ is_read: true, read_at: new Date().toISOString() })
        .eq('id', request.params.notificationId)
        .eq('recipient_type', 'customer')
        .eq('recipient_id', request.customerAuth!.customer.id)
        .select('id, is_read, read_at')
        .maybeSingle();
      if (error) throw new InternalServerError('Failed to update notification.');
      if (!data) throw new NotFoundError('Notification not found.');
      return reply.code(200).send(buildSuccessEnvelope(data));
    }
  );

  // ---------------------------------------------------------------------------
  // 3. Customer Loyalty Milestones (Regular 1-4, Loyal 5-9, Elite 10-19, VIP 20+)
  // ---------------------------------------------------------------------------
  typed.get(
    '/customer/loyalty',
    { preHandler: [options.guards.requireCustomerAuth] },
    async (request, reply) => {
      const db = requireClient(options.supabaseAdminClient);
      const customerId = request.customerAuth!.customer.id;
      const { data, error } = await db
        .from('loyalty_accounts')
        .select('id, customer_id, qualifying_order_count, tier, updated_at')
        .eq('customer_id', customerId)
        .maybeSingle();
      if (error) throw new InternalServerError('Failed to fetch loyalty account.');
      return reply.code(200).send(
        buildSuccessEnvelope(
          data ?? {
            customer_id: customerId,
            qualifying_order_count: 0,
            tier: 'Regular',
            updated_at: null,
          }
        )
      );
    }
  );

  // ---------------------------------------------------------------------------
  // 4. Customer Order-Aware Support Conversations & Callbacks
  // ---------------------------------------------------------------------------
  typed.get(
    '/customer/support/conversations',
    { preHandler: [options.guards.requireCustomerAuth] },
    async (request, reply) => {
      const db = requireClient(options.supabaseAdminClient);
      const { data, error } = await db
        .from('support_conversations')
        .select('id, ticket_id, order_id, channel, status, escalated_at, created_at, updated_at')
        .eq('customer_id', request.customerAuth!.customer.id)
        .order('updated_at', { ascending: false });
      if (error) throw new InternalServerError('Failed to fetch support conversations.');
      return reply.code(200).send(buildSuccessEnvelope(data ?? []));
    }
  );

  typed.post(
    '/customer/support/conversations',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        body: z.object({
          orderId: z.string().uuid().optional().nullable(),
          message: z.string().trim().min(2).max(2000),
          channel: z.enum(['web_chat', 'email', 'callback']).default('web_chat'),
        }),
      },
    },
    async (request, reply) => {
      const db = requireClient(options.supabaseAdminClient);
      const customerId = request.customerAuth!.customer.id;
      if (request.body.orderId) {
        const orderRes = await db
          .from('orders')
          .select('id, customer_id')
          .eq('id', request.body.orderId)
          .maybeSingle<{ id: string; customer_id: string }>();
        if (!orderRes.data) throw new NotFoundError('Referenced order not found.');
        if (orderRes.data.customer_id !== customerId) {
          throw new ForbiddenError('Order does not belong to this customer.');
        }
      }
      const convRes = await db
        .from('support_conversations')
        .insert({
          customer_id: customerId,
          order_id: request.body.orderId ?? null,
          channel: request.body.channel,
          status: 'active',
        })
        .select('id, order_id, channel, status, created_at')
        .single();
      if (convRes.error || !convRes.data) {
        throw new InternalServerError('Failed to create support conversation.');
      }
      const msgRes = await db.from('support_messages').insert({
        conversation_id: convRes.data.id,
        sender_type: 'customer',
        sender_id: customerId,
        is_internal_note: false,
        body: request.body.message,
      });
      if (msgRes.error) throw new InternalServerError('Failed to persist support message.');
      return reply.code(201).send(buildSuccessEnvelope(convRes.data));
    }
  );

  typed.get(
    '/customer/support/conversations/:conversationId/messages',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: { params: z.object({ conversationId: z.string().uuid() }) },
    },
    async (request, reply) => {
      const db = requireClient(options.supabaseAdminClient);
      const conv = await db
        .from('support_conversations')
        .select('id, customer_id')
        .eq('id', request.params.conversationId)
        .maybeSingle<{ id: string; customer_id: string }>();
      if (!conv.data || conv.data.customer_id !== request.customerAuth!.customer.id) {
        throw new NotFoundError('Conversation not found.');
      }
      // Strictly exclude internal staff notes from customer responses
      const msgs = await db
        .from('support_messages')
        .select('id, sender_type, body, created_at')
        .eq('conversation_id', conv.data.id)
        .eq('is_internal_note', false)
        .order('created_at', { ascending: true });
      if (msgs.error) throw new InternalServerError('Failed to fetch conversation messages.');
      return reply.code(200).send(buildSuccessEnvelope(msgs.data ?? []));
    }
  );

  typed.post(
    '/customer/support/callbacks',
    {
      preHandler: [options.guards.requireCustomerAuth],
      schema: {
        body: z.object({
          conversationId: z.string().uuid().optional().nullable(),
          orderId: z.string().uuid().optional().nullable(),
          notes: z.string().trim().max(1000).optional().nullable(),
        }),
      },
    },
    async (request, reply) => {
      const db = requireClient(options.supabaseAdminClient);
      const customerId = request.customerAuth!.customer.id;
      if (request.body.orderId) {
        const orderRes = await db
          .from('orders')
          .select('id, customer_id')
          .eq('id', request.body.orderId)
          .maybeSingle<{ id: string; customer_id: string }>();
        if (!orderRes.data || orderRes.data.customer_id !== customerId) {
          throw new ForbiddenError('Order does not belong to this customer.');
        }
      }
      const { data, error } = await db
        .from('support_callback_queue')
        .insert({
          conversation_id: request.body.conversationId ?? null,
          customer_id: customerId,
          order_id: request.body.orderId ?? null,
          status: 'pending',
          notes: request.body.notes ?? null,
        })
        .select('id, status, created_at')
        .single();
      if (error) throw new InternalServerError('Failed to queue callback request.');
      return reply.code(201).send(buildSuccessEnvelope(data));
    }
  );

  // ---------------------------------------------------------------------------
  // 5. Admin Support Management (`support:read` / `support:write`)
  // ---------------------------------------------------------------------------
  typed.get(
    '/admin/support/tickets',
    {
      preHandler: [
        options.guards.requireAdminAuth,
        options.guards.requireAdminPermission('support:read'),
      ],
    },
    async (_request, reply) => {
      const db = requireClient(options.supabaseAdminClient);
      const { data, error } = await db
        .from('support_tickets')
        .select(
          'id, ticket_reference, customer_id, order_id, order_number, name, email, category, subject, status, priority, assigned_staff_id, ack_sent_at, alert_sent_at, created_at, updated_at'
        )
        .order('created_at', { ascending: false })
        .limit(100);
      if (error) throw new InternalServerError('Failed to list support tickets.');
      return reply.code(200).send(buildSuccessEnvelope(data ?? []));
    }
  );

  typed.get(
    '/admin/support/callbacks',
    {
      preHandler: [
        options.guards.requireAdminAuth,
        options.guards.requireAdminPermission('support:read'),
      ],
    },
    async (_request, reply) => {
      const db = requireClient(options.supabaseAdminClient);
      const { data, error } = await db
        .from('support_callback_queue')
        .select(
          'id, conversation_id, customer_id, order_id, status, claimed_by_staff_id, claimed_at, scheduled_for, notes, created_at'
        )
        .order('created_at', { ascending: true })
        .limit(100);
      if (error) throw new InternalServerError('Failed to list support callbacks.');
      return reply.code(200).send(buildSuccessEnvelope(data ?? []));
    }
  );

  typed.post(
    '/admin/support/callbacks/:callbackId/claim',
    {
      preHandler: [
        options.guards.requireAdminAuth,
        options.guards.requireAdminPermission('support:write'),
      ],
      schema: { params: z.object({ callbackId: z.string().uuid() }) },
    },
    async (request, reply) => {
      const db = requireClient(options.supabaseAdminClient);
      // Atomic conditional claim prevents duplicate staff assignments
      const { data, error } = await db
        .from('support_callback_queue')
        .update({
          status: 'claimed',
          claimed_by_staff_id: request.adminAuth!.staff.id,
          claimed_at: new Date().toISOString(),
          updated_at: new Date().toISOString(),
        })
        .eq('id', request.params.callbackId)
        .eq('status', 'pending')
        .select('id, status, claimed_by_staff_id, claimed_at')
        .maybeSingle();
      if (error) throw new InternalServerError('Failed to claim callback.');
      if (!data) {
        throw new ConflictError(
          'Callback is already claimed or does not exist.',
          'CALLBACK_ALREADY_CLAIMED'
        );
      }
      return reply.code(200).send(buildSuccessEnvelope(data));
    }
  );

  // ---------------------------------------------------------------------------
  // 6. Homepage Configurations (Public published + Admin draft/publish)
  // ---------------------------------------------------------------------------
  typed.get('/homepage/published', async (_request, reply) => {
    const db = requireClient(options.supabaseAdminClient);
    const { data, error } = await db
      .from('homepage_configs')
      .select('id, version, status, config_json, published_at')
      .eq('status', 'published')
      .maybeSingle();
    if (error) throw new InternalServerError('Failed to load homepage configuration.');
    return reply.code(200).send(buildSuccessEnvelope(data ?? null));
  });

  typed.get(
    '/admin/homepage-configs',
    {
      preHandler: [
        options.guards.requireAdminAuth,
        options.guards.requireAdminPermission('homepage:read'),
      ],
    },
    async (_request, reply) => {
      const db = requireClient(options.supabaseAdminClient);
      const { data, error } = await db
        .from('homepage_configs')
        .select('id, version, status, config_json, published_at, updated_at')
        .order('version', { ascending: false })
        .limit(50);
      if (error) throw new InternalServerError('Failed to list homepage configurations.');
      return reply.code(200).send(buildSuccessEnvelope(data ?? []));
    }
  );

  typed.post(
    '/admin/homepage-configs',
    {
      preHandler: [
        options.guards.requireAdminAuth,
        options.guards.requireAdminPermission('homepage:write'),
      ],
      schema: {
        body: z.object({
          version: z.number().int().min(1),
          configJson: z.record(z.unknown()),
          publish: z.boolean().default(false),
        }),
      },
    },
    async (request, reply) => {
      const db = requireClient(options.supabaseAdminClient);
      if (request.body.publish) {
        await db
          .from('homepage_configs')
          .update({ status: 'archived', updated_at: new Date().toISOString() })
          .eq('status', 'published');
      }
      const { data, error } = await db
        .from('homepage_configs')
        .insert({
          version: request.body.version,
          status: request.body.publish ? 'published' : 'draft',
          config_json: request.body.configJson,
          updated_by_admin_id: request.adminAuth!.staff.id,
          published_by_admin_id: request.body.publish ? request.adminAuth!.staff.id : null,
          published_at: request.body.publish ? new Date().toISOString() : null,
        })
        .select('id, version, status, config_json, published_at')
        .single();
      if (error) {
        if (error.code === '23505') {
          throw new ConflictError('Homepage config version already exists.', 'VERSION_CONFLICT');
        }
        throw new InternalServerError('Failed to save homepage configuration.');
      }
      return reply.code(201).send(buildSuccessEnvelope(data));
    }
  );

  // ---------------------------------------------------------------------------
  // 7. Application Settings (`settings:read` / `settings:write`, sensitive masked)
  // ---------------------------------------------------------------------------
  typed.get(
    '/admin/settings',
    {
      preHandler: [
        options.guards.requireAdminAuth,
        options.guards.requireAdminPermission('settings:read'),
      ],
    },
    async (_request, reply) => {
      const db = requireClient(options.supabaseAdminClient);
      const { data, error } = await db
        .from('application_settings')
        .select('key, value_json, is_sensitive, description, updated_at')
        .order('key', { ascending: true });
      if (error) throw new InternalServerError('Failed to load application settings.');
      const sanitized = (data ?? []).map((row) => ({
        ...row,
        value_json: row.is_sensitive ? { redacted: true } : row.value_json,
      }));
      return reply.code(200).send(buildSuccessEnvelope(sanitized));
    }
  );

  typed.put(
    '/admin/settings/:key',
    {
      preHandler: [
        options.guards.requireAdminAuth,
        options.guards.requireAdminPermission('settings:write'),
      ],
      schema: {
        params: z.object({ key: z.string().trim().min(2).max(120) }),
        body: z.object({
          valueJson: z.record(z.unknown()),
          isSensitive: z.boolean().default(false),
          description: z.string().trim().max(400).optional().nullable(),
        }),
      },
    },
    async (request, reply) => {
      const db = requireClient(options.supabaseAdminClient);
      const { data, error } = await db
        .from('application_settings')
        .upsert(
          {
            key: request.params.key,
            value_json: request.body.valueJson,
            is_sensitive: request.body.isSensitive,
            description: request.body.description ?? null,
            updated_by_admin_id: request.adminAuth!.staff.id,
            updated_at: new Date().toISOString(),
          },
          { onConflict: 'key' }
        )
        .select('key, is_sensitive, description, updated_at')
        .single();
      if (error) throw new InternalServerError('Failed to save application setting.');
      return reply.code(200).send(buildSuccessEnvelope(data));
    }
  );
}
