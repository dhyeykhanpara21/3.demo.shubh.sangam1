import * as THREE from 'three';
import { OrbitControls } from 'three/addons/controls/OrbitControls.js';
import { RoomEnvironment } from 'three/addons/environments/RoomEnvironment.js';
import { GLTFLoader } from 'three/addons/loaders/GLTFLoader.js';
import { DRACOLoader } from 'three/addons/loaders/DRACOLoader.js';

import {
  BUILDING_PRESETS,
  BUILDING_FOCUS_FLOOR,
  ROOM_PRESETS,
  ALL_PRESETS,
  VR_TELEPORT_SPOTS
} from './presets.js';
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
renderer.toneMappingExposure = 0.93;
renderer.shadowMap.enabled = true;
renderer.shadowMap.type = THREE.PCFSoftShadowMap;
renderer.localClippingEnabled = true;

const scene = new THREE.Scene();
const pmrem = new THREE.PMREMGenerator(renderer);
scene.environment = pmrem.fromScene(new RoomEnvironment(), 0.04).texture;
scene.environmentIntensity = 0.42;

const camera = new THREE.PerspectiveCamera(46, window.innerWidth / window.innerHeight, 0.08, 260);
const cameraRig = new THREE.Group();
cameraRig.name = 'CameraRig';
cameraRig.add(camera);
scene.add(cameraRig);

const controls = new OrbitControls(camera, renderer.domElement);
controls.enableDamping = true;
controls.dampingFactor = 0.07;
controls.maxDistance = 140;
controls.minDistance = 0.35;

const lighting = createLightingRig(scene, renderer);
const roomLabels = createRoomLabels();
scene.add(roomLabels);

// Section Cutaway Plane (for apartment model; 3.2m = full height / unclipped)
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
  buildingRoot: null,
  buildingMaterials: [],
  apartmentRoot: null,
  apartmentMaterials: [],
  ceilingNodes: [],
  fanPivots: [],
  doorPivots: []
};

// Highlight band on Floor 6 of the tower (for the video-style floor callout)
const floorHighlightGroup = new THREE.Group();
const bandGeo = new THREE.BoxGeometry(28.4, 2.7, 39.6);
const bandMat = new THREE.MeshBasicMaterial({
  color: 0xf59e0b,
  transparent: true,
  opacity: 0.16,
  depthWrite: false
});
const bandMesh = new THREE.Mesh(bandGeo, bandMat);
bandMesh.position.set(0.4, BUILDING_FOCUS_FLOOR.floorBandY, -0.15);
floorHighlightGroup.add(bandMesh);

const bandEdges = new THREE.EdgesGeometry(bandGeo);
const bandLine = new THREE.LineSegments(
  bandEdges,
  new THREE.LineBasicMaterial({ color: 0xfbbf24, transparent: true, opacity: 0.72 })
);
bandLine.position.copy(bandMesh.position);
floorHighlightGroup.add(bandLine);
scene.add(floorHighlightGroup);

// State
let activeMode = 'building'; // 'building' | 'apartment'
let activePreset = 'buildingHero';
let fanOn = true;
let ceilingShown = true;
let doorsOpen = false;
let labelsShown = false;
let autoRotate = false;
let walkMode = false;
let transition = null;
let sequenceAnim = null; // Multi-stage Building <-> Apartment zoom + cross-dissolve
let storyPlaying = false;
let storyStageIndex = 0;
let storyStageTimer = 0;
const keysPressed = new Set();
const walkEuler = new THREE.Euler(0, 0, 0, 'YXZ');

const STORY_SEQUENCE = [
  { type: 'preset', id: 'buildingHero', label: '🏢 SHUBH SANGAM - 2 Exterior', wait: 2.2 },
  { type: 'enterFlat', label: '✨ Zooming into Floor 6 · Residence 2A', wait: 2.6 },
  { type: 'preset', id: 'living', label: '🛋️ Living Room & Pooja Mandir', wait: 3.4 },
  { type: 'preset', id: 'dining', label: '🍽️ Dining & Balcony', wait: 3.0 },
  { type: 'preset', id: 'kitchen', label: '🍳 Modular Kitchen', wait: 3.0 },
  { type: 'preset', id: 'bedroom1', label: '🛏️ Master Bedroom', wait: 3.0 },
  { type: 'preset', id: 'bedroom2', label: '🛌 Bedroom 2', wait: 2.8 },
  { type: 'preset', id: 'bedroom3', label: '🪴 Guest Lounge', wait: 2.8 },
  { type: 'preset', id: 'dollhouse', label: '🏠 Full 3D Cutaway Plan', wait: 2.6 },
  { type: 'exitFlat', label: '🏢 Returning to SHUBH SANGAM - 2 Tower', wait: 2.6 }
];

