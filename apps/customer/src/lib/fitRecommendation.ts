import type { Product } from '@/types/catalog';
import type {
  FitConfidenceLevel,
  FitPriority,
  FitQuestionnaireInput,
  FitRecommendationResult,
  FitType,
  MeasurementComparisonItem,
  MeasurementUnit,
  ProductFitProfile,
  SizeMeasurementRow,
  SizingCategory,
} from '@/types/sizing';

export const INSUFFICIENT_SIZING_MESSAGE =
  "We don't have enough sizing information to make a reliable recommendation. Please use the size chart or select your usual size.";

const LETTER_ORDER = ['XXS', 'XS', 'S', 'M', 'L', 'XL', 'XXL', 'XXXL'] as const;
const NUMERIC_WAIST_ORDER = ['28', '30', '32', '34', '36', '38', '40', '42'] as const;
const FOOTWEAR_ORDER = ['6', '7', '8', '9', '10', '11', '12'] as const;

export function cmToInches(cm: number): number {
  return Number((cm / 2.54).toFixed(1));
}

export function inchesToCm(inches: number): number {
  return Number((inches * 2.54).toFixed(1));
}

export function toCanonicalCm(value: number, unit: MeasurementUnit): number {
  return unit === 'in' ? inchesToCm(value) : value;
}

export function formatMeasurementValue(cm: number, unit: MeasurementUnit): string {
  if (unit === 'in') {
    return `${cmToInches(cm)} in`;
  }
  return `${Number(cm.toFixed(1))} cm`;
}

export function formatMeasurementRange(
  minCm: number,
  maxCm: number,
  unit: MeasurementUnit
): string {
  if (unit === 'in') {
    return `${cmToInches(minCm)}–${cmToInches(maxCm)} in`;
  }
  return `${Math.round(minCm)}–${Math.round(maxCm)} cm`;
}

export function inferSizingCategory(product: Pick<Product, 'category' | 'slug' | 'title' | 'available_sizes'>): SizingCategory {
  if (product.category === 'trousers') {
    return 'trousers';
  }
  if (product.category === 'accessories') {
    const slugTitle = `${product.slug} ${product.title}`.toLowerCase();
    const isFootwearBySizes = product.available_sizes.some((sz) =>
      (FOOTWEAR_ORDER as readonly string[]).includes(sz)
    );
    if (
      isFootwearBySizes ||
      /derby|boot|shoe|sneaker|loafer|footwear/.test(slugTitle)
    ) {
      return 'footwear';
    }
    return 'non_sized';
  }
  return 'tops_outerwear';
}

export interface ResolvedProductFitProfile {
  sizingCategory: SizingCategory;
  fitType?: FitType;
  fitLabel?: string;
  fitGuidance?: string;
  defaultUnit: MeasurementUnit;
  supportsHip: boolean;
  supportsInseam: boolean;
  sizeChart: SizeMeasurementRow[];
  hasSufficientData: boolean;
}

export function resolveProductFitProfile(product: Product): ResolvedProductFitProfile {
  const profile: ProductFitProfile | undefined = product.fit_profile;
  const sizingCategory = profile?.sizingCategory ?? inferSizingCategory(product);
  const allowedSet = new Set<string>(product.available_sizes ?? []);

  const usableRows = (profile?.sizeChart ?? []).filter(
    (row) => allowedSet.size === 0 || allowedSet.has(row.size)
  );

  const hasSufficientData =
    sizingCategory !== 'non_sized' &&
    allowedSet.size > 0 &&
    usableRows.length > 0 &&
    hasRequiredCategoryColumns(sizingCategory, usableRows);

  return {
    sizingCategory,
    fitType: profile?.fitType,
    fitLabel: profile?.fitLabel,
    fitGuidance: profile?.fitGuidance,
    defaultUnit: profile?.defaultUnit ?? 'cm',
    supportsHip:
      Boolean(profile?.supportsHip) ||
      usableRows.some((r) => typeof r.hipMinCm === 'number' && typeof r.hipMaxCm === 'number'),
    supportsInseam:
      Boolean(profile?.supportsInseam) ||
      usableRows.some((r) => typeof r.inseamCm === 'number'),
    sizeChart: usableRows,
    hasSufficientData,
  };
}

