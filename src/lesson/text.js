/**
 * In-world text. Quest Browser does not support DOM overlay in immersive-vr, so every word a
 * student reads has to be geometry. troika renders SDF text as a single mesh, which is cheap
 * enough to have several panels on screen and still stay inside a 100 draw-call budget.
 */
import * as THREE from 'three';
import { Text } from 'troika-three-text';

export const FONT = 'assets/SpaceMono-Bold.ttf';

/**
 * Read the block size troika measured for a Text.
 *
 * troika 0.49.1 has NO public `textDimensions` property — the measurements live on the private
 * `_textRenderInfo` (see its TypesetResult: blockBounds = [minX, minY, maxX, maxY], valid only
 * after sync() completes). Code that reads `text.textDimensions` silently gets `undefined`, and a
 * panel sized from that falls back to a fixed height while the text keeps growing: that is the
 * real reason instruction lines spilled over the heart on Firefox. The fallback chain here means a
 * troika upgrade that renames the field degrades to "keep the previous size" instead of collapsing.
 */
export function measureText(t) {
	const ri = t._textRenderInfo || t.textDimensions;
	if (!ri) return null;
	if (Array.isArray(ri.blockBounds)) {
		const [x0, y0, x1, y1] = ri.blockBounds;
		return { width: x1 - x0, height: y1 - y0 };
	}
	if (typeof ri.height === 'number') return { width: ri.width, height: ri.height };
	return null;
}

/** A wrapped text mesh with a legibility outline (it sits over anatomy, not over a flat page). */
export function makeText({
	fontSize = 0.022,
	maxWidth = 0.5,
	color = 0xf2f2f2,
	align = 'left',
	anchorX = 'left',
	anchorY = 'top',
	lineHeight = 1.25,
} = {}) {
	const t = new Text();
	t.font = FONT;
	t.fontSize = fontSize;
	// lineHeight 'normal' means the FONT's own metrics. Space Mono's are ~2.1 em, which turned a
	// 200-character prompt into a 19-line block and made the reading card taller than the heart.
	// Always set it explicitly when the layout budget is in degrees of view.
	t.lineHeight = lineHeight;
	t.maxWidth = maxWidth;
	t.textAlign = align;
	t.anchorX = anchorX;
	t.anchorY = anchorY;
	t.color = color;
	// Outline keeps letters readable where a bright mesh passes behind the panel.
	t.outlineWidth = fontSize * 0.09;
	t.outlineColor = 0x000000;
	t.outlineOpacity = 0.75;
	t.letterSpacing = 0.02;
	return t;
}

/** Text plus a backdrop sized to the text. Call set() then sync(); the panel follows. */
export class Panel {
	constructor({ width = 0.56, fontSize = 0.022, padding = 0.018 } = {}) {
		this.group = new THREE.Group();
		this.padding = padding;
		this.text = makeText({ fontSize, maxWidth: width - padding * 2 });
		this.back = new THREE.Mesh(
			new THREE.PlaneGeometry(width, 0.1),
			new THREE.MeshBasicMaterial({
				color: UI.panel,
				transparent: true,
				opacity: 0.82,
				depthWrite: false,
			}),
		);
		this.back.position.z = -0.002;
		this.group.add(this.back, this.text);
		this.text.position.set(-width / 2 + padding, 0, 0.008);
		this.text.anchorX = 'left';
		this.text.anchorY = 'top';
		this.width = width;
	}

	set(text, color) {
		this.text.text = text || '';
		if (color !== undefined) this.text.color = color;
		this.fit(); // first guess with the previous measurement, so the panel never collapses
		// troika measures wrapped text asynchronously: textDimensions is only valid after the
		// sync completes. Fitting before that sizes the backdrop from the PREVIOUS string, so a
		// longer prompt spills its last lines off the panel and straight over the anatomy.
		this.text.sync(() => {
			this.fit();
			if (this.onfit) this.onfit();
		});
		return this;
	}

	/** Size the backdrop from troika's measured dimensions once the text has synced. */
	fit() {
		const d = measureText(this.text);
		this.measured = !!d;
		// An empty panel must not leave a floating black box on the card stack. Before a step
		// has anything to say — and after clearSay() — the feedback card had no text but still
		// drew its minimum backdrop and reserved its slot, which read as a black rectangle
		// biting into the bottom of the instruction card.
		if (!(this.text.text || '').trim()) {
			this.back.visible = false;
			this.back.scale.set(0, 0, 1);
			this.height = 0;
			this.textHeight = 0;
			this.textWidth = 0;
			return this;
		}
		this.back.visible = true;
		// Until the first real measurement lands, keep the last height rather than collapsing the
		// panel to a stub — a collapsing backdrop wipes the previous line's worth of card.
		const h = (d ? d.height : Math.max(0.04, (this.height || 0) - this.padding * 2)) + this.padding * 2;
		const w = this.width;
		this.textHeight = d ? d.height : 0;
		this.textWidth = d ? d.width : 0;
		this.back.scale.set(w / this.back.geometry.parameters.width, h / this.back.geometry.parameters.height, 1);
		this.back.position.y = -h / 2 + this.padding;
		this.height = h;
		return this;
	}
}

