import * as THREE from 'three';

// Écran cathodique : neige animée, bandes, lignes de balayage, vignette,
// souvenir (texture) qui peut remplacer la neige. Sortie lumineuse (pour le bloom).
export function createScreenMaterial({ tint = [0.85, 0.92, 1.0], intensity = 1.0, style = 0.2, seed = Math.random() * 100 } = {}) {
  return new THREE.ShaderMaterial({
    uniforms: {
      uTime: { value: 0 },
      uTint: { value: new THREE.Color(...tint) },
      uIntensity: { value: intensity },
      uBase: { value: intensity },
      uStyle: { value: style },
      uSeed: { value: seed },
      uHover: { value: 0 },
      uPower: { value: 1 },
      uMix: { value: 0 },
      uMemory: { value: null },
      uHasMemory: { value: 0 },
      uWrong: { value: 0 },
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv;
      void main() {
        vUv = uv;
        gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0);
      }
    `,
    fragmentShader: /* glsl */ `
      uniform float uTime, uIntensity, uStyle, uSeed, uHover, uPower, uMix, uHasMemory, uWrong;
      uniform vec3 uTint;
      uniform sampler2D uMemory;
      varying vec2 vUv;

      float hash(vec3 p) { p = fract(p * 0.3183099 + 0.1); p *= 17.0; return fract(p.x * p.y * p.z * (p.x + p.y + p.z)); }
      float noise(vec3 x) {
        vec3 i = floor(x); vec3 f = fract(x); f = f * f * (3.0 - 2.0 * f);
        return mix(mix(mix(hash(i + vec3(0,0,0)), hash(i + vec3(1,0,0)), f.x), mix(hash(i + vec3(0,1,0)), hash(i + vec3(1,1,0)), f.x), f.y),
                   mix(mix(hash(i + vec3(0,0,1)), hash(i + vec3(1,0,1)), f.x), mix(hash(i + vec3(0,1,1)), hash(i + vec3(1,1,1)), f.x), f.y), f.z);
      }
      float fbm(vec3 p) { float v = 0.0, a = 0.5; for (int i = 0; i < 5; i++) { v += a * noise(p); p *= 2.03; a *= 0.5; } return v; }

      void main() {
        vec2 uv = vUv;
        float t = floor(uTime * 24.0) + uSeed * 13.0;   // neige à ~24 i/s comme un vrai tube
        // bande qui roule (instabilité verticale)
        float roll = fract(uTime * 0.11 + uSeed);
        float rollBand = smoothstep(0.0, 0.04, abs(uv.y - roll)) ;
        uv.x += (1.0 - rollBand) * 0.01 * sin(uTime * 40.0);
        uv.x += (hash(vec3(floor(uv.y * 120.0), t, uSeed)) - 0.5) * 0.004 * (1.0 + uHover * 4.0);

        // neige fine
        float grain = hash(vec3(floor(uv * vec2(220.0, 170.0)), t));
        float grey = mix(0.25, 1.0, grain);
        // « flammes » horizontales étirées
        float band = fbm(vec3(uv.x * 1.6, uv.y * 9.0, t * 0.035 + uSeed));
        band = smoothstep(0.42, 0.68, band) * mix(0.7, 1.0, grain);
        float snow = mix(grey, band, uStyle);

        vec3 col = vec3(snow) * uTint;
        if (uHasMemory > 0.5) {
          vec3 mem = texture2D(uMemory, uv).rgb;
          mem = mix(mem, mem * grey * 1.3, 0.25);
          col = mix(col, mem, uMix);
        }
        // lignes de balayage + vignette du tube
        float scan = 0.78 + 0.22 * sin(uv.y * 3.14159 * 2.0 * 240.0);
        float vig = smoothstep(0.75, 0.25, length(vUv - 0.5));
        col *= scan * mix(0.15, 1.0, vig);
        col *= mix(1.0, 0.6, 1.0 - rollBand);
        // survol : la neige s'emballe et s'éclaircit
        col *= 1.0 + uHover * (0.6 + 0.4 * sin(uTime * 30.0));
        // « faux » : légère dérive rouge
        col = mix(col, col * vec3(1.3, 0.55, 0.55), uWrong);
        gl_FragColor = vec4(col * uIntensity * uPower, 1.0);
      }
    `,
    toneMapped: false,
  });
}
