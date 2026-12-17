import * as THREE from 'three';
import { isTouch } from './device.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { Reflector } from 'three/addons/objects/Reflector.js';
import { createBakedMaterial, createBakedReflectiveMaterial, fog } from './bakedMaterial.js';
import { createDust } from './atmosphere.js';

const BASE = import.meta.env.BASE_URL + 'assets/worlds/';
// réglages artistiques par monde (exposition, bloom)
const WORLD_SETTINGS = {
  // lookLift : regard de base un peu plus haut
  // interact : ce qu'on peut faire au bout du chemin (clic). mat = maillage cliquable (matériau d'origine), box = zone cliquable [centre, taille]
  //   sit   : s'asseoir sur la chaise, regarder les nuages
  //   bench : s'asseoir dans l'abri, des phares approchent au loin… et s'éteignent
  //   ride  : monter à l'avant du train, il part
  collines: { interact: { kind: 'sit', mat: 'BAKED_collines_props' }, lookLift: 0.6, skyRot: 0.27, exposure: 0.15, bloom: { threshold: 1.2, strength: 0.25 }, fogMul: 0.8, fog: 0.0018, saturation: 1.75, contrast: 1.2 },
  arret: { interact: { kind: 'bench', box: [[5.2, 1.35, -30], [3.4, 2.7, 2]], seat: [5.2, 1.27, -30.15], look: [1.8, 1.0, 40] }, textGain: 0.85, exposure: 0.75, bloom: { threshold: 0.9, strength: 0.6 }, saturation: 1.3, contrast: 1.35 },
  train: { interact: { kind: 'ride', mat: 'BAKED_train_props', seat: [0, 8.7, -38.4], look: [0, 7.4, 30] }, skyRot: 0.1, skyMul: 1.9, exposure: 0.15, bloom: { threshold: 1.2, strength: 0.3 }, saturation: 1.3, contrast: 1.15 },
};
const cache = {};
const gltfLoader = new GLTFLoader();
const texLoader = new THREE.TextureLoader();

export function loadWorld(id) {
  if (!cache[id]) cache[id] = buildWorld(id);
  return cache[id];
}

// ciel panoramique (rendu Cycles, encodé log2)
function createSky(tex, exposure) {
  tex.colorSpace = THREE.NoColorSpace; tex.flipY = true;
  tex.mapping = THREE.EquirectangularReflectionMapping;
  tex.minFilter = THREE.LinearFilter; tex.generateMipmaps = false;
  const mat = new THREE.ShaderMaterial({
    uniforms: { uSky: { value: tex }, uExposure: { value: exposure }, uRot: { value: 0 } },
    side: THREE.DoubleSide, depthWrite: false,
    vertexShader: /* glsl */ `varying vec3 vDir; void main(){ vDir = normalize(position); gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uSky; uniform float uExposure, uRot; varying vec3 vDir;
      void main(){
        vec3 d = normalize(vDir);
        float u = atan(d.z, d.x) / 6.2831853 + 0.75 + uRot;   // centre du panorama = -Z (avant de la caméra Blender)
        float v = asin(clamp(d.y, -1.0, 1.0)) / 3.14159265 + 0.5;
        vec3 e = texture2D(uSky, vec2(u, v)).rgb;
        gl_FragColor = vec4(exp2(e * 16.0 - 12.0) * uExposure, 1.0);
      }`,
  });
  const m = new THREE.Mesh(new THREE.SphereGeometry(600, 64, 32), mat);
  m.frustumCulled = false; m.renderOrder = -10;
  return m;
}