/**
 * A part-name label. The text sits at the group's own origin on purpose: the group is billboarded
 * each frame, and a group rotated about a distant origin would swing its text across the scene.
 * The leader line lives outside this group (in a non-rotating group) for the same reason.
 */
export function makeLabel(fontSize = 0.014, color = 0xffffff) {
	const g = new THREE.Group();
	// Generous maxWidth on purpose: a part name must stay on ONE line. With the label font at
	// 0.022 m and a 0.16 m wrap, "Right atrium" broke into three stacked lines and read as a blob
	// of text over the heart. Angular spacing (spreadAngles) handles collisions instead.
	const text = makeText({ fontSize, maxWidth: 1.2, anchorX: 'center', anchorY: 'middle', align: 'center', color });
	g.add(text);
	g.userData.text = text;
	return g;
}

export function makeLeaderLine() {
	return new THREE.Line(
		new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3()]),
		new THREE.LineBasicMaterial({ color: 0xbfd4e6, transparent: true, opacity: 0.8 }),
	);
}

/** Repoint a leader line in world space: from the part surface out to its label. */
export function updateLeaderLine(line, fromWorld, toWorld) {
	const attr = line.geometry.attributes.position;
	attr.setXYZ(0, fromWorld.x, fromWorld.y, fromWorld.z);
	attr.setXYZ(1, toWorld.x, toWorld.y, toWorld.z);
	attr.needsUpdate = true;
	line.geometry.computeBoundingSphere();
}

/** Raycast mesh for a makeButton (invisible pad, 2× the art by default). */
export function btnHit(btn) {
	return btn?.userData?.hit || btn?.userData?.plate;
}

/**
 * Troika sync() rebuilds glyph materials and drops depth flags. Call after every sync
 * so type paints after (and in front of) a depthTest-off plate.
 */
export function liftText(text, order) {
	if (!text) return;
	text.traverse((o) => {
		o.renderOrder = order;
		const mats = o.material ? (Array.isArray(o.material) ? o.material : [o.material]) : [];
		for (const m of mats) {
			m.depthTest = false;
			m.depthWrite = false;
			m.transparent = true;
			m.needsUpdate = true;
		}
	});
}

export const UI = {
	ink: 0x141820,
	gold: 0xe0a03a,
	goldDim: 0x6a5a38,
	quiz: 0x2c2748,
	panel: 0x12151c,
};

/** 3D button: a plate plus a caption. Returns an Object3D whose userData.onClick we wire up. */
export function makeButton({
	label,
	width = 0.2,
	height = 0.055,
	fontSize = 0.02,
	hitScale = 2,
	fill = UI.ink,
	rim = UI.gold,
}) {
	const g = new THREE.Group();
	const rimMesh = new THREE.Mesh(
		new THREE.PlaneGeometry(width + 0.004, height + 0.004),
		new THREE.MeshBasicMaterial({
			color: rim,
			depthTest: false,
			depthWrite: false,
			transparent: true,
		}),
	);
	rimMesh.position.z = -0.001;
	rimMesh.renderOrder = 27;
	const plate = new THREE.Mesh(
		new THREE.PlaneGeometry(width, height),
		new THREE.MeshBasicMaterial({
			color: fill,
			transparent: true,
			opacity: 0.94,
			depthTest: false,
			depthWrite: false,
		}),
	);
	const caption = makeText({ fontSize, maxWidth: width, anchorX: 'center', anchorY: 'middle', align: 'center' });
	caption.text = label;
	const hit = new THREE.Mesh(
		new THREE.PlaneGeometry(width * hitScale, height * hitScale),
		new THREE.MeshBasicMaterial({ visible: false, depthTest: false, depthWrite: false }),
	);
	plate.renderOrder = 28;
	hit.renderOrder = 40;
	g.add(rimMesh, plate, caption, hit);
	// Millimetres in front of the plate, and a higher renderOrder: HUD plates use
	// depthTest false, so a caption at the default order 0 is painted then covered.
	caption.position.z = 0.012;
	liftText(caption, 32);
	caption.sync(() => liftText(caption, 32));
	g.userData.plate = plate;
	g.userData.rim = rimMesh;
	g.userData.caption = caption;
	g.userData.hit = hit;
	return g;
}

