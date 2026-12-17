// Les bruitages sont synthétisés : bourdonnement secteur, néons, neige, clics de bouton, frappe des sous-titres,
// allumage/extinction cathodique et ambiances des espaces liminaux. Chaque espace liminal a sa musique (mp3 dans public/).
// Musiques : Lux Aeterna (public/musique/)
const MUSIC = {
  collines: 'musique/collines-liminal-rest.mp3',
  arret: 'musique/arret-lonely-dreams.mp3',
  train: 'musique/train-lost-in-liminal-dream.mp3',
};

export class AudioEngine {
  constructor() { this.ctx = null; this.ready = false; }

  start() {
    if (this.ctx) { this.ctx.resume(); return; }
    const ctx = this.ctx = new (window.AudioContext || window.webkitAudioContext)();
    const master = this.master = ctx.createGain(); master.gain.value = 0;
    const comp = ctx.createDynamicsCompressor(); comp.threshold.value = -18; comp.ratio.value = 4;
    master.connect(comp).connect(ctx.destination);
    master.gain.linearRampToValueAtTime(0.9, ctx.currentTime + 3);
    this.noiseBuf = this.makeNoise(4);

    // bourdonnement secteur 50 Hz + harmoniques
    this.hum = ctx.createGain(); this.hum.gain.value = 0.5; this.hum.connect(master);
    [[50, 0.05, 'sine'], [100, 0.035, 'sine'], [150, 0.012, 'triangle'], [250, 0.004, 'sine']].forEach(([f, g, type]) => {
      const o = ctx.createOscillator(); o.type = type; o.frequency.value = f;
      const gg = ctx.createGain(); gg.gain.value = g; o.connect(gg).connect(this.hum); o.start();
    });
    // grésillement de néon (modulé par les clignotements)
    const saw = ctx.createOscillator(); saw.type = 'sawtooth'; saw.frequency.value = 120;
    const bp = ctx.createBiquadFilter(); bp.type = 'bandpass'; bp.frequency.value = 2600; bp.Q.value = 3;
    this.buzz = ctx.createGain(); this.buzz.gain.value = 0.006;
    saw.connect(bp).connect(this.buzz).connect(this.hum); saw.start();
    // ton de pièce (souffle grave)
    const room = this.loopNoise(); const lp = ctx.createBiquadFilter(); lp.type = 'lowpass'; lp.frequency.value = 380;
    this.roomTone = ctx.createGain(); this.roomTone.gain.value = 0.05; room.connect(lp).connect(this.roomTone).connect(master);
    // neige des écrans
    const st = this.loopNoise(); const hp = ctx.createBiquadFilter(); hp.type = 'highpass'; hp.frequency.value = 900;
    this.static = ctx.createGain(); this.static.gain.value = 0.0; st.connect(hp).connect(this.static).connect(master);
    // ambiance des mondes
    this.amb = ctx.createGain(); this.amb.gain.value = 0; this.amb.connect(master);
    this.ambNodes = [];
    // musique (une piste par espace liminal), en fondu
    this.musicBus = ctx.createGain(); this.musicBus.gain.value = 0.55; this.musicBus.connect(master);
    this.tracks = {};
    this.ready = true;
  }

  playMusic(id) {
    if (!this.ready) return;
    const t = this.ctx.currentTime;
    for (const [k, tr] of Object.entries(this.tracks)) {
      if (k === id) continue;
      tr.gain.gain.cancelScheduledValues(t); tr.gain.gain.setTargetAtTime(0, t, 0.6);
      clearTimeout(tr.stop); tr.stop = setTimeout(() => tr.el.pause(), 3000);
    }
    if (!id || !MUSIC[id]) return;
    let tr = this.tracks[id];
    if (!tr) {
      const el = new Audio(import.meta.env.BASE_URL + MUSIC[id]); el.loop = true; el.preload = 'auto';
      const gain = this.ctx.createGain(); gain.gain.value = 0;
      this.ctx.createMediaElementSource(el).connect(gain).connect(this.musicBus);
      tr = this.tracks[id] = { el, gain };
    }
    clearTimeout(tr.stop);
    tr.el.currentTime = 0;
    tr.el.play().catch(() => {});
    tr.gain.gain.cancelScheduledValues(t); tr.gain.gain.setValueAtTime(0, t); tr.gain.gain.linearRampToValueAtTime(1, t + 3);
  }