function hasRequiredCategoryColumns(
  category: SizingCategory,
  rows: SizeMeasurementRow[]
): boolean {
  if (category === 'tops_outerwear') {
    return rows.some(
      (r) => typeof r.chestMinCm === 'number' && typeof r.chestMaxCm === 'number'
    );
  }
  if (category === 'trousers') {
    return rows.some(
      (r) => typeof r.waistMinCm === 'number' && typeof r.waistMaxCm === 'number'
    );
  }
  if (category === 'footwear') {
    return rows.some((r) => typeof r.footLengthCm === 'number');
  }
  return false;
}

export function validateFitMeasurements(
  category: SizingCategory,
  input: FitQuestionnaireInput
): Record<string, string> {
  const errors: Record<string, string> = {};
  const checkBound = (
    key: string,
    raw: number | undefined,
    minCm: number,
    maxCm: number,
    label: string
  ) => {
    if (raw === undefined) return;
    if (!Number.isFinite(raw) || raw <= 0) {
      errors[key] = `Enter a valid positive ${label}.`;
      return;
    }
    const cm = toCanonicalCm(raw, input.unit);
    if (cm < minCm || cm > maxCm) {
      const minDisp = formatMeasurementValue(minCm, input.unit);
      const maxDisp = formatMeasurementValue(maxCm, input.unit);
      errors[key] = `${label} should be between ${minDisp} and ${maxDisp}.`;
    }
  };

  if (category === 'tops_outerwear') {
    checkBound('chest', input.chest, 65, 165, 'chest measurement');
    checkBound('height', input.height, 130, 225, 'height');
  } else if (category === 'trousers') {
    checkBound('waist', input.waist, 55, 145, 'waist measurement');
    checkBound('hip', input.hip, 70, 160, 'hip measurement');
  } else if (category === 'footwear') {
    checkBound('footLength', input.footLength, 20, 34, 'foot length');
  }

  return errors;
}

function getSizeRank(size: string, category: SizingCategory): number {
  const clean = size.trim().toUpperCase();
  if (category === 'footwear') {
    const idx = (FOOTWEAR_ORDER as readonly string[]).indexOf(clean);
    if (idx >= 0) return idx;
  }
  const numIdx = (NUMERIC_WAIST_ORDER as readonly string[]).indexOf(clean);
  if (numIdx >= 0) return numIdx;
  const letterIdx = (LETTER_ORDER as readonly string[]).indexOf(clean);
  if (letterIdx >= 0) return letterIdx;
  const parsed = Number(clean);
  return Number.isFinite(parsed) ? parsed : -1;
}

function isVariantInStock(product: Product, size: string): boolean {
  const matching = product.variants.filter((v) => v.size === size);
  if (matching.length === 0) return true;
  return matching.some((v) => v.stock_qty > 0);
}

function findNearestInStockRow(
  rows: SizeMeasurementRow[],
  targetIdx: number,
  product: Product
): SizeMeasurementRow | null {
  let bestRow: SizeMeasurementRow | null = null;
  let bestDist = Infinity;
  for (let idx = 0; idx < rows.length; idx += 1) {
    const row = rows[idx];
    if (!isVariantInStock(product, row.size)) continue;
    const dist = Math.abs(idx - targetIdx);
    if (dist < bestDist) {
      bestRow = row;
      bestDist = dist;
    }
  }
  return bestRow;
}

function fitTypeOffsetCm(fitType?: FitType): number {
  switch (fitType) {
    case 'runs_small':
      return 3.0;
    case 'slim':
      return 1.5;
    case 'runs_large':
      return -2.5;
    case 'oversized':
      return -1.5;
    default:
      return 0;
  }
}

function preferenceOffsetCm(pref?: string, priority?: FitPriority): number {
  let delta = 0;
  if (pref === 'slim') delta -= 1.8;
  if (pref === 'oversized' || pref === 'relaxed') delta += 2.6;
  if (priority === 'closer') delta -= 1.0;
  if (priority === 'room') delta += 1.6;
  return delta;
}

