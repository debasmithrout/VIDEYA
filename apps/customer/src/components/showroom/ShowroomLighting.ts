import * as THREE from 'three';

export interface ShowroomLights {
  group: THREE.Group;
  spotCenter: THREE.SpotLight;
  spotLeft: THREE.SpotLight;
  spotRight: THREE.SpotLight;
  accentBlue: THREE.SpotLight;
}

export function createShowroomLighting(): ShowroomLights {
  const group = new THREE.Group();
  group.name = 'ShowroomLighting';

  // 1. Ambient Warm-Neutral Fill
  const ambientLight = new THREE.AmbientLight(0xF4F1EA, 0.82);
  group.add(ambientLight);

  // 2. Main Key Directional Sunlight / Gallery Skylight Flood
  const keyLight = new THREE.DirectionalLight(0xFFFFFF, 1.35);
  keyLight.position.set(5.5, 9.5, 7.0);
  keyLight.castShadow = true;
  keyLight.shadow.mapSize.width = 2048;
  keyLight.shadow.mapSize.height = 2048;
  keyLight.shadow.camera.near = 1.0;
  keyLight.shadow.camera.far = 28.0;
  keyLight.shadow.camera.left = -9.0;
  keyLight.shadow.camera.right = 9.0;
  keyLight.shadow.camera.top = 9.0;
  keyLight.shadow.camera.bottom = -4.0;
  keyLight.shadow.bias = -0.00018;
  group.add(keyLight);

  // 3. Central Track Spotlight (Aimed at Center Position 1: Kuro Blazer)
  const spotCenter = new THREE.SpotLight(0xFFFFFF, 2.4, 18, Math.PI / 6, 0.48, 1.2);
  spotCenter.position.set(0, 5.4, 1.8);
  spotCenter.castShadow = true;
  spotCenter.shadow.mapSize.width = 1024;
  spotCenter.shadow.mapSize.height = 1024;
  spotCenter.shadow.bias = -0.00015;
  const targetCenter = new THREE.Object3D();
  targetCenter.position.set(0, 1.3, -0.2);
  group.add(targetCenter);
  spotCenter.target = targetCenter;
  group.add(spotCenter);

  // 4. Left Track Spotlight (Aimed at Left Position 2: Vortex Puffer Jacket)
  const spotLeft = new THREE.SpotLight(0xFFFFFF, 2.0, 18, Math.PI / 6.5, 0.5, 1.2);
  spotLeft.position.set(-3.8, 5.4, 1.8);
  spotLeft.castShadow = true;
  spotLeft.shadow.mapSize.width = 1024;
  spotLeft.shadow.mapSize.height = 1024;
  spotLeft.shadow.bias = -0.00015;
  const targetLeft = new THREE.Object3D();
  targetLeft.position.set(-3.8, 1.3, -0.2);
  group.add(targetLeft);
  spotLeft.target = targetLeft;
  group.add(spotLeft);

  // 5. Right Track Spotlight (Aimed at Right Position 3: Kuro Fisherman Sweater)
  const spotRight = new THREE.SpotLight(0xFFFFFF, 2.0, 18, Math.PI / 6.5, 0.5, 1.2);
  spotRight.position.set(3.8, 5.4, 1.8);
  spotRight.castShadow = true;
  spotRight.shadow.mapSize.width = 1024;
  spotRight.shadow.mapSize.height = 1024;
  spotRight.shadow.bias = -0.00015;
  const targetRight = new THREE.Object3D();
  targetRight.position.set(3.8, 1.3, -0.2);
  group.add(targetRight);
  spotRight.target = targetRight;
  group.add(spotRight);

  // 6. Subtle Electric Blue Architectural Accent Pin-Spot
  // Grazes the rear architectural alcove without tinting the garments or floor blue
  const accentBlue = new THREE.SpotLight(0x0047FF, 0.65, 16, Math.PI / 4, 0.75, 1.5);
  accentBlue.position.set(0, 4.8, -3.5);
  const targetBlue = new THREE.Object3D();
  targetBlue.position.set(0, 2.5, -8.5);
  group.add(targetBlue);
  accentBlue.target = targetBlue;
  group.add(accentBlue);

  return {
    group,
    spotCenter,
    spotLeft,
    spotRight,
    accentBlue,
  };
}