  // frappe d'une lettre de sous-titre : petit clic sec + « toc » grave, jamais deux fois pareil
  type() {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime, v = 0.8 + Math.random() * 0.4;
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = 3800 + Math.random() * 2200; f.Q.value = 1.4;
    const g = ctx.createGain(); g.gain.setValueAtTime(0.22 * v, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.03);
    s.connect(f).connect(g).connect(this.master); s.start(t, Math.random() * 3); s.stop(t + 0.04);
    const o = ctx.createOscillator(); o.type = 'triangle'; o.frequency.setValueAtTime(190 + Math.random() * 60, t); o.frequency.exponentialRampToValueAtTime(70, t + 0.04);
    const og = ctx.createGain(); og.gain.setValueAtTime(0.12 * v, t); og.gain.exponentialRampToValueAtTime(0.001, t + 0.05);
    o.connect(og).connect(this.master); o.start(t); o.stop(t + 0.06);
  }

  makeNoise(sec) {
    const b = this.ctx.createBuffer(1, this.ctx.sampleRate * sec, this.ctx.sampleRate); const d = b.getChannelData(0);
    for (let i = 0; i < d.length; i++) d[i] = Math.random() * 2 - 1;
    return b;
  }
  loopNoise() { const s = this.ctx.createBufferSource(); s.buffer = this.noiseBuf; s.loop = true; s.start(); return s; }

  set(param, v, time = 0.08) { if (!this.ready) return; param.setTargetAtTime(v, this.ctx.currentTime, time); }
  setStatic(v) { if (this.ready) this.set(this.static.gain, v * 0.12, 0.05); }
  setHum(v) { if (this.ready) this.set(this.hum.gain, v, 0.3); }
  setBuzz(v) { if (this.ready) this.set(this.buzz.gain, 0.002 + v * 0.008, 0.02); }
  setDetune(loop) {
    // chaque boucle, le secteur se dérègle un peu
    if (!this.ready) return;
    this.set(this.roomTone.gain, 0.05 + loop * 0.012, 1);
  }

