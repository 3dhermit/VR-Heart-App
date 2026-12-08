# App overview

VR Heart App, on `main`, is a WebXR heart lesson. This page follows the code in `src/`, `tools/`, and `src/lessons/heart.json`. The GitHub Actions workflow also publishes the `anatomy-vr` branch at `/next/` when that branch exists. That branch is a different tree and is not described here.

## What the app is

`src/index.html` is titled **Heart & Circulation — VR Lesson**. `src/index.js` boots straight into the lesson unless the query string asks for the old demo.

A student sees a gray studio scene (`0x808080`) with image-based lighting from Three.js `RoomEnvironment`. The heart sits on a table in front of them. A prompt card and a feedback card stand to one side of the model. A **Continue (trigger)** plate sits lower in the view. Part names, when a step asks for them, are troika text meshes with leader lines.

Nothing is written to `localStorage`, a server, or an account. `Lesson.reset()` wipes step index, flow progress, highlights, and explode state in memory, then starts step 1 again. The end card tells the next student to press the trigger to start over.

## Entry points

`src/index.js` reads the query string:

| Query | Behavior |
|---|---|
| *(none)* | Lesson, `defaultLevel` from the JSON (`hs`) |
| `?level=ms` | Same steps, `ms` strings for prompts and vocab |
| `?debug=1` | Adds a fixed HTML HUD and keyboard shortcuts. Also sets `window.__lesson`, `window.__anatomy`, `window.__scene`, and `window.__renderer` |
| `?demo=tutorial` | Dynamic-imports `src/tutorial.js` and skips the lesson |

Any other `level` value falls through to the `hs` string, because `Lesson.textOf` uses `field[level] || field.hs`.

Debug keys, only when `?debug=1` is set: ArrowRight `next()`, ArrowLeft `prev()`, Enter or Space `select(hover)`, `r` `reset()`.

## Boot sequence

`init()` in `src/init.js` prepares the session, then calls `setupScene` and `onFrame` from the entry that was chosen.

1. If `navigator.xr.isSessionSupported('immersive-vr')` is false, construct `XRDevice` from `iwer` with the `metaQuest3` profile, install that runtime, and mount `@iwer/devui`. The emulated device sets a 75° vertical field of view and an IPD of 0, and poses both controllers in front of the viewer.
2. Create the scene, a perspective camera, `OrbitControls`, and a `WebGLRenderer` with `xr.enabled`.
3. Parent the camera and both controller ray/grip spaces under a `player` group.
4. On controller `connected`, wrap `e.data.gamepad` in `GamepadWrapper` and store it as `controllers.left` or `controllers.right`.
5. Append `VRButton.createButton(renderer)` so the page can request an `immersive-vr` session.
6. Run `renderer.setAnimationLoop`. Each frame updates gamepads, calls `onFrame`, and renders.

`setupScene` in `src/index.js` then:

- On desktop (`controls` exists), sets the camera FOV to 88°, aims it at table height, and disables orbit controls while an XR session is running.
- On `sessionstart`, calls `renderer.xr.setFoveation(1)` when that method exists.
- Shows the status line "Preparing the heart…".
- Loads the heart, builds the lesson, hides the status line, and calls `lesson.enterStep(0)`.

If the GLB fails to load, the status line becomes "The heart could not be loaded. Ask your teacher to reload the page."

The model is parented to `player`, then placed with `runtime.tablePlacement` from the lesson file: scale `2.4`, `0.7` m in front of the rig, table height `1.34` m. `runtime.explodeGain` (`0.27`) replaces the class default of `0.55`.

## Modules

