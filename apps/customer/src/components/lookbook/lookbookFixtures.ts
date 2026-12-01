import { PRODUCT_FIXTURES } from '@/data/catalogFixtures';
import type { Product } from '@/types/catalog';
import type { LookbookOutfit } from './types';

function getProduct(id: string): Product {
  const match = PRODUCT_FIXTURES.find((p) => p.id === id);
  if (!match) {
    throw new Error(`Catalog fixture with ID "${id}" was not found.`);
  }
  return match;
}

/**
 * Six complete head-to-toe editorial runway looks mapped strictly to real VIDEYA catalog products.
 * Model representation: full-body studio transparent PNG cutouts mapped onto Three.js planes
 * inside a true 3D white studio scene with spatial Z-depth, perspective, and 3D-to-screen pin projection.
 */
export const LOOKBOOK_OUTFITS: LookbookOutfit[] = [
  {
    id: 'look-01',
    lookNumber: '01',
    lookCode: 'LOOK 01',
    title: 'THE CITY EDIT',
    subtitle: 'Heavyweight Merino Knit & Tailored Twill',
    editorialDescription:
      'Charcoal 5-gauge fisherman ribbed merino sweater layered over navy double-pleat cavalry twill trousers and full-grain Vibram-sole calfskin derbies.',
    modelCutoutImage: '/images/runway/look-01-cutout.png',
    modelImage: '/images/runway/look-01.jpg',
    model3dUrl: null,
    badge: 'LOOK 01 // CITY EDIT',
    seasonTag: 'AW26 RUNWAY',
    products: [
      getProduct('prod-vdy-16'), // Kuro Fisherman Ribbed Sweater (₹11,490)
      getProduct('prod-vdy-03'), // Kinetics Double-Pleat Trouser (₹9,490)
      getProduct('prod-vdy-13'), // Atelier Vibram-Sole Derby (₹16,490)
    ],
    hotspots: [
      { pinNumber: 1, productId: 'prod-vdy-16', label: 'Kuro Fisherman Ribbed Sweater', localPosition: [0.02, 0.42, 0.04] },
      { pinNumber: 2, productId: 'prod-vdy-03', label: 'Kinetics Double-Pleat Trouser', localPosition: [-0.08, -0.34, 0.04] },
      { pinNumber: 3, productId: 'prod-vdy-13', label: 'Atelier Vibram-Sole Derby', localPosition: [-0.14, -1.24, 0.04] },
    ],
  },
  {
    id: 'look-02',
    lookNumber: '02',
    lookCode: 'LOOK 02',
    title: 'MODERN MINIMAL',
    subtitle: 'Crisp Concealed Placket & Slate Suiting',
    editorialDescription:
      'Crisp Sea-Island cotton concealed-placket shirt paired with relaxed slate-navy double-pleated wool trousers and understated Italian calfskin derbies.',
    modelCutoutImage: '/images/runway/look-02-cutout.png',
    modelImage: '/images/runway/look-02.jpg',
    model3dUrl: null,
    badge: 'LOOK 02 // MINIMAL',
    seasonTag: 'ATELIER TAILORING',
    products: [
      getProduct('prod-vdy-11'), // Axis Concealed-Placket Shirt (₹6,490)
      getProduct('prod-vdy-03'), // Kinetics Double-Pleat Trouser (₹9,490)
      getProduct('prod-vdy-13'), // Atelier Vibram-Sole Derby (₹16,490)
    ],
    hotspots: [
      { pinNumber: 1, productId: 'prod-vdy-11', label: 'Axis Concealed-Placket Shirt', localPosition: [0.02, 0.44, 0.04] },
      { pinNumber: 2, productId: 'prod-vdy-03', label: 'Kinetics Double-Pleat Trouser', localPosition: [-0.06, -0.35, 0.04] },
      { pinNumber: 3, productId: 'prod-vdy-13', label: 'Atelier Vibram-Sole Derby', localPosition: [0.16, -1.24, 0.04] },
    ],
  },
  {
    id: 'look-03',
    lookNumber: '03',
    lookCode: 'LOOK 03',
    title: 'STREET CULTURE',
    subtitle: '520GSM Interlock & Cordura Ripstop',
    editorialDescription:
      'Obsidian 520GSM zero-drawcord interlock hoodie worn with gusseted Cordura ripstop cargo trousers and Vibram-soled architectural leather footwear.',
    modelCutoutImage: '/images/runway/look-03-cutout.png',
    modelImage: '/images/runway/look-03.jpg',
    model3dUrl: null,
    badge: 'LOOK 03 // STREET',
    seasonTag: 'HEAVY INTERLOCK',
    products: [
      getProduct('prod-vdy-07'), // Apex Structured Interlock Hoodie (₹6,990)
      getProduct('prod-vdy-08'), // Vector Concealed-Pocket Cargo (₹8,990)
      getProduct('prod-vdy-13'), // Atelier Vibram-Sole Derby (₹16,490)
    ],
    hotspots: [
      { pinNumber: 1, productId: 'prod-vdy-07', label: 'Apex Structured Interlock Hoodie', localPosition: [0.0, 0.42, 0.04] },
      { pinNumber: 2, productId: 'prod-vdy-08', label: 'Vector Concealed-Pocket Cargo', localPosition: [0.12, -0.38, 0.04] },
      { pinNumber: 3, productId: 'prod-vdy-13', label: 'Atelier Vibram-Sole Derby', localPosition: [-0.14, -1.24, 0.04] },
    ],
  },
  {
    id: 'look-04',
    lookNumber: '04',
    lookCode: 'LOOK 04',
    title: 'EARTH & MERINO',
    subtitle: '12-Gauge Seamless Knit & Pleated Wool',
    editorialDescription:
      'Fine 12-gauge extra-fine Australian merino mockneck knit styled with deep navy pleated wool trousers and handcrafted calfskin Vibram derbies.',
    modelCutoutImage: '/images/runway/look-04-cutout.png',
    modelImage: '/images/runway/look-04.jpg',
    model3dUrl: null,
    badge: 'LOOK 04 // MERINO',
    seasonTag: 'TONAL CADENCE',
    products: [
      getProduct('prod-vdy-06'), // Meridian Seamless Merino Knit (₹8,490)
      getProduct('prod-vdy-03'), // Kinetics Double-Pleat Trouser (₹9,490)
      getProduct('prod-vdy-13'), // Atelier Vibram-Sole Derby (₹16,490)
    ],
    hotspots: [
      { pinNumber: 1, productId: 'prod-vdy-06', label: 'Meridian Seamless Merino Knit', localPosition: [0.02, 0.44, 0.04] },
      { pinNumber: 2, productId: 'prod-vdy-03', label: 'Kinetics Double-Pleat Trouser', localPosition: [-0.07, -0.36, 0.04] },
      { pinNumber: 3, productId: 'prod-vdy-13', label: 'Atelier Vibram-Sole Derby', localPosition: [0.15, -1.24, 0.04] },
    ],
  },
  {
    id: 'look-05',
    lookNumber: '05',
    lookCode: 'LOOK 05',
    title: 'WINTER LAYERS',
    subtitle: '700-Fill Down, Ribbed Knit & Cargo',
    editorialDescription:
      'Modular 480GSM ripstop 700-fill down puffer jacket layered over 5-gauge fisherman merino knitwear, Cordura cargos, and Vibram-sole calfskin derbies.',
    modelCutoutImage: '/images/runway/look-05-cutout.png',
    modelImage: '/images/runway/look-05.jpg',
    model3dUrl: null,
    badge: 'LOOK 05 // THERMAL',
    seasonTag: 'WINTER ARCHITECTURE',
    products: [
      getProduct('prod-vdy-15'), // Vortex Insulated Puffer Jacket (₹21,990)
      getProduct('prod-vdy-16'), // Kuro Fisherman Ribbed Sweater (₹11,490)
      getProduct('prod-vdy-08'), // Vector Concealed-Pocket Cargo (₹8,990)
      getProduct('prod-vdy-13'), // Atelier Vibram-Sole Derby (₹16,490)
    ],
    hotspots: [
      { pinNumber: 1, productId: 'prod-vdy-15', label: 'Vortex Insulated Puffer Jacket', localPosition: [-0.18, 0.48, 0.04] },
      { pinNumber: 2, productId: 'prod-vdy-16', label: 'Kuro Fisherman Ribbed Sweater', localPosition: [0.02, 0.34, 0.04] },
      { pinNumber: 3, productId: 'prod-vdy-08', label: 'Vector Concealed-Pocket Cargo', localPosition: [0.14, -0.36, 0.04] },
      { pinNumber: 4, productId: 'prod-vdy-13', label: 'Atelier Vibram-Sole Derby', localPosition: [-0.15, -1.24, 0.04] },
    ],
  },
  {
    id: 'look-06',
    lookNumber: '06',
    lookCode: 'LOOK 06',
    title: 'REFINED CASUAL',
    subtitle: 'Box-Cut Heavyweight Twill & Suiting',
    editorialDescription:
      '410GSM brushed Supima box-cut overshirt worn open with structured double-pleat cavalry wool trousers and polished Goodyear-welted derbies.',
    modelCutoutImage: '/images/runway/look-06-cutout.png',
    modelImage: '/images/runway/look-06.jpg',
    model3dUrl: null,
    badge: 'LOOK 06 // CASUAL',
    seasonTag: 'DROP 04 CAPSULE',
    products: [
      getProduct('prod-vdy-04'), // Cobalt Box-Cut Overshirt (₹7,990)
      getProduct('prod-vdy-03'), // Kinetics Double-Pleat Trouser (₹9,490)
      getProduct('prod-vdy-13'), // Atelier Vibram-Sole Derby (₹16,490)
    ],
    hotspots: [
      { pinNumber: 1, productId: 'prod-vdy-04', label: 'Cobalt Box-Cut Overshirt', localPosition: [-0.16, 0.44, 0.04] },
      { pinNumber: 2, productId: 'prod-vdy-03', label: 'Kinetics Double-Pleat Trouser', localPosition: [-0.07, -0.36, 0.04] },
      { pinNumber: 3, productId: 'prod-vdy-13', label: 'Atelier Vibram-Sole Derby', localPosition: [-0.14, -1.24, 0.04] },
    ],
  },
];
