import * as THREE from 'three';

// Brouillard partagé par tous les matériaux maison (exponentiel + plus dense près du sol).
export const fog = {
  uFogColor: { value: new THREE.Color(0.012, 0.018, 0.026) },
  uFogDensity: { value: 0.08 },
  uFogHeight: { value: 1.2 },
};

// Matériau « éclairage cuit » : la texture est un JPG encodé en log2 (16 diaphs) produit
// depuis la cuisson Cycles (lancer de rayons). Décodage : L = 2^(E*16 - 12).
export function createBakedMaterial(map, { exposure = 1, tint = new THREE.Color(1, 1, 1) } = {}) {
  map.colorSpace = THREE.NoColorSpace;
  map.flipY = false;
  map.anisotropy = 8;
  return new THREE.ShaderMaterial({
    uniforms: {
      uMap: { value: map },
      uExposure: { value: exposure },
      uTint: { value: tint },
      uDim: { value: 1 },
      ...fog,
    },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vWorld;
      void main() {
        vUv = uv;
        vec4 w = modelMatrix * vec4(position, 1.0);
        vWorld = w.xyz;
        gl_Position = projectionMatrix * viewMatrix * w;
      }
    `,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap; uniform float uExposure, uDim, uFogDensity, uFogHeight; uniform vec3 uTint, uFogColor;
      varying vec2 vUv; varying vec3 vWorld;
      void main() {
        vec3 e = texture2D(uMap, vUv).rgb;
        vec3 L = exp2(e * 16.0 - 12.0) * uExposure * uTint * uDim;
        float d = distance(cameraPosition, vWorld);
        float hf = mix(1.6, 0.6, clamp(vWorld.y / max(uFogHeight, 0.01), 0.0, 1.0));
        float f = 1.0 - exp(-uFogDensity * d * hf);
        gl_FragColor = vec4(mix(L, uFogColor, f), 1.0);
      }
    `,
  });
}

// Variante réfléchissante (carrosserie laquée, vitres) : lumière cuite + reflet du ciel panoramique
// calculé en temps réel selon l'angle de vue (Fresnel). Plus la surface cuite est sombre (vitres),
// plus le reflet domine — comme un verre noir.
export function createBakedReflectiveMaterial(map, sky, { exposure = 1, skyExposure = 1, strength = 0.5 } = {}) {
  map.colorSpace = THREE.NoColorSpace; map.flipY = false; map.anisotropy = 8;
  return new THREE.ShaderMaterial({
    uniforms: { uMap: { value: map }, uSky: { value: sky }, uExposure: { value: exposure }, uSkyExposure: { value: skyExposure }, uStrength: { value: strength }, uRot: { value: 0 }, ...fog },
    vertexShader: /* glsl */ `
      varying vec2 vUv; varying vec3 vWorld; varying vec3 vN;
      void main() { vUv = uv; vec4 w = modelMatrix * vec4(position, 1.0); vWorld = w.xyz; vN = normalize(mat3(modelMatrix) * normal);
        gl_Position = projectionMatrix * viewMatrix * w; }`,
    fragmentShader: /* glsl */ `
      uniform sampler2D uMap, uSky; uniform float uExposure, uSkyExposure, uStrength, uRot, uFogDensity; uniform vec3 uFogColor;
      varying vec2 vUv; varying vec3 vWorld; varying vec3 vN;
      vec3 sky(vec3 d) {
        float u = atan(d.z, d.x) / 6.2831853 + 0.75 + uRot;
        float v = asin(clamp(d.y, -1.0, 1.0)) / 3.14159265 + 0.5;
        return exp2(texture2D(uSky, vec2(u, v)).rgb * 16.0 - 12.0) * uSkyExposure;
      }
      void main() {
        vec3 L = exp2(texture2D(uMap, vUv).rgb * 16.0 - 12.0) * uExposure;
        vec3 N = normalize(vN); vec3 V = normalize(cameraPosition - vWorld);
        if (dot(N, V) < 0.0) N = -N;
        vec3 R = reflect(-V, N);
        // sous l'horizon : le miroir d'eau renvoie le ciel inversé
        vec3 env = R.y >= 0.0 ? sky(R) : sky(vec3(R.x, -R.y, R.z)) * 0.85;
        float fres = 0.04 + 0.96 * pow(1.0 - max(dot(N, V), 0.0), 5.0);
        float lum = dot(L, vec3(0.2126, 0.7152, 0.0722)) / max(uExposure, 1e-4);
        float dark = 1.0 - smoothstep(0.03, 0.6, lum);        // vitres noires = miroir
        float k = uStrength * mix(fres, mix(0.35, 1.0, fres), dark);
        vec3 c = L + env * k;
        float d = distance(cameraPosition, vWorld);
        gl_FragColor = vec4(mix(c, uFogColor, 1.0 - exp(-uFogDensity * d)), 1.0);
      }`,
  });
}