| File | Role |
|---|---|
| `src/index.js` | Mode switch, table camera, trigger routing, debug HUD |
| `src/init.js` | WebXR boilerplate and IWER. Copyright header is Meta's; MIT |
| `src/lesson/anatomy.js` | `AnatomyModel`: load the meshopt GLB, bind `parts.json`, explode, isolate, ghost, highlight, pick |
| `src/lesson/lesson.js` | `Lesson`: step machine, cards, waypoints, flow task, naming task, reset |
| `src/lesson/text.js` | troika text, `Panel`, labels, leader lines, Continue plate. Font file `assets/SpaceMono-Bold.ttf` |
| `src/lessons/heart.json` | Lesson content and the numbers the layout code reads |
| `src/assets/anatomy/parts.json` | Generated geometry registry: id, mesh name, size, explode vector, spread |
| `src/tutorial.js` | Target-practice demo: blaster, targets, score, laser and score sounds, haptics, GSAP |
| `tools/validate-lesson.mjs` | Fails if the lesson names a part id the registry does not have |
| `tools/parts-gen.mjs` | Rebuilds `parts.json` from the source GLB and crosswalk CSV |
| `tools/probe-anatomy.html` | Standalone page that loads the shipped GLB outside the lesson |
| `webpack.config.cjs` | Dev server and the copy of `src/assets` into `dist/assets` |

`gsap` is imported only by `src/tutorial.js`. The lesson moves the explode factor with its own tween in `Lesson.update`.

## How a frame works

`onFrame` returns until the heart has loaded. Then:

1. `lesson.update` advances explode tweens, billboards the cards and Continue plate to the camera, raycasts from the right controller (or the left, if the right is absent), and highlights the part under the ray.
2. A trigger click (`XR_BUTTONS.TRIGGER` via `gamepad-wrapper`) does one of three things:
   - If the lesson is finished, `reset()`.
   - Else if the ray hits the Continue plate and Continue is enabled, `next()`.
   - Else `select(lesson.hover)` on the highlighted part.

Hover names appear only when the current step's `action.hoverNames` is true (steps 2 and 3). Other steps still highlight the mesh.

## The five steps

Steps are `heart.json` → `steps`, in order. Entering a step clears materials, shows or hides labels, runs `isolate` / `ghost` / `flow` / `reassemble`, then tweens `AnatomyModel.factor` to the step's `explode` target. An explode value of `0` uses a 0.6 s tween. Any other number uses 5 s. A two-number explode range uses the second number as the target, so step 2 plays a 5 s tween out to factor `1`. The student does not scrub that value.

| # | id | Verb in the prompt | What the code does | Continue |
|---|---|---|---|---|
| 1 | `s1-orient` | LOOK | Factor 0, no labels, hover names off. Trigger on a part speaks its lesson name and vocab line | Enabled immediately |
| 2 | `s2-explode` | EXPLODE | Tweens factor to 1. Labels the four chambers. Hover shows the name | Enabled immediately |
| 3 | `s3-compare` | ISOLATE | `isolate` left ventricle (`UBERON:0002084`) and `ghost` right ventricle (`UBERON:0002080`) at factor 0.25 | Enabled immediately |
| 4 | `s4-trace` | TRACE | Factor 0.55, waypoint markers on, labels off. Trigger must hit the eight flow parts in order | Enabled after the eighth correct part |
| 5 | `s5-retrieve` | REASSEMBLE | `scatter()` then tween to factor 1. Asks for each core part. A correct trigger sets that part's `outAmount` to 0 so it snaps home | Enabled after all eight core parts are named |

After step 5, Continue calls `finish()`: labels and waypoints hide, the heart tweens home, and the prompt shows `title` plus the `credits` array. The feedback line is "Press the trigger anywhere to start again for the next student." Any trigger then resets.

### Tracing blood (step 4)

`flow.order` has 12 hops. Eight have `kind: "part"` and four have `kind: "waypoint"`. Waypoints are spheres and labels parented in the scene. They are anchored to a real part plus an offset in model metres. The GLB has no great vessels; `content/SOURCES.md` and the flow note in the JSON say the same thing.

Part order the trigger must follow:

1. Right atrium (`UBERON:0002078`)
2. Tricuspid valve (`UBERON:0002134`)
3. Right ventricle (`UBERON:0002080`)
4. Pulmonary valve (`UBERON:0002146`)
5. Left atrium (`UBERON:0002079`)
6. Mitral valve (`UBERON:0002135`)
7. Left ventricle (`UBERON:0002084`)
8. Aortic valve (`UBERON:0002137`)

Waypoint labels, in file order: "From the body", "To the lungs", "From the lungs", "To the body".

