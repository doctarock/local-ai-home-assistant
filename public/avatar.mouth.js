// Gives an avatar whose mouth is only painted on its texture a mouth that can speak.
//
// Nova's models are single low-polygon meshes without mouth shapes. So when a model loads, its
// face is photographed once from the front, in its rest pose. The shader then draws the mouth area
// from that picture, moving the painted lips apart and filling the gap with teeth and a tongue.
import * as THREE from "/vendor/three/build/three.module.js";
import { SILENCE, VisemeTrack } from "/avatar.visemes.js";

// Where the painted mouth is, in the model's own rest-pose units.
//   x, y: middle of the line between the mouth's corners    halfWidth: middle to corner
//   tilt: how much higher the corner at +x is than y        sag: how far the line dips in the middle
//   up, down: how far the lips may part                     chin: distance from the mouth to the chin
const MOUTHS = {
  "nova.glb": {
    x: 0.0033, y: 1.4574, halfWidth: 0.0207, tilt: 0.0004, sag: 0.0039, up: 0.0035, down: 0.0125, chin: 0.024,
    inside: 0x4b1f45, tongue: 0xc8709a, teeth: 0xf4f2ff
  },
  "astra.glb": {
    x: -0.0012, y: 1.5084, halfWidth: 0.024, tilt: -0.002, sag: 0.0045, up: 0.003, down: 0.0125, chin: 0.03,
    inside: 0x4a1715, tongue: 0xc4615c, teeth: 0xfff4e8
  }
};

// open: how far the lips part; width: of the opening, against the painted mouth;
// teeth and tongue: how much of each shows.
const REST = { open: 0, width: 1, teeth: 0, tongue: 0 };
const SHAPES = {
  [SILENCE]: REST,
  aa: { open: 1, width: 0.86, teeth: 0.45, tongue: 0.7 },
  E: { open: 0.62, width: 0.98, teeth: 0.7, tongue: 0.5 },
  I: { open: 0.4, width: 1.06, teeth: 0.85, tongue: 0.2 },
  O: { open: 0.8, width: 0.58, teeth: 0.1, tongue: 0.35 },
  U: { open: 0.42, width: 0.4, teeth: 0, tongue: 0.1 },
  PP: { open: 0, width: 0.92, teeth: 0, tongue: 0 },
  FF: { open: 0.16, width: 0.84, teeth: 1, tongue: 0 },
  TH: { open: 0.3, width: 0.88, teeth: 0.5, tongue: 1 },
  DD: { open: 0.3, width: 0.88, teeth: 0.8, tongue: 0.6 },
  kk: { open: 0.38, width: 0.84, teeth: 0.5, tongue: 0.2 },
  CH: { open: 0.34, width: 0.58, teeth: 0.9, tongue: 0 },
  SS: { open: 0.22, width: 0.96, teeth: 1, tongue: 0 },
  nn: { open: 0.26, width: 0.86, teeth: 0.7, tongue: 0.6 },
  RR: { open: 0.36, width: 0.66, teeth: 0.3, tongue: 0.5 }
};
const OPENING_SECONDS = 0.035;
const CLOSING_SECONDS = 0.05;
const LIPS_MEET_SECONDS = 0.018; // p, b, m, f and v must visibly close
const PATCH_SIZE = 1024;
const REACH = 2.2; // mouth half-widths the movement fades out over

