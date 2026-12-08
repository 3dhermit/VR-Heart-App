/**
 * Lesson runtime: reads the lesson JSON and runs it in world space. Every interaction maps to a
 * learning outcome, and every choice the student makes gets an immediate, specific response.
 * Nothing is stored — the classroom rule is formative feedback only, no records, no accounts.
 */
import * as THREE from 'three';
import {
	ClipBank,
	buzz,
	ding,
	doneStems,
	feedbackStems,
	hudStems,
	introStems,
	partStems,
	promptStems,
	quizStems,
	quizWhyStems,
	videoTitleStems,
	vocabStems,
	waypointStems,
} from './audio.js';
import { Panel, UI, btnHit, icon360, iconChevron, iconHome, iconPass, iconPlay, iconRestart, liftText, makeButton, makeIconButton, makeLabel, makeLeaderLine, makeText, measureText, setButtonLabel, updateLeaderLine } from './text.js';
import { loadLessonScript, scriptJoin } from './script.js';
import { Video360 } from './video360.js';
import { VideoScreen } from './video.js';

const OK = 0x8fe3a0;
const BAD = 0xff9a8a;
const MUTED = 0xb9c7d4;
const FLOW_BLUE = 0x3a7ec8;
const FLOW_RED = 0xc23a3a;
const FLOW_BLUE_IDS = new Set(['UBERON:0002078', 'UBERON:0002134', 'UBERON:0002080', 'UBERON:0002146']);
const FLOW_RED_IDS = new Set(['UBERON:0002079', 'UBERON:0002135', 'UBERON:0002084', 'UBERON:0002137']);
/** A mesh stays hittable when only an ancestor is hidden. Walk up so a faded menu cannot be pressed. */
function onScreen(obj) {
	for (let o = obj; o; o = o.parent) if (o.visible === false) return false;
	return !!obj;
}

const QUIZ_HIGHLIGHT = [
	['UBERON:0002135'],
	['UBERON:0002134', 'UBERON:0002146', 'UBERON:0002135', 'UBERON:0002137'],
	['UBERON:0002078'],
	['UBERON:0002084'],
];

function makeCanvasCaption(width, height) {
	const canvas = document.createElement('canvas');
	canvas.width = 1400;
	canvas.height = 360;
	const tex = new THREE.CanvasTexture(canvas);
	const mesh = new THREE.Mesh(
		new THREE.PlaneGeometry(width, height * 0.9),
		new THREE.MeshBasicMaterial({
			map: tex,
			transparent: true,
			depthTest: false,
			depthWrite: false,
		}),
	);
	mesh.renderOrder = 80;
	mesh.position.z = 0.012;
	mesh.userData.canvas = canvas;
	mesh.userData.tex = tex;
	return mesh;
}

function paintCaption(mesh, text) {
	const canvas = mesh?.userData?.canvas;
	const tex = mesh?.userData?.tex;
	if (!canvas || !tex) return;
	const ctx = canvas.getContext('2d');
	const W = canvas.width;
	const H = canvas.height;
	ctx.clearRect(0, 0, W, H);
	ctx.fillStyle = '#ffffff';
	ctx.strokeStyle = '#000000';
	ctx.lineWidth = 10;
	ctx.font = '700 96px sans-serif';
	ctx.textAlign = 'center';
	ctx.textBaseline = 'middle';
	const max = W - 48;
	const words = String(text).split(' ');
	const lines = [];
	let line = '';
	for (const w of words) {
		const trial = line ? `${line} ${w}` : w;
		if (ctx.measureText(trial).width > max && line) {
			lines.push(line);
			line = w;
		} else line = trial;
	}
	if (line) lines.push(line);
	const lh = 108;
	const y0 = H / 2 - ((lines.length - 1) * lh) / 2;
	lines.forEach((ln, i) => {
		const x = W / 2;
		const y = y0 + i * lh;
		ctx.strokeText(ln, x, y);
		ctx.fillText(ln, x, y);
	});
	tex.needsUpdate = true;
}

/** Hover/select names must draw over neighbouring anatomy, not vanish inside it. */
function drawOnTop(label, line) {
	const text = label.userData.text;
	text.material = new THREE.MeshBasicMaterial({ transparent: true, depthTest: false, depthWrite: false });
	text.renderOrder = 20;
	line.material.transparent = true;
	line.material.depthTest = false;
	line.material.depthWrite = false;
	line.renderOrder = 19;
}

export class Lesson {
	constructor({ player, camera, renderer, model, data, level, debug = false, sky = null }) {
		this.player = player;
		this.camera = camera;
		this.renderer = renderer;
		this.model = model;
		this.data = data;
		this.sky = sky;
		this.stage = player.getObjectByName('stage');
		if (!this.stage) {
			this.stage = new THREE.Group();
			this.stage.name = 'stage';
			player.add(this.stage);
		}
		this.passthrough = false;
		this.level = level || data.defaultLevel || 'hs';
		this.debug = debug;

		this.steps = data.steps;
		this.i = -1;
		this.tweens = [];
		this.root = new THREE.Group();
		this.labelGroup = new THREE.Group();
		// Leader lines stay outside the billboarded label groups: a line rotated with the camera
		// would detach from the part it points at.
		this.lineGroup = new THREE.Group();
		this.waypointGroup = new THREE.Group();
		this.root.add(this.lineGroup, this.labelGroup, this.waypointGroup);
		this.stage.add(this.root);

		const u = (data.runtime || {}).ui || {};
		// Authored in DEGREES of view, not metres. A headset student does not see centimetres:
		// the Quest 2 lens puts ~18.5 pixels on every degree, and any card placed in metres
		// silently changes size the moment the model moves closer or further. Degrees are the
		// unit the student actually experiences, so they are the unit the layout is specified in.
		this.uiDeg = {
			side: u.panelSide === 'right' ? 1 : -1,
			width: u.panelAngularWidthDeg ?? 16,
			gap: u.panelGapDeg ?? 5,
			depth: u.panelDepthMetres ?? 0.62,
			bottomElev: u.panelBottomElevDeg ?? -13,
			promptText: u.promptTextDeg ?? 1.45,
			feedText: u.feedbackTextDeg ?? 1.2,
			btnAz: u.buttonAzDeg ?? 30,
			btnElev: u.buttonElevDeg ?? -22,
			btnWidth: u.buttonWidthDeg ?? 13,
			maxAz: u.maxComfortAzDeg ?? 45,
		};
		this.ui = { eyeY: u.eyeHeightMetres ?? 1.45 };
		this.planUi();

		this.t = new THREE.Vector3();
		this.ray = new THREE.Raycaster();
		this.hover = null;
		this.grab = null;
		this.lastHand = 'right';
		this.selId = null;
		this.selGroup = new THREE.Group();
		this.selLabel = makeLabel((data.runtime || {}).labelTextHeightMetres ?? 0.019, 0xffffff);
		this.selLine = makeLeaderLine();
		this.selGroup.add(this.selLabel);
		this.selGroup.visible = false;
		this.selLine.visible = false;
		this.root.add(this.selGroup, this.selLine);
		this.hovId = null;
		this.hovGroup = new THREE.Group();
		this.hovLabel = makeLabel((data.runtime || {}).labelTextHeightMetres ?? 0.019, 0xffffff);
		this.hovLine = makeLeaderLine();
		this.hovGroup.add(this.hovLabel);
		this.hovGroup.visible = false;
		this.hovLine.visible = false;
		this.root.add(this.hovGroup, this.hovLine);
		drawOnTop(this.hovLabel, this.hovLine);
		drawOnTop(this.selLabel, this.selLine);
		this.flow = { i: 0, misses: 0 };
		this.find = { queue: [], asked: null, misses: 0, phase: null };
		this.done = false;
		this.script = new Map();

		this.buildUI();
		this.scriptReady = loadLessonScript().then((m) => {
			this.script = m;
			this.applyIntroText();
			this.bindIntroClip();
			const st = this.steps[this.i];
			if (st) {
				this.applyCardText(st);
				this.bindPromptClip(st);
			}
		});
	}

	textOf(field) {
		if (!field) return '';
		return typeof field === 'string' ? field : field[this.level] || field.hs || '';
	}

	scriptText(...keys) {
		return scriptJoin(this.script, ...keys);
	}

	applyIntroText() {
		const t = this.scriptText('intro');
		if (!t || !this.introText) return;
		this.introText.text = t;
		this.introText.sync();
	}

	applyCardText(st) {
		if (!st) return;
		const card = this.scriptText(`${st.id}.${this.level}`, st.id);
		if (card) this.prompt.set(card);
		else this.prompt.set(`${st.verb.toUpperCase()} — ${this.textOf(st.prompt)}`);
		const fb = this.scriptText(`${st.id}.feedback.${this.level}`, `${st.id}.feedback`);
		this.say(fb || this.misconceptionFor(st.id));
		// The start clip owns the speaker. Step audio waits until that clip has finished.
		if (fb && !this._awaitIntro) this.playClip(`feedback:${st.id}`);
		if (this.goal) {
			this.goal.text = st.title || '';
			this.goal.visible = !!st.title && !this._awaitIntro;
			this.goal.sync(() => liftText(this.goal, 22));
		}
	}

	partName(id) {
		// Lesson-authored display name wins: the asset's own label is an anatomy-ontology string
		// ("heart left ventricle"), which reads wrong on a label a 15-year-old is asked to say.
		const n = (this.data.names || {})[id];
		if (n) return n;
		const p = this.model.parts.get(id);
		return p ? p.spec.label : id;
	}

	/** Plain-language gloss for a part, from the lesson's own vocab list, or a structural note. */
	factFor(id) {
		const hit = (this.data.vocab || []).find((v) => (v.ids || []).includes(id));
		if (hit) return this.textOf(hit.def);
		const p = this.model.parts.get(id);
		return p ? `Part of the ${p.spec.system}.` : '';
	}

	/**
	 * Step card: wider, viewer-right of the heart, 0.5 m in front of the organ.
	 * Starting two-verb copy is a separate centered plate that plays first.
	 */
	planUi() {
		const g = this.uiDeg;
		const rad = (d) => (d * Math.PI) / 180;
		const p = 0.5;
		this.ui.panelZ = -p;
		this.ui.panelX = 0;
		this.ui.panelW = 0.38;
		this.ui.promptText = p * Math.tan(rad(g.promptText));
		this.ui.feedText = p * Math.tan(rad(g.feedText));
		this.ui.panelBottom = 1.28;
		this.ui.btnX = p * Math.tan(rad(g.btnAz));
		this.ui.btnY = this.ui.eyeY + p * Math.tan(rad(g.btnElev));
		this.ui.btnW = p * Math.tan(rad(g.btnWidth));
	}