A correct part flashes green. A wrong part flashes red and the feedback card names what was hit. After two misses the card names the expected part. When the ray from the eye to the expected part hits something nearer, the card says the target is deeper in. `revealPathTo` ghosts blockers at opacity 0.3 and removes them from the pick set so the ray can reach the asked part.

On the eighth correct part the card says the path is complete and that the vessel leaving for the lungs carries low-oxygen blood. That sentence is written in `lesson.js`, not loaded from `misconceptions`.

### Naming (step 5)

The queue is `tiers.core` (eight ids) passed through `Lesson.shuffle`. The swap index is `(i + 1) * 1103515245 % (i + 1)`, so the order is the same on every load. Detail-tier parts are never asked. When the queue is empty, the card says the heart is reassembled and the factor tweens to 0, which brings the detail parts home as well.

## Layout

`runtime.ui` is in degrees of view, plus a depth in metres (`panelDepthMetres: 0.62`). `Lesson.planUi` measures `AnatomyModel.angularExtents` from an eye point at `eyeHeightMetres` (1.45 m) while the model is at the widest explode factor any step requests. The prompt card is placed outside that angular span, on the left unless that side would pass `maxComfortAzDeg` (45°), in which case the side flips.

Prompt and feedback panels stack upward from `panelBottomElevDeg`. Troika measures text asynchronously; `Panel.set` refits in the `sync` callback and `relayout` runs again so the plate matches the wrapped block. Empty feedback hides its plate (`text.js`).

Labels are placed on a sphere around the eye and spread until neighbors are at least 12° apart in azimuth and 6° in elevation (`Lesson.spreadAngles`).

## Anatomy model

`AnatomyModel.load` uses `GLTFLoader` plus `MeshoptDecoder` on `assets/anatomy/heart-male.opt.glb`. Each mesh whose name is in `parts.json` is kept. Its material is cloned (the source shares one material) and tinted by `system`: chamber, valve, or support. Unknown meshes are ignored.

Per part the registry stores `center`, `size` (metres), `out` (a direction), and `spread` (metres). `apply()` offsets each mesh from its authored position along `out` by `spread * factor * outAmount * explodeGain`. `assemble(id)` sets one part's `outAmount` to 0.

`pick` raycasts meshes. Valves, and any part whose scaled box is thinner than `hitSphereMinMetres` (0.025 m), also get an invisible sphere of that radius so the ray can hit a ring or a small papillary muscle. The sphere is parented to the mesh and scaled by the mesh's world scale, because quantization scale lives on ancestor nodes.

`parts.json` lists 14 parts and `totalTriangles: 164119`. The core tier is the four chambers and four valves. The detail tier is the septum (`UBERON:0002094`) and five papillary muscles (`FMA:7264`, `FMA:7267`, `FMA:7265`, `FMA:7262`, `FMA:7261`). Student-facing names are `lesson.names`, for example `UBERON:0002084` → "Left ventricle". The registry label ("heart left ventricle") is the fallback when `names` has no entry.

## What the lesson file holds vs what is shown

The validator (`npm run validate`) checks the whole file: every tier id exists, flow anchors exist, each step cites an objective, prompts have both `hs` and `ms`, vocab ids exist, quiz answer indexes are in range, and `names` covers every core id.

The runtime reads: `defaultLevel`, `steps`, `names`, `vocab`, `tiers`, `flow`, `runtime`, `title`, `credits`, and `misconceptions` (see the gap below).

These fields are in `heart.json` and checked or stored, and no lesson module reads them onto a mesh:

- `standards` (HS-LS1-2, MS-LS1-3, including the standard text and the "how this lesson meets it" notes)
- `bigQuestion`
- `objectives` (steps point at `o1`–`o4`, but the objective sentences are not drawn)
- `quiz` (four multiple-choice items adapted from OpenStax)
- `timeMinutes.withDetail` (18). `timeMinutes.core` (12) matches the sum of `steps[].minutes`. Nothing in `src/` reads either number
- `misconceptions[].correction` and `misconceptions[].surfacedAs`

