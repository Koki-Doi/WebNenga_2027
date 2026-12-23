import * as THREE from 'three';

// 共有可能な静的形状。扉などのアニメーションは Mesh / Group 側で行う。
const geometries = new Map();
export function sharedGeometry(key, create) {
  if (!geometries.has(key)) geometries.set(key, create());
  return geometries.get(key);
}

// 折り目で頂点を分離し、紙の山と谷に独立した法線を持たせる。
export function fanSectorGeometry(ri, ro, a1, a2, segments, pleat) {
  const positions = [], uvs = [];
  const vertex = (i, outer) => {
    const t = i / segments;
    const a = a1 + (a2 - a1) * t;
    const r = outer ? ro : ri;
    const z = (i % 2 ? pleat : -pleat) * (outer ? 1 : ri / ro);
    positions.push(Math.cos(a) * r, Math.sin(a) * r, z);
    uvs.push(1 - t, outer ? 1 : 0);
  };
  for (let i = 0; i < segments; i++) {
    for (const [j, outer] of [[i, false], [i, true], [i + 1, false],
      [i, true], [i + 1, true], [i + 1, false]]) vertex(j, outer);
  }
  const geometry = new THREE.BufferGeometry();
  geometry.setAttribute('position', new THREE.Float32BufferAttribute(positions, 3));
  geometry.setAttribute('uv', new THREE.Float32BufferAttribute(uvs, 2));
  geometry.computeVertexNormals();
  return geometry;
}