	buildUI() {
		const { panelW, panelZ, promptText, feedText, eyeY } = this.ui;
		// One panel carries the step counter inside it. A separate floating counter line printed
		// straight through the prompt panel and read as doubled text.
		this.prompt = new Panel({ width: panelW, fontSize: promptText });
		this.feedback = new Panel({ width: panelW, fontSize: feedText });
		for (const pan of [this.prompt, this.feedback]) {
			pan.back.material.depthTest = false;
			pan.back.renderOrder = 16;
			pan.text.material.depthTest = false;
			pan.text.material.depthWrite = false;
			pan.text.renderOrder = 17;
			pan.text.position.z = 0.012;
		}
		// troika measures wrapped text asynchronously, so the measured height arrives after set().
		// Re-anchor the stack each time a panel is remeasured, or the backdrop keeps the previous
		// prompt's height and the extra lines spill off it onto the model.
		this.prompt.onfit = () => this.relayout();
		this.feedback.onfit = () => this.relayout();
		this.prompt.group.position.set(this.ui.panelX, this.ui.panelBottom, panelZ);
		this.feedback.group.position.set(this.ui.panelX, this.ui.panelBottom, panelZ);
		this.clips = new ClipBank();
		this.clipCache = new Map();
		for (const [key, stems] of Object.entries(this.oneShotStems())) {
			// Pre-locate every one-shot clip while the student is still on the intro, so the
			// first trigger (step 2 feedback, first waypoint, first "Find it") plays instantly.
			this.clips.locate(stems).then((c) => this.clipCache.set(key, c));
		}
		this.promptSpeaker = this.buildSpeakerIcon();
		this.promptSpeaker.position.set(-this.ui.panelW * 0.5 - 0.04, -0.02, 0.02);
		this.promptSpeaker.visible = false;
		this.prompt.group.add(this.promptSpeaker);
		this.promptClip = [];
		this.goal = makeText({
			fontSize: promptText * 1.55,
			maxWidth: panelW * 1.4,
			anchorX: 'center',
			anchorY: 'bottom',
			align: 'center',
			color: UI.gold,
			lineHeight: 1.15,
		});
		this.goal.outlineWidth = this.goal.fontSize * 0.28;
		this.goal.outlineOpacity = 1;
		this.goal.position.z = 0.012;
		liftText(this.goal, 22);
		// Continue slab is gone: Next on the diamond is the only advance. Keep the mesh so
		// pick/fade paths stay safe, but never show it.
		const hudW = 0.088;
		const hudH = 0.026;
		const hudFs = 0.012;
		this.continueBtn = makeButton({
			label: 'Continue',
			width: hudW * 1.18,
			height: hudH * 1.18,
			fontSize: hudFs * 1.18,
			fill: UI.ink,
			rim: UI.gold,
		});
		this.continueBtn.userData.plate.renderOrder = 28;
		this.continueBtn.userData.caption.position.z = 0.012;
		liftText(this.continueBtn.userData.caption, 32);
		this.continueBtn.visible = false;
		this.hudBtns = new THREE.Group();
		// Player-space, just above the heart — Awake diamond sits over the organ.
		this._hudHome = { x: 0, y: 1.52, z: -0.5 };
		this.hudBtns.position.set(this._hudHome.x, this._hudHome.y, this._hudHome.z);
		const hudY = 0;
		const d = 0.038;
		this.homeBtn = makeIconButton({ diameter: 0.04, icon: iconHome() });
		this.backBtn = makeIconButton({ diameter: 0.04, icon: iconChevron(-1) });
		this.nextBtn = makeIconButton({ diameter: 0.04, icon: iconChevron(1) });
		this.restartBtn = makeIconButton({ diameter: 0.04, icon: iconRestart() });
		this.playBtn = makeIconButton({ diameter: 0.034, icon: iconPlay() });
		this.play360Btn = makeIconButton({ diameter: 0.034, icon: icon360() });
		this.passBtn = makeIconButton({ diameter: 0.034, icon: iconPass() });
		this.homeBtn.position.set(0, hudY + d, 0);
		this.backBtn.position.set(-d, hudY, 0);
		this.nextBtn.position.set(d, hudY, 0);
		// Restart sits well below the diamond so a reach for Next or Back does not land on it.
		this.restartBtn.position.set(0, hudY - 0.13, 0);
		this.playBtn.position.set(-0.13, hudY, 0);
		this.play360Btn.position.set(-0.13, hudY - 0.09, 0);
		this.passBtn.position.set(0.13, hudY, 0);
		this.passBtn.visible = false;
		this.yesBtn = makeButton({ label: 'Yes', width: hudW, height: hudH, fontSize: hudFs });
		this.noBtn = makeButton({ label: 'No', width: hudW, height: hudH, fontSize: hudFs });
		this.yesBtn.position.set(-0.1, hudY - 0.14, 0);
		this.noBtn.position.set(0.1, hudY - 0.14, 0);
		this.yesBtn.visible = false;
		this.noBtn.visible = false;
		this.restartAsk = makeText({
			fontSize: hudFs,
			maxWidth: 0.28,
			anchorX: 'center',
			anchorY: 'middle',
			align: 'center',
			color: UI.gold,
		});
		this.restartAsk.text = 'Restart?';
		this.restartAsk.sync();
		this.restartAsk.position.set(0, hudY - 0.185, 0.008);
		this.restartAsk.visible = false;
		this.restartAsk.material.depthTest = false;
		this.restartAsk.renderOrder = 41;
		this.hudBtns.add(
			this.homeBtn,
			this.backBtn,
			this.nextBtn,
			this.restartBtn,
			this.playBtn,
			this.play360Btn,
			this.passBtn,
			this.yesBtn,
			this.noBtn,
			this.restartAsk,
		);
		this.stage.add(this.continueBtn);
		this.buildStepDots();
		this.buildIntro();
		this.stage.add(this.hudBtns);
		this.hudBtns.lookAt(0, eyeY, 0);
		this.root.add(this.prompt.group, this.feedback.group, this.goal);

		this.quiz = null;
		this._quizDone = false;
		this.buildQuizHud();

		this.uiParts = [this.prompt.group, this.feedback.group, this.goal];
		// Face the seated player origin once. Do NOT copy head yaw each frame — that made
		// the cards swing left/right with every look.
		for (const head of this.uiParts) head.lookAt(0, eyeY, 0);

		// World-locked lecture clip. Not tied to a step: the Play video plate is always available.
		this.video = new VideoScreen({
			camera: this.camera,
			parent: this.stage,
			videos: this.data.videos || {},
			runtime: this.data.runtime || {},
		});
		this.video.dist = 0.9;
		this.video.fovDeg = 28;
		this.video.side = 0.62;
		this.video.followHead = false;
		this.video.dock = null;
		this.videoHover = null;
		this.pano = new Video360({
			parent: this.player,
			videos: this.data.videos || {},
			id: 'vr-car-360',
		});
		this.pano.onEnded = () => this.closePano();
		this.buildHeightRing();
	}

	/**
	 * Quiz card lives in player space, parked to the left of the exploded right atrium.
	 * Not camera-parented — that glued it to the gaze and covered the HUD. Type is sized for
	 * Quest 2 (~18.5 px/deg): heading and question stay large; the four choices are larger still.
	 */
	buildQuizHud() {
		const dist = 0.8;
		const px = (pxSize) => dist * Math.tan(((pxSize / 18.5) * Math.PI) / 180);
		this.quizDist = dist;
		this.quizCardW = 0.54;
		this.quizHud = new THREE.Group();
		this.quizHud.visible = false;
		this.stage.add(this.quizHud);

		const cardW = this.quizCardW;
		this.quizBack = new THREE.Mesh(
			new THREE.PlaneGeometry(cardW, 0.16),
			new THREE.MeshBasicMaterial({
				color: UI.panel,
				transparent: true,
				opacity: 0.92,
				depthTest: false,
				depthWrite: false,
			}),
		);
		this.quizBack.position.set(0, 0.08, -0.02);
		this.quizBack.renderOrder = 8;
		this.quizBack.raycast = () => {};

		this.quizTitle = makeText({
			fontSize: px(56),
			maxWidth: cardW - 0.04,
			anchorX: 'center',
			anchorY: 'bottom',
			align: 'center',
			color: UI.gold,
			lineHeight: 1.2,
		});
		this.quizTitle.outlineWidth = px(56) * 0.22;
		this.quizTitle.outlineOpacity = 1;
		this.quizBody = makeText({
			fontSize: px(36),
			maxWidth: cardW - 0.04,
			anchorX: 'center',
			anchorY: 'top',
			align: 'center',
			color: 0xf2f2f2,
			lineHeight: 1.35,
		});
		this.quizTitle.position.set(0, 0.14, 0.02);
		this.quizBody.position.set(0, 0.12, 0.02);
		this.liftQuizText();
		this.quizHud.add(this.quizBack, this.quizTitle, this.quizBody);
		this.quizSpeaker = this.buildSpeakerIcon();
		this.quizSpeaker.position.set(-this.quizCardW * 0.5 - 0.04, 0.08, 0.03);
		this.quizSpeaker.visible = false;
		this.quizHud.add(this.quizSpeaker);
		this.quizClip = [];

		this.quizBtns = [];
		// 2×2 Awake-style grid to the right of the heart. Canvas captions wrap on the plate.
		this.quizBtnW = (cardW - 0.028) / 2;
		this.quizBtnH = 0.108;
		this.quizBtnGap = 0.012;
		const bw = this.quizBtnW;
		const bh = this.quizBtnH;
		for (let i = 0; i < 4; i++) {
			const g = new THREE.Group();
			const rim = new THREE.Mesh(
				new THREE.PlaneGeometry(bw + 0.004, bh + 0.004),
				new THREE.MeshBasicMaterial({
					color: UI.gold,
					depthTest: false,
					depthWrite: false,
					transparent: true,
				}),
			);
			rim.position.z = -0.001;
			rim.renderOrder = 39;
			const plate = new THREE.Mesh(
				new THREE.PlaneGeometry(bw, bh),
				new THREE.MeshBasicMaterial({
					color: UI.quiz,
					transparent: true,
					opacity: 0.94,
					depthTest: false,
					depthWrite: false,
				}),
			);
			plate.renderOrder = 40;
			const cap = makeCanvasCaption(bw - 0.02, bh);
			const hit = new THREE.Mesh(
				new THREE.PlaneGeometry(bw * 1.1, bh * 1.1),
				new THREE.MeshBasicMaterial({ visible: false, depthTest: false, depthWrite: false }),
			);
			hit.renderOrder = 41;
			g.add(rim, plate, cap, hit);
			g.userData.plate = plate;
			g.userData.rim = rim;
			g.userData.caption = cap;
			g.userData.hit = hit;
			g.visible = false;
			this.quizHud.add(g);
			this.quizBtns.push(g);
		}
		this.quizDots = new THREE.Group();
		this.quizDots.position.set(0, 0.175, 0.03);
		this.quizHud.add(this.quizDots);
		const qn = (this.data.quiz || []).length || 4;
		const qgeo = new THREE.CircleGeometry(0.004, 16);
		for (let i = 0; i < qn; i++) {
			const d = new THREE.Mesh(
				qgeo,
				new THREE.MeshBasicMaterial({ color: 0x3a4550, depthTest: false, depthWrite: false }),
			);
			d.position.x = (i - (qn - 1) / 2) * 0.016;
			d.renderOrder = 46;
			d.raycast = () => {};
			this.quizDots.add(d);
		}
	}

	/** Five dots above the HUD chips. Progress is the dots, not "Step 3 of 5" copy. */
	buildStepDots() {
		this.stepDots = new THREE.Group();
		this.stepDots.position.set(0, 0.09, 0);
		this.hudBtns.add(this.stepDots);
		const n = this.steps.length;
		const gap = 0.014;
		const geo = new THREE.CircleGeometry(0.0038, 16);
		for (let i = 0; i < n; i++) {
			const d = new THREE.Mesh(
				geo,
				new THREE.MeshBasicMaterial({ color: 0x3a4550, depthTest: false, depthWrite: false }),
			);
			d.position.x = (i - (n - 1) / 2) * gap;
			d.renderOrder = 41;
			d.raycast = () => {};
			this.stepDots.add(d);
		}
	}

	updateStepDots() {
		if (!this.stepDots) return;
		this.stepDots.children.forEach((d, i) => {
			d.material.color.setHex(i < this.i ? 0x8fe3a0 : i === this.i ? 0xffffff : 0x3a4550);
			d.scale.setScalar(i === this.i ? 1.3 : 1);
		});
	}

	updateQuizDots(n) {
		if (!this.quizDots) return;
		this.quizDots.children.forEach((d, i) => {
			d.material.color.setHex(i < n ? 0x8fe3a0 : i === n ? 0xffffff : 0x3a4550);
			d.scale.setScalar(i === n ? 1.3 : 1);
		});
	}

	/** White speaker cone + hit plate. Trigger plays the clip (user-gesture unlock). */
	buildSpeakerIcon() {
		const g = new THREE.Group();
		const mat = new THREE.MeshBasicMaterial({ color: 0xffffff, depthTest: false, depthWrite: false });
		const body = new THREE.Mesh(new THREE.BoxGeometry(0.016, 0.02, 0.01), mat);
		const horn = new THREE.Mesh(new THREE.ConeGeometry(0.014, 0.018, 8), mat);
		horn.rotation.z = -Math.PI / 2;
		horn.position.x = 0.014;
		const w1 = new THREE.Mesh(new THREE.TorusGeometry(0.016, 0.002, 6, 10, Math.PI), mat);
		w1.rotation.set(0, 0, -Math.PI / 2);
		w1.position.x = 0.028;
		const w2 = new THREE.Mesh(new THREE.TorusGeometry(0.024, 0.002, 6, 10, Math.PI), mat);
		w2.rotation.set(0, 0, -Math.PI / 2);
		w2.position.x = 0.032;
		const hit = new THREE.Mesh(
			new THREE.PlaneGeometry(0.07, 0.07),
			new THREE.MeshBasicMaterial({ visible: false, depthTest: false, depthWrite: false }),
		);
		hit.renderOrder = 43;
		body.renderOrder = 42;
		horn.renderOrder = 42;
		w1.renderOrder = 42;
		w2.renderOrder = 42;
		g.add(body, horn, w1, w2, hit);
		g.userData.hit = hit;
		return g;
	}

	playIntroAudio() {
		return this.clips.play(this.introClip);
	}

	/** English-man intro clip. No-op until the file is located and the intro is on screen. */
	tryPlayIntroAudio() {
		if (!this.introClip?.length) return false;
		if (!(this._awaitIntro || this.intro?.visible)) return false;
		return this.playIntroAudio();
	}

	/** ENTER VR is the start of the experience — speak the start instructions then. */
	onXrStart() {
		if (!(this._awaitIntro || this.intro?.visible)) this.startIntro();
		this.tryPlayIntroAudio();
	}

	playPromptAudio() {
		return this.clips.play(this.promptClip);
	}

	playQuizAudio() {
		return this.clips.play(this.quizClip);
	}

	stopLessonAudio() {
		this.clips?.stop();
	}

	/**
	 * Every one-shot clip this lesson can trigger, keyed by a stable string. Pre-located in the
	 * constructor; playClip(key) fires the found clip. A key with no matching file resolves to
	 * [] and playClip is a silent no-op — the app must never break because a clip is missing.
	 */
	oneShotStems() {
		const s = {};
		for (const m of this.data.misconceptions || []) s[`feedback:${m.step}`] = feedbackStems(m.step, this.level);
		for (const id of this.data.tiers?.core || []) s[`part:${id}`] = partStems(id);
		for (const hop of this.data.flow?.order || []) {
			if (hop.kind === 'waypoint') s[`waypoint:${hop.id}`] = waypointStems(hop.id);
		}
		for (const v of this.data.vocab || []) s[`vocab:${v.term}`] = vocabStems(v.term, this.level);
		(this.data.quiz || []).forEach((_, n) => (s[`quiz-why:${n}`] = quizWhyStems(n)));
		for (const name of ['play', 'passthrough', 'continue', 'restart', 'restart-confirm', 'yes', 'no']) {
			s[`hud:${name}`] = hudStems(name);
		}
		s['done'] = doneStems();
		s['video-title'] = videoTitleStems();
		return s;
	}

	/** Play a pre-located one-shot clip. False (silent) if the clip does not exist. */
	playClip(key) {
		const c = this.clipCache.get(key);
		return c && c.length ? this.clips.play(c) : false;
	}

	async bindIntroClip() {
		this.introClip = await this.clips.locate(introStems());
		this._introReady = true;
		if (this.introSpeaker) this.introSpeaker.visible = false;
		this.tryPlayIntroAudio();
	}

	async bindPromptClip(st) {
		this.promptClip = st ? await this.clips.locate(promptStems(st.id, this.level)) : [];
		if (this.promptSpeaker) this.promptSpeaker.visible = this.promptClip.length > 0;
	}

	async bindQuizClip(n) {
		this.quizClip = await this.clips.locate(quizStems(n));
		if (this.quizSpeaker) this.quizSpeaker.visible = this.quizClip.length > 0;
		// Play once the file is bound. Locate is async; skip if this quiz was already closed.
		if (this.quiz && this.quiz.n === n) this.playQuizAudio();
	}

