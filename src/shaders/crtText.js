import * as THREE from 'three';

// Typographie cinétique façon écran cathodique (référence Pinterest « CRT text effect ») :
// un mot à la fois, police condensée très grasse, grille de pixels RGB, halo, aberration chromatique,
// courbure, lignes de balayage, scintillement.
const PALETTE = ['#ff6fd8', '#8ff6ff', '#ff4b4b', '#ff8fe8', '#c9a2ff'];

export class CRTText {
  constructor(renderer) {
    this.renderer = renderer;
    this.canvas = document.createElement('canvas');
    this.canvas.width = 2048; this.canvas.height = 1024;
    this.ctx = this.canvas.getContext('2d');
    this.texture = new THREE.CanvasTexture(this.canvas);
    this.texture.colorSpace = THREE.SRGBColorSpace;
    this.texture.generateMipmaps = true;
    this.texture.minFilter = THREE.LinearMipmapLinearFilter;
    this.scene = new THREE.Scene();
    this.camera = new THREE.OrthographicCamera(-1, 1, 1, -1, 0, 1);
    this.material = new THREE.ShaderMaterial({
      uniforms: {
        uTex: { value: this.texture },
        uTime: { value: 0 },
        uAlpha: { value: 0 },
        uRes: { value: new THREE.Vector2(1, 1) },
        uAspect: { value: 1 },
        uSkew: { value: 0 },
        uRot: { value: 0 },
        uScale: { value: 1 },
        uY: { value: 0 },
      },
      transparent: true,
      depthTest: false,
      depthWrite: false,
      blending: THREE.AdditiveBlending,
      vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = vec4(position.xy, 0.0, 1.0); }`,
      fragmentShader: /* glsl */ `
        uniform sampler2D uTex; uniform float uTime, uAlpha, uAspect, uSkew, uRot, uScale, uY; uniform vec2 uRes;
        varying vec2 vUv;
        float h(float n){ return fract(sin(n) * 43758.5453); }
        vec2 toText(vec2 p) {
          // p : coordonnées écran centrées (-1..1, corrigées de l'aspect)
          p.y -= uY;
          float c = cos(uRot), s = sin(uRot);
          p = mat2(c, -s, s, c) * p;
          p.x += p.y * uSkew;
          p /= uScale;
          // courbure façon tube
          vec2 q = p; q *= 1.0 + 0.06 * dot(q, q);
          float W = min(uAspect, 1.7) * 0.92;   // demi-largeur du bloc texte
          return vec2(q.x / (2.0 * W) + 0.5, q.y / W + 0.5);
        }
        void main() {
          vec2 p = vUv * 2.0 - 1.0;
          p.x *= uAspect;
          float fl = 0.88 + 0.12 * h(floor(uTime * 30.0));
          // tremblement horizontal par ligne
          float line = floor(vUv.y * uRes.y / 3.0);
          p.x += (h(line + floor(uTime * 20.0)) - 0.5) * 0.004;
          vec2 uv = toText(p);
          if (uv.x < 0.0 || uv.x > 1.0 || uv.y < 0.0 || uv.y > 1.0) { gl_FragColor = vec4(0.0); return; }
          // aberration chromatique douce : canaux décalés prélevés flous et mélangés à l'image nette,
          // sinon chaque lettre est cernée d'un trait rouge d'un côté et bleu de l'autre.
          float ca = 0.003;
          vec3 col = texture2D(uTex, uv).rgb;
          col.r = mix(col.r, texture2D(uTex, uv + vec2(ca, 0.0), 1.5).r, 0.5);
          col.b = mix(col.b, texture2D(uTex, uv - vec2(ca, 0.0), 1.5).b, 0.5);
          // halo : flou doux (anneaux de prélèvements sur des mips moyens) plutôt que des mips très grossiers,
          // qui dessinaient des blocs et des contours nets ; atténué vers les bords du quad pour ne pas laisser de cadre.
          vec3 glow = texture2D(uTex, uv, 3.0).rgb * 0.6;
          for (int i = 0; i < 8; i++) {
            float a = float(i) * 0.785398;
            vec2 d = vec2(cos(a), sin(a) * 2.0);
            glow += texture2D(uTex, uv + d * 0.012, 3.5).rgb * 0.16;
            glow += texture2D(uTex, uv + d * 0.03, 4.5).rgb * 0.13;
          }
          vec2 e = min(uv, 1.0 - uv);
          glow *= smoothstep(0.0, 0.08, e.x) * smoothstep(0.0, 0.16, e.y);
          // grille de luminophores RGB
          vec2 px = gl_FragCoord.xy;
          float cell = mod(px.x, 3.0);
          vec3 mask = vec3(cell < 1.0 ? 1.0 : 0.45, (cell >= 1.0 && cell < 2.0) ? 1.0 : 0.45, cell >= 2.0 ? 1.0 : 0.45);
          float scan = 0.65 + 0.35 * step(1.0, mod(px.y, 3.0));
          vec3 c = col * mask * scan * 1.25 + glow * 0.55;
          gl_FragColor = vec4(c * uAlpha * fl, 1.0);
        }
      `,
    });
    this.mesh = new THREE.Mesh(new THREE.PlaneGeometry(2, 2), this.material);
    this.scene.add(this.mesh);
    this.queue = [];
    this.current = null;
    this.timer = 0;
    this.loopSeq = null;
    this.gain = 1;
  }

  draw(word, color) {
    const { ctx, canvas } = this;
    // fond noir opaque : le shader lit le RVB sans l'alpha ; sur fond transparent, les pixels anticrénelés
    // des bords arrivaient en couleur pleine et dessinaient un liseré dur autour des lettres.
    ctx.fillStyle = '#000'; ctx.fillRect(0, 0, canvas.width, canvas.height);
    const len = word.length;
    let size = Math.min(620, 1900 / Math.max(1, len * 0.52));
    ctx.font = `400 ${size}px Anton, Impact, 'Arial Narrow', sans-serif`;
    let w = ctx.measureText(word).width;
    if (w > 1900) { size *= 1900 / w; ctx.font = `400 ${size}px Anton, Impact, sans-serif`; }
    ctx.textAlign = 'center'; ctx.textBaseline = 'middle';
    ctx.fillStyle = color;
    // étirement vertical comme sur la référence
    ctx.save(); ctx.translate(canvas.width / 2, canvas.height / 2); ctx.scale(1, 1.25);
    ctx.fillText(word, 0, 0);
    ctx.restore();
    this.texture.needsUpdate = true;
  }

  // Affiche une phrase mot par mot. opts: { speed, hold, y, color }
  say(sentence, opts = {}) {
    const words = sentence.split(/\s+/).filter(Boolean);
    this.queue = words.map((w, i) => ({
      word: w,
      color: opts.color || PALETTE[(i + Math.floor(Math.random() * 5)) % PALETTE.length],
      dur: (opts.speed || 0.42) * (w.length > 6 ? 1.3 : 1) + (i === words.length - 1 ? (opts.hold ?? 0.9) : 0),
      y: opts.y ?? -0.45,
      scale: opts.scale ?? 1,
    }));
    this.next();
  }

  clear() { this.queue = []; this.current = null; }

  next() {
    this.current = this.queue.shift() || null;
    this.timer = 0;
    if (this.current) {
      this.draw(this.current.word, this.current.color);
      const u = this.material.uniforms;
      u.uRot.value = (Math.random() - 0.5) * 0.12;
      u.uSkew.value = (Math.random() - 0.5) * 0.25;
      u.uY.value = this.current.y;
      u.uScale.value = this.current.scale * (0.85 + Math.random() * 0.15);
    }
  }

  get busy() { return !!this.current || this.queue.length > 0; }

  update(dt, time, w, h) {
    const u = this.material.uniforms;
    u.uTime.value = time;
    u.uAspect.value = w / h;
    u.uRes.value.set(w, h);
    if (!this.current) { u.uAlpha.value = Math.max(0, u.uAlpha.value - dt * 6); return; }
    this.timer += dt;
    const d = this.current.dur;
    // apparition franche + scintillement de démarrage
    const on = this.timer < 0.06 ? (Math.random() > 0.5 ? 1 : 0.2) : 1;
    const fade = this.timer > d - 0.08 ? Math.max(0, (d - this.timer) / 0.08) : 1;
    u.uAlpha.value = on * fade * (w < h ? 0.9 : 1.0) * this.gain;
    if (this.timer >= d) this.next();
  }

  render() {
    if (this.material.uniforms.uAlpha.value <= 0.001) return;
    const r = this.renderer;
    const ac = r.autoClear; r.autoClear = false;
    r.render(this.scene, this.camera);
    r.autoClear = ac;
  }
}
