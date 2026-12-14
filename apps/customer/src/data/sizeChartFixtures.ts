import type { GarmentSize } from '@/types/catalog';
import type { ProductFitProfile, SizeMeasurementRow } from '@/types/sizing';

const TAILORED_BLAZER_ROWS: SizeMeasurementRow[] = [
  { size: 'S', chestMinCm: 91, chestMaxCm: 96, garmentChestCm: 104, shoulderCm: 45, lengthCm: 73 },
  { size: 'M', chestMinCm: 97, chestMaxCm: 102, garmentChestCm: 110, shoulderCm: 46.5, lengthCm: 75 },
  { size: 'L', chestMinCm: 103, chestMaxCm: 108, garmentChestCm: 116, shoulderCm: 48, lengthCm: 77 },
  { size: 'XL', chestMinCm: 109, chestMaxCm: 115, garmentChestCm: 122, shoulderCm: 50, lengthCm: 79 },
];

const OUTERWEAR_TRENCH_ROWS: SizeMeasurementRow[] = [
  { size: 'S', chestMinCm: 90, chestMaxCm: 95, garmentChestCm: 112, shoulderCm: 47, lengthCm: 106 },
  { size: 'M', chestMinCm: 96, chestMaxCm: 101, garmentChestCm: 118, shoulderCm: 49, lengthCm: 109 },
  { size: 'L', chestMinCm: 102, chestMaxCm: 107, garmentChestCm: 124, shoulderCm: 51, lengthCm: 112 },
  { size: 'XL', chestMinCm: 108, chestMaxCm: 114, garmentChestCm: 130, shoulderCm: 53, lengthCm: 114 },
  { size: 'XXL', chestMinCm: 115, chestMaxCm: 121, garmentChestCm: 136, shoulderCm: 55, lengthCm: 116 },
];

const OVERSIZED_STREETWEAR_ROWS: SizeMeasurementRow[] = [
  { size: 'XXS', chestMinCm: 80, chestMaxCm: 85, garmentChestCm: 104, shoulderCm: 48, lengthCm: 64 },
  { size: 'XS', chestMinCm: 86, chestMaxCm: 91, garmentChestCm: 110, shoulderCm: 50, lengthCm: 66 },
  { size: 'S', chestMinCm: 92, chestMaxCm: 97, garmentChestCm: 116, shoulderCm: 52, lengthCm: 68 },
  { size: 'M', chestMinCm: 98, chestMaxCm: 103, garmentChestCm: 122, shoulderCm: 54, lengthCm: 70 },
  { size: 'L', chestMinCm: 104, chestMaxCm: 109, garmentChestCm: 128, shoulderCm: 56, lengthCm: 72 },
  { size: 'XL', chestMinCm: 110, chestMaxCm: 116, garmentChestCm: 134, shoulderCm: 58, lengthCm: 74 },
  { size: 'XXL', chestMinCm: 117, chestMaxCm: 123, garmentChestCm: 140, shoulderCm: 60, lengthCm: 76 },
  { size: 'XXXL', chestMinCm: 124, chestMaxCm: 130, garmentChestCm: 146, shoulderCm: 62, lengthCm: 78 },
];

const DRESS_ARCHITECTURAL_ROWS: SizeMeasurementRow[] = [
  { size: 'XS', chestMinCm: 80, chestMaxCm: 84, garmentChestCm: 88, shoulderCm: 37, lengthCm: 122 },
  { size: 'S', chestMinCm: 85, chestMaxCm: 89, garmentChestCm: 93, shoulderCm: 38.5, lengthCm: 124 },
  { size: 'M', chestMinCm: 90, chestMaxCm: 95, garmentChestCm: 98, shoulderCm: 40, lengthCm: 126 },
  { size: 'L', chestMinCm: 96, chestMaxCm: 102, garmentChestCm: 104, shoulderCm: 41.5, lengthCm: 128 },
];

const KNITWEAR_MERINO_ROWS: SizeMeasurementRow[] = [
  { size: 'XXS', chestMinCm: 81, chestMaxCm: 85, garmentChestCm: 92, shoulderCm: 41, lengthCm: 63 },
  { size: 'XS', chestMinCm: 86, chestMaxCm: 90, garmentChestCm: 96, shoulderCm: 42.5, lengthCm: 65 },
  { size: 'S', chestMinCm: 91, chestMaxCm: 96, garmentChestCm: 102, shoulderCm: 44, lengthCm: 67 },
  { size: 'M', chestMinCm: 97, chestMaxCm: 102, garmentChestCm: 108, shoulderCm: 45.5, lengthCm: 69 },
  { size: 'L', chestMinCm: 103, chestMaxCm: 108, garmentChestCm: 114, shoulderCm: 47, lengthCm: 71 },
  { size: 'XL', chestMinCm: 109, chestMaxCm: 114, garmentChestCm: 120, shoulderCm: 49, lengthCm: 73 },
  { size: 'XXL', chestMinCm: 115, chestMaxCm: 121, garmentChestCm: 126, shoulderCm: 51, lengthCm: 75 },
  { size: 'XXXL', chestMinCm: 122, chestMaxCm: 128, garmentChestCm: 132, shoulderCm: 53, lengthCm: 76 },
];