	buildIntro() {
		this.intro = new THREE.Group();
		this.intro.position.set(0, 1.56, -0.5);
		this.intro.visible = false;
		this.stage.add(this.intro);
		this.introText = makeText({
			fontSize: 0.028,
			maxWidth: 0.55,
			anchorX: 'center',
			anchorY: 'middle',
			align: 'center',
			color: 0xffffff,
			lineHeight: 1.35,
		});
		this.introText.text = 'Trigger is select or next.\nSqueeze to pick up a part.\nHold both grips to start over.';
		this.introText.sync();
		this.introText.material.depthTest = false;
		this.introText.material.depthWrite = false;
		this.introText.renderOrder = 42;
		this.intro.add(this.introText);
		this.startBtn = makeButton({
			label: 'Start',
			width: 0.2,
			height: 0.052,
			fontSize: 0.022,
			hitScale: 1.35,
			fill: UI.ink,
			rim: UI.gold,
		});
		// Sit just under the three instruction lines. The words stay centered on the group.
		this.startBtn.position.set(0, -0.105, 0.02);
		for (const mesh of [this.startBtn.userData.plate, this.startBtn.userData.rim]) {
			if (mesh?.material) mesh.material.side = THREE.DoubleSide;
		}
		this.intro.add(this.startBtn);
		this._startReady = false;
		this.paintStartButton(false);
		this.introSpeaker = this.buildSpeakerIcon();
		this.introSpeaker.position.set(-0.3, 0, 0.02);
		this.introSpeaker.visible = false;
		this.intro.add(this.introSpeaker);
		this.introClip = [];
		this.bindIntroClip();
		this.intro.lookAt(0, 1.45, 0);
		this.introTimer = 0;
		this.startIntro();
	}

	/** Skip intro and land on a step (1-based URL `?step=5` or debug keys). */
	jumpTo(i) {
		this._awaitIntro = false;
		this.introTimer = 0;
		this._introFade = null;
		this._heartFade = null;
		this._introInDone = false;
		this._introOutArmed = false;
		this._startReady = false;
		if (this.intro) this.intro.visible = false;
		this.stopLessonAudio();
		this.enterStep(i);
		this.setCardFade(1);
		this.model.setReveal(1);
		this.setHudFade(1);
		return this.steps[this.i];
	}

	startIntro() {
		this._awaitIntro = true;
		this.setCardFade(0);
		this.fadeContinue(false);
		if (this.prompt) this.prompt.group.visible = false;
		if (this.feedback) this.feedback.group.visible = false;
		if (this.goal) this.goal.visible = false;
		this.introTimer = 0;
		this._introInDone = false;
		this._introOutArmed = false;
		this._introHeard = false;
		this._introReady = false;
		this._startReady = false;
		this.paintStartButton(false);
		this._heartFade = null;
		if (this.model) this.model.setReveal(0);
		// Only the instruction words while that clip speaks. Menu and heart come in after.
		this.setHudFade(0);
		if (this.introSpeaker) this.introSpeaker.visible = false;
		if (this.intro) this.intro.visible = true;
		if (this.introText) this.introText.fillOpacity = 0;
		this._introFade = { from: 0, to: 1, t: 0, dur: 0.55 };
		this.tryPlayIntroAudio();
	}

	/** True while the instruction words are up, or the heart is still fading in after them. */
	introLocked() {
		return !!(this._awaitIntro || this._heartFade);
	}

	/** Dim while the instruction clip is still speaking. Bright, and pressable, once it ends. */
	paintStartButton(ready) {
		const btn = this.startBtn;
		if (!btn) return;
		const fade = this.introText?.fillOpacity ?? 1;
		const plate = btn.userData.plate;
		const rim = btn.userData.rim;
		const cap = btn.userData.caption;
		if (plate?.material) plate.material.opacity = (ready ? 0.94 : 0.22) * fade;
		if (rim?.material) {
			rim.material.color.setHex(ready ? UI.gold : UI.goldDim);
			rim.material.opacity = (ready ? 1 : 0.28) * fade;
		}
		if (cap) {
			cap.fillOpacity = (ready ? 1 : 0.32) * fade;
			cap.color = ready ? 0xffffff : 0x8a8172;
		}
	}

	armStartReady() {
		if (this._startReady || this._introOutArmed) return;
		this._startReady = true;
		this.paintStartButton(true);
	}

	/** Start is the only control on the instruction screen, and only after the clip finishes. */
	pressStart() {
		if (!this._startReady) return false;
		if (!this.intro?.visible && !this._awaitIntro) return false;
		this.stopLessonAudio();
		this.armIntroOut();
		return true;
	}

	dismissIntro() {
		if (!this.intro?.visible && !this._awaitIntro) return;
		if (this.introAudioBusy() || !this._startReady) return;
		this.pressStart();
	}

	/** True while the start instructions are still loading or still speaking. */
	introAudioBusy() {
		if (!(this._awaitIntro || this.intro?.visible)) return false;
		if (!this._introReady) return true;
		if (!this.introClip?.length) return false;
		const el = this.clips?.el;
		if (!el) return true;
		if (!el.paused && !el.ended) return true;
		return !this._introHeard;
	}

	armIntroOut() {
		if (this._introOutArmed) return;
		this._introOutArmed = true;
		this._introFade = { from: this.introText?.fillOpacity ?? 1, to: 0, t: 0, dur: 0.5 };
	}

	setHudFade(k) {
		if (!this.hudBtns) return;
		const t = Math.max(0, Math.min(1, k));
		this.hudBtns.visible = t > 0.02;
		this.hudBtns.traverse((o) => {
			const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
			for (const m of mats) {
				if (!m || m.visible === false) continue;
				m.transparent = true;
				m.opacity = t;
			}
		});
	}

	beginHeartFade() {
		this._heartFade = { from: 0, to: 1, t: 0, dur: 0.9 };
		if (this.model) this.model.setReveal(0);
	}

	tickHeartFade(dt) {
		if (!this._heartFade) return;
		this._heartFade.t += dt;
		const k = Math.min(1, this._heartFade.t / this._heartFade.dur);
		const e = k < 0.5 ? 2 * k * k : 1 - ((-2 * k + 2) ** 2) / 2;
		const v = this._heartFade.from + (this._heartFade.to - this._heartFade.from) * e;
		this.model.setReveal(v);
		this.setHudFade(v);
		if (k >= 1) this._heartFade = null;
	}

	tickIntro(dt) {
		if (this.pano?.isOpen) {
			if (this.intro) this.intro.visible = false;
			return;
		}
		this.tickHeartFade(dt);
		if (!(this._awaitIntro || this.intro?.visible)) return;
		if (this._awaitIntro) {
			if (this.goal) this.goal.visible = false;
			if (this.prompt) this.prompt.group.visible = false;
			if (this.feedback) this.feedback.group.visible = false;
			if (this.model?.reveal) this.model.setReveal(0);
		}
		if (this._introFade) {
			this._introFade.t += dt;
			const k = Math.min(1, this._introFade.t / this._introFade.dur);
			const v = this._introFade.from + (this._introFade.to - this._introFade.from) * k;
			if (this.introText) this.introText.fillOpacity = v;
			this.paintStartButton(this._startReady);
			if (this.intro) this.intro.visible = v > 0.02 || this._introFade.to === 1;
			if (k >= 1) {
				const out = this._introFade.to === 0;
				this._introFade = null;
				if (out) {
					if (this.intro) this.intro.visible = false;
					this._awaitIntro = false;
					this.setHudFade(0);
					this.beginHeartFade();
					this.beginCardFade();
					if (this.goal) this.goal.visible = !!this.goal.text;
					const st = this.steps[this.i];
					if (st) this.playClip(`feedback:${st.id}`);
				} else {
					this._introInDone = true;
					this.introTimer = 0;
				}
			}
			return;
		}
		if (!this._introInDone || this._introOutArmed) return;
		const el = this.clips?.el;
		const playing = !!(el && !el.paused && !el.ended && el.currentTime > 0.05);
		if (playing || el?.ended) this._introHeard = true;
		this.introTimer += dt;
		// The clip only unlocks Start. The heart stays hidden until that button is pressed.
		if (!this._introReady) return;
		if (!this.introClip?.length) {
			if (this.introTimer > 2) this.armStartReady();
			return;
		}
		if (this._introHeard && !playing) this.armStartReady();
		else if (!this._introHeard && this.introTimer > 8) this.armStartReady();
	}

	setCardFade(k) {
		const t = Math.max(0, Math.min(1, k));
		for (const pan of [this.prompt, this.feedback]) {
			if (!pan) continue;
			pan.back.material.opacity = 0.82 * t;
			pan.text.fillOpacity = t;
			pan.group.visible = t > 0.02;
		}
	}

	beginCardFade() {
		if (this.prompt) this.prompt.group.visible = true;
		if (this.feedback) this.feedback.group.visible = true;
		this._cardFade = { from: 0, to: 1, t: 0, dur: 0.7 };
		this.setCardFade(0);
		if (this.continueOn) this.fadeContinue(true);
	}

	tickCardFade(dt) {
		if (!this._cardFade) return;
		this._cardFade.t += dt;
		const k = Math.min(1, this._cardFade.t / this._cardFade.dur);
		const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
		this.setCardFade(this._cardFade.from + (this._cardFade.to - this._cardFade.from) * e);
		if (k >= 1) this._cardFade = null;
	}

	/**
	 * Keep instruction plates off the heart mesh. Push along the XZ vector from the heart
	 * centre until the card's box clears the heart box plus 4 cm.
	 */
	clearCardsFromHeart() {
		if (!this.model?.group) return;
		const heart = new THREE.Box3().setFromObject(this.model.group);
		heart.expandByScalar(0.04);
		const hc = heart.getCenter(new THREE.Vector3());
		const tmp = new THREE.Vector3();
		const dir = new THREE.Vector3();
		const cards = [this.prompt?.group, this.feedback?.group, this.goal];
		if (this.intro?.visible) cards.push(this.intro);
		for (const g of cards) {
			if (!g?.visible) continue;
			for (let n = 0; n < 16; n++) {
				const box = new THREE.Box3().setFromObject(g);
				if (!box.intersectsBox(heart)) break;
				box.getCenter(tmp);
				dir.copy(tmp).sub(hc);
				dir.y = 0;
				if (dir.lengthSq() < 1e-8) dir.set(1, 0, 0);
				dir.normalize();
				g.getWorldPosition(tmp).addScaledVector(dir, 0.025);
				if (g.parent) g.parent.worldToLocal(tmp);
				g.position.copy(tmp);
			}
		}
	}

	/** Build the leader-line labels for the core (pointable) tier. */
	buildLabels(ids) {
		for (const c of this.labelGroup.children.slice()) {
			c.userData.text.dispose?.();
			this.labelGroup.remove(c);
		}
		for (const l of this.lineGroup.children.slice()) {
			l.geometry.dispose?.();
			l.material.dispose?.();
			this.lineGroup.remove(l);
		}
		const core = new Set(ids || this.data.tiers.core);
		for (const id of core) {
			if (!this.model.parts.has(id)) continue;
			const lab = makeLabel(this.data.runtime.labelTextHeightMetres);
			lab.userData.id = id;
			lab.userData.line = makeLeaderLine();
			this.labelGroup.add(lab);
			this.lineGroup.add(lab.userData.line);
			lab.userData.text.text = this.partName(id);
			lab.userData.text.sync();
			drawOnTop(lab, lab.userData.line);
		}
	}

	buildWaypoints() {
		for (const c of this.waypointGroup.children.slice()) this.waypointGroup.remove(c);
		for (const hop of this.data.flow.order) {
			if (hop.kind !== 'waypoint') continue;
			const tint = this.waypointColor(hop);
			const g = new THREE.Group();
			const dot = new THREE.Mesh(
				new THREE.SphereGeometry(0.008, 12, 10),
				new THREE.MeshBasicMaterial({ color: tint }),
			);
			const lab = makeLabel((this.data.runtime || {}).waypointTextHeightMetres ?? 0.017, tint);
			lab.userData.text.text = hop.label;
			lab.userData.text.sync();
			g.add(dot, lab);
			drawOnTop(lab, { material: { transparent: true, depthTest: false, depthWrite: false }, renderOrder: 19 });
			g.userData.hop = hop;
			g.userData.dot = dot;
			g.userData.lab = lab;
			this.waypointGroup.add(g);
		}
		this.placeWaypoints();
	}

	/** Waypoint markers are schematic: they are anchored to real parts, not modelled as vessels. */
	placeWaypoints() {
		const s = this.model.group.scale.x;
		const mid = this.model.centre();
		this.waypointGroup.children.forEach((g, i) => {
			const hop = g.userData.hop;
			const anchor = this.model.center(hop.anchor);
			const off = new THREE.Vector3(hop.offset[0] * s, hop.offset[1] * s, hop.offset[2] * s);
			const p = anchor.add(off);
			g.position.copy(p);
			// Push labels outward from the model centre and stagger them by hop index: the flow
			// anchors sit close together, and stacked labels over the vessels read as one blob.
			const out = p.clone().sub(mid);
			out.y = 0;
			if (out.lengthSq() < 1e-6) out.set(1, 0, 0);
			out.normalize();
			// Keep the name on the reader's side of the heart. An outward offset from a
			// posterior anchor points away from the camera and hides the callout.
			const eye = this.camera.getWorldPosition(new THREE.Vector3());
			const toEye = eye.sub(mid);
			toEye.y = 0;
			if (toEye.lengthSq() > 1e-6 && out.dot(toEye.normalize()) < 0) out.negate();
			const reach = 0.12 + i * 0.02;
			g.userData.lab.position.set(out.x * reach, 0.05 + (i % 2) * 0.07, out.z * reach);
		});
	}

	flowParts() {
		return this.data.flow.order.filter((h) => h.kind === 'part').map((h) => h.id);
	}

