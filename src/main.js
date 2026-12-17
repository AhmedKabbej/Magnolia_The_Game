import './style.css';
import '@fontsource/anton/400.css';
import '@fontsource/vt323/400.css';
import * as THREE from 'three';
import { loadRoom } from './rooms.js';
import { createPost } from './post.js';
import { CRTText } from './shaders/crtText.js';
import { AudioEngine } from './audio.js';
import { createFogSheets } from './atmosphere.js';
import { lineFor, IDLE_LINES, WORLD_LINES, WORLD_TITLES, LOST_TITLES, LOST_LINES, FOUND_LINES, REVEAL_LINES } from './story.js';
import { loadWorld } from './worlds.js';
import { Memories } from './memories.js';
import { playStory, skipStory } from './storyIntro.js';
import { isTouch } from './device.js';

// ------------------------------------------------------------------ base
const canvas = document.getElementById('gl');
const renderer = new THREE.WebGLRenderer({ canvas, antialias: false, powerPreference: 'high-performance' });
renderer.setPixelRatio(Math.min(window.devicePixelRatio, isTouch ? 1 : 1.5));   // téléphone : post-traitement lourd, l'image VHS supporte bien 1x
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.AgXToneMapping;      // même transformée que le rendu Blender
renderer.toneMappingExposure = 1.0;
renderer.outputColorSpace = THREE.SRGBColorSpace;

const scene = new THREE.Scene();
scene.background = new THREE.Color(0, 0, 0);
const camera = new THREE.PerspectiveCamera(50, window.innerWidth / window.innerHeight, 0.03, 200);
const post = createPost(renderer, scene, camera);
const text = new CRTText(renderer);
const audio = new AudioEngine();
const memories = new Memories(audio);
const fogSheets = createFogSheets(5);
scene.add(fogSheets);

const hud = {
  root: document.getElementById('hud'), time: document.getElementById('hud-time'), ch: document.getElementById('hud-ch'),
  hint: document.getElementById('hint'), load: document.getElementById('loading'), loadRec: document.querySelector('#loading .ld-rec'), loadPct: document.querySelector('#loading .ld-pct'), intro: document.getElementById('intro'),
  eject: document.getElementById('eject'), rec: document.getElementById('hud-rec'),
  outro: document.getElementById('outro'), outroCount: document.getElementById('outro-count'), outroM1: document.getElementById('outro-m1'),
  code: document.getElementById('code'),
  tapes: document.getElementById('hud-tapes'),
  reveal: document.getElementById('reveal'), rvLines: document.querySelector('#reveal .rv-lines'), rvTc: document.getElementById('rv-tc'),
  lost: document.getElementById('lost'), lostTitle: document.getElementById('lost-title'), lostLine: document.getElementById('lost-line'),
  lostCh: document.getElementById('lost-ch'), lostTape: document.getElementById('lost-tape'),
  lostNoise: document.querySelector('#lost .noise'),
};

const params = new URLSearchParams(location.search);
const DEBUG = params.has('debug');

// ------------------------------------------------------------------ état
const ORDER = ['s01', 's02', 's03'];
const WORLDS = ['collines', 'arret', 'train'];   // régie 1 → le champ, régie 2 → l'arrêt de bus, régie 3 → le quai (dernier souvenir)
const END = ORDER.length;          // fin du défilement : pas de boucle, le titre apparaît
const OUTRO_AT = END - 0.1;
const rooms = {};
const state = {
  mode: 'loading',          // loading | gate | story | intro | rooms | entering | world | leaving | lost
  progress: 0, target: 0,   // progression de défilement (1 = une salle)
  seg: -1, loop: 0,
  found: new Set(), newTape: false,   // bandes retrouvées (espaces liminaux visités) : la régie change à chaque bande
  atEnd: false, revealed: false, lock: null,   // lock : l'écran gris qui cache le magnétoscope
  pointer: new THREE.Vector2(), parallax: new THREE.Vector2(),
  hovered: null, idle: 0, t: 0,
  world: null, worldId: null, enterFrom: null, anim: 0,
};
if (params.has('room')) state.progress = state.target = Math.max(0, ORDER.indexOf(params.get('room'))) + 0.5;

// ------------------------------------------------------------------ chargement
// textes d'interface : « clique » → « touche » au doigt
if (isTouch) {
  document.documentElement.classList.add('touch');
  document.querySelector('#intro .sub').textContent = '▶ TOUCHE POUR ENTRER DANS LA RÉGIE';
  const back = document.querySelector('#lost .br'); if (back) back.textContent = 'TOUCHE POUR REVENIR';
}

