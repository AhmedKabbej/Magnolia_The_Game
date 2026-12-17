import gsap from 'gsap';
import * as THREE from 'three';

// Souvenirs cliquables dans chaque espace liminal : un petit point qui respire dans le décor.
// Un clic → le sous-titre du souvenir s'écrit lettre par lettre (GSAP) avec le bruit de la machine à écrire.
export const MEMORIES = {
  collines: [
    { p: 0.18, side: -2.5, label: 'LE VENT', lines: ['Papa disait que les collines respiraient.'] },
    { p: 0.5, side: 3, label: "L'HERBE", lines: ['Tu as perdu une dent ici.', 'On ne l\'a jamais retrouvée.'] },
    { p: 0.82, side: -1.5, label: 'LE CIEL', lines: ['Papa regardait la route.', 'Il ne t\'a pas dit qui il attendait.'] },
  ],
  arret: [
    { p: 0.18, side: 2.5, label: "L'ABRIBUS", lines: ['Tu attendais quelqu\'un.', 'Tu ne sais plus qui.'] },
    { p: 0.5, side: -3, label: 'LA ROUTE', lines: ['Des phares, au loin. Ils ne se sont jamais rapprochés.'] },
    { p: 0.82, side: 1.5, label: 'LE CHAMP', lines: ['Elle avait dit : ce soir.', 'Le dernier bus est à 23h51.'] },
  ],
  train: [
    { p: 0.18, side: -2.5, label: 'LE QUAI', lines: ['Maman t\'a lâché la main ici.', 'Juste une seconde.'] },
    { p: 0.5, side: 3, label: "L'EAU", lines: ['Le train glissait sur l\'eau. Personne ne trouvait ça étrange.'] },
    { p: 0.82, side: -1.5, label: 'LE WAGON', lines: ['La place à côté de toi est toujours libre.'] },
  ],
};

export class Memories {
  constructor(audio) {
    this.audio = audio;
    this.layer = document.getElementById('memories');
    this.subs = document.getElementById('subs');
    this.items = [];
    this.tl = null;
    this.v = new THREE.Vector3();
    this.fwd = new THREE.Vector3();
  }

  open(world) {
    this.close();
    this.world = world;
    const list = MEMORIES[world.id] || [];
    this.items = list.map((m, i) => {
      const el = document.createElement('button');
      el.className = 'mem';
      el.setAttribute('aria-label', `Souvenir : ${m.label}`);
      el.innerHTML = `<span class="ring"></span><span class="dot"></span><span class="lbl">${m.label}</span>`;
      el.addEventListener('click', (e) => { e.stopPropagation(); this.play(i); });
      this.layer.appendChild(el);
      const pos = world.anchor(m.p, m.side, new THREE.Vector3());
      return { ...m, el, pos, seen: false, shown: false };
    });
    this.layer.classList.add('show');
  }

  close() {
    this.tl?.kill(); this.tl = null;
    gsap.killTweensOf(this.subs);
    this.subs.innerHTML = '';
    this.subs.classList.remove('show');
    this.items.forEach((it) => it.el.remove());
    this.items = [];
    this.world = null;
    this.layer.classList.remove('show');
  }

  // place les points à l'écran (projection 3D → 2D) ; visibles seulement autour de leur moment du trajet
  update(camera, progress) {
    if (!this.world) return;
    const w = window.innerWidth, h = window.innerHeight;
    camera.getWorldDirection(this.fwd);
    for (const it of this.items) {
      this.v.copy(it.pos).sub(camera.position);
      const ahead = this.v.dot(this.fwd) > 0;
      this.v.copy(it.pos).project(camera);
      const near = Math.abs(progress - it.p) < 0.2 || (progress > 0.97 && it.p > 0.7);
      const show = near && ahead;
      // reste dans l'image même si le point sort du cadre
      const x = THREE.MathUtils.clamp((this.v.x * 0.5 + 0.5) * w, w * 0.08, w * 0.92);
      const y = THREE.MathUtils.clamp((-this.v.y * 0.5 + 0.5) * h, h * 0.14, h * 0.72);
      it.el.style.transform = `translate(${x}px, ${y}px)`;
      if (show !== it.shown) {
        it.shown = show;
        gsap.to(it.el, { autoAlpha: show ? (it.seen ? 0.45 : 1) : 0, scale: show ? 1 : 0.4, duration: 0.6, ease: 'power2.out' });
      }
    }
  }

  play(i) {
    const it = this.items[i]; if (!it) return;
    it.seen = true; it.el.classList.add('seen');
    gsap.to(it.el, { autoAlpha: 0.45, duration: 0.4 });
    gsap.fromTo(it.el.querySelector('.ring'), { scale: 1 }, { scale: 3, opacity: 0, duration: 0.7, ease: 'expo.out', clearProps: 'all' });
    this.audio.click();

    this.tl?.kill();
    gsap.killTweensOf(this.subs);
    this.subs.innerHTML = '';
    this.subs.classList.add('show');
    gsap.set(this.subs, { autoAlpha: 1 });

    const tl = this.tl = gsap.timeline({ delay: 0.25 });
    it.lines.forEach((line, li) => {
      const row = document.createElement('div'); row.className = 'sub-line';
      const chars = [...line.toUpperCase()].map((c) => {
        const s = document.createElement('span'); s.className = 'ch';
        s.textContent = c === ' ' ? ' ' : c; row.appendChild(s); return s;
      });
      const caret = document.createElement('span'); caret.className = 'caret'; caret.textContent = '█'; row.appendChild(caret);
      this.subs.appendChild(row);
      gsap.set(chars, { display: 'none', autoAlpha: 0, y: 6, filter: 'blur(4px)' });
      gsap.set(row, { display: 'none' });
      gsap.set(caret, { autoAlpha: 0 });
      if (li > 0) tl.to({}, { duration: 0.45 });
      tl.set(row, { display: 'table' });
      tl.set(caret, { autoAlpha: 1 });
      // une lettre à la fois : apparition + petit clic de frappe
      chars.forEach((c, k) => {
        tl.set(c, { display: 'inline-block' }, k === 0 ? '>' : '<0.045');
        tl.to(c, { autoAlpha: 1, y: 0, filter: 'blur(0px)', duration: 0.18, ease: 'power3.out' }, '<');
        tl.call(() => { c.after(caret); if (c.textContent !== ' ') this.audio.type(); }, null, '<');
      });
      if (li < it.lines.length - 1) tl.set(caret, { autoAlpha: 0 }, '+=0.3');
    });
    // le sous-titre reste un moment puis s'efface comme une bande qui s'use
    tl.to(this.subs, { autoAlpha: 0, filter: 'blur(6px)', duration: 1.2, ease: 'power2.in', clearProps: 'filter' }, '+=3.2');
    tl.call(() => { this.subs.innerHTML = ''; this.subs.classList.remove('show'); });
  }
}
