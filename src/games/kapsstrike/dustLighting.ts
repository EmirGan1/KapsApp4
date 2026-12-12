import { Mesh } from '@babylonjs/core/Meshes/mesh';
import { MeshBuilder } from '@babylonjs/core/Meshes/meshBuilder';
import { StandardMaterial } from '@babylonjs/core/Materials/standardMaterial';
import { Color3 } from '@babylonjs/core/Maths/math.color';
import type { Scene } from '@babylonjs/core/scene';
import type { Solid } from './types';

// Vertex colours survive static merging and quality changes without another sampler.
export function shadeMasonry(mesh: Mesh, solid: Solid) {
  const positions = mesh.getVerticesData('position');
  if (!positions) return;
  const colors = new Float32Array(positions.length / 3 * 4);
  const masonry = !solid.glow && !solid.label && /^(stone|plaster|concrete|sand|brick)$/.test(solid.surface ?? '');
  const variation = Math.sin(solid.x * 13 + solid.z * 7) * .045;
  for (let i = 0, j = 0; i < positions.length; i += 3, j += 4) {
    const height = positions[i+1] + (solid.kind === 'box' ? solid.h / 2 : 0);
    const base = masonry ? 1 - .32 * Math.min(1, solid.h / 2) * (1 - height / solid.h) : 1;
    colors[j] = base;
    colors[j+1] = base * (masonry ? .965 + variation * .5 : 1);
    colors[j+2] = base * (masonry ? .94 + variation : 1);
    colors[j+3] = 1;
  }
  mesh.setVerticesData('color', colors);
}

export function desertSky(scene: Scene) {
  const dome = MeshBuilder.CreateSphere('dust-sky', { diameter: 390, segments: 16, sideOrientation: Mesh.BACKSIDE }, scene);
  dome.infiniteDistance = true;
  dome.isPickable = false;
  dome.applyFog = false;
  const mat = new StandardMaterial('dust-daylight', scene);
  mat.disableLighting = true;
  mat.emissiveColor = Color3.White();
  dome.material = mat;
  const p = dome.getVerticesData('position')!;
  const colors: number[] = [];
  for (let i = 0; i < p.length; i += 3) {
    const t = Math.sqrt(Math.max(0, p[i+1] / 195));
    colors.push(1 - .81*t, .93 - .46*t, .8 - .06*t, 1);
  }
  dome.setVerticesData('color', colors);
  mat.freeze();
}
