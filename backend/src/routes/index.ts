import type { FastifyBaseLogger, FastifyInstance } from 'fastify';
import { isLocalCommerceSimulationActive, type AppEnv } from '../config/env.js';
import { createSupabaseClients } from '../config/supabase.js';
import {
  loadMediaStorageProvider,
  loadNotificationDispatcher,
  loadShiprocketShippingProvider,
} from '../integrations/providerLoader.js';
import { createAuthGuards } from '../middleware/auth.js';
import { createCsrfGuard } from '../middleware/csrf.js';
import { adminAuthRoutes } from '../modules/admin-auth/routes.js';
import { type AuthModuleDependencies, resolveAuthDependencies } from '../modules/auth/ports.js';
import {
  type CartRepositoryPort,
  createUnconfiguredCartRepository,
} from '../modules/cart/ports.js';
import { cartRoutes } from '../modules/cart/routes.js';
import { SupabaseCartRepository } from '../modules/cart/supabaseRepository.js';
import {
  type CatalogRepositoryPort,
  createUnconfiguredCatalogRepository,
} from '../modules/catalog/ports.js';
import { catalogRoutes } from '../modules/catalog/routes.js';
import { SupabaseCatalogRepository } from '../modules/catalog/supabaseRepository.js';
import {
  createUnconfiguredCustomerAddressRepository,
  type CustomerAddressRepositoryPort,
} from '../modules/customer-addresses/ports.js';
import { customerAddressRoutes } from '../modules/customer-addresses/routes.js';
import { SupabaseCustomerAddressRepository } from '../modules/customer-addresses/supabaseRepository.js';
import { customerAuthRoutes } from '../modules/customer-auth/routes.js';
import { customerProfileRoutes } from '../modules/customer-profile/routes.js';
import {
  type CouponRepositoryPort,
  createUnconfiguredCouponRepository,
} from '../modules/checkout/ports.js';
import { SupabaseCouponRepository } from '../modules/checkout/supabaseRepository.js';
import { checkoutRoutes } from '../modules/checkout/routes.js';
import {
  createUnconfiguredProductTaxRepository,
  type ProductTaxRepositoryPort,
} from '../modules/gst/ports.js';
import { SupabaseProductTaxRepository } from '../modules/gst/supabaseRepository.js';
import {
  createUnconfiguredIdempotencyRepository,
  createUnconfiguredOrderRepository,
  type IdempotencyRepositoryPort,
  type OrderRepositoryPort,
} from '../modules/orders/ports.js';
import { customerOrderRoutes } from '../modules/orders/routes.js';
import { OrderService } from '../modules/orders/service.js';
import {
  SupabaseIdempotencyRepository,
  SupabaseOrderRepository,
} from '../modules/orders/supabaseRepository.js';
import {
  createUnconfiguredOutboxRepository,
  type OutboxRepositoryPort,
} from '../modules/outbox/ports.js';
import { SupabaseOutboxRepository } from '../modules/outbox/supabaseRepository.js';
import { OutboxRelayWorker } from '../modules/outbox/worker.js';
import { SupabaseCreditNoteLifecycleService } from '../modules/credit-notes/service.js';
import { SupabaseLoyaltyLifecycleService } from '../modules/loyalty/service.js';
import { TransactionalEmailService } from '../modules/notifications/transactionalEmailService.js';
import { CashfreeHttpAdapter } from '../modules/payments/cashfreeAdapter.js';
import { LocalPaymentSimulatorAdapter } from '../modules/payments/localSimulatorAdapter.js';
import {
  createUnconfiguredPaymentProvider,
  createUnconfiguredPaymentRepository,
  type PaymentProviderPort,
  type PaymentRepositoryPort,
} from '../modules/payments/ports.js';
import { paymentRoutes } from '../modules/payments/routes.js';
import { SupabasePaymentRepository } from '../modules/payments/supabaseRepository.js';
import { LocalShippingSimulatorAdapter } from '../modules/shipping/localSimulatorAdapter.js';
import {
  createUnconfiguredShippingProvider,
  type ShippingProviderPort,
} from '../modules/shipping/ports.js';
import {
  type AdminCatalogRepositoryPort,
  type MediaStorageProviderPort,
  createUnconfiguredAdminCatalogRepository,
  createUnconfiguredMediaStorageProvider,
} from '../modules/admin-catalog/ports.js';
import {
  createEnvCloudinarySignatureProvider,
  SupabaseAdminCatalogRepository,
} from '../modules/admin-catalog/supabaseRepository.js';
import { AdminCatalogService } from '../modules/admin-catalog/service.js';
import { adminCatalogRoutes } from '../modules/admin-catalog/routes.js';
import { adminCrmRoutes } from '../modules/admin-crm/routes.js';
import { createUnconfiguredDashboardDataSource } from '../modules/admin-dashboard/ports.js';
import { SupabaseAdminDashboardRepository } from '../modules/admin-dashboard/supabaseRepository.js';
import type { DashboardDataSourcePort } from '../modules/admin-dashboard/types.js';
import { AdminDashboardService } from '../modules/admin-dashboard/service.js';
import { adminDashboardRoutes } from '../modules/admin-dashboard/routes.js';
import {
  type AdminInventoryRepositoryPort,
  createUnconfiguredAdminInventoryRepository,
} from '../modules/admin-inventory/ports.js';
import { SupabaseAdminInventoryRepository } from '../modules/admin-inventory/supabaseRepository.js';
import { AdminInventoryService } from '../modules/admin-inventory/service.js';
import { adminInventoryRoutes } from '../modules/admin-inventory/routes.js';
import {
  type AdminOrdersRepositoryPort,
  createUnconfiguredAdminOrdersRepository,
} from '../modules/admin-orders/ports.js';
import { SupabaseAdminOrdersRepository } from '../modules/admin-orders/supabaseRepository.js';
import { AdminOrdersService } from '../modules/admin-orders/service.js';
import { adminOrdersRoutes } from '../modules/admin-orders/routes.js';
import {
  type AdminCollectionsRepositoryPort,
  createUnconfiguredAdminCollectionsRepository,
} from '../modules/admin-collections/ports.js';
import { SupabaseAdminCollectionsRepository } from '../modules/admin-collections/supabaseRepository.js';
import { AdminCollectionsService } from '../modules/admin-collections/service.js';
import { adminCollectionsRoutes } from '../modules/admin-collections/routes.js';
import {
  type AdminPreOrdersRepositoryPort,
  createUnconfiguredAdminPreOrdersRepository,
} from '../modules/admin-preorders/ports.js';
import { SupabaseAdminPreOrdersRepository } from '../modules/admin-preorders/supabaseRepository.js';
import { AdminPreOrdersService } from '../modules/admin-preorders/service.js';
import { adminPreOrdersRoutes } from '../modules/admin-preorders/routes.js';
import {
  type AdminFinanceRepositoryPort,
  createUnconfiguredAdminFinanceRepository,
} from '../modules/admin-finance/ports.js';
import { SupabaseAdminFinanceRepository } from '../modules/admin-finance/supabaseRepository.js';
import { AdminFinanceService } from '../modules/admin-finance/service.js';
import { adminFinanceRoutes } from '../modules/admin-finance/routes.js';
import {
  createUnconfiguredReturnPolicyPort,
  createUnconfiguredReturnRepository,
  type ReturnPolicyPort,
  type ReturnRepositoryPort,
} from '../modules/returns/ports.js';
import {
  SupabaseReturnPolicyRepository,
  SupabaseReturnRepository,
} from '../modules/returns/supabaseRepository.js';
import { ReturnsService } from '../modules/returns/service.js';
import { returnsRoutes } from '../modules/returns/routes.js';
import {
  createUnconfiguredDeliveryOtpRepository,
  type DeliveryOtpRepositoryPort,
} from '../modules/delivery-otp/ports.js';
import { SupabaseDeliveryOtpRepository } from '../modules/delivery-otp/supabaseRepository.js';
import { DeliveryOtpService } from '../modules/delivery-otp/service.js';
import { deliveryOtpRoutes } from '../modules/delivery-otp/routes.js';
import {
  createUnconfiguredReviewsRepository,
  type ReviewsRepositoryPort,
} from '../modules/reviews/ports.js';
import { SupabaseReviewsRepository } from '../modules/reviews/supabaseRepository.js';
import { ReviewsService } from '../modules/reviews/service.js';
import { reviewsRoutes } from '../modules/reviews/routes.js';
import { supportRoutes } from '../modules/support/routes.js';
import { SupabaseSupportTicketRepository } from '../modules/support/supabaseRepository.js';
import { platformExtensionsRoutes } from '../modules/platform-extensions/routes.js';
import { healthRoutes } from './health.js';

