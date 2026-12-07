# Assets

## Heart model

| | |
|---|---|
| What the lesson loads | `src/assets/anatomy/heart-male.opt.glb` |
| Registry | `src/assets/anatomy/parts.json` |
| Notice | `src/assets/anatomy/NOTICE.md` |
| Uncompressed source | `assets-source/heart-male.glb` |
| Crosswalk | `assets-source/heart-male.crosswalk.csv` |

The NOTICE records the source as HuBMAP / Human Reference Atlas, *Reference organ — heart, male*, library v2.5, object version v1.3, retrieved 2026-11-04:

- Landing page: <https://purl.humanatlas.io/ref-organ/heart-male/v1.3>
- License: CC BY 4.0
- Original file: 4.07 MB, 164,119 triangles
- Optimized file in this repo: 656,268 bytes

`parts.json` repeats `totalTriangles: 164119` and lists 14 parts. Identity on each glTF node is `extras.ontologyid` plus a label (UBERON or FMA). three.js exposes that as `mesh.userData`. The lesson prefers `heart.json` → `names` when it prints a label.

The optimized file is meshopt-compressed. `AnatomyModel.load` calls `loader.setMeshoptDecoder(MeshoptDecoder)`. The NOTICE says the gltf-transform optimize kept `--flatten`, `--join`, `--instance`, and `--palette` false so the parts stay separate meshes. `anatomy.js` also refuses to flatten the graph: quantization scale sits on ancestor nodes, and reparenting the meshes would inflate them.

`content/SOURCES.md` states that this GLB does not contain the great vessels, pericardium, or coronary arteries. The lesson draws those ideas as waypoint markers.

Physiology text in the lesson file is adapted from OpenStax *Anatomy and Physiology*, chapter 19, CC BY 4.0. The in-app credit lines are the `credits` array, shown on the end card, and the attribution strip in `src/index.html`.

The NOTICE says the model is reference geometry for teaching, not for clinical use.

## What Webpack copies

`copy-webpack-plugin` copies all of `src/assets` to `dist/assets`. That includes the heart, the font, and the original demo files:

| File | Used by |
|---|---|
| `anatomy/heart-male.opt.glb`, `parts.json`, `NOTICE.md` | Lesson |
| `SpaceMono-Bold.ttf` | Lesson text and the demo score |
| `blaster.glb`, `target.glb`, `spacestation.glb` | `?demo=tutorial` |
| `laser.ogg`, `score.ogg` | `?demo=tutorial` |

`assets-source/` is outside that copy, so the 4 MB GLB is not part of the Pages upload. `assets-source/AnatomogeCapture_clip.mp4` is also outside `src/` and nothing in `src/` references it. Treat the clip as work in progress.

## Regenerating the registry

```bash
npm run parts
```

runs `tools/parts-gen.mjs` on the uncompressed GLB and the crosswalk, and overwrites `src/assets/anatomy/parts.json`. The script's own header says it writes geometry and identity only: id, label, system, explode axis, spread. Teaching text stays in the lesson file.

`tools/probe-anatomy.html` loads the shipped GLB in a plain page for inspection. It is not part of the lesson route. `tools/README.md` describes serving it with a static file server.
