// Écran d'intro : le rêve, le réveil, les trois souvenirs. Calé sur la voix de public/Intro.MP3 (70 s).
// Les temps (secondes) viennent d'une transcription mot à mot de l'audio : chaque ligne apparaît quand la voix la dit.
// L'horloge est celle du <audio> lui-même (currentTime) : si le son démarre en retard ou bufferise, le texte attend.
//   dream : plan du rêve (rose, flou). wake : coupure de bande au réveil. wiper : la ligne déclenche un coup d'essuie-glace.
const BEATS = [
  { at: 0.1, dream: true, lines: [[0.1, 'Un dimanche dans les collines.'], [2.2, 'Papa disait qu\'elles respiraient.']] },
  { at: 4.75, dream: true, lines: [[4.75, 'Un arrêt de bus, la nuit.'], [7.1, 'J\'attendais quelqu\'un.'], [8.7, 'Des phares, au loin.'], [10.65, 'Ils ne se rapprochaient jamais.']] },
  { at: 12.85, dream: true, lines: [[12.85, 'Un quai de gare, très tôt.'], [15.1, 'Maman m\'a lâché la main.'], [16.65, 'Juste une seconde.']] },
  { at: 18.7, wake: true, lines: [[18.75, 'J\'ouvre les yeux.']] },
  { at: 20.1, lines: [[20.15, 'Je suis allongé sur le canapé.'], [22.2, 'Mon dos me fait mal.'], [24.0, 'J\'ai encore mes chaussures.']] },
  { at: 25.7, lines: [[25.75, 'Le magnétoscope clignote.'], [27.65, '12:00', 'clock']] },
  { at: 30.0, lines: [[30.05, 'Ce rêve.'], [31.35, 'Encore ce rêve.']] },
  { at: 33.0, lines: [[33.05, 'Ça fait combien de temps, maintenant ?'], [34.8, 'Trente ans ? Plus ?']] },
  { at: 36.8, lines: [[36.85, 'J\'ai quarante-deux ans'], [37.8, 'et je rêve toujours de ces endroits.']] },
  { at: 40.2, lines: [[40.25, 'Les collines.'], [41.35, 'L\'arrêt de bus.'], [42.55, 'Le train.']] },
  { at: 43.45, lines: [[43.5, 'C\'est tout ce qu\'il me reste.'], [45.05, 'Ces trois souvenirs.']] },
  { at: 46.65, lines: [[46.7, 'Le reste, c\'est le noir.'], [48.8, 'Comme si quelqu\'un avait enregistré'], [50.65, 'par-dessus la cassette.']] },
  { at: 52.15, lines: [[52.2, 'C\'était juste un rêve.'], [53.8, 'C\'est toujours juste un rêve.']] },
  { at: 56.05, lines: [[56.1, 'Dehors, il pleut.'], [57.95, 'Une voiture passe.'], [59.45, 'Ses phares glissent sur le plafond.']] },
  { at: 61.4, lines: [[61.4, 'Ses essuie-glaces font…']] },
  { at: 63.3, wiper: true, lines: [[63.3, 'chhh…', 'chhh'], [64.9, 'chhh…', 'chhh'], [66.5, 'chhh…', 'chhh']] },
];
const END = 70.2;        // fin du fichier audio
const OUT_EARLY = 0.35;  // un plan s'efface un peu avant le suivant

function fadeOut(el, sec) {
  const v0 = el.volume, t0 = performance.now();
  const id = setInterval(() => {
    const k = Math.min(1, (performance.now() - t0) / (sec * 1000));
    el.volume = v0 * (1 - k);
    if (k >= 1) { clearInterval(id); el.pause(); }
  }, 50);
}

const tc = (s) => { s = Math.max(0, Math.floor(s)); return `0:${String(Math.floor(s / 60)).padStart(2, '0')}:${String(s % 60).padStart(2, '0')}`; };

function buildBeat(b) {
  const beat = document.createElement('div');
  beat.className = 'story-beat' + (b.dream ? ' dream' : '');
  // toutes les lignes sont posées d'avance (invisibles) : rien ne saute quand une nouvelle apparaît
  b.lines.forEach(([, t, cls]) => {
    const line = document.createElement('div');
    line.className = 'story-line' + (cls ? ' ' + cls : '');
    line.textContent = t;
    beat.appendChild(line);
  });
  return beat;
}

let skipFn = null;
export function skipStory(force = false) { skipFn?.(force); }

export function playStory(audio) {
  const root = document.getElementById('story');
  const box = root.querySelector('.story-lines');
  const tcEl = root.querySelector('.story-tc');
  const bar = root.querySelector('.story-track i');
  const music = new Audio(import.meta.env.BASE_URL + 'Intro.MP3');
  music.preload = 'auto';
  music.volume = 0.95;
  const t0 = performance.now();
  let over = false, raf = 0;
  let beatIdx = -1, beatEl = null, shown = 0;
  // horloge : l'audio s'il joue ; sinon (lecture refusée) le temps réel
  let fallback = false;
  const now = () => (fallback ? (performance.now() - t0) / 1000 : music.currentTime);

  const glitch = () => { root.classList.remove('glitch'); void root.offsetWidth; root.classList.add('glitch'); };

  return new Promise((resolve) => {
    const end = (skipped) => {
      if (over) return;
      over = true; skipFn = null;
      cancelAnimationFrame(raf);
      fadeOut(music, skipped ? 0.5 : 1.2);
      root.classList.add('eject');
      root.classList.remove('show');
      setTimeout(() => { box.innerHTML = ''; root.classList.remove('eject', 'glitch', 'dreaming'); bar.style.transform = ''; tcEl.textContent = tc(0); }, 1300);
      resolve();
    };

    const loop = () => {
      if (over) return;
      const t = now();
      tcEl.textContent = tc(t);
      bar.style.transform = `scaleX(${Math.min(1, t / END)})`;

      const next = BEATS[beatIdx + 1];
      // le plan courant s'efface juste avant le suivant
      if (beatEl && next && t >= next.at - OUT_EARLY) beatEl.classList.add('out');
      if (next && t >= next.at) {
        if (beatEl) { const old = beatEl; old.classList.add('out'); setTimeout(() => old.remove(), 700); }
        beatIdx++; shown = 0;
        beatEl = buildBeat(next);
        box.appendChild(beatEl);
        root.classList.toggle('dreaming', !!next.dream);
        if (next.wake) glitch();
      }
      const b = BEATS[beatIdx];
      if (b) {
        while (shown < b.lines.length && t >= b.lines[shown][0]) {
          const el = beatEl.children[shown];
          [...beatEl.children].forEach((c) => c.classList.remove('cur'));
          el.classList.add('on', 'cur');
          if (b.wiper) audio.wiper();
          shown++;
        }
      }
      if (t >= END || (music.ended && !fallback)) return end(false);
      raf = requestAnimationFrame(loop);
    };

    // pas de saut accidentel au clavier juste après le lancement ; le bouton, lui, passe toujours
    skipFn = (force) => { if (force || performance.now() - t0 > 1000) end(true); };
    music.addEventListener('ended', () => end(false));
    root.classList.add('show');
    glitch();
    music.play().catch(() => { fallback = true; });
    raf = requestAnimationFrame(loop);
  });
}