`Lesson.misconceptionFor` looks up `surfaceAs` on the misconception whose `step` matches. The JSON key is `surfacedAs`, and the sentence written for a student is `correction`. The lookup therefore returns an empty string, and `say` ignores it. Step 2 and step 4 still run; they just do not show those authored sentences. Step 4's low-oxygen reminder is the hardcoded line in `select()`.

## Assets

Shipped by Webpack's `CopyPlugin` from `src/assets` to `dist/assets`:

- `anatomy/heart-male.opt.glb` — meshopt-compressed heart the lesson loads (656,268 bytes in the repo)
- `anatomy/parts.json`, `anatomy/NOTICE.md`
- `SpaceMono-Bold.ttf` — lesson text and the demo score
- `blaster.glb`, `target.glb`, `spacestation.glb`, `laser.ogg`, `score.ogg` — `?demo=tutorial` only

Kept outside `src/` so they are not copied into `dist/`:

- `assets-source/heart-male.glb` — uncompressed HuBMAP GLB (the NOTICE records 4.07 MB and 164,119 triangles)
- `assets-source/heart-male.crosswalk.csv`
- `assets-source/AnatomogeCapture_clip.mp4` — present in the tree, not referenced by `src/`

Regenerate the registry (does not change the GLB):

```bash
npm run parts
```

which runs:

```bash
node tools/parts-gen.mjs \
  assets-source/heart-male.glb \
  assets-source/heart-male.crosswalk.csv \
  src/assets/anatomy/parts.json
```

The optimized GLB was produced with gltf-transform, documented in `src/assets/anatomy/NOTICE.md` and `tools/README.md`. Loading it requires the Meshopt decoder that `anatomy.js` registers. The NOTICE says `--flatten`, `--join`, `--instance`, and `--palette` were left false so part names survive.

## Build and publish

`webpack.config.cjs` serves HTTPS on `0.0.0.0:8081` for `npm run dev`. `npm run build` writes `dist/` and cleans it first. ESLint runs as part of the Webpack build (`eslint-webpack-plugin`).

`.github/workflows/deploy.yml`:

- Push to `main`: validate and build `main`, and if `origin/anatomy-vr` exists, validate and build that branch too. One Pages artifact: `main` at the site root, `anatomy-vr` under `next/`.
- Push to `anatomy-vr`: install, validate, and build only. The workflow comments explain that the `github-pages` environment accepts a deploy from the default branch.

Live URLs that returned HTTP 200 while these docs were written:

- <https://3dhermit.github.io/VR-Heart-App/>
- <https://3dhermit.github.io/VR-Heart-App/next/>
- <https://3dhermit.github.io/VR-Heart-App/docs/>

## Work in progress

- **Headset-local copy.** GitHub is for development. The classroom plan is to run the built lesson from the headset's own storage. The app has no installer for that yet. WebXR does not start from a `file://` folder; the device copy still needs an `https://` address.
- **Quiz.** Four items live in `heart.json` and `validate-lesson.mjs` checks their answer indexes. `Lesson` never reads `data.quiz`, so a student cannot answer them in the headset.
- **Misconception copy.** Two corrections are authored and attached to `s2-explode` and `s4-trace`. The runtime reads a different property name (`surfaceAs`), so those strings are not shown. The pulmonary-artery exception the step-4 card does show is a string literal in `lesson.js`.
- **Detail-tier lesson.** `timeMinutes.withDetail` is 18 and the detail parts can be pointed at (with hit spheres). No step uses them as targets, and there is no query flag that starts a longer lesson.
- **Lecture clip.** `assets-source/AnatomogeCapture_clip.mp4` is not loaded.
- **Lesson audio and haptics.** Laser audio, score audio, and `gamepad.getHapticActuator().pulse` exist in `src/tutorial.js` only.
- **Explode control.** Step prompts tell the student to pull the heart apart. The factor animation is automatic on step entry.
- **Find-order.** The step-5 queue is a fixed permutation, so each run asks for the core parts in the same order.
- **Candidate branch.** `anatomy-vr` is what `/next/` is built from. Treat it as separate work. This overview matches `main`.
