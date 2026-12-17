import * as THREE from 'three';
import { EffectComposer } from 'three/addons/postprocessing/EffectComposer.js';
import { RenderPass } from 'three/addons/postprocessing/RenderPass.js';
import { UnrealBloomPass } from 'three/addons/postprocessing/UnrealBloomPass.js';
import { ShaderPass } from 'three/addons/postprocessing/ShaderPass.js';
import { OutputPass } from 'three/addons/postprocessing/OutputPass.js';

// Passe finale « cassette » : grain, aberration chromatique, vignette, courbure légère,
// déchirures VHS, neige plein écran (transitions), extinction/allumage cathodique, dérive de couleur.
const FinalShader = {
  uniforms: {
    tDiffuse: { value: null },
    uTime: { value: 0 },
    uRes: { value: new THREE.Vector2(1, 1) },
    uGrain: { value: 0.055 },
    uChroma: { value: 0.0025 },
    uVignette: { value: 1.0 },
    uStatic: { value: 0 },      // 0..1 neige plein écran
    uGlitch: { value: 0 },      // déchirures horizontales
    uPower: { value: 1 },       // 1 = allumé, 0 = éteint (effet tube)
    uFade: { value: 0 },        // fondu au noir
    uWrong: { value: 0 },       // dérive de teinte selon la boucle
    uCurve: { value: 0.035 },
    uContrast: { value: 1.35 },
    uSaturation: { value: 1.0 },
  },
  vertexShader: /* glsl */ `varying vec2 vUv; void main(){ vUv = uv; gl_Position = projectionMatrix * modelViewMatrix * vec4(position, 1.0); }`,
  fragmentShader: /* glsl */ `
    uniform sampler2D tDiffuse; uniform float uTime, uGrain, uChroma, uVignette, uStatic, uGlitch, uPower, uFade, uWrong, uCurve, uContrast, uSaturation; uniform vec2 uRes;
    varying vec2 vUv;
    float h(vec2 p){ return fract(sin(dot(p, vec2(12.9898, 78.233))) * 43758.5453); }
    void main() {
      vec2 uv = vUv;
      vec2 c = uv - 0.5;
      uv = 0.5 + c * (1.0 + uCurve * dot(c, c) * 4.0) / (1.0 + uCurve);
      // extinction cathodique : l'image s'écrase en ligne puis en point
      float pw = clamp(uPower, 0.0, 1.0);
      float sy = mix(0.004, 1.0, smoothstep(0.0, 0.55, pw));
      float sx = mix(0.0, 1.0, smoothstep(0.0, 0.18, pw));
      vec2 pc = (uv - 0.5) / vec2(max(sx, 0.0001), sy) + 0.5;
      // déchirures VHS
      float row = floor(uv.y * 90.0);
      float tear = step(1.0 - uGlitch * 0.35, h(vec2(row, floor(uTime * 15.0))));
      pc.x += tear * (h(vec2(row, uTime)) - 0.5) * 0.08 * uGlitch;
      pc.x += sin(uv.y * 400.0 + uTime * 30.0) * 0.0015 * uGlitch;
      vec2 dir = (pc - 0.5);
      float ca = uChroma * (1.0 + uGlitch * 3.0) * length(dir) * 2.0;
      vec3 col;
      col.r = texture2D(tDiffuse, pc + dir * ca).r;
      col.g = texture2D(tDiffuse, pc).g;
      col.b = texture2D(tDiffuse, pc - dir * ca).b;
      if (pc.x < 0.0 || pc.x > 1.0 || pc.y < 0.0 || pc.y > 1.0) col = vec3(0.0);
      // contraste (courbe en S autour du gris moyen)
      col = clamp(col, 0.0, 1.0);
      vec3 sc = col - 0.42;
      col = clamp(0.42 + sc * uContrast * (1.0 - 0.35 * abs(sc)), 0.0, 1.0);
      float lum = dot(col, vec3(0.2126, 0.7152, 0.0722));
      col = clamp(mix(vec3(lum), col, uSaturation), 0.0, 1.0);
      // dérive « fausse » : les ombres virent au vert sale, les hautes lumières au magenta
      float l = dot(col, vec3(0.299, 0.587, 0.114));
      col = mix(col, col * vec3(0.9, 1.08, 0.92) + vec3(0.0, 0.01, 0.0) * (1.0 - l), uWrong * 0.6);
      // neige plein écran
      float n = h(floor(gl_FragCoord.xy / 2.0) + floor(uTime * 24.0) * 7.13);
      col = mix(col, vec3(n * 0.85), uStatic);
      // grain
      float g = h(gl_FragCoord.xy + fract(uTime) * 100.0) - 0.5;
      col += g * uGrain;
      // lignes de balayage très légères
      col *= 0.96 + 0.04 * sin(gl_FragCoord.y * 3.14159);
      // vignette
      float v = smoothstep(0.95, 0.25, length(c) * uVignette * 1.1);
      col *= mix(0.35, 1.0, v);
      // point lumineux résiduel de l'extinction
      float dot0 = (1.0 - smoothstep(0.0, 0.12, pw)) * smoothstep(0.03, 0.0, length((uv - 0.5) * vec2(uRes.x / uRes.y, 1.0))) * step(0.001, pw);
      col = col * step(0.001, pw) + dot0 * 2.0;
      col = mix(col, vec3(0.0), uFade);
      gl_FragColor = vec4(col, 1.0);
    }
  `,
};

export function createPost(renderer, scene, camera) {
  const size = renderer.getSize(new THREE.Vector2());
  const composer = new EffectComposer(renderer, new THREE.WebGLRenderTarget(size.x, size.y, { type: THREE.HalfFloatType }));
  const renderPass = new RenderPass(scene, camera);
  composer.addPass(renderPass);
  const bloom = new UnrealBloomPass(new THREE.Vector2(size.x / 2, size.y / 2), 0.55, 0.6, 0.78);
  composer.addPass(bloom);
  // OutputPass : tone mapping AgX (comme Blender) + sRGB ; la passe « cassette » vient ensuite, en espace écran
  composer.addPass(new OutputPass());
  const final = new ShaderPass(FinalShader);
  composer.addPass(final);
  return {
    composer, bloom, final, renderPass,
    u: final.uniforms,
    setSize(w, h) { composer.setSize(w, h); bloom.setSize(w / 2, h / 2); final.uniforms.uRes.value.set(w, h); },
    setScene(s, c) { renderPass.scene = s; renderPass.camera = c; },
  };
}