async function boot() {
  const total = ORDER.length + 1; let done = 0;   // +1 : compilation des shaders
  const setLoad = (k) => {
    hud.loadPct.textContent = Math.round(k * 100);
  };
  const tick = () => { done++; setLoad(Math.min(done / total, 0.99)); };
  setLoad(0.02);
  await document.fonts.load('400 100px Anton').catch(() => {});
  const loaded = await Promise.all(ORDER.map((p) => loadRoom(p, { tick }).catch((e) => { console.warn('salle manquante', p, e); tick(); return null; })));
  loaded.forEach((r, i) => { if (r) { rooms[ORDER[i]] = r; scene.add(r.group); } });
  // 3 espaces liminaux pour 3 salles, dans un ordre fixe : chaque salle en cache un, derrière son écran rouge
  ORDER.forEach((p, i) => rooms[p]?.assignWorld(WORLDS[i]));
  if (DEBUG) console.log('[magnolia] bons écrans :', ORDER.map((p) => `${p} → ${rooms[p]?.trueScreen?.name} (${rooms[p]?.trueScreen?.userData.screen.world})`));
  // compilation des shaders en avance (évite les saccades)
  Object.values(rooms).forEach((r) => (r.group.visible = true));
  renderer.compile(scene, camera);
  Object.values(rooms).forEach((r) => (r.group.visible = false));
  setLoad(1);
  document.documentElement.classList.add('ready');
  await new Promise((r) => setTimeout(r, 250));
  if (params.has('autostart')) { hud.load.classList.add('hide'); state.mode = 'intro'; return startExperience(); }
  // le son ne peut démarrer qu'après un geste : on attend REC
  state.mode = 'gate';
  hud.load.classList.add('ready');
  hud.loadRec.focus({ preventScroll: true });
}

// REC → récit d'intro en musique, puis le titre MAGNOLIA, puis la régie
async function startStory() {
  if (state.mode !== 'gate') return;
  state.mode = 'inserting';
  audio.start(); audio.hush(true);
  // REC : le voyant s'allume, clac, puis le noir
  hud.load.classList.add('insert');
  audio.click();
  await new Promise((r) => setTimeout(r, 550));
  state.mode = 'story';
  hud.load.classList.add('hide');
  playStory(audio).then(() => {
    state.mode = 'intro';
    hud.intro.classList.add('show');
    // titre : les « chhh » des essuie-glaces deviennent la neige de la télé, tout de suite, sans clic
    audio.setHum(0); audio.setStatic(1.6); audio.hush(false, 0.6);
  });
}

function startExperience() {
  if (state.mode !== 'intro') return;
  audio.start(); audio.hush(false); audio.setHum(0.5);
  hud.intro.classList.remove('show');
  hud.root.classList.add('show');
  state.mode = 'rooms';
  post.u.uPower.value = 0;
  state.anim = 0;
  audio.powerOn();
  setTimeout(() => { hud.hint.textContent = isTouch ? 'GLISSE POUR AVANCER' : 'DÉFILE POUR AVANCER'; hud.hint.classList.add('show'); }, 2500);
  // l'objectif : une seule télé par salle mène à une bande
  setTimeout(() => { if (state.mode === 'rooms' && !state.found.size) hud.hint.textContent = 'TROUVE LES 3 BANDES · UNE SEULE TÉLÉ PAR SALLE'; }, 9000);
  if (params.get('world')) openWorldDirect(params.get('world'));
}

async function openWorldDirect(id) {
  const world = await loadWorld(id).catch((e) => { console.error(e); return null; });
  if (!world) return;
  state.world = world; state.worldId = id;
  post.setScene(world.scene, world.camera);
  setBloom(world.bloom, world.grade);
  world.reset(); world.resize(window.innerWidth, window.innerHeight);
  post.u.uStatic.value = 0; post.u.uGlitch.value = 0; post.u.uPower.value = 1;
  setBloom(world.bloom, world.grade);
  if (params.has('wp')) world.scroll(parseFloat(params.get('wp')) / (world.meta.camera.speed || 0.35));
  state.mode = 'world';
  audio.setAmbience(id); audio.playMusic(id); memories.open(world);
  hud.ch.textContent = `▶ ${WORLD_TITLES[id] || id}`;
  hud.eject.classList.add('show');
}

// ------------------------------------------------------------------ salles & boucle
const ease = (x) => x * x * (3 - 2 * x);
const tmpV = new THREE.Vector3(), tmpR = new THREE.Vector3(), tmpU = new THREE.Vector3();

function roomForSeg(seg) { return seg < 0 ? null : rooms[ORDER[Math.min(seg, ORDER.length - 1)]]; }