export interface Phase3Dependencies {
  catalogRepo: CatalogRepositoryPort;
  addressRepo: CustomerAddressRepositoryPort;
  cartRepo: CartRepositoryPort;
}

export interface Phase4Dependencies {
  orderRepo: OrderRepositoryPort;
  idempotencyRepo: IdempotencyRepositoryPort;
  paymentRepo: PaymentRepositoryPort;
  paymentProvider: PaymentProviderPort;
  shippingProvider: ShippingProviderPort;
  taxRepo: ProductTaxRepositoryPort;
  couponRepo: CouponRepositoryPort;
  outboxRepo?: OutboxRepositoryPort;
}

export interface Phase5Dependencies {
  adminCatalogRepo: AdminCatalogRepositoryPort;
  mediaProvider: MediaStorageProviderPort;
  dashboardDataSource: DashboardDataSourcePort;
  adminInventoryRepo: AdminInventoryRepositoryPort;
  adminOrdersRepo: AdminOrdersRepositoryPort;
  adminCollectionsRepo: AdminCollectionsRepositoryPort;
  adminPreOrdersRepo: AdminPreOrdersRepositoryPort;
  adminFinanceRepo: AdminFinanceRepositoryPort;
}

export interface Phase6Dependencies {
  returnRepo: ReturnRepositoryPort;
  returnPolicyPort: ReturnPolicyPort;
  deliveryOtpRepo: DeliveryOtpRepositoryPort;
  reviewsRepo: ReviewsRepositoryPort;
}