const VERTEX_HEAD = `
varying vec3 vMouthPosition;
varying float vMouthFacing;
uniform vec4 uMouthPlace;
uniform vec4 uMouthShape;
uniform vec4 uMouthLimits;
`;
const VERTEX_BODY = `
vMouthPosition = position;
vMouthFacing = normal.z;
{
  float side = abs(position.x - uMouthPlace.x) / (uMouthPlace.z * 2.4);
  float below = (uMouthPlace.y - position.y) / uMouthLimits.z;
  float chin = smoothstep(0.25, 1.0, below) * (1.0 - smoothstep(1.15, 1.9, below)) * (1.0 - smoothstep(0.35, 1.0, side));
  chin *= step(uMouthPlace.w - uMouthPlace.z * 2.0, position.z);
  transformed.y -= chin * uMouthShape.x * uMouthLimits.y * 0.35;
}
`;
const FRAGMENT_HEAD = `
varying vec3 vMouthPosition;
varying float vMouthFacing;
uniform sampler2D uMouthPatch;
uniform vec4 uMouthPlace;   // x, y, half width, depth of the face
uniform vec4 uMouthShape;   // open, width, teeth, tongue
uniform vec4 uMouthLimits;  // up, down, chin, sag
uniform float uMouthTilt;
uniform vec3 uMouthInside;
uniform vec3 uMouthTongue;
uniform vec3 uMouthTeeth;

const float SETTLED = 1.75; // half-widths from the middle where the cheeks stop moving

float mouthLine(float u) {
  float inner = clamp(u, -1.0, 1.0);
  return uMouthPlace.y + uMouthTilt * inner - uMouthLimits.w * (1.0 - inner * inner);
}

// rgb and how much of it replaces the model's own texture
vec4 mouthColor() {
  float halfWidth = uMouthPlace.z;
  float u = (vMouthPosition.x - uMouthPlace.x) / halfWidth;
  float open = uMouthShape.x;
  float width = uMouthShape.y;
  float facing = smoothstep(0.0, 0.2, vMouthFacing) * step(uMouthPlace.w - halfWidth * 2.0, vMouthPosition.z);
  float away = length(vec2(u, (vMouthPosition.y - uMouthPlace.y) / halfWidth)) / ${REACH.toFixed(1)};
  float mask = facing * (1.0 - smoothstep(0.85, 1.0, away));
  mask *= smoothstep(0.0, 0.04, open + abs(width - 1.0));
  if (mask <= 0.0) return vec4(0.0);

  // narrow or widen the painted lips, leaving the cheeks where they are
  float side = abs(u);
  float stretched = side < width ? side / width : 1.0 + (side - width) * (SETTLED - 1.0) / (SETTLED - width);
  float across = side < SETTLED ? sign(u) * stretched : u;
  float line = mouthLine(across);
  float gap = sqrt(max(0.0, 1.0 - across * across)) * open;
  float up = uMouthLimits.x * (1.0 + 2.0 * max(0.0, 1.0 - width)); // rounded lips open upwards too
  float top = line + gap * up;
  float bottom = line - gap * uMouthLimits.y;
  float y = vMouthPosition.y;

  // above and below the gap, the picture slides with the lips and settles further out
  float source = y;
  if (y > top) {
    source = y - (top - line) * (1.0 - smoothstep(0.0, up * 3.0, y - top));
  } else if (y < bottom) {
    source = y + (line - bottom) * (1.0 - smoothstep(0.0, uMouthLimits.y * 1.9, bottom - y));
  } else {
    source = line;
  }
  float nearLips = 1.0 - smoothstep(0.15, 0.6, max(y - top, bottom - y) / halfWidth);
  float wide = mix(u, across, nearLips);
  vec2 from = vec2(wide, (source - uMouthPlace.y) / halfWidth) / ${(REACH * 2).toFixed(1)} + 0.5;
  vec3 color = texture2D(uMouthPatch, from).rgb;

  float height = max(top - bottom, 1e-6);
  float edge = min(top - y, y - bottom);
  float soft = max(fwidth(y), 1e-5);
  float inside = smoothstep(-soft * 0.5, soft, edge) * smoothstep(soft * 0.5, soft * 2.0, height);
  if (inside > 0.0) {
    vec3 cavity = uMouthInside * mix(0.65, 1.0, clamp((top - y) / height, 0.0, 1.0));
    float tongueTop = bottom + height * (0.15 + 0.42 * uMouthShape.w) * (1.0 - 0.7 * across * across);
    cavity = mix(cavity, uMouthTongue, smoothstep(-soft, soft, tongueTop - y) * step(0.05, uMouthShape.w));
    float teethDepth = min(height * 0.75, uMouthLimits.y * 0.28) * uMouthShape.z * (1.0 - 0.5 * across * across);
    cavity = mix(cavity, uMouthTeeth, smoothstep(-soft, soft, y - (top - teethDepth)) * step(0.05, uMouthShape.z));
    // a fine dark edge, so that pale teeth stand out from pale skin
    cavity = mix(uMouthInside, cavity, smoothstep(0.0, halfWidth * 0.045 + soft, top - y));
    color = mix(color, cavity, inside);
  }
  return vec4(color, mask);
}
`;

function photographFace(renderer, mesh, mouth) {
  const reach = mouth.halfWidth * REACH;
  const texture = mesh.material.map || mesh.material.emissiveMap;
  const target = new THREE.WebGLRenderTarget(PATCH_SIZE, PATCH_SIZE, {
    type: THREE.HalfFloatType,
    generateMipmaps: true,
    minFilter: THREE.LinearMipmapLinearFilter,
    anisotropy: 4
  });
  const material = new THREE.MeshBasicMaterial({ map: texture });
  const still = new THREE.Mesh(mesh.geometry, material);
  const scene = new THREE.Scene();
  scene.add(still);
  const camera = new THREE.OrthographicCamera(-reach, reach, reach, -reach, 0.01, 10);
  camera.position.set(mouth.x, mouth.y, 5);
  const previousTarget = renderer.getRenderTarget();
  renderer.setRenderTarget(target);
  renderer.clear();
  renderer.render(scene, camera);
  renderer.setRenderTarget(previousTarget);
  material.dispose();
  return target;
}

