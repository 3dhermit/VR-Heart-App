# Architecture

The lesson is data plus three runtime modules. `src/lessons/heart.json` says what to teach. `src/assets/anatomy/parts.json` says what the meshes are. `src/lesson/lesson.js` and `src/lesson/anatomy.js` execute a fixed set of verbs.

A longer version with the same facts is `docs/overview.md` in the git repository.

## Boot

```
index.html
  └─ webpack injects index.bundle.js
       └─ src/index.js
            ├─ ?demo=tutorial → src/tutorial.js
            └─ otherwise → src/init.js
                 └─ setupScene / onFrame in src/index.js
                      ├─ AnatomyModel.load  (src/lesson/anatomy.js)
                      └─ new Lesson         (src/lesson/lesson.js)
```

`src/init.js` owns the Three.js scene, renderer, player rig, controller models, VR button, animation loop, and the IWER fallback. `src/index.js` owns the lesson-specific camera pose, the load error line, trigger routing, and the debug HUD.

`init` passes `controls` through to `setupScene`. The original sample's tutorial scene ignores that argument; the lesson uses it to match the monitor camera to a seated viewer and to disable orbiting during XR.

## Files

| Path | Responsibility |
|---|---|
| `src/index.js` | Query flags, load, trigger routing |
| `src/init.js` | WebXR session and emulation |
| `src/lesson/anatomy.js` | GLB, explode scalar, isolate, ghost, ray pick |
| `src/lesson/lesson.js` | Steps, cards, flow, reassembly, reset |
| `src/lesson/text.js` | Panels, labels, leader lines, Continue plate |
| `src/lessons/heart.json` | Prompts, names, vocab, flow, layout numbers |
| `src/assets/anatomy/parts.json` | Per-part size, centre, explode vector, ontology id |
| `tools/validate-lesson.mjs` | Cross-check of the two JSON files |
| `tools/parts-gen.mjs` | Regenerates `parts.json` from the source GLB |

## Data split

`parts.json` is generated. It has ids (`UBERON:` / `FMA:`), mesh names, metric sizes, triangle counts, and explode offsets. It has no teaching prose.

`heart.json` is written by hand. Display names such as "Left ventricle" live in `names`, keyed by the same ids. The validator rejects a lesson that points at an unknown id, a core part with no display name, a flow hop with a bad anchor, or a step whose `outcome` is not in `objectives`.

## Explode

Each part keeps its glTF position (`home`), a direction (`out`), a spread in metres, and an `outAmount` from 0 to 1. One `factor` drives the cloud:

```
position = home + out * spread * factor * outAmount * explodeGain
```

`explodeGain` comes from the lesson (`0.27` in the current file). `setFactor` moves every part. `assemble(id)` zeroes one part's `outAmount` so the naming task can seat a single piece while the rest stay out. `scatter` sets every `outAmount` back to 1.

Offsets are the vectors stored in the registry (produced by `tools/parts-gen.mjs`), not a live radial explode from the centroid.

## Picking

`AnatomyModel.pick` returns a part id or null. Centres used for labels and for "is this part hidden" come from `Box3.setFromObject`, because the HuBMAP node origin is not the geometry centre. Ring-shaped valves always get an invisible hit sphere. The sphere's radius is divided by the mesh world scale so quantization scale on parent nodes does not shrink it to a millimetre.

`Lesson.pickOpts` can pass `only`, the set of parts still eligible after `revealPathTo` has faded occluders.

## One frame

`Lesson.update(dt, controllers)`:

1. Ease any active factor tween (smoothstep).
2. Copy the camera quaternion onto the prompt, feedback, Continue plate, and hover line so they face the head.
3. Raycast from the active controller and highlight the hit.
4. If labels are visible, re-place them on a sphere around the eye with a minimum angular gap.
5. If waypoints are visible, re-anchor them, because the heart may still be moving.

The trigger is handled in `src/index.js`, not inside `update`.

## Verbs a step may set

`enterStep` reads `action`:

| Key | Effect |
|---|---|
| `explode` | Number, or `[from, to]`. The tween target is the number, or the second element |
| `labels` | `"none"`, `"core"`, or an array of ids. Step 2 passes the four chamber ids |
| `hoverNames` | Hover writes the display name under the card |
| `isolate` | Those ids stay opaque; every other part drops to opacity 0.07 |
| `ghost` | Listed ids drop to opacity 0.18 (occluders later use 0.3) |
| `flow` | Build waypoint markers, reset the flow cursor, reveal the first part |
| `reassemble` | Shuffle the core ids into the find queue, scatter, then ask |

Continue stays disabled while `flow` or `reassemble` is set, until the task finishes.

## Scene graph

- `scene` holds `player`.
- `player` holds the camera, both controller spaces, the heart group, the lesson root, and the "Preparing the heart…" text.
- `lesson.root` holds prompt, feedback, Continue, labels, leader lines, and waypoints.

Parenting the heart to `player` is what makes `tablePlacement` a position relative to the rig rather than to the world origin.