	flowColor(id) {
		if (FLOW_RED_IDS.has(id)) return FLOW_RED;
		if (FLOW_BLUE_IDS.has(id)) return FLOW_BLUE;
		return FLOW_BLUE;
	}

	waypointColor(hop) {
		if (hop.id === 'wp-pulmonary-veins' || hop.id === 'wp-aorta') return FLOW_RED;
		return FLOW_BLUE;
	}

	enterStep(i) {
		this.i = Math.max(0, Math.min(this.steps.length - 1, i));
		// A faded-out blocker from the previous step must not silently stay out of the pick set.
		this.blockedOut = [];
		const st = this.steps[this.i];
		const a = st.action || {};

		this.grabEnd();
		this._leave = null;
		this.hideQuiz();
		this._quizDone = false;
		this.model.returnMoved();
		this.clearSelected();
		this.model.clearLook();
		// `labels` is either 'core' (every pointable part), 'none', or an explicit id list. Step 2
		// names only the four chambers because that is what the step asks the student to do, and
		// eight full anatomical names will not fit on one arc: a name like "Right cardiac atrium"
		// is about 21 degrees wide at label distance, so more than ~5 of them overlap no matter how
		// they are fanned. Everything else stays available by pointing at it.
		const labelIds = a.labels === 'core' ? this.data.tiers.core : Array.isArray(a.labels) ? a.labels : null;
		this.labelGroup.visible = !!labelIds;
		this.waypointGroup.visible = !!a.flow;
		if (labelIds) this.buildLabels(labelIds);
		this.hoverPart(null);

		if (a.isolate) this.model.isolate(a.isolate);
		if (a.ghost) this.model.ghost(a.ghost);
		if (a.flow) this.model.forceOpaque();
		if (a.flow) {
			this.flow = { i: 0, misses: 0 };
			this.buildWaypoints();
			const first = this.flowParts()[0];
			if (first) this.revealPathTo(first);
		}
		if (a.reassemble) {
			this.find = {
				queue: this.shuffle(this.data.tiers.core.filter((id) => this.model.parts.has(id))),
				asked: null,
				misses: 0,
				phase: 'place',
			};
			this.model.showAssembleGhost();
			this.showPlaceRing();
		} else {
			this.model.hideAssembleGhost();
			this.hidePlaceRing();
		}

		const target = Array.isArray(a.explode) ? a.explode[1] : a.explode ?? 0;
		if (a.reassemble) {
			this.model.setFactor(0);
			this.model.beginOrbit(this.coreIds());
		} else {
			this.tweenFactor(target, a.explode === 0 ? 0.6 : 5.0);
		}

		this.applyCardText(st);
		this.setContinueEnabled(!a.flow && !a.reassemble);
		if (a.reassemble && this.find.phase === 'place') {
			this.say('Squeeze a part. Seat it on the blue heart.', MUTED);
		}
		this.updateStepDots();
		this.relayout();
		this.bindPromptClip(st);
		if (st.action?.flow) {
			// Announce the first hop as soon as the trace step opens; later hops announce on select.
			const hop = this.nextWaypointAfter(0);
			if (hop) this.playClip(`waypoint:${hop.id}`);
		}
		if (this._awaitIntro) {
			this.setCardFade(0);
			this.model.setReveal(0);
			if (this.goal) this.goal.visible = false;
		} else this.beginCardFade();
		this.fire('step', st.id);
		return st;
	}

	misconceptionFor(stepId) {
		const m = (this.data.misconceptions || []).find((x) => x.step === stepId);
		if (!m) return '';
		// The lesson file stores the student rebuttal on `correction` (hs/ms) and a shorter
		// cue on `surfacedAs`. `surfaceAs` is not a field, so this used to return '' and the
		// card stayed blank whenever the spoken script had no feedback line.
		return this.textOf(m.correction) || this.textOf(m.surfacedAs) || '';
	}

	/**
	 * Ghost whatever is blocking the line from the student's eyes to the part they were asked for.
	 * Why this instead of rotating the heart: the left atrium really is posterior, so an anterior
	 * view legitimately hides it — and a student who cannot point at the asked part is a stuck
	 * student. Making the occluders translucent shows WHY it was hidden, which is the lesson.
	 */
	revealPathTo(id) {
		const eye = this.camera.getWorldPosition(new THREE.Vector3());
		const c = this.model.center(id);
		const dir = c.clone().sub(eye);
		const dist = dir.length();
		if (dist < 1e-6) return [];
		const far = this.ray.far;
		this.ray.set(eye.clone(), dir.normalize());
		this.ray.far = dist - 0.004;
		const along = this.model.pickAll(this.ray);
		this.ray.far = far;
		const blockers = along.filter((x) => x !== id);
		// Step 4 (trace) must stay fully opaque — do not ghost occluders. They still leave
		// the pick set so the student can point through to the asked part.
		if (blockers.length && !this.steps[this.i]?.action?.flow) this.model.ghost(blockers, 0.3);
		// Translucent is not enough: a see-through wall is still solid to a raycast, so the blocker
		// must also step out of the pick set. Every other part stays pointable, so a wrong answer
		// still means the student picked a real structure and we can name it back to them.
		this.blockedOut = blockers;
		return blockers;
	}

	/** Pick options for the current step: everything except what we just faded out of the way. */
	pickOpts() {
		const opts = { hitSphereMinMetres: this.data.runtime.hitSphereMinMetres };
		if (this.blockedOut && this.blockedOut.length) {
			opts.only = new Set([...this.model.parts.keys()].filter((id) => !this.blockedOut.includes(id)));
		}
		return opts;
	}

	nextAsk() {
		if (!this.find.queue.length) {
			this.find.asked = null;
			this.say(`Heart reassembled. You named all ${this.data.tiers.core.length}.`, OK);
			this.tweenFactor(0, 2.0);
			this.setContinueEnabled(true);
			return null;
		}
		this.find.asked = this.find.queue[0];
		this.find.misses = 0;
		this.revealPathTo(this.find.asked);
		this.say(`Find it: ${this.partName(this.find.asked)}`, 0xffffff);
		this.playClip(`part:${this.find.asked}`);
		return this.find.asked;
	}

	coreIds() {
		return (this.data.tiers?.core || []).filter((id) => this.model.parts.has(id));
	}

	showPlaceRing() {
		this.hidePlaceRing();
		const g = new THREE.Group();
		g.name = 'placeRing';
		const bg = new THREE.Mesh(
			new THREE.RingGeometry(0.11, 0.128, 48),
			new THREE.MeshBasicMaterial({
				color: 0x1a2230,
				transparent: true,
				opacity: 0.85,
				side: THREE.DoubleSide,
				depthWrite: false,
			}),
		);
		bg.rotation.x = -Math.PI / 2;
		bg.raycast = () => {};
		g.add(bg);
		this.placeRing = g;
		this.placeArc = null;
		this.stage.add(g);
		this.updatePlaceRing();
	}

	hidePlaceRing() {
		if (!this.placeRing) return;
		this.stage.remove(this.placeRing);
		this.placeRing.traverse((o) => {
			if (o.geometry) o.geometry.dispose();
			if (o.material) o.material.dispose();
		});
		this.placeRing = null;
		this.placeArc = null;
	}

	updatePlaceRing() {
		if (!this.placeRing) return;
		const ids = this.coreIds();
		const k = this.model.coreSeated(ids);
		const n = ids.length || 1;
		if (this.placeArc) {
			this.placeRing.remove(this.placeArc);
			this.placeArc.geometry.dispose();
			this.placeArc.material.dispose();
			this.placeArc = null;
		}
		if (k > 0) {
			const arc = new THREE.Mesh(
				new THREE.RingGeometry(0.11, 0.128, 48, 1, 0, (Math.PI * 2 * k) / n),
				new THREE.MeshBasicMaterial({
					color: UI.gold,
					transparent: true,
					opacity: 0.95,
					side: THREE.DoubleSide,
					depthWrite: false,
				}),
			);
			arc.rotation.x = -Math.PI / 2;
			arc.raycast = () => {};
			this.placeArc = arc;
			this.placeRing.add(arc);
		}
		this.parkPlaceRing();
	}

	parkPlaceRing() {
		if (!this.placeRing || !this.model?.group) return;
		const box = new THREE.Box3().setFromObject(this.model.group);
		const c = box.getCenter(new THREE.Vector3());
		c.y = box.min.y - 0.03;
		this.stage.worldToLocal(c);
		this.placeRing.position.copy(c);
	}

	/** Gold torus under the heart. Squeeze-drag it up/down to set organ height after sitting. */
	buildHeightRing() {
		const g = new THREE.Group();
		g.name = 'heightRing';
		const ring = new THREE.Mesh(
			new THREE.TorusGeometry(0.18, 0.012, 8, 40),
			new THREE.MeshBasicMaterial({ color: 0xe0a03a, transparent: true, opacity: 0.92, depthWrite: false }),
		);
		ring.rotation.x = Math.PI / 2;
		const hit = new THREE.Mesh(
			new THREE.TorusGeometry(0.18, 0.03, 8, 28),
			new THREE.MeshBasicMaterial({ visible: false }),
		);
		hit.rotation.x = Math.PI / 2;
		g.add(ring, hit);
		g.userData.ring = ring;
		g.userData.hit = hit;
		this.heightRing = g;
		this.stage.add(g);
	}

	parkHeightRing() {
		const g = this.heightRing;
		if (!g || !this.model?.group) return;
		const hide = this._awaitIntro || this.video?.isOpen || this.pano?.isOpen || this.model.group.visible === false;
		g.visible = !hide;
		if (hide) return;
		const box = new THREE.Box3().setFromObject(this.model.group);
		if (box.isEmpty()) {
			g.visible = false;
			return;
		}
		const c = box.getCenter(this.t);
		c.y = box.min.y - 0.05;
		this.stage.worldToLocal(c);
		g.position.copy(c);
	}

	pickHeightRing(ray) {
		if (!this.heightRing?.visible) return null;
		const hit = ray.intersectObject(this.heightRing.userData.hit, false)[0];
		return hit || null;
	}

	trySeat(id) {
		if (this.find.phase !== 'place') return false;
		if (!this.model.nearHome(id)) {
			this.model.blinkRed(id);
			buzz();
			return false;
		}
		this.model.assemble(id);
		this.model.markGreen(id);
		ding();
		this.updatePlaceRing();
		this.say(`${this.partName(id)} — seated.`, OK);
		const ids = this.coreIds();
		if (this.model.coreSeated(ids) >= ids.length) this.beginNamePhase();
		return true;
	}

	beginNamePhase() {
		this.find.phase = 'name';
		this.model.hideAssembleGhost();
		this.hidePlaceRing();
		this.say('Now name each part. No labels.', MUTED);
		this.nextAsk();
	}

	shuffle(arr) {
		const a = arr.slice();
		for (let i = a.length - 1; i > 0; i--) {
			const j = (i + 1) * 1103515245 % (i + 1) >>> 0;
			[a[i], a[j]] = [a[j], a[i]];
		}
		return a;
	}

	say(msg, color = MUTED) {
		if (!msg) return; // most callers pass an optional line; an absent line must not wipe feedback
		this.feedback.set(msg, color);
		this.relayout();
		this.placeInstructionCards();
	}

	/** Explicit wipe. `say('')` cannot do this: `say` ignores empty messages on purpose. */
	clearSay() {
		this.feedback.set('', MUTED);
		this.relayout();
	}

	relayout() {
		// A Panel's local origin is its TOP edge, and it grows DOWNWARD. Anchor the stack by its
		// bottom line and grow up, or a longer prompt grows straight down over the anatomy.
		const b = this.ui.panelBottom;
		// Heights are measured, and an empty panel now reports height 0 with no backdrop, so the
		// prompt card drops onto the stack's bottom line instead of leaving a reserved slot (and
		// a visible gap) for a card that says nothing.
		const fh = this.feedback.height || 0;
		const ph = this.prompt.height || 0.04;
		const gap = fh ? 0.012 : 0;
		// Derive visibility here rather than trusting fit(): a step entry that clears the text
		// directly (not through set()) never re-fits, leaving a stale visible flag on a
		// zero-scaled backdrop that would reappear if anything else touched that scale.
		this.feedback.back.visible = fh > 0;
		this.feedback.group.position.y = b + fh;
		this.prompt.group.position.y = b + fh + gap + ph;
		this.panelBottomY = b;
		for (const pan of [this.prompt, this.feedback]) {
			pan.text.material.depthTest = false;
			pan.text.material.depthWrite = false;
			pan.text.renderOrder = 17;
			pan.back.material.depthTest = false;
			pan.back.renderOrder = 16;
		}
	}

	setContinueEnabled(on) {
		this.continueOn = on;
		const plate = this.continueBtn.userData.plate;
		const rim = this.continueBtn.userData.rim;
		plate.material.color.setHex(UI.ink);
		if (rim?.material) rim.material.color.setHex(on ? UI.gold : UI.goldDim);
		if (this.nextBtn?.userData?.rim?.material) this.nextBtn.userData.rim.material.color.setHex(on ? UI.gold : UI.goldDim);
		this.continueBtn.userData.caption.color = on ? 0xffffff : 0x8a97a3;
		this.continueBtn.userData.caption.sync(() => {
			liftText(this.continueBtn.userData.caption, 32);
			this.applyContinueCaption(this._contOp ?? (on ? 1 : 0));
		});
		if (!this.quiz && !this._awaitIntro) this.fadeContinue(on);
		else if (!on) this.fadeContinue(false);
	}

	fadeContinue(_show) {
		this._continuePick = false;
		if (this.continueBtn) this.continueBtn.visible = false;
		this._contFade = null;
		this._contOp = 0;
	}

	setContinueFade(k) {
		const t = Math.max(0, Math.min(1, k));
		this._contOp = t;
		const plate = this.continueBtn?.userData?.plate;
		if (plate?.material) {
			plate.material.transparent = true;
			plate.material.opacity = t;
		}
		this.applyContinueCaption(t);
		this._contY = 0.008 * (1 - t);
	}

