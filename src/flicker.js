// Clignotements « électriques » : bruit + coupures franches aléatoires (comme dans Blender).
function hash(n) { const s = Math.sin(n * 127.1 + 311.7) * 43758.5453; return s - Math.floor(s); }
function vnoise(x) { const i = Math.floor(x), f = x - i, u = f * f * (3 - 2 * f); return hash(i) * (1 - u) + hash(i + 1) * u; }

export function makeFlicker({ noise = 0.15, speed = 12, dropRate = 0.08, dropLen = [0.05, 0.25], low = 0.05, seed = Math.random() * 1000, bursts = false } = {}) {
  // coupures pré-tirées par tranche d'une seconde
  return (t) => {
    let v = 1 + (vnoise(t * speed + seed) - 0.5) * 2 * noise;
    const sec = Math.floor(t + seed);
    if (hash(sec * 3.17 + seed) < dropRate) {
      const start = hash(sec * 7.1 + seed) * 0.8;
      const len = dropLen[0] + hash(sec * 1.3 + seed) * (dropLen[1] - dropLen[0]);
      const ft = t + seed - sec;
      if (ft > start && ft < start + len) {
        v = low;
        if (bursts && Math.sin((ft - start) * 90) > 0.2) v = 0.6;   // rallumages nerveux
      }
    }
    return Math.max(0, v);
  };
}
