import * as THREE from 'three';
import { GarmentMaterialManager, type FabricPresetType } from './GarmentMaterialManager';

export type GarmentSystemType =
  | 'oversized-tshirt'
  | 'regular-tshirt'
  | 'polo-shirt'
  | 'formal-shirt'
  | 'overshirt'
  | 'hoodie'
  | 'sweatshirt'
  | 'jacket'
  | 'puffer-jacket'
  | 'cargo-pants'
  | 'trousers';

export interface GarmentSystemOptions {
  color?: THREE.ColorRepresentation;
  presetOverride?: FabricPresetType;
  showStitching?: boolean;
}

// Common steel accent material for buttons, zippers, and hanger hooks
const METALLIC_HARDWARE_MAT = new THREE.MeshStandardMaterial({
  color: 0x1A2234,
  metalness: 0.9,
  roughness: 0.25,
});

const ACCENT_BLUE_STITCH_MAT = new THREE.MeshBasicMaterial({
  color: 0x0047FF,
  transparent: true,
  opacity: 0.8,
});

/**
 * Creates a rounded ribbed collar/cuff band using TorusGeometry or TubeGeometry
 */
function createRibbedRing(
  radius: number,
  tubeRadius: number,
  material: THREE.Material
): THREE.Mesh {
  const geo = new THREE.TorusGeometry(radius, tubeRadius, 16, 32);
  const mesh = new THREE.Mesh(geo, material);
  mesh.rotation.x = Math.PI / 2;
  mesh.castShadow = true;
  return mesh;
}

/**
 * Creates 3D button mesh
 */
function createButtonMesh(): THREE.Mesh {
  const geo = new THREE.CylinderGeometry(0.012, 0.012, 0.005, 16);
  const mesh = new THREE.Mesh(geo, METALLIC_HARDWARE_MAT);
  mesh.rotation.x = Math.PI / 2;
  return mesh;
}

/**
 * Creates volumetric sleeve angled downward
 */
function createSleeveMesh(
  length: number,
  topRadius: number,
  bottomRadius: number,
  material: THREE.Material,
  isLeft: boolean
): THREE.Group {
  const sleeveGroup = new THREE.Group();
  const geo = new THREE.CylinderGeometry(topRadius, bottomRadius, length, 24, 4, true);
  // Add subtle inward curve for natural sleeve drape
  const pos = geo.attributes.position;
  for (let i = 0; i < pos.count; i++) {
    const y = pos.getY(i);
    const factor = Math.sin(((y / length) + 0.5) * Math.PI) * 0.02;
    pos.setZ(i, pos.getZ(i) + factor);
  }
  geo.computeVertexNormals();

  const mesh = new THREE.Mesh(geo, material);
  mesh.castShadow = true;
  mesh.receiveShadow = true;

  // Position sleeve center
  mesh.position.y = -length / 2;
  sleeveGroup.add(mesh);

  // Angle sleeve down and slightly forward
  const angleZ = isLeft ? 0.38 : -0.38;
  sleeveGroup.rotation.z = angleZ;
  sleeveGroup.rotation.x = 0.06;

  return sleeveGroup;
}

export class GarmentGeometryFactory {
  /**
   * Master builder that returns a volumetric 3D garment group
   */
  public static createGarment(
    type: GarmentSystemType,
    options: GarmentSystemOptions = {}
  ): THREE.Group {
    const root = new THREE.Group();
    root.name = `Garment_${type}`;

    switch (type) {
      case 'oversized-tshirt':
        return this.buildOversizedTshirt(options);
      case 'regular-tshirt':
        return this.buildRegularTshirt(options);
      case 'polo-shirt':
        return this.buildPoloShirt(options);
      case 'formal-shirt':
        return this.buildFormalShirt(options);
      case 'overshirt':
        return this.buildOvershirt(options);
      case 'hoodie':
        return this.buildHoodie(options);
      case 'sweatshirt':
        return this.buildSweatshirt(options);
      case 'jacket':
        return this.buildTailoredJacket(options);
      case 'puffer-jacket':
        return this.buildPufferJacket(options);
      case 'cargo-pants':
        return this.buildCargoPants(options);
      case 'trousers':
        return this.buildTailoredTrousers(options);
      default:
        return this.buildTailoredJacket(options);
    }
  }