export interface ApiRoutesOptions {
  authDependencies?: Partial<AuthModuleDependencies>;
  phase3Dependencies?: Partial<Phase3Dependencies>;
  phase4Dependencies?: Partial<Phase4Dependencies>;
  phase5Dependencies?: Partial<Phase5Dependencies>;
  phase6Dependencies?: Partial<Phase6Dependencies>;
}

function resolvePhase3Dependencies(
  env: AppEnv,
  overrides: Partial<Phase3Dependencies> = {}
): Phase3Dependencies {
  const clients = createSupabaseClients(env);
  const baseDeps: Phase3Dependencies = clients
    ? {
        catalogRepo: new SupabaseCatalogRepository(clients.adminClient),
        addressRepo: new SupabaseCustomerAddressRepository(clients.adminClient),
        cartRepo: new SupabaseCartRepository(clients.adminClient),
      }
    : {
        catalogRepo: createUnconfiguredCatalogRepository(),
        addressRepo: createUnconfiguredCustomerAddressRepository(),
        cartRepo: createUnconfiguredCartRepository(),
      };

  return {
    catalogRepo: overrides.catalogRepo ?? baseDeps.catalogRepo,
    addressRepo: overrides.addressRepo ?? baseDeps.addressRepo,
    cartRepo: overrides.cartRepo ?? baseDeps.cartRepo,
  };
}

