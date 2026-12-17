import * as THREE from 'three';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { createBakedMaterial, fog } from './bakedMaterial.js';
import { createScreenMaterial } from './shaders/crtScreen.js';
import { createLightCone, createGlow, createDust, createFloorReflection } from './atmosphere.js';
import { makeFlicker } from './flicker.js';

const BASE = import.meta.env.BASE_URL + 'assets/rooms/';

// Réglages artistiques par salle (complètent les métadonnées exportées par Blender)
export const ROOM_SETTINGS = {
  s01: {
    title: 'RÉGIE', fogColor: [0.006, 0.009, 0.014], fogDensity: 0.08, exposure: 0.8,
    floor: { size: [8, 8], center: [0, 0, 0], strength: 0.5, roughness: 0.55 },
    coneScale: { S01_Douche: 0.35, S01_Spot_Rouge: 1.4 },
  },
  s02: {
    title: 'CANAL 2', fogColor: [0.008, 0.007, 0.011], fogDensity: 0.07, exposure: 0.8,
    floor: { size: [8, 8], center: [0, 0, 0], strength: 0.45, roughness: 0.55 },
    coneScale: {},
  },
  s03: {
    title: 'MÉMOIRE', fogColor: [0.009, 0.013, 0.02], fogDensity: 0.065, exposure: 0.55,
    floor: { size: [10, 10], center: [0, 0, 0], strength: 0.6, roughness: 0.5 },
    coneScale: {},
  },
};

// « 12:00 » vert du magnétoscope déréglé (comme dans l'intro)
let clockTex = null;
function clockTexture() {
  if (clockTex) return clockTex;
  const c = document.createElement('canvas'); c.width = 256; c.height = 192;
  const g = c.getContext('2d');
  g.fillStyle = '#020403'; g.fillRect(0, 0, 256, 192);
  g.font = "400 96px VT323, ui-monospace, monospace"; g.textAlign = 'center'; g.textBaseline = 'middle';
  g.shadowColor = '#5dff86'; g.shadowBlur = 18; g.fillStyle = '#9dffb0';
  g.translate(0, 192); g.scale(1, -1);   // les UV des écrans sont inversées verticalement
  g.fillText('12:00', 128, 100);
  clockTex = new THREE.CanvasTexture(c); clockTex.colorSpace = THREE.SRGBColorSpace;
  return clockTex;
}

const loader = new GLTFLoader();
const texLoader = new THREE.TextureLoader();

export async function loadRoom(prefix, manager) {
  const [gltf, meta, texRoom, texProps] = await Promise.all([
    loader.loadAsync(BASE + prefix + '.glb'),
    fetch(BASE + prefix + '.json').then((r) => r.json()),
    texLoader.loadAsync(BASE + prefix + '_room.jpg'),
    texLoader.loadAsync(BASE + prefix + '_props.jpg'),
  ]);
  manager?.tick?.();
  return new Room(prefix, gltf, meta, texRoom, texProps);
}

const RED = [1.0, 0.02, 0.006];   // le bon écran
const GREY = [0.6, 0.6, 0.62];    // tous les autres

