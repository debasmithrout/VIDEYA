import * as THREE from 'three';

export function createShowroomEnvironment(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'ShowroomEnvironment';

  const steelMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x121724), // Blackened architectural steel
    metalness: 0.88,
    roughness: 0.24,
  });

  const pedestalMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xF0ECE4), // Crisp Ivory stone plinth
    metalness: 0.08,
    roughness: 0.42,
  });

  // 1. Ceiling Architectural Lighting Tracks & Beams
  const beamGeo = new THREE.BoxGeometry(22, 0.24, 0.32);
  for (let z = -5; z <= 3; z += 4) {
    const beam = new THREE.Mesh(beamGeo, steelMaterial);
    beam.position.set(0, 5.8, z);
    beam.castShadow = true;
    group.add(beam);
  }

  // Horizontal lighting track tubes suspended from ceiling
  const trackGeo = new THREE.CylinderGeometry(0.02, 0.02, 18, 16);
  trackGeo.rotateZ(Math.PI / 2);
  const trackMesh = new THREE.Mesh(trackGeo, steelMaterial);
  trackMesh.position.set(0, 5.5, 1.8);
  group.add(trackMesh);

  // Helper to construct a physical clothing rail station
  function createClothingRailStation(x: number, z: number, hasPedestal = true): THREE.Group {
    const station = new THREE.Group();
    station.position.set(x, 0, z);

    if (hasPedestal) {
      // Architectural stone plinth
      const plinthGeo = new THREE.BoxGeometry(2.1, 0.14, 1.3);
      const plinth = new THREE.Mesh(plinthGeo, pedestalMaterial);
      plinth.position.set(0, 0.07, 0);
      plinth.receiveShadow = true;
      plinth.castShadow = true;
      station.add(plinth);
    }

    const baseY = hasPedestal ? 0.14 : 0;
    const railHeight = 1.86;
    const railWidth = 1.6;
    const postRadius = 0.022;

    // Left vertical steel post
    const postGeo = new THREE.CylinderGeometry(postRadius, postRadius, railHeight, 20);
    const leftPost = new THREE.Mesh(postGeo, steelMaterial);
    leftPost.position.set(-railWidth / 2, baseY + railHeight / 2, 0);
    leftPost.castShadow = true;
    station.add(leftPost);

    // Right vertical steel post
    const rightPost = new THREE.Mesh(postGeo, steelMaterial);
    rightPost.position.set(railWidth / 2, baseY + railHeight / 2, 0);
    rightPost.castShadow = true;
    station.add(rightPost);

    // Horizontal top rail
    const topRailGeo = new THREE.CylinderGeometry(postRadius, postRadius, railWidth, 20);
    topRailGeo.rotateZ(Math.PI / 2);
    const topRail = new THREE.Mesh(topRailGeo, steelMaterial);
    topRail.position.set(0, baseY + railHeight, 0);
    topRail.castShadow = true;
    station.add(topRail);

    // Bottom structural stabilizing stretcher bar
    const bottomRailGeo = new THREE.CylinderGeometry(postRadius * 0.8, postRadius * 0.8, railWidth, 20);
    bottomRailGeo.rotateZ(Math.PI / 2);
    const bottomRail = new THREE.Mesh(bottomRailGeo, steelMaterial);
    bottomRail.position.set(0, baseY + 0.18, 0);
    bottomRail.castShadow = true;
    station.add(bottomRail);

    // Floor base flanges
    const flangeGeo = new THREE.CylinderGeometry(0.065, 0.065, 0.02, 24);
    const leftFlange = new THREE.Mesh(flangeGeo, steelMaterial);
    leftFlange.position.set(-railWidth / 2, baseY + 0.01, 0);
    station.add(leftFlange);

    const rightFlange = new THREE.Mesh(flangeGeo, steelMaterial);
    rightFlange.position.set(railWidth / 2, baseY + 0.01, 0);
    station.add(rightFlange);

    return station;
  }

  // Station 1: Center (Elevated Pedestal Plinth)
  group.add(createClothingRailStation(0, -0.2, true));

  // Station 2: Left
  group.add(createClothingRailStation(-3.8, -0.2, true));

  // Station 3: Right
  group.add(createClothingRailStation(3.8, -0.2, true));

  return group;
}