const saidRooms = new Set();   // moins de texte : chaque phrase n'apparaît qu'une fois
function enterSegment(seg) {
  const prev = roomForSeg(state.seg);
  if (prev) prev.deactivate();
  state.seg = seg;
  state.loop = state.found.size;
  const r = roomForSeg(seg);
  if (!r) return;
  r.activate();
  r.applyLoop(state.loop);
  hud.ch.textContent = `CH ${String((seg % 3) + 1).padStart(2, '0')}  ${r.settings.title}`;
  post.u.uWrong.value = Math.min(1, state.loop * 0.25);
  audio.setDetune(state.loop);
  audio.click();
  if (state.loop > 0 && Math.random() < 0.6) setTimeout(() => audio.creak(), 900 + Math.random() * 1500);
  const key = `${r.prefix}:${state.loop}`;
  if (!saidRooms.has(key)) {
    saidRooms.add(key);
    setTimeout(() => { if (state.mode === 'rooms' && state.seg === seg) text.say(lineFor(r.prefix, state.loop)); }, 900);
  }
}

function fitFov(poseFov, aspect) {
  // en portrait (téléphone) : on élargit le champ vertical pour garder ~52° d'ouverture horizontale, sinon on ne voit qu'une télé
  if (aspect < 1) return Math.min(88, Math.max(poseFov, THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(52) / 2) / aspect))));
  if (aspect === 1) return poseFov;
  // en paysage : on garde ~70° d'ouverture horizontale sans dépasser le cadrage vertical d'origine
  const v = THREE.MathUtils.radToDeg(2 * Math.atan(Math.tan(THREE.MathUtils.degToRad(70) / 2) / aspect));
  return Math.min(poseFov, Math.max(38, v));
}

function updateRoomCamera(dt) {
  const seg = Math.min(Math.floor(state.progress), ORDER.length - 1);
  if (seg !== state.seg) enterSegment(seg);
  const r = roomForSeg(seg);
  if (!r) return;
  const t = state.progress - seg;
  const pose = r.cameraPose();
  const fwd = tmpV.copy(pose.target).sub(pose.pos).normalize();
  const right = tmpR.crossVectors(fwd, new THREE.Vector3(0, 1, 0)).normalize();
  const up = tmpU.crossVectors(right, fwd).normalize();
  // la caméra glisse : arrive de l'arrière, avance doucement, repart dans la brume
  const dolly = THREE.MathUtils.lerp(-1.3, 0.45, ease(Math.min(1, t / 0.9))) + (t > 0.9 ? (t - 0.9) * 6 : 0);
  // respiration « caméra portée » + parallaxe souris
  const sway = state.t * 0.6;
  const px = state.parallax.x, py = state.parallax.y;
  camera.position.copy(pose.pos).addScaledVector(fwd, dolly)
    .addScaledVector(right, px * 0.14 + Math.sin(sway) * 0.012)
    .addScaledVector(up, py * 0.07 + Math.sin(sway * 1.3) * 0.008);
  const look = pose.target.clone().addScaledVector(right, px * 0.35).addScaledVector(up, py * 0.2);
  camera.lookAt(look);
  if (state.loop >= 3) camera.rotateZ(Math.sin(state.t * 0.3) * 0.015 * (state.loop - 2));
  camera.fov = fitFov(pose.fov, camera.aspect);
  camera.updateProjectionMatrix();
  // transitions : neige + brume aux bords des salles
  const edge = Math.max(0, (t - 0.86) / 0.14, (0.1 - t) / 0.1);
  post.u.uStatic.value = Math.max(post.u.uStatic.value * 0.9, ease(Math.min(1, edge)) * 0.75);
  audio.setStatic((post.u.uStatic.value + (state.hovered ? 0.25 : 0)) * (state.progress > OUTRO_AT ? 0.2 : 1));
  // nappes de brume devant la caméra (parallaxe en profondeur)
  fogSheets.children.forEach((m, i) => {
    m.position.copy(camera.position).addScaledVector(fwd, m.userData.depth).addScaledVector(up, -0.7 + i * 0.12);
    m.quaternion.copy(camera.quaternion);
    m.material.uniforms.uTime.value = state.t;
    m.material.uniforms.uColor.value.setRGB(...r.settings.fogColor).multiplyScalar(30);
  });
}

// ------------------------------------------------------------------ survol & clic des écrans
const raycaster = new THREE.Raycaster();
function updateHover() {
  state.hovered = null;
  if (state.mode !== 'rooms') return;
  if (isTouch && !state.tapping) return;   // au doigt, pas de survol : l'écran ne réagit qu'au tap
  const t = state.progress - state.seg;
  if (t < 0.12 || t > 0.88) return;
  const r = roomForSeg(state.seg); if (!r) return;
  raycaster.setFromCamera(state.pointer, camera);
  const hits = raycaster.intersectObjects(r.screens.filter((s) => !s.userData.dead), false);
  if (hits.length) state.hovered = hits[0].object;
  document.body.style.cursor = state.hovered ? 'pointer' : '';
}

