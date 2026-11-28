export const BUILDING_PRESETS = {
  buildingHero: {
    id: 'buildingHero',
    mode: 'building',
    label: 'B1. Tower Hero',
    shortName: 'Tower Hero',
    subtitle: 'SHUBH SANGAM - 2 Tower & Gate',
    icon: '🏢',
    pos: [40.0, 20.0, 34.0],
    target: [2.0, 11.0, -2.0],
    fov: 46
  },
  buildingGate: {
    id: 'buildingGate',
    mode: 'building',
    label: 'B2. Entrance Arch',
    shortName: 'Entrance Arch',
    subtitle: 'SHUBH SANGAM - 2 Main Gate',
    icon: '⛩️',
    pos: [24.2, 3.3, -6.8],
    target: [15.5, 4.1, -14.2],
    fov: 58
  },
  buildingAerial: {
    id: 'buildingAerial',
    mode: 'building',
    label: 'B3. Aerial View',
    shortName: 'Aerial View',
    subtitle: 'Triangular Plot, Roads & Blocks',
    icon: '🛰️',
    pos: [85.0, 62.0, 95.0],
    target: [0.0, 6.0, -5.0],
    fov: 46
  },
  buildingSide: {
    id: 'buildingSide',
    mode: 'building',
    label: 'B4. Side Elevation',
    shortName: 'Tower Elevation',
    subtitle: 'Front-left corner perspective',
    icon: '🏛️',
    pos: [-38.0, 16.0, 44.0],
    target: [0.0, 11.0, 0.0],
    fov: 46
  }
};

export const BUILDING_FOCUS_FLOOR = {
  hotspotWorld: [8.5, 16.4, 14.5],
  zoomPos: [14.0, 16.8, 22.0],
  zoomTarget: [2.0, 16.0, 2.0],
  floorBandY: 16.2
};

export const ROOM_PRESETS = {
  living: {
    id: 'living',
    mode: 'apartment',
    label: '1. Living & Pooja',
    shortName: 'Living & Pooja',
    subtitle: 'TV unit, sofa lounge & arched mandir',
    icon: '🛋️',
    pos: [-0.10, 1.46, -1.90],
    target: [0.85, 1.24, -4.25],
    vrSpot: [0.25, 0.0, -2.55],
    fov: 68,
    ceiling: true
  },
  dining: {
    id: 'dining',
    mode: 'apartment',
    label: '2. Dining & Balcony',
    shortName: 'Dining & Balcony',
    subtitle: 'Dining table & balcony access',
    icon: '🍽️',
    pos: [1.55, 1.45, -2.55],
    target: [-1.35, 1.18, -2.85],
    vrSpot: [0.45, 0.0, -2.75],
    fov: 64,
    ceiling: true
  },
  kitchen: {
    id: 'kitchen',
    mode: 'apartment',
    label: '3. Kitchen',
    shortName: 'Kitchen',
    subtitle: 'Hob, sink, counters & appliances',
    icon: '🍳',
    pos: [0.35, 1.46, -0.58],
    target: [2.65, 1.15, -0.55],
    vrSpot: [1.10, 0.0, -0.58],
    fov: 66,
    ceiling: true
  },
  bedroom1: {
    id: 'bedroom1',
    mode: 'apartment',
    label: '4. Master Bedroom',
    shortName: 'Master Bedroom',
    subtitle: 'King bed, wardrobe & side tables',
    icon: '🛏️',
    pos: [-1.45, 1.45, -0.25],
    target: [-2.85, 1.05, -2.25],
    vrSpot: [-2.10, 0.0, -1.10],
    fov: 64,
    ceiling: true
  },
  bedroom2: {
    id: 'bedroom2',
    mode: 'apartment',
    label: '5. Bedroom 2',
    shortName: 'Bedroom 2',
    subtitle: 'Secondary suite & window curtains',
    icon: '🛌',
    pos: [-1.85, 1.45, 1.05],
    target: [-3.10, 1.05, 2.55],
    vrSpot: [-2.35, 0.0, 1.65],
    fov: 64,
    ceiling: true
  },
  bedroom3: {
    id: 'bedroom3',
    mode: 'apartment',
    label: '6. Guest Lounge',
    shortName: 'Guest Lounge',
    subtitle: 'Guest bedroom & seating corner',
    icon: '🪴',
    pos: [-1.15, 1.45, 3.15],
    target: [0.85, 1.05, 3.45],
    vrSpot: [-0.35, 0.0, 3.30],
    fov: 64,
    ceiling: true
  },
  balcony: {
    id: 'balcony',
    mode: 'apartment',
    label: '7. Balcony View',
    shortName: 'Balcony View',
    subtitle: 'Balcony & open living vista',
    icon: '🌿',
    pos: [-0.85, 1.52, -3.85],
    target: [0.65, 1.20, -1.80],
    vrSpot: [-0.85, 0.0, -3.55],
    fov: 66,
    ceiling: true
  },
  dollhouse: {
    id: 'dollhouse',
    mode: 'apartment',
    label: '8. Dollhouse Cutaway',
    shortName: 'Dollhouse Cutaway',
    subtitle: 'Elevated 3D architectural cutaway',
    icon: '🏠',
    pos: [0.0, 10.5, 8.6],
    target: [0.0, 0.4, 0.0],
    vrSpot: [0.0, 0.0, -1.8],
    fov: 50,
    ceiling: false
  },
  isometric: {
    id: 'isometric',
    mode: 'apartment',
    label: '9. Isometric 3D',
    shortName: 'Isometric 3D',
    subtitle: '3/4 architectural overview',
    icon: '📐',
    pos: [8.2, 9.0, 7.8],
    target: [-0.2, 0.4, 0.0],
    vrSpot: [0.0, 0.0, -1.8],
    fov: 42,
    ceiling: false
  },
  top: {
    id: 'top',
    mode: 'apartment',
    label: '10. 2D Floor Plan',
    shortName: '2D Floor Plan',
    subtitle: 'Top-down architectural plan',
    icon: '🗺️',
    pos: [0.0, 19.0, 0.01],
    target: [0.0, 0.0, 0.0],
    vrSpot: [0.0, 0.0, -1.8],
    fov: 34,
    ceiling: false
  },
  elevation: {
    id: 'elevation',
    mode: 'apartment',
    label: '11. Side Elevation',
    shortName: 'Side Elevation',
    subtitle: 'Cross-angle interior cut',
    icon: '🖼️',
    pos: [-11.5, 3.2, -5.5],
    target: [0.0, 1.2, -0.5],
    vrSpot: [-1.5, 0.0, -1.5],
    fov: 46,
    ceiling: true
  }
};

