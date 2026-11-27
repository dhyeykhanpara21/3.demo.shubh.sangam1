import * as THREE from 'three';
import { XRControllerModelFactory } from 'three/addons/webxr/XRControllerModelFactory.js';
import { StereoEffect } from 'three/addons/effects/StereoEffect.js';
import { VR_TELEPORT_SPOTS } from './presets.js';

export class VRManager {
  constructor({ scene, camera, renderer, controls, cameraRig, getModelRoot, onModeChange }) {
    this.scene = scene;
    this.camera = camera;
    this.renderer = renderer;
    this.controls = controls;
    this.cameraRig = cameraRig;
    this.getModelRoot = getModelRoot;
    this.onModeChange = onModeChange;

    this.renderer.xr.enabled = true;
    this.renderer.xr.setReferenceSpaceType('local-floor');

    this.stereoEffect = new StereoEffect(renderer);
    this.stereoEffect.setEyeSeparation(0.064);

    // VR Preview modes outside WebXR hardware ('none' | 'vr360' | 'vrStereo' | 'webxr')
    this.vrMode = 'none';
    this.eyeHeight = 1.52;
    this.yaw = 0;
    this.pitch = 0;
    this.isDragging = false;
    this.lastPointer = { x: 0, y: 0 };
    this.gyroEnabled = false;
    this.savedDesktopState = null;
    this.snapTurnCooldown = 0;

    this.teleportPadsGroup = new THREE.Group();
    this.teleportPadsGroup.name = 'VRTeleportPads';
    this.teleportPads = [];
    this.scene.add(this.teleportPadsGroup);

    this.reticle = this._createTeleportReticle();
    this.reticle.visible = false;
    this.scene.add(this.reticle);

    this.raycaster = new THREE.Raycaster();
    this.tempMatrix = new THREE.Matrix4();
    this.controllers = [];
    this.controllerGrips = [];

    this._buildTeleportPads();
    this._setupWebXRControllers();
    this._setupWebXRLifecycle();
    this._setupDesktopLookListeners();
  }

