# VR Heart App

A WebXR lesson for Meta Quest Browser. Students stand at a heart, take it apart, follow one drop of blood, and put it back together. No accounts and no typing. The class link is the whole product.

**Open the lesson:** https://3dhermit.github.io/VR-Heart-App/

Grades 6–8 use the same lesson with shorter wording: https://3dhermit.github.io/VR-Heart-App/?level=ms

## What the lesson is

The question on the table is how the heart moves blood to the body and to the lungs without mixing the two trips.

The heart is a HuBMAP reference model. Students work through five steps, about 12 minutes:

1. **Meet the heart in place.** Predict which side holds blood that has already given up its oxygen.
2. **Pull it apart.** Separate the parts and name the four chambers.
3. **Two pumps, not one.** Compare the left and right ventricles and why one wall is thicker.
4. **Follow one drop of blood.** Point at the parts in the order blood passes through them.
5. **Put it back and name it.** Reassemble the heart and find each part with the labels gone.

A short quiz sits at the end of the later steps. The lesson speaks the prompts, and a lecture clip is available in the scene. High school is the default reading level. `?level=ms` switches the wording for grades 6–8.

The lesson lines up with NGSS **HS-LS1-2** and **MS-LS1-3**.

## Run it locally

Node.js 20 or newer, and npm 10 or newer.

```bash
git clone https://github.com/3dhermit/VR-Heart-App.git
cd VR-Heart-App
npm install
npm run dev
```

The dev server is `https://localhost:8081`. The certificate is self-signed. Dismiss the browser warning.

On a Quest, open `https://<your computer's IP>:8081/` in the headset browser on the same network, and dismiss the certificate warning there too. `npm run build` writes the site that GitHub Pages publishes into `dist/`.

More on how the lesson is built: [docs](./docs/README.md).

## Credits

- Heart model: HuBMAP Human Reference Atlas, “Reference organ — heart, male” (v1.3), CC BY 4.0.
- Lesson text adapted from OpenStax, *Anatomy and Physiology*, CC BY 4.0.
- Code: MIT. See [LICENSE](./LICENSE).

## Where this started

The WebXR project shell came from Meta’s sample [WebXR First Steps](https://github.com/meta-quest/webxr-first-steps). That repository is the reference for the original sample. This repository is the heart lesson.
