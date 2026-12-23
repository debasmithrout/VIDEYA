import type { AdminCustomer, LoyaltyMembershipStatus, LoyaltyTier } from '@/types/admin';

export interface LoyaltyTierDefinition {
  tier: Exclude<LoyaltyTier, 'Not Enrolled'>;
  label: string;
  minEligibleOrders: number;
  maxEligibleOrders: number | null;
  rangeLabel: string;
  summary: string;
  plannedBenefits: string[];
}

/**
 * Planned VIDEYA VIP & Loyalty structure (reference spec only).
 * NOTE: Live backend (e8e67f65) does not persist or evaluate loyalty tiers yet; customer storefront
 * profile fallback uses an interim mapping (2/5/10 delivered orders). Frontend visualizations NEVER
 * promote, demote, or expire customer memberships.
 */
export const PLANNED_LOYALTY_TIERS: LoyaltyTierDefinition[] = [
  {
    tier: 'Regular',
    label: 'Regular',
    minEligibleOrders: 1,
    maxEligibleOrders: 4,
    rangeLabel: '1–4 eligible completed orders',
    summary: 'Entry atelier membership upon first delivered, non-refunded order.',
    plannedBenefits: ['Standard member profile access (Planned)'],
  },
  {
    tier: 'Loyal',
    label: 'Loyal',
    minEligibleOrders: 5,
    maxEligibleOrders: 9,
    rangeLabel: '5–9 eligible completed orders',
    summary: 'Repeat seasonal collector recognition after 5 delivered non-refunded orders.',
    plannedBenefits: [
      'Early access to collection drops (Planned)',
      'Birthday privilege offer (Planned)',
    ],
  },
  {
    tier: 'Elite',
    label: 'Elite',
    minEligibleOrders: 10,
    maxEligibleOrders: 19,
    rangeLabel: '10–19 eligible completed orders',
    summary: 'High-frequency archival patron tier for sustained collections.',
    plannedBenefits: [
      'Member tier discounts (Planned)',
      'Priority dispatch & drop windows (Planned)',
    ],
  },
  {
    tier: 'VIP',
    label: 'VIP',
    minEligibleOrders: 20,
    maxEligibleOrders: null,
    rangeLabel: '20+ eligible completed orders',
    summary: 'Highest planned VIDEYA patron tier with bespoke service privileges.',
    plannedBenefits: [
      'VIP-exclusive archival access (Planned)',
      'Priority atelier concierge support (Planned)',
      'Member discounts & complimentary tailoring (Planned)',
    ],
  },
];

export const ALL_LOYALTY_TIER_OPTIONS: LoyaltyTier[] = [
  'Not Enrolled',
  'Regular',
  'Loyal',
  'Elite',
  'VIP',
];

export interface MembershipBadgeStyle {
  label: string;
  className: string;
  dotColor: string;
}

export function getMembershipBadgeMeta(tier?: LoyaltyTier | null): MembershipBadgeStyle {
  switch (tier) {
    case 'Regular':
      return {
        label: 'Regular',
        className: 'bg-[#F1F5F9] text-[#334155] border-[#CBD5E1]',
        dotColor: '#64748B',
      };
    case 'Loyal':
      return {
        label: 'Loyal',
        className: 'bg-[#0A84FF]/10 text-[#0A84FF] border-[#0A84FF]/30',
        dotColor: '#0A84FF',
      };
    case 'Elite':
      return {
        label: 'Elite',
        className: 'bg-[#4338CA]/10 text-[#3730A3] border-[#4338CA]/30',
        dotColor: '#4338CA',
      };
    case 'VIP':
      return {
        label: 'VIP',
        className: 'bg-[#FEF3C7] text-[#92400E] border-[#D97706]/40',
        dotColor: '#B45309',
      };
    case 'Not Enrolled':
      return {
        label: 'Not Enrolled',
        className: 'bg-[#F8FAFC] text-[#64748B] border-[#E2E8F0]',
        dotColor: '#94A3B8',
      };
    default:
      return {
        label: 'Unavailable',
        className: 'bg-[#F8FAFC] text-[#64748B] border-dashed border-[#CBD5E1]',
        dotColor: '#94A3B8',
      };
  }
}

export function getLoyaltyStatusBadgeMeta(status?: LoyaltyMembershipStatus | null): {
  label: string;
  tone: 'success' | 'warning' | 'neutral' | 'accent';
} {
  switch (status) {
    case 'active':
      return { label: 'Active', tone: 'success' };
    case 'expired':
      return { label: 'Expired', tone: 'warning' };
    case 'pending_review':
      return { label: 'Pending Review', tone: 'accent' };
    case 'not_enrolled':
      return { label: 'Not Enrolled', tone: 'neutral' };
    default:
      return { label: 'Unknown', tone: 'neutral' };
  }
}

