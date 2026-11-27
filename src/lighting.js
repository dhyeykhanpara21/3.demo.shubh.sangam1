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

  const MODES = {
    mild: {
      bg: 0xe6e9ee,
      envIntensity: 0.42,
      exposure: 0.93,
      ambientIntensity: 0.34,
      hemiSky: 0xfff8ef,
      hemiGround: 0xd8cfc2,
      hemiIntensity: 0.98,
      sunColor: 0xfff5e6,
      sunIntensity: 0.55,
      sunPos: [-5.5, 6.2, -5.8],
      interiorMult: 1.0,
      ledIntensity: 1.35
    },
    day: {
      bg: 0xdce4ea,
      envIntensity: 0.58,
      exposure: 1.02,
      ambientIntensity: 0.22,
      hemiSky: 0xfff9f0,
      hemiGround: 0xc2b8aa,
      hemiIntensity: 0.85,
      sunColor: 0xfff6e8,
      sunIntensity: 1.15,
      sunPos: [-5.5, 6.2, -5.8],
      interiorMult: 1.15,
      ledIntensity: 1.15
    },
    sunset: {
      bg: 0x3b2520,
      envIntensity: 0.38,
      exposure: 0.98,
      ambientIntensity: 0.20,
      hemiSky: 0xffb380,
      hemiGround: 0x5c4738,
      hemiIntensity: 0.62,
      sunColor: 0xff934f,
      sunIntensity: 1.35,
      sunPos: [-9.0, 2.8, -6.5],
      interiorMult: 1.45,
      ledIntensity: 1.75
    },
    night: {
      bg: 0x0b101b,
      envIntensity: 0.18,
      exposure: 0.95,
      ambientIntensity: 0.14,
      hemiSky: 0x33476b,
      hemiGround: 0x1a1e26,
      hemiIntensity: 0.35,
      sunColor: 0x6b8ec9,
      sunIntensity: 0.28,
      sunPos: [-4.0, 8.0, -4.0],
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

  function setTimeOfDay(modeName) {
    currentMode = MODES[modeName] ? modeName : 'mild';
    const m = MODES[currentMode];
    scene.background = new THREE.Color(m.bg);
    scene.environmentIntensity = m.envIntensity;
    renderer.toneMappingExposure = m.exposure;
    ambient.intensity = m.ambientIntensity;
    hemi.color.setHex(m.hemiSky);
    hemi.groundColor.setHex(m.hemiGround);
    hemi.intensity = m.hemiIntensity;
    balconySun.color.setHex(m.sunColor);
    balconySun.intensity = m.sunIntensity;
    balconySun.position.set(...m.sunPos);
    for (const l of interiorLights) {
      l.intensity = l.userData.baseIntensity * m.interiorMult;
    }
    applyLedIntensity(m.ledIntensity);
  }

  setTimeOfDay('mild');

  return { setTimeOfDay, registerModelMaterials, ambient, hemi, balconySun, interiorLights };
}