  _createTeleportReticle() {
    const group = new THREE.Group();
    const ringGeo = new THREE.RingGeometry(0.18, 0.25, 32);
    ringGeo.rotateX(-Math.PI / 2);
    const ringMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      side: THREE.DoubleSide,
      transparent: true,
      opacity: 0.9
    });
    group.add(new THREE.Mesh(ringGeo, ringMat));

    const discGeo = new THREE.CircleGeometry(0.15, 24);
    discGeo.rotateX(-Math.PI / 2);
    const discMat = new THREE.MeshBasicMaterial({
      color: 0x38bdf8,
      transparent: true,
      opacity: 0.3
    });
    group.add(new THREE.Mesh(discGeo, discMat));
    return group;
  }

  _buildTeleportPads() {
    for (const spot of VR_TELEPORT_SPOTS) {
      const padGroup = new THREE.Group();
      padGroup.position.set(spot.x, 0.06, spot.z);

      const outerGeo = new THREE.RingGeometry(0.22, 0.29, 32);
      outerGeo.rotateX(-Math.PI / 2);
      const outerMat = new THREE.MeshBasicMaterial({
        color: 0xd49b4b,
        side: THREE.DoubleSide,
        transparent: true,
        opacity: 0.9
      });
      const outer = new THREE.Mesh(outerGeo, outerMat);
      padGroup.add(outer);

      const hitGeo = new THREE.CylinderGeometry(0.30, 0.30, 0.08, 24);
      const hitMat = new THREE.MeshBasicMaterial({
        color: 0xd49b4b,
        transparent: true,
        opacity: 0.22
      });
      const hitMesh = new THREE.Mesh(hitGeo, hitMat);
      hitMesh.userData.teleportSpot = spot;
      padGroup.add(hitMesh);
      this.teleportPads.push(hitMesh);

      const badge = this._createPadBadge(spot.label);
      badge.position.set(0, 0.42, 0);
      padGroup.add(badge);

      this.teleportPadsGroup.add(padGroup);
    }
    this.teleportPadsGroup.visible = false;
  }

  _createPadBadge(text) {
    const canvas = document.createElement('canvas');
    canvas.width = 256;
    canvas.height = 72;
    const ctx = canvas.getContext('2d');
    ctx.fillStyle = 'rgba(15, 23, 42, 0.85)';
    ctx.beginPath();
    ctx.roundRect(8, 8, 240, 56, 16);
    ctx.fill();
    ctx.strokeStyle = '#d49b4b';
    ctx.lineWidth = 3;
    ctx.stroke();

    ctx.fillStyle = '#f8fafc';
    ctx.font = 'bold 26px -apple-system, BlinkMacSystemFont, "Segoe UI", sans-serif';
    ctx.textAlign = 'center';
    ctx.textBaseline = 'middle';
    ctx.fillText(text, 128, 36);

    const tex = new THREE.CanvasTexture(canvas);
    tex.colorSpace = THREE.SRGBColorSpace;
    const sprite = new THREE.Sprite(
      new THREE.SpriteMaterial({ map: tex, transparent: true, depthTest: false })
    );
    sprite.scale.set(0.75, 0.22, 1);
    return sprite;
  }

  _setupWebXRControllers() {
    const controllerModelFactory = new XRControllerModelFactory();

    for (let i = 0; i < 2; i++) {
      const controller = this.renderer.xr.getController(i);
      const lineGeo = new THREE.BufferGeometry().setFromPoints([
        new THREE.Vector3(0, 0, 0),
        new THREE.Vector3(0, 0, -5)
      ]);
      const lineMat = new THREE.LineBasicMaterial({ color: 0x38bdf8, transparent: true, opacity: 0.85 });
      const line = new THREE.Line(lineGeo, lineMat);
      line.name = 'vrLaser';
      line.scale.z = 5;
      controller.add(line);

      controller.addEventListener('selectstart', () => {
        controller.userData.isSelecting = true;
      });
      controller.addEventListener('selectend', () => {
        controller.userData.isSelecting = false;
        this._handleControllerSelect(controller);
      });

      this.cameraRig.add(controller);
      this.controllers.push(controller);

      const grip = this.renderer.xr.getControllerGrip(i);
      grip.add(controllerModelFactory.createControllerModel(grip));
      this.cameraRig.add(grip);
      this.controllerGrips.push(grip);
    }
  }

  _setupWebXRLifecycle() {
    this.renderer.xr.addEventListener('sessionstart', () => {
      this._saveDesktopState();
      this.vrMode = 'webxr';
      this.controls.enabled = false;
      this.teleportPadsGroup.visible = true;
      this.teleportToSpot(VR_TELEPORT_SPOTS[0]);
      this.onModeChange?.('webxr');
    });

    this.renderer.xr.addEventListener('sessionend', () => {
      this.vrMode = 'none';
      this.teleportPadsGroup.visible = false;
      this.reticle.visible = false;
      this.cameraRig.position.set(0, 0, 0);
      this.cameraRig.rotation.set(0, 0, 0);
      this._restoreDesktopState();
      this.controls.enabled = true;
      this.onModeChange?.('none');
    });
  }

  _saveDesktopState() {
    if (this.savedDesktopState) return;
    this.savedDesktopState = {
      pos: this.camera.position.clone(),
      quat: this.camera.quaternion.clone(),
      target: this.controls.target.clone(),
      fov: this.camera.fov
    };
  }

  _restoreDesktopState() {
    if (!this.savedDesktopState) return;
    this.camera.position.copy(this.savedDesktopState.pos);
    this.camera.quaternion.copy(this.savedDesktopState.quat);
    this.camera.fov = this.savedDesktopState.fov;
    this.camera.updateProjectionMatrix();
    this.controls.target.copy(this.savedDesktopState.target);
    this.controls.update();
    this.savedDesktopState = null;
  }

  _setupDesktopLookListeners() {
    const dom = this.renderer.domElement;

    dom.addEventListener('pointerdown', (e) => {
      if (this.vrMode !== 'vr360' && this.vrMode !== 'vrStereo') return;
      this.isDragging = true;
      this.lastPointer = { x: e.clientX, y: e.clientY };
      this.pointerDownPos = { x: e.clientX, y: e.clientY };
    });

    window.addEventListener('pointermove', (e) => {
      if (!this.isDragging) return;
      if (this.vrMode !== 'vr360' && this.vrMode !== 'vrStereo') return;
      const dx = e.clientX - this.lastPointer.x;
      const dy = e.clientY - this.lastPointer.y;
      this.lastPointer = { x: e.clientX, y: e.clientY };
      this.yaw += dx * 0.0038;
      this.pitch = THREE.MathUtils.clamp(this.pitch + dy * 0.0038, -Math.PI / 2.2, Math.PI / 2.2);
    });

    window.addEventListener('pointerup', (e) => {
      if (!this.isDragging) return;
      this.isDragging = false;
      if (this.vrMode !== 'vr360' && this.vrMode !== 'vrStereo') return;

      // Click (not drag) -> check if user clicked a 3D teleport pad
      const dist = Math.hypot(e.clientX - this.pointerDownPos.x, e.clientY - this.pointerDownPos.y);
      if (dist < 6) {
        const rect = dom.getBoundingClientRect();
        const mouse = new THREE.Vector2(
          ((e.clientX - rect.left) / rect.width) * 2 - 1,
          -((e.clientY - rect.top) / rect.height) * 2 + 1
        );
        this.raycaster.setFromCamera(mouse, this.camera);
        const hits = this.raycaster.intersectObjects(this.teleportPads, false);
        if (hits.length > 0 && hits[0].object.userData.teleportSpot) {
          this.teleportToSpot(hits[0].object.userData.teleportSpot);
        }
      }
    });

    window.addEventListener('deviceorientation', (e) => {
      if (!this.gyroEnabled || (this.vrMode !== 'vr360' && this.vrMode !== 'vrStereo')) return;
      if (e.alpha == null || e.beta == null) return;
      const alphaRad = THREE.MathUtils.degToRad(e.alpha);
      const betaRad = THREE.MathUtils.degToRad(e.beta - 90);
      this.yaw = alphaRad;
      this.pitch = THREE.MathUtils.clamp(betaRad, -Math.PI / 2.3, Math.PI / 2.3);
    });
  }

  teleportToSpot(spot) {
    if (!spot) return;
    if (this.vrMode === 'webxr') {
      this.cameraRig.position.set(spot.x, 0, spot.z);
      const dx = spot.lookX - spot.x;
      const dz = spot.lookZ - spot.z;
      this.cameraRig.rotation.set(0, Math.atan2(-dx, -dz), 0);
      return;
    }

    if (this.vrMode === 'vr360' || this.vrMode === 'vrStereo') {
      this.cameraRig.position.set(0, 0, 0);
      this.cameraRig.rotation.set(0, 0, 0);
      this.camera.position.set(spot.x, this.eyeHeight, spot.z);
      const dx = spot.lookX - spot.x;
      const dz = spot.lookZ - spot.z;
      this.yaw = Math.atan2(-dx, -dz);
      this.pitch = -0.04;
    }
  }

  enterPreviewMode(mode, spot = VR_TELEPORT_SPOTS[0]) {
    if (this.renderer.xr.isPresenting) return;
    if (this.vrMode === 'none') {
      this._saveDesktopState();
    }
    this.vrMode = mode; // 'vr360' | 'vrStereo'
    this.controls.enabled = false;
    this.teleportPadsGroup.visible = true;
    this.camera.fov = mode === 'vrStereo' ? 82 : 76;
    this.camera.updateProjectionMatrix();
    this.teleportToSpot(spot);
    this.onModeChange?.(mode);
  }

  exitPreviewMode() {
    if (this.vrMode !== 'vr360' && this.vrMode !== 'vrStereo') return;
    this.vrMode = 'none';
    this.teleportPadsGroup.visible = false;
    this.renderer.setScissorTest(false);
    this.renderer.setViewport(0, 0, window.innerWidth, window.innerHeight);
    this._restoreDesktopState();
    this.controls.enabled = true;
    this.onModeChange?.('none');
  }

  async toggleWebXR() {
    if (this.renderer.xr.isPresenting) {
      const session = this.renderer.xr.getSession();
      await session?.end();
      return { ok: true, state: 'exited' };
    }

    if (!navigator.xr) {
      return { ok: false, reason: 'WebXR is not supported in this browser. Use VR 360° or VR Cardboard mode instead.' };
    }

    const supported = await navigator.xr.isSessionSupported('immersive-vr').catch(() => false);
    if (!supported) {
      return { ok: false, reason: 'No VR headset detected. Switched to VR 360° Preview so you can explore right away.' };
    }

    const session = await navigator.xr.requestSession('immersive-vr', {
      optionalFeatures: ['local-floor', 'bounded-floor', 'hand-tracking']
    });
    await this.renderer.xr.setSession(session);
    return { ok: true, state: 'entered' };
  }

  _handleControllerSelect(controller) {
    const hit = this._raycastController(controller);
    if (!hit) return;
    if (hit.type === 'pad') {
      this.teleportToSpot(hit.spot);
    } else if (hit.type === 'floor') {
      this.cameraRig.position.x = hit.point.x;
      this.cameraRig.position.z = hit.point.z;
    }
  }

  _raycastController(controller) {
    this.tempMatrix.identity().extractRotation(controller.matrixWorld);
    this.raycaster.ray.origin.setFromMatrixPosition(controller.matrixWorld);
    this.raycaster.ray.direction.set(0, 0, -1).applyMatrix4(this.tempMatrix);

    const padHits = this.raycaster.intersectObjects(this.teleportPads, false);
    if (padHits.length > 0 && padHits[0].object.userData.teleportSpot) {
      return { type: 'pad', point: padHits[0].point, spot: padHits[0].object.userData.teleportSpot };
    }

    const root = this.getModelRoot?.();
    if (root) {
      const hits = this.raycaster.intersectObject(root, true);
      for (const h of hits) {
        if (h.point.y >= -0.05 && h.point.y <= 0.25 && h.face?.normal) {
          return { type: 'floor', point: h.point };
        }
      }
    }
    return null;
  }

  update(dt, keysPressed) {
    if (this.vrMode === 'webxr' && this.renderer.xr.isPresenting) {
      let showReticle = false;
      for (const controller of this.controllers) {
        const hit = this._raycastController(controller);
        if (hit) {
          this.reticle.position.set(hit.point.x, hit.point.y + 0.02, hit.point.z);
          showReticle = true;
          break;
        }
      }
      this.reticle.visible = showReticle;

      // Thumbstick locomotion & snap turn
      const session = this.renderer.xr.getSession();
      if (session) {
        this.snapTurnCooldown = Math.max(0, this.snapTurnCooldown - dt);
        for (const source of session.inputSources) {
          const axes = source.gamepad?.axes;
          if (!axes || axes.length < 4) continue;
          const xAxis = axes[2] || 0;
          const yAxis = axes[3] || 0;
          if (source.handedness === 'left' && (Math.abs(xAxis) > 0.15 || Math.abs(yAxis) > 0.15)) {
            const forward = new THREE.Vector3();
            this.camera.getWorldDirection(forward);
            forward.y = 0;
            forward.normalize();
            const right = new THREE.Vector3().crossVectors(forward, new THREE.Vector3(0, 1, 0)).normalize();
            this.cameraRig.position.addScaledVector(forward, -yAxis * 2.2 * dt);
            this.cameraRig.position.addScaledVector(right, xAxis * 2.2 * dt);
          } else if (source.handedness === 'right' && Math.abs(xAxis) > 0.65 && this.snapTurnCooldown <= 0) {
            this.cameraRig.rotation.y -= Math.sign(xAxis) * (Math.PI / 6);
            this.snapTurnCooldown = 0.28;
          }
        }
      }
      return;
    }

    if (this.vrMode === 'vr360' || this.vrMode === 'vrStereo') {
      const euler = new THREE.Euler(this.pitch, this.yaw, 0, 'YXZ');
      this.camera.quaternion.setFromEuler(euler);

      const forward = new THREE.Vector3(0, 0, -1).applyQuaternion(this.camera.quaternion);
      forward.y = 0;
      forward.normalize();
      const right = new THREE.Vector3(1, 0, 0).applyQuaternion(this.camera.quaternion);
      right.y = 0;
      right.normalize();

      const speed = 2.4 * dt;
      if (keysPressed.has('KeyW') || keysPressed.has('ArrowUp')) this.camera.position.addScaledVector(forward, speed);
      if (keysPressed.has('KeyS') || keysPressed.has('ArrowDown')) this.camera.position.addScaledVector(forward, -speed);
      if (keysPressed.has('KeyD') || keysPressed.has('ArrowRight')) this.camera.position.addScaledVector(right, speed);
      if (keysPressed.has('KeyA') || keysPressed.has('ArrowLeft')) this.camera.position.addScaledVector(right, -speed);
      this.camera.position.y = this.eyeHeight;
    }
  }

  render() {
    if (this.vrMode === 'vrStereo' && !this.renderer.xr.isPresenting) {
      this.stereoEffect.render(this.scene, this.camera);
    } else {
      this.renderer.render(this.scene, this.camera);
    }
  }

  setSize(width, height) {
    this.stereoEffect.setSize(width, height);
  }
}