function formatFitPreferenceHuman(pref?: string): string {
  switch (pref) {
    case 'slim':
      return 'slim / close fit';
    case 'oversized':
      return 'relaxed / oversized fit';
    case 'relaxed':
      return 'relaxed fit';
    case 'snug':
      return 'snug fit';
    case 'comfortable':
      return 'comfortable toe-room fit';
    default:
      return 'regular fit';
  }
}

function classifyDistanceConfidence(diffCm: number): FitConfidenceLevel {
  if (diffCm <= 1.6) return 'High Match';
  if (diffCm <= 3.6) return 'Good Match';
  return 'Borderline Fit';
}

function scoreByUsualSize(
  rows: SizeMeasurementRow[],
  category: SizingCategory,
  usualSize: string,
  fitPref?: string,
  priority?: FitPriority,
  fitType?: FitType
): { row: SizeMeasurementRow; rowIdx: number; altRow: SizeMeasurementRow | null } | null {
  const rank = getSizeRank(usualSize, category);
  if (rank < 0) return null;

  let shift = 0;
  if (fitType === 'runs_small') shift += 1;
  if (fitType === 'runs_large') shift -= 1;

  if (fitPref === 'oversized' || fitPref === 'relaxed' || fitPref === 'comfortable') {
    if (priority === 'room' || fitPref === 'oversized') {
      if (fitType !== 'oversized' && fitType !== 'relaxed') shift += 1;
    }
  } else if (fitPref === 'slim' || fitPref === 'snug') {
    if (fitType === 'oversized' || fitType === 'runs_large') shift -= 1;
    else if (priority === 'closer' && fitType !== 'slim') shift -= 0.5;
  }

  const targetRank = rank + shift;
  let bestIdx = 0;
  let bestDiff = Infinity;
  rows.forEach((row, idx) => {
    const r = getSizeRank(row.size, category);
    const diff = Math.abs(r - targetRank);
    if (diff < bestDiff) {
      bestDiff = diff;
      bestIdx = idx;
    }
  });

  const altIdx = shift >= 0 ? Math.min(rows.length - 1, bestIdx + 1) : Math.max(0, bestIdx - 1);
  return {
    row: rows[bestIdx],
    rowIdx: bestIdx,
    altRow: altIdx !== bestIdx ? rows[altIdx] : null,
  };
}

