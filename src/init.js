/**
 * Copyright (c) Meta Platforms, Inc. and affiliates.
 *
 * This source code is licensed under the MIT license found in the
 * LICENSE file in the root directory of this source tree.
 */

import * as THREE from 'three';

import { XRDevice, metaQuest3 } from 'iwer';

import { DevUI } from '@iwer/devui';
import { GamepadWrapper } from 'gamepad-wrapper';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';

export async function init(setupScene = () => {}, onFrame = () => {}) {
	// iwer setup
	let nativeWebXRSupport = false;
	if (navigator.xr) {
		nativeWebXRSupport = await navigator.xr.isSessionSupported('immersive-vr');
	}
	if (!nativeWebXRSupport) {
		const xrDevice = new XRDevice(metaQuest3);
		xrDevice.installRuntime();
		xrDevice.fovy = (75 / 180) * Math.PI;
		xrDevice.ipd = 0;
		window.xrdevice = xrDevice;
		xrDevice.controllers.right.position.set(0.15649, 1.43474, -0.38368);
		xrDevice.controllers.right.quaternion.set(
			0.14766305685043335,
			0.02471366710960865,
			-0.0037767395842820406,
			0.9887216687202454,
		);
		xrDevice.controllers.left.position.set(-0.15649, 1.43474, -0.38368);
		xrDevice.controllers.left.quaternion.set(
			0.14766305685043335,
			0.02471366710960865,
			-0.0037767395842820406,
			0.9887216687202454,
		);
		new DevUI(xrDevice);
	}

	const container = document.createElement('div');
	document.body.appendChild(container);

	const scene = new THREE.Scene();
	scene.background = null;

	const camera = new THREE.PerspectiveCamera(
		50,
		window.innerWidth / window.innerHeight,
		0.1,
		100,
	);
	camera.position.set(0, 1.6, 3);

	const controls = new OrbitControls(camera, container);
	controls.target.set(0, 1.6, 0);
	controls.update();

	const renderer = new THREE.WebGLRenderer({ antialias: true, alpha: true });
	renderer.setPixelRatio(window.devicePixelRatio);
	renderer.setSize(window.innerWidth, window.innerHeight);
	renderer.setClearColor(0x000000, 0);
	renderer.xr.enabled = true;
	renderer.xr.setReferenceSpaceType('local-floor');
	container.appendChild(renderer.domElement);

	const environment = new RoomEnvironment(renderer);
	const pmremGenerator = new THREE.PMREMGenerator(renderer);
	scene.environment = pmremGenerator.fromScene(environment).texture;

	const player = new THREE.Group();
	scene.add(player);
	player.add(camera);
	const stage = new THREE.Group();
	stage.name = 'stage';
	player.add(stage);

	const controllerModelFactory = new XRControllerModelFactory();
	const controllers = {
		left: null,
		right: null,
	};
	for (let i = 0; i < 2; i++) {
		const raySpace = renderer.xr.getController(i);
		const gripSpace = renderer.xr.getControllerGrip(i);
		const mesh = controllerModelFactory.createControllerModel(gripSpace);
		gripSpace.add(mesh);
		// F3: a visible ray pointer for each controller. The line is a unit segment along
		// -Z that Lesson.updatePointers rescales to the hit distance every frame, so the
		// student sees exactly where the trigger will land instead of guessing. Both
		// children are made unpickable so they can never intercept an aim ray.
		const rayLine = new THREE.Line(
			new THREE.BufferGeometry().setFromPoints([new THREE.Vector3(), new THREE.Vector3(0, 0, -1)]),
			new THREE.LineBasicMaterial({ color: 0x9fc2e0, transparent: true, opacity: 0.55 }),
		);
		rayLine.raycast = () => {};
		rayLine.scale.z = 3;
		const cursor = new THREE.Mesh(
			new THREE.SphereGeometry(0.008, 12, 10),
			new THREE.MeshBasicMaterial({ color: 0x9fc2e0 }),
		);
		cursor.raycast = () => {};
		cursor.position.z = -3;
		raySpace.add(rayLine, cursor);
		player.add(raySpace, gripSpace);
		raySpace.visible = false;
		gripSpace.visible = false;
		gripSpace.addEventListener('connected', (e) => {
			raySpace.visible = true;
			gripSpace.visible = true;
			const handedness = e.data.handedness;
			controllers[handedness] = {
				raySpace,
				gripSpace,
				mesh,
				gamepad: new GamepadWrapper(e.data.gamepad),
				rayLine,
				cursor,
			};
		});
		gripSpace.addEventListener('disconnected', (e) => {
			raySpace.visible = false;
			gripSpace.visible = false;
			const handedness = e.data.handedness;
			controllers[handedness] = null;
		});
	}

	function onWindowResize() {
		camera.aspect = window.innerWidth / window.innerHeight;
		camera.updateProjectionMatrix();

		renderer.setSize(window.innerWidth, window.innerHeight);
	}

	window.addEventListener('resize', onWindowResize);

	const globals = {
		scene,
		camera,
		renderer,
		player,
		stage,
		controllers,
		controls,
	};

	const sky = await loadSky(scene);
	globals.sky = sky;
	setupScene(globals);

	const clock = new THREE.Clock();
	function animate() {
		const delta = clock.getDelta();
		const time = clock.getElapsedTime();
		Object.values(controllers).forEach((controller) => {
			if (controller?.gamepad) {
				controller.gamepad.update();
			}
		});
		onFrame(delta, time, globals);
		renderer.render(scene, camera);
	}

	renderer.setAnimationLoop(animate);

	document.body.appendChild(makeXRButton(renderer));
}

