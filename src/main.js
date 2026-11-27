import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

import { ROOM_PRESETS, VR_TELEPORT_SPOTS } from './presets.js';
import { createLightingRig } from './lighting.js';
import { createRoomLabels } from './labels.js';
import { VRManager } from './vrManager.js';

const canvas = document.getElementById('viewport');
const renderer = new THREE.WebGLRenderer({
  canvas,
  antialias: true,
  powerPreference: 'high-performance',
  preserveDrawingBuffer: true
});
renderer.setPixelRatio(Math.min(window.devicePixelRatio, 2));
renderer.setSize(window.innerWidth, window.innerHeight);
renderer.toneMapping = THREE.ACESFilmicToneMapping;
renderer.toneMappingExposure = 1.08;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.localClippingEnabled = true;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.42;

const camera = new THREE.PerspectiveCamera(58, window.innerWidth / window.innerHeight, 0.06, 100);
const cameraRig = new THREE.Group();
cameraRig.name = 'CameraRig';
cameraRig.add(camera);
scene.add(cameraRig);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.maxDistance = 36;
controls.minDistance = 0.35;

const lighting = createLightingRig(scene, renderer);
const roomLabels = createRoomLabels();
scene.add(roomLabels);

// Section Cutaway Plane (3.2m = full height / unclipped)
const cutawayPlane = new THREE.Plane(new THREE.Vector3(0, -1, 0), 10);

const CEILING_NODE_NAMES = new Set([
  'Component_577376',
  'Component_594427',
  'Component_9384891',
  'Component_13835498'
]);
const DOOR_NODE_NAMES = new Set(['DOOR', 'T DOOR']);
const POSTER_NODE_NAMES = new Set([
  'Component_10746641',
  'Component_1340095',
  'Component_12139330',
  'Component_11845731'
]);

/**
 * Corrects inverted UV coordinates on wall posters (vertical flip) and TV screens (180° rotation)
 * so all artwork and screens appear upright and unmirrored.
 */
function flipGeometryUVs(geometry, flipU, flipV) {
  const uv = geometry?.attributes?.uv;
  if (!uv) return;
  let minU = Infinity;
  let maxU = -Infinity;
  let minV = Infinity;
  let maxV = -Infinity;
  for (let i = 0; i < uv.count; i++) {
    const u = uv.getX(i);
    const v = uv.getY(i);
    if (u < minU) minU = u;
    if (u > maxU) maxU = u;
    if (v < minV) minV = v;
    if (v > maxV) maxV = v;
  }
  const sumU = minU + maxU;
  const sumV = minV + maxV;
  for (let i = 0; i < uv.count; i++) {
    if (flipU) uv.setX(i, sumU - uv.getX(i));
    if (flipV) uv.setY(i, sumV - uv.getY(i));
  }
  uv.needsUpdate = true;
}

const interactive = {
  modelRoot: null,
  ceilingNodes: [],
  fanPivots: [],
  doorPivots: []
};

// State
let activePreset = 'living';
let fanOn = true;
let ceilingShown = true;
let doorsOpen = false;
let labelsShown = false;
let autoRotate = false;
let walkMode = false;
let autoTour = false;
let tourIndex = 0;
let tourTimer = 0;
let transition = null;
const keysPressed = new Set();
const walkEuler = new THREE.Euler(0, 0, 0, 'YXZ');

const TOUR_SEQUENCE = ['living', 'dining', 'kitchen', 'bedroom1', 'bedroom2', 'bedroom3', 'balcony', 'dollhouse'];

// Toast Notification Helper
let toastTimeout = null;
function showToast(msg, duration = 3200) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('visible');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => el.classList.remove('visible'), duration);
}

// VR Manager (WebXR + VR 360° + VR Cardboard Stereo)
const vrManager = new VRManager({
  scene,
  camera,
  renderer,
  controls,
  cameraRig,
  getModelRoot: () => interactive.modelRoot,
  onModeChange: (mode) => {
    const isPreviewVR = mode === 'vr360' || mode === 'vrStereo';
    document.getElementById('btnVR360').classList.toggle('active', mode === 'vr360');
    document.getElementById('btnVRStereo').classList.toggle('active', mode === 'vrStereo');
    document.getElementById('btnWebXR').classList.toggle('active', mode === 'webxr');
    document.getElementById('vrBar').classList.toggle('visible', isPreviewVR);

    if (mode !== 'none') {
      walkMode = false;
      autoTour = false;
      document.getElementById('btnWalk').classList.remove('active');
      document.getElementById('btnTour').classList.remove('active');
      setCeilingVisibility(true);
    }

    const hintMap = {
      none: 'Drag to orbit · Scroll to zoom · Right-drag to pan',
      vr360: 'VR 360°: Drag to look around · WASD to walk · Click gold pads to teleport',
      vrStereo: 'VR Split (Cardboard): Side-by-side stereo · Drag/Gyro to look · Click pads to teleport',
      webxr: 'WebXR Active: Point controller at floor or room pads and pull trigger to teleport'
    };
    document.getElementById('modeHint').textContent = hintMap[mode] || hintMap.none;
  }
});