function faceDepth(mesh, mouth) {
  const still = new THREE.Mesh(mesh.geometry, new THREE.MeshBasicMaterial({ side: THREE.DoubleSide }));
  const ray = new THREE.Raycaster(new THREE.Vector3(mouth.x, mouth.y, 5), new THREE.Vector3(0, 0, -1));
  const hit = ray.intersectObject(still)[0];
  still.material.dispose();
  return hit ? hit.point.z : null;
}

/** Adds a mouth to a loaded avatar. Returns null for a model whose mouth position isn't known. */
export function createAvatarMouth({ renderer, model, modelPath }) {
  const name = String(modelPath || "").split(/[?#]/)[0].split("/").pop().toLowerCase();
  const mouth = Object.hasOwn(MOUTHS, name) ? MOUTHS[name] : null;
  let mesh = null;
  model?.traverse((node) => {
    if (!mesh && node.isSkinnedMesh) mesh = node;
  });
  if (!mouth || !mesh || !(mesh.material?.map || mesh.material?.emissiveMap)) return null;
  const depth = faceDepth(mesh, mouth);
  if (depth === null) return null;

  const patch = photographFace(renderer, mesh, mouth);
  const shape = { ...REST };
  const uniforms = {
    uMouthPatch: { value: patch.texture },
    uMouthPlace: { value: new THREE.Vector4(mouth.x, mouth.y, mouth.halfWidth, depth) },
    uMouthShape: { value: new THREE.Vector4(0, 1, 0, 0) },
    uMouthLimits: { value: new THREE.Vector4(mouth.up, mouth.down, mouth.chin, mouth.sag) },
    uMouthTilt: { value: mouth.tilt },
    uMouthInside: { value: new THREE.Color(mouth.inside) },
    uMouthTongue: { value: new THREE.Color(mouth.tongue) },
    uMouthTeeth: { value: new THREE.Color(mouth.teeth) }
  };
  mesh.material.onBeforeCompile = (shader) => {
    Object.assign(shader.uniforms, uniforms);
    shader.vertexShader = VERTEX_HEAD + shader.vertexShader.replace("#include <begin_vertex>", `#include <begin_vertex>\n${VERTEX_BODY}`);
    shader.fragmentShader = FRAGMENT_HEAD + shader.fragmentShader
      .replace("#include <map_fragment>", `#include <map_fragment>
        vec4 speakingMouth = mouthColor();
        diffuseColor.rgb = mix(diffuseColor.rgb, speakingMouth.rgb, speakingMouth.a);`)
      .replace("#include <emissivemap_fragment>", `#include <emissivemap_fragment>
        #ifdef USE_EMISSIVEMAP
          totalEmissiveRadiance = mix(totalEmissiveRadiance, emissive * speakingMouth.rgb, speakingMouth.a);
        #endif`);
  };
  mesh.material.customProgramCacheKey = () => "nova-speaking-mouth";
  mesh.material.needsUpdate = true;

  let track = null;
  let pace = 1;
  const seconds = () => performance.now() / 1000;

  return {
    speak(text, rate = 1) {
      track = new VisemeTrack(text, { rate, pace, now: seconds() });
    },
    reachedWord(charIndex) {
      track?.reachedWord(charIndex, seconds());
    },
    stop() {
      if (track) pace = track.pace;
      track = null;
    },
    update(delta) {
      const name = track ? track.shapeAt(seconds()) : SILENCE;
      const target = SHAPES[name] || REST;
      const time = name === "PP" || name === "FF"
        ? LIPS_MEET_SECONDS
        : target.open > shape.open ? OPENING_SECONDS : CLOSING_SECONDS;
      const step = 1 - Math.exp(-Math.max(0, delta) / time);
      for (const key of Object.keys(REST)) shape[key] += (target[key] - shape[key]) * step;
      uniforms.uMouthShape.value.set(shape.open, shape.width, shape.teeth, shape.tongue);
    },
    hold(name) { // for previews
      const held = SHAPES[name] || REST;
      uniforms.uMouthShape.value.set(held.open, held.width, held.teeth, held.tongue);
    },
    dispose() {
      patch.dispose();
    }
  };
}
