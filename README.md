# MAGNOLIA

Une salle de télévisions. Une chaise de réalisateur. Des souvenirs qui ne sont peut-être pas les tiens.

Expérience web liminale en Three.js : on entre dans une régie pleine d'écrans qui grésillent, la caméra glisse
jusqu'à la télé rouge, puis jusqu'au mur d'écrans… et on se retrouve dans la régie. Mais quelque chose a changé.
À chaque passage, la salle est un peu plus « fausse ». Chaque écran mène à un espace liminal.

## Lancer le projet

```bash
npm install
npm run dev        # http://localhost:5173
npm run build      # version de production dans dist/
```

Paramètres d'URL utiles pendant le développement :

| Paramètre | Effet |
|---|---|
| `?room=s02` | démarre directement dans une salle (`s01`, `s02`, `s03`) |
| `?autostart` | saute l'écran d'accueil |
| `?notext` | masque les textes CRT |
| `?debug` | expose `window.__mag` dans la console |

## Navigation

- **Molette / glisser / flèches** : avancer dans la boucle des salles (et dans les espaces liminaux).
- **Souris** : parallaxe de la caméra.
- **Clic sur un écran** : la caméra plonge dans la télé → espace liminal.
- **⏏ ÉJECTER** ou **Échap** : revenir dans la salle (qui aura changé).
- Rester immobile ~20 s : la salle réagit.

## Comment c'est fait

### Le « raytracing »
L'éclairage n'est pas calculé par le navigateur : il est **calculé par Cycles (path tracing) dans Blender, puis cuit
dans des textures** (lumière directe + indirecte, rebonds, ombres douces, lueur des écrans). Les textures sont
stockées en JPG **encodé en log2** (16 diaphs de dynamique dans 8 bits) et décodées dans le shader :
`L = 2^(E·16 − 12)`. Le rendu passe ensuite par le même tone mapping **AgX** que Blender.

Par-dessus, en temps réel :
- reflets du sol calculés en direct (planar reflection, floutée selon une rugosité variable) ;
- miroir d'eau du train (reflet net + ondulations) ;
- faisceaux volumétriques, nappes de brume, poussière, halos, tout en shaders ;
- écrans cathodiques (neige, bandes qui roulent, balayage) ;
- post-production : bloom, aberration chromatique, grain, vignette, déchirures VHS, extinction/allumage du tube.

### Fichiers

```
src/
  main.js            boucle, caméra, transitions, entrées, HUD
  rooms.js           chargement des salles cuites + variations « fausses » à chaque boucle
  worlds.js          espaces liminaux (ciel panoramique, herbe instanciée, miroir d'eau)
  bakedMaterial.js   matériau « lumière cuite » + brouillard
  atmosphere.js      faisceaux, halos, brume, poussière, reflets du sol
  post.js            bloom + passe « cassette »
  shaders/crtScreen.js  écran cathodique
  shaders/crtText.js    typographie cinétique façon CRT (un mot à la fois)
  audio.js           sons 100 % synthétisés (WebAudio)
  story.js           tous les textes
public/assets/
  rooms/   s01 (régie), s02 (télé rouge), s03 (mur d'écrans) : .glb + textures cuites + .json (caméra, lumières, écrans)
  worlds/  collines, arret, train : .glb + textures cuites + ciel panoramique + .json (chemin de caméra…)
```

### Modifier les textes
Tout est dans `src/story.js`. Un mot = un « plan » à l'écran.

### Brancher de vrais souvenirs sur les écrans
Chaque écran a un uniform `uMemory` (texture) et `uMix` (0 = neige, 1 = souvenir) dans
`src/shaders/crtScreen.js`. Une `THREE.VideoTexture` fonctionne directement.

### Re-cuire depuis Blender
Les scènes sources sont dans `TV_Souvenirs.blend`. Les scripts de cuisson/export sont stockés dans le .blend
(blocs texte `tv_bake.py`) et dans `tools/`. Les EXR bruts sortent dans `bake_sources/` (ignoré par git),
puis `tools/encode_bake.py` produit les JPG log2.