  // 1. OVERSIZED T-SHIRT (Drop shoulder, wide elbow sleeves, heavy boxy torso)
  public static buildOversizedTshirt(options: GarmentSystemOptions): THREE.Group {
    const group = new THREE.Group();
    const mat = GarmentMaterialManager.createFabricMaterial(
      options.presetOverride ?? 'cotton',
      options.color ?? 0x050B1A,
      { isDoubleSided: true }
    );

    // Boxy Torso (Wide 0.94m, Height 0.96m, Depth 0.28m)
    const torsoGeo = new THREE.CylinderGeometry(0.46, 0.47, 0.96, 32, 6, true);
    // Flatten front/back for anatomical torso depth
    torsoGeo.scale(1.0, 1.0, 0.58);
    const torso = new THREE.Mesh(torsoGeo, mat);
    torso.position.y = -0.48;
    torso.castShadow = true;
    group.add(torso);

    // Thick Ribbed Crew Collar
    const collar = createRibbedRing(0.16, 0.018, mat);
    collar.position.set(0, 0.02, 0);
    group.add(collar);

    // Left & Right Dropped Sleeves (Elbow-length, wide)
    const leftSleeve = createSleeveMesh(0.48, 0.22, 0.19, mat, true);
    leftSleeve.position.set(-0.46, -0.06, 0);
    group.add(leftSleeve);

    const rightSleeve = createSleeveMesh(0.48, 0.22, 0.19, mat, false);
    rightSleeve.position.set(0.46, -0.06, 0);
    group.add(rightSleeve);

    // Curved bottom hem band
    const hem = createRibbedRing(0.46, 0.012, mat);
    hem.scale.set(1.0, 1.0, 0.58);
    hem.position.set(0, -0.96, 0);
    group.add(hem);

    this.tagMeshGroup(group, 'oversized-tshirt', 'cotton');
    return group;
  }

  // 2. REGULAR T-SHIRT (Fitted silhouette, standard short sleeve cap)
  public static buildRegularTshirt(options: GarmentSystemOptions): THREE.Group {
    const group = new THREE.Group();
    const mat = GarmentMaterialManager.createFabricMaterial(
      options.presetOverride ?? 'cotton',
      options.color ?? 0x111625,
      { isDoubleSided: true }
    );

    const torsoGeo = new THREE.CylinderGeometry(0.41, 0.40, 0.88, 32, 6, true);
    torsoGeo.scale(1.0, 1.0, 0.52);
    const torso = new THREE.Mesh(torsoGeo, mat);
    torso.position.y = -0.44;
    torso.castShadow = true;
    group.add(torso);

    const collar = createRibbedRing(0.14, 0.014, mat);
    collar.position.set(0, 0.01, 0);
    group.add(collar);

    const leftSleeve = createSleeveMesh(0.32, 0.18, 0.16, mat, true);
    leftSleeve.position.set(-0.41, -0.04, 0);
    group.add(leftSleeve);

    const rightSleeve = createSleeveMesh(0.32, 0.18, 0.16, mat, false);
    rightSleeve.position.set(0.41, -0.04, 0);
    group.add(rightSleeve);

    this.tagMeshGroup(group, 'regular-tshirt', 'cotton');
    return group;
  }