class Room {
  constructor(prefix, gltf, meta, texRoom, texProps) {
    this.prefix = prefix;
    this.meta = meta;
    this.settings = ROOM_SETTINGS[prefix];
    this.group = new THREE.Group();
    this.group.name = prefix;
    const st = this.settings;
    const exposure = st.exposure * Math.pow(2, meta.exposure || 0);
    this.matRoom = createBakedMaterial(texRoom, { exposure });
    this.matProps = createBakedMaterial(texProps, { exposure });
    this.screens = [];
    this.movers = {};
    const screenMeta = Object.fromEntries((meta.screens || []).map((s) => [s.name, s]));
    const root = gltf.scene;
    const toAdd = [];
    root.traverse((o) => {
      if (!o.isMesh) return;
      const name = o.name.startsWith('SCREEN__') ? o.name : (o.parent && o.parent.name.startsWith('SCREEN__') ? o.parent.name : o.name);
      if (name.startsWith('SCREEN__')) {
        const sm = screenMeta[name] || {};
        const mat = createScreenMaterial({ tint: sm.tint, intensity: (sm.intensity ?? 1) * 1.15, style: sm.style ?? 0.2 });
        o.material = mat;
        o.userData.screen = { name, world: null, meta: sm };   // voir assignWorld()
        this.screens.push(o);
      } else {
        const matName = (o.material && o.material.name) || '';
        o.material = matName.includes('_room') ? this.matRoom : this.matProps;
      }
    });
    // objets mobiles (chaise, télés) : pivot centré pour les rotations « fausses »
    for (const child of [...root.children]) {
      if (child.name.startsWith('CHAISE__') || child.name.startsWith('TV__')) {
        const box = new THREE.Box3().setFromObject(child);
        const c = box.getCenter(new THREE.Vector3());
        const pivot = new THREE.Group(); pivot.name = 'PIVOT_' + child.name;
        pivot.position.set(c.x, box.min.y, c.z);
        root.add(pivot);
        pivot.attach(child);
        pivot.userData.base = { pos: pivot.position.clone(), rot: pivot.rotation.clone() };
        pivot.userData.box = box;
        this.movers[child.name] = pivot;
      }
    }
    // Dans les .glb, les SCREEN__ sont à la racine, pas sous leur TV__ : quand une télé bouge (applyLoop),
    // son écran restait sur place et traversait la carcasse (écran à moitié noir, bord courbe).
    // On rattache chaque écran au pivot de la télé qui le contient (les noms ne concordent pas toujours).
    root.updateMatrixWorld(true);
    const tvPivots = Object.entries(this.movers).filter(([k]) => k.startsWith('TV__')).map(([, p]) => p);
    for (const s of this.screens) {
      let node = s; while (node.parent && node.parent !== root && !node.name.startsWith('SCREEN__')) node = node.parent;
      const c = new THREE.Box3().setFromObject(s).getCenter(new THREE.Vector3());
      let best = null, bestD = Infinity;
      for (const p of tvPivots) {
        const b = p.userData.box;
        if (!b.clone().expandByScalar(0.08).containsPoint(c)) continue;
        const d = b.getCenter(new THREE.Vector3()).distanceTo(c);
        if (d < bestD) { bestD = d; best = p; }
      }
      if (best) { best.attach(node); s.userData.tvPivot = best; }
      // centre/normale de l'écran dans son repère local : la caméra plonge au bon endroit même si la télé a bougé
      const sm = s.userData.screen.meta;
      s.updateMatrixWorld(true);
      s.userData.localCenter = s.worldToLocal(sm.center ? new THREE.Vector3(...sm.center) : c.clone());
      s.userData.localNormal = new THREE.Vector3(...(sm.normal || [0, 0, 1])).transformDirection(s.matrixWorld.clone().invert());
    }
    this.group.add(root);

    // brume volumétrique : faisceaux + halos
    this.cones = [];
    for (const s of meta.spots || []) {
      const k = st.coneScale[s.name] ?? 1;
      const cone = createLightCone({ pos: s.pos, dir: s.dir, color: s.color, angle: s.angle, energy: s.energy * k, length: Math.min(5.5, s.pos[1] / Math.max(0.2, -s.dir[1]) + 0.4) });
      cone.userData.flicker = makeFlicker({ noise: 0.06, speed: 6, dropRate: s.name.includes('Douche') ? 0.18 : 0.06, dropLen: [0.04, 0.3], low: 0.0, bursts: true });
      cone.userData.name = s.name;
      this.cones.push(cone); this.group.add(cone);
    }
    this.glows = [];
    for (const g of meta.glows || []) {
      const red = g.color[0] > 0.9 && g.color[1] < 0.3;
      const glow = createGlow({ pos: g.pos, color: g.color, size: red ? 0.9 : 0.7, strength: red ? 1.6 : 1.2 });
      glow.userData.flicker = red ? makeFlicker({ noise: 0.5, speed: 18, dropRate: 0.35, dropLen: [0.05, 0.4], low: 0.08, bursts: true })
        : makeFlicker({ noise: 0.1, speed: 10, dropRate: 0.08, dropLen: [0.03, 0.1], low: 0.15 });
      glow.userData.name = g.name;
      this.glows.push(glow); this.group.add(glow);
    }
    // halos doux autour des écrans
    for (const s of this.screens) {
      const sm = s.userData.screen.meta;
      if (!sm.center) continue;
      const p = new THREE.Vector3(...sm.center).add(new THREE.Vector3(...(sm.normal || [0, 0, 1])).multiplyScalar(0.05));
      const glow = createGlow({ pos: p.toArray(), color: sm.tint || [0.8, 0.9, 1], size: 1.1, strength: 0.18 });
      s.userData.halo = glow; this.group.add(glow);
      if (s.userData.tvPivot) { this.group.updateMatrixWorld(true); s.userData.tvPivot.attach(glow); }   // le halo suit la télé
      s.userData.flicker = makeFlicker({ noise: 0.22, speed: 20, dropRate: 0.05, dropLen: [0.03, 0.2], low: 0.05 });
    }
    this.dust = createDust(600, [7, 3.2, 6]);
    this.group.add(this.dust);
    const f = st.floor;
    this.reflector = createFloorReflection({ size: f.size, center: f.center, strength: f.strength, roughness: f.roughness });
    this.group.add(this.reflector);
    this.group.visible = false;
    this.wrong = 0;
  }