const LETTER_TROUSERS_ROWS: SizeMeasurementRow[] = [
  { size: 'XS', waistMinCm: 71, waistMaxCm: 75, hipMinCm: 88, hipMaxCm: 93, inseamCm: 75 },
  { size: 'S', waistMinCm: 76, waistMaxCm: 80, hipMinCm: 94, hipMaxCm: 98, inseamCm: 76 },
  { size: 'M', waistMinCm: 81, waistMaxCm: 85, hipMinCm: 99, hipMaxCm: 103, inseamCm: 78 },
  { size: 'L', waistMinCm: 86, waistMaxCm: 91, hipMinCm: 104, hipMaxCm: 109, inseamCm: 79 },
  { size: 'XL', waistMinCm: 92, waistMaxCm: 97, hipMinCm: 110, hipMaxCm: 115, inseamCm: 80 },
];

export const NUMERIC_TROUSER_SIZES: GarmentSize[] = [
  '28',
  '30',
  '32',
  '34',
  '36',
  '38',
  '40',
  '42',
];

const NUMERIC_TROUSERS_ROWS: SizeMeasurementRow[] = [
  { size: '28', waistMinCm: 70, waistMaxCm: 73, hipMinCm: 87, hipMaxCm: 91, inseamCm: 75 },
  { size: '30', waistMinCm: 74, waistMaxCm: 78, hipMinCm: 92, hipMaxCm: 96, inseamCm: 76 },
  { size: '32', waistMinCm: 79, waistMaxCm: 83, hipMinCm: 97, hipMaxCm: 101, inseamCm: 77 },
  { size: '34', waistMinCm: 84, waistMaxCm: 88, hipMinCm: 102, hipMaxCm: 106, inseamCm: 78 },
  { size: '36', waistMinCm: 89, waistMaxCm: 94, hipMinCm: 107, hipMaxCm: 112, inseamCm: 79 },
  { size: '38', waistMinCm: 95, waistMaxCm: 99, hipMinCm: 113, hipMaxCm: 117, inseamCm: 80 },
  { size: '40', waistMinCm: 100, waistMaxCm: 104, hipMinCm: 118, hipMaxCm: 122, inseamCm: 80 },
  { size: '42', waistMinCm: 105, waistMaxCm: 110, hipMinCm: 123, hipMaxCm: 128, inseamCm: 81 },
];

export const FOOTWEAR_SIZES: GarmentSize[] = ['6', '7', '8', '9', '10', '11', '12'];

const FOOTWEAR_DERBY_ROWS: SizeMeasurementRow[] = [
  { size: '6', footLengthCm: 25.0, euEquivalent: '40' },
  { size: '7', footLengthCm: 25.8, euEquivalent: '41' },
  { size: '8', footLengthCm: 26.7, euEquivalent: '42' },
  { size: '9', footLengthCm: 27.5, euEquivalent: '43' },
  { size: '10', footLengthCm: 28.4, euEquivalent: '44' },
  { size: '11', footLengthCm: 29.2, euEquivalent: '45' },
  { size: '12', footLengthCm: 30.0, euEquivalent: '46' },
];

/**
 * Genuine product-specific fit profiles keyed to each VIDEYA catalog silhouette.
 * API products without a returned `fit_profile` do not fall back to generic charts.
 */
