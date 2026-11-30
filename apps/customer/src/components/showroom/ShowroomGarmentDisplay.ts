import * as THREE from 'three';
import { createEditorialGarmentPlaceholder } from '@/lib/cloudinary';
import { formatInr } from '@/services/catalogService';
import type { ShowroomDisplayItem } from './types';

// Creates a high-definition 2D canvas texture for the 3D floating price/title badge
function createLabelBadgeTexture(title: string, subtitle: string, priceInr: number): THREE.CanvasTexture {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 160;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // Semi-transparent Midnight Navy card backing
    ctx.fillStyle = 'rgba(5, 11, 26, 0.92)';
    ctx.roundRect ? ctx.roundRect(8, 8, 496, 144, 8) : ctx.fillRect(8, 8, 496, 144);
    ctx.fill();

    // Electric Blue accent border
    ctx.strokeStyle = '#0047FF';
    ctx.lineWidth = 3;
    ctx.stroke();

    // Top Brand Tag
    ctx.fillStyle = '#0047FF';
    ctx.font = 'bold 16px "JetBrains Mono", monospace';
    ctx.fillText('VIDEYA // ATELIER', 28, 42);

    // Product Title
    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 26px "Space Grotesk", sans-serif';
    ctx.fillText(title.toUpperCase().slice(0, 24), 28, 80);

    // Subtitle & Price
    ctx.fillStyle = '#9AB0DA';
    ctx.font = '16px "Inter", sans-serif';
    ctx.fillText(subtitle.slice(0, 28), 28, 114);

    ctx.fillStyle = '#FFFFFF';
    ctx.font = 'bold 22px "JetBrains Mono", monospace';
    ctx.textAlign = 'right';
    ctx.fillText(formatInr(priceInr), 484, 114);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  return texture;
}

// Converts an SVG data URI or image URL into a Three.js Texture
function loadGarmentTexture(dataUri: string): THREE.Texture {
  const img = new Image();
  const texture = new THREE.Texture(img);
  texture.colorSpace = THREE.SRGBColorSpace;

  img.onload = () => {
    texture.needsUpdate = true;
  };
  img.src = dataUri;

  return texture;
}