  // Un seul écran par salle mène à l'espace liminal : il est rouge (comme la télé rouge de la régie 2).
  // Les autres restent gris et mènent à des souvenirs perdus.
  assignWorld(world, rng = Math.random) {
    this.screens.forEach((s) => (s.userData.screen.world = null));
    const isRed = (s) => { const t = s.userData.screen.meta.tint; return t && t[0] > 0.9 && t[1] < 0.3; };
    this.trueScreen = this.screens.find(isRed) || (this.screens.length ? this.screens[Math.floor(rng() * this.screens.length)] : null);
    for (const s of this.screens) {
      const tint = s === this.trueScreen ? RED : GREY;
      s.material.uniforms.uTint.value.setRGB(...tint);
      if (s.userData.halo) { s.userData.halo.material.color.setRGB(...tint).multiplyScalar(s.userData.halo.userData.base); s.userData.halo.userData.color.setRGB(...tint); }
    }
    if (this.trueScreen) this.trueScreen.userData.screen.world = world;
  }

  // Le lien final : un des écrans gris devient le magnétoscope à programmer (12:00 qui clignote, à peine).
  setLock(rng = Math.random) {
    const grey = this.screens.filter((s) => s !== this.trueScreen);
    if (!grey.length) return null;
    const s = this.lockScreen = grey[Math.floor(rng() * grey.length)];
    s.userData.lock = true; s.userData.dead = false;
    const u = s.material.uniforms;
    u.uMemory.value = clockTexture(); u.uHasMemory.value = 1; u.uPower.value = 1;
    return s;
  }

  // pose de caméra Blender (Y-up)
  cameraPose() {
    const c = this.meta.camera;
    return { pos: new THREE.Vector3(...c.pos), target: new THREE.Vector3(...c.target), fov: c.fov };
  }

  activate() {
    this.group.visible = true;
    fog.uFogColor.value.setRGB(...this.settings.fogColor);
    fog.uFogDensity.value = this.settings.fogDensity;
    fog.uFogHeight.value = 1.2;
  }
  deactivate() { this.group.visible = false; }

  // Variations « fausses » à chaque passage dans la boucle
  applyLoop(loop, rng = Math.random) {
    this.wrong = loop;
    for (const p of Object.values(this.movers)) { p.position.copy(p.userData.base.pos); p.rotation.copy(p.userData.base.rot); p.visible = true; }
    for (const s of this.screens) { s.material.uniforms.uPower.value = 1; s.material.uniforms.uWrong.value = 0; s.userData.dead = false; }
    for (const c of this.cones) c.userData.dead = false;
    for (const g of this.glows) g.userData.dead = false;
    if (loop <= 0) return;
    const chair = Object.entries(this.movers).find(([k]) => k.startsWith('CHAISE__'))?.[1];
    const tvs = Object.entries(this.movers).filter(([k]) => k.startsWith('TV__')).map(([, v]) => v);
    // 1 : la chaise est tournée, un écran est mort, une lampe ne marche plus
    if (chair) chair.rotation.y += (loop === 1 ? 0.6 : loop === 2 ? Math.PI : (rng() - 0.5) * 4);
    const killable = this.screens.filter((s) => s !== this.trueScreen && s !== this.lockScreen);   // le bon écran (et le magnétoscope) ne meurent jamais
    if (killable.length) { const s = killable[Math.floor(rng() * killable.length)]; s.material.uniforms.uPower.value = 0.0; s.userData.dead = true; }
    const lamp = this.glows[0] || null;
    if (lamp) lamp.userData.dead = true;
    const cone = this.cones.find((c) => /Rouge|Suspension|Douche/.test(c.userData.name)) || this.cones[0];
    if (cone) cone.userData.dead = true;
    // 2 : une télé a bougé
    if (loop >= 2 && tvs.length) { const t = tvs[Math.floor(rng() * tvs.length)]; t.position.x += (rng() - 0.5) * 0.25; t.rotation.y += (rng() - 0.5) * 0.7; }
    // 3+ : la chaise a disparu (les écrans gardent leur couleur : seul le bon reste rouge)
    if (loop >= 3) {
      if (chair && loop >= 4) chair.visible = false;
    }
  }

  update(dt, t, hovered) {
    for (const s of this.screens) {
      const u = s.material.uniforms;
      u.uTime.value = t;
      const target = hovered === s ? 1 : 0;
      u.uHover.value += (target - u.uHover.value) * Math.min(1, dt * 8);
      const f = s.userData.dead ? 0 : s.userData.flicker(t);
      u.uIntensity.value = u.uBase.value * f;
      if (s.userData.lock) u.uMix.value = Math.floor(t * 1.6) % 2 ? 0.75 + u.uHover.value * 0.25 : 0;   // 12:00 qui clignote
      if (s.userData.halo) s.userData.halo.material.opacity = f * (1 + u.uHover.value);
    }
    for (const c of this.cones) {
      c.material.uniforms.uTime.value = t;
      c.material.uniforms.uFlicker.value = c.userData.dead ? 0 : c.userData.flicker(t);
    }
    for (const g of this.glows) {
      const f = g.userData.dead ? 0.02 : g.userData.flicker(t);
      g.material.color.copy(g.userData.color).multiplyScalar(g.userData.base * f);
    }
    this.dust.material.uniforms.uTime.value = t;
  }
}