// au bout de chaque espace liminal, un élément devient cliquable : la chaise, l'abribus, le train
let seatHover = false;
function updateSeatHover() {
  const w = state.world, ia = w?.interact;
  const can = state.mode === 'world' && ia && !ia.active && w.progress() > 0.9 && (!isTouch || state.tapping);
  let hit = false;
  if (can) {
    raycaster.setFromCamera(state.pointer, w.camera);
    hit = raycaster.intersectObject(ia.target, true).length > 0;
  }
  if (hit && !seatHover) audio.burst(0.12, 0.12, 2400);
  if (hit !== seatHover) document.body.style.cursor = hit ? 'pointer' : '';
  seatHover = hit;
}

let lastHoverName = null;
function onHoverChange() {
  const n = state.hovered ? state.hovered.name : null;
  if (n && n !== lastHoverName) audio.burst(0.12, 0.12, 2400);
  lastHoverName = n;
}

async function enterWorld(screen) {
  const id = screen.userData.screen.world;
  state.mode = 'entering'; state.anim = 0;
  state.enterFrom = { pos: camera.position.clone(), quat: camera.quaternion.clone(), screen };
  audio.click(); audio.setStatic(0.6);
  hud.hint.classList.remove('show');
  if (screen.userData.lock) { await diveInto(screen); return showCode(); }   // le magnétoscope à programmer
  if (!id) { await diveInto(screen); return showLost(); }   // mauvais écran : souvenir perdu
  const worldPromise = loadWorld(id).catch((e) => { console.error(e); return null; });
  await diveInto(screen);
  const world = await worldPromise;
  post.u.uStatic.value = 1;
  if (!world) { state.mode = 'rooms'; post.u.uStatic.value = 0; post.u.uGlitch.value = 0; return; }
  state.world = world; state.worldId = id;
  state.newTape = !state.found.has(id); state.found.add(id);
  post.setScene(world.scene, world.camera);
  setBloom(world.bloom, world.grade);
  world.reset();
  world.resize(window.innerWidth, window.innerHeight);
  audio.setAmbience(id);
  audio.playMusic(id);
  audio.powerOn();
  memories.open(world);
  state.mode = 'world';
  hud.ch.textContent = `▶ ${WORLD_TITLES[id] || id}`;
  hud.eject.classList.add('show');
  await tween(1.2, (k) => { post.u.uStatic.value = 1 - ease(k); post.u.uGlitch.value = 0.6 * (1 - k); });
}

// la caméra plonge dans l'écran
function diveInto(screen) {
  const sm = screen.userData.screen.meta;
  const center = screen.userData.localCenter ? screen.localToWorld(screen.userData.localCenter.clone())
    : new THREE.Vector3(...(sm.center || screen.getWorldPosition(new THREE.Vector3()).toArray()));
  const normal = screen.userData.localNormal ? screen.userData.localNormal.clone().transformDirection(screen.matrixWorld)
    : new THREE.Vector3(...(sm.normal || [0, 0, 1]));
  const dest = center.clone().addScaledVector(normal, 0.12);
  const qDest = new THREE.Quaternion().setFromRotationMatrix(new THREE.Matrix4().lookAt(dest, center, new THREE.Vector3(0, 1, 0)));
  return tween(1.5, (k) => {
    const e = k * k * k;
    camera.position.lerpVectors(state.enterFrom.pos, dest, e);
    camera.quaternion.slerpQuaternions(state.enterFrom.quat, qDest, ease(k));
    post.u.uStatic.value = Math.pow(k, 3) * 0.9;
    post.u.uGlitch.value = k * 0.6;
    screen.material.uniforms.uHover.value = 1 + k * 2;
  });
}

// ------------------------------------------------------------------ souvenir perdu (mauvais écran)
let lastLost = -1, lostTimer = null, lostTyping = null, lostTape = 0;
function showLost() {
  state.mode = 'lost';
  post.u.uStatic.value = 1;
  let i; do { i = Math.floor(Math.random() * LOST_LINES.length); } while (i === lastLost && LOST_LINES.length > 1);
  lastLost = i;
  hud.lostTitle.textContent = LOST_TITLES[Math.floor(Math.random() * LOST_TITLES.length)];
  hud.lostCh.textContent = `CH ${String(3 + Math.floor(Math.random() * 90)).padStart(2, '0')}`;
  lostTape = 600 + Math.random() * 7000;
  hud.lostLine.textContent = '';
  hud.lost.classList.remove('off');
  hud.lost.classList.add('show');
  audio.click(); audio.setStatic(0.35);
  // la phrase s'écrit lettre par lettre, comme un sous-titre de magnétoscope
  const line = LOST_LINES[i].toUpperCase(); let n = 0;
  clearInterval(lostTyping);
  setTimeout(() => {
    lostTyping = setInterval(() => {
      hud.lostLine.textContent = line.slice(0, ++n);
      if (n % 3 === 0) audio.burst(0.02, 0.05, 3200);
      if (n >= line.length) clearInterval(lostTyping);
    }, 55);
  }, 1100);
  clearTimeout(lostTimer);
  lostTimer = setTimeout(leaveLost, 9000);
}