// hauteur du terrain : le sol exporté est une grille régulière → interpolation bilinéaire
function makeHeightSampler(meshes) {
  const pts = [];
  for (const m of meshes) {
    m.updateMatrixWorld(true);
    const pos = m.geometry.attributes.position; const v = new THREE.Vector3();
    for (let i = 0; i < pos.count; i++) { v.fromBufferAttribute(pos, i).applyMatrix4(m.matrixWorld); pts.push(v.x, v.y, v.z); }
  }
  let minX = Infinity, maxX = -Infinity, minZ = Infinity, maxZ = -Infinity;
  for (let i = 0; i < pts.length; i += 3) { minX = Math.min(minX, pts[i]); maxX = Math.max(maxX, pts[i]); minZ = Math.min(minZ, pts[i + 2]); maxZ = Math.max(maxZ, pts[i + 2]); }
  const N = 256;
  const grid = new Float32Array(N * N).fill(NaN);
  const sx = (N - 1) / (maxX - minX), sz = (N - 1) / (maxZ - minZ);
  for (let i = 0; i < pts.length; i += 3) {
    const gx = Math.round((pts[i] - minX) * sx), gz = Math.round((pts[i + 2] - minZ) * sz);
    const k = gz * N + gx; grid[k] = isNaN(grid[k]) ? pts[i + 1] : Math.max(grid[k], pts[i + 1]);
  }
  // bouche les trous éventuels (grille source ≠ N)
  for (let pass = 0; pass < 4; pass++) for (let z = 0; z < N; z++) for (let x = 0; x < N; x++) {
    const k = z * N + x; if (!isNaN(grid[k])) continue;
    let acc = 0, c = 0; for (const [dx, dz] of [[1, 0], [-1, 0], [0, 1], [0, -1]]) { const xx = x + dx, zz = z + dz; if (xx >= 0 && zz >= 0 && xx < N && zz < N && !isNaN(grid[zz * N + xx])) { acc += grid[zz * N + xx]; c++; } }
    if (c) grid[k] = acc / c;
  }
  return (x, z) => {
    const fx = (x - minX) * sx, fz = (z - minZ) * sz;
    if (fx < 0 || fz < 0 || fx > N - 1 || fz > N - 1) return null;
    const x0 = Math.floor(fx), z0 = Math.floor(fz), x1 = Math.min(N - 1, x0 + 1), z1 = Math.min(N - 1, z0 + 1), tx = fx - x0, tz = fz - z0;
    const h = (a, b) => grid[b * N + a];
    return (h(x0, z0) * (1 - tx) + h(x1, z0) * tx) * (1 - tz) + (h(x0, z1) * (1 - tx) + h(x1, z1) * tx) * tz;
  };
}

