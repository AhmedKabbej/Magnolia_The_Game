# MAGNOLIA

![Magnolia](public/preview.webp)

Ça fait plus de trente ans qu'il fait le même rêve.
Une colline. Un arrêt de bus, la nuit. Un quai de gare.
Trois endroits, c'est tout ce qui lui reste de son enfance.

Tu te réveilles dans une régie pleine de vieilles télés qui grésillent.
Quelque part, un écran est rouge. Il mène à un des souvenirs.
Les autres ne mènent nulle part.

À chaque fois que tu reviens, la pièce a un peu changé.

Quelqu'un a enregistré par-dessus la cassette. Reste à savoir qui, et pourquoi.

---

Fait avec Three.js, la lumière est bakée dans Blender.

## Lancer

```bash
npm install
npm run dev
```

Puis ouvrir http://localhost:5173

Pour le build : `npm run build` (ça sort dans `dist/`)

## Contrôles

- molette / flèches / glisser : avancer
- clic sur un écran : rentrer dedans
- Échap ou ÉJECTER : revenir dans la salle

## Paramètres d'URL (pour tester)

- `?room=s02` : commencer dans une salle (s01, s02, s03)
- `?autostart` : passer l'écran d'accueil
- `?debug` : `window.__mag` dans la console

## Dossiers

- `src/` : le code
- `public/` : modèles 3D, textures, sons
- `tools/` : scripts Blender + scripts pour les gros fichiers
- `bake_sources/` : les textures de base en .exr (pas utilisées par le site)

## Gros fichiers

GitHub refuse les fichiers de plus de 100 Mo, donc les gros `.exr` sont coupés en morceaux.
Après un clone, pour les récupérer :

```bash
tools/join_big_files.sh
```

Si tu refais un bake, relance `tools/split_big_files.sh` avant de commit.

## Inspis

<p>
  <img src="docs/inspi/collines.webp" height="200">
  <img src="docs/inspi/arret.webp" height="200">
  <img src="docs/inspi/train.jpg" height="200">
</p>

## Musique

Lux Aeterna
