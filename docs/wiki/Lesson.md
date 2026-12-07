# Lesson

Source file: `src/lessons/heart.json` (`id: "heart-circulation"`, `version: 1`).

Title shown on the end card: **How the heart moves blood — and keeps two circuits apart**.

## Levels

| Key | Label in the file | How to select |
|---|---|---|
| `hs` | Grades 9–12 | Default (`defaultLevel`) |
| `ms` | Grades 6–8 | `?level=ms` |

Prompts and vocab definitions are objects `{ hs, ms }`. `Lesson.textOf` picks the active key and otherwise the `hs` string.

## Standards and objectives (stored)

The file records:

- **HS-LS1-2** — develop and use a model of interacting systems (grades 9–12).
- **MS-LS1-3** — the body as interacting subsystems; the file notes that the circulatory system is inside the assessment boundary (grades 6–8).

Four objectives (`o1`–`o4`) cover naming chambers and valves, ordering blood flow, wall thickness, and the "arteries always carry oxygen-rich blood" exception. Each step's `outcome` points at one of these ids. The validator requires that. The runtime does not draw the objective or standard sentences.

`bigQuestion` is also stored per level and is not drawn.

## Steps

Minutes below are the `minutes` fields. They sum to 12, matching `timeMinutes.core`.

### 1. Meet the heart in place (`s1-orient`, LOOK, 1 min)

Prompt asks which side holds blood that has already given up its oxygen. `explode` is 0, labels are off, hover names are off. Triggering a part shows its display name and vocab definition. Continue is available immediately.

### 2. Pull it apart (`s2-explode`, EXPLODE, 3 min)

`explode` is `[0, 1]`, so the runtime tweens the factor to 1 over 5 seconds. Labels are the four chambers. Hovering shows the name. Continue is available while the tween runs.

### 3. Two pumps, not one (`s3-compare`, ISOLATE, 3 min)

Isolates the left ventricle and ghosts the right ventricle at explode factor 0.25. The prompt asks the student to compare wall thickness. Hover names are on. Continue is available immediately.

### 4. Follow one drop of blood (`s4-trace`, TRACE, 3 min)

`flow` is true, explode target is 0.55, labels are off. Continue turns on only after the eight parts below are selected in order.

Real parts, in order:

1. Right atrium
2. Tricuspid valve
3. Right ventricle
4. Pulmonary valve
5. Left atrium
6. Mitral valve
7. Left ventricle
8. Aortic valve

Schematic markers (not meshes in the GLB), anchored to a nearby part:

- From the body (right atrium)
- To the lungs (pulmonary valve)
- From the lungs (left atrium)
- To the body (aortic valve)

Wrong answers name the part that was hit. After two misses the card names the expected part. If another part lies on the ray from the eye to the target, the card says the target is on the far side, and the code ghosts the blockers.

The success line in code is: the path is complete, and the vessel that leaves for the lungs carries low-oxygen blood.

### 5. Put it back and name it (`s5-retrieve`, REASSEMBLE, 2 min)

Core parts start scattered. The card says "Find it:" plus one display name at a time. A correct trigger seats that part (`assemble`). The queue is all eight core ids in a fixed shuffle. After the eighth, the card says the heart is reassembled, the whole cloud tweens home, and Continue enables.

The next Continue finishes the lesson: credits, then a trigger resets for the next student.

## Names

`names` is what the student reads. Core set:

| Id | Name |
|---|---|
| `UBERON:0002078` | Right atrium |
| `UBERON:0002079` | Left atrium |
| `UBERON:0002080` | Right ventricle |
| `UBERON:0002084` | Left ventricle |
| `UBERON:0002134` | Tricuspid valve |
| `UBERON:0002135` | Mitral valve |
| `UBERON:0002137` | Aortic valve |
| `UBERON:0002146` | Pulmonary valve |

Detail set (loaded, with these display names, and not used as task targets):

| Id | Name |
|---|---|
| `UBERON:0002094` | Septum |
| `FMA:7264`, `FMA:7267`, `FMA:7265`, `FMA:7262`, `FMA:7261` | Papillary muscle |

## Vocab

Five terms, each with `hs` and `ms` definitions and a list of part ids: atrium, ventricle, valve, septum, myocardium. On the explore steps, `factFor` shows the definition of the first vocab entry whose `ids` include the selected part.

## Misconceptions and quiz — work in progress

Two misconception records are attached to steps:

- "The heart pumps blood from the lungs and the body into one shared chamber" on `s2-explode`.
- "Arteries always carry oxygen-rich blood" on `s4-trace`.

Each has a `correction`, a `surfacedAs` note, and an OpenStax source. `Lesson.misconceptionFor` reads `surfaceAs`, which is not the key in the file, so those corrections are not shown. The flow-complete sentence above is separate and is hardcoded.

`quiz` has four multiple-choice questions (mitral valve, valve order, chamber that receives body blood, thickest myocardium). `tools/validate-lesson.mjs` checks the answer index and warns if `source` is missing. No class in `src/lesson/` reads `data.quiz`.

## Layout numbers

`runtime.ui` places the card in degrees of view (`panelAngularWidthDeg` 20, `panelGapDeg` 5, `promptTextDeg` 1.3, and so on) at `panelDepthMetres` 0.62. `runtime.tablePlacement` scales the model by 2.4 and sets it 0.7 m in front of the rig at a height of 1.34 m. `explodeGain` is 0.27. `hitSphereMinMetres` is 0.025.

Changing those values changes the lesson without a code edit. Adding a step means a new object in `steps` whose `action` uses the verbs in [Architecture](Architecture), then `npm run validate`.