function wrapInPivot(obj, worldPivotPos) {
  const parent = obj.parent;
  if (!parent) return null;
  const pivot = new THREE.Group();
  pivot.name = `${obj.name || 'Node'}_Pivot`;
  parent.add(pivot);
  pivot.position.copy(parent.worldToLocal(worldPivotPos.clone()));
  pivot.updateMatrixWorld(true);
  pivot.attach(obj);
  return pivot;
}

function setCeilingVisibility(visible) {
  ceilingShown = visible;
  for (const node of interactive.ceilingNodes) {
    node.visible = visible;
  }
  const btn = document.getElementById('btnCeiling');
  btn.classList.toggle('active', visible);
  btn.textContent = `Ceiling: ${visible ? 'On' : 'Off'}`;
}

function updateActiveRoomHighlight(id) {
  document.querySelectorAll('#cameraBar button').forEach((b) => {
    b.classList.toggle('active', b.dataset.preset === id);
  });
  document.querySelectorAll('.room-card').forEach((c) => {
    c.classList.toggle('active', c.dataset.preset === id);
  });
  const preset = ROOM_PRESETS[id];
  const mobileLabel = document.getElementById('mobileActiveViewLabel');
  if (preset && mobileLabel) {
    mobileLabel.textContent = `Views: ${preset.label}`;
  }
}

function setMobileViewsOpen(open) {
  const bar = document.getElementById('cameraBar');
  const btn = document.getElementById('btnMobileViews');
  if (!bar || !btn) return;
  bar.classList.toggle('mobile-open', open);
  btn.setAttribute('aria-expanded', String(open));
}

function setMobileMenuOpen(open) {
  const actions = document.getElementById('topActions');
  const btn = document.getElementById('btnMobileMenu');
  if (!actions || !btn) return;
  actions.classList.toggle('mobile-open', open);
  btn.setAttribute('aria-expanded', String(open));
}

const isMobileViewport = () => window.innerWidth <= 920;

function applyPreset(name, { snap = false } = {}) {
  const p = ROOM_PRESETS[name];
  if (!p) return;
  activePreset = name;

  // If in VR Preview / WebXR, teleport to that room instead of switching out of VR
  if (vrManager.vrMode !== 'none') {
    const spot = VR_TELEPORT_SPOTS.find((s) => s.id === name) || {
      id: name,
      label: p.shortName,
      x: p.vrSpot[0],
      z: p.vrSpot[2],
      lookX: p.target[0],
      lookZ: p.target[2]
    };
    vrManager.teleportToSpot(spot);
    updateActiveRoomHighlight(name);
    return;
  }

  walkMode = false;
  controls.enabled = true;
  if (document.pointerLockElement === renderer.domElement) {
    document.exitPointerLock?.();
  }
  document.getElementById('btnWalk').classList.remove('active');
  document.getElementById('modeHint').textContent = 'Drag to orbit · Scroll to zoom · Right-drag to pan';

  setCeilingVisibility(p.ceiling);
  camera.fov = p.fov || 58;
  camera.updateProjectionMatrix();

  if (snap) {
    transition = null;
    camera.position.set(...p.pos);
    controls.target.set(...p.target);
    controls.update();
  } else {
    transition = {
      startPos: camera.position.clone(),
      endPos: new THREE.Vector3(...p.pos),
      startTarget: controls.target.clone(),
      endTarget: new THREE.Vector3(...p.target),
      t: 0
    };
  }

  updateActiveRoomHighlight(name);
}

