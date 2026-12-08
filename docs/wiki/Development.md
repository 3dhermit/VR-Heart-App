# Development

## Scripts

From `package.json`:

| Script | Command | Purpose |
|---|---|---|
| `npm run dev` | `webpack serve` | HTTPS dev server on port 8081 |
| `npm run build` | `webpack` | Output `dist/` |
| `npm run validate` | `node tools/validate-lesson.mjs` | Lesson JSON vs `parts.json` |
| `npm run parts` | `node tools/parts-gen.mjs …` | Rebuild `parts.json` |
| `npm run format` | `prettier --write ./src/**/*` | Format `src/` |

There is no separate test runner. ESLint runs inside the Webpack build (`eslint-webpack-plugin`, `eslint.config.cjs`).

`npm run validate` takes optional paths:

```bash
node tools/validate-lesson.mjs src/lessons/heart.json src/assets/anatomy/parts.json
```

It exits 1 when a part id, objective id, or quiz answer index does not resolve. Warnings (long prompts, a quiz item with no `source`, an objective never cited) print and still exit 0.

## Debug on a monitor

`?debug=1` (see `src/index.js`):

- A fixed HTML overlay shows step, level, explode factor, hover id, flow index out of 8, find-queue length, draw calls, and triangles.
- ArrowRight / ArrowLeft change steps. Enter or Space selects the hovered part. `r` resets.
- `window.__lesson`, `window.__anatomy`, `window.__scene`, and `window.__renderer` are set.

The HUD is a DOM node. It is useful on the monitor. It is not the student UI inside the headset.

## Desktop VR emulation

Implemented in `src/init.js`:

- Runs only when `immersive-vr` is not already supported.
- Device profile: `metaQuest3` from `iwer` `1.0.4`.
- Developer panel: `@iwer/devui` `0.1.1`.
- Emulated vertical field of view: 75°. IPD: 0. Both controllers start in front of the viewer.

The lesson then overrides the non-XR camera FOV to 88° so the monitor preview is closer to a headset lens. Entering XR replaces that projection.

## Adding or editing a step

1. Edit `src/lessons/heart.json`. Keep both `hs` and `ms` prompt strings. Point `outcome` at an existing objective id. Use part ids that exist in `parts.json`.
2. Use an `action` the runtime implements: `explode`, `labels`, `hoverNames`, `isolate`, `ghost`, `flow`, `reassemble`. See [Architecture](Architecture).
3. Run `npm run validate`.
4. Run `npm run dev` and step through with `?debug=1`.

A new organ would need its own optimized GLB, a generated registry, and a lesson file. This repository ships one lesson, `heart.json`. The loader path in `src/index.js` is fixed to `assets/anatomy/heart-male.opt.glb`.

## Dependencies that matter at runtime

| Package | Version | Where |
|---|---|---|
| `three` | 0.165.0 | Scene, GLTFLoader, WebXR, VRButton |
| `troika-three-text` | 0.49.1 | Every student-facing string |
| `gamepad-wrapper` | 1.3.4 | Trigger click |
| `iwer`, `@iwer/devui` | 1.0.4, 0.1.1 | Desktop emulation only |
| `gsap` | 3.12.5 | `src/tutorial.js` only |

`src/lesson/text.js` reads troika's private `_textRenderInfo.blockBounds` because 0.49.1 does not expose a public `textDimensions` the panel can trust. A future troika upgrade needs a check that panels still size to the wrapped text.

## Tooling notes already in the repo

- `tools/README.md` — registry generator, gltf-transform command, probe page
- `docs/gotchas.md` — bugs that showed up while the lesson was built (hit testing, card placement, label overlap)
- `docs/quest2-readability.md` — why layout is specified in degrees of view
- `docs/lesson-authoring.md` — authoring notes; the JSON sketch at the top of that file is older than `heart.json`. Prefer [Lesson](Lesson) for the live schema