  // 3. POLO SHIRT (Fold-down collar, button placket, ribbed arm cuffs)
  public static buildPoloShirt(options: GarmentSystemOptions): THREE.Group {
    const group = new THREE.Group();
    const mat = GarmentMaterialManager.createFabricMaterial(
      options.presetOverride ?? 'cotton',
      options.color ?? 0x07142F,
      { isDoubleSided: true }
    );

    // Torso
    const torsoGeo = new THREE.CylinderGeometry(0.42, 0.41, 0.88, 32, 6, true);
    torsoGeo.scale(1.0, 1.0, 0.54);
    const torso = new THREE.Mesh(torsoGeo, mat);
    torso.position.y = -0.44;
    torso.castShadow = true;
    group.add(torso);

    // Turn-down Collar Wings
    const collarGroup = new THREE.Group();
    collarGroup.position.set(0, 0.02, 0);
    const leftWingGeo = new THREE.BoxGeometry(0.18, 0.08, 0.01);
    leftWingGeo.rotateZ(0.24);
    const leftWing = new THREE.Mesh(leftWingGeo, mat);
    leftWing.position.set(-0.11, -0.02, 0.12);
    leftWing.rotation.x = 0.45;
    collarGroup.add(leftWing);

    const rightWingGeo = new THREE.BoxGeometry(0.18, 0.08, 0.01);
    rightWingGeo.rotateZ(-0.24);
    const rightWing = new THREE.Mesh(rightWingGeo, mat);
    rightWing.position.set(0.11, -0.02, 0.12);
    rightWing.rotation.x = 0.45;
    collarGroup.add(rightWing);
    group.add(collarGroup);

    // Front Chest Button Placket
    const placketGeo = new THREE.BoxGeometry(0.06, 0.26, 0.015);
    const placket = new THREE.Mesh(placketGeo, mat);
    placket.position.set(0, -0.15, 0.14);
    group.add(placket);

    // Two buttons on placket
    const b1 = createButtonMesh();
    b1.position.set(0, -0.08, 0.155);
    group.add(b1);
    const b2 = createButtonMesh();
    b2.position.set(0, -0.18, 0.155);
    group.add(b2);

    // Sleeves with ribbed cuffs
    const leftSleeve = createSleeveMesh(0.34, 0.18, 0.16, mat, true);
    leftSleeve.position.set(-0.42, -0.05, 0);
    group.add(leftSleeve);

    const rightSleeve = createSleeveMesh(0.34, 0.18, 0.16, mat, false);
    rightSleeve.position.set(0.42, -0.05, 0);
    group.add(rightSleeve);

    this.tagMeshGroup(group, 'polo-shirt', 'cotton');
    return group;
  }

  // 4. FORMAL SHIRT (Spread architectural collar, front button band, cuffed long sleeves)
  public static buildFormalShirt(options: GarmentSystemOptions): THREE.Group {
    const group = new THREE.Group();
    const mat = GarmentMaterialManager.createFabricMaterial(
      options.presetOverride ?? 'cotton',
      options.color ?? 0xF5F4F0,
      { isDoubleSided: true }
    );

    const torsoGeo = new THREE.CylinderGeometry(0.42, 0.40, 0.94, 32, 6, true);
    torsoGeo.scale(1.0, 1.0, 0.52);
    const torso = new THREE.Mesh(torsoGeo, mat);
    torso.position.y = -0.47;
    torso.castShadow = true;
    group.add(torso);

    // Stiff Spread Collar
    const collarBand = createRibbedRing(0.14, 0.02, mat);
    collarBand.position.set(0, 0.02, 0);
    group.add(collarBand);

    // Full-length Front Button Placket
    const placketGeo = new THREE.BoxGeometry(0.045, 0.94, 0.015);
    const placket = new THREE.Mesh(placketGeo, mat);
    placket.position.set(0, -0.47, 0.138);
    group.add(placket);

    // 5 Mother-of-Pearl Style Buttons
    for (let i = 0; i < 5; i++) {
      const btn = createButtonMesh();
      btn.position.set(0, -0.12 - i * 0.17, 0.15);
      group.add(btn);
    }

    // Long Sleeves with Cuffs
    const leftSleeve = createSleeveMesh(0.68, 0.18, 0.13, mat, true);
    leftSleeve.position.set(-0.42, -0.04, 0);
    group.add(leftSleeve);

    const rightSleeve = createSleeveMesh(0.68, 0.18, 0.13, mat, false);
    rightSleeve.position.set(0.42, -0.04, 0);
    group.add(rightSleeve);

    this.tagMeshGroup(group, 'formal-shirt', 'cotton');
    return group;
  }