	applyContinueCaption(t) {
		const cap = this.continueBtn?.userData?.caption;
		if (!cap) return;
		liftText(cap, 32);
		cap.fillOpacity = t;
		cap.outlineOpacity = 0.75 * t;
		cap.strokeOpacity = t;
		cap.traverse((o) => {
			const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
			for (const m of mats) {
				m.transparent = true;
				m.opacity = t;
				m.depthTest = false;
				m.depthWrite = false;
			}
		});
	}

	tickContinueFade(dt) {
		if (!this._contFade) return;
		this._contFade.t += dt;
		const dur = this._contFade.dur;
		const k = Math.min(1, this._contFade.t / dur);
		const e = this._contFade.to === 1 ? 1 - (1 - k) * (1 - k) : k;
		this.setContinueFade(this._contFade.from + (this._contFade.to - this._contFade.from) * e);
		if (k >= 1) this._contFade = null;
	}

	placeContinueOnHeart() {
		if (this.continueBtn) this.continueBtn.visible = false;
	}

	/** Dark plate stacked above the heart AABB. */
	placeInstructionCards() {
		if (this._awaitIntro || this.quiz) return;
		if (!this.model?.group) return;
		if (!this.prompt?.group.visible && !this.feedback?.group.visible) return;
		const box = new THREE.Box3().setFromObject(this.model.group);
		const c = box.getCenter(new THREE.Vector3());
		const ph = this.prompt.height || 0.04;
		const fh = this.feedback.height || 0;
		const gap = fh ? 0.012 : 0;
		const stack = ph + gap + fh;
		const eye = this.camera.getWorldPosition(new THREE.Vector3());
		const toward = eye.clone().sub(c);
		toward.y = 0;
		if (toward.lengthSq() < 1e-8) toward.set(0, 0, 1);
		toward.normalize();
		const pos = c.clone();
		pos.y = Math.min(box.max.y + 0.12 + stack, eye.y + 0.4);
		pos.addScaledVector(toward, 0.04);
		this.stage.worldToLocal(pos);
		const x = pos.x;
		const z = pos.z;
		let y = pos.y;
		this.prompt.group.position.set(x, y, z);
		if (this.goal) {
			this.goal.position.set(x, y + 0.04, z);
			this.faceHeaderToViewer(this.goal);
		}
		y -= ph + gap;
		this.feedback.group.position.set(x, y, z);
	}

	/**
	 * Pitch a gold header toward the reader. Yaw follows where the reader is standing,
	 * not where the head turns, and the words stay upright — no sideways roll.
	 * Troika's readable side is +Z.
	 */
	faceHeaderToViewer(text) {
		if (!text?.parent) return;
		const eye = this.camera.getWorldPosition(this._faceEye || (this._faceEye = new THREE.Vector3()));
		const pos = text.getWorldPosition(this._facePos || (this._facePos = new THREE.Vector3()));
		const toEye = this._faceToEye || (this._faceToEye = new THREE.Vector3());
		toEye.copy(eye).sub(pos);
		if (toEye.lengthSq() < 1e-8) return;
		const flatLen = Math.hypot(toEye.x, toEye.z);
		const yaw = flatLen < 1e-6 ? 0 : Math.atan2(toEye.x, toEye.z);
		const pitch = Math.atan2(toEye.y, Math.max(flatLen, 1e-6));
		const euler = this._faceEuler || (this._faceEuler = new THREE.Euler(0, 0, 0, 'YXZ'));
		euler.set(-pitch, yaw, 0);
		const worldQ = (this._faceWorldQ || (this._faceWorldQ = new THREE.Quaternion())).setFromEuler(euler);
		const parentQ = text.parent.getWorldQuaternion(this._faceParentQ || (this._faceParentQ = new THREE.Quaternion()));
		text.quaternion.copy(parentQ.invert()).multiply(worldQ);
	}

	/** Radial menu sits below the gold height ring so the chips clear the heart. */
	parkHud() {
		if (!this.hudBtns) return;
		const pos = this.hudBtns.position;
		let tx;
		let ty;
		let tz;
		if (this.heightRing?.visible) {
			const p = this.heightRing.position;
			tx = p.x;
			// The step dots sit ~9 cm above the group origin. Keep that top edge under the
			// torus, and nudge the cluster toward the reader so it does not draw on the ring.
			ty = p.y - 0.2;
			tz = p.z;
			const ox = -p.x;
			const oz = -p.z;
			const len = Math.hypot(ox, oz);
			const nudge = 0.08;
			if (len > 1e-4) {
				tx += (ox / len) * nudge;
				tz += (oz / len) * nudge;
			} else tz += nudge;
		} else if (this._hudHome) {
			tx = this._hudHome.x;
			ty = this._hudHome.y;
			tz = this._hudHome.z;
		} else return;
		pos.x += (tx - pos.x) * 0.4;
		pos.y += (ty - pos.y) * 0.4;
		pos.z += (tz - pos.z) * 0.4;
		// The menu sits below the eyes. Face it at the camera so the discs tilt up
		// toward the reader instead of staying edge-on.
		const eye = this.camera.getWorldPosition(this._hudEye || (this._hudEye = new THREE.Vector3()));
		this.hudBtns.lookAt(eye);
	}

	tweenFactor(to, dur) {
		this.tweens = this.tweens.filter((tw) => !tw.factor);
		if (Math.abs(this.model.factor - to) < 1e-4) {
			this.model.setFactor(to);
			return;
		}
		this.tweens.push({ factor: true, from: this.model.factor, to, t: 0, dur });
	}

	next() {
		if (this.introLocked()) return false;
		if (!this.continueOn) return false;
		if (this._leave) return false;
		if (this.quiz) return false;
		const qIndex = this.steps[this.i]?.action?.quiz;
		if (Number.isInteger(qIndex) && !this._quizDone) {
			this.showQuiz(qIndex);
			return true;
		}
		this.beginLeave(() => {
			if (this.i >= this.steps.length - 1) this.finish();
			else this.enterStep(this.i + 1);
		});
		return true;
	}

	showQuiz(n) {
		const item = (this.data.quiz || [])[n];
		if (!item) return false;
		this.quiz = { n, item };
		this.setContinueEnabled(false);
		this.fadeContinue(false);
		this.playBtn.visible = false;
		if (this.passBtn) this.passBtn.visible = false;
		this.prompt.group.visible = false;
		this.feedback.group.visible = false;
		if (this.goal) this.goal.visible = false;
		this.labelGroup.visible = false;
		this.lineGroup.visible = false;
		this.waypointGroup.visible = false;
		this.showHoverName(null);
		this.clearSelected();
		this.dismissIntro();
		const title = item.title || `Quiz ${n + 1}`;
		this.quizTitle.text = title;
		this.quizTitle.sync(() => this.liftQuizText());
		this.quizBody.text = item.q;
		this.quizBody.sync(() => {
			this.liftQuizText();
			this.placeQuizBtns();
		});
		this.liftQuizText();
		this.placeQuizBtns();
		item.choices.forEach((c, i) => {
			const b = this.quizBtns[i];
			if (!b) return;
			b.userData.caption.text = `${'ABCD'[i]}. ${c}`;
			paintCaption(b.userData.caption, `${'ABCD'[i]}. ${c}`);
			b.visible = true;
		});
		this.liftQuizText();
		this.quizHud.visible = true;
		this._quizPop = { t: 0, dur: 0.32 };
		this.quizHud.scale.setScalar(0.86);
		this.updateQuizDots(n);
		this.stopLessonAudio();
		this.bindQuizClip(n);
		const ids = QUIZ_HIGHLIGHT[n];
		if (ids?.length) this.model.isolate(ids);
		this.placeQuizBesideHeart();
		return true;
	}

	/** 2×2 choice grid under the question. */
	placeQuizBtns() {
		const bw = this.quizBtnW || 0.21;
		const bh = this.quizBtnH || 0.072;
		const gap = this.quizBtnGap || 0.012;
		const qh = measureText(this.quizBody)?.height || 0.1;
		const top = (this.quizBody?.position.y ?? 0.12) - qh - 0.02;
		this.quizBtns.forEach((b, i) => {
			const col = i % 2;
			const row = Math.floor(i / 2);
			const x = (col === 0 ? -1 : 1) * (bw / 2 + gap / 2);
			const y = top - bh / 2 - row * (bh + gap);
			b.position.set(x, y, 0.04);
			b.userData.locked = null;
		});
	}

	hideQuiz() {
		this.hoverQuizChoice(null);
		this.quiz = null;
		this.quizHud.visible = false;
		this.quizHud.scale.setScalar(1);
		this._quizPop = null;
		if (this.quizSpeaker) this.quizSpeaker.visible = false;
		this.stopLessonAudio();
		for (const b of this.quizBtns || []) b.visible = false;
		this.fadeContinue(this.continueOn);
		this.playBtn.visible = true;
		if (this.passBtn) this.passBtn.visible = false;
		this.prompt.group.visible = true;
		this.feedback.group.visible = true;
		if (this.goal) this.goal.visible = !!this.goal.text;
		const a = this.steps[this.i]?.action || {};
		this.labelGroup.visible = a.labels === 'core' || Array.isArray(a.labels);
		this.lineGroup.visible = this.labelGroup.visible;
		this.waypointGroup.visible = !!a.flow;
		this.model.forceOpaque();
	}

	/** Troika rebuilds materials on sync — keep type above the dark plate. */
	liftQuizText() {
		for (const t of [this.quizTitle, this.quizBody]) liftText(t, 45);
		for (const b of this.quizBtns || []) {
			if (b.userData.plate) b.userData.plate.renderOrder = 40;
			if (b.userData.rim) b.userData.rim.renderOrder = 39;
			if (b.userData.caption) b.userData.caption.renderOrder = 80;
		}
	}

	/**
	 * Pop the quiz above the heart, on the reader's side, clear of every part.
	 * The choice grid hangs below the group origin, so the origin sits high enough
	 * that the lowest button clears the top of the organ.
	 */
	placeQuizBesideHeart() {
		if (!this.quizHud?.visible) return;
		const box = new THREE.Box3().setFromObject(this.model.group);
		const c = box.getCenter(new THREE.Vector3());
		const eye = this.camera.getWorldPosition(new THREE.Vector3());
		const toward = eye.clone().sub(c);
		toward.y = 0;
		if (toward.lengthSq() < 1e-8) toward.set(0, 0, 1);
		toward.normalize();
		const camQ = this.camera.getWorldQuaternion(new THREE.Quaternion());
		const pos = c.clone();
		pos.y = box.max.y + 0.02;
		pos.addScaledVector(toward, 0.22);
		this.stage.worldToLocal(pos);
		this.quizHud.position.copy(pos);
		const parentQ = this.stage.getWorldQuaternion(new THREE.Quaternion());
		this.quizHud.quaternion.copy(parentQ.invert()).multiply(camQ);
		this.keepQuizOffHead();
		const heart = box.clone();
		heart.expandByScalar(0.04);
		for (let n = 0; n < 8; n++) {
			this.quizHud.updateWorldMatrix(true, true);
			const qbox = new THREE.Box3().setFromObject(this.quizHud);
			const mid = (qbox.max.y + qbox.min.y) / 2;
			const world = this.quizHud.getWorldPosition(new THREE.Vector3());
			const dy = eye.y - 0.04 - mid;
			if (Math.abs(dy) < 0.01 && !qbox.intersectsBox(heart)) break;
			if (Math.abs(dy) >= 0.01) world.y += dy;
			if (qbox.intersectsBox(heart)) world.addScaledVector(toward, 0.06);
			this.stage.worldToLocal(world);
			this.quizHud.position.copy(world);
		}
		this.faceHeaderToViewer(this.quizTitle);
	}

	tickQuizPop(dt) {
		if (!this._quizPop || !this.quizHud?.visible) return;
		this._quizPop.t += dt;
		const k = Math.min(1, this._quizPop.t / this._quizPop.dur);
		const e = 1 - (1 - k) ** 3;
		this.quizHud.scale.setScalar(0.86 + 0.14 * e);
		if (k >= 1) {
			this.quizHud.scale.setScalar(1);
			this._quizPop = null;
		}
	}

	/**
	 * Body copy must stay ≥ 0.72 m from the eyes. Billboard + heart-clear can swing a
	 * 2×2 into the headset; push the nearest AABB point out along XZ until it clears.
	 */
	keepQuizOffHead() {
		if (!this.quizHud?.visible) return;
		const MIN = 0.72;
		const eye = this.camera.getWorldPosition(new THREE.Vector3());
		const closest = new THREE.Vector3();
		const dir = new THREE.Vector3();
		for (let n = 0; n < 12; n++) {
			this.quizHud.updateWorldMatrix(true, true);
			const qbox = new THREE.Box3().setFromObject(this.quizHud);
			qbox.clampPoint(eye, closest);
			const d = closest.distanceTo(eye);
			if (d >= MIN) break;
			qbox.getCenter(dir);
			dir.sub(eye);
			dir.y = 0;
			if (dir.lengthSq() < 1e-8) {
				this.camera.getWorldDirection(dir);
				dir.y = 0;
				dir.negate();
			}
			if (dir.lengthSq() < 1e-8) dir.set(1, 0, 0);
			dir.normalize();
			const world = this.quizHud.getWorldPosition(new THREE.Vector3());
			world.addScaledVector(dir, MIN - d + 0.02);
			this.stage.worldToLocal(world);
			this.quizHud.position.copy(world);
		}
	}

