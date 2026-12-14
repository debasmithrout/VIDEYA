import swagger from '@fastify/swagger';
import swaggerUi from '@fastify/swagger-ui';
import type { FastifyInstance } from 'fastify';
import { jsonSchemaTransform } from 'fastify-type-provider-zod';
import type { AppEnv } from '../config/env.js';

/**
 * Registers OpenAPI 3.0 specification and Swagger UI under `<apiPrefix>/docs`.
 * Only currently implemented endpoints are documented.
 */
export async function registerOpenApi(app: FastifyInstance, env: AppEnv): Promise<void> {
  await app.register(swagger, {
    openapi: {
      openapi: '3.0.3',
      info: {
        title: 'VIDEYA Backend API',
        version: '0.1.0',
        description:
          'VIDEYA e-commerce backend REST API foundation. Business domain endpoints will be documented incrementally as each phase is implemented.',
      },
      servers: [
        {
          url: `http://localhost:${env.port}`,
          description: 'Local development server',
        },
      ],
      tags: [
        {
          name: 'System',
          description: 'Application foundation and operational health endpoints',
        },
        {
          name: 'Customer Auth',
          description: 'Customer registration, HttpOnly cookie sessions, verification, and password recovery',
        },
        {
          name: 'Admin Auth & RBAC',
          description: 'Staff authentication, isolated Admin cookie sessions, invite onboarding, and RBAC',
        },
        {
          name: 'Customer Profile',
          description: 'Authenticated customer profile retrieval and permitted attribute updates',
        },
        {
          name: 'Catalog',
          description: 'Public published garment catalog, categories, search, filters, and variants',
        },
        {
          name: 'Saved Addresses',
          description: 'Authenticated customer shipping address book with Indian PIN validation',
        },
        {
          name: 'Shopping Cart',
          description: 'Authenticated shopping cart with server-side pricing and live stock revalidation',
        },
        {
          name: 'Checkout',
          description: 'Server-authoritative cart validation, GST & shipping quotes, and idempotent checkout',
        },
        {
          name: 'Customer Orders',
          description: 'Authenticated customer order history, order snapshots, invoices, and cancellation',
        },
        {
          name: 'Payments',
          description: 'Cashfree payment session reconciliation, verification, and retry endpoints',
        },
        {
          name: 'Webhooks',
          description: 'Signed payment and courier webhooks with verification and deduplication',
        },
        {
          name: 'Admin Operations',
          description:
            'RBAC-enforced Admin dashboard, catalog, variants, media, inventory movements, orders, fulfilment, collections, drops, pre-orders, selling/GST analytics, and immutable audit logs',
        },
        {
          name: 'Returns & Reviews',
          description:
            'Customer/Admin returns lifecycle, reverse pickup & inspection restocking, Delivery OTP verification, and verified-purchase product reviews & moderation',
        },
      ],
    },
    transform: jsonSchemaTransform,
  });

  await app.register(swaggerUi, {
    routePrefix: `${env.apiPrefix}/docs`,
    uiConfig: {
      docExpansion: 'list',
      deepLinking: false,
    },
  });
}