// herbe instanciée animée par le vent (collines)
function createGrass(groundMeshes, area, count = 60000, groundTex = null, groundSize = 420, exposure = 1) {
  const blade = new THREE.PlaneGeometry(0.035, 0.32, 1, 4);
  blade.translate(0, 0.16, 0);
  const pos = blade.attributes.position;
  for (let i = 0; i < pos.count; i++) { const y = pos.getY(i) / 0.32; pos.setX(i, pos.getX(i) * (1 - y * 0.9)); }
  const mat = new THREE.ShaderMaterial({
    uniforms: { uTime: { value: 0 }, uGround: { value: groundTex }, uSize: { value: groundSize }, uExposure: { value: exposure }, ...fog },
    side: THREE.DoubleSide,
    vertexShader: /* glsl */ `
      uniform float uTime, uSize; varying float vH; varying vec3 vWorld; varying float vRnd; varying vec2 vGuv;
      void main(){
        vec4 w = instanceMatrix * vec4(position, 1.0);
        w = modelMatrix * w;
        float h = position.y / 0.32; vH = h;
        vRnd = fract(sin(dot(instanceMatrix[3].xz, vec2(12.9, 78.2))) * 43758.5);
        vGuv = vec2(instanceMatrix[3].x / uSize + 0.5, instanceMatrix[3].z / uSize + 0.5);
        float gust = sin(w.x * 0.35 + uTime * 1.3) * 0.5 + sin(w.z * 0.27 + uTime * 0.9) * 0.5;
        w.x += (gust * 0.12 + sin(uTime * 3.0 + vRnd * 6.28) * 0.02) * h * h;
        w.z += gust * 0.05 * h * h;
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }`,
    fragmentShader: /* glsl */ `
      uniform vec3 uFogColor; uniform float uFogDensity, uFogHeight, uExposure; uniform sampler2D uGround; varying float vH; varying vec3 vWorld; varying float vRnd; varying vec2 vGuv;
      void main(){
        vec3 g = exp2(texture2D(uGround, vGuv).rgb * 16.0 - 12.0) * uExposure;
        // pointes plus claires et plus jaunes (translucidité au soleil), base dans l'ombre
        vec3 c = g * mix(0.35, 1.25, vH) * (0.7 + 0.6 * vRnd);
        c *= mix(vec3(1.0), vec3(1.15, 1.1, 0.75), vH * vRnd);
        float d = distance(cameraPosition, vWorld);
        float f = 1.0 - exp(-uFogDensity * d);
        gl_FragColor = vec4(mix(c, uFogColor, f), 1.0);
      }`,
  });
  const mesh = new THREE.InstancedMesh(blade, mat, count);
  const height = makeHeightSampler(groundMeshes);
  const m4 = new THREE.Matrix4(); const q = new THREE.Quaternion(); const s = new THREE.Vector3(); const p = new THREE.Vector3(); const e = new THREE.Euler();
  let n = 0;
  for (let i = 0; i < count; i++) {
    // densité plus forte près du chemin de caméra
    const u = Math.random(), v = Math.pow(Math.random(), 1.6) * (Math.random() < 0.5 ? -1 : 1);
    const x = area.cx + v * area.hw, z = area.z0 + u * (area.z1 - area.z0);
    const y = height(x, z);
    if (y === null) continue;
    p.set(x, y, z);
    q.setFromEuler(e.set((Math.random() - 0.5) * 0.4, Math.random() * Math.PI, (Math.random() - 0.5) * 0.4));
    s.setScalar(0.6 + Math.random() * 0.9);
    m4.compose(p, q, s); mesh.setMatrixAt(n++, m4);
  }
  mesh.count = n;
  mesh.frustumCulled = false;
  return mesh;
}

// miroir d'eau (train) : reflet net, ondulations légères, teinte du sel
function createMirrorWater({ size = [400, 400], y = 0, strength = 0.92, tint = [1, 0.96, 0.95], base = [0.5, 0.45, 0.48] }) {
  const shader = {
    name: 'MirrorWater',
    uniforms: { color: { value: new THREE.Color(...tint) }, tDiffuse: { value: null }, textureMatrix: { value: null }, uTime: { value: 0 }, uStrength: { value: strength }, uBase: { value: new THREE.Color(...base) }, ...fog },
    vertexShader: /* glsl */ `uniform mat4 textureMatrix; varying vec4 vUv; varying vec3 vWorld; void main(){ vUv = textureMatrix * vec4(position,1.0); vec4 w = modelMatrix * vec4(position,1.0); vWorld = w.xyz; gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform vec3 color, uBase, uFogColor; uniform sampler2D tDiffuse; uniform float uTime, uStrength, uFogDensity; varying vec4 vUv; varying vec3 vWorld;
      void main(){
        vec2 w = vWorld.xz;
        vec2 rip = vec2(sin(w.x * 0.9 + uTime * 0.5) + sin(w.y * 1.3 - uTime * 0.35), cos(w.y * 1.1 + uTime * 0.4) + sin(w.x * 1.7 + uTime * 0.6)) * 0.0007;
        vec4 uv = vUv; uv.xy += rip * vUv.w;
        vec3 refl = texture2DProj(tDiffuse, uv).rgb * color;
        vec3 V = normalize(cameraPosition - vWorld);
        float fres = mix(uStrength * 0.8, 1.0, pow(1.0 - clamp(V.y, 0.0, 1.0), 4.0));
        vec3 c = mix(uBase, refl, fres);
        float d = distance(cameraPosition, vWorld);
        float f = 1.0 - exp(-uFogDensity * d * 0.5);
        gl_FragColor = vec4(mix(c, uFogColor, f * 0.5), 1.0);
      }`,
  };
  const r = new Reflector(new THREE.PlaneGeometry(...size), { shader, clipBias: 0.002, textureWidth: Math.floor(window.innerWidth * (isTouch ? 0.45 : 0.75)), textureHeight: Math.floor(window.innerHeight * (isTouch ? 0.45 : 0.75)) });
  r.rotation.x = -Math.PI / 2; r.position.y = y;
  return r;
}