async function leaveLost() {
  if (state.mode !== 'lost') return;
  state.mode = 'leaving';
  clearTimeout(lostTimer); clearInterval(lostTyping);
  audio.powerOff();
  hud.lost.classList.add('off');
  await new Promise((r) => setTimeout(r, 450));
  hud.lost.classList.remove('show', 'off');
  post.u.uGlitch.value = 0;
  post.u.uPower.value = 0;
  if (state.enterFrom?.screen) state.enterFrom.screen.material.uniforms.uHover.value = 0;
  state.mode = 'rooms';
  await tween(0.9, (k) => { post.u.uPower.value = ease(k); });
  audio.powerOn();
}

function drawLostNoise() {
  const c = hud.lostNoise, ctx = c.getContext('2d');
  const img = ctx.createImageData(c.width, c.height), d = img.data;
  for (let y = 0; y < c.height; y++) {
    const streak = Math.random() < 0.04 ? 140 : 0;   // traînées horizontales
    for (let x = 0; x < c.width; x++) {
      const v = Math.random() * 255 * (Math.random() < 0.5 ? 1 : 0.3) + streak;
      const k = (y * c.width + x) * 4; d[k] = d[k + 1] = d[k + 2] = v; d[k + 3] = 255;
    }
  }
  ctx.putImageData(img, 0, 0);
  // le compteur de bande recule
  lostTape -= 0.016 * 3;
  const s = Math.max(0, Math.floor(lostTape));
  hud.lostTape.textContent = `BANDE ${String(Math.floor(s / 3600)).padStart(2, '0')}:${String(Math.floor(s / 60) % 60).padStart(2, '0')}:${String(s % 60).padStart(2, '0')} ◀◀`;
}

async function leaveWorld() {
  if (state.mode !== 'world') return;
  state.mode = 'leaving';
  hud.eject.classList.remove('show');
  memories.close();
  seatHover = false; document.body.style.cursor = '';
  audio.playMusic(null);
  audio.powerOff();
  await tween(0.55, (k) => { post.u.uPower.value = 1 - k; });
  post.setScene(scene, camera);
  setBloom(null);
  audio.setAmbience(null);
  state.world = null;
  // retour : une bande de plus, et la salle a changé pendant ton absence
  state.seg = -1;
  state.mode = 'rooms';
  await tween(0.9, (k) => { post.u.uPower.value = ease(k); });
  audio.powerOn();
  if (state.newTape) {
    state.newTape = false;
    const n = state.found.size;
    updateTapes(true);
    text.say(`${FOUND_LINES[n - 1] || 'UNE BANDE'} ${n}/3`, { hold: 1.2 });
    if (n >= 3 && !state.lock) {
      const r = rooms[ORDER[Math.floor(Math.random() * ORDER.length)]];
      state.lock = r?.setLock() || null;
      if (DEBUG) console.log('[magnolia] magnétoscope :', r?.prefix, state.lock?.name);
    }
  }
}

function updateTapes(flash) {
  hud.tapes.textContent = `BANDES RETROUVÉES ${state.found.size}/3`;
  if (flash) { hud.tapes.classList.remove('flash'); void hud.tapes.offsetWidth; hud.tapes.classList.add('flash'); }
}

// ------------------------------------------------------------------ fin
function onEnd(on) {
  hud.root.classList.toggle('show', !on);
  if (!on) { hud.outro.classList.remove('show'); return; }
  hud.hint.classList.remove('show'); text.clear(); audio.powerOff();
  const n = state.found.size;
  // tant que le code n'est pas entré : pas de titre, la régie reste ouverte
  const missing = !state.revealed;
  hud.outro.classList.toggle('missing', missing);
  hud.outroM1.textContent = n >= 3 ? 'IL MANQUE UN LIEN' : 'IL MANQUE QUELQUE CHOSE';
  hud.outroCount.textContent = n >= 3 ? 'QUELQUE PART, UN MAGNÉTOSCOPE CLIGNOTE · REMONTE' : `BANDES RETROUVÉES ${n}/3 · REMONTE`;
  hud.outro.classList.add('show');
}

