# Getting Started

## Requirements

- Node.js `20.x` or later (the GitHub Actions workflow uses `20.x`)
- npm `10.x` or later
- Git

Those versions are what Meta's [WebXR first steps](https://developers.meta.com/vr/documentation/web/webxr-first-steps/) guide requires for this stack, and what `.github/workflows/deploy.yml` installs.

## Install and run

```bash
git clone https://github.com/3dhermit/VR-Heart-App.git
cd VR-Heart-App
npm install
npm run dev
```

`npm run dev` is `webpack serve`. `webpack.config.cjs` sets:

- HTTPS
- host `0.0.0.0`
- port `8081`

Webpack prints a localhost URL and a LAN URL. The certificate is self-signed. The WebXR first-steps guide says to dismiss that warning for this server.

Open `https://localhost:8081/`.

## URL flags

| URL | Result |
|---|---|
| `https://localhost:8081/` | Lesson, grades 9–12 wording (`hs`) |
| `https://localhost:8081/?level=ms` | Same lesson, grades 6–8 wording |
| `https://localhost:8081/?debug=1` | Lesson, plus a text HUD and keyboard stepping |
| `https://localhost:8081/?demo=tutorial` | Target-practice demo from the original sample |

## Desktop without a headset

`src/init.js` asks `navigator.xr.isSessionSupported('immersive-vr')`. When the answer is false it installs the Immersive Web Emulation Runtime (`iwer`) using the `metaQuest3` profile and shows `@iwer/devui`. Use the **VR** button on the page to enter the emulated session. The DevUI can move the headset and controllers; its Play mode is the first-person control described in the WebXR first-steps guide.

When a WebXR runtime is already available, including the Immersive Web Emulator browser extension, that install is skipped.

Orbit controls move the preview camera until a session starts. `src/index.js` sets that camera's vertical field of view to 88° and places it at the table.

## On a Meta Quest headset

The published lesson is <https://3dhermit.github.io/VR-Heart-App/>. Open it in the headset browser and press **VR**. Docs for this build are at <https://3dhermit.github.io/VR-Heart-App/docs/>.

To use your own dev server:

1. Run `npm run dev` on a computer the headset can reach.
2. On the same LAN, open the `https://<computer-ip>:8081/` URL from the Webpack log in the headset browser and accept the certificate.
3. If the LAN path is blocked, connect the headset over USB with developer mode on, open `chrome://inspect/#devices` in desktop Chrome, forward port `8081`, and open `https://localhost:8081/` on the headset.

Those USB steps are the ones documented for this dev server in [WebXR first steps](https://developers.meta.com/vr/documentation/web/webxr-first-steps/). Enable developer mode using the current steps for your headset model on Meta's device-setup docs.

Student text is in the 3D scene. `src/index.js` and `src/lesson/text.js` state that Quest Browser does not composite a DOM overlay in an `immersive-vr` session, so the HTML body only shows an attribution strip on a monitor.

## Build

```bash
npm run validate
npm run build
```

`npm run build` writes `dist/` (Webpack `mode` is `development`, with source maps). Serve that folder over HTTPS if you want a headset to enter VR from it. See [Deployment](Deployment).
