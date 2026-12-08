# VR Heart App

A WebXR lesson for Meta Quest Browser. Students stand at a heart, take it apart, follow one drop of blood, and put it back together. No accounts and no typing. The class link is the whole product.

**Open the lesson:** https://3dhermit.github.io/VR-Heart-App/

Grades 6–8 use the same lesson with shorter wording: https://3dhermit.github.io/VR-Heart-App/?level=ms

## The experience

The question on the table is how the heart moves blood to the body and to the lungs without mixing the two trips. The heart is a HuBMAP reference model. The lesson lines up with NGSS **HS-LS1-2** and **MS-LS1-3**. About 12 minutes.

A gold ring sits under the heart. Squeeze it and drag to set the heart’s height. The round menu sits below that ring: home, back, next, and restart, plus play, 360, and passthrough. The lesson speaks the prompts.

Next ends a step. On steps 2–5, Next opens that step’s quiz before the lesson moves on. The correct choice turns green. A wrong choice turns red, and the right answer is shown with the explanation.

The full script, both reading levels, the blood-flow order, and every quiz item are in [docs/experience.md](./docs/experience.md). What follows is the same record.

### 1. Meet the heart in place

The heart is whole. Nothing is labeled yet.

- Grades 9–12: “This is the heart sitting in the chest. Before anything moves: which side do you think holds the blood that has already given up its oxygen?”
- Grades 6–8: “Look at the heart. Which half do you think holds blood that has already dropped off its oxygen?”

### 2. Pull it apart

The four chambers are labeled. The student names them.

- Grades 9–12: “Slowly explode the model. Say out loud what separates from what, and which pieces were hidden inside. Then name the four chambers you can now see from every angle.”
- Grades 6–8: “Slowly pull the heart apart. Say what comes out. Point at the four rooms.”

Correction: the septum keeps the two sides from sharing a chamber. The two circuits are in series, not pooled. Grades 6–8 hear: “The wall down the middle keeps the two trips of blood apart.”

Next opens Quiz 1.

### 3. Two pumps, not one

The heart opens all the way. The left ventricle stays solid and the right ventricle is faded beside it.

- Grades 9–12: “Isolate the left ventricle, then the right. Compare their wall thickness. Why would the body's supply need a thicker wall than the lungs' supply?”
- Grades 6–8: “Look at the big pumping room on each side. One wall is thicker. Why would that one need to push harder?”

Next opens Quiz 2.

### 4. Follow one drop of blood

Point at the path in order. The model has no great vessels, so labels mark where they would be: From the body, right atrium, tricuspid valve, right ventricle, pulmonary valve, To the lungs, From the lungs, left atrium, mitral valve, left ventricle, aortic valve, To the body.

- Grades 9–12: “Click the parts in the order one drop of blood passes through them, starting where blood enters from the body.”
- Grades 6–8: “Click the parts in the order blood flows through the heart.”

Correction: an artery is a vessel that leaves the heart, not a vessel that carries oxygen-rich blood. The vessel to the lungs carries blood low in oxygen. Grades 6–8 hear: “The tube going to the lungs carries blood that is low in oxygen, even though it leaves the heart.”

Next opens Quiz 3.

### 5. Put it back and name it

A see-through blue heart replaces the solid one. The four chambers and four valves orbit it. Squeeze a piece, seat it on the blue heart, and let go. After all eight are home, the student finds each part by name with the labels off.

- Grades 9–12: “Assemble the heart, then name every part you are asked to find — no labels this time.”
- Grades 6–8: “Put the heart back together, then point at each part you are asked for.”

Next stays off until the heart is rebuilt and named. Then Next opens Quiz 4.

## The quiz

Adapted from OpenStax, *Anatomy and Physiology*, chapter 19. The correct choice is marked.

### Quiz 1 — after Pull it apart

Which valve separates the left atrium from the left ventricle?

- **Mitral valve**
- Tricuspid valve
- Pulmonary valve
- Aortic valve

The mitral (bicuspid) valve guards the left atrium-to-ventricle opening. The tricuspid guards the right side.

### Quiz 2 — after Two pumps, not one

Which lists the valves in the order blood passes through them, from the vena cava onward?

- **Tricuspid, pulmonary, mitral, aortic**
- Mitral, pulmonary, tricuspid, aortic
- Aortic, pulmonary, tricuspid, mitral
- Mitral, aortic, tricuspid, pulmonary

Right side first (tricuspid, then pulmonary), through the lungs, then left side (mitral, then aortic).

### Quiz 3 — after Follow one drop of blood

Which chamber first receives blood returning from the body?

- **Right atrium**
- Left atrium
- Left ventricle
- Right ventricle

The venae cavae empty into the right atrium.

### Quiz 4 — after Put it back and name it

In which chamber would you find the thickest myocardium?

- **Left ventricle**
- Right ventricle
- Left atrium
- Right atrium

The left ventricle drives the systemic circuit, at much higher pressure than the pulmonary circuit.

Play opens the Anatomage walkthrough. 360 plays the VR CAR clip around the student.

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