async function buildWorld(id) {
  const meta = await fetch(BASE + id + '.json').then((r) => r.json());
  const keys = Object.keys(meta.textures || {});
  const [gltf, skyTex, ...texs] = await Promise.all([
    gltfLoader.loadAsync(BASE + id + '.glb'),
    texLoader.loadAsync(BASE + (meta.sky || id + '_sky.jpg')),
    ...keys.map((k) => texLoader.loadAsync(BASE + meta.textures[k])),
  ]);
  const scene = new THREE.Scene();
  const camera = new THREE.PerspectiveCamera(meta.camera.fov || 40, window.innerWidth / window.innerHeight, 0.05, 2000);
  const ws = WORLD_SETTINGS[id] || { exposure: 0.5, bloom: { threshold: 1.4, strength: 0.3 } };
  const exposure = (meta.exposure ?? 1) * ws.exposure;
  const sky = createSky(skyTex, (meta.skyExposure ?? 1) * ws.exposure * (ws.skyMul ?? 1));
  const reflect = meta.reflect || {};
  const mats = Object.fromEntries(keys.map((k, i) => [k, reflect[k]
    ? createBakedReflectiveMaterial(texs[i], skyTex, { exposure, skyExposure: (meta.skyExposure ?? 1) * ws.exposure * (ws.skyMul ?? 1), strength: reflect[k] })
    : createBakedMaterial(texs[i], { exposure })]));
  const matFor = (name) => { const k = keys.find((k) => name.endsWith('_' + k)); return mats[k] || mats[keys[0]]; };
  scene.add(sky);
  const ground = [];
  gltf.scene.traverse((o) => {
    if (!o.isMesh) return;
    if (o.name.startsWith('WATER')) { o.visible = false; return; }
    o.userData.srcMat = (o.material && o.material.name) || '';
    o.material = matFor((o.material && o.material.name) || '');
    if (o.name.startsWith('GROUND') || (o.parent && o.parent.name.startsWith('GROUND'))) ground.push(o);
  });
  scene.add(gltf.scene);
  gltf.scene.updateMatrixWorld(true);

  const extras = { update: () => {} };
  if (meta.water) {
    const w = createMirrorWater(meta.water);
    scene.add(w);
    extras.water = w;
  }
  if (meta.grass && ground.length) {
    const g = createGrass(ground, meta.grass.area, Math.min(meta.grass.count, 60000), mats.ground?.uniforms.uMap.value, meta.grass.groundSize || 420, exposure);
    scene.add(g); extras.grass = g;
  }
  const dust = createDust(500, [30, 6, 60]);
  dust.material.uniforms.uColor.value.setRGB(...(meta.dustColor || [1, 1, 1]));
  dust.material.uniforms.uAmount.value = meta.dustAmount ?? 0.5;
  scene.add(dust);

  const path = new THREE.CatmullRomCurve3(meta.camera.path.map((p) => new THREE.Vector3(...p)));
  const lookPath = new THREE.CatmullRomCurve3(meta.camera.look.map((p) => new THREE.Vector3(...p)));
  const fogColor = new THREE.Color(...meta.fog.color).multiplyScalar(ws.exposure * (ws.fogMul ?? 1));
  let progress = 0, target = 0;
  const tmp = new THREE.Vector3(), tmpL = new THREE.Vector3(), right = new THREE.Vector3();

  // ------------------------------------------------ interaction de fin de chemin (voir WORLD_SETTINGS.interact)
  const ia = ws.interact || null;
  let target3 = null;                       // objet cliquable
  if (ia?.mat) gltf.scene.traverse((o) => { if (!target3 && o.isMesh && o.userData.srcMat === ia.mat) target3 = o; });
  if (ia?.box) {
    target3 = new THREE.Mesh(new THREE.BoxGeometry(...ia.box[1]), new THREE.MeshBasicMaterial({ transparent: true, opacity: 0, depthWrite: false }));
    target3.position.set(...ia.box[0]); scene.add(target3);
  }
  let active = false, k = 0, tA = 0, finished = false;
  const seatPos = new THREE.Vector3(), seatLook = new THREE.Vector3(), fromPos = new THREE.Vector3(), fromLook = new THREE.Vector3();
  if (ia?.kind === 'sit' && target3) {
    const box = new THREE.Box3().setFromObject(target3);
    const c = box.getCenter(new THREE.Vector3());
    seatPos.set(c.x, box.min.y + 1.15, c.z);                     // hauteur des yeux, assis
    const end = path.getPointAt(1, new THREE.Vector3()), endLook = lookPath.getPointAt(1, new THREE.Vector3());
    const dir = endLook.sub(end).setY(0).normalize();             // on garde l'orientation de fin de trajet
    seatLook.copy(seatPos).addScaledVector(dir, 10).add(new THREE.Vector3(0, 14, 0));   // ~55° vers le haut
  } else if (ia?.seat) { seatPos.set(...ia.seat); seatLook.set(...ia.look); }

  // arrêt de bus : deux phares au loin sur la route
  let lights = null;
  if (ia?.kind === 'bench') {
    const c = document.createElement('canvas'); c.width = c.height = 64;
    const g = c.getContext('2d'), grd = g.createRadialGradient(32, 32, 0, 32, 32, 32);
    grd.addColorStop(0, 'rgba(255,255,255,1)'); grd.addColorStop(0.25, 'rgba(255,240,210,0.6)'); grd.addColorStop(1, 'rgba(255,220,180,0)');
    g.fillStyle = grd; g.fillRect(0, 0, 64, 64);
    const mat = new THREE.SpriteMaterial({ map: new THREE.CanvasTexture(c), blending: THREE.AdditiveBlending, depthWrite: false, transparent: true, fog: false });
    mat.color.setRGB(5, 4.6, 4);
    lights = new THREE.Group();
    for (const x of [-0.8, 0.8]) { const sp = new THREE.Sprite(mat); sp.position.x = x; sp.scale.setScalar(2.2); lights.add(sp); }
    lights.visible = false; scene.add(lights);
  }
  // train : le maillage du train (bouge quand il part)
  const train = ia?.kind === 'ride' ? target3 : null;
  const trainZ0 = train ? train.position.z : 0;

  return {
    id, scene, camera, meta, saidDeep: false, saidEnd: false, bloom: ws.bloom, grade: { saturation: ws.saturation ?? 1, contrast: ws.contrast ?? 1.35, textGain: ws.textGain ?? 0.5 },
    interact: target3 && {
      target: target3,
      get active() { return active; },
      get finished() { return finished; },
      kind: ia.kind,
      start() {
        if (active) return;
        active = true; k = 0; tA = 0;
        fromPos.copy(camera.position); camera.getWorldDirection(fromLook).multiplyScalar(10).add(camera.position);
      },
    },
    reset() {
      progress = target = 0; active = finished = false; k = tA = 0;
      if (lights) lights.visible = false;
      if (train) train.position.z = trainZ0;
      this.saidDeep = this.saidEnd = false; fog.uFogColor.value.copy(fogColor); fog.uFogDensity.value = ws.fog ?? meta.fog.density; fog.uFogHeight.value = 40; },
    scroll(d) { if (active) return; target = THREE.MathUtils.clamp(target + d * (meta.camera.speed || 0.35), 0, 1); },
    progress: () => progress,
    // point d'ancrage dans le décor (souvenirs cliquables) : entre le chemin de la caméra et ce qu'elle regarde
    anchor(p, side, out) {
      const a = path.getPointAt(Math.min(1, p), new THREE.Vector3()), b = lookPath.getPointAt(Math.min(1, p), new THREE.Vector3());
      const r = new THREE.Vector3().subVectors(b, a).cross(new THREE.Vector3(0, 1, 0)).normalize();
      return out.lerpVectors(a, b, 0.35).addScaledVector(r, side).add(new THREE.Vector3(0, -0.4, 0));
    },
    resize(w, h) { camera.aspect = w / h; const f = meta.camera.fov || 40; camera.fov = w > h ? f : Math.min(75, f * 1.45); camera.updateProjectionMatrix(); },
    update(dt, t, parallax) {
      fog.uFogColor.value.copy(fogColor); fog.uFogDensity.value = ws.fog ?? meta.fog.density; fog.uFogHeight.value = 40;
      target = Math.min(1, target + dt * (meta.camera.drift ?? 0.004));      // on dérive doucement, même sans toucher
      progress += (target - progress) * Math.min(1, dt * 1.6);
      path.getPointAt(progress, tmp); lookPath.getPointAt(progress, tmpL);
      right.subVectors(tmpL, tmp).cross(new THREE.Vector3(0, 1, 0)).normalize();
      const bob = Math.sin(t * 1.1) * 0.012;
      camera.position.copy(tmp).addScaledVector(right, parallax.x * (meta.camera.parallax ?? 0.35)).add(new THREE.Vector3(0, bob + parallax.y * 0.12, 0));
      tmpL.addScaledVector(right, parallax.x * (meta.camera.parallax ?? 0.35) * 2.2).y += parallax.y * 0.4 + (ws.lookLift ?? 0);
      if (active) {
        // on rejoint la place (≈ 4 s), puis la tête bouge à peine avec la souris
        k = Math.min(1, k + dt / 4); tA += dt;
        const e = k * k * (3 - 2 * k);
        let ride = 0;
        if (train && tA > 5) {           // le train part : accélère, puis file
          const t2 = tA - 5, acc = 1.6, vmax = 26, tv = vmax / acc;
          ride = t2 < tv ? 0.5 * acc * t2 * t2 : 0.5 * acc * tv * tv + vmax * (t2 - tv);
          ride = Math.min(ride, 200);
          train.position.z = trainZ0 + ride;
          if (t2 > 13) finished = true;
        }
        if (lights) {                    // des phares approchent… ralentissent… s'éteignent
          const t2 = tA - 5;
          lights.visible = t2 > 0;
          if (t2 > 0) {
            const a = Math.min(1, t2 / 14), z = 170 - 95 * (1 - Math.pow(1 - a, 3));
            lights.position.set(1.4, 0.75, z);
            const fadeIn = Math.min(1, t2 / 3), fadeOut = 1 - THREE.MathUtils.clamp((t2 - 18) / 4, 0, 1);
            const flick = t2 > 16 ? (Math.random() < 0.15 ? 0.3 : 1) : 1;
            lights.children.forEach((sp) => (sp.material.opacity = fadeIn * fadeOut * flick));
            if (t2 > 22) lights.visible = false;
          }
        }
        const sway = train ? 0.01 : 0.05;
        tmp.copy(seatPos).addScaledVector(right, parallax.x * sway).add(new THREE.Vector3(0, bob * 0.5 + (train && ride > 0 ? Math.sin(tA * 23) * 0.004 : 0), ride));
        tmpL.copy(seatLook).addScaledVector(right, parallax.x * 2).add(new THREE.Vector3(0, parallax.y * 1.5, ride));
        camera.position.lerpVectors(fromPos, tmp, e);
        camera.lookAt(fromLook.clone().lerp(tmpL, e));
      } else camera.lookAt(tmpL);
      sky.material.uniforms.uRot.value = (ws.skyRot ?? 0) + t * (meta.skySpin ?? 0.0012);   // les nuages dérivent
      for (const m of Object.values(mats)) if (m.uniforms.uRot) m.uniforms.uRot.value = sky.material.uniforms.uRot.value;
      if (extras.water) extras.water.material.uniforms.uTime.value = t;
      if (extras.grass) extras.grass.material.uniforms.uTime.value = t;
      dust.material.uniforms.uTime.value = t;
      dust.position.copy(camera.position).setY(0);
      sky.position.copy(camera.position);   // ciel toujours centré (visible aussi dans les reflets)
    },
  };
}