function recommendTopsOuterwear(
  product: Product,
  resolved: ResolvedProductFitProfile,
  input: FitQuestionnaireInput
): FitRecommendationResult {
  const rows = resolved.sizeChart.filter(
    (r) => typeof r.chestMinCm === 'number' && typeof r.chestMaxCm === 'number'
  );
  if (rows.length === 0) {
    return {
      status: 'insufficient_data',
      recommendedSize: null,
      explanation: INSUFFICIENT_SIZING_MESSAGE,
      comparisons: [],
      insufficientDataReason: 'No chest measurement ranges are configured for this garment.',
    };
  }

  const prefLabel = formatFitPreferenceHuman(input.fitPreference);

  if (typeof input.chest === 'number' && Number.isFinite(input.chest) && input.chest > 0) {
    const chestCm = toCanonicalCm(input.chest, input.unit);
    const heightCm =
      typeof input.height === 'number' && Number.isFinite(input.height) && input.height > 0
        ? toCanonicalCm(input.height, input.unit)
        : undefined;

    const targetChestCm =
      chestCm +
      preferenceOffsetCm(input.fitPreference, input.priority) +
      fitTypeOffsetCm(resolved.fitType);

    const scored = rows.map((row, idx) => {
      const min = row.chestMinCm!;
      const max = row.chestMaxCm!;
      const mid = (min + max) / 2;
      let penalty = Math.abs(targetChestCm - mid);
      // Penalize sizing too tight slightly heavier than sizing comfortably up
      if (targetChestCm > max) penalty += (targetChestCm - max) * 1.4;
      if (targetChestCm < min) penalty += (min - targetChestCm) * 0.9;
      if (heightCm && heightCm >= 184 && typeof row.lengthCm === 'number' && row.lengthCm < 70) {
        penalty += 0.8;
      }
      return { row, idx, penalty, distToMid: Math.abs(targetChestCm - mid) };
    });

    scored.sort((a, b) => a.penalty - b.penalty);
    const winner = scored[0];
    const runnerUp = scored[1] ?? null;

    const inStock = isVariantInStock(product, winner.row.size);
    const stockAlt = !inStock ? findNearestInStockRow(rows, winner.idx, product) : null;
    const altSize = stockAlt?.size ?? (runnerUp && runnerUp.penalty - winner.penalty <= 2.2 ? runnerUp.row.size : null);

    const comparisons: MeasurementComparisonItem[] = [
      {
        metricLabel: 'Body Chest',
        customerValueDisplay: formatMeasurementValue(chestCm, input.unit),
        chartRangeDisplay: formatMeasurementRange(winner.row.chestMinCm!, winner.row.chestMaxCm!, input.unit),
        note:
          typeof winner.row.garmentChestCm === 'number'
            ? `Garment chest: ${formatMeasurementValue(winner.row.garmentChestCm, input.unit)}`
            : undefined,
      },
    ];
    if (heightCm && typeof winner.row.lengthCm === 'number') {
      comparisons.push({
        metricLabel: 'Garment Length vs Height',
        customerValueDisplay: formatMeasurementValue(heightCm, input.unit),
        chartRangeDisplay: formatMeasurementValue(winner.row.lengthCm, input.unit),
      });
    }

    const fitNoteText = resolved.fitLabel ? ` (${resolved.fitLabel})` : '';
    const stockNote = !inStock
      ? ` Size ${winner.row.size} is currently out of stock; ${stockAlt ? `closest in-stock alternative is ${stockAlt.size}` : 'check other colors or sizes'}.`
      : '';

    return {
      status: 'recommended',
      recommendedSize: winner.row.size,
      alternativeSize: altSize,
      recommendedSizeInStock: inStock,
      fitPreferenceLabel: prefLabel,
      confidence: classifyDistanceConfidence(winner.distToMid),
      explanation: `Based on your measurements and preferred ${prefLabel}, ${winner.row.size} is the closest match for this silhouette${fitNoteText}.${stockNote}`,
      comparisons,
      productFitNote: resolved.fitGuidance,
    };
  }

  if (input.usualSize) {
    const matched = scoreByUsualSize(
      rows,
      'tops_outerwear',
      input.usualSize,
      input.fitPreference,
      input.priority,
      resolved.fitType
    );
    if (matched) {
      const inStock = isVariantInStock(product, matched.row.size);
      const stockAlt = !inStock ? findNearestInStockRow(rows, matched.rowIdx, product) : null;
      return {
        status: 'recommended',
        recommendedSize: matched.row.size,
        alternativeSize: stockAlt?.size ?? matched.altRow?.size ?? null,
        recommendedSizeInStock: inStock,
        fitPreferenceLabel: prefLabel,
        confidence: 'Estimated from Usual Size',
        explanation: `Based on your usual size ${input.usualSize} and preferred ${prefLabel}${resolved.fitLabel ? ` paired with this garment's ${resolved.fitLabel}` : ''}, ${matched.row.size} is the closest match. Add your chest measurement for greater precision.`,
        comparisons: [
          {
            metricLabel: 'Chart Chest Range',
            customerValueDisplay: `Usual ${input.usualSize}`,
            chartRangeDisplay: formatMeasurementRange(
              matched.row.chestMinCm!,
              matched.row.chestMaxCm!,
              input.unit
            ),
          },
        ],
        productFitNote: resolved.fitGuidance,
      };
    }
  }

  return {
    status: 'insufficient_data',
    recommendedSize: null,
    explanation: INSUFFICIENT_SIZING_MESSAGE,
    comparisons: [],
    insufficientDataReason: 'Provide either a chest measurement or select your usual size.',
  };
}

