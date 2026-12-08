# VR Heart App

A classroom WebXR lesson. A student puts on a headset, looks at a reference model of a human heart on a virtual table, watches it come apart, points at chambers and valves with a controller, traces one path of blood through them, and puts the heart back together by naming each part.

The lesson page is titled **Heart & Circulation — VR Lesson**. The default experience is the lesson. There is no account, no typing, and no score stored anywhere.

**GitHub is for development only.** The repository is <https://github.com/3dhermit/VR-Heart-App>. Source, review, and these docs live there. The classroom copy is meant to run from the headset's own storage, not from GitHub.

**Development preview:** <https://3dhermit.github.io/VR-Heart-App/>

**Docs:** <https://3dhermit.github.io/VR-Heart-App/docs/>

Opening the built files as `file://` on the headset does not start VR. WebXR needs a secure `https://` address. Putting `dist/` on the device and serving it there is still work in progress.

Those pages are generated from `docs/wiki/` (the nav is `docs/wiki/_Sidebar.md`), this README, and [docs/overview.md](docs/overview.md). `npm run build` writes them to `dist/docs/`. Webpack sets no `publicPath`, so the lesson, `/next/`, and the docs keep relative URLs.

## What you can do

- Walk through five steps stored in `src/lessons/heart.json` (about 12 minutes at the timings in that file).
- Read two wording levels: grades 9–12 by default, grades 6–8 with `?level=ms`.
- Point with either controller. The trigger selects the part under the ray, or the in-world **Continue** plate.
- On a desktop without a headset, orbit the same scene. If the browser has no `immersive-vr` support, the page installs the Immersive Web Emulation Runtime so you can still enter VR.
- Open the original target-practice demo with `?demo=tutorial`.

The lesson file also records NGSS alignments **HS-LS1-2** and **MS-LS1-3**, a four-item quiz, and misconception notes. The headset runtime does not render the quiz or those notes. See [Work in progress](docs/overview.md#work-in-progress).

## Tech stack

| | |
|---|---|
| Runtime | [Three.js](https://threejs.org/) `0.165.0`, `troika-three-text` `0.49.1`, `gamepad-wrapper` `1.3.4` |
| Desktop VR emulation | `iwer` `1.0.4`, `@iwer/devui` `0.1.1` (only when native `immersive-vr` is missing) |
| Animation (demo only) | `gsap` `3.12.5`, used by `src/tutorial.js` |
| Build | Webpack `5.94.0`, `webpack-dev-server` `5.1.0`, Node.js `20.x` in CI |
| Lesson check | `node tools/validate-lesson.mjs` (`npm run validate`) |

## Run it locally

Node.js `20.x` or later and npm `10.x` or later match the CI workflow and the original sample.

```bash
git clone https://github.com/3dhermit/VR-Heart-App.git
cd VR-Heart-App
npm install
npm run dev
```

The dev server is HTTPS on port **8081**, bound to `0.0.0.0`. Webpack prints a localhost URL and a LAN URL, for example `https://localhost:8081/` and `https://192.168.0.123:8081/`. The certificate is self-signed. Meta's WebXR first-steps guide documents dismissing that warning for this same port and server setup: <https://developers.meta.com/vr/documentation/web/webxr-first-steps/>.

| URL | What loads |
|---|---|
| `/` | Student lesson, grades 9–12 wording |
| `/?level=ms` | Same lesson, grades 6–8 wording |
| `/?debug=1` | Lesson plus a monitor HUD and arrow-key stepping |
| `/?demo=tutorial` | Original target-practice demo |

Production files:

```bash
npm run validate   # lesson JSON against the part registry
npm run build      # writes dist/
```

`npm run build` uses the Webpack config as it is committed (`mode: 'development'`, source maps). `dist/` is the static site.

## On a headset

The lesson is an `immersive-vr` session. Three.js adds a **VR** button. Student text is drawn in the scene (`src/lesson/text.js`); the HTML page only shows an attribution line on a monitor.

**Published site.** Open <https://3dhermit.github.io/VR-Heart-App/> in the headset browser (Meta Quest Browser or another WebXR browser). That URL is the GitHub Pages deploy of `main`. A second copy, built from the `anatomy-vr` branch when that branch exists, is at <https://3dhermit.github.io/VR-Heart-App/next/>. These pages describe `main`. The docs are at <https://3dhermit.github.io/VR-Heart-App/docs/>.

**Same machine, over the network.** With `npm run dev` running, join the headset to the same LAN and open the `https://<computer-ip>:8081/` line from the Webpack log. Accept the certificate warning.

**USB.** Enable developer mode, connect the headset, and in desktop Chrome open `chrome://inspect/#devices`. Port-forward **8081**, then open `https://localhost:8081/` in the headset browser. Those steps are the ones in the [WebXR first steps](https://developers.meta.com/vr/documentation/web/webxr-first-steps/) headset section; this repo's dev server uses that port.

On a desktop with no WebXR runtime, `src/init.js` installs IWER's Meta Quest 3 device and the DevUI. If a WebXR runtime is already present (including the Immersive Web Emulator extension), that block stays off.

## Project structure

```
src/index.js              lesson boot, query flags, trigger handling
src/init.js               renderer, WebXR session, controllers, IWER
src/lesson/lesson.js      step machine, picking, feedback
src/lesson/anatomy.js     heart load, explode, isolate, ray pick
src/lesson/text.js        in-scene panels, labels, Continue plate
src/lessons/heart.json    the lesson
src/assets/anatomy/       optimized heart GLB, parts.json, notice
src/tutorial.js           optional target-practice demo
tools/                    registry generator, lesson validator, docs builder
assets-source/            original GLB and crosswalk (not copied into dist/)
docs/overview.md          architecture and flow
docs/wiki/                Markdown source for the docs site
.github/workflows/deploy.yml
```

Deeper notes that already lived in the repo: [docs/README.md](docs/README.md).

## Credit

The renderer, controller rig, desktop emulator, and target-practice demo come from Meta's WebXR First Steps tutorial:

- Tutorial: <https://developers.meta.com/vr/documentation/web/webxr-first-steps/>
- Sample repository: <https://github.com/meta-quest/webxr-first-steps>

Chapter write-ups are still in `tutorial/`. They are reference material for that demo, not the lesson.

The heart model is the HuBMAP Human Reference Atlas object *Reference organ — heart, male* (v1.3), CC BY 4.0. Physiology wording is adapted from OpenStax *Anatomy and Physiology*, chapter 19, CC BY 4.0. Both credits are in `src/lessons/heart.json` and on the page in `src/index.html`. Details: [src/assets/anatomy/NOTICE.md](src/assets/anatomy/NOTICE.md), [content/SOURCES.md](content/SOURCES.md).

## License

MIT. See [LICENSE](LICENSE). Contribution notes for the original sample are in [CONTRIBUTING.md](CONTRIBUTING.md).