export interface MembershipProgressState {
  status: 'in_progress' | 'max_tier' | 'not_enrolled' | 'unavailable';
  currentTier: LoyaltyTier | null;
  eligibleOrders: number | null;
  nextTier: Exclude<LoyaltyTier, 'Not Enrolled'> | null;
  nextThreshold: number | null;
  percent: number;
  summaryText: string;
}

/**
 * Computes read-only progress toward the next planned VIDEYA loyalty tier strictly from
 * backend-authoritative eligible completed order counts. Never promotes or mutates tier state.
 */
export function computeMembershipProgress(customer: AdminCustomer): MembershipProgressState {
  const tier = customer.loyaltyTier ?? null;
  const eligible = customer.eligibleCompletedOrders;

  if (
    eligible === null ||
    eligible === undefined ||
    !Number.isFinite(eligible) ||
    eligible < 0
  ) {
    return {
      status: 'unavailable',
      currentTier: tier,
      eligibleOrders: null,
      nextTier: null,
      nextThreshold: null,
      percent: 0,
      summaryText:
        'Progress unavailable — authoritative eligible completed order count not supplied by backend.',
    };
  }

  if (eligible === 0) {
    return {
      status: 'not_enrolled',
      currentTier: tier === null || tier === 'Not Enrolled' ? 'Not Enrolled' : tier,
      eligibleOrders: 0,
      nextTier: 'Regular',
      nextThreshold: 1,
      percent: 0,
      summaryText:
        '0 eligible completed orders — requires 1 delivered, non-refunded order for planned Regular tier.',
    };
  }

  // If history is incomplete AND backend has not supplied a tier, avoid guessing progression
  if (customer.hasIncompleteOrderHistory && !tier) {
    return {
      status: 'unavailable',
      currentTier: null,
      eligibleOrders: eligible,
      nextTier: null,
      nextThreshold: null,
      percent: 0,
      summaryText:
        'Progress unavailable — customer order history is incomplete without authoritative tier metadata.',
    };
  }

  if (tier === 'VIP' || eligible >= 20) {
    return {
      status: 'max_tier',
      currentTier: tier ?? 'VIP',
      eligibleOrders: eligible,
      nextTier: null,
      nextThreshold: 20,
      percent: 100,
      summaryText: `Highest planned membership achieved (${eligible} eligible completed orders).`,
    };
  }

  const nextTarget: { tier: Exclude<LoyaltyTier, 'Not Enrolled'>; threshold: number } =
    eligible < 5
      ? { tier: 'Loyal', threshold: 5 }
      : eligible < 10
        ? { tier: 'Elite', threshold: 10 }
        : { tier: 'VIP', threshold: 20 };

  const pct = Math.min(100, Math.max(0, Math.round((eligible / nextTarget.threshold) * 100)));

  return {
    status: 'in_progress',
    currentTier: tier,
    eligibleOrders: eligible,
    nextTier: nextTarget.tier,
    nextThreshold: nextTarget.threshold,
    percent: pct,
    summaryText: `${eligible} eligible orders out of ${nextTarget.threshold} required for the next planned tier (${nextTarget.tier}).`,
  };
}

export interface LoyaltyDistributionSlice {
  tier: LoyaltyTier | 'Unassigned';
  count: number;
  percent: number;
  color: string;
}

export function computeLoyaltyDistribution(customers: AdminCustomer[]): LoyaltyDistributionSlice[] {
  if (customers.length === 0) return [];
  const counts = new Map<LoyaltyTier | 'Unassigned', number>();
  for (const c of customers) {
    const key: LoyaltyTier | 'Unassigned' = c.loyaltyTier ?? 'Unassigned';
    counts.set(key, (counts.get(key) ?? 0) + 1);
  }

  const order: Array<{ tier: LoyaltyTier | 'Unassigned'; color: string }> = [
    { tier: 'VIP', color: '#D97706' },
    { tier: 'Elite', color: '#4338CA' },
    { tier: 'Loyal', color: '#0A84FF' },
    { tier: 'Regular', color: '#475569' },
    { tier: 'Not Enrolled', color: '#94A3B8' },
    { tier: 'Unassigned', color: '#CBD5E1' },
  ];

  return order
    .map((item) => {
      const count = counts.get(item.tier) ?? 0;
      return {
        tier: item.tier,
        count,
        percent: Number(((count / customers.length) * 100).toFixed(1)),
        color: item.color,
      };
    })
    .filter((slice) => slice.count > 0);
}

