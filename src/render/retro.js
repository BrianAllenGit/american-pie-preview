// The 90s movie look: the world renders at 480 by 270, then one full-screen pass upscales it with nearest
// filtering, grades it warm, adds grain and a vignette, and dithers to 5 bits per channel with a 4 by 4 Bayer matrix.
import * as THREE from '../three.js';

export const BAYER4 = [0, 8, 2, 10, 12, 4, 14, 6, 3, 11, 1, 9, 15, 7, 13, 5].map((v) => v / 16);

/** The two looks. levels is the colour steps per channel (31 is 5 bits, 15 is 4 bits); grain is the film grain strength. */
export const LOOKS = Object.freeze({
  classic: { levels: 31, grain: 1 },
  modern: { levels: 15, grain: 0.4 },
});

/** JS mirror of the shader's quantize step. */
export function quantize(v, bits) {
  const n = 2 ** bits - 1;
  return Math.round(v * n) / n;
}

export const POST_VERT = /* glsl */ `
out vec2 vUv;
void main() { vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }
`;

export const POST_FRAG = /* glsl */ `
precision highp float;
uniform sampler2D tDiffuse;
uniform vec2 uRes;
uniform vec2 uOut;
uniform float uTime;
uniform float uGrain;
uniform float uLetterbox;
uniform float uReduced;
uniform float uLevels;
in vec2 vUv;
out vec4 outColor;
const float B[16] = float[16](${BAYER4.map((v) => v.toFixed(4)).join(', ')});
float hash(vec2 p) { p = fract(p * vec2(123.34, 456.21)); p += dot(p, p + 45.32); return fract(p.x * p.y); }
void main() {
  vec2 px = floor(vUv * uRes);
  vec3 c = texture(tDiffuse, (px + 0.5) / uRes).rgb;
  c = pow(max(c, 0.0), vec3(1.0 / 2.2));            // linear to display
  float l = dot(c, vec3(0.299, 0.587, 0.114));
  c += vec3(0.0, 0.035, 0.05) * (1.0 - l) * (1.0 - l); // lift shadows toward teal
  c = mix(c, c * vec3(1.07, 0.99, 0.82), smoothstep(0.35, 1.0, l)); // highlights toward amber
  float t = uReduced > 0.5 ? 0.0 : floor(uTime * 24.0);
  c += (hash(px + t * 17.0) - 0.5) * 0.09 * uGrain;
  vec2 d = vUv - 0.5;
  c *= 1.0 - 0.42 * pow(length(d * vec2(1.0, 0.8)) * 1.35, 2.4);
  int bi = int(mod(px.x, 4.0)) + 4 * int(mod(px.y, 4.0));
  c += (B[bi] - 0.5) / uLevels;
  c = floor(clamp(c, 0.0, 1.0) * uLevels + 0.5) / uLevels;   // 5 bits per channel (classic) or 4 (modern retro)
  if (uLetterbox > 0.5) {
    float aspect = uOut.x / uOut.y;
    float bar = aspect < 2.39 ? (1.0 - aspect / 2.39) * 0.5 : 0.0;
    if (vUv.y < bar || vUv.y > 1.0 - bar) c = vec3(0.0);
  }
  outColor = vec4(c, 1.0);
}
`;

// One shared switch for vertex snapping, so reduced motion turns it off everywhere at once.
export const SNAP = { value: 1 };

/**
 * A Lambert material whose vertices snap to a coarse screen grid (the PS1 wobble).
 * snap: false is for flat ground-level surfaces (the ground, roads, lots). Snapping moves a vertex on screen but not in depth,
 * so a road vertex that moves while the ground plane's far corners move differently lets the ground cover the road
 * (measured: with snap on, Main Street vanished under the grass). Those surfaces get a depth offset instead.
 * depthBias: how far in front of the ground this surface is drawn, in polygon-offset units (more negative is nearer).
 */
export function retroMaterial(params = {}, { snap = [160, 90], depthBias = 0 } = {}) {
  const m = new THREE.MeshLambertMaterial(params);
  m.userData.snap = snap !== false;
  if (depthBias) { m.polygonOffset = true; m.polygonOffsetFactor = depthBias; m.polygonOffsetUnits = depthBias; }
  if (snap === false) return m;
  m.onBeforeCompile = (shader) => {
    shader.uniforms.uSnap = SNAP;
    shader.uniforms.uSnapRes = { value: new THREE.Vector2(snap[0], snap[1]) };
    shader.vertexShader = 'uniform float uSnap;\nuniform vec2 uSnapRes;\n' + shader.vertexShader.replace(
      '#include <project_vertex>',
      '#include <project_vertex>\nif (uSnap > 0.5 && gl_Position.w > 0.0) { vec2 ndc = gl_Position.xy / gl_Position.w; ndc = floor(ndc * uSnapRes + 0.5) / uSnapRes; gl_Position.xy = ndc * gl_Position.w; }',
    );
  };
  m.customProgramCacheKey = () => `retro-${snap[0]}x${snap[1]}`;
  return m;
}

export function createRetro(renderer, { width = 480, height = 270 } = {}) {
  const target = new THREE.WebGLRenderTarget(width, height, { minFilter: THREE.NearestFilter, magFilter: THREE.NearestFilter, depthBuffer: true });
  const mat = new THREE.ShaderMaterial({
    glslVersion: THREE.GLSL3,
    vertexShader: POST_VERT, fragmentShader: POST_FRAG,
    uniforms: {
      tDiffuse: { value: target.texture }, uRes: { value: new THREE.Vector2(width, height) }, uOut: { value: new THREE.Vector2(1280, 720) },
      uTime: { value: 0 }, uGrain: { value: 1 }, uLevels: { value: LOOKS.classic.levels }, uLetterbox: { value: 0 }, uReduced: { value: 0 },
    },
    depthTest: false, depthWrite: false,
  });
  let lookNow = LOOKS.classic;
  const quad = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), mat);
  quad.frustumCulled = false;
  const postScene = new THREE.Scene();
  postScene.add(quad);
  const postCam = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
  return {
    target,
    render(scene, camera, timeSec) {
      mat.uniforms.uTime.value = timeSec;
      renderer.setRenderTarget(target);
      renderer.render(scene, camera);
      renderer.setRenderTarget(null);
      renderer.render(postScene, postCam);
    },
    setOptions({ grain, letterbox, reducedMotion, lighter, look } = {}) {
      if (look !== undefined) { lookNow = LOOKS[look] || LOOKS.classic; mat.uniforms.uLevels.value = lookNow.levels; }
      if (grain !== undefined || lighter !== undefined || look !== undefined) mat.uniforms.uGrain.value = lighter || grain === false ? 0 : lookNow.grain;
      if (letterbox !== undefined) mat.uniforms.uLetterbox.value = letterbox ? 1 : 0;
      if (reducedMotion !== undefined) { mat.uniforms.uReduced.value = reducedMotion ? 1 : 0; SNAP.value = reducedMotion ? 0 : 1; }
    },
    resize(w, h) { mat.uniforms.uOut.value.set(w, h); },
    /** Re-shape the low-res world target (a phone is tall or wide, not 16 by 9). Grain and dither follow the new size. */
    setSize(w, h) {
      if (target.width === w && target.height === h) return;
      target.setSize(w, h);
      mat.uniforms.uRes.value.set(w, h);
    },
  };
}
