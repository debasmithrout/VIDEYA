import * as THREE from 'three';

export function createShowroomWalls(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'ShowroomWalls';

  const wallMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xF6F4EE), // Crisp Ivory gallery plaster
    roughness: 0.86,
    metalness: 0.03,
  });

  const accentNicheMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xECE8DE), // Slightly darker recessed alcove tone
    roughness: 0.82,
    metalness: 0.04,
  });

  const darkRevealMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0x0C1019), // Midnight shadow reveal line
    roughness: 0.95,
    metalness: 0.1,
  });

  const wallHeight = 6.0;
  const roomDepth = 18.0;
  const roomWidth = 22.0;
  const wallThickness = 0.4;
  const backWallZ = -roomDepth / 2;

  // 1. Back Wall — Left Wing
  const leftWingGeo = new THREE.BoxGeometry((roomWidth - 10) / 2, wallHeight, wallThickness);
  const leftWing = new THREE.Mesh(leftWingGeo, wallMaterial);
  leftWing.position.set(-roomWidth / 4 - 2.5, wallHeight / 2, backWallZ);
  leftWing.receiveShadow = true;
  group.add(leftWing);

  // 2. Back Wall — Right Wing
  const rightWingGeo = new THREE.BoxGeometry((roomWidth - 10) / 2, wallHeight, wallThickness);
  const rightWing = new THREE.Mesh(rightWingGeo, wallMaterial);
  rightWing.position.set(roomWidth / 4 + 2.5, wallHeight / 2, backWallZ);
  rightWing.receiveShadow = true;
  group.add(rightWing);

  // 3. Back Wall — Header above central alcove
  const headerGeo = new THREE.BoxGeometry(10, wallHeight - 4.2, wallThickness);
  const header = new THREE.Mesh(headerGeo, wallMaterial);
  header.position.set(0, wallHeight - (wallHeight - 4.2) / 2, backWallZ);
  header.receiveShadow = true;
  group.add(header);

  // 4. Central Architectural Alcove (Recessed Back Wall)
  const nicheBackGeo = new THREE.BoxGeometry(10, 4.2, wallThickness);
  const nicheBack = new THREE.Mesh(nicheBackGeo, accentNicheMaterial);
  nicheBack.position.set(0, 2.1, backWallZ - 0.7);
  nicheBack.receiveShadow = true;
  group.add(nicheBack);

  // Alcove side reveals (Left & Right)
  const nicheSideGeo = new THREE.BoxGeometry(0.7, 4.2, wallThickness);
  const nicheLeft = new THREE.Mesh(nicheSideGeo, accentNicheMaterial);
  nicheLeft.rotation.y = Math.PI / 2;
  nicheLeft.position.set(-5, 2.1, backWallZ - 0.35);
  nicheLeft.receiveShadow = true;
  group.add(nicheLeft);

  const nicheRight = new THREE.Mesh(nicheSideGeo, accentNicheMaterial);
  nicheRight.rotation.y = Math.PI / 2;
  nicheRight.position.set(5, 2.1, backWallZ - 0.35);
  nicheRight.receiveShadow = true;
  group.add(nicheRight);

  // 5. Left Gallery Wall
  const leftWallGeo = new THREE.BoxGeometry(wallThickness, wallHeight, roomDepth);
  const leftWall = new THREE.Mesh(leftWallGeo, wallMaterial);
  leftWall.position.set(-roomWidth / 2, wallHeight / 2, 0);
  leftWall.receiveShadow = true;
  group.add(leftWall);

  // 6. Right Gallery Wall
  const rightWallGeo = new THREE.BoxGeometry(wallThickness, wallHeight, roomDepth);
  const rightWall = new THREE.Mesh(rightWallGeo, wallMaterial);
  rightWall.position.set(roomWidth / 2, wallHeight / 2, 0);
  rightWall.receiveShadow = true;
  group.add(rightWall);

  // 7. Baseboard Architectural Shadow Reveal Joint (Dark 0.05m gap)
  const baseboardLeftGeo = new THREE.BoxGeometry(0.04, 0.06, roomDepth);
  const baseboardLeft = new THREE.Mesh(baseboardLeftGeo, darkRevealMaterial);
  baseboardLeft.position.set(-roomWidth / 2 + 0.18, 0.03, 0);
  group.add(baseboardLeft);

  const baseboardRightGeo = new THREE.BoxGeometry(0.04, 0.06, roomDepth);
  const baseboardRight = new THREE.Mesh(baseboardRightGeo, darkRevealMaterial);
  baseboardRight.position.set(roomWidth / 2 - 0.18, 0.03, 0);
  group.add(baseboardRight);

  const baseboardBackGeo = new THREE.BoxGeometry(roomWidth, 0.06, 0.04);
  const baseboardBack = new THREE.Mesh(baseboardBackGeo, darkRevealMaterial);
  baseboardBack.position.set(0, 0.03, backWallZ + 0.18);
  group.add(baseboardBack);

  return group;
}