// Build Bottom Camera Bar, Right Room Navigator, and VR Teleport Buttons
function buildUILists() {
  const cameraBar = document.getElementById('cameraBar');
  const roomList = document.getElementById('roomList');
  const vrTeleportButtons = document.getElementById('vrTeleportButtons');

  Object.values(ROOM_PRESETS).forEach((p) => {
    const btn = document.createElement('button');
    btn.dataset.preset = p.id;
    btn.textContent = p.label;
    btn.addEventListener('click', () => {
      autoTour = false;
      document.getElementById('btnTour').classList.remove('active');
      applyPreset(p.id);
      if (isMobileViewport()) setMobileViewsOpen(false);
    });
    cameraBar.appendChild(btn);

    const card = document.createElement('div');
    card.className = 'room-card';
    card.dataset.preset = p.id;
    card.innerHTML = `
      <span class="room-card-icon">${p.icon}</span>
      <div>
        <div class="room-card-name">${p.shortName}</div>
        <div class="room-card-sub">${p.subtitle}</div>
      </div>
    `;
    card.addEventListener('click', () => {
      autoTour = false;
      document.getElementById('btnTour').classList.remove('active');
      applyPreset(p.id);
    });
    roomList.appendChild(card);
  });

  VR_TELEPORT_SPOTS.forEach((spot) => {
    const btn = document.createElement('button');
    btn.textContent = spot.label;
    btn.addEventListener('click', () => vrManager.teleportToSpot(spot));
    vrTeleportButtons.appendChild(btn);
  });
}

buildUILists();

// Initialize camera from URL query (?view=...)
const initialView = new URLSearchParams(window.location.search).get('view') || 'living';
const initKey = ROOM_PRESETS[initialView] ? initialView : 'living';
applyPreset(initKey, { snap: true });

// Expose helpers for automation/verification
window.__applyPreset = (name) => applyPreset(name);
window.__snapPreset = (name) => {
  applyPreset(name, { snap: true });
  vrManager.render();
};
window.__enterVR360 = () => vrManager.enterPreviewMode('vr360');
window.__enterVRStereo = () => vrManager.enterPreviewMode('vrStereo');

// Load SHUBH SANGAM1 GLB Model
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath(window.__DRACO_PATH__ || '/node_modules/three/examples/jsm/libs/draco/gltf/');

const gltfLoader = new GLTFLoader();
gltfLoader.setDRACOLoader(dracoLoader);

const loadingOverlay = document.getElementById('loadingOverlay');
const loaderBar = document.getElementById('loaderBar');
const loaderPct = document.getElementById('loaderPct');

gltfLoader.load(
  '/room_model.glb',
  (gltf) => {
    const modelRoot = gltf.scene;
    interactive.modelRoot = modelRoot;
    scene.add(modelRoot);
    modelRoot.updateMatrixWorld(true);
    lighting.registerModelMaterials(modelRoot);

    const fans = [];
    const doors = [];
    const fixedPosterGeometries = new Set();

    modelRoot.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        let hasTVMat = false;
        let hasMap = false;
        for (const mat of mats) {
          if (!mat) continue;
          mat.clippingPlanes = [cutawayPlane];
          mat.clipShadows = true;
          if (mat.transparent) {
            obj.castShadow = false;
          }
          if (mat.name === 'TVScreen') hasTVMat = true;
          if (mat.map) hasMap = true;
        }
        const isPosterNode = POSTER_NODE_NAMES.has(obj.name) || POSTER_NODE_NAMES.has(obj.parent?.name);
        if (hasMap && (hasTVMat || isPosterNode) && obj.geometry && !fixedPosterGeometries.has(obj.geometry)) {
          fixedPosterGeometries.add(obj.geometry);
          flipGeometryUVs(obj.geometry, hasTVMat, true);
        }
      }
      if (CEILING_NODE_NAMES.has(obj.name)) {
        interactive.ceilingNodes.push(obj);
      }
      if (obj.name === 'fan') {
        fans.push(obj);
      }
      if (DOOR_NODE_NAMES.has(obj.name) || obj.name === 'Component_1601091') {
        doors.push(obj);
      }
    });

    for (const fan of fans) {
      const box = new THREE.Box3().setFromObject(fan);
      if (box.isEmpty()) continue;
      const pivot = wrapInPivot(fan, box.getCenter(new THREE.Vector3()));
      if (pivot) interactive.fanPivots.push(pivot);
    }

    for (const door of doors) {
      const box = new THREE.Box3().setFromObject(door);
      if (box.isEmpty()) continue;
      const size = box.getSize(new THREE.Vector3());
      const hinge = new THREE.Vector3(
        size.x >= size.z ? box.min.x : (box.min.x + box.max.x) * 0.5,
        box.min.y,
        size.z > size.x ? box.min.z : (box.min.z + box.max.z) * 0.5
      );
      const pivot = wrapInPivot(door, hinge);
      if (pivot) interactive.doorPivots.push(pivot);
    }

    setCeilingVisibility(ceilingShown);
    loadingOverlay.classList.add('hidden');
  },
  (xhr) => {
    if (xhr.total > 0) {
      const pct = Math.min(100, Math.round((xhr.loaded / xhr.total) * 100));
      loaderBar.style.width = `${pct}%`;
      loaderPct.textContent = `${pct}%`;
    }
  },
  (err) => {
    console.error('Failed to load room_model.glb:', err);
    loaderPct.textContent = 'Error loading 3D model';
  }
);

