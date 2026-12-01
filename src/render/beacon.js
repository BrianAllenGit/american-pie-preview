// The sky beacon: a soft vertical column of light you can see from anywhere on the map. Additive, unfogged, no depth write.
// Its width and height grow with distance so it never shrinks below a few pixels of the 480 by 270 picture.
import * as THREE from '../three.js';

/** Column size for a given distance in metres. */
export function beaconSize(dist) {
  const d = Math.max(0, dist);
  return { width: 5 + d * 0.012, height: Math.min(900, 160 + d * 0.22) };
}

export function createBeacon() {
  const g = new THREE.CylinderGeometry(1, 1, 1, 10, 1, true);
  g.translate(0, 0.5, 0);
  // brightest at the foot, fading to nothing at the top
  const pos = g.attributes.position, col = new Float32Array(pos.count * 3);
  for (let i = 0; i < pos.count; i++) { const k = Math.pow(1 - pos.getY(i), 1.6); col[i * 3] = k; col[i * 3 + 1] = k; col[i * 3 + 2] = k; }
  g.setAttribute('color', new THREE.BufferAttribute(col, 3));
  const mat = new THREE.MeshBasicMaterial({ color: 0xffe2a0, vertexColors: true, transparent: true, opacity: 0.5, blending: THREE.AdditiveBlending, depthWrite: false, fog: false, side: THREE.DoubleSide });
  const mesh = new THREE.Mesh(g, mat);
  mesh.name = 'beacon'; mesh.renderOrder = 5; mesh.frustumCulled = false; mesh.visible = false;
  return {
    mesh,
    /** Put the column over (x, z), sized for a viewer at (cx, cz). */
    place(x, z, cx, cz, t = 0, reduced = false) {
      const s = beaconSize(Math.hypot(x - cx, z - cz));
      const pulse = reduced ? 1 : 1 + 0.12 * Math.sin(t * 2.2);
      mesh.position.set(x, 0, z);
      mesh.scale.set(s.width * 0.5 * pulse, s.height, s.width * 0.5 * pulse);
      mesh.visible = true;
    },
    hide() { mesh.visible = false; },
  };
}