/** Change a makeButton caption in place (Mute / Unmute / Sound on). */
export function setButtonLabel(btn, label) {
	const cap = btn?.userData?.caption;
	if (!cap) return btn;
	cap.text = label;
	cap.sync(() => liftText(cap, cap.renderOrder || 32));
	return btn;
}

function uiMat(color) {
	return new THREE.MeshBasicMaterial({
		color,
		depthTest: false,
		depthWrite: false,
		transparent: true,
		side: THREE.DoubleSide,
	});
}

/** Circular gold-rim disc with a mesh icon. Hit pad is 2× diameter. */
export function makeIconButton({ diameter = 0.056, hitScale = 2, fill = UI.ink, rim = UI.gold, icon = null }) {
	const g = new THREE.Group();
	const r = diameter / 2;
	const plate = new THREE.Mesh(new THREE.CircleGeometry(r * 0.9, 40), uiMat(fill));
	const ring = new THREE.Mesh(new THREE.RingGeometry(r * 0.9, r, 40), uiMat(rim));
	ring.position.z = 0.001;
	plate.renderOrder = 28;
	ring.renderOrder = 29;
	const hit = new THREE.Mesh(
		new THREE.CircleGeometry(r * hitScale, 24),
		new THREE.MeshBasicMaterial({ visible: false, depthTest: false, depthWrite: false }),
	);
	hit.renderOrder = 40;
	g.add(plate, ring, hit);
	if (icon) {
		icon.position.z = 0.012;
		icon.traverse((o) => {
			o.renderOrder = 32;
			if (o.material) {
				o.material.depthTest = false;
				o.material.depthWrite = false;
			}
		});
		g.add(icon);
	}
	g.userData.plate = plate;
	g.userData.rim = ring;
	g.userData.hit = hit;
	g.userData.caption = null;
	return g;
}

export function iconHome() {
	const g = new THREE.Group();
	const m = uiMat(UI.gold);
	const body = new THREE.Mesh(new THREE.PlaneGeometry(0.016, 0.012), m);
	body.position.y = -0.004;
	const roof = new THREE.Mesh(new THREE.CircleGeometry(0.013, 3), m);
	roof.rotation.z = Math.PI / 2;
	roof.position.y = 0.007;
	g.add(body, roof);
	return g;
}

/** dir −1 = back (<), +1 = next (>). Sign is flipped vs rotation math so the pixels match. */
export function iconChevron(dir = 1) {
	dir = -dir;
	const g = new THREE.Group();
	const m = uiMat(UI.gold);
	const a = new THREE.Mesh(new THREE.PlaneGeometry(0.018, 0.0032), m);
	const b = new THREE.Mesh(new THREE.PlaneGeometry(0.018, 0.0032), m);
	a.rotation.z = (dir * Math.PI) / 4;
	b.rotation.z = (dir * -Math.PI) / 4;
	a.position.set(dir * -0.002, 0.0055, 0);
	b.position.set(dir * -0.002, -0.0055, 0);
	g.add(a, b);
	return g;
}

export function iconPlay() {
	const tri = new THREE.Mesh(new THREE.CircleGeometry(0.011, 3), uiMat(UI.gold));
	tri.rotation.z = 0;
	return tri;
}

/** Globe + play: 360 clip, not the lecture plate. */
export function icon360() {
	const g = new THREE.Group();
	const m = uiMat(UI.gold);
	g.add(new THREE.Mesh(new THREE.RingGeometry(0.007, 0.012, 28), m));
	const mer = new THREE.Mesh(new THREE.RingGeometry(0.007, 0.011, 20, 1, 0, Math.PI), m);
	mer.rotation.y = Math.PI / 2;
	g.add(mer);
	const tri = new THREE.Mesh(new THREE.CircleGeometry(0.0045, 3), m);
	tri.position.z = 0.001;
	g.add(tri);
	return g;
}

export function iconPass() {
	const g = new THREE.Group();
	const m = uiMat(UI.gold);
	const a = new THREE.Mesh(new THREE.RingGeometry(0.006, 0.011, 24), m);
	const b = new THREE.Mesh(new THREE.RingGeometry(0.006, 0.011, 24), m);
	a.position.x = -0.005;
	b.position.x = 0.005;
	g.add(a, b);
	return g;
}

/** Circular arrow. Home is the house; this is start-over. */
export function iconRestart() {
	const g = new THREE.Group();
	const m = uiMat(UI.gold);
	const arc = new THREE.Mesh(new THREE.RingGeometry(0.007, 0.011, 28, 1, 0.55, Math.PI * 1.55), m);
	const tip = new THREE.Mesh(new THREE.CircleGeometry(0.0055, 3), m);
	tip.rotation.z = -0.55;
	tip.position.set(0.008, 0.007, 0);
	g.add(arc, tip);
	return g;
}
