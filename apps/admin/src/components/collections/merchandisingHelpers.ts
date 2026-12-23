import { parseIstOrIsoTimestamp } from '@/components/orders/orderDisplayHelpers';
import type { AdminCollection, AdminProduct, DropPhase, DropScheduleItem } from '@/types/admin';

export interface CollectionOverviewMetrics {
  totalCollections: number;
  publishedCollections: number;
  draftCollections: number;
  scheduledCollections: number;
  activeWindowCollections: number;
  archivedCollections: number;
  assignedProductLinks: number;
}

export function formatIstWindowLabel(raw?: string | null, fallback = 'Not Scheduled'): string {
  if (!raw || !raw.trim()) return fallback;
  const normalized = raw.includes('T') && !raw.endsWith('Z') && !raw.includes('+') ? `${raw}:00+05:30` : raw;
  const ms = Date.parse(normalized);
  if (Number.isNaN(ms)) return raw.replace('T', ' ') + ' IST';
  return (
    new Intl.DateTimeFormat('en-IN', {
      timeZone: 'Asia/Kolkata',
      day: '2-digit',
      month: 'short',
      year: 'numeric',
      hour: '2-digit',
      minute: '2-digit',
      hour12: true,
    }).format(new Date(ms)) + ' IST'
  );
}

export function isScheduledFutureIst(launchDateIst?: string | null, nowMs = Date.now()): boolean {
  const launchMs = parseIstOrIsoTimestamp(launchDateIst ?? '');
  return launchMs > 0 && launchMs > nowMs;
}

export function isCollectionWindowClosed(closingDateIst?: string | null, nowMs = Date.now()): boolean {
  if (!closingDateIst) return false;
  const closeMs = parseIstOrIsoTimestamp(closingDateIst);
  return closeMs > 0 && closeMs < nowMs;
}

export function computeCollectionMetrics(
  collections: AdminCollection[],
  nowMs = Date.now()
): CollectionOverviewMetrics {
  let publishedCollections = 0;
  let draftCollections = 0;
  let scheduledCollections = 0;
  let activeWindowCollections = 0;
  let archivedCollections = 0;
  let assignedProductLinks = 0;

  for (const col of collections) {
    assignedProductLinks += col.productIds.length;
    const closed = isCollectionWindowClosed(col.closingDateIst, nowMs);
    const future = isScheduledFutureIst(col.launchDateIst, nowMs);

    if (col.published) {
      publishedCollections += 1;
      if (closed) archivedCollections += 1;
      else if (future) scheduledCollections += 1;
      else activeWindowCollections += 1;
    } else {
      draftCollections += 1;
      if (closed) archivedCollections += 1;
      else if (future) scheduledCollections += 1;
    }
  }

  return {
    totalCollections: collections.length,
    publishedCollections,
    draftCollections,
    scheduledCollections,
    activeWindowCollections,
    archivedCollections,
    assignedProductLinks,
  };
}

export type CollectionSortOption = 'sortOrder' | 'title' | 'launchDate' | 'productsCount';

export interface CollectionFilterCriteria {
  query: string;
  publication: 'all' | 'published' | 'draft' | 'scheduled';
  category: string;
  sort: CollectionSortOption;
}

export function filterAndSortCollections(
  collections: AdminCollection[],
  products: AdminProduct[],
  criteria: CollectionFilterCriteria,
  nowMs = Date.now()
): AdminCollection[] {
  const q = criteria.query.trim().toLowerCase();
  const productById = new Map(products.map((p) => [p.id, p]));

  const filtered = collections.filter((col) => {
    if (criteria.publication === 'published' && !col.published) return false;
    if (criteria.publication === 'draft' && col.published) return false;
    if (criteria.publication === 'scheduled' && !isScheduledFutureIst(col.launchDateIst, nowMs)) {
      return false;
    }
    if (criteria.category !== 'all') {
      const hasCategory = col.productIds.some(
        (pid) => productById.get(pid)?.category === criteria.category
      );
      if (!hasCategory) return false;
    }
    if (q) {
      const hay = `${col.title} ${col.slug} ${col.description} ${col.id}`.toLowerCase();
      if (!hay.includes(q)) return false;
    }
    return true;
  });

  return [...filtered].sort((a, b) => {
    if (criteria.sort === 'title') return a.title.localeCompare(b.title);
    if (criteria.sort === 'productsCount') {
      return b.productIds.length - a.productIds.length || a.sortOrder - b.sortOrder;
    }
    if (criteria.sort === 'launchDate') {
      return parseIstOrIsoTimestamp(b.launchDateIst) - parseIstOrIsoTimestamp(a.launchDateIst);
    }
    return a.sortOrder - b.sortOrder || a.title.localeCompare(b.title);
  });
}