// Mobile Arrow Toggle Handlers
document.getElementById('btnMobileMenu').addEventListener('click', () => {
  const actions = document.getElementById('topActions');
  const next = !actions.classList.contains('mobile-open');
  setMobileMenuOpen(next);
  if (next) setMobileViewsOpen(false);
});

document.getElementById('btnMobileViews').addEventListener('click', () => {
  const bar = document.getElementById('cameraBar');
  const next = !bar.classList.contains('mobile-open');
  setMobileViewsOpen(next);
  if (next) setMobileMenuOpen(false);
});

// Top & Drawer Button Handlers
document.getElementById('btnWebXR').addEventListener('click', async () => {
  if (isMobileViewport()) setMobileMenuOpen(false);
  const res = await vrManager.toggleWebXR();
  if (!res.ok) {
    showToast(res.reason, 4000);
    vrManager.enterPreviewMode('vr360');
  }
});

document.getElementById('btnVR360').addEventListener('click', () => {
  if (isMobileViewport()) setMobileMenuOpen(false);
  if (vrManager.vrMode === 'vr360') {
    vrManager.exitPreviewMode();
  } else {
    vrManager.enterPreviewMode('vr360');
  }
});

document.getElementById('btnVRStereo').addEventListener('click', () => {
  if (isMobileViewport()) setMobileMenuOpen(false);
  if (vrManager.vrMode === 'vrStereo') {
    vrManager.exitPreviewMode();
  } else {
    vrManager.enterPreviewMode('vrStereo');
  }
});

document.getElementById('btnExitVR').addEventListener('click', () => {
  vrManager.exitPreviewMode();
});

document.getElementById('btnGyro').addEventListener('click', async (e) => {
  if (typeof DeviceOrientationEvent !== 'undefined' && typeof DeviceOrientationEvent.requestPermission === 'function') {
    try {
      const state = await DeviceOrientationEvent.requestPermission();
      if (state !== 'granted') {
        showToast('Gyroscope permission denied');
        return;
      }
    } catch {
      showToast('Gyroscope unavailable on this device');
      return;
    }
  }
  vrManager.gyroEnabled = !vrManager.gyroEnabled;
  e.target.classList.toggle('active', vrManager.gyroEnabled);
  e.target.textContent = `🧭 Gyro: ${vrManager.gyroEnabled ? 'On' : 'Off'}`;
});

document.getElementById('btnWalk').addEventListener('click', (e) => {
  if (isMobileViewport()) setMobileMenuOpen(false);
  if (vrManager.vrMode !== 'none') vrManager.exitPreviewMode();
  autoTour = false;
  document.getElementById('btnTour').classList.remove('active');

  walkMode = !walkMode;
  e.target.classList.toggle('active', walkMode);
  if (walkMode) {
    setCeilingVisibility(true);
    camera.fov = 68;
    camera.updateProjectionMatrix();
    camera.position.y = 1.48;
    walkEuler.setFromQuaternion(camera.quaternion, 'YXZ');
    controls.enabled = false;
    renderer.domElement.requestPointerLock?.();
    document.getElementById('modeHint').textContent = 'Walk FPS: Click canvas to lock mouse · WASD/Arrows to move · ESC to exit';
  } else {
    controls.enabled = true;
    const dir = new THREE.Vector3();
    camera.getWorldDirection(dir);
    controls.target.copy(camera.position).addScaledVector(dir, 1.2);
    if (document.pointerLockElement === renderer.domElement) {
      document.exitPointerLock?.();
    }
    document.getElementById('modeHint').textContent = 'Drag to orbit · Scroll to zoom · Right-drag to pan';
  }
});

