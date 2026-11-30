import * as THREE from 'three';

export function createShowroomFloor(): THREE.Group {
  const group = new THREE.Group();
  group.name = 'ShowroomFloor';

  // Procedural polished concrete canvas texture with subtle stone aggregate and panel grid lines
  const canvas = document.createElement('canvas');
  canvas.width = 1024;
  canvas.height = 1024;
  const ctx = canvas.getContext('2d');

  if (ctx) {
    // Base concrete tone: light neutral architectural stone
    ctx.fillStyle = '#E8E5DD';
    ctx.fillRect(0, 0, 1024, 1024);

    // Subtle stone aggregate noise
    for (let i = 0; i < 40000; i++) {
      const x = Math.random() * 1024;
      const y = Math.random() * 1024;
      const radius = Math.random() * 1.5;
      const shade = Math.floor(200 + Math.random() * 45);
      ctx.fillStyle = `rgba(${shade}, ${shade - 2}, ${shade - 5}, 0.22)`;
      ctx.beginPath();
      ctx.arc(x, y, radius, 0, Math.PI * 2);
      ctx.fill();
    }

    // Architectural floor tile joints: 4 panels with slim dark reveal lines
    ctx.strokeStyle = 'rgba(70, 75, 85, 0.28)';
    ctx.lineWidth = 2;
    ctx.beginPath();
    ctx.moveTo(512, 0);
    ctx.lineTo(512, 1024);
    ctx.moveTo(0, 512);
    ctx.lineTo(1024, 512);
    ctx.stroke();

    // Subtle edge border
    ctx.strokeStyle = 'rgba(70, 75, 85, 0.15)';
    ctx.lineWidth = 1;
    ctx.strokeRect(0, 0, 1024, 1024);
  }

  const texture = new THREE.CanvasTexture(canvas);
  texture.wrapS = THREE.RepeatWrapping;
  texture.wrapT = THREE.RepeatWrapping;
  texture.repeat.set(3, 3);

  // Polished stone PBR material with subtle specular reflection and soft roughness
  const floorMaterial = new THREE.MeshStandardMaterial({
    map: texture,
    roughness: 0.28,
    metalness: 0.14,
    color: new THREE.Color(0xF0EDE6),
  });

  const floorGeometry = new THREE.PlaneGeometry(24, 20);
  const floorMesh = new THREE.Mesh(floorGeometry, floorMaterial);
  floorMesh.rotation.x = -Math.PI / 2;
  floorMesh.position.y = 0;
  floorMesh.receiveShadow = true;
  group.add(floorMesh);

  // Subtle contact plinth below showroom center to anchor the room
  const rugGeometry = new THREE.PlaneGeometry(12, 8);
  const rugMaterial = new THREE.MeshStandardMaterial({
    color: new THREE.Color(0xDFDAD0),
    roughness: 0.75,
    metalness: 0.05,
  });
  const centerPlinth = new THREE.Mesh(rugGeometry, rugMaterial);
  centerPlinth.rotation.x = -Math.PI / 2;
  centerPlinth.position.set(0, 0.002, 0.5);
  centerPlinth.receiveShadow = true;
  group.add(centerPlinth);

  return group;
}