// les trois bandes retrouvées : la cassette se rembobine sur les secondes effacées, puis son nom
const pad2 = (v) => String(v).padStart(2, '0');
const hms = (s) => `${pad2(Math.floor(s / 3600))}:${pad2(Math.floor(s / 60) % 60)}:${pad2(s % 60)}`;
async function playReveal() {
  state.mode = 'reveal';
  const wait = (sec) => new Promise((r) => setTimeout(r, sec * 1000));
  const box = hud.rvLines; box.innerHTML = '';
  hud.reveal.classList.add('show', 'rewinding');
  audio.setStatic(0.5);
  // le compteur recule très vite pendant le rembobinage, puis repart de 06:12:04
  let rew = 9 * 3600, tc = 6 * 3600 + 12 * 60 + 4;
  let tick = setInterval(() => { rew = Math.max(tc, rew - 997); hud.rvTc.textContent = hms(rew); }, 40);
  for (const [txt, cls] of REVEAL_LINES) {
    const el = document.createElement('div');
    el.className = 'rv-line' + (cls ? ' ' + cls : '');
    el.textContent = txt;
    box.innerHTML = ''; box.appendChild(el);
    void el.offsetWidth; el.classList.add('on');
    if (cls === 'rew') {
      audio.burst(1.6, 0.2, 900);
      await wait(2.4);
      clearInterval(tick); hud.reveal.classList.remove('rewinding');
      audio.setStatic(0.05); audio.click();
      hud.rvTc.textContent = hms(tc); tick = setInterval(() => { tc++; hud.rvTc.textContent = hms(tc); }, 1000);
      continue;
    }
    if (cls === 'you') audio.burst(0.12, 0.15, 1800);
    await wait(cls === 'clock' ? 2.2 : cls === 'you' ? 2.6 : 3.2);
    el.classList.add('out'); await wait(0.6);
  }
  clearInterval(tick);
  audio.powerOff();
  state.revealed = true;
  hud.outro.classList.remove('missing');
  hud.outro.classList.add('show');
  await wait(0.4);
  hud.reveal.classList.remove('show');
  state.progress = state.target = END; state.atEnd = true;
  hud.root.classList.remove('show');
  state.mode = 'rooms';
}

// ------------------------------------------------------------------ le magnétoscope : les trois heures du dimanche, dans l'ordre
const CODE = '061214062351';
const codeSlots = [...document.querySelectorAll('#code .cd-slot')];
let codeDigits = '';
function renderCode() {
  codeSlots.forEach((el, i) => {
    const d = (codeDigits.slice(i * 4, i * 4 + 4) + '----').slice(0, 4);
    el.querySelector('span').textContent = `${d.slice(0, 2)}:${d.slice(2)}`;
    el.classList.toggle('cur', Math.floor(codeDigits.length / 4) === i);
  });
}
function codeMsg(t) { hud.code.querySelector('.cd-msg').textContent = t || '\u00a0'; }
function showCode() {
  state.mode = 'code';
  codeDigits = ''; renderCode(); codeMsg('');
  hud.code.classList.remove('off', 'ok', 'err');
  hud.code.classList.add('show');
  audio.click(); audio.setStatic(0.08);
}
async function leaveCode() {
  if (state.mode !== 'code') return;
  state.mode = 'leaving';
  audio.powerOff();
  hud.code.classList.add('off');
  await new Promise((r) => setTimeout(r, 450));
  hud.code.classList.remove('show', 'off');
  post.u.uGlitch.value = 0; post.u.uPower.value = 0;
  if (state.enterFrom?.screen) state.enterFrom.screen.material.uniforms.uHover.value = 0;
  state.mode = 'rooms';
  await tween(0.9, (k) => { post.u.uPower.value = ease(k); });
  audio.powerOn();
}
async function codeKey(k) {
  if (state.mode !== 'code' || hud.code.classList.contains('ok')) return;
  if (k === 'back') { codeDigits = codeDigits.slice(0, -1); codeMsg(''); renderCode(); audio.burst(0.03, 0.06, 1400); return; }
  if (k === 'ok') return codeDigits.length === 12 ? checkCode() : codeMsg('CODE INCOMPLET');
  if (!/^\d$/.test(k) || codeDigits.length >= 12) return;
  codeDigits += k; codeMsg(''); renderCode(); audio.burst(0.03, 0.08, 2600);
  if (codeDigits.length === 12) setTimeout(checkCode, 250);
}
async function checkCode() {
  if (state.mode !== 'code' || codeDigits.length !== 12) return;
  if (codeDigits === CODE) {
    hud.code.classList.add('ok'); codeMsg('▶ LECTURE'); audio.click();
    await new Promise((r) => setTimeout(r, 1400));
    hud.code.classList.remove('show', 'ok');
    hud.root.classList.remove('show');
    return playReveal();
  }
  codeMsg('CODE INCORRECT');   // aucun indice
  hud.code.classList.remove('err'); void hud.code.offsetWidth; hud.code.classList.add('err');
  audio.burst(0.4, 0.25, 500);
  codeDigits = ''; renderCode();
}
hud.code.querySelectorAll('.cd-pad button').forEach((b) => b.addEventListener('click', (e) => { e.stopPropagation(); codeKey(b.dataset.k); }));
hud.code.querySelector('.cd-eject').addEventListener('click', (e) => { e.stopPropagation(); leaveCode(); });