function resolvePhase4Dependencies(
  env: AppEnv,
  overrides: Partial<Phase4Dependencies> = {}
): Phase4Dependencies {
  const clients = createSupabaseClients(env);
  const localSimActive = isLocalCommerceSimulationActive(env);
  if (localSimActive && (env.cashfree.configured || env.shiprocket.configured)) {
    throw new Error(
      'Conflicting provider configuration: LOCAL_COMMERCE_SIMULATION_ENABLED=true cannot run with real Cashfree or Shiprocket credentials configured.'
    );
  }
  const basePaymentProvider = localSimActive
    ? new LocalPaymentSimulatorAdapter()
    : env.cashfree.configured
      ? new CashfreeHttpAdapter(env)
      : createUnconfiguredPaymentProvider();
  const baseShippingProvider = localSimActive
    ? new LocalShippingSimulatorAdapter()
    : createUnconfiguredShippingProvider();

  const nonProdEnvTaxRepo =
    env.nodeEnv !== 'production' && env.gst.configured
      ? new SupabaseProductTaxRepository(null, env)
      : createUnconfiguredProductTaxRepository();

  const baseDeps: Phase4Dependencies = clients
    ? {
        orderRepo: new SupabaseOrderRepository(clients.adminClient),
        idempotencyRepo: new SupabaseIdempotencyRepository(clients.adminClient),
        paymentRepo: new SupabasePaymentRepository(clients.adminClient),
        paymentProvider: basePaymentProvider,
        shippingProvider: baseShippingProvider,
        taxRepo: new SupabaseProductTaxRepository(clients.adminClient, env),
        couponRepo: new SupabaseCouponRepository(clients.adminClient),
        outboxRepo: new SupabaseOutboxRepository(clients.adminClient),
      }
    : {
        orderRepo: createUnconfiguredOrderRepository(),
        idempotencyRepo: createUnconfiguredIdempotencyRepository(),
        paymentRepo: createUnconfiguredPaymentRepository(),
        paymentProvider: basePaymentProvider,
        shippingProvider: baseShippingProvider,
        taxRepo: nonProdEnvTaxRepo,
        couponRepo: createUnconfiguredCouponRepository(),
        outboxRepo: createUnconfiguredOutboxRepository(),
      };

  return {
    orderRepo: overrides.orderRepo ?? baseDeps.orderRepo,
    idempotencyRepo: overrides.idempotencyRepo ?? baseDeps.idempotencyRepo,
    paymentRepo: overrides.paymentRepo ?? baseDeps.paymentRepo,
    paymentProvider: overrides.paymentProvider ?? baseDeps.paymentProvider,
    shippingProvider: overrides.shippingProvider ?? baseDeps.shippingProvider,
    taxRepo: overrides.taxRepo ?? baseDeps.taxRepo,
    couponRepo: overrides.couponRepo ?? baseDeps.couponRepo,
    outboxRepo: overrides.outboxRepo ?? baseDeps.outboxRepo,
  };
}