export function moveProductIdOrder(productIds: string[], index: number, direction: -1 | 1): string[] {
  const nextIdx = index + direction;
  if (index < 0 || index >= productIds.length || nextIdx < 0 || nextIdx >= productIds.length) {
    return productIds;
  }
  const copy = [...productIds];
  const [moved] = copy.splice(index, 1);
  copy.splice(nextIdx, 0, moved);
  return copy;
}

export function toggleProductAssociation(productIds: string[], productId: string): string[] {
  if (!productId) return productIds;
  if (productIds.includes(productId)) {
    return productIds.filter((id) => id !== productId);
  }
  return Array.from(new Set([...productIds, productId]));
}

export function validateCollectionDraft(draft: AdminCollection): Record<string, string> {
  const errs: Record<string, string> = {};
  if (draft.title.trim().length < 2) {
    errs.title = 'Collection title must be at least 2 characters.';
  }
  if (!/^[a-z0-9-]+$/.test(draft.slug.trim())) {
    errs.slug = 'Slug may contain only lowercase letters, digits, and hyphens.';
  }
  if (!draft.launchDateIst || draft.launchDateIst.trim().length < 8) {
    errs.launchDateIst = 'Launch date & time (IST) is required.';
  }
  if (
    draft.closingDateIst &&
    draft.launchDateIst &&
    parseIstOrIsoTimestamp(draft.closingDateIst) <= parseIstOrIsoTimestamp(draft.launchDateIst)
  ) {
    errs.closingDateIst = 'Closing date (IST) must be after launch date (IST).';
  }
  return errs;
}

export interface DropOverviewMetrics {
  totalDrops: number;
  upcomingCount: number;
  liveCount: number;
  pastCount: number;
  preOrderEnabledCount: number;
}

export function computeDropMetrics(drops: DropScheduleItem[]): DropOverviewMetrics {
  let upcomingCount = 0;
  let liveCount = 0;
  let pastCount = 0;
  let preOrderEnabledCount = 0;

  for (const d of drops) {
    if (d.phase === 'upcoming') upcomingCount += 1;
    else if (d.phase === 'live') liveCount += 1;
    else pastCount += 1;
    if (d.preOrderEnabled) preOrderEnabledCount += 1;
  }

  return {
    totalDrops: drops.length,
    upcomingCount,
    liveCount,
    pastCount,
    preOrderEnabledCount,
  };
}

export function validateDropSchedule(drop: DropScheduleItem): Record<string, string> {
  const errs: Record<string, string> = {};
  if (drop.code.trim().length < 2) errs.code = 'Release code is required (e.g., RELEASE 05).';
  if (drop.title.trim().length < 2) errs.title = 'Drop campaign title must be at least 2 characters.';
  if (!drop.launchDateIst) errs.launchDateIst = 'Launch date/time (IST) is required.';
  if (!drop.endDateIst) errs.endDateIst = 'End date/time (IST) is required.';
  if (
    drop.launchDateIst &&
    drop.endDateIst &&
    parseIstOrIsoTimestamp(drop.endDateIst) <= parseIstOrIsoTimestamp(drop.launchDateIst)
  ) {
    errs.endDateIst = 'Release end date/time (IST) must follow launch date/time.';
  }
  return errs;
}

export function dropPhaseBadgeTone(phase: DropPhase): 'accent' | 'success' | 'neutral' | 'warning' {
  if (phase === 'live') return 'success';
  if (phase === 'upcoming') return 'accent';
  return 'neutral';
}