document.getElementById('btnTour').addEventListener('click', (e) => {
  if (isMobileViewport()) setMobileMenuOpen(false);
  if (vrManager.vrMode !== 'none') vrManager.exitPreviewMode();
  autoTour = !autoTour;
  e.target.classList.toggle('active', autoTour);
  if (autoTour) {
    tourIndex = 0;
    tourTimer = 0;
    applyPreset(TOUR_SEQUENCE[0]);
    showToast('Auto Tour started — click any view to stop');
  }
});

renderer.domElement.addEventListener('pointerdown', () => {
  if (!isMobileViewport()) return;
  setMobileMenuOpen(false);
  setMobileViewsOpen(false);
});

if (isMobileViewport()) {
  document.getElementById('btnPanels').classList.remove('active');
}

document.getElementById('btnPanels').addEventListener('click', (e) => {
  const leftDrawer = document.getElementById('leftDrawer');
  const rightDrawer = document.getElementById('rightDrawer');
  if (isMobileViewport()) {
    const show = !leftDrawer.classList.contains('mobile-visible');
    e.target.classList.toggle('active', show);
    leftDrawer.classList.toggle('mobile-visible', show);
    leftDrawer.classList.toggle('collapsed', !show);
    if (show) {
      setMobileMenuOpen(false);
      setMobileViewsOpen(false);
    }
    return;
  }
  const show = !e.target.classList.contains('active');
  e.target.classList.toggle('active', show);
  leftDrawer.classList.toggle('collapsed', !show);
  rightDrawer.classList.toggle('collapsed', !show);
});

document.getElementById('btnScreenshot').addEventListener('click', () => {
  vrManager.render();
  const a = document.createElement('a');
  a.href = renderer.domElement.toDataURL('image/png');
  a.download = `SHUBH_SANGAM1_${activePreset}_${Date.now()}.png`;
  a.click();
});

document.getElementById('btnExport').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = '/room_model.glb';
  a.download = 'SHUBH_SANGAM1.glb';
  a.click();
});

document.querySelectorAll('#lightingBar button').forEach((btn) => {
  btn.addEventListener('click', () => {
    document.querySelectorAll('#lightingBar button').forEach((b) => b.classList.remove('active'));
    btn.classList.add('active');
    lighting.setTimeOfDay(btn.dataset.light);
  });
});

document.getElementById('btnFan').addEventListener('click', (e) => {
  fanOn = !fanOn;
  e.target.classList.toggle('active', fanOn);
  e.target.textContent = `Fans: ${fanOn ? 'On' : 'Off'}`;
});

document.getElementById('btnCeiling').addEventListener('click', () => {
  setCeilingVisibility(!ceilingShown);
});

document.getElementById('btnDoors').addEventListener('click', (e) => {
  doorsOpen = !doorsOpen;
  e.target.classList.toggle('active', doorsOpen);
  e.target.textContent = `Doors: ${doorsOpen ? 'Open' : 'Closed'}`;
});

document.getElementById('btnLabels').addEventListener('click', (e) => {
  labelsShown = !labelsShown;
  roomLabels.visible = labelsShown;
  e.target.classList.toggle('active', labelsShown);
  e.target.textContent = `Tags: ${labelsShown ? 'On' : 'Off'}`;
});

document.getElementById('btnAutoRotate').addEventListener('click', (e) => {
  autoRotate = !autoRotate;
  controls.autoRotate = autoRotate;
  controls.autoRotateSpeed = 1.1;
  e.target.classList.toggle('active', autoRotate);
  e.target.textContent = `Orbit: ${autoRotate ? 'On' : 'Off'}`;
});

document.getElementById('btnReset').addEventListener('click', () => {
  document.getElementById('cutawaySlider').value = '3.2';
  document.getElementById('cutawayVal').textContent = 'Full';
  cutawayPlane.constant = 10;
  applyPreset(activePreset);
});

document.getElementById('cutawaySlider').addEventListener('input', (e) => {
  const val = parseFloat(e.target.value);
  if (val >= 3.15) {
    cutawayPlane.constant = 10;
    document.getElementById('cutawayVal').textContent = 'Full';
  } else {
    cutawayPlane.constant = val;
    document.getElementById('cutawayVal').textContent = `${val.toFixed(2)}m`;
  }
});