	answerQuiz(i) {
		if (!this.quiz) return false;
		const { item, n } = this.quiz;
		const ok = i === item.answer;
		this.paintQuizResult(i, ok);
		if (ok) {
			ding();
			this.say(`Quiz ${n + 1} — correct. ${item.why}`, OK);
			this.playClip(`quiz-why:${n}`);
			this._quizDone = true;
			this.hideQuiz();
			this.beginLeave(() => {
				if (this.i >= this.steps.length - 1) this.finish();
				else this.enterStep(this.i + 1);
			});
			return true;
		}
		buzz();
		this.say(`Quiz ${n + 1} — not that one. ${item.why}`, BAD);
		this.playClip(`quiz-why:${n}`);
		return false;
	}

	paintQuizResult(picked, ok) {
		const mark = (idx, good) => {
			const b = this.quizBtns[idx];
			if (!b) return;
			b.userData.locked = good ? 'ok' : 'bad';
			if (b.userData.plate) b.userData.plate.material.color.setHex(good ? OK : BAD);
			if (b.userData.rim) b.userData.rim.material.color.setHex(good ? OK : BAD);
			b.scale.setScalar(1);
		};
		mark(picked, ok);
		if (!ok && this.quiz) mark(this.quiz.item.answer, true);
	}

	beginLeave(done) {
		this.grabEnd();
		this.model.hideAssembleGhost();
		this.hidePlaceRing();
		this.setContinueEnabled(false);
		const fromMoved = new Map();
		for (const [id, p] of this.model.parts) {
			fromMoved.set(id, {
				moved: p.moved ? p.moved.clone() : null,
				quat: p.mesh.quaternion.clone(),
			});
			p.snapFrom = null;
		}
		this._leave = { t: 0, dur: 1.4, from: this.model.factor, fromMoved, done };
	}

	prev() {
		if (this.introLocked()) return;
		if (this.i > 0) this.enterStep(this.i - 1);
	}

	finish() {
		this.done = true;
		this.grabEnd();
		this.model.returnMoved();
		this.clearSelected();
		this.showHoverName(null);
		this.labelGroup.visible = false;
		this.waypointGroup.visible = false;
		this.model.clearLook();
		this.tweenFactor(0, 2.5);
		this.prompt.set(`${this.data.title} — done. ${this.data.credits}`, 0xffffff);
		this.say('Press the trigger anywhere to start again for the next student.', OK);
		this.playClip('done');
		this.setContinueEnabled(true);
		this.fire('finish');
	}

	/** Reset for the next student: full state wipe, no records kept anywhere. */
	reset() {
		this.hideRestartConfirm();
		this.stopLessonAudio();
		// A classroom reset must leave no residue for the next student. Flow counters, highlights,
		// tweens and per-part scatter flags used to survive, so the next student inherited the last
		// student's progress as the first thing they saw.
		this.done = false;
		this.flow = { i: 0, misses: 0 };
		this.find = { queue: [], asked: null, misses: 0, phase: null };
		this.tweens = [];
		this._lit = null;
		this.grabEnd();
		this.model.hideAssembleGhost();
		this.hidePlaceRing();
		this.model.returnMoved();
		this.clearSelected();
		if (this.video?.isOpen) this.closeVideo();
		if (this.hover) this.model.highlight(this.hover, false);
		this.hover = null;
		this.showHoverName(null);
		this.clearSay();
		this.model.clearLook();
		this.model.scatter();
		this.model.setFactor(0);
		this.startIntro();
		this.enterStep(0);
	}

	hoverPart(id) {
		if (this.hover === id) return;
		if (this.hover) this.model.highlight(this.hover, false);
		this.hover = id;
		if (id) this.model.highlight(id, true);
		this.showHoverName(id);
	}

	hoverNamesAllowed() {
		return !!this.steps[this.i]?.action?.hoverNames;
	}

	hasStepLabel(id) {
		return this.labelGroup.visible && this.labelGroup.children.some((c) => c.userData.id === id);
	}

	/** Pop the name up at the part under the pointer, or take it down (`id` null). */
	showHoverName(id) {
		const show =
			!!id &&
			id !== this.selId &&
			this.hoverNamesAllowed() &&
			!!this.model.parts.get(id) &&
			!this.hasStepLabel(id);
		this.hovId = show ? id : null;
		this.hovGroup.visible = show;
		this.hovLine.visible = show;
		if (!show) return false;
		this.hovLabel.userData.text.text = this.partName(id);
		this.hovLabel.userData.text.sync(() => liftText(this.hovLabel.userData.text, 20));
		this.placePartLabel(id, this.hovGroup, this.hovLine);
		return true;
	}

	/**
	 * Put the name on the reader's side of the heart, facing the camera, with the leader
	 * ending on the part. A label further along the same ray as a posterior part sits behind
	 * the organ, so anything on the far side of the heart is pulled forward.
	 */
	placePartLabel(id, group, line) {
		const eye = this.camera.getWorldPosition(this._lblEye || (this._lblEye = new THREE.Vector3()));
		const camQ = this.camera.getWorldQuaternion(this._lblCamQ || (this._lblCamQ = new THREE.Quaternion()));
		const at = this.model.center(id);
		const placed = this.layoutForwardCallouts([{ id, at }], eye)[0];
		this.putCallout(group, line, id, placed.pos, camQ);
	}

	/** Point on this part's surface that the leader should meet. */
	touchPoint(id, labelWorld) {
		const p = this.model.parts.get(id);
		const c = this.model.center(id);
		if (!p?.mesh) return c;
		p.mesh.updateWorldMatrix(true, false);
		const dir = c.clone().sub(labelWorld);
		const dist = dir.length();
		if (dist < 1e-5) return c;
		dir.multiplyScalar(1 / dist);
		const ray = this._touchRay || (this._touchRay = new THREE.Raycaster());
		ray.set(labelWorld, dir);
		ray.far = dist + this.model.radius(id) + 0.08;
		const hit = ray.intersectObject(p.mesh, false)[0];
		if (hit) return hit.point;
		const box = new THREE.Box3().setFromObject(p.mesh);
		return box.clampPoint(labelWorld, new THREE.Vector3());
	}

	/**
	 * Fan callouts on a plane just in front of the heart, toward the camera.
	 * `at` is each part's world centre. Returns the same records with `pos` set.
	 */
	layoutForwardCallouts(entries, eye) {
		const heart = this.model.centre();
		const box = new THREE.Box3().setFromObject(this.model.group);
		const near = box.clampPoint(eye, new THREE.Vector3());
		const forward = eye.clone().sub(near);
		forward.y = 0;
		if (forward.lengthSq() < 1e-8) forward.set(0, 0, 1);
		forward.normalize();
		const right = new THREE.Vector3().crossVectors(new THREE.Vector3(0, 1, 0), forward);
		if (right.lengthSq() < 1e-8) right.set(1, 0, 0);
		right.normalize();
		const anchor = near.clone().addScaledVector(forward, 0.16);
		const items = entries.map((e) => {
			const rel = e.at.clone().sub(heart);
			return { ...e, side: rel.dot(right), lift: rel.y };
		});
		const gap = (key, min) => {
			items.sort((a, b) => a[key] - b[key]);
			for (let i = 1; i < items.length; i++) {
				if (items[i][key] - items[i - 1][key] < min) items[i][key] = items[i - 1][key] + min;
			}
			if (!items.length) return;
			const mid = (items[0][key] + items[items.length - 1][key]) / 2;
			const want = entries.reduce((s, e) => s + (key === 'side' ? e.at.clone().sub(heart).dot(right) : e.at.y - heart.y), 0) / entries.length;
			const shift = mid - want;
			for (const it of items) it[key] -= shift;
		};
		if (items.length > 1) {
			gap('side', 0.14);
			gap('lift', 0.07);
		}
		for (const it of items) {
			const pos = anchor.clone().addScaledVector(right, it.side);
			pos.y = heart.y + it.lift;
			const along = pos.clone().sub(near).dot(forward);
			if (along < 0.12) pos.addScaledVector(forward, 0.12 - along);
			const distEye = eye.distanceTo(pos);
			if (distEye < 0.35) pos.addScaledVector(forward, -(0.35 - distEye));
			it.pos = pos;
		}
		return items;
	}

	/** Parent a callout group and its leader so the text faces the camera and the line meets the part. */
	putCallout(group, line, id, worldPos, camQ) {
		const pos = worldPos.clone();
		if (group.parent) group.parent.worldToLocal(pos);
		group.position.copy(pos);
		const label = group.userData.text ? group : group.children.find((c) => c.userData?.text) || group;
		const textNode = group.userData?.text ? group : label;
		if (textNode?.quaternion && camQ) {
			const parentQ = new THREE.Quaternion();
			(textNode.parent || group).getWorldQuaternion(parentQ);
			textNode.quaternion.copy(parentQ.invert()).multiply(camQ);
		}
		const touch = this.touchPoint(id, worldPos);
		const a = touch.clone();
		const b = worldPos.clone();
		if (line?.parent) {
			line.parent.worldToLocal(a);
			line.parent.worldToLocal(b);
		}
		updateLeaderLine(line, a, b);
	}

	showSelected(id) {
		if (!id || !this.model.parts.get(id) || this.hasStepLabel(id)) return this.clearSelected();
		this.selId = id;
		this.selLabel.userData.text.text = this.partName(id);
		this.selLabel.userData.text.sync(() => liftText(this.selLabel.userData.text, 20));
		this.selGroup.visible = true;
		this.selLine.visible = true;
		this.placePartLabel(id, this.selGroup, this.selLine);
		this.showHoverName(this.hover);
		return true;
	}

	clearSelected() {
		this.selId = null;
		this.selGroup.visible = false;
		this.selLine.visible = false;
		this.showHoverName(this.hover);
		return false;
	}

	hoverSay(msg) {
		if (!this.hoverLine) {
			// Sized and placed from the same layout numbers as the card, so the hover name stays
			// the same apparent size on the lens and never lands on the anatomy.
			const w = this.ui.panelW;
			this.hoverLine = makeText({
				fontSize: this.ui.feedText,
				maxWidth: w * 0.92,
				anchorX: 'center',
				anchorY: 'bottom',
				color: 0xffffff,
			});
			this.hoverLine.position.set(this.ui.panelX, this.ui.panelBottom - 0.022, this.ui.panelZ);
			this.root.add(this.hoverLine);
			this.uiParts.push(this.hoverLine);
		}
		this.hoverLine.text = msg;
		this.hoverLine.sync();
	}

	/**
	 * Is this part actually visible from where the student is standing right now?
	 * Casts only as far as the part itself, so anything hit nearer is genuinely in front of it.
	 * Used to turn a failed point into an anatomy lesson instead of a dead end: in an anterior
	 * view the atria sit BEHIND the ventricles, which is real anatomy, not a bug — and in a
	 * headset the student can fix it themselves by leaning or walking around the table.
	 */
	isHiddenFromEye(id, eye) {
		const c = this.model.center(id);
		const dir = c.clone().sub(eye);
		const dist = dir.length();
		if (dist < 1e-6) return false;
		const far = this.ray.far;
		this.ray.set(eye.clone(), dir.normalize());
		this.ray.far = dist - 0.004;
		const nearer = this.model.pick(this.ray);
		this.ray.far = far;
		return !!nearer && nearer !== id;
	}

	/** A trigger press on a part. This is where formative feedback is produced. */
	select(id) {
		if (this.introLocked()) return null;
		if (!id) {
			if (this.done) this.reset();
			return null;
		}
		const st = this.steps[this.i];
		const a = st?.action || {};
		if (a.reassemble && this.find.phase === 'place') return 'info';
		this.showSelected(id);

		if (a.flow) {
			const want = this.flowParts();
			const expect = want[this.flow.i];
			if (id === expect) {
				this.model.markPaint(id, this.flowColor(id));
				ding();
				this.flow.i += 1;
				this.flow.misses = 0;
				const hop = this.nextWaypointAfter(this.flow.i);
				this.say(hop ? `${hop.label}` : `Good — ${this.partName(id)}.`, OK);
				if (hop) this.playClip(`waypoint:${hop.id}`);
				if (this.flow.i < want.length) this.revealPathTo(want[this.flow.i]);
				if (this.flow.i >= want.length) {
					this.say(`Complete. And remember: the vessel that leaves for the lungs carries LOW-oxygen blood.`, OK);
					this.setContinueEnabled(true);
					this.fire('flow-complete');
				}
				return 'ok';
			}
			this.flow.misses += 1;
			this.model.flash(id, 0xa33A2A);
			buzz();
			const prev = this.partName(want[Math.max(0, this.flow.i - 1)]);
			const eye = this.camera.getWorldPosition(new THREE.Vector3());
			if (this.isHiddenFromEye(expect, eye))
				// Real anatomy, self-serviceable: the atria sit behind the ventricles in the view a
				// student is given. Tell them the part is behind the heart so they move, instead of
				// letting them poke the same wall nine times.
				this.say(
					`You are pointing at the ${this.partName(id)}. The ${this.partName(expect)} is deeper in — ` +
						`blood reaches it from the lungs on the far side of the heart.`,
					BAD,
				);
			else if (this.flow.misses > 2) this.say(`This one is the ${this.partName(expect)}.`, BAD);
			else this.say(`That is the ${this.partName(id)}. Blood has just left the ${prev} — where does it go next?`, BAD);
			this.fire('flow-miss');
			return 'miss';
		}

		if (a.reassemble) {
			if (this.find.phase === 'place') return 'info';
			if (!this.find.asked) return null;
			if (id === this.find.asked) {
				this.model.assemble(id);
				this.model.flash(id, 0x2f8f4f);
				ding();
				this.find.queue.shift();
				this.fire('name-ok');
				this.nextAsk();
				return 'ok';
			}
			this.find.misses += 1;
			this.model.flash(id, 0xa33A2A);
			buzz();
			const eye = this.camera.getWorldPosition(new THREE.Vector3());
			const want = this.find.asked;
			// Speak in student-facing sentences built from lesson vocab, never from a raw registry
			// field: interpolating spec.system produced "it is chamber." for a learner.
			if (this.isHiddenFromEye(want, eye))
				this.say(
					`The ${this.partName(want)} is on the far side of the heart from you — that is real ` +
						`anatomy, the atria sit behind the ventricles. Lean around the model and point at it.`,
					BAD,
				);
			else if (this.find.misses > 2) this.say(`The one you want is the ${this.partName(want)}. ${this.factFor(want)}`, BAD);
			else this.say(`That is the ${this.partName(id)}. Look for the ${this.partName(want)}.`, BAD);
			this.fire('name-miss');
			return 'miss';
		}

		// Exploring steps: naming on select is the lesson, not a test.
		this.say(`${this.partName(id)} — ${this.factFor(id)}`, MUTED);
		const v = (this.data.vocab || []).find((x) => (x.ids || []).includes(id));
		const urls = [];
		const part = this.clipCache.get(`part:${id}`);
		if (part) urls.push(...part);
		if (v) {
			const voc = this.clipCache.get(`vocab:${v.term}`);
			if (voc) urls.push(...voc);
		}
		if (urls.length) this.clips.play(urls);
		return 'info';
	}