export function createGarmentDisplayMesh(item: ShowroomDisplayItem): THREE.Group {
  const displayGroup = new THREE.Group();
  displayGroup.name = `GarmentDisplay_${item.id}`;
  displayGroup.position.set(...item.position);
  displayGroup.rotation.y = item.rotationY;

  const product = item.product;
  const primaryImg = product.images.find((img) => img.is_primary) ?? product.images[0];
  const secondaryImg = product.images.find((img) => !img.is_primary) ?? primaryImg;

  // Steel hanger material
  const steelMaterial = new THREE.MeshStandardMaterial({
    color: 0x161C2C,
    metalness: 0.9,
    roughness: 0.2,
  });

  // 1. Triangular Hanger Structure
  const hangerGroup = new THREE.Group();
  hangerGroup.position.set(0, 1.86, 0);

  // Top Hook
  const hookCurve = new THREE.CubicBezierCurve3(
    new THREE.Vector3(0, 0, 0),
    new THREE.Vector3(0, 0.14, 0),
    new THREE.Vector3(0.08, 0.16, 0),
    new THREE.Vector3(0.06, 0.09, 0)
  );
  const hookGeo = new THREE.TubeGeometry(hookCurve, 16, 0.008, 12, false);
  const hookMesh = new THREE.Mesh(hookGeo, steelMaterial);
  hangerGroup.add(hookMesh);

  // Shoulder Crossbar
  const crossbarGeo = new THREE.BoxGeometry(0.88, 0.024, 0.04);
  const crossbar = new THREE.Mesh(crossbarGeo, steelMaterial);
  crossbar.position.set(0, -0.02, 0);
  crossbar.castShadow = true;
  hangerGroup.add(crossbar);

  displayGroup.add(hangerGroup);

  // 2. High-Fashion Display Garment Body
  // Built with real product editorial front artwork on front, detail artwork on back, and PBR fabric shading
  const frontSvg = createEditorialGarmentPlaceholder({
    title: product.title,
    code: product.sku_prefix,
    tone: primaryImg?.tone ?? 'navy',
    silhouette: primaryImg?.silhouette ?? 'blazer',
    variant: 'front',
  });

  const backSvg = createEditorialGarmentPlaceholder({
    title: product.title,
    code: `${product.sku_prefix} // DETAIL`,
    tone: secondaryImg?.tone ?? 'obsidian',
    silhouette: secondaryImg?.silhouette ?? 'blazer',
    variant: 'detail',
  });

  const frontTexture = loadGarmentTexture(frontSvg);
  const backTexture = loadGarmentTexture(backSvg);

  const fabricBaseColor = primaryImg?.tone === 'ivory' ? 0xF0EDE6 : 0x0C1528;

  const garmentEdgeMat = new THREE.MeshStandardMaterial({
    color: fabricBaseColor,
    roughness: 0.72,
    metalness: 0.05,
  });

  const garmentFrontMat = new THREE.MeshStandardMaterial({
    map: frontTexture,
    roughness: 0.65,
    metalness: 0.06,
  });

  const garmentBackMat = new THREE.MeshStandardMaterial({
    map: backTexture,
    roughness: 0.68,
    metalness: 0.06,
  });

  // Multi-material box geometry: [right, left, top, bottom, front, back]
  const garmentGeo = new THREE.BoxGeometry(0.84, 1.05, 0.06);
  const garmentMaterials = [
    garmentEdgeMat,
    garmentEdgeMat,
    garmentEdgeMat,
    garmentEdgeMat,
    garmentFrontMat,
    garmentBackMat,
  ];

  const garmentMesh = new THREE.Mesh(garmentGeo, garmentMaterials);
  garmentMesh.name = 'GarmentBody';
  garmentMesh.position.set(0, 1.28, 0);
  garmentMesh.castShadow = true;
  garmentMesh.receiveShadow = true;
  displayGroup.add(garmentMesh);

  // 3. Floating 3D Title/Price Badge Billboard
  const badgeTexture = createLabelBadgeTexture(product.title, product.subtitle, product.price_inr);
  const badgeMaterial = new THREE.MeshBasicMaterial({
    map: badgeTexture,
    transparent: true,
    opacity: 0.94,
    side: THREE.DoubleSide,
  });
  const badgeGeo = new THREE.PlaneGeometry(1.15, 0.36);
  const badgeMesh = new THREE.Mesh(badgeGeo, badgeMaterial);
  badgeMesh.name = 'GarmentBadge';
  badgeMesh.position.set(0, 2.22, 0.08);
  displayGroup.add(badgeMesh);

  // 4. Electric Blue Spotlight Halo Disc on Plinth
  const haloGeo = new THREE.RingGeometry(0.45, 0.52, 32);
  const haloMat = new THREE.MeshBasicMaterial({
    color: 0x0047FF,
    side: THREE.DoubleSide,
    transparent: true,
    opacity: 0.28,
  });
  const haloMesh = new THREE.Mesh(haloGeo, haloMat);
  haloMesh.name = 'GarmentHalo';
  haloMesh.rotation.x = -Math.PI / 2;
  haloMesh.position.set(0, 0.145, 0);
  displayGroup.add(haloMesh);

  // 5. Invisible Precision Raycast Hit Box
  // Enables smooth, reliable mouse and touch clicks without missing thin geometry
  const hitBoxGeo = new THREE.BoxGeometry(1.1, 1.4, 0.4);
  const hitBoxMat = new THREE.MeshBasicMaterial({
    visible: false,
  });
  const hitBox = new THREE.Mesh(hitBoxGeo, hitBoxMat);
  hitBox.name = 'GarmentHitbox';
  hitBox.position.set(0, 1.35, 0);
  hitBox.userData = {
    displayItem: item,
    parentGroup: displayGroup,
    isGarmentSelectable: true,
  };
  displayGroup.add(hitBox);

  // Store reference to display group in item for camera lookAt
  item.meshGroup = displayGroup;

  return displayGroup;
}
