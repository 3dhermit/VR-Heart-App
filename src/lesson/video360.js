/**
 * Equirect 360 clip on an inward sphere. The student stands inside it; the heart is hidden.
 *
 * Source is a local mp4 (Quest Browser will not put a YouTube iframe in immersive XR).
 * stereo: 'mono' | 'tb' | 'sbs' — per-eye UV split when the file is packed 3D.
 */
import * as THREE from 'three';
import { btnHit, makeButton } from './text.js';

export class Video360 {
	constructor({ parent, videos = {}, id = 'vr-car-360' }) {
		this.videos = videos;
		this.id = id;
		this.isOpen = false;
		this.el = null;
		this.texture = null;
		this.mesh = null;
		this.group = new THREE.Group();
		this.group.visible = false;
		this.group.name = 'video360';
		parent.add(this.group);
		this.group.position.set(0, 1.45, 0);
		this.closeBtn = makeButton({ label: 'Close', width: 0.1, height: 0.036, fontSize: 0.013 });
		this.closeBtn.position.set(0, -0.24, -0.72);
		this.group.add(this.closeBtn);
	}

	pickClose(ray) {
		if (!this.isOpen) return null;
		const hit = ray.intersectObject(btnHit(this.closeBtn), false)[0];
		return hit ? { distance: hit.distance } : null;
	}

	clip() {
		return this.videos[this.id] || null;
	}

	ensure() {
		if (this.mesh) return true;
		const clip = this.clip();
		if (!clip?.src) return false;
		const el = document.createElement('video');
		el.playsInline = true;
		el.setAttribute('playsinline', '');
		el.crossOrigin = 'anonymous';
		el.preload = 'auto';
		el.src = clip.src;
		el.loop = !!clip.loop;
		el.muted = false;
		this.el = el;
		const tex = new THREE.VideoTexture(el);
		tex.colorSpace = THREE.SRGBColorSpace;
		this.texture = tex;
		const geo = new THREE.SphereGeometry(20, 64, 32);
		geo.scale(-1, 1, 1);
		const mat = new THREE.MeshBasicMaterial({ map: tex, depthWrite: false });
		this.mesh = new THREE.Mesh(geo, mat);
		this.mesh.renderOrder = -10;
		this.mesh.frustumCulled = false;
		this.mesh.raycast = () => {};
		this.group.add(this.mesh);
		this.mesh.onBeforeRender = (renderer, _scene, camera) => {
			this.applyEye(renderer, camera);
		};
		el.addEventListener('ended', () => {
			if (this.onEnded) this.onEnded();
		});
		return true;
	}

	applyEye(renderer, camera) {
		const map = this.texture;
		if (!map) return;
		const mode = this.clip()?.stereo || 'mono';
		if (mode === 'mono') {
			map.repeat.set(1, 1);
			map.offset.set(0, 0);
			return;
		}
		const cams = renderer.xr.isPresenting ? renderer.xr.getCamera().cameras : [];
		const isRight = cams.length > 1 && camera === cams[1];
		if (mode === 'tb') {
			map.repeat.set(1, 0.5);
			map.offset.set(0, isRight ? 0 : 0.5);
		} else if (mode === 'sbs') {
			map.repeat.set(0.5, 1);
			map.offset.set(isRight ? 0.5 : 0, 0);
		}
	}

	open() {
		if (this.isOpen) return true;
		if (!this.ensure()) return false;
		this.group.visible = true;
		this.isOpen = true;
		this.el.currentTime = 0;
		const p = this.el.play();
		if (p && p.catch) p.catch(() => {});
		return true;
	}

	close() {
		if (!this.isOpen) return false;
		this.isOpen = false;
		this.group.visible = false;
		if (this.el) {
			this.el.pause();
			this.el.currentTime = 0;
		}
		return true;
	}
}