function resolvePhase5Dependencies(
  env: AppEnv,
  overrides: Partial<Phase5Dependencies> = {}
): Phase5Dependencies {
  const clients = createSupabaseClients(env);
  const baseMediaProvider = env.cloudinary.configured
    ? createEnvCloudinarySignatureProvider(env)
    : createUnconfiguredMediaStorageProvider();

  const baseDeps: Phase5Dependencies = clients
    ? {
        adminCatalogRepo: new SupabaseAdminCatalogRepository(clients.adminClient),
        mediaProvider: baseMediaProvider,
        dashboardDataSource: new SupabaseAdminDashboardRepository(clients.adminClient),
        adminInventoryRepo: new SupabaseAdminInventoryRepository(clients.adminClient),
        adminOrdersRepo: new SupabaseAdminOrdersRepository(clients.adminClient),
        adminCollectionsRepo: new SupabaseAdminCollectionsRepository(clients.adminClient),
        adminPreOrdersRepo: new SupabaseAdminPreOrdersRepository(clients.adminClient),
        adminFinanceRepo: new SupabaseAdminFinanceRepository(clients.adminClient),
      }
    : {
        adminCatalogRepo: createUnconfiguredAdminCatalogRepository(),
        mediaProvider: baseMediaProvider,
        dashboardDataSource: createUnconfiguredDashboardDataSource(),
        adminInventoryRepo: createUnconfiguredAdminInventoryRepository(),
        adminOrdersRepo: createUnconfiguredAdminOrdersRepository(),
        adminCollectionsRepo: createUnconfiguredAdminCollectionsRepository(),
        adminPreOrdersRepo: createUnconfiguredAdminPreOrdersRepository(),
        adminFinanceRepo: createUnconfiguredAdminFinanceRepository(),
      };

  return {
    adminCatalogRepo: overrides.adminCatalogRepo ?? baseDeps.adminCatalogRepo,
    mediaProvider: overrides.mediaProvider ?? baseDeps.mediaProvider,
    dashboardDataSource: overrides.dashboardDataSource ?? baseDeps.dashboardDataSource,
    adminInventoryRepo: overrides.adminInventoryRepo ?? baseDeps.adminInventoryRepo,
    adminOrdersRepo: overrides.adminOrdersRepo ?? baseDeps.adminOrdersRepo,
    adminCollectionsRepo: overrides.adminCollectionsRepo ?? baseDeps.adminCollectionsRepo,
    adminPreOrdersRepo: overrides.adminPreOrdersRepo ?? baseDeps.adminPreOrdersRepo,
    adminFinanceRepo: overrides.adminFinanceRepo ?? baseDeps.adminFinanceRepo,
  };
}

function resolvePhase6Dependencies(
  env: AppEnv,
  overrides: Partial<Phase6Dependencies> = {}
): Phase6Dependencies {
  const clients = createSupabaseClients(env);
  const baseDeps: Phase6Dependencies = clients
    ? {
        returnRepo: new SupabaseReturnRepository(clients.adminClient),
        returnPolicyPort: new SupabaseReturnPolicyRepository(
          clients.adminClient,
          env.nodeEnv === 'production'
        ),
        deliveryOtpRepo: new SupabaseDeliveryOtpRepository(clients.adminClient),
        reviewsRepo: new SupabaseReviewsRepository(clients.adminClient),
      }
    : {
        returnRepo: createUnconfiguredReturnRepository(),
        returnPolicyPort: createUnconfiguredReturnPolicyPort(),
        deliveryOtpRepo: createUnconfiguredDeliveryOtpRepository(),
        reviewsRepo: createUnconfiguredReviewsRepository(),
      };

  return {
    returnRepo: overrides.returnRepo ?? baseDeps.returnRepo,
    returnPolicyPort: overrides.returnPolicyPort ?? baseDeps.returnPolicyPort,
    deliveryOtpRepo: overrides.deliveryOtpRepo ?? baseDeps.deliveryOtpRepo,
    reviewsRepo: overrides.reviewsRepo ?? baseDeps.reviewsRepo,
  };
}

/**
 * Registers all versioned API routes under `<apiPrefix>` (default `/api/v1`).
 */