  // 5. OVERSHIRT (Boxy workwear torso, flap chest pockets, spread collar)
  public static buildOvershirt(options: GarmentSystemOptions): THREE.Group {
    const group = new THREE.Group();
    const mat = GarmentMaterialManager.createFabricMaterial(
      options.presetOverride ?? 'wool',
      options.color ?? 0x1E283D,
      { isDoubleSided: true }
    );

    // Boxy Heavy Torso
    const torsoGeo = new THREE.CylinderGeometry(0.46, 0.46, 0.96, 32, 6, true);
    torsoGeo.scale(1.0, 1.0, 0.58);
    const torso = new THREE.Mesh(torsoGeo, mat);
    torso.position.y = -0.48;
    torso.castShadow = true;
    group.add(torso);

    // Spread Collar
    const collar = createRibbedRing(0.16, 0.024, mat);
    collar.position.set(0, 0.02, 0);
    group.add(collar);

    // Dual 3D Chest Flap Pockets
    const pocketGeo = new THREE.BoxGeometry(0.16, 0.18, 0.02);
    const leftPocket = new THREE.Mesh(pocketGeo, mat);
    leftPocket.position.set(-0.21, -0.28, 0.16);
    group.add(leftPocket);

    const rightPocket = new THREE.Mesh(pocketGeo, mat);
    rightPocket.position.set(0.21, -0.28, 0.16);
    group.add(rightPocket);

    // Long Heavy Sleeves
    const leftSleeve = createSleeveMesh(0.70, 0.20, 0.15, mat, true);
    leftSleeve.position.set(-0.46, -0.04, 0);
    group.add(leftSleeve);

    const rightSleeve = createSleeveMesh(0.70, 0.20, 0.15, mat, false);
    rightSleeve.position.set(0.46, -0.04, 0);
    group.add(rightSleeve);

    this.tagMeshGroup(group, 'overshirt', 'wool');
    return group;
  }

  // 6. HOODIE (Draped volumetric hood behind neck, kangaroo pouch, ribbed cuffs/waist)
  public static buildHoodie(options: GarmentSystemOptions): THREE.Group {
    const group = new THREE.Group();
    const mat = GarmentMaterialManager.createFabricMaterial(
      options.presetOverride ?? 'fleece',
      options.color ?? 0x050B1A,
      { isDoubleSided: true }
    );

    // Volumetric Heavy Fleece Torso
    const torsoGeo = new THREE.CylinderGeometry(0.45, 0.43, 0.94, 32, 6, true);
    torsoGeo.scale(1.0, 1.0, 0.62);
    const torso = new THREE.Mesh(torsoGeo, mat);
    torso.position.y = -0.47;
    torso.castShadow = true;
    group.add(torso);

    // Volumetric Draped Hood on Shoulders & Behind Neck
    const hoodGeo = new THREE.SphereGeometry(0.26, 24, 16, 0, Math.PI * 2, 0, Math.PI * 0.72);
    const hood = new THREE.Mesh(hoodGeo, mat);
    hood.position.set(0, 0.08, -0.14);
    hood.rotation.x = -0.4;
    hood.castShadow = true;
    group.add(hood);

    // Kangaroo Pouch Pocket on Belly
    const pouchShape = new THREE.Shape();
    pouchShape.moveTo(-0.24, -0.18);
    pouchShape.lineTo(0.24, -0.18);
    pouchShape.lineTo(0.18, 0.08);
    pouchShape.lineTo(-0.18, 0.08);
    pouchShape.closePath();
    const pouchGeo = new THREE.ExtrudeGeometry(pouchShape, {
      depth: 0.035,
      bevelEnabled: true,
      bevelThickness: 0.015,
      bevelSize: 0.015,
      bevelSegments: 3,
    });
    const pouch = new THREE.Mesh(pouchGeo, mat);
    pouch.position.set(0, -0.62, 0.16);
    group.add(pouch);

    // Thick Ribbed Waistband
    const waistGeo = new THREE.CylinderGeometry(0.42, 0.42, 0.08, 32);
    waistGeo.scale(1.0, 1.0, 0.60);
    const waistband = new THREE.Mesh(waistGeo, mat);
    waistband.position.set(0, -0.96, 0);
    group.add(waistband);

    // Volumetric Sleeves
    const leftSleeve = createSleeveMesh(0.72, 0.22, 0.14, mat, true);
    leftSleeve.position.set(-0.45, -0.04, 0);
    group.add(leftSleeve);

    const rightSleeve = createSleeveMesh(0.72, 0.22, 0.14, mat, false);
    rightSleeve.position.set(0.45, -0.04, 0);
    group.add(rightSleeve);

    this.tagMeshGroup(group, 'hoodie', 'fleece');
    return group;
  }

