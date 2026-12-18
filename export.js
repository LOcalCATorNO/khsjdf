import { Scene } from 'three';
import { GLTFExporter } from 'three/addons/exporters/GLTFExporter.js';
import { createAvatar } from './model.js';
import { clipFor } from './motion.js';
export async function makeGLB() {
  let a = createAvatar();
  const clip = clipFor(a);
  for (let mesh of a.rigMeshes) {
    if (mesh.userData.outline) a.root.remove(mesh);
    if (mesh.morphTargetInfluences) mesh.morphTargetInfluences.fill(0);
  }
  a.skeleton.pose();
  a.root.updateMatrixWorld(true);
  // Convert cm to metres on both geometry and bind pose, keeping the root neutral.
  for (let mesh of a.rigMeshes) {
    if (mesh.userData.outline) continue;
    const g = mesh.geometry;
    g.scale(0.01, 0.01, 0.01);
    g.translate(0, 1.32, 0);
    const { skinIndex, skinWeight, normal } = g.attributes;
    for (let i = 0; i < skinIndex.array.length; i++) if (skinWeight.array[i] === 0) skinIndex.array[i] = 0;
    for (let j = 0; j < normal.count; j++)
      if (Math.hypot(normal.getX(j), normal.getY(j), normal.getZ(j)) < 0.5) normal.setXYZ(j, 0, 1, 0);
    for (const attr of g.morphAttributes.position || [])
      for (let j = 0; j < attr.array.length; j++) attr.array[j] *= 0.01;
  }
  for (let b of a.bones) b.position.multiplyScalar(0.01);
  a.joints.pelvis.position.y += 1.32;
  for (let track of clip.tracks)
    if (track.name.endsWith('.position')) track.values = track.values.map((x) => x * 0.01);
  a.root.updateMatrixWorld(true);
  a.skeleton.calculateInverses();
  const scene = new Scene();
  scene.add(...a.root.children);
  scene.updateMatrixWorld(true);
  const data = await new GLTFExporter().parseAsync(scene, { binary: true, animations: [clip] });
  for (let r of a.rigMeshes) {
    r.geometry.dispose();
    r.material.dispose();
  }
  a.skeleton.dispose();
  return data;
}