export async function registerApiRoutes(
  app: FastifyInstance,
  env: AppEnv,
  options: ApiRoutesOptions = {}
): Promise<void> {
  const csrfGuard = createCsrfGuard(env);
  const baseAuthDeps = resolveAuthDependencies(env, options.authDependencies);
  const notifications =
    options.authDependencies?.notifications ??
    (await loadNotificationDispatcher(env, {
      customers: baseAuthDeps.customers,
      logger: app.log,
    }));
  const authDeps: AuthModuleDependencies = {
    ...baseAuthDeps,
    notifications,
  };
  const authGuards = createAuthGuards(env, authDeps);
  const phase3Deps = resolvePhase3Dependencies(env, options.phase3Dependencies);
  const localSimActive = isLocalCommerceSimulationActive(env);
  if (localSimActive && (env.cashfree.configured || env.shiprocket.configured)) {
    throw new Error(
      'Conflicting provider configuration: LOCAL_COMMERCE_SIMULATION_ENABLED=true cannot run with real Cashfree or Shiprocket credentials configured.'
    );
  }
  const shippingProvider =
    options.phase4Dependencies?.shippingProvider ??
    (localSimActive
      ? new LocalShippingSimulatorAdapter()
      : await loadShiprocketShippingProvider(env, { logger: app.log }));
  const localPaymentSimulator = localSimActive
    ? new LocalPaymentSimulatorAdapter()
    : undefined;
  const phase4Deps = resolvePhase4Dependencies(env, {
    ...options.phase4Dependencies,
    shippingProvider,
    ...(localPaymentSimulator ? { paymentProvider: localPaymentSimulator } : {}),
  });
  if (localSimActive) {
    app.log.warn(
      {
        shippingSimulator: shippingProvider instanceof LocalShippingSimulatorAdapter,
        paymentSimulator: Boolean(localPaymentSimulator),
      },
      'LOCAL COMMERCE SIMULATION ACTIVE — no external Cashfree or Shiprocket calls will be made.'
    );
  }
  const mediaProvider =
    options.phase5Dependencies?.mediaProvider ??
    (await loadMediaStorageProvider(env, { logger: app.log }));
  const phase5Deps = resolvePhase5Dependencies(env, {
    ...options.phase5Dependencies,
    mediaProvider,
  });
  const phase6Deps = resolvePhase6Dependencies(env, options.phase6Dependencies);

  const transactionalEmail = new TransactionalEmailService({
    env,
    notifications: authDeps.notifications,
    customers: authDeps.customers,
    orderRepo: phase4Deps.orderRepo,
    outboxRepo: phase4Deps.outboxRepo,
    logger: app.log,
  });

  const adminCatalogService = new AdminCatalogService(
    phase5Deps.adminCatalogRepo,
    phase5Deps.mediaProvider,
    authDeps.adminAuditLogs
  );
  const adminDashboardService = new AdminDashboardService(phase5Deps.dashboardDataSource);
  const adminInventoryService = new AdminInventoryService(
    phase5Deps.adminInventoryRepo,
    authDeps.adminAuditLogs,
    transactionalEmail
  );
  const customerOrderService = new OrderService(
    phase4Deps.orderRepo,
    phase6Deps.reviewsRepo,
    transactionalEmail
  );
  const supabaseClientsForLifecycle = createSupabaseClients(env);
  const loyaltyLifecycle = new SupabaseLoyaltyLifecycleService(
    supabaseClientsForLifecycle?.adminClient ?? null
  );
  const creditNoteLifecycle = new SupabaseCreditNoteLifecycleService(
    supabaseClientsForLifecycle?.adminClient ?? null
  );

  const adminOrdersService = new AdminOrdersService(
    phase5Deps.adminOrdersRepo,
    phase4Deps.orderRepo,
    phase4Deps.shippingProvider,
    phase4Deps.paymentProvider,
    phase4Deps.paymentRepo,
    authDeps.adminAuditLogs,
    transactionalEmail,
    loyaltyLifecycle,
    creditNoteLifecycle
  );
  const adminCollectionsService = new AdminCollectionsService(
    phase5Deps.adminCollectionsRepo,
    phase5Deps.adminCatalogRepo,
    authDeps.adminAuditLogs
  );
  const adminPreOrdersService = new AdminPreOrdersService(
    phase5Deps.adminPreOrdersRepo,
    phase5Deps.adminCatalogRepo,
    authDeps.adminAuditLogs
  );
  const adminFinanceService = new AdminFinanceService(
    phase5Deps.adminFinanceRepo,
    authDeps.adminAuditLogs
  );
  const returnsService = new ReturnsService(
    phase6Deps.returnRepo,
    phase6Deps.returnPolicyPort,
    phase4Deps.orderRepo,
    phase5Deps.adminCatalogRepo,
    phase5Deps.adminInventoryRepo,
    phase4Deps.shippingProvider,
    phase4Deps.paymentProvider,
    phase4Deps.paymentRepo,
    authDeps.adminAuditLogs,
    transactionalEmail,
    loyaltyLifecycle,
    creditNoteLifecycle
  );
  const deliveryOtpService = new DeliveryOtpService(
    env,
    phase6Deps.deliveryOtpRepo,
    phase4Deps.orderRepo,
    phase5Deps.adminOrdersRepo,
    authDeps.notifications,
    phase4Deps.shippingProvider,
    authDeps.adminAuditLogs,
    transactionalEmail,
    loyaltyLifecycle
  );
  const reviewsService = new ReviewsService(
    phase6Deps.reviewsRepo,
    phase4Deps.orderRepo,
    phase6Deps.returnRepo,
    phase5Deps.adminCatalogRepo,
    phase5Deps.mediaProvider,
    authDeps.adminAuditLogs
  );

  await app.register(
    async (v1App) => {
      v1App.addHook('onRequest', csrfGuard);
      await v1App.register(healthRoutes, { env });
      await v1App.register(customerAuthRoutes, {
        env,
        deps: authDeps,
        guards: authGuards,
        transactionalEmail,
      });
      await v1App.register(adminAuthRoutes, {
        env,
        deps: authDeps,
        guards: authGuards,
        transactionalEmail,
      });
      await v1App.register(customerProfileRoutes, {
        env,
        deps: authDeps,
        guards: authGuards,
        orderRepo: phase4Deps.orderRepo,
        addressRepo: phase3Deps.addressRepo,
        transactionalEmail,
      });
      await v1App.register(catalogRoutes, {
        catalogRepo: phase3Deps.catalogRepo,
      });
      await v1App.register(customerAddressRoutes, {
        addressRepo: phase3Deps.addressRepo,
        guards: authGuards,
      });
      await v1App.register(cartRoutes, {
        cartRepo: phase3Deps.cartRepo,
        catalogRepo: phase3Deps.catalogRepo,
        guards: authGuards,
      });
      await v1App.register(checkoutRoutes, {
        env,
        deps: {
          catalogRepo: phase3Deps.catalogRepo,
          cartRepo: phase3Deps.cartRepo,
          addressRepo: phase3Deps.addressRepo,
          orderRepo: phase4Deps.orderRepo,
          idempotencyRepo: phase4Deps.idempotencyRepo,
          paymentRepo: phase4Deps.paymentRepo,
          paymentProvider: phase4Deps.paymentProvider,
          shippingProvider: phase4Deps.shippingProvider,
          taxRepo: phase4Deps.taxRepo,
          couponRepo: phase4Deps.couponRepo,
          transactionalEmail,
        },
        guards: authGuards,
      });
      await v1App.register(customerOrderRoutes, {
        orderRepo: phase4Deps.orderRepo,
        reviewsRepo: phase6Deps.reviewsRepo,
        guards: authGuards,
        transactionalEmail,
      });
      await v1App.register(paymentRoutes, {
        orderRepo: phase4Deps.orderRepo,
        paymentRepo: phase4Deps.paymentRepo,
        paymentProvider: phase4Deps.paymentProvider,
        localPaymentSimulator,
        cartRepo: phase3Deps.cartRepo,
        returnRepo: phase6Deps.returnRepo,
        guards: authGuards,
        transactionalEmail,
      });
      await v1App.register(adminDashboardRoutes, {
        service: adminDashboardService,
        guards: authGuards,
      });
      await v1App.register(adminCatalogRoutes, {
        service: adminCatalogService,
        guards: authGuards,
      });
      await v1App.register(adminInventoryRoutes, {
        service: adminInventoryService,
        guards: authGuards,
      });
      await v1App.register(adminOrdersRoutes, {
        service: adminOrdersService,
        orderService: customerOrderService,
        guards: authGuards,
      });
      await v1App.register(adminCollectionsRoutes, {
        service: adminCollectionsService,
        guards: authGuards,
      });
      await v1App.register(adminPreOrdersRoutes, {
        service: adminPreOrdersService,
        guards: authGuards,
      });
      await v1App.register(adminFinanceRoutes, {
        financeService: adminFinanceService,
        guards: authGuards,
      });
      await v1App.register(returnsRoutes, {
        service: returnsService,
        guards: authGuards,
      });
      await v1App.register(deliveryOtpRoutes, {
        service: deliveryOtpService,
        guards: authGuards,
      });
      await v1App.register(reviewsRoutes, {
        service: reviewsService,
        guards: authGuards,
      });
      const supabaseClientsForSupport = createSupabaseClients(env);
      await v1App.register(supportRoutes, {
        env,
        notifications: authDeps.notifications,
        supportRepo: supabaseClientsForSupport
          ? new SupabaseSupportTicketRepository(supabaseClientsForSupport.adminClient)
          : undefined,
        authDeps,
      });
      await v1App.register(platformExtensionsRoutes, {
        supabaseAdminClient: supabaseClientsForSupport?.adminClient ?? null,
        guards: authGuards,
      });
      await v1App.register(adminCrmRoutes, {
        supabaseAdminClient: supabaseClientsForSupport?.adminClient ?? null,
        guards: authGuards,
        auditRepo: authDeps.adminAuditLogs,
      });
    },
    { prefix: env.apiPrefix }
  );
}

