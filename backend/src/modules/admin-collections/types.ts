export type DropPhase = 'upcoming' | 'live' | 'past';

export interface AdminCollectionRecord {
  id: string;
  slug: string;
  title: string;
  description: string;
  coverImageUrl: string;
  productIds: string[];
  sortOrder: number;
  published: boolean;
  archived: boolean;
  launchDateIst: string;
  closingDateIst: string | null;
  createdAt: string;
  updatedAt: string;
}

export interface DropScheduleRecord {
  id: string;
  code: string;
  title: string;
  phase: DropPhase;
  launchDateIst: string;
  endDateIst: string;
  campaignBannerUrl: string;
  productIds: string[];
  preOrderEnabled: boolean;
  published: boolean;
  autoPublishBlockedReason: string;
  createdAt: string;
  updatedAt: string;
}