function setBloom(b, grade) {
  post.bloom.threshold = b ? b.threshold : 0.78;
  post.bloom.strength = b ? b.strength : 0.55;
  post.u.uSaturation.value = grade ? grade.saturation : 1.0;
  post.u.uContrast.value = grade ? grade.contrast : 1.35;
  text.gain = grade ? (grade.textGain ?? 0.55) : 1;
}

function tween(dur, fn) {
  return new Promise((res) => {
    const start = performance.now();
    const step = () => {
      const k = Math.min(1, (performance.now() - start) / (dur * 1000));
      fn(k);
      if (k < 1) requestAnimationFrame(step); else res();
    };
    step();
  });
}

// ------------------------------------------------------------------ entrées
// pas de boucle infinie : on s'arrête à la fin de la 3e régie (le titre apparaît)
function scrollRooms(d) { state.target = THREE.MathUtils.clamp(state.target + d, 0, END); }
window.addEventListener('wheel', (e) => {
  state.idle = 0;
  if (state.mode === 'rooms') scrollRooms(e.deltaY * 0.0005);
  else if (state.mode === 'world' && state.world) state.world.scroll(e.deltaY * 0.0005);
}, { passive: true });
let touchY = null;
window.addEventListener('touchstart', (e) => { touchY = e.touches[0].clientY; state.idle = 0; }, { passive: true });
window.addEventListener('touchmove', (e) => {
  if (touchY == null) return;
  const dy = touchY - e.touches[0].clientY; touchY = e.touches[0].clientY;
  if (state.mode === 'rooms') scrollRooms(dy * 0.0016);
  else if (state.mode === 'world' && state.world) state.world.scroll(dy * 0.0016);
}, { passive: true });
window.addEventListener('pointermove', (e) => {
  state.pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
  state.idle = 0;
});
window.addEventListener('keydown', (e) => {
  state.idle = 0;
  if (state.mode === 'story' && (e.key === 'Escape' || e.key === 'Enter' || e.key === ' ')) { e.preventDefault(); return skipStory(true); }
  if (state.mode === 'intro' && (e.key === 'Enter' || e.key === ' ')) return startExperience();
  if (state.mode === 'code') {
    if (/^\d$/.test(e.key)) codeKey(e.key);
    else if (e.key === 'Backspace') codeKey('back');
    else if (e.key === 'Enter') codeKey('ok');
    else if (e.key === 'Escape') leaveCode();
    return;
  }
  if (e.key === 'Escape') { leaveWorld(); leaveLost(); }
  const d = e.key === 'ArrowDown' || e.key === 'PageDown' || e.key === ' ' ? 0.25 : e.key === 'ArrowUp' || e.key === 'PageUp' ? -0.25 : 0;
  if (d && state.mode === 'rooms') scrollRooms(d);
  if (d && state.mode === 'world' && state.world) state.world.scroll(d);
});
// Au doigt : un tap = pointerup proche du pointerdown. Sur iOS, « click » n'arrive pas toujours jusqu'à window
// quand on touche le canvas ; on traite donc le tap nous-mêmes et on ignore le click qui peut suivre.
let tapStart = null, lastTap = 0;
window.addEventListener('pointerdown', (e) => { if (e.pointerType !== 'mouse') tapStart = { x: e.clientX, y: e.clientY, t: performance.now() }; });
window.addEventListener('pointerup', (e) => {
  if (e.pointerType === 'mouse' || !tapStart) return;
  const s = tapStart; tapStart = null;
  if (Math.hypot(e.clientX - s.x, e.clientY - s.y) > 12 || performance.now() - s.t > 600) return;   // c'était un glissé
  if (e.target.closest?.('button')) return;   // les boutons reçoivent leur propre click
  lastTap = performance.now();
  onTap(e);
});
window.addEventListener('click', (e) => {
  if (performance.now() - lastTap < 700) return;   // déjà traité comme tap
  onTap(e);
});
function onTap(e) {
  if (e.target.closest && e.target.closest('#eject')) return;
  if (state.mode === 'gate') return startStory();
  if (state.mode === 'story') { if (e.target.closest?.('.story-skip')) skipStory(true); return; }
  if (state.mode === 'intro') return startExperience();
  if (state.mode === 'lost') return leaveLost();
  if (state.mode === 'code') return;
  if (state.mode === 'world' && isTouch) {   // au doigt : on teste la cible là où on a touché
    state.pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    state.tapping = true; updateSeatHover(); state.tapping = false;
  }
  if (state.mode === 'world' && seatHover) {   // on s'assoit : le regard monte vers les nuages
    seatHover = false; document.body.style.cursor = '';
    const ia = state.world.interact;
    if (ia.kind === 'ride') audio.powerOn(); else audio.creak();
    text.clear(); memories.close(); ia.start();
    return;
  }
  if (state.mode === 'rooms') {
    state.pointer.set((e.clientX / window.innerWidth) * 2 - 1, -(e.clientY / window.innerHeight) * 2 + 1);
    state.tapping = true; updateHover(); state.tapping = false;
    if (state.hovered) enterWorld(state.hovered);
  }
}
hud.eject.addEventListener('click', (e) => { e.stopPropagation(); leaveWorld(); });