  // 7. SWEATSHIRT (Crew neck with triangular V-insert, ribbed waist & cuffs)
  public static buildSweatshirt(options: GarmentSystemOptions): THREE.Group {
    const group = new THREE.Group();
    const mat = GarmentMaterialManager.createFabricMaterial(
      options.presetOverride ?? 'fleece',
      options.color ?? 0x1A2234,
      { isDoubleSided: true }
    );

    const torsoGeo = new THREE.CylinderGeometry(0.43, 0.41, 0.90, 32, 6, true);
    torsoGeo.scale(1.0, 1.0, 0.58);
    const torso = new THREE.Mesh(torsoGeo, mat);
    torso.position.y = -0.45;
    torso.castShadow = true;
    group.add(torso);

    // Ribbed Crew Neck
    const collar = createRibbedRing(0.15, 0.02, mat);
    collar.position.set(0, 0.02, 0);
    group.add(collar);

    // Heritage Triangular V-Stitch at Throat
    const triangleShape = new THREE.Shape();
    triangleShape.moveTo(-0.04, 0);
    triangleShape.lineTo(0.04, 0);
    triangleShape.lineTo(0, -0.06);
    triangleShape.closePath();
    const triangleGeo = new THREE.ShapeGeometry(triangleShape);
    const triangle = new THREE.Mesh(triangleGeo, ACCENT_BLUE_STITCH_MAT);
    triangle.position.set(0, -0.02, 0.155);
    group.add(triangle);

    // Ribbed Waistband
    const waistGeo = new THREE.CylinderGeometry(0.40, 0.40, 0.07, 32);
    waistGeo.scale(1.0, 1.0, 0.56);
    const waistband = new THREE.Mesh(waistGeo, mat);
    waistband.position.set(0, -0.92, 0);
    group.add(waistband);

    const leftSleeve = createSleeveMesh(0.70, 0.21, 0.14, mat, true);
    leftSleeve.position.set(-0.43, -0.04, 0);
    group.add(leftSleeve);

    const rightSleeve = createSleeveMesh(0.70, 0.21, 0.14, mat, false);
    rightSleeve.position.set(0.43, -0.04, 0);
    group.add(rightSleeve);

    this.tagMeshGroup(group, 'sweatshirt', 'fleece');
    return group;
  }

  // 8. TAILORED JACKET / BLAZER (Structured notch lapels, chest welt, flap pockets, shoulder pads)
  public static buildTailoredJacket(options: GarmentSystemOptions): THREE.Group {
    const group = new THREE.Group();
    const mat = GarmentMaterialManager.createFabricMaterial(
      options.presetOverride ?? 'wool',
      options.color ?? 0x07142F,
      { isDoubleSided: true }
    );

    // Architectural Torso
    const torsoGeo = new THREE.CylinderGeometry(0.45, 0.44, 1.05, 32, 6, true);
    torsoGeo.scale(1.0, 1.0, 0.56);
    const torso = new THREE.Mesh(torsoGeo, mat);
    torso.position.y = -0.52;
    torso.castShadow = true;
    group.add(torso);

    // Structured Lapel Wings
    const lapelMat = GarmentMaterialManager.createFabricMaterial(
      options.presetOverride ?? 'wool',
      options.color ?? 0x07142F,
      { isDoubleSided: true }
    );
    const leftLapelGeo = new THREE.BoxGeometry(0.16, 0.42, 0.02);
    leftLapelGeo.rotateZ(0.18);
    const leftLapel = new THREE.Mesh(leftLapelGeo, lapelMat);
    leftLapel.position.set(-0.16, -0.24, 0.16);
    leftLapel.rotation.y = 0.22;
    group.add(leftLapel);

    const rightLapelGeo = new THREE.BoxGeometry(0.16, 0.42, 0.02);
    rightLapelGeo.rotateZ(-0.18);
    const rightLapel = new THREE.Mesh(rightLapelGeo, lapelMat);
    rightLapel.position.set(0.16, -0.24, 0.16);
    rightLapel.rotation.y = -0.22;
    group.add(rightLapel);

    // Chest Welt Pocket
    const weltGeo = new THREE.BoxGeometry(0.12, 0.024, 0.015);
    const welt = new THREE.Mesh(weltGeo, mat);
    welt.position.set(-0.20, -0.26, 0.165);
    group.add(welt);

    // Lower Flap Pockets
    const flapGeo = new THREE.BoxGeometry(0.16, 0.035, 0.02);
    const leftFlap = new THREE.Mesh(flapGeo, mat);
    leftFlap.position.set(-0.24, -0.68, 0.165);
    group.add(leftFlap);

    const rightFlap = new THREE.Mesh(flapGeo, mat);
    rightFlap.position.set(0.24, -0.68, 0.165);
    group.add(rightFlap);

    // Architectural Shoulder Pads & Sleeves
    const leftSleeve = createSleeveMesh(0.74, 0.21, 0.14, mat, true);
    leftSleeve.position.set(-0.46, -0.05, 0);
    group.add(leftSleeve);

    const rightSleeve = createSleeveMesh(0.74, 0.21, 0.14, mat, false);
    rightSleeve.position.set(0.46, -0.05, 0);
    group.add(rightSleeve);

    this.tagMeshGroup(group, 'jacket', 'wool');
    return group;
  }

