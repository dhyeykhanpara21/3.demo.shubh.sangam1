import * as THREE from 'three';

export function createLightingRig(scene, renderer) {
  const ambient = new THREE.AmbientLight(0xfff7ec, 0.30);
  scene.add(ambient);

  const hemi = new THREE.HemisphereLight(0xfff8ef, 0xd8cfc2, 0.95);
  scene.add(hemi);

  const balconySun = new THREE.DirectionalLight(0xfff5e6, 0.58);
  balconySun.position.set(-5.5, 6.2, -5.8);
  balconySun.castShadow = true;
  balconySun.shadow.mapSize.set(2048, 2048);
  balconySun.shadow.camera.near = 0.5;
  balconySun.shadow.camera.far = 22;
  balconySun.shadow.camera.left = -7.5;
  balconySun.shadow.camera.right = 7.5;
  balconySun.shadow.camera.top = 7.5;
  balconySun.shadow.camera.bottom = -7.5;
  balconySun.shadow.bias = -0.0005;
  balconySun.shadow.normalBias = 0.02;
  scene.add(balconySun);

  const interiorConfigs = [
    { color: 0xfff1dc, base: 1.15, dist: 11, x: 0.9, y: 2.50, z: -3.0 },   // Living Room
    { color: 0xffebd0, base: 0.95, dist: 9,  x: -0.75, y: 2.50, z: -2.2 },  // Dining & Pooja
    { color: 0xfff5e8, base: 1.10, dist: 9,  x: 1.85, y: 2.55, z: -0.5 },   // Kitchen
    { color: 0xfff0d8, base: 1.05, dist: 9,  x: -2.55, y: 2.50, z: -1.5 },  // Master Bedroom
    { color: 0xfff0d8, base: 1.00, dist: 9,  x: -3.05, y: 2.50, z: 1.85 },  // Bedroom 2
    { color: 0xfff0d8, base: 1.00, dist: 9,  x: 0.1, y: 2.50, z: 3.4 },     // Bedroom 3 / Guest Lounge
    { color: 0xfff6ea, base: 0.85, dist: 7,  x: -0.5, y: 2.45, z: 0.9 }     // Central Corridor / Vanity
  ];

  const interiorLights = interiorConfigs.map((cfg) => {
    const l = new THREE.PointLight(cfg.color, cfg.base, cfg.dist, 1.0);
    l.position.set(cfg.x, cfg.y, cfg.z);
    l.userData.baseIntensity = cfg.base;
    scene.add(l);
    return l;
  });

  const ledMaterials = [];
  let currentMode = 'mild';
  let currentScale = 'building';

  const MODES = {
    mild: {
      bgApartment: 0xe6e9ee,
      bgBuilding: 0xb9d3ea,
      envIntensity: 0.42,
      exposure: 0.93,
      ambientIntensity: 0.34,
      hemiSky: 0xfff8ef,
      hemiGround: 0xd8cfc2,
      hemiIntensity: 0.98,
      sunColor: 0xfff5e6,
      sunIntensityApartment: 0.55,
      sunIntensityBuilding: 1.05,
      sunPosApartment: [-5.5, 6.2, -5.8],
      sunPosBuilding: [28.0, 44.0, 26.0],
      interiorMult: 1.0,
      ledIntensity: 1.35
    },
    day: {
      bgApartment: 0xdce4ea,
      bgBuilding: 0x8fc0e8,
      envIntensity: 0.58,
      exposure: 1.02,
      ambientIntensity: 0.22,
      hemiSky: 0xfff9f0,
      hemiGround: 0xc2b8aa,
      hemiIntensity: 0.85,
      sunColor: 0xfff6e8,
      sunIntensityApartment: 1.15,
      sunIntensityBuilding: 1.55,
      sunPosApartment: [-5.5, 6.2, -5.8],
      sunPosBuilding: [32.0, 48.0, 28.0],
      interiorMult: 1.15,
      ledIntensity: 1.15
    },
    sunset: {
      bgApartment: 0x3b2520,
      bgBuilding: 0x4b2f35,
      envIntensity: 0.38,
      exposure: 0.98,
      ambientIntensity: 0.20,
      hemiSky: 0xffb380,
      hemiGround: 0x5c4738,
      hemiIntensity: 0.62,
      sunColor: 0xff934f,
      sunIntensityApartment: 1.35,
      sunIntensityBuilding: 1.65,
      sunPosApartment: [-9.0, 2.8, -6.5],
      sunPosBuilding: [36.0, 16.0, 22.0],
      interiorMult: 1.45,
      ledIntensity: 1.75
    },
    night: {
      bgApartment: 0x0b101b,
      bgBuilding: 0x09101d,
      envIntensity: 0.18,
      exposure: 0.95,
      ambientIntensity: 0.14,
      hemiSky: 0x33476b,
      hemiGround: 0x1a1e26,
      hemiIntensity: 0.35,
      sunColor: 0x6b8ec9,
      sunIntensityApartment: 0.28,
      sunIntensityBuilding: 0.42,
      sunPosApartment: [-4.0, 8.0, -4.0],
      sunPosBuilding: [24.0, 38.0, 20.0],
      interiorMult: 1.75,
      ledIntensity: 2.1
    }
  };

  function applyLedIntensity(val) {
    for (const mat of ledMaterials) {
      mat.emissive.setHex(0xffdfa8);
      mat.emissiveIntensity = val;
    }
  }

  function registerModelMaterials(root) {
    ledMaterials.length = 0;
    root.traverse((obj) => {
      if (!obj.isMesh || !obj.material) return;
      const mats = Array.isArray(obj.material) ? obj.material : [obj.material];
      for (const mat of mats) {
        if (mat.name === 'WarmLEDStrip' && !ledMaterials.includes(mat)) {
          ledMaterials.push(mat);
        }
      }
    });
    const m = MODES[currentMode] || MODES.mild;
    applyLedIntensity(m.ledIntensity);
  }

  function applyActiveRig() {
    const m = MODES[currentMode] || MODES.mild;
    const isBldg = currentScale === 'building';
    scene.background = new THREE.Color(isBldg ? m.bgBuilding : m.bgApartment);
    scene.environmentIntensity = m.envIntensity;
    renderer.toneMappingExposure = m.exposure;
    ambient.intensity = m.ambientIntensity;
    hemi.color.setHex(m.hemiSky);
    hemi.groundColor.setHex(m.hemiGround);
    hemi.intensity = m.hemiIntensity;
    balconySun.color.setHex(m.sunColor);
    balconySun.intensity = isBldg ? m.sunIntensityBuilding : m.sunIntensityApartment;
    balconySun.position.set(...(isBldg ? m.sunPosBuilding : m.sunPosApartment));

    const half = isBldg ? 44 : 7.5;
    balconySun.shadow.camera.left = -half;
    balconySun.shadow.camera.right = half;
    balconySun.shadow.camera.top = half;
    balconySun.shadow.camera.bottom = -half;
    balconySun.shadow.camera.near = isBldg ? 4 : 0.5;
    balconySun.shadow.camera.far = isBldg ? 130 : 22;
    balconySun.shadow.camera.updateProjectionMatrix();

    for (const l of interiorLights) {
      l.intensity = isBldg ? 0 : l.userData.baseIntensity * m.interiorMult;
    }
    applyLedIntensity(m.ledIntensity);
  }

  function setSceneScale(scale) {
    currentScale = scale === 'building' ? 'building' : 'apartment';
    applyActiveRig();
  }

  function setTimeOfDay(modeName) {
    currentMode = MODES[modeName] ? modeName : 'mild';
    applyActiveRig();
  }

  applyActiveRig();

  return { setTimeOfDay, setSceneScale, registerModelMaterials, ambient, hemi, balconySun, interiorLights };
}