function resize() {
  const w = window.innerWidth, h = window.innerHeight;
  renderer.setSize(w, h);
  camera.aspect = w / h; camera.updateProjectionMatrix();
  post.setSize(w * renderer.getPixelRatio(), h * renderer.getPixelRatio());
  if (state.world) state.world.resize(w, h);
}
window.addEventListener('resize', resize);
resize();

// ------------------------------------------------------------------ horloge VHS
const startClock = 3 * 3600 + 17 * 60 + Math.random() * 40;
function vhsTime(t) {
  const s = Math.floor(startClock + t); const hh = Math.floor(s / 3600) % 24, mm = Math.floor(s / 60) % 60, ss = s % 60;
  return `${String(hh).padStart(2, '0')}:${String(mm).padStart(2, '0')}:${String(ss).padStart(2, '0')}`;
}

// ------------------------------------------------------------------ boucle de rendu
const clock = new THREE.Timer();
const ZERO2 = new THREE.Vector2();
function frame() {
  clock.update(); const dt = Math.min(0.05, clock.getDelta());
  state.t += dt;
  state.parallax.lerp(isTouch ? ZERO2 : state.pointer, Math.min(1, dt * 2.5));   // au doigt, pas de parallaxe : la caméra ne suit pas le pouce
  post.u.uTime.value = state.t;

  if (state.mode === 'rooms' || state.mode === 'intro' || state.mode === 'loading') {
    if (state.mode === 'rooms') {
      state.progress += (state.target - state.progress) * Math.min(1, dt * 2.2);
      state.idle += dt;
      if (state.idle > 45 && state.progress <= OUTRO_AT) { state.idle = 0; const r = roomForSeg(state.seg); text.say(IDLE_LINES[Math.floor(Math.random() * IDLE_LINES.length)]); audio.creak(); if (r && r.screens.length) { const s = r.screens[Math.floor(Math.random() * r.screens.length)]; s.material.uniforms.uPower.value = 0.15; setTimeout(() => { if (!s.userData.dead) s.material.uniforms.uPower.value = 1; }, 2500); } }
      if (post.u.uPower.value < 1 && state.mode === 'rooms') post.u.uPower.value = Math.min(1, post.u.uPower.value + dt * 1.2);
      const atEnd = state.progress > OUTRO_AT;
      if (atEnd !== state.atEnd) { state.atEnd = atEnd; onEnd(atEnd); }
    }
    if (Object.keys(rooms).length) {
      updateRoomCamera(dt);
      updateHover(); onHoverChange();
      const r = roomForSeg(state.seg);
      if (r) {
        r.update(dt, state.t, state.hovered);
        // le bourdonnement suit les néons
        const c = r.cones[0]; if (c) audio.setBuzz(c.material.uniforms.uFlicker.value);
      }
      post.u.uGlitch.value = Math.max(post.u.uGlitch.value * 0.94, state.loop >= 2 && Math.random() < 0.004 * state.loop ? 0.7 : 0);
    }
  } else if (state.mode === 'world' && state.world) {
    state.world.update(dt, state.t, state.parallax);
    const p = state.world.progress();
    memories.update(state.world.camera, p);
    updateSeatHover();
    if (state.world.interact?.finished) leaveWorld();   // le train est parti : retour à la régie
    if (p > 0.97 && !state.world.saidEnd) { state.world.saidEnd = true; text.say(WORLD_LINES[state.worldId]?.end || ''); }
  } else if (state.mode === 'lost') {
    drawLostNoise();
  } else if (state.mode === 'entering' && state.world == null) {
    const r = roomForSeg(state.seg); if (r) r.update(dt, state.t, state.enterFrom?.screen);
  }

  hud.time.textContent = vhsTime(state.t);
  hud.rec.style.opacity = Math.floor(state.t * 1.5) % 2 ? 1 : 0.2;
  post.composer.render(dt);
  text.update(dt, state.t, window.innerWidth, window.innerHeight);
  if (!params.has('notext')) text.render();
  requestAnimationFrame(frame);
}

boot().then(() => requestAnimationFrame(frame));
requestAnimationFrame(function pre() { if (state.mode === 'loading') { renderer.clear(); requestAnimationFrame(pre); } });

if (DEBUG) window.__mag = { state, rooms, camera, post, text, audio, renderer, scene, enterWorld, leaveWorld, playReveal, onEnd, showCode };