function recommendTrousers(
  product: Product,
  resolved: ResolvedProductFitProfile,
  input: FitQuestionnaireInput
): FitRecommendationResult {
  const rows = resolved.sizeChart.filter(
    (r) => typeof r.waistMinCm === 'number' && typeof r.waistMaxCm === 'number'
  );
  if (rows.length === 0) {
    return {
      status: 'insufficient_data',
      recommendedSize: null,
      explanation: INSUFFICIENT_SIZING_MESSAGE,
      comparisons: [],
      insufficientDataReason: 'No waist measurements are configured for these trousers.',
    };
  }

  const prefLabel = formatFitPreferenceHuman(input.fitPreference);

  if (typeof input.waist === 'number' && Number.isFinite(input.waist) && input.waist > 0) {
    const waistCm = toCanonicalCm(input.waist, input.unit);
    const hipCm =
      typeof input.hip === 'number' && Number.isFinite(input.hip) && input.hip > 0
        ? toCanonicalCm(input.hip, input.unit)
        : undefined;

    const targetWaistCm =
      waistCm +
      preferenceOffsetCm(input.fitPreference, input.priority) * 0.75 +
      fitTypeOffsetCm(resolved.fitType) * 0.6;

    const scored = rows.map((row, idx) => {
      const wMin = row.waistMinCm!;
      const wMax = row.waistMaxCm!;
      const wMid = (wMin + wMax) / 2;
      let penalty = Math.abs(targetWaistCm - wMid);
      if (targetWaistCm > wMax) penalty += (targetWaistCm - wMax) * 2.2;
      if (targetWaistCm < wMin) penalty += (wMin - targetWaistCm) * 1.1;

      if (hipCm && typeof row.hipMinCm === 'number' && typeof row.hipMaxCm === 'number') {
        const hMid = (row.hipMinCm + row.hipMaxCm) / 2;
        if (hipCm > row.hipMaxCm) penalty += (hipCm - row.hipMaxCm) * 1.6;
        else penalty += Math.abs(hipCm - hMid) * 0.3;
      }

      return { row, idx, penalty, distToMid: Math.abs(targetWaistCm - wMid) };
    });

    scored.sort((a, b) => a.penalty - b.penalty);
    const winner = scored[0];
    const runnerUp = scored[1] ?? null;
    const inStock = isVariantInStock(product, winner.row.size);
    const stockAlt = !inStock ? findNearestInStockRow(rows, winner.idx, product) : null;

    const comparisons: MeasurementComparisonItem[] = [
      {
        metricLabel: 'Waist',
        customerValueDisplay: formatMeasurementValue(waistCm, input.unit),
        chartRangeDisplay: formatMeasurementRange(winner.row.waistMinCm!, winner.row.waistMaxCm!, input.unit),
      },
    ];
    if (hipCm && typeof winner.row.hipMinCm === 'number' && typeof winner.row.hipMaxCm === 'number') {
      comparisons.push({
        metricLabel: 'Hip',
        customerValueDisplay: formatMeasurementValue(hipCm, input.unit),
        chartRangeDisplay: formatMeasurementRange(winner.row.hipMinCm, winner.row.hipMaxCm, input.unit),
      });
    }
    if (typeof winner.row.inseamCm === 'number') {
      const lengthNote =
        input.preferredLength === 'tall' && winner.row.inseamCm < 78
          ? 'May sit slightly cropped on taller frames'
          : input.preferredLength === 'cropped' && winner.row.inseamCm > 77
            ? 'Full-length hem; consider minor tailoring'
            : undefined;
      comparisons.push({
        metricLabel: 'Inseam Length',
        customerValueDisplay:
          input.preferredLength
            ? `${input.preferredLength.charAt(0).toUpperCase()}${input.preferredLength.slice(1)} preference`
            : 'Standard',
        chartRangeDisplay: formatMeasurementValue(winner.row.inseamCm, input.unit),
        note: lengthNote,
      });
    }

    return {
      status: 'recommended',
      recommendedSize: winner.row.size,
      alternativeSize:
        stockAlt?.size ?? (runnerUp && runnerUp.penalty - winner.penalty <= 2.0 ? runnerUp.row.size : null),
      recommendedSizeInStock: inStock,
      fitPreferenceLabel: prefLabel,
      confidence: classifyDistanceConfidence(winner.distToMid),
      explanation: `Based on your waist measurements and preferred ${prefLabel}, size ${winner.row.size} provides the closest trouser fit.${!inStock ? ` Note: size ${winner.row.size} is currently out of stock.` : ''}`,
      comparisons,
      productFitNote: resolved.fitGuidance,
    };
  }

  if (input.usualSize) {
    const matched = scoreByUsualSize(
      rows,
      'trousers',
      input.usualSize,
      input.fitPreference,
      input.priority,
      resolved.fitType
    );
    if (matched) {
      const inStock = isVariantInStock(product, matched.row.size);
      const stockAlt = !inStock ? findNearestInStockRow(rows, matched.rowIdx, product) : null;
      return {
        status: 'recommended',
        recommendedSize: matched.row.size,
        alternativeSize: stockAlt?.size ?? matched.altRow?.size ?? null,
        recommendedSizeInStock: inStock,
        fitPreferenceLabel: prefLabel,
        confidence: 'Estimated from Usual Size',
        explanation: `Based on your usual trouser size ${input.usualSize} and preferred ${prefLabel}, ${matched.row.size} is the closest match. Enter your waist measurement for higher precision.`,
        comparisons: [
          {
            metricLabel: 'Chart Waist Range',
            customerValueDisplay: `Usual ${input.usualSize}`,
            chartRangeDisplay: formatMeasurementRange(
              matched.row.waistMinCm!,
              matched.row.waistMaxCm!,
              input.unit
            ),
          },
        ],
        productFitNote: resolved.fitGuidance,
      };
    }
  }

  return {
    status: 'insufficient_data',
    recommendedSize: null,
    explanation: INSUFFICIENT_SIZING_MESSAGE,
    comparisons: [],
    insufficientDataReason: 'Enter your waist measurement or select your usual trouser size.',
  };
}