// Toast Notification Helper
let toastTimeout = null;
function showToast(msg, duration = 3200) {
  const el = document.getElementById('toast');
  el.textContent = msg;
  el.classList.add('visible');
  clearTimeout(toastTimeout);
  toastTimeout = setTimeout(() => el.classList.remove('visible'), duration);
}

function cacheGroupMaterials(root, targetArray) {
  targetArray.length = 0;
  const seen = new Set();
  root.traverse((obj) => {
    if (!obj.isMesh || !obj.material) return;
    const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
    for (const m of mats) {
      if (!m || seen.has(m)) continue;
      seen.add(m);
      m.userData.origTransparent = m.transparent;
      m.userData.origOpacity = m.opacity;
      targetArray.push(m);
    }
  });
}

function setGroupOpacity(materials, factor) {
  const clamped = THREE.MathUtils.clamp(factor, 0, 1);
  for (const m of materials) {
    const origT = m.userData.origTransparent ?? false;
    const origO = m.userData.origOpacity ?? 1;
    m.transparent = origT || clamped < 0.99;
    m.opacity = origO * clamped;
  }
}

function setActiveSceneMode(mode) {
  activeMode = mode;
  const isBldg = mode === 'building';
  if (interactive.buildingRoot) {
    interactive.buildingRoot.visible = isBldg;
    setGroupOpacity(interactive.buildingMaterials, 1);
  }
  if (interactive.apartmentRoot) {
    interactive.apartmentRoot.visible = !isBldg;
    setGroupOpacity(interactive.apartmentMaterials, 1);
  }
  floorHighlightGroup.visible = isBldg;
  roomLabels.visible = !isBldg && labelsShown;
  lighting.setSceneScale(mode);

  controls.maxDistance = isBldg ? 140 : 36;
  controls.minDistance = isBldg ? 4.0 : 0.35;

  document.getElementById('btnModeBuilding').classList.toggle('active', isBldg);
  document.getElementById('btnModeFlat').classList.toggle('active', !isBldg);
  rebuildBottomBar();
}