export const ALL_PRESETS = { ...BUILDING_PRESETS, ...ROOM_PRESETS };

export const ROOM_LABEL_DATA = [
  { id: 'living', name: 'LIVING & POOJA', detail: 'Main Lounge · TV & Mandir', x: 0.65, y: 2.25, z: -3.2 },
  { id: 'dining', name: 'DINING & BALCONY', detail: 'Dining Area & Balcony', x: -0.75, y: 2.25, z: -2.5 },
  { id: 'kitchen', name: 'KITCHEN', detail: 'Modular Kitchen & Utility', x: 1.85, y: 2.25, z: -0.55 },
  { id: 'bedroom1', name: 'MASTER BEDROOM', detail: 'Suite 1 · Wardrobe', x: -2.45, y: 2.25, z: -1.65 },
  { id: 'bedroom2', name: 'BEDROOM 2', detail: 'Suite 2 · Window Bay', x: -2.85, y: 2.25, z: 1.95 },
  { id: 'bedroom3', name: 'GUEST LOUNGE', detail: 'Bedroom 3 · Guest Suite', x: 0.10, y: 2.25, z: 3.35 }
];

export const VR_TELEPORT_SPOTS = [
  { id: 'living', label: 'Living & Pooja', x: 0.25, z: -2.55, lookX: 0.85, lookZ: -4.25 },
  { id: 'dining', label: 'Dining', x: 0.45, z: -2.75, lookX: -1.35, lookZ: -2.85 },
  { id: 'kitchen', label: 'Kitchen', x: 1.10, z: -0.58, lookX: 2.65, lookZ: -0.55 },
  { id: 'bedroom1', label: 'Master Bed', x: -2.10, z: -1.10, lookX: -2.85, lookZ: -2.25 },
  { id: 'bedroom2', label: 'Bedroom 2', x: -2.35, z: 1.65, lookX: -3.10, lookZ: 2.55 },
  { id: 'bedroom3', label: 'Guest Lounge', x: -0.35, z: 3.30, lookX: 0.85, lookZ: 3.45 }
];