  burst(dur = 0.25, gain = 0.25, freq = 1200) {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.frequency.value = freq; f.Q.value = 0.7;
    const g = ctx.createGain(); g.gain.setValueAtTime(gain, t); g.gain.exponentialRampToValueAtTime(0.001, t + dur);
    s.connect(f).connect(g).connect(this.master); s.start(t, Math.random() * 2); s.stop(t + dur + 0.05);
  }
  // coupe / rend le son de la salle (pendant l'intro, seule la musique de l'intro joue)
  hush(on, sec = 1.5) {
    if (!this.ready) return;
    const g = this.master.gain, t = this.ctx.currentTime;
    g.cancelScheduledValues(t); g.setValueAtTime(g.value, t);
    g.linearRampToValueAtTime(on ? 0 : 0.9, t + (on ? 0.05 : sec));
  }
  wiper() {   // coup d'essuie-glace sur un pare-brise mouillé (« chhh… »), hors du bus principal
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 1.1;
    f.frequency.setValueAtTime(2600, t); f.frequency.exponentialRampToValueAtTime(800, t + 0.8);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.0001, t);
    g.gain.exponentialRampToValueAtTime(0.25, t + 0.28); g.gain.exponentialRampToValueAtTime(0.001, t + 1);
    s.connect(f).connect(g).connect(ctx.destination); s.start(t, Math.random() * 2); s.stop(t + 1.1);
  }
  click() {   // commutateur de chaîne
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.frequency.setValueAtTime(180, t); o.frequency.exponentialRampToValueAtTime(40, t + 0.08);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.4, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.12);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.15);
    this.burst(0.05, 0.3, 3000);
  }
  powerOn() {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    this.burst(0.6, 0.35, 900);
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.value = 15600;   // sifflement du transformateur
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.012, t + 0.3); g.gain.exponentialRampToValueAtTime(0.0001, t + 2.5);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 2.6);
    const th = ctx.createOscillator(); th.frequency.setValueAtTime(60, t); th.frequency.exponentialRampToValueAtTime(30, t + 0.4);
    const tg = ctx.createGain(); tg.gain.setValueAtTime(0.5, t); tg.gain.exponentialRampToValueAtTime(0.001, t + 0.5);
    th.connect(tg).connect(this.master); th.start(t); th.stop(t + 0.6);
  }
  powerOff() {
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const o = ctx.createOscillator(); o.type = 'sine'; o.frequency.setValueAtTime(900, t); o.frequency.exponentialRampToValueAtTime(60, t + 0.35);
    const g = ctx.createGain(); g.gain.setValueAtTime(0.12, t); g.gain.exponentialRampToValueAtTime(0.001, t + 0.4);
    o.connect(g).connect(this.master); o.start(t); o.stop(t + 0.45);
  }
  creak() {   // la chaise grince
    if (!this.ready) return;
    const ctx = this.ctx, t = ctx.currentTime;
    const s = ctx.createBufferSource(); s.buffer = this.noiseBuf;
    const f = ctx.createBiquadFilter(); f.type = 'bandpass'; f.Q.value = 18; f.frequency.setValueAtTime(500, t); f.frequency.linearRampToValueAtTime(900, t + 0.6);
    const g = ctx.createGain(); g.gain.setValueAtTime(0, t); g.gain.linearRampToValueAtTime(0.5, t + 0.1); g.gain.linearRampToValueAtTime(0, t + 0.7);
    s.connect(f).connect(g).connect(this.master); s.start(t); s.stop(t + 0.8);
  }

  // ambiances des espaces liminaux
  setAmbience(type) {
    if (!this.ready) return;
    const ctx = this.ctx;
    for (const n of this.ambNodes) { try { n.stop(); } catch (e) { /* déjà arrêté */ } }
    this.ambNodes = [];
    if (!type) { this.set(this.amb.gain, 0, 0.4); this.setHum(0.5); return; }
    this.setHum(0.0);
    this.set(this.static.gain, 0, 0.3);   // pas de neige ni de grésillement dans les souvenirs
    const src = this.loopNoise(); this.ambNodes.push(src);
    const f = ctx.createBiquadFilter(); const g = ctx.createGain();
    const lfo = ctx.createOscillator(); const lg = ctx.createGain(); this.ambNodes.push(lfo);
    if (type === 'collines') {            // vent doux dans l'herbe
      f.type = 'bandpass'; f.frequency.value = 500; f.Q.value = 0.6; lfo.frequency.value = 0.08; lg.gain.value = 300; g.gain.value = 0.25;
    } else if (type === 'arret') {         // nuit, ville lointaine
      f.type = 'lowpass'; f.frequency.value = 220; lfo.frequency.value = 0.03; lg.gain.value = 60; g.gain.value = 0.35;
    } else {                               // eau calme, roulement lointain du train
      f.type = 'lowpass'; f.frequency.value = 900; lfo.frequency.value = 0.12; lg.gain.value = 500; g.gain.value = 0.12;
      const o = ctx.createOscillator(); o.frequency.value = 38; const og = ctx.createGain(); og.gain.value = 0.05; o.connect(og).connect(this.amb); o.start(); this.ambNodes.push(o);
    }
    lfo.connect(lg).connect(f.frequency); lfo.start();
    src.connect(f).connect(g).connect(this.amb);
    this.set(this.amb.gain, 0.5, 1.5);
  }
}