/**
 * Instantiates Phase 4 background workers (60-second online expiry sweeper & OutboxRelayWorker).
 * Explicitly disabled when `NODE_ENV === 'test'` or Supabase is not configured.
 */
export async function createPhase4BackgroundRunners(
  env: AppEnv,
  logger?: FastifyBaseLogger
): Promise<{ start(): void; stop(): void }> {
  if (env.nodeEnv === 'test' || !env.supabase.configured) {
    return {
      start: () => undefined,
      stop: () => undefined,
    };
  }

  const authDeps = resolveAuthDependencies(env);
  const notifications = await loadNotificationDispatcher(env, {
    customers: authDeps.customers,
    logger,
  });
  const phase4Deps = resolvePhase4Dependencies(env);
  const transactionalEmail = new TransactionalEmailService({
    env,
    notifications,
    customers: authDeps.customers,
    orderRepo: phase4Deps.orderRepo,
    outboxRepo: phase4Deps.outboxRepo,
    logger,
  });
  const orderService = new OrderService(phase4Deps.orderRepo, undefined, transactionalEmail);
  const outboxWorker = new OutboxRelayWorker({
    outboxRepo: phase4Deps.outboxRepo ?? createUnconfiguredOutboxRepository(),
    notifications,
    transactionalEmail,
    logger,
  });

  let expiryTimer: NodeJS.Timeout | null = null;
  let expiryRunning = false;

  return {
    start: () => {
      if (!expiryTimer && phase4Deps.orderRepo.isConfigured()) {
        expiryTimer = setInterval(() => {
          if (expiryRunning) return;
          expiryRunning = true;
          void orderService
            .expireStalePendingOrders()
            .catch((err: unknown) => {
              logger?.error({ err }, 'Online pending order expiry runner tick failed');
            })
            .finally(() => {
              expiryRunning = false;
            });
        }, 60_000);
        expiryTimer.unref();
      }
      outboxWorker.start();
    },
    stop: () => {
      if (expiryTimer) {
        clearInterval(expiryTimer);
        expiryTimer = null;
      }
      outboxWorker.stop();
    },
  };
}