  // 9. PUFFER JACKET (Segmented puffy down baffles, stand-up storm collar, storm flap)
  public static buildPufferJacket(options: GarmentSystemOptions): THREE.Group {
    const group = new THREE.Group();
    const mat = GarmentMaterialManager.createFabricMaterial(
      options.presetOverride ?? 'nylon',
      options.color ?? 0x050B1A,
      { isDoubleSided: true }
    );

    // Segmented Horizontal Down Baffles (5 rounded puffy chambers)
    const baffleCount = 5;
    const baffleHeight = 0.20;
    for (let i = 0; i < baffleCount; i++) {
      const radius = 0.44 + Math.sin((i / (baffleCount - 1)) * Math.PI) * 0.04;
      const torusBaffle = new THREE.TorusGeometry(radius, 0.09, 16, 32);
      torusBaffle.scale(1.0, 1.0, 0.62);
      const baffleMesh = new THREE.Mesh(torusBaffle, mat);
      baffleMesh.rotation.x = Math.PI / 2;
      baffleMesh.position.y = -0.12 - i * (baffleHeight - 0.02);
      baffleMesh.castShadow = true;
      group.add(baffleMesh);
    }

    // High Stand-up Storm Collar
    const collarGeo = new THREE.CylinderGeometry(0.18, 0.19, 0.15, 32, 1, true);
    const collar = new THREE.Mesh(collarGeo, mat);
    collar.position.set(0, 0.08, 0);
    collar.castShadow = true;
    group.add(collar);

    // Storm Flap Center Zipper Strip
    const stormFlapGeo = new THREE.BoxGeometry(0.045, 0.95, 0.04);
    const stormFlap = new THREE.Mesh(stormFlapGeo, METALLIC_HARDWARE_MAT);
    stormFlap.position.set(0, -0.48, 0.26);
    group.add(stormFlap);

    // Segmented Puffy Sleeves (4 toroidal cuffs per arm)
    for (const isLeft of [true, false]) {
      const sleeveGroup = new THREE.Group();
      const sign = isLeft ? -1 : 1;
      sleeveGroup.position.set(sign * 0.48, -0.04, 0);
      sleeveGroup.rotation.z = sign * -0.36;

      for (let s = 0; s < 4; s++) {
        const sleeveBaffle = new THREE.TorusGeometry(0.18 - s * 0.015, 0.065, 14, 24);
        const sMesh = new THREE.Mesh(sleeveBaffle, mat);
        sMesh.rotation.x = Math.PI / 2;
        sMesh.position.y = -s * 0.17;
        sMesh.castShadow = true;
        sleeveGroup.add(sMesh);
      }
      group.add(sleeveGroup);
    }

    this.tagMeshGroup(group, 'puffer-jacket', 'nylon');
    return group;
  }

