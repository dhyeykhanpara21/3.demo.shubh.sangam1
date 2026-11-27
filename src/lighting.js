import * as THREE from 'three';

export function createLightingRig(scene, renderer) {
  const hemi = new THREE.HemisphereLight(0xfff9f0, 0xb8afa4, 0.85);
  scene.add(hemi);

  const balconySun = new THREE.DirectionalLight(0xfff6e8, 1.45);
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
  scene.add(balconySun);

  const interiorConfigs = [
    { color: 0xfff5e4, base: 3.0, dist: 10, x: 1.0, y: 2.45, z: -3.0 },   // Living Room
    { color: 0xffe9ca, base: 2.2, dist: 8, x: -0.75, y: 2.45, z: -2.2 },  // Dining & Pooja
    { color: 0xfff8ee, base: 2.8, dist: 8, x: 1.85, y: 2.55, z: -0.5 },   // Kitchen
    { color: 0xfff4e2, base: 2.6, dist: 8, x: -2.6, y: 2.45, z: -1.5 },   // Master Bedroom
    { color: 0xfff4e2, base: 2.4, dist: 8, x: -3.1, y: 2.45, z: 1.8 },    // Bedroom 2
    { color: 0xfff4e2, base: 2.4, dist: 8, x: 0.1, y: 2.45, z: 3.4 },     // Bedroom 3 / Guest Lounge
    { color: 0xffffff, base: 1.8, dist: 6, x: -0.5, y: 2.4, z: 0.9 }      // Central Corridor / Vanity
  ];

  const interiorLights = interiorConfigs.map((cfg) => {
    const l = new THREE.PointLight(cfg.color, cfg.base, cfg.dist, 1.5);
    l.position.set(cfg.x, cfg.y, cfg.z);
    l.userData.baseIntensity = cfg.base;
    scene.add(l);
    return l;
  });

  const MODES = {
    day: {
      bg: 0xdce4ea,
      envIntensity: 0.65,
      exposure: 1.08,
      hemiSky: 0xfff9f0,
      hemiGround: 0xb8afa4,
      hemiIntensity: 0.85,
      sunColor: 0xfff6e8,
      sunIntensity: 1.45,
      sunPos: [-5.5, 6.2, -5.8],
      interiorMult: 1.0
    },
    sunset: {
      bg: 0x3b2520,
      envIntensity: 0.45,
      exposure: 1.05,
      hemiSky: 0xffb380,
      hemiGround: 0x5c4738,
      hemiIntensity: 0.62,
      sunColor: 0xff8c42,
      sunIntensity: 1.9,
      sunPos: [-9.0, 2.8, -6.5],
      interiorMult: 1.45
    },
    night: {
      bg: 0x0b101b,
      envIntensity: 0.2,
      exposure: 1.0,
      hemiSky: 0x33476b,
      hemiGround: 0x1a1e26,
      hemiIntensity: 0.35,
      sunColor: 0x6b8ec9,
      sunIntensity: 0.35,
      sunPos: [-4.0, 8.0, -4.0],
      interiorMult: 1.95
    },
    studio: {
      bg: 0xeef2f6,
      envIntensity: 0.88,
      exposure: 1.12,
      hemiSky: 0xffffff,
      hemiGround: 0xd0d5dd,
      hemiIntensity: 1.05,
      sunColor: 0xffffff,
      sunIntensity: 1.2,
      sunPos: [5.0, 9.0, 6.0],
      interiorMult: 0.85
    }
  };

  function setTimeOfDay(modeName) {
    const m = MODES[modeName] || MODES.day;
    scene.background = new THREE.Color(m.bg);
    scene.environmentIntensity = m.envIntensity;
    renderer.toneMappingExposure = m.exposure;
    hemi.color.setHex(m.hemiSky);
    hemi.groundColor.setHex(m.hemiGround);
    hemi.intensity = m.hemiIntensity;
    balconySun.color.setHex(m.sunColor);
    balconySun.intensity = m.sunIntensity;
    balconySun.position.set(...m.sunPos);
    for (const l of interiorLights) {
      l.intensity = l.userData.baseIntensity * m.interiorMult;
    }
  }

  setTimeOfDay('day');

  return { setTimeOfDay, hemi, balconySun, interiorLights };
}