// VR Manager (runs inside apartment mode)
const vrManager = new VRManager({
  scene,
  camera,
  renderer,
  controls,
  cameraRig,
  getModelRoot: () => interactive.apartmentRoot,
  onModeChange: (mode) => {
    const isPreviewVR = mode === 'vr360' || mode === 'vrStereo';
    document.getElementById('btnVR360').classList.toggle('active', mode === 'vr360');
    document.getElementById('btnVRStereo').classList.toggle('active', mode === 'vrStereo');
    document.getElementById('btnWebXR').classList.toggle('active', mode === 'webxr');
    document.getElementById('vrBar').classList.toggle('visible', isPreviewVR);

    if (mode !== 'none') {
      stopStoryTour();
      if (activeMode !== 'apartment') {
        setActiveSceneMode('apartment');
      }
      walkMode = false;
      document.getElementById('btnWalk').classList.remove('active');
      setCeilingVisibility(true);
    }

    const hintMap = {
      none: activeMode === 'building'
        ? 'Drag to orbit · Scroll to zoom · Tap Residence 2A pin to enter'
        : 'Drag to orbit · Scroll to zoom · Right-drag to pan',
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
  const preset = ALL_PRESETS[id];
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
  const p = ALL_PRESETS[name];
  if (!p) return;

  if (vrManager.vrMode !== 'none' && p.mode === 'apartment') {
    const spot = VR_TELEPORT_SPOTS.find((s) => s.id === name) || {
      id: name,
      label: p.shortName,
      x: (p.vrSpot && p.vrSpot[0]) || 0,
      z: (p.vrSpot && p.vrSpot[2]) || -2,
      lookX: p.target[0],
      lookZ: p.target[2]
    };
    vrManager.teleportToSpot(spot);
    updateActiveRoomHighlight(name);
    return;
  }

  if (p.mode !== activeMode) {
    if (snap) {
      setActiveSceneMode(p.mode);
    } else if (p.mode === 'apartment') {
      startEnterApartmentAnimation(name);
      return;
    } else {
      startExitApartmentAnimation(name);
      return;
    }
  }

  activePreset = name;
  walkMode = false;
  controls.enabled = true;
  if (document.pointerLockElement === renderer.domElement) {
    document.exitPointerLock?.();
  }
  document.getElementById('btnWalk').classList.remove('active');
  document.getElementById('modeHint').textContent =
    activeMode === 'building'
      ? 'Drag to orbit · Scroll to zoom · Tap Residence 2A pin to enter'
      : 'Drag to orbit · Scroll to zoom · Right-drag to pan';

  if (p.mode === 'apartment' && p.ceiling !== undefined) {
    setCeilingVisibility(p.ceiling);
  }
  camera.fov = p.fov || 54;
  camera.updateProjectionMatrix();

  if (snap) {
    transition = null;
    sequenceAnim = null;
    camera.position.set(...p.pos);
    controls.target.set(...p.target);
    controls.update();
  } else {
    transition = {
      startPos: camera.position.clone(),
      endPos: new THREE.Vector3(...p.pos),
      startTarget: controls.target.clone(),
      endTarget: new THREE.Vector3(...p.target),
      startFov: camera.fov,
      endFov: p.fov || 54,
      t: 0
    };
  }

  updateActiveRoomHighlight(name);
}

/**
 * Video-style cinematic zoom from the Building Exterior into Floor 6 -> Dollhouse Cutaway.
 */
function startEnterApartmentAnimation(targetPresetId = 'dollhouse') {
  if (!interactive.apartmentRoot) {
    showToast('Apartment model is still loading…');
    return;
  }
  if (vrManager.vrMode !== 'none') vrManager.exitPreviewMode();
  walkMode = false;
  controls.enabled = true;
  transition = null;

  const targetPreset = ROOM_PRESETS[targetPresetId] || ROOM_PRESETS.dollhouse;
  activePreset = targetPreset.id;

  // Ensure both models can cross-dissolve during transition
  if (interactive.buildingRoot) interactive.buildingRoot.visible = true;
  interactive.apartmentRoot.visible = true;
  setGroupOpacity(interactive.apartmentMaterials, 0);
  setCeilingVisibility(targetPreset.ceiling);

  sequenceAnim = {
    direction: 'enter',
    t: 0,
    duration: 2.35,
    startPos: camera.position.clone(),
    startTarget: controls.target.clone(),
    startFov: camera.fov,
    midPos: new THREE.Vector3(...BUILDING_FOCUS_FLOOR.zoomPos),
    midTarget: new THREE.Vector3(...BUILDING_FOCUS_FLOOR.zoomTarget),
    endPos: new THREE.Vector3(...targetPreset.pos),
    endTarget: new THREE.Vector3(...targetPreset.target),
    endFov: targetPreset.fov || 50,
    targetPresetId: targetPreset.id
  };
}

/**
 * Reverse cinematic transition from Apartment Interior/Dollhouse back out to the Tower Exterior.
 */
function startExitApartmentAnimation(targetBuildingId = 'buildingHero') {
  if (!interactive.buildingRoot) {
    setActiveSceneMode('building');
    applyPreset(targetBuildingId, { snap: true });
    return;
  }
  if (vrManager.vrMode !== 'none') vrManager.exitPreviewMode();
  walkMode = false;
  controls.enabled = true;
  transition = null;

  const bldgPreset = BUILDING_PRESETS[targetBuildingId] || BUILDING_PRESETS.buildingHero;
  activePreset = bldgPreset.id;

  interactive.buildingRoot.visible = true;
  setGroupOpacity(interactive.buildingMaterials, 0);
  if (interactive.apartmentRoot) interactive.apartmentRoot.visible = true;

  sequenceAnim = {
    direction: 'exit',
    t: 0,
    duration: 2.25,
    startPos: camera.position.clone(),
    startTarget: controls.target.clone(),
    startFov: camera.fov,
    midPos: new THREE.Vector3(...BUILDING_FOCUS_FLOOR.zoomPos),
    midTarget: new THREE.Vector3(...BUILDING_FOCUS_FLOOR.zoomTarget),
    endPos: new THREE.Vector3(...bldgPreset.pos),
    endTarget: new THREE.Vector3(...bldgPreset.target),
    endFov: bldgPreset.fov || 46,
    targetPresetId: bldgPreset.id
  };
}

function startStoryTour() {
  if (!interactive.buildingRoot || !interactive.apartmentRoot) {
    showToast('Wait a moment for 3D models to finish loading…');
    return;
  }
  if (vrManager.vrMode !== 'none') vrManager.exitPreviewMode();
  storyPlaying = true;
  storyStageIndex = 0;
  storyStageTimer = 0;
  document.getElementById('btnStoryTour').classList.add('active');
  document.getElementById('btnStoryTour').textContent = '⏹ Stop Story';
  document.getElementById('storyBanner').classList.add('visible');
  runStoryStep(0);
}

function stopStoryTour() {
  if (!storyPlaying) return;
  storyPlaying = false;
  document.getElementById('btnStoryTour').classList.remove('active');
  document.getElementById('btnStoryTour').textContent = '🎬 Story Tour';
  document.getElementById('storyBanner').classList.remove('visible');
}

function runStoryStep(idx) {
  const step = STORY_SEQUENCE[idx];
  if (!step) return;
  document.getElementById('storyLabel').textContent = step.label;
  if (step.type === 'preset') {
    applyPreset(step.id);
  } else if (step.type === 'enterFlat') {
    startEnterApartmentAnimation('dollhouse');
  } else if (step.type === 'exitFlat') {
    startExitApartmentAnimation('buildingHero');
  }
}

function rebuildBottomBar() {
  const cameraBar = document.getElementById('cameraBar');
  cameraBar.innerHTML = '';

  const list = activeMode === 'building' ? Object.values(BUILDING_PRESETS) : Object.values(ROOM_PRESETS);
  for (const p of list) {
    const btn = document.createElement('button');
    btn.dataset.preset = p.id;
    btn.textContent = p.label;
    btn.addEventListener('click', () => {
      stopStoryTour();
      applyPreset(p.id);
      if (isMobileViewport()) setMobileViewsOpen(false);
    });
    cameraBar.appendChild(btn);
  }

  const switchBtn = document.createElement('button');
  switchBtn.className = 'story-btn';
  if (activeMode === 'building') {
    switchBtn.textContent = '🏠 Enter Residence 2A →';
    switchBtn.addEventListener('click', () => {
      stopStoryTour();
      startEnterApartmentAnimation('dollhouse');
      if (isMobileViewport()) setMobileViewsOpen(false);
    });
  } else {
    switchBtn.textContent = '🏢 Back to Tower';
    switchBtn.addEventListener('click', () => {
      stopStoryTour();
      startExitApartmentAnimation('buildingHero');
      if (isMobileViewport()) setMobileViewsOpen(false);
    });
  }
  cameraBar.appendChild(switchBtn);
  updateActiveRoomHighlight(activePreset);
}

function buildNavigatorAndVR() {
  const roomList = document.getElementById('roomList');
  const vrTeleportButtons = document.getElementById('vrTeleportButtons');

  Object.values(ALL_PRESETS).forEach((p) => {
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
      stopStoryTour();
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

buildNavigatorAndVR();
setActiveSceneMode('building');

// Initialize camera from URL query (?view=...)
const initialView = new URLSearchParams(window.location.search).get('view') || 'buildingHero';
const initPreset = ALL_PRESETS[initialView] || BUILDING_PRESETS.buildingHero;
setActiveSceneMode(initPreset.mode);
applyPreset(initPreset.id, { snap: true });

// Automation/testing helpers
window.__applyPreset = (name) => applyPreset(name);
window.__snapPreset = (name) => {
  applyPreset(name, { snap: true });
  vrManager.render();
};
window.__enterFlat = () => startEnterApartmentAnimation('dollhouse');
window.__enterVR360 = () => vrManager.enterPreviewMode('vr360');
window.__enterVRStereo = () => vrManager.enterPreviewMode('vrStereo');

// Load BOTH GLBs (Building Exterior + Apartment Interior)
const dracoLoader = new DRACOLoader();
dracoLoader.setDecoderPath(window.__DRACO_PATH__ || '/node_modules/three/examples/jsm/libs/draco/gltf/');

const gltfLoader = new GLTFLoader();
gltfLoader.setDRACOLoader(dracoLoader);

const loadingOverlay = document.getElementById('loadingOverlay');
const loaderBar = document.getElementById('loaderBar');
const loaderPct = document.getElementById('loaderPct');

let bldgLoadedBytes = 0;
let bldgTotalBytes = 2820000;
let roomLoadedBytes = 0;
let roomTotalBytes = 10505000;
let modelsReady = 0;

function updateCombinedProgress() {
  const loaded = bldgLoadedBytes + roomLoadedBytes;
  const total = bldgTotalBytes + roomTotalBytes;
  const pct = Math.min(100, Math.round((loaded / total) * 100));
  loaderBar.style.width = `${pct}%`;
  loaderPct.textContent = `${pct}%`;
}

function checkLoadingComplete() {
  modelsReady++;
  if (modelsReady >= 2) {
    loadingOverlay.classList.add('hidden');
  }
}

// 1. Load SHUBH SANGAM - 2 Building Exterior
gltfLoader.load(
  '/building_model.glb',
  (gltf) => {
    const bldgRoot = gltf.scene;
    interactive.buildingRoot = bldgRoot;
    bldgRoot.traverse((obj) => {
      if (obj.isMesh) {
        obj.castShadow = true;
        obj.receiveShadow = true;
        const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
        for (const m of mats) {
          if (m && m.transparent) obj.castShadow = false;
        }
      }
    });
    cacheGroupMaterials(bldgRoot, interactive.buildingMaterials);
    bldgRoot.visible = activeMode === 'building';
    scene.add(bldgRoot);
    checkLoadingComplete();
  },
  (xhr) => {
    bldgLoadedBytes = xhr.loaded;
    if (xhr.total > 0) bldgTotalBytes = xhr.total;
    updateCombinedProgress();
  },
  (err) => {
    console.error('Failed to load building_model.glb:', err);
    checkLoadingComplete();
  }
);

// 2. Load SHUBH SANGAM1 Residence 2A Interior
gltfLoader.load(
  '/room_model.glb',
  (gltf) => {
    const modelRoot = gltf.scene;
    interactive.apartmentRoot = modelRoot;
    modelRoot.visible = activeMode === 'apartment';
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

    cacheGroupMaterials(modelRoot, interactive.apartmentMaterials);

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
    checkLoadingComplete();
  },
  (xhr) => {
    roomLoadedBytes = xhr.loaded;
    if (xhr.total > 0) roomTotalBytes = xhr.total;
    updateCombinedProgress();
  },
  (err) => {
    console.error('Failed to load room_model.glb:', err);
    checkLoadingComplete();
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

// Building Callout Pin & Mode Switchers
document.getElementById('buildingCallout').addEventListener('click', () => {
  stopStoryTour();
  startEnterApartmentAnimation('dollhouse');
});

document.getElementById('btnModeBuilding').addEventListener('click', () => {
  if (isMobileViewport()) setMobileMenuOpen(false);
  stopStoryTour();
  if (activeMode !== 'building') {
    startExitApartmentAnimation('buildingHero');
  } else {
    applyPreset('buildingHero');
  }
});

document.getElementById('btnModeFlat').addEventListener('click', () => {
  if (isMobileViewport()) setMobileMenuOpen(false);
  stopStoryTour();
  if (activeMode !== 'apartment') {
    startEnterApartmentAnimation('dollhouse');
  } else {
    applyPreset('dollhouse');
  }
});

document.getElementById('btnStoryTour').addEventListener('click', () => {
  if (isMobileViewport()) setMobileMenuOpen(false);
  if (storyPlaying) {
    stopStoryTour();
  } else {
    startStoryTour();
  }
});

document.getElementById('btnStopStory').addEventListener('click', stopStoryTour);

// VR & Walk Handlers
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

document.getElementById('btnExitVR').addEventListener('click', () => vrManager.exitPreviewMode());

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
  stopStoryTour();
  if (vrManager.vrMode !== 'none') vrManager.exitPreviewMode();
  if (activeMode !== 'apartment') {
    setActiveSceneMode('apartment');
    applyPreset('living', { snap: true });
  }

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
  a.download = `SHUBH_SANGAM_${activePreset}_${Date.now()}.png`;
  a.click();
});

document.getElementById('btnExport').addEventListener('click', () => {
  const a = document.createElement('a');
  a.href = activeMode === 'building' ? '/building_model.glb' : '/room_model.glb';
  a.download = activeMode === 'building' ? 'SHUBH_SANGAM_2_BUILDING.glb' : 'SHUBH_SANGAM_UNIT_2A.glb';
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
  roomLabels.visible = activeMode === 'apartment' && labelsShown;
  e.target.classList.toggle('active', labelsShown);
  e.target.textContent = `Tags: ${labelsShown ? 'On' : 'Off'}`;
});

document.getElementById('btnAutoRotate').addEventListener('click', (e) => {
  autoRotate = !autoRotate;
  controls.autoRotate = autoRotate;
  controls.autoRotateSpeed = 0.9;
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

window.addEventListener('mouseup', () => { fpsDragging = false; });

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

// Project 3D Floor Hotspot to Screen Overlay
const calloutEl = document.getElementById('buildingCallout');
const hotspotVec = new THREE.Vector3(...BUILDING_FOCUS_FLOOR.hotspotWorld);
const projVec = new THREE.Vector3();

function updateBuildingCallout(elapsedSec) {
  const showCallout =
    activeMode === 'building' &&
    !sequenceAnim &&
    vrManager.vrMode === 'none' &&
    interactive.buildingRoot &&
    interactive.buildingRoot.visible;

  if (!showCallout) {
    calloutEl.classList.remove('visible');
    return;
  }

  // Gentle pulse on the 6th floor highlight band
  bandMat.opacity = 0.12 + 0.08 * Math.sin(elapsedSec * 2.5);

  projVec.copy(hotspotVec).project(camera);
  if (projVec.z > 1 || projVec.z < -1) {
    calloutEl.classList.remove('visible');
    return;
  }
  const x = (projVec.x * 0.5 + 0.5) * window.innerWidth;
  const y = (-projVec.y * 0.5 + 0.5) * window.innerHeight;
  if (x < 40 || x > window.innerWidth - 180 || y < 80 || y > window.innerHeight - 90) {
    calloutEl.classList.remove('visible');
    return;
  }
  calloutEl.style.left = `${x}px`;
  calloutEl.style.top = `${y}px`;
  calloutEl.classList.add('visible');
}

// Animation Loop
const clock = new THREE.Clock();
const forwardVec = new THREE.Vector3();
const rightVec = new THREE.Vector3();
const pauseLoop = new URLSearchParams(window.location.search).get('pause') === '1';

function easeInOutCubic(x) {
  return x < 0.5 ? 4 * x * x * x : 1 - Math.pow(-2 * x + 2, 3) / 2;
}

function animate() {
  const dt = Math.min(clock.getDelta(), 0.05);
  const elapsed = clock.elapsedTime;

  // 1. Multi-stage Building <-> Apartment Zoom & Cross-Dissolve Animation
  if (sequenceAnim && vrManager.vrMode === 'none') {
    sequenceAnim.t = Math.min(1, sequenceAnim.t + dt / sequenceAnim.duration);
    const u = sequenceAnim.t;

    if (sequenceAnim.direction === 'enter') {
      if (u < 0.48) {
        const k = easeInOutCubic(u / 0.48);
        camera.position.lerpVectors(sequenceAnim.startPos, sequenceAnim.midPos, k);
        controls.target.lerpVectors(sequenceAnim.startTarget, sequenceAnim.midTarget, k);
        camera.fov = THREE.MathUtils.lerp(sequenceAnim.startFov, 54, k);
        setGroupOpacity(interactive.buildingMaterials, 1);
        setGroupOpacity(interactive.apartmentMaterials, 0);
      } else {
        const k = easeInOutCubic((u - 0.48) / 0.52);
        const fade = THREE.MathUtils.clamp((u - 0.48) / 0.34, 0, 1);
        setGroupOpacity(interactive.buildingMaterials, 1 - fade);
        setGroupOpacity(interactive.apartmentMaterials, fade);
        floorHighlightGroup.visible = fade < 0.5;
        lighting.setSceneScale(fade > 0.5 ? 'apartment' : 'building');

        // Start settling from elevated approach into Dollhouse Cutaway
        const approachPos = new THREE.Vector3(
          sequenceAnim.endPos.x * 0.65,
          sequenceAnim.endPos.y + 4.5,
          sequenceAnim.endPos.z + 4.0
        );
        camera.position.lerpVectors(approachPos, sequenceAnim.endPos, k);
        controls.target.lerpVectors(new THREE.Vector3(0, 1.5, 0), sequenceAnim.endTarget, k);
        camera.fov = THREE.MathUtils.lerp(54, sequenceAnim.endFov, k);
      }
      camera.updateProjectionMatrix();

      if (u >= 1) {
        const targetId = sequenceAnim.targetPresetId;
        sequenceAnim = null;
        setActiveSceneMode('apartment');
        applyPreset(targetId, { snap: true });
      }
    } else {
      // Exit apartment -> zoom back out to Tower Exterior
      if (u < 0.42) {
        const k = easeInOutCubic(u / 0.42);
        const fade = THREE.MathUtils.clamp(u / 0.36, 0, 1);
        setGroupOpacity(interactive.apartmentMaterials, 1 - fade);
        setGroupOpacity(interactive.buildingMaterials, fade);
        lighting.setSceneScale(fade > 0.5 ? 'building' : 'apartment');
        camera.position.lerpVectors(sequenceAnim.startPos, new THREE.Vector3(0, 12.5, 11.5), k);
        controls.target.lerpVectors(sequenceAnim.startTarget, new THREE.Vector3(0, 0.4, 0), k);
      } else {
        const k = easeInOutCubic((u - 0.42) / 0.58);
        setGroupOpacity(interactive.apartmentMaterials, 0);
        setGroupOpacity(interactive.buildingMaterials, 1);
        floorHighlightGroup.visible = true;
        lighting.setSceneScale('building');
        camera.position.lerpVectors(sequenceAnim.midPos, sequenceAnim.endPos, k);
        controls.target.lerpVectors(sequenceAnim.midTarget, sequenceAnim.endTarget, k);
        camera.fov = THREE.MathUtils.lerp(52, sequenceAnim.endFov, k);
        camera.updateProjectionMatrix();
      }

      if (u >= 1) {
        const targetId = sequenceAnim.targetPresetId;
        sequenceAnim = null;
        setActiveSceneMode('building');
        applyPreset(targetId, { snap: true });
      }
    }
  }

  // 2. Story Tour Sequencer
  if (storyPlaying && !sequenceAnim && !transition && vrManager.vrMode === 'none') {
    storyStageTimer += dt;
    const curStep = STORY_SEQUENCE[storyStageIndex];
    if (storyStageTimer >= (curStep?.wait || 2.8)) {
      storyStageTimer = 0;
      storyStageIndex = (storyStageIndex + 1) % STORY_SEQUENCE.length;
      runStoryStep(storyStageIndex);
    }
  }

  // 3. Single Preset Camera Transition
  if (transition && !sequenceAnim && vrManager.vrMode === 'none') {
    transition.t = Math.min(1, transition.t + dt * 1.65);
    const k = easeInOutCubic(transition.t);
    camera.position.lerpVectors(transition.startPos, transition.endPos, k);
    controls.target.lerpVectors(transition.startTarget, transition.endTarget, k);
    if (transition.startFov !== transition.endFov) {
      camera.fov = THREE.MathUtils.lerp(transition.startFov, transition.endFov, k);
      camera.updateProjectionMatrix();
    }
    if (transition.t >= 1) transition = null;
  }

  // 4. Walk FPS Movement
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

  // 5. Fans & Doors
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

  if (vrManager.vrMode === 'none' && !walkMode && !sequenceAnim) {
    controls.update();
  }

  updateBuildingCallout(elapsed);
  vrManager.render();
}

if (pauseLoop) {
  animate();
} else {
  renderer.setAnimationLoop(animate);
}
