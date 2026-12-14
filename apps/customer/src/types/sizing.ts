export type SizingCategory = 'tops_outerwear' | 'trousers' | 'footwear' | 'non_sized';

export type MeasurementUnit = 'cm' | 'in';

export type FitType =
  | 'slim'
  | 'regular'
  | 'relaxed'
  | 'oversized'
  | 'tailored'
  | 'true_to_size'
  | 'runs_small'
  | 'runs_large';

export interface SizeMeasurementRow {
  size: string;
  /** Tops / Tailoring / Outerwear / Knitwear / Dresses (canonical values stored in cm) */
  chestMinCm?: number;
  chestMaxCm?: number;
  garmentChestCm?: number;
  shoulderCm?: number;
  lengthCm?: number;
  /** Trousers (canonical values stored in cm) */
  waistMinCm?: number;
  waistMaxCm?: number;
  hipMinCm?: number;
  hipMaxCm?: number;
  inseamCm?: number;
  /** Footwear (canonical values stored in cm) */
  footLengthCm?: number;
  euEquivalent?: string;
}

export interface ProductFitProfile {
  sizingCategory: SizingCategory;
  fitType?: FitType;
  /** Product-specific fit badge label shown only when backed by real product metadata */
  fitLabel?: string;
  /** Product-specific tailoring/sizing advice shown only when backed by product data */
  fitGuidance?: string;
  defaultUnit?: MeasurementUnit;
  supportsHip?: boolean;
  supportsInseam?: boolean;
  sizeChart: SizeMeasurementRow[];
}

export type TopsFitPreference = 'slim' | 'regular' | 'oversized';
export type TrousersFitPreference = 'slim' | 'regular' | 'relaxed';
export type FootwearFitPreference = 'snug' | 'comfortable';
export type FitPriority = 'closer' | 'balanced' | 'room';

export interface FitQuestionnaireInput {
  unit: MeasurementUnit;
  fitPreference?: TopsFitPreference | TrousersFitPreference | FootwearFitPreference;
  usualSize?: string;
  priority?: FitPriority;
  /** Body measurements entered in the active `unit` (stored only in ephemeral React state) */
  chest?: number;
  height?: number;
  waist?: number;
  hip?: number;
  preferredLength?: 'cropped' | 'standard' | 'tall';
  footLength?: number;
}

export type FitConfidenceLevel =
  | 'High Match'
  | 'Good Match'
  | 'Borderline Fit'
  | 'Estimated from Usual Size';

export interface MeasurementComparisonItem {
  metricLabel: string;
  customerValueDisplay: string;
  chartRangeDisplay: string;
  note?: string;
}

export interface FitRecommendationResult {
  status: 'recommended' | 'insufficient_data';
  recommendedSize: string | null;
  alternativeSize?: string | null;
  recommendedSizeInStock?: boolean;
  explanation: string;
  fitPreferenceLabel?: string;
  confidence?: FitConfidenceLevel;
  comparisons: MeasurementComparisonItem[];
  productFitNote?: string;
  insufficientDataReason?: string;
}
