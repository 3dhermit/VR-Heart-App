# Features

What `main` actually does in a session. File references are the implementation, not a wishlist.

## Lesson session

- Loads one organ: the optimized HuBMAP heart (`src/assets/anatomy/heart-male.opt.glb`) joined to `parts.json`.
- Runs the five steps in `src/lessons/heart.json` from orient, through an automatic explode, an isolate/compare, an ordered blood-flow trace, and a name-each-part reassembly.
- Draws prompts, feedback, part labels, waypoint markers, and a Continue plate with troika text (`src/lesson/text.js`).
- Selects with the controller trigger (`gamepad-wrapper`, `XR_BUTTONS.TRIGGER`). The ray prefers the right controller and uses the left when the right is absent.
- Speaks a part's lesson name and a short vocab line when the student triggers a part during the look, explode, and compare steps.
- Gives immediate color flash and a feedback sentence on the flow task and the naming task.
- Ghosts parts that sit between the eye and the part the task is asking for, and drops those blockers out of the pick set.
- Enlarges the pick target for valves and for small or thin parts with an invisible sphere (`hitSphereMinMetres` 0.025 m).
- Switches prompt and vocab wording with `?level=ms`. Default is `hs`.
- Ends on a card that includes the HuBMAP and OpenStax credit lines from `heart.json`, then resets the whole lesson on the next trigger. No account and no stored record.
- On session start, sets WebXR foveation to `1` when the renderer exposes `setFoveation`.

## Desktop aids

- Orbit the table before entering VR. Orbit controls turn off for the duration of the XR session.
- `?debug=1` shows step id, explode factor, hover id, flow index, find-queue length, draw calls, and triangle counts, and binds arrow keys, Enter, Space, and `r`.
- `?demo=tutorial` runs the original blaster demo: moving targets, a score, laser and score sounds, controller haptics, and GSAP tweens (`src/tutorial.js`).

## Content stored beside the lesson

`heart.json` also contains standards text (HS-LS1-2, MS-LS1-3), a big question, four objectives, two misconception records, and four quiz items. `npm run validate` checks that this content points at real part ids. See [Lesson](Lesson) for which of those fields the headset draws.

## Work in progress

- **Quiz.** The four quiz items are validated and never instantiated by `Lesson`. A student cannot answer them in VR on this branch.
- **Misconception sentences.** The JSON stores `correction` and `surfacedAs`. `Lesson.misconceptionFor` reads `surfaceAs`, so the authored corrections are not shown. The low-oxygen reminder at the end of the flow task is a string in `src/lesson/lesson.js`.
- **Detail tier as a lesson.** Septum and papillary muscles are loaded, named, and pointable. No step asks for them. `timeMinutes.withDetail` (18) is unused. Declared core time is 12 minutes, which matches the sum of the step `minutes` fields.
- **Explode as a student gesture.** The step-2 prompt says to pull the model apart. `enterStep` tweens the explode factor itself (5 seconds to the step's target).
- **Naming order.** `Lesson.shuffle` is a fixed permutation, so step 5 asks for the eight core parts in the same order every session.
- **Video.** `assets-source/AnatomogeCapture_clip.mp4` is in the repository and is not loaded by `src/`.
- **Lesson sound and haptics.** Those outputs exist in the target-practice demo only.
- **`/next/`.** The deploy workflow can publish branch `anatomy-vr` at <https://3dhermit.github.io/VR-Heart-App/next/>. That branch is ahead of `main` and is outside this feature list.