  // 10. CARGO PANTS (Contoured waistband, 3D pleated cargo utility pockets on thighs, cuffs)
  public static buildCargoPants(options: GarmentSystemOptions): THREE.Group {
    const group = new THREE.Group();
    const mat = GarmentMaterialManager.createFabricMaterial(
      options.presetOverride ?? 'cotton',
      options.color ?? 0x0A1220,
      { isDoubleSided: true }
    );

    // Waistband
    const waistGeo = new THREE.CylinderGeometry(0.38, 0.38, 0.08, 32);
    waistGeo.scale(1.0, 1.0, 0.60);
    const waistband = new THREE.Mesh(waistGeo, mat);
    waistband.position.set(0, 0, 0);
    group.add(waistband);

    // Pelvis Block
    const pelvisGeo = new THREE.CylinderGeometry(0.38, 0.36, 0.28, 32);
    pelvisGeo.scale(1.0, 1.0, 0.58);
    const pelvis = new THREE.Mesh(pelvisGeo, mat);
    pelvis.position.set(0, -0.16, 0);
    group.add(pelvis);

    // Left and Right Legs
    for (const isLeft of [true, false]) {
      const sign = isLeft ? -1 : 1;
      const legGeo = new THREE.CylinderGeometry(0.17, 0.12, 1.05, 24, 6, true);
      const leg = new THREE.Mesh(legGeo, mat);
      leg.position.set(sign * 0.18, -0.74, 0);
      leg.castShadow = true;
      group.add(leg);

      // 3D Pleated Cargo Utility Pocket on Outseam
      const pocketGeo = new THREE.BoxGeometry(0.04, 0.22, 0.16);
      const pocket = new THREE.Mesh(pocketGeo, mat);
      pocket.position.set(sign * 0.32, -0.68, 0);
      group.add(pocket);

      // Flap with accent snap
      const flapGeo = new THREE.BoxGeometry(0.05, 0.04, 0.16);
      const flap = new THREE.Mesh(flapGeo, mat);
      flap.position.set(sign * 0.32, -0.56, 0);
      group.add(flap);
    }

    this.tagMeshGroup(group, 'cargo-pants', 'cotton');
    return group;
  }

  // 11. TAILORED TROUSERS (Tailored waistband, sharp front crease ridges, straight hem break)
  public static buildTailoredTrousers(options: GarmentSystemOptions): THREE.Group {
    const group = new THREE.Group();
    const mat = GarmentMaterialManager.createFabricMaterial(
      options.presetOverride ?? 'wool',
      options.color ?? 0x050B1A,
      { isDoubleSided: true }
    );

    const waistGeo = new THREE.CylinderGeometry(0.36, 0.36, 0.07, 32);
    waistGeo.scale(1.0, 1.0, 0.56);
    const waistband = new THREE.Mesh(waistGeo, mat);
    waistband.position.set(0, 0, 0);
    group.add(waistband);

    const pelvisGeo = new THREE.CylinderGeometry(0.36, 0.34, 0.26, 32);
    pelvisGeo.scale(1.0, 1.0, 0.54);
    const pelvis = new THREE.Mesh(pelvisGeo, mat);
    pelvis.position.set(0, -0.15, 0);
    group.add(pelvis);

    // Left and Right Tailored Legs with Sharp Front Crease
    for (const isLeft of [true, false]) {
      const sign = isLeft ? -1 : 1;
      const legGeo = new THREE.CylinderGeometry(0.15, 0.11, 1.10, 24, 6, true);
      const leg = new THREE.Mesh(legGeo, mat);
      leg.position.set(sign * 0.17, -0.78, 0);
      leg.castShadow = true;
      group.add(leg);

      // Architectural Front Crease Ridge
      const creaseGeo = new THREE.BoxGeometry(0.006, 1.08, 0.008);
      const crease = new THREE.Mesh(creaseGeo, ACCENT_BLUE_STITCH_MAT);
      crease.position.set(sign * 0.17, -0.78, 0.125);
      group.add(crease);
    }

    this.tagMeshGroup(group, 'trousers', 'wool');
    return group;
  }

  /**
   * Stamps standard userData identifying the procedural model as a realistic prototype
   */
  private static tagMeshGroup(
    group: THREE.Group,
    garmentType: GarmentSystemType,
    fabricPreset: FabricPresetType
  ): void {
    group.userData = {
      isProceduralPrototype: true,
      garmentType,
      fabricPreset,
    };
    group.traverse((child) => {
      if (child instanceof THREE.Mesh) {
        child.userData = {
          isProceduralPrototype: true,
          garmentType,
          fabricPreset,
        };
      }
    });
  }
}