export const FIT_PROFILES_BY_PRODUCT_ID: Record<string, ProductFitProfile> = {
  'prod-vdy-01': {
    sizingCategory: 'tops_outerwear',
    fitType: 'tailored',
    fitLabel: 'Architectural Tailored Fit',
    fitGuidance:
      'True to tailored chest sizing with structured canvas shoulders and room for fine-gauge knit layering.',
    defaultUnit: 'cm',
    sizeChart: TAILORED_BLAZER_ROWS,
  },
  'prod-vdy-02': {
    sizingCategory: 'tops_outerwear',
    fitType: 'regular',
    fitLabel: 'Overcoat Layering Fit',
    fitGuidance:
      'Engineered to wear cleanly over suiting or heavy knitwear. Take your usual size for intended coat drape.',
    defaultUnit: 'cm',
    sizeChart: OUTERWEAR_TRENCH_ROWS,
  },
  'prod-vdy-03': {
    sizingCategory: 'trousers',
    fitType: 'relaxed',
    fitLabel: 'Wide Tapered Double-Pleat',
    fitGuidance:
      'Mid-rise tailored waist with concealed drawcord flexibility and generous upper-thigh pleat ease.',
    defaultUnit: 'cm',
    supportsHip: true,
    supportsInseam: true,
    sizeChart: LETTER_TROUSERS_ROWS,
  },
  'prod-vdy-04': {
    sizingCategory: 'tops_outerwear',
    fitType: 'oversized',
    fitLabel: 'Box-Cut Cropped Fit',
    fitGuidance:
      'Cut intentionally boxy across the chest and shoulder. Size down only if you prefer a closer overshirt profile.',
    defaultUnit: 'cm',
    sizeChart: OVERSIZED_STREETWEAR_ROWS.filter((r) => r.size !== 'XXS'),
  },
  'prod-vdy-05': {
    sizingCategory: 'tops_outerwear',
    fitType: 'slim',
    fitLabel: 'Structured Column Cut',
    fitGuidance:
      'Clean straight column silhouette in structured double-faced crepe. Consider sizing up if between chest sizes.',
    defaultUnit: 'cm',
    sizeChart: DRESS_ARCHITECTURAL_ROWS,
  },
  'prod-vdy-06': {
    sizingCategory: 'tops_outerwear',
    fitType: 'regular',
    fitLabel: 'Second-Skin Regular Knit',
    fitGuidance:
      '12-gauge Australian merino offers natural rib recovery with a clean close-to-regular torso drape.',
    defaultUnit: 'cm',
    sizeChart: KNITWEAR_MERINO_ROWS.filter((r) => ['S', 'M', 'L', 'XL'].includes(r.size)),
  },
  'prod-vdy-07': {
    sizingCategory: 'tops_outerwear',
    fitType: 'oversized',
    fitLabel: 'Dropped-Shoulder Relaxed Fit',
    fitGuidance:
      '520GSM heavy interlock holds a structured oversized volume. Take your usual size for the signature studio silhouette.',
    defaultUnit: 'cm',
    sizeChart: OVERSIZED_STREETWEAR_ROWS,
  },
  'prod-vdy-08': {
    sizingCategory: 'trousers',
    fitType: 'regular',
    fitLabel: 'Articulated Utility Straight Fit',
    fitGuidance:
      'True-to-waist numeric tailoring with articulated knee darts. Choose your exact measured waist size (28–42).',
    defaultUnit: 'in',
    supportsHip: true,
    supportsInseam: true,
    sizeChart: NUMERIC_TROUSERS_ROWS,
  },
  'prod-vdy-09': {
    sizingCategory: 'tops_outerwear',
    fitType: 'regular',
    fitLabel: 'Adjustable Wrap Fit',
    fitGuidance:
      'Asymmetric internal tie provides ~3 cm waist adjustability while staying true to chest sizing.',
    defaultUnit: 'cm',
    sizeChart: DRESS_ARCHITECTURAL_ROWS,
  },
  'prod-vdy-10': {
    sizingCategory: 'tops_outerwear',
    fitType: 'regular',
    fitLabel: 'Full-Length Overcoat Fit',
    fitGuidance:
      'Cut in dense 560GSM virgin wool melton with winter layering ease through the chest and armhole.',
    defaultUnit: 'cm',
    sizeChart: OUTERWEAR_TRENCH_ROWS.filter((r) => ['S', 'M', 'L', 'XL'].includes(r.size)),
  },
  'prod-vdy-11': {
    sizingCategory: 'tops_outerwear',
    fitType: 'slim',
    fitLabel: 'Tailored Shirting Fit',
    fitGuidance:
      'Crisp Sea-Island cotton cut clean through the chest without excess blouson fabric.',
    defaultUnit: 'cm',
    sizeChart: KNITWEAR_MERINO_ROWS.filter((r) => ['XS', 'S', 'M', 'L', 'XL'].includes(r.size)),
  },
  'prod-vdy-12': {
    sizingCategory: 'tops_outerwear',
    fitType: 'regular',
    fitLabel: 'Regular Technical Shell Fit',
    fitGuidance:
      'Balanced everyday shell cut designed to sit over heavyweight tees or mid-weight knitwear.',
    defaultUnit: 'cm',
    sizeChart: OUTERWEAR_TRENCH_ROWS,
  },
  'prod-vdy-13': {
    sizingCategory: 'footwear',
    fitType: 'true_to_size',
    fitLabel: 'True to UK/IN Footwear Sizing',
    fitGuidance:
      'Goodyear-welted Vibram last runs true to standard UK/IN dress footwear sizing with structured arch support.',
    defaultUnit: 'cm',
    sizeChart: FOOTWEAR_DERBY_ROWS,
  },
  'prod-vdy-14': {
    sizingCategory: 'non_sized',
    fitLabel: 'One Size Folio',
    fitGuidance: 'Fits laptops up to 16 inches. Garment body sizing does not apply.',
    defaultUnit: 'cm',
    sizeChart: [],
  },
  'prod-vdy-15': {
    sizingCategory: 'tops_outerwear',
    fitType: 'relaxed',
    fitLabel: 'Insulated Baffle Box Fit',
    fitGuidance:
      'High-loft 700-fill down chambers compress comfortably over knitwear; true to your usual VIDEYA size.',
    defaultUnit: 'cm',
    sizeChart: OVERSIZED_STREETWEAR_ROWS,
  },
  'prod-vdy-16': {
    sizingCategory: 'tops_outerwear',
    fitType: 'regular',
    fitLabel: 'Relaxed Fisherman Rib',
    fitGuidance:
      '5-gauge heavyweight merino rib offers forgiving stretch and comfortable winter ease.',
    defaultUnit: 'cm',
    sizeChart: KNITWEAR_MERINO_ROWS,
  },
};
