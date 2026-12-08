# Deployment

GitHub is for development only. This workflow publishes a preview so a developer can open the lesson in a browser. The classroom copy is meant to run from the headset's own storage. That on-device copy is not built yet: a `file://` folder does not start WebXR, which needs an `https://` address.

## What gets published

Workflow: `.github/workflows/deploy.yml` (name: "Build and deploy to Pages").

Triggers: push to `main`, push to `anatomy-vr`, or **Run workflow** (`workflow_dispatch`).

Permissions: `contents: read`, `pages: write`, `id-token: write`.

Concurrency group is `pages-<ref>` with cancel-in-progress, so a `main` run and an `anatomy-vr` run do not share one group.

| Push | Jobs |
|---|---|
| `anatomy-vr` | `check-candidate` only: Node 20, `npm run validate`, then `npm ci` and `npm run build`. No Pages deploy |
| `main` | `deploy`: checkout `main` into `live/`, validate, `npm ci`, `npm run build`. If `git ls-remote` finds `origin/anatomy-vr`, checkout that branch into `cand/`, validate, and build it too. Assemble `site/` from `live/dist` plus `site/next/` from `cand/dist`. Upload with `actions/upload-pages-artifact@v3` and deploy with `actions/deploy-pages@v4` |

The workflow comments state why the candidate branch does not deploy itself: the `github-pages` environment accepts deployments from the default branch. `/next/` updates when `main` publishes, using whatever `anatomy-vr` points at then.

`npm run validate` uses only Node's `fs` module, so the workflow runs it before `npm ci`.

Webpack sets no `publicPath`. Asset URLs in the lesson are relative (`assets/anatomy/...`), which is what lets the same `dist/` work at the site root and under `/next/`.

## URLs

| URL | Tree |
|---|---|
| <https://3dhermit.github.io/VR-Heart-App/> | `main` |
| <https://3dhermit.github.io/VR-Heart-App/next/> | `anatomy-vr`, when the branch exists at publish time |
| <https://3dhermit.github.io/VR-Heart-App/docs/> | `main` (`dist/docs/`, generated from `docs/wiki/`) |

The pages in this docs set describe `main`. Features that exist only on `anatomy-vr` are not listed in [Features](Features).

`package.json` `homepage` points at the development preview above, not at a headset-local install.

## Local production build

```bash
npm run validate
npm run build
```

Output is `dist/` (`index.html`, `index.bundle.js`, source map, `assets/`, and `docs/`). The docs HTML is produced after the Webpack emit by `tools/build-docs.mjs`. `webpack.config.cjs` sets `mode: 'development'` and `devtool: 'source-map'`, and it does not set `publicPath`. `output.clean` is true, so a previous `dist/` is removed first. Open `dist/docs/index.html` for the docs, or serve `dist/` and open `docs/`.

WebXR needs a secure context. The dev server is already HTTPS. A static host for `dist/` needs HTTPS as well. GitHub Pages provides that for the URLs above.

## Cache and rename

`docs/deployment.md` in the repository records two operational notes that are easy to miss:

- GitHub Pages caches aggressively. The suggested classroom habit is a query such as `?v=heart1` after a content change. That query is not special to the app; `index.js` ignores unknown parameters other than `level`, `debug`, and `demo`.
- Renaming the GitHub repository changes the `github.io` path. Git does not keep the old Pages URL alive. Upstream links to `github.com/meta-quest/webxr-first-steps` are credits, not this repo's Pages host.

## Headset reach

For a cart of headsets, the app's own constraints are the ones in [Features](Features): a URL, a VR button, no account, and a full reset when the lesson ends. How the URL is pushed (bookmark, LAN server, or a device-management kiosk) is outside this repository. `docs/deployment.md` discusses those options, including the chance that a school network blocks `github.io`.

Developer-mode USB forwarding for a local server is in [Getting Started](Getting-Started).
