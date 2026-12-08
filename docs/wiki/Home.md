# VR Heart App

A classroom WebXR lesson. The student studies a reference model of a human heart, follows five steps, traces blood through the chambers and valves, and reassembles the heart by pointing at each part.

The lesson page is titled **Heart & Circulation — VR Lesson**. There is no sign-in and no saved score.

**GitHub is for development only.** The repository is where the source and these docs are written. The classroom copy is meant to run from the headset's own storage. The `github.io` addresses below are a development preview. Opening the built files as `file://` does not start VR, because WebXR needs `https://`. Serving `dist/` from the device is still work in progress.

| | |
|---|---|
| Development preview (`main`) | <https://3dhermit.github.io/VR-Heart-App/> |
| Candidate preview (`anatomy-vr`, when that branch exists) | <https://3dhermit.github.io/VR-Heart-App/next/> |
| Docs (this section) | <https://3dhermit.github.io/VR-Heart-App/docs/> |
| Repository (development) | <https://github.com/3dhermit/VR-Heart-App> |

These pages describe the `main` tree. The `/next/` site is built from another branch.

## Start here

- [Getting Started](Getting-Started) — install, dev server, headset, build
- [Features](Features) — what a session does, and what is still unfinished
- [Lesson](Lesson) — the five steps and the heart content file
- [Architecture](Architecture) — modules, boot, and the frame loop
- [Assets](Assets) — the heart model, license, and what ships in `dist/`
- [Development](Development) — validator, registry generator, debug flag
- [Deployment](Deployment) — GitHub Pages workflow

The Markdown source is `docs/wiki/` in the repository. `npm run build` turns it into this site. The longer module write-up is [Overview](Overview). The repository README is [README](Readme).

## Where it came from

The WebXR renderer, controller rig, desktop emulator, and target-practice demo are from Meta's WebXR First Steps tutorial:

- <https://developers.meta.com/vr/documentation/web/webxr-first-steps/>
- <https://github.com/meta-quest/webxr-first-steps>

The heart model is HuBMAP Human Reference Atlas, *Reference organ — heart, male* (v1.3), CC BY 4.0. Physiology text is adapted from OpenStax *Anatomy and Physiology*, chapter 19, CC BY 4.0.