/** Dark space dome + sparse stars (Awake Heart-style). Hide the group for Quest passthrough. */
function loadSky(scene) {
	const sky = new THREE.Group();
	sky.name = 'envSky';

	const R = 50;
	const geo = new THREE.SphereGeometry(R, 32, 20);
	const pos = geo.attributes.position;
	const col = new Float32Array(pos.count * 3);
	const zenith = new THREE.Color(0x04060e);
	const horizon = new THREE.Color(0x0c1830);
	const nadir = new THREE.Color(0x020308);
	const tmp = new THREE.Color();
	for (let i = 0; i < pos.count; i++) {
		const y = pos.getY(i) / R;
		if (y >= 0) tmp.lerpColors(horizon, zenith, y);
		else tmp.lerpColors(horizon, nadir, -y);
		col[i * 3] = tmp.r;
		col[i * 3 + 1] = tmp.g;
		col[i * 3 + 2] = tmp.b;
	}
	geo.setAttribute('color', new THREE.BufferAttribute(col, 3));
	const dome = new THREE.Mesh(
		geo,
		new THREE.MeshBasicMaterial({
			side: THREE.BackSide,
			vertexColors: true,
			depthWrite: false,
			fog: false,
		}),
	);
	dome.renderOrder = -2;
	dome.raycast = () => {};
	sky.add(dome);

	const n = 700;
	let seed = 1729;
	const rnd = () => {
		seed = (seed * 16807) % 2147483647;
		return (seed - 1) / 2147483646;
	};
	const starPos = new Float32Array(n * 3);
	const starCol = new Float32Array(n * 3);
	for (let i = 0; i < n; i++) {
		const u = rnd();
		const v = rnd();
		const theta = 2 * Math.PI * u;
		const phi = Math.acos(2 * v - 1);
		const r = 46;
		starPos[i * 3] = r * Math.sin(phi) * Math.cos(theta);
		starPos[i * 3 + 1] = r * Math.cos(phi);
		starPos[i * 3 + 2] = r * Math.sin(phi) * Math.sin(theta);
		const b = 0.45 + rnd() * 0.55;
		starCol[i * 3] = 0.72 * b;
		starCol[i * 3 + 1] = 0.78 * b;
		starCol[i * 3 + 2] = 0.92 * b;
	}
	const starGeo = new THREE.BufferGeometry();
	starGeo.setAttribute('position', new THREE.BufferAttribute(starPos, 3));
	starGeo.setAttribute('color', new THREE.BufferAttribute(starCol, 3));
	const stars = new THREE.Points(
		starGeo,
		new THREE.PointsMaterial({
			size: 0.12,
			sizeAttenuation: true,
			vertexColors: true,
			transparent: true,
			opacity: 0.9,
			depthWrite: false,
		}),
	);
	stars.renderOrder = -1;
	stars.raycast = () => {};
	sky.add(stars);

	scene.add(sky);
	return sky;
}

/**
 * ENTER XR: prefer immersive-ar on Quest so passthrough is available; fall back to VR.
 * https://threejs.org/docs/WebXRManager.html
 */
function makeXRButton(renderer) {
	const btn = document.createElement('button');
	Object.assign(btn.style, {
		position: 'absolute',
		left: 'calc(50% - 75px)',
		bottom: '20px',
		width: '150px',
		padding: '12px',
		border: '1px solid #fff',
		borderRadius: '4px',
		background: 'rgba(0,0,0,0.5)',
		color: '#fff',
		font: 'bold 13px sans-serif',
		cursor: 'pointer',
		zIndex: '999',
	});
	btn.textContent = 'ENTER VR';
	const sync = () => {
		btn.textContent = renderer.xr.isPresenting ? 'EXIT XR' : 'ENTER VR';
	};
	btn.addEventListener('click', async () => {
		if (renderer.xr.getSession()) {
			renderer.xr.getSession().end();
			return;
		}
		if (!navigator.xr) return;
		let mode = 'immersive-vr';
		try {
			if (await navigator.xr.isSessionSupported('immersive-ar')) mode = 'immersive-ar';
		} catch {
			/* desktop / emulator */
		}
		const session = await navigator.xr.requestSession(mode, {
			optionalFeatures: ['local-floor', 'bounded-floor'],
		});
		await renderer.xr.setSession(session);
	});
	renderer.xr.addEventListener('sessionstart', sync);
	renderer.xr.addEventListener('sessionend', sync);
	return btn;
}