	nextWaypointAfter(k) {
		const seq = this.data.flow.order;
		const partsSoFar = this.flowParts().slice(0, k);
		let seen = 0;
		for (const hop of seq) {
			if (hop.kind === 'part') {
				seen += 1;
				if (seen > partsSoFar.length - 1) break;
			}
		}
		const idx = seq.findIndex((h) => h.kind === 'waypoint' && !this._lit?.has(h.label));
		if (idx < 0) return null;
		this._lit = this._lit || new Set();
		const hop = seq[idx];
		this._lit.add(hop.label);
		return hop;
	}

	fire(kind) {
		if (this.onEvent) this.onEvent(kind);
	}

	defaultVideoId() {
		const v = this.data.videos || {};
		return Object.keys(v).find((k) => v[k].projection !== '360') || null;
	}

	videoMaskTargets() {
		return [
			this.prompt.group,
			this.feedback.group,
			this.goal,
			this.labelGroup,
			this.lineGroup,
			this.waypointGroup,
			this.hovGroup,
			this.hovLine,
			this.selGroup,
			this.selLine,
			this.quizHud,
			this.intro,
		].filter(Boolean);
	}

	setLessonChrome(on) {
		for (const b of [this.homeBtn, this.backBtn, this.nextBtn, this.restartBtn, this.playBtn]) {
			if (b) b.visible = !!on;
		}
		if (this.stepDots) this.stepDots.visible = !!on;
	}

	hideForVideo() {
		this._maskBackup = this.videoMaskTargets().map((o) => [o, o.visible]);
		for (const o of this.videoMaskTargets()) o.visible = false;
	}

	restoreAfterVideo() {
		if (!this._maskBackup) return;
		for (const [o, vis] of this._maskBackup) o.visible = vis;
		this._maskBackup = null;
	}

	openVideo(id, at) {
		if (this.introLocked()) return false;
		if (this.pano?.isOpen) this.closePano();
		const clip = id || this.defaultVideoId();
		if (!this.video.open(clip, at)) return false;
		this.hideForVideo();
		this.setLessonChrome(false);
		if (this.play360Btn) this.play360Btn.visible = false;
		this.fire('video-open', clip);
		this.playClip('video-title');
		return true;
	}

	closeVideo() {
		if (!this.video.close()) return false;
		this.restoreAfterVideo();
		this.setLessonChrome(true);
		if (this.play360Btn) this.play360Btn.visible = true;
		this.videoHover = null;
		this.fire('video-close');
		return true;
	}

	openPano() {
		if (this.introLocked()) return false;
		if (this.video?.isOpen) this.closeVideo();
		if (!this.pano.open()) return false;
		this._awaitIntro = false;
		this.introTimer = 0;
		this._introFade = null;
		if (this.intro) this.intro.visible = false;
		this.hideForVideo();
		this.setLessonChrome(false);
		if (this.play360Btn) this.play360Btn.visible = false;
		this._modelWas = this.model.group.visible;
		this.model.group.visible = false;
		this._skyWas = this.sky ? this.sky.visible : false;
		if (this.sky) this.sky.visible = false;
		this.fire('pano-open');
		return true;
	}

	closePano() {
		if (!this.pano.close()) return false;
		this.restoreAfterVideo();
		this.setLessonChrome(true);
		if (this.play360Btn) this.play360Btn.visible = true;
		if (this.model?.group) this.model.group.visible = this._modelWas !== false;
		if (this.sky) this.sky.visible = this.passthrough ? false : this._skyWas !== false;
		this.fire('pano-close');
		return true;
	}

	/** Trigger while the clip is up: Close, Mute, or swallow presses on the panel. */
	pressVideo() {
		if (!this.video.isOpen) return false;
		if (this.videoHover === 'close') return this.closeVideo();
		if (this.videoHover === 'play') return this.video.play();
		if (this.videoHover === 'pause') return this.video.pause();
		if (this.videoHover === 'scrub') {
			const u = this.video.pickScrub(this.ray)?.u;
			if (u != null) this.video.seekToFraction(u);
			return true;
		}
		return true;
	}

	setVideoBtn(btn, on) {
		const plate = btn?.userData?.plate;
		if (plate) plate.material.color.setHex(on ? 0x4a90d9 : 0x2f6fb3);
	}

	/** Gold-up the aimed quiz plate so the student sees which answer the ray is on. */
	hoverQuizChoice(ui) {
		const m = typeof ui === 'string' && /^quiz-(\d+)$/.exec(ui);
		const idx = m ? +m[1] : -1;
		for (let i = 0; i < (this.quizBtns || []).length; i++) {
			const b = this.quizBtns[i];
			if (b.userData?.locked) continue;
			const on = i === idx && b.visible;
			const plate = b.userData?.plate;
			const rim = b.userData?.rim;
			if (plate) plate.material.color.setHex(on ? 0x5c4e8e : UI.quiz);
			if (rim) rim.material.color.setHex(on ? 0xffe08a : UI.gold);
			b.scale.setScalar(on ? 1.05 : 1);
		}
	}

	/**
	 * Squeeze pressed: take hold of whatever the pointer is on.
	 * Trigger stays select/advance so the two verbs never collide.
	 */
	grabStart(hand, controllers, via = 'squeeze') {
		if (this.introLocked()) return false;
		if (this.grab) return false;
		const ct = controllers?.[hand];
		if (!ct?.gripSpace) return false;
		if (this.video?.isOpen) {
			this.aim(ct);
			if (!this.video.pickHandle(this.ray)) return false;
			const handWorld = ct.gripSpace.getWorldPosition(new THREE.Vector3());
			this.video.beginMove(handWorld);
			this.grab = { kind: 'video', hand, via };
			this.fire('grab-start', 'video');
			return true;
		}
		this.aim(ct);
		if (this.pickHeightRing(this.ray)) {
			const handY = ct.gripSpace.getWorldPosition(new THREE.Vector3()).y;
			this.grab = { kind: 'height', hand, via, handY0: handY, stageY0: this.stage.position.y };
			this.heightRing.userData.ring.material.color.setHex(0xffe08a);
			this.fire('grab-start', 'height');
			return true;
		}
		const id = this.hover;
		if (!id) return false;
		const start = this.model.beginGrab(id);
		if (!start) return false;
		const handWorld = ct.gripSpace.getWorldPosition(new THREE.Vector3());
		const handQuat = ct.gripSpace.getWorldQuaternion(new THREE.Quaternion());
		this.grab = {
			id,
			hand,
			via,
			offset: start.pos.clone().sub(handWorld),
			handQuat0: handQuat.clone(),
			handQuat0Inv: handQuat.clone().invert(),
			partQuat0: start.quat.clone(),
		};
		this.model.highlight(id, true);
		this.fire('grab-start', id);
		return true;
	}

	grabEnd(hand, via) {
		if (!this.grab) return false;
		if (hand && this.grab.hand !== hand) return false;
		if (via && this.grab.via !== via) return false;
		if (this.grab.kind === 'video') {
			this.video.endMove();
			this.grab = null;
			this.fire('grab-end', 'video');
			return true;
		}
		if (this.grab.kind === 'height') {
			if (this.heightRing?.userData?.ring) this.heightRing.userData.ring.material.color.setHex(0xe0a03a);
			this.grab = null;
			this.fire('grab-end', 'height');
			return true;
		}
		const id = this.grab.id;
		this.model.endGrab(id);
		this.model.highlight(id, false);
		this.grab = null;
		if (this.find.phase === 'place') this.trySeat(id);
		this.fire('grab-end', id);
		return true;
	}

	/** Per-frame: drive the held part from the grip pose. */
	updateGrab(controllers) {
		if (!this.grab) return;
		const ct = controllers?.[this.grab.hand];
		if (!ct?.gripSpace?.visible) {
			this.grabEnd();
			return;
		}
		const g = this.grab;
		if (g.kind === 'video') {
			this.video.updateMove(ct.gripSpace.getWorldPosition(this.t).clone());
			return;
		}
		if (g.kind === 'height') {
			const handY = ct.gripSpace.getWorldPosition(this.t).y;
			this.stage.position.y = g.stageY0 + (handY - g.handY0);
			this.stage.updateWorldMatrix(true, true);
			const eyeY = this.camera.getWorldPosition(this.t).y;
			const heartY = this.model.centre().y;
			if (heartY < eyeY - 0.5) this.stage.position.y += eyeY - 0.5 - heartY;
			if (heartY > eyeY + 0.06) this.stage.position.y += eyeY + 0.06 - heartY;
			return;
		}
		const handWorld = ct.gripSpace.getWorldPosition(this.t).clone();
		const handQuat = ct.gripSpace.getWorldQuaternion(new THREE.Quaternion());
		const delta = handQuat.clone().multiply(g.handQuat0Inv);
		const pos = handWorld.add(g.offset.clone().applyQuaternion(delta));
		const quat = delta.clone().multiply(g.partQuat0);
		this.model.setGrabWorld(g.id, pos, quat);
	}

	activeHand(controllers) {
		if (controllers?.[this.lastHand]?.raySpace?.visible) return this.lastHand;
		if (controllers?.right?.raySpace?.visible) return 'right';
		if (controllers?.left?.raySpace?.visible) return 'left';
		return this.lastHand;
	}

	/** Yaw+slide the lesson so the heart sits in front of the current look, at eye height. Horizon stays level. */
	recenterToGaze() {
		const cam = this.camera;
		this._recenterEuler = this._recenterEuler || new THREE.Euler();
		this._recenterEuler.setFromQuaternion(cam.quaternion, 'YXZ');
		this.stage.rotation.set(0, this._recenterEuler.y, 0);
		this.stage.position.x = cam.position.x;
		this.stage.position.z = cam.position.z;
		this.stage.updateWorldMatrix(true, true);
		const eyeY = cam.getWorldPosition(this.t).y;
		const heartY = this.model.centre().y;
		this.stage.position.y += eyeY - heartY - 0.08;
	}

	askRestart() {
		if (this.introLocked()) return false;
		this._restartAsk = true;
		if (this.restartBtn) this.restartBtn.visible = false;
		if (this.homeBtn) this.homeBtn.visible = false;
		if (this.yesBtn) this.yesBtn.visible = true;
		if (this.noBtn) this.noBtn.visible = true;
		if (this.restartAsk) this.restartAsk.visible = true;
		this.playClip('hud:restart-confirm');
		return true;
	}

	hideRestartConfirm() {
		this._restartAsk = false;
		if (this.restartBtn) this.restartBtn.visible = true;
		if (this.homeBtn) this.homeBtn.visible = true;
		if (this.yesBtn) this.yesBtn.visible = false;
		if (this.noBtn) this.noBtn.visible = false;
		if (this.restartAsk) this.restartAsk.visible = false;
		return true;
	}

	confirmRestart() {
		this.hideRestartConfirm();
		this.reset();
		return true;
	}

	togglePassthrough() {
		this.playClip('hud:passthrough');
		this.passthrough = !this.passthrough;
		if (this.sky) this.sky.visible = !this.passthrough;
		if (this.passBtn?.userData?.caption) setButtonLabel(this.passBtn, this.passthrough ? '360 sky' : 'Passthrough');
		if (this.passBtn?.userData?.rim?.material) this.passBtn.userData.rim.material.color.setHex(this.passthrough ? 0x8fe3a0 : UI.gold);
		return true;
	}

	aim(ct) {
		if (!ct?.raySpace?.visible) return false;
		const o = ct.raySpace.getWorldPosition(new THREE.Vector3());
		const d = new THREE.Vector3(0, 0, -1).applyQuaternion(ct.raySpace.getWorldQuaternion(new THREE.Quaternion()));
		this.ray.set(o, d);
		return true;
	}

	uiFromRay() {
		if (this._startReady && onScreen(this.startBtn) && this.ray.intersectObject(btnHit(this.startBtn), false).length)
			return 'intro-start';
		if (this.introLocked()) return null;
		if (onScreen(this.introSpeaker) && this.ray.intersectObject(this.introSpeaker.userData.hit, false).length)
			return 'intro-audio';
		if (onScreen(this.promptSpeaker) && this.ray.intersectObject(this.promptSpeaker.userData.hit, false).length)
			return 'prompt-audio';
		if (onScreen(this.quizSpeaker) && this.ray.intersectObject(this.quizSpeaker.userData.hit, false).length)
			return 'quiz-audio';
		if (this.continueOn && this._continuePick !== false && onScreen(this.continueBtn) && this.ray.intersectObject(btnHit(this.continueBtn), false).length)
			return 'continue';
		if (onScreen(this.nextBtn) && this.continueOn && this.ray.intersectObject(btnHit(this.nextBtn), false).length) return 'next';
		if (onScreen(this.backBtn) && this.ray.intersectObject(btnHit(this.backBtn), false).length) return 'back';
		if (onScreen(this.homeBtn) && this.ray.intersectObject(btnHit(this.homeBtn), false).length) return 'home';
		if (onScreen(this.playBtn) && this.ray.intersectObject(btnHit(this.playBtn), false).length) return 'play';
		if (onScreen(this.play360Btn) && this.ray.intersectObject(btnHit(this.play360Btn), false).length) return 'play360';
		if (onScreen(this.passBtn) && this.ray.intersectObject(btnHit(this.passBtn), false).length) return 'pass';
		if (onScreen(this.yesBtn) && this.ray.intersectObject(btnHit(this.yesBtn), false).length) return 'restart-yes';
		if (onScreen(this.noBtn) && this.ray.intersectObject(btnHit(this.noBtn), false).length) return 'restart-no';
		if (onScreen(this.restartBtn) && this.ray.intersectObject(btnHit(this.restartBtn), false).length) return 'restart';
		if (this.quiz) {
			for (let i = 0; i < this.quizBtns.length; i++) {
				const b = this.quizBtns[i];
				if (onScreen(b) && this.ray.intersectObject(btnHit(b), false).length) return `quiz-${i}`;
			}
		}
		return null;
	}