// FPS Mouse Look (PointerLock or Drag Fallback)
let fpsDragging = false;
let fpsLast = { x: 0, y: 0 };

renderer.domElement.addEventListener('mousedown', (e) => {
  if (!walkMode) return;
  if (document.pointerLockElement !== renderer.domElement) {
    fpsDragging = true;
    fpsLast = { x: e.clientX, y: e.clientY };
  }
});

window.addEventListener('mousemove', (e) => {
  if (!walkMode) return;
  let dx = 0;
  let dy = 0;
  if (document.pointerLockElement === renderer.domElement) {
    dx = e.movementX || 0;
    dy = e.movementY || 0;
  } else if (fpsDragging) {
    dx = e.clientX - fpsLast.x;
    dy = e.clientY - fpsLast.y;
    fpsLast = { x: e.clientX, y: e.clientY };
  } else {
    return;
  }
  walkEuler.y -= dx * 0.0024;
  walkEuler.x = THREE.MathUtils.clamp(walkEuler.x - dy * 0.0024, -Math.PI / 2.2, Math.PI / 2.2);
  camera.quaternion.setFromEuler(walkEuler);
});

window.addEventListener('mouseup', () => {
  fpsDragging = false;
});

window.addEventListener('keydown', (e) => {
  keysPressed.add(e.code);
  if (e.code === 'Escape' && walkMode) {
    document.getElementById('btnWalk').click();
  }
});
window.addEventListener('keyup', (e) => keysPressed.delete(e.code));

window.addEventListener('resize', () => {
  const w = window.innerWidth;
  const h = window.innerHeight;
  camera.aspect = w / h;
  camera.updateProjectionMatrix();
  renderer.setSize(w, h);
  vrManager.setSize(w, h);
});

// Animation Loop (WebXR compatible via setAnimationLoop)
const clock = new THREE.Clock();
const forwardVec = new THREE.Vector3();
const rightVec = new THREE.Vector3();
const pauseLoop = new URLSearchParams(window.location.search).get('pause') === '1';

function animate() {
  const dt = Math.min(clock.getDelta(), 0.05);

  if (autoTour && vrManager.vrMode === 'none') {
    tourTimer += dt;
    if (tourTimer > 4.2) {
      tourTimer = 0;
      tourIndex = (tourIndex + 1) % TOUR_SEQUENCE.length;
      applyPreset(TOUR_SEQUENCE[tourIndex]);
    }
  }

  if (transition && vrManager.vrMode === 'none') {
    transition.t = Math.min(1, transition.t + dt * 2.0);
    const k = 1 - Math.pow(1 - transition.t, 3);
    camera.position.lerpVectors(transition.startPos, transition.endPos, k);
    controls.target.lerpVectors(transition.startTarget, transition.endTarget, k);
    if (transition.t >= 1) transition = null;
  }

  if (walkMode && vrManager.vrMode === 'none') {
    camera.getWorldDirection(forwardVec);
    forwardVec.y = 0;
    forwardVec.normalize();
    rightVec.crossVectors(forwardVec, camera.up).normalize();
    const speed = 2.6 * dt;
    const move = new THREE.Vector3();
    if (keysPressed.has('KeyW') || keysPressed.has('ArrowUp')) move.addScaledVector(forwardVec, speed);
    if (keysPressed.has('KeyS') || keysPressed.has('ArrowDown')) move.addScaledVector(forwardVec, -speed);
    if (keysPressed.has('KeyD') || keysPressed.has('ArrowRight')) move.addScaledVector(rightVec, speed);
    if (keysPressed.has('KeyA') || keysPressed.has('ArrowLeft')) move.addScaledVector(rightVec, -speed);
    camera.position.add(move);
    camera.position.y = 1.48;
  }

  if (fanOn && interactive.fanPivots.length > 0) {
    for (const pivot of interactive.fanPivots) {
      pivot.rotation.y += dt * 4.2;
    }
  }

  const targetDoorRot = doorsOpen ? 0.95 : 0;
  for (const pivot of interactive.doorPivots) {
    pivot.rotation.y = THREE.MathUtils.lerp(pivot.rotation.y, targetDoorRot, dt * 5);
  }

  vrManager.update(dt, keysPressed);

  if (vrManager.vrMode === 'none' && !walkMode) {
    controls.update();
  }

  vrManager.render();
}

if (pauseLoop) {
  animate();
} else {
  renderer.setAnimationLoop(animate);
}
