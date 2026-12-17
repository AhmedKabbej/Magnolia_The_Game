import * as THREE from 'three';
import { isTouch } from './device.js';
import { Reflector } from 'three/addons/objects/Reflector.js';

const NOISE_GLSL = /* glsl */ `
  float hash3(vec3 p){ p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
  float vnoise(vec3 x){ vec3 i = floor(x); vec3 f = fract(x); f = f*f*(3.0-2.0*f);
    return mix(mix(mix(hash3(i), hash3(i+vec3(1,0,0)), f.x), mix(hash3(i+vec3(0,1,0)), hash3(i+vec3(1,1,0)), f.x), f.y),
               mix(mix(hash3(i+vec3(0,0,1)), hash3(i+vec3(1,0,1)), f.x), mix(hash3(i+vec3(0,1,1)), hash3(i+vec3(1,1,1)), f.x), f.y), f.z); }
  float fbm3(vec3 p){ float v = 0.0, a = 0.5; for (int i = 0; i < 4; i++){ v += a * vnoise(p); p *= 2.07; a *= 0.5; } return v; }
`;

// ---------- Faisceau lumineux volumétrique (cône additif avec brume animée) ----------
export function createLightCone({ pos, dir, color, angle, energy, length = 4 }) {
  const radius = Math.tan(angle / 2) * length;
  const geo = new THREE.CylinderGeometry(0.02, radius, length, 48, 24, true);
  geo.translate(0, -length / 2, 0);
  const mat = new THREE.ShaderMaterial({
    uniforms: {
      uColor: { value: new THREE.Color(...color) },
      uIntensity: { value: Math.min(2.5, energy / 260) },
      uFlicker: { value: 1 },
      uTime: { value: 0 },
      uLength: { value: length },
    },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending, side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      varying vec3 vLocal; varying vec3 vWorld; varying vec3 vNormalW;
      void main(){ vLocal = position; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz;
        vNormalW = normalize(mat3(modelMatrix) * normal); gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: NOISE_GLSL + /* glsl */ `
      uniform vec3 uColor; uniform float uIntensity, uFlicker, uTime, uLength;
      varying vec3 vLocal; varying vec3 vWorld; varying vec3 vNormalW;
      void main(){
        float along = clamp(-vLocal.y / uLength, 0.0, 1.0);
        vec3 V = normalize(cameraPosition - vWorld);
        float edge = pow(abs(dot(normalize(vNormalW), V)), 1.6);       // bords du cône doux
        float fall = pow(1.0 - along, 1.4) * smoothstep(0.0, 0.08, along);
        float n = fbm3(vWorld * 1.3 + vec3(0.0, -uTime * 0.05, uTime * 0.03));
        n = smoothstep(0.25, 0.8, n);
        float a = edge * edge * fall * (0.25 + 0.9 * n) * uIntensity * uFlicker * 0.07;
        gl_FragColor = vec4(uColor * a, 1.0);
      }`,
  });
  const mesh = new THREE.Mesh(geo, mat);
  mesh.position.set(...pos);
  const d = new THREE.Vector3(...dir).normalize();
  mesh.quaternion.setFromUnitVectors(new THREE.Vector3(0, -1, 0), d);
  mesh.renderOrder = 10;
  mesh.frustumCulled = false;
  return mesh;
}

// ---------- Halo (ampoule, applique) ----------
let haloTex = null;
function getHaloTexture() {
  if (haloTex) return haloTex;
  const c = document.createElement('canvas'); c.width = c.height = 256;
  const g = c.getContext('2d');
  const gr = g.createRadialGradient(128, 128, 0, 128, 128, 128);
  gr.addColorStop(0, 'rgba(255,255,255,1)'); gr.addColorStop(0.12, 'rgba(255,255,255,0.55)');
  gr.addColorStop(0.4, 'rgba(255,255,255,0.12)'); gr.addColorStop(1, 'rgba(255,255,255,0)');
  g.fillStyle = gr; g.fillRect(0, 0, 256, 256);
  haloTex = new THREE.CanvasTexture(c);
  return haloTex;
}
export function createGlow({ pos, color, size = 0.6, strength = 1 }) {
  const m = new THREE.SpriteMaterial({ map: getHaloTexture(), color: new THREE.Color(...color).multiplyScalar(strength), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, toneMapped: true });
  const s = new THREE.Sprite(m); s.position.set(...pos); s.scale.setScalar(size); s.renderOrder = 11;
  s.userData.base = strength; s.userData.color = new THREE.Color(...color);
  return s;
}

// ---------- Nappes de brume (plans de bruit en profondeur → parallaxe) ----------
export function createFogSheets(count = 6, color = new THREE.Color(0.35, 0.45, 0.6)) {
  const group = new THREE.Group();
  for (let i = 0; i < count; i++) {
    const mat = new THREE.ShaderMaterial({
      uniforms: { uTime: { value: 0 }, uColor: { value: color.clone() }, uSeed: { value: Math.random() * 50 }, uAmount: { value: 0.018 } },
      transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `varying vec2 vUv; varying vec3 vWorld; void main(){ vUv = uv; vec4 w = modelMatrix * vec4(position,1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
      fragmentShader: NOISE_GLSL + /* glsl */ `
        uniform float uTime, uSeed, uAmount; uniform vec3 uColor; varying vec2 vUv; varying vec3 vWorld;
        void main(){
          vec2 p = vUv * vec2(3.0, 1.5);
          float n = fbm3(vec3(p + vec2(uTime * 0.02, 0.0), uSeed + uTime * 0.015));
          n = smoothstep(0.35, 0.85, n);
          float edge = smoothstep(0.0, 0.25, vUv.x) * smoothstep(1.0, 0.75, vUv.x) * smoothstep(0.0, 0.3, vUv.y) * smoothstep(1.0, 0.5, vUv.y);
          float low = mix(1.4, 0.4, vUv.y);
          gl_FragColor = vec4(uColor * n * edge * low * uAmount, 1.0);
        }`,
    });
    const m = new THREE.Mesh(new THREE.PlaneGeometry(9, 3.2), mat);
    m.userData.depth = 1.2 + i * 1.1;
    m.renderOrder = 12;
    group.add(m);
  }
  return group;
}

// ---------- Poussière en suspension ----------
export function createDust(count = 700, box = [6, 3, 6]) {
  const g = new THREE.BufferGeometry();
  const p = new Float32Array(count * 3), s = new Float32Array(count);
  for (let i = 0; i < count; i++) {
    p[i * 3] = (Math.random() - 0.5) * box[0]; p[i * 3 + 1] = Math.random() * box[1]; p[i * 3 + 2] = (Math.random() - 0.5) * box[2];
    s[i] = Math.random();
  }
  g.setAttribute('position', new THREE.BufferAttribute(p, 3));
  g.setAttribute('aSeed', new THREE.BufferAttribute(s, 1));
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uColor: { value: new THREE.Color(0.7, 0.8, 1.0) }, uAmount: { value: 1 } },
    transparent: true, depthWrite: false, blending: THREE.AdditiveBlending,
    vertexShader: /* glsl */ `
      attribute float aSeed; uniform float uTime; varying float vA;
      void main(){
        vec3 q = position;
        q.x += sin(uTime * 0.07 + aSeed * 40.0) * 0.25;
        q.y += mod(uTime * 0.012 * (0.3 + aSeed), 3.0) - 0.3 * sin(uTime * 0.1 + aSeed * 9.0);
        q.z += cos(uTime * 0.05 + aSeed * 31.0) * 0.25;
        vec4 mv = modelViewMatrix * vec4(q, 1.0);
        gl_PointSize = clamp((1.0 + aSeed * 1.5) * (2.5 / -mv.z), 0.5, 4.0);
        vA = 0.35 + 0.65 * fract(aSeed * 7.0 + uTime * 0.05);
        gl_Position = projectionMatrix * mv;
      }`,
    fragmentShader: /* glsl */ `uniform vec3 uColor; uniform float uAmount; varying float vA;
      void main(){ float d = length(gl_PointCoord - 0.5); if (d > 0.5) discard; gl_FragColor = vec4(uColor * (1.0 - d * 2.0) * vA * 0.12 * uAmount, 1.0); }`,
  });
  const pts = new THREE.Points(g, mat);
  pts.frustumCulled = false;
  return pts;
}

// ---------- Sol miroir (reflet calculé en temps réel, flou selon la rugosité) ----------
export function createFloorReflection({ size = [8, 8], center = [0, 0, 0], strength = 0.35, roughness = 0.6, tint = [1, 1, 1], res = 0.5 }) {
  const geo = new THREE.PlaneGeometry(size[0], size[1]);
  const shader = {
    name: 'FloorReflection',
    uniforms: {
      color: { value: new THREE.Color(...tint) },
      tDiffuse: { value: null },
      textureMatrix: { value: null },
      uStrength: { value: strength },
      uRough: { value: roughness },
      uTime: { value: 0 },
    },
    vertexShader: /* glsl */ `
      uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vWorld; varying vec2 vPlane;
      void main(){ vUv = textureMatrix * vec4(position, 1.0); vPlane = position.xy; vec4 w = modelMatrix * vec4(position,1.0); vWorld = w.xyz;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: NOISE_GLSL + /* glsl */ `
      uniform vec3 color; uniform sampler2D tDiffuse; uniform float uStrength, uRough, uTime;
      varying vec4 vUv; varying vec3 vWorld; varying vec2 vPlane;
      void main(){
        // rugosité variable (flaques plus brillantes) comme le sol ciré de Blender
        float r = mix(0.15, 1.0, smoothstep(0.35, 0.7, fbm3(vec3(vPlane * 0.7, 3.0)))) * uRough;
        vec2 jitter = (vec2(vnoise(vec3(vPlane * 18.0, 1.0)), vnoise(vec3(vPlane * 18.0, 7.0))) - 0.5) * 0.02 * r;
        vec3 acc = vec3(0.0); float tot = 0.0;
        for (int i = 0; i < 8; i++) {
          float a = float(i) * 2.399; float rad = sqrt(float(i) / 8.0) * 0.03 * r;
          vec2 o = vec2(cos(a), sin(a)) * rad * vec2(0.6, 1.6);
          vec4 uvp = vUv; uvp.xy += (o + jitter) * vUv.w;
          acc += texture2DProj(tDiffuse, uvp).rgb; tot += 1.0;
        }
        vec3 V = normalize(cameraPosition - vWorld);
        float fres = 0.04 + 0.96 * pow(1.0 - clamp(V.y, 0.0, 1.0), 5.0);
        float k = uStrength * mix(0.25, 1.0, fres) * mix(1.0, 0.55, r);
        gl_FragColor = vec4(acc / tot * color * k, 1.0);
      }`,
  };
  const refl = new Reflector(geo, {
    shader, clipBias: 0.003,
    textureWidth: Math.floor(window.innerWidth * res * (isTouch ? 0.7 : 1)), textureHeight: Math.floor(window.innerHeight * res * (isTouch ? 0.7 : 1)),
  });
  refl.material.transparent = true;
  refl.material.blending = THREE.AdditiveBlending;
  refl.material.depthWrite = false;
  refl.rotation.x = -Math.PI / 2;
  refl.position.set(center[0], center[1] + 0.002, center[2]);
  refl.renderOrder = 5;
  return refl;
}