	/** Hit under the current this.ray: UI plate, video control, or anatomy part. */
	probe() {
		if (this._startReady && onScreen(this.startBtn)) {
			const hit = this.ray.intersectObject(btnHit(this.startBtn), false)[0];
			if (hit) return { dist: hit.distance, ui: 'intro-start', partId: null };
		}
		if (this.introLocked()) return { dist: null, ui: null, partId: null };
		if (this.video?.isOpen) {
			const close = this.video.pickClose(this.ray);
			const play = this.video.pickPlay(this.ray);
			const pause = this.video.pickPause(this.ray);
			const scrub = this.video.pickScrub(this.ray);
			const handle = this.video.pickHandle(this.ray);
			const panel = this.video.pickPanel(this.ray);
			const ui = close ? 'close' : play ? 'play' : pause ? 'pause' : scrub ? 'scrub' : handle ? 'handle' : panel ? 'panel' : null;
			const dist = close?.distance ?? play?.distance ?? pause?.distance ?? scrub?.distance ?? handle?.distance ?? panel?.distance ?? null;
			return { dist, ui, partId: null };
		}
		if (this.pano?.isOpen) {
			const close = this.pano.pickClose(this.ray);
			if (close) return { dist: close.distance, ui: 'pano-close', partId: null };
		}
		const ui = this.uiFromRay();
		if (ui === 'intro-audio') {
			const hit = this.ray.intersectObject(this.introSpeaker.userData.hit, false)[0];
			return { dist: hit?.distance ?? null, ui, partId: null };
		}
		if (ui === 'prompt-audio') {
			const hit = this.ray.intersectObject(this.promptSpeaker.userData.hit, false)[0];
			return { dist: hit?.distance ?? null, ui, partId: null };
		}
		if (ui === 'quiz-audio') {
			const hit = this.ray.intersectObject(this.quizSpeaker.userData.hit, false)[0];
			return { dist: hit?.distance ?? null, ui, partId: null };
		}
		if (ui === 'continue') {
			const hit = this.ray.intersectObject(btnHit(this.continueBtn), false)[0];
			return { dist: hit?.distance ?? null, ui, partId: null };
		}
		if (ui === 'next') {
			const hit = this.ray.intersectObject(btnHit(this.nextBtn), false)[0];
			return { dist: hit?.distance ?? null, ui, partId: null };
		}
		if (ui === 'back') {
			const hit = this.ray.intersectObject(btnHit(this.backBtn), false)[0];
			return { dist: hit?.distance ?? null, ui, partId: null };
		}
		if (ui === 'home') {
			const hit = this.ray.intersectObject(btnHit(this.homeBtn), false)[0];
			return { dist: hit?.distance ?? null, ui, partId: null };
		}
		if (ui === 'play') {
			const hit = this.ray.intersectObject(btnHit(this.playBtn), false)[0];
			return { dist: hit?.distance ?? null, ui, partId: null };
		}
		if (ui === 'play360') {
			const hit = this.ray.intersectObject(btnHit(this.play360Btn), false)[0];
			return { dist: hit?.distance ?? null, ui, partId: null };
		}
		if (ui === 'pass') {
			const hit = this.ray.intersectObject(btnHit(this.passBtn), false)[0];
			return { dist: hit?.distance ?? null, ui, partId: null };
		}
		if (ui === 'restart') {
			const hit = this.ray.intersectObject(btnHit(this.restartBtn), false)[0];
			return { dist: hit?.distance ?? null, ui, partId: null };
		}
		if (ui === 'restart-yes') {
			const hit = this.ray.intersectObject(btnHit(this.yesBtn), false)[0];
			return { dist: hit?.distance ?? null, ui, partId: null };
		}
		if (ui === 'restart-no') {
			const hit = this.ray.intersectObject(btnHit(this.noBtn), false)[0];
			return { dist: hit?.distance ?? null, ui, partId: null };
		}
		if (ui && ui.startsWith('quiz-')) {
			const b = this.quizBtns[+ui.slice(5)];
			const hit = b ? this.ray.intersectObject(btnHit(b), false)[0] : null;
			return { dist: hit?.distance ?? null, ui, partId: null };
		}
		const hits = this.model.hitList(this.ray, this.pickOpts());
		return { dist: hits[0]?.distance ?? null, ui: null, partId: this.model.idOfHit(hits[0]) ?? null };
	}

	/** Which UI plate the given hand (or last aiming hand) is on. */
	pickUi(controllers, hand) {
		const h = hand || this.lastHand;
		const ct = controllers?.[h] || controllers?.right || controllers?.left;
		if (!this.aim(ct)) return null;
		return this.uiFromRay();
	}

	/** Is the controller ray currently on the Continue plate? */
	pickButton(controllers) {
		return this.pickUi(controllers) === 'continue';
	}

	/**
	 * Both controllers get a full ray and a cursor dot at the tip. An idle stub with no
	 * cursor on the off hand reads as a dead pointer.
	 */
	updatePointers(controllers, active, hitDist, perHand) {
		const idle = this.data.runtime?.rayIdleMetres ?? 1.5;
		for (const hand of ['left', 'right']) {
			const c = controllers?.[hand];
			if (!c?.rayLine) continue;
			const own = perHand?.[hand]?.dist;
			const on = c === active;
			const len = own ?? (on ? hitDist : null) ?? idle;
			c.rayLine.scale.z = len;
			c.rayLine.material.opacity = on ? 0.85 : 0.5;
			c.cursor.visible = true;
			c.cursor.position.z = -len;
		}
	}

	/** Per-frame: tweens, hover picking, label billboards. */
	update(dt, controllers) {
		if (!this._leave) {
			for (const tw of this.tweens) {
				tw.t += dt;
				const k = Math.min(1, tw.t / tw.dur);
				const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
				this.model.setFactor(tw.from + (tw.to - tw.from) * e);
			}
			this.tweens = this.tweens.filter((tw) => tw.t < tw.dur);
		}

		if (this._leave) {
			const lv = this._leave;
			lv.t += dt;
			const k = Math.min(1, lv.t / lv.dur);
			const e = k < 0.5 ? 2 * k * k : 1 - (-2 * k + 2) ** 2 / 2;
			this.model.setFactor(lv.from * (1 - e));
			for (const [id, rec] of lv.fromMoved) {
				const p = this.model.parts.get(id);
				if (!p) continue;
				p.moved = rec.moved ? rec.moved.clone().multiplyScalar(1 - e) : null;
				if (p.homeQuat) p.mesh.quaternion.slerpQuaternions(rec.quat, p.homeQuat, e);
				p.turned = true;
			}
			this.model.apply();
			if (k >= 1) {
				this.model.returnMoved();
				const done = lv.done;
				this._leave = null;
				done?.();
			}
		} else {
			this.model.tickSnaps(dt);
		}
		if (this.find?.phase === 'place') this.model.tickOrbit(dt);
		this.model.tickMarks(dt);

		if (this.video?.isOpen) this.video.update(dt);
		if (this.video?.isOpen || this.pano?.isOpen) {
			if (this.prompt) this.prompt.group.visible = false;
			if (this.feedback) this.feedback.group.visible = false;
			if (this.goal) this.goal.visible = false;
			if (this.intro) this.intro.visible = false;
		} else {
			this.tickIntro(dt);
			if (this._awaitIntro || this.intro?.visible) this.paintStartButton(!!this._startReady);
			if (!this.quiz) this.tickCardFade(dt);
		}
		this.tickContinueFade(dt);
		this.placeContinueOnHeart();
		this.placeInstructionCards();
		this.parkPlaceRing();
		this.parkHeightRing();
		this.parkHud();
		if (this.quiz) {
			this.tickQuizPop(dt);
			this.placeQuizBesideHeart();
		}
		this.clearCardsFromHeart();

		const perHand = {};
		let best = null;
		for (const hand of ['right', 'left']) {
			const c = controllers?.[hand];
			if (!this.aim(c)) continue;
			const hit = this.probe();
			perHand[hand] = hit;
			if (hit.dist != null && (!best || hit.dist < best.dist)) best = { hand, c, ...hit };
		}
		const activeHand = best?.hand || this.activeHand(controllers);
		if (best?.hand) this.lastHand = best.hand;
		const ct = controllers?.[activeHand];
		const hit = perHand[activeHand] || {};
		const hitDist = hit.dist ?? null;
		if (this.video?.isOpen) {
			this.hoverPart(null);
			this.videoHover = hit.ui ?? null;
			this.setVideoBtn(this.video.closeBtn, this.videoHover === 'close');
			this.setVideoBtn(this.video.playCtl, this.videoHover === 'play');
			this.setVideoBtn(this.video.pauseCtl, this.videoHover === 'pause');
			if (!this.video.moving) this.video.handle.material.color.setHex(this.videoHover === 'handle' ? 0xffe08a : 0xe0a03a);
			if (this.video.scrubbing && this.aim(ct)) {
				const u = this.video.scrubUFromRay(this.ray);
				if (u != null) this.video.scrubTo(u);
			}
		} else if (this.pano?.isOpen) {
			this.hoverPart(null);
			this.setVideoBtn(this.pano.closeBtn, hit.ui === 'pano-close');
		} else if (hit.ui) {
			this.hoverPart(null);
		} else {
			this.hoverPart(this.grab ? this.grab.id : hit.partId ?? null);
		}
		this.hoverQuizChoice(this.quiz ? hit.ui : null);
		if (this.startBtn) this.startBtn.scale.setScalar(hit.ui === 'intro-start' ? 1.06 : 1);
		this.updatePointers(controllers, ct, hitDist, perHand);
		this.updateGrab(controllers);

		const camQ = this.camera.getWorldQuaternion(new THREE.Quaternion());
		if (this.hovGroup.visible && this.hovId) {
			this.placePartLabel(this.hovId, this.hovGroup, this.hovLine);
			this.hovLabel.quaternion.copy(camQ);
		}
		if (this.selGroup.visible && this.selId) {
			this.placePartLabel(this.selId, this.selGroup, this.selLine);
			this.selLabel.quaternion.copy(camQ);
		}

		if (this.labelGroup.visible) this.updateLabels();

		if (this.waypointGroup.visible) {
			// The parts keep moving while the student explodes the model, so schematic markers are
			// re-anchored every frame instead of once at step entry.
			this.placeWaypoints();
			const q = this.camera.getWorldQuaternion(new THREE.Quaternion());
			for (const g of this.waypointGroup.children) g.userData.lab.quaternion.copy(q);
		}
	}

	/**
	 * Labels fan out on a ring around the model with a guaranteed minimum angular gap. Pointing a
	 * label straight outward from its own part is not enough: chambers and valves share azimuths,
	 * and in a screenshot review eight names piled into one unreadable blob at the model centre.
	 */
	/**
	 * Place a label on the sphere centred on the student's eye, at the given view angles. Working in
	 * the student's own azimuth/elevation is the only way to guarantee the gaps they actually see:
	 * spacing measured around the model centre collapsed from a 26-degree intent to 1.2 degrees on
	 * the retina, because perspective compresses a ring that sits between the eye and the target.
	 */
	static viewPoint(eye, az, el, r) {
		const cy = Math.cos(el);
		return new THREE.Vector3(eye.x + Math.sin(az) * cy * r, eye.y + Math.sin(el) * r, eye.z - Math.cos(az) * cy * r);
	}

	/** Push view angles apart until every pair clears the minimum azimuth and elevation gap. */
	static spreadAngles(items, azGap, elGap) {
		for (let pass = 0; pass < items.length + 2; pass++) {
			items.sort((a, b) => a.az - b.az);
			for (let i = 1; i < items.length; i++) if (items[i].az - items[i - 1].az < azGap) items[i].az = items[i - 1].az + azGap;
			items.sort((a, b) => a.el - b.el);
			for (let i = 1; i < items.length; i++) if (items[i].el - items[i - 1].el < elGap) items[i].el = items[i - 1].el + elGap;
		}
		return items;
	}

	updateLabels() {
		const camQ = this.camera.getWorldQuaternion(new THREE.Quaternion());
		const eye = this.camera.getWorldPosition(new THREE.Vector3());
		const entries = [];
		for (const lab of this.labelGroup.children) {
			entries.push({ lab, id: lab.userData.id, at: this.model.center(lab.userData.id) });
		}
		if (!entries.length) return;
		const placed = this.layoutForwardCallouts(entries, eye);
		for (const it of placed) {
			this.putCallout(it.lab, it.lab.userData.line, it.id, it.pos, camQ);
		}
	}

	state() {
		const st = this.steps[this.i];
		return {
			step: this.i + 1,
			stepId: st?.id,
			level: this.level,
			factor: +this.model.factor.toFixed(3),
			flow: this.flow,
			find: { asked: this.find.asked, left: this.find.queue.length },
			hover: this.hover,
			grab: this.grab ? { id: this.grab.id, hand: this.grab.hand } : null,
			ready: !!this.continueOn,
			done: this.done,
			drawCalls: this.renderer?.info?.render?.calls,
			tris: this.renderer?.info?.render?.triangles,
		};
	}
}