function recommendFootwear(
  product: Product,
  resolved: ResolvedProductFitProfile,
  input: FitQuestionnaireInput
): FitRecommendationResult {
  const rows = resolved.sizeChart.filter((r) => typeof r.footLengthCm === 'number');
  if (rows.length === 0) {
    return {
      status: 'insufficient_data',
      recommendedSize: null,
      explanation: INSUFFICIENT_SIZING_MESSAGE,
      comparisons: [],
      insufficientDataReason: 'Foot length chart data is unavailable for this footwear item.',
    };
  }

  const prefLabel = formatFitPreferenceHuman(input.fitPreference);

  if (typeof input.footLength === 'number' && Number.isFinite(input.footLength) && input.footLength > 0) {
    const footCm = toCanonicalCm(input.footLength, input.unit);
    // Footwear needs a slight toe clearance: comfortable adds more breathing room than snug
    const allowanceCm = input.fitPreference === 'snug' ? 0.3 : 0.65;
    const cutAdj = resolved.fitType === 'runs_small' ? 0.5 : resolved.fitType === 'runs_large' ? -0.4 : 0;
    const targetFootCm = footCm + allowanceCm + cutAdj;

    const scored = rows.map((row, idx) => {
      const chartCm = row.footLengthCm!;
      let penalty = Math.abs(chartCm - targetFootCm);
      // Never squeeze foot shorter than actual heel-to-toe measurement
      if (chartCm < footCm + 0.15) penalty += (footCm + 0.15 - chartCm) * 4.0;
      return { row, idx, penalty, diffCm: Math.abs(chartCm - targetFootCm) };
    });

    scored.sort((a, b) => a.penalty - b.penalty);
    const winner = scored[0];
    const runnerUp = scored[1] ?? null;
    const inStock = isVariantInStock(product, winner.row.size);
    const stockAlt = !inStock ? findNearestInStockRow(rows, winner.idx, product) : null;

    const confidence: FitConfidenceLevel =
      winner.diffCm <= 0.45 ? 'High Match' : winner.diffCm <= 0.9 ? 'Good Match' : 'Borderline Fit';

    return {
      status: 'recommended',
      recommendedSize: winner.row.size,
      alternativeSize:
        stockAlt?.size ?? (runnerUp && runnerUp.penalty - winner.penalty <= 0.6 ? runnerUp.row.size : null),
      recommendedSizeInStock: inStock,
      fitPreferenceLabel: prefLabel,
      confidence,
      explanation: `Based on your heel-to-toe foot length and preferred ${prefLabel}, UK/IN ${winner.row.size}${winner.row.euEquivalent ? ` (EU ${winner.row.euEquivalent})` : ''} offers the closest footwear fit.`,
      comparisons: [
        {
          metricLabel: 'Foot Length vs Last Length',
          customerValueDisplay: formatMeasurementValue(footCm, input.unit),
          chartRangeDisplay: `${formatMeasurementValue(winner.row.footLengthCm!, input.unit)}${winner.row.euEquivalent ? ` · EU ${winner.row.euEquivalent}` : ''}`,
        },
      ],
      productFitNote: resolved.fitGuidance,
    };
  }

  if (input.usualSize) {
    const matched = scoreByUsualSize(
      rows,
      'footwear',
      input.usualSize,
      input.fitPreference,
      input.priority,
      resolved.fitType
    );
    if (matched) {
      const inStock = isVariantInStock(product, matched.row.size);
      const stockAlt = !inStock ? findNearestInStockRow(rows, matched.rowIdx, product) : null;
      return {
        status: 'recommended',
        recommendedSize: matched.row.size,
        alternativeSize: stockAlt?.size ?? matched.altRow?.size ?? null,
        recommendedSizeInStock: inStock,
        fitPreferenceLabel: prefLabel,
        confidence: 'Estimated from Usual Size',
        explanation: `Based on your usual UK/IN size ${input.usualSize} and ${prefLabel}, size ${matched.row.size} is recommended. Measure your foot length for pinpoint precision.`,
        comparisons: [
          {
            metricLabel: 'Footbed Length',
            customerValueDisplay: `Usual UK/IN ${input.usualSize}`,
            chartRangeDisplay: `${formatMeasurementValue(matched.row.footLengthCm!, input.unit)}${matched.row.euEquivalent ? ` · EU ${matched.row.euEquivalent}` : ''}`,
          },
        ],
        productFitNote: resolved.fitGuidance,
      };
    }
  }

  return {
    status: 'insufficient_data',
    recommendedSize: null,
    explanation: INSUFFICIENT_SIZING_MESSAGE,
    comparisons: [],
    insufficientDataReason: 'Enter your foot length or select your usual shoe size.',
  };
}

export function recommendSizeForProduct(
  product: Product,
  input: FitQuestionnaireInput
): FitRecommendationResult {
  const resolved = resolveProductFitProfile(product);
  if (!resolved.hasSufficientData) {
    return {
      status: 'insufficient_data',
      recommendedSize: null,
      explanation: INSUFFICIENT_SIZING_MESSAGE,
      comparisons: [],
      insufficientDataReason:
        resolved.sizingCategory === 'non_sized'
          ? 'This accessory does not use garment or footwear body measurements.'
          : 'No verified product-specific size chart is available for this item.',
    };
  }

  const validationErrors = validateFitMeasurements(resolved.sizingCategory, input);
  if (Object.keys(validationErrors).length > 0) {
    return {
      status: 'insufficient_data',
      recommendedSize: null,
      explanation: INSUFFICIENT_SIZING_MESSAGE,
      comparisons: [],
      insufficientDataReason: Object.values(validationErrors)[0],
    };
  }

  if (resolved.sizingCategory === 'trousers') {
    return recommendTrousers(product, resolved, input);
  }
  if (resolved.sizingCategory === 'footwear') {
    return recommendFootwear(product, resolved, input);
  }
  return recommendTopsOuterwear(product, resolved, input);
}
