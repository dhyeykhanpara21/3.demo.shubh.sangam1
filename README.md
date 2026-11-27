# SHUBH SANGAM1 — 3D & VR Architectural Viewer

Interactive Three.js & WebXR architectural viewer for the **SHUBH SANGAM1** apartment model (`SHUBH SANGAM1.skp` / `room_model.glb`), supporting desktop 3D navigation, mobile-friendly collapsible menus, first-person walkthrough, and VR modes.

## Features

### 1. Camera Views & Architectural Perspectives
- **Room Views**:
  1. Living & Pooja (`living`)
  2. Dining & Balcony (`dining`)
  3. Kitchen (`kitchen`)
  4. Master Bedroom (`bedroom1`)
  5. Bedroom 2 (`bedroom2`)
  6. Guest Lounge (`bedroom3`)
  7. Balcony View (`balcony`)
- **Overview & Plan Views**:
  8. Dollhouse Cutaway (`dollhouse`)
  9. Isometric 3D (`isometric`)
  10. 2D Floor Plan (`top`)
  11. Side Elevation (`elevation`)
- **Walk FPS Mode**: First-person eye-level (`1.48m`) walkthrough using `WASD` / Arrow keys and Pointer Lock mouse-look (or click-and-drag fallback). Press `ESC` to exit.
- **Auto Tour**: Guided camera tour cycling smoothly through the apartment rooms.

### 2. VR Modes
- **Enter VR (WebXR)**: Native `local-floor` WebXR headset support with dual `XRControllerModelFactory` controllers, laser pointer floor/pad teleportation, left-thumbstick smooth movement, and right-thumbstick snap turning. Automatically falls back to **VR 360°** if no headset is connected.
- **VR 360°**: Eye-level (`1.52m`) panoramic view with drag/gyroscope look, `WASD`/Arrow walking, and clickable gold 3D room teleport pads.
- **VR Split (Cardboard Stereo)**: Side-by-side stereoscopic rendering via Three.js `StereoEffect` with optional mobile gyroscope support and room teleport bar.

### 3. Lighting & Interactive Controls
- **Lighting Presets**: `Day`, `Sunset`, `Night`, and `Studio`.
- **Ceiling Toggle**: Show or hide ceiling slabs (`Component_577376`, `Component_594427`, `Component_9384891`, `Component_13835498`).
- **Horizontal Cutaway Slider**: Real-time section clipping plane from `0.50m` to `Full`.
- **Fans & Doors**: Toggle ceiling fan rotation and animated door open/close pivots (`DOOR`, `T DOOR`, `Component_1601091`).
- **Room Tags & Navigator**: Toggleable 3D floating room labels (`RoomLabels`) and right-hand Room Navigator cards.
- **Exports**: Download a `PNG` snapshot of the current view or download `SHUBH_SANGAM1.glb`.
- **Responsive Mobile UI**: Collapsed by default on mobile (`<= 920px`) with `VR & Tools ▼` and `Views ▲` arrow toggle buttons so the 3D/VR viewport stays unobstructed.

## Project Structure

```text
3.shubh.sangam/
├── index.html              # App layout, glassmorphic HUD, mobile arrow drawers & importmap
├── package.json            # Dependencies (three) and npm scripts
├── room_model.glb          # Draco-compressed GLB exported from SHUBH SANGAM1.skp
├── SHUBH SANGAM1.skp       # Original SketchUp source model
├── vercel.json             # Vercel static build configuration (dist/)
├── scripts/
│   ├── build.mjs           # Builds static site into dist/ and vendors Three.js + Draco
│   └── serve.mjs           # Local HTTP static server (default http://127.0.0.1:4174)
└── src/
    ├── main.js             # Scene setup, GLB loader, camera transitions, UI & animation loop
    ├── presets.js          # Camera presets, room metadata, and VR teleport coordinates
    ├── lighting.js         # Day / Sunset / Night / Studio lighting rig
    ├── labels.js           # Floating 3D CanvasTexture room labels
    └── vrManager.js        # WebXR controllers, floor/pad teleport, VR 360° & StereoEffect
```

## Getting Started

### Prerequisites
- [Node.js](https://nodejs.org/) (v18+ recommended)

### Install & Run Locally

```bash
npm install
npm start
```

Open `http://127.0.0.1:4174` in your browser. You can also jump straight to a specific preset using the `view` query parameter, for example:
- `http://127.0.0.1:4174/?view=living`
- `http://127.0.0.1:4174/?view=dollhouse`
- `http://127.0.0.1:4174/?view=top`

### Build for Production / Vercel

```bash
npm run build
```

This outputs a self-contained static bundle to `dist/` (including `index.html`, `src/`, `vendor/three/`, and `room_model.glb`), matching the configuration in `vercel.json`.

## Controls Quick Reference

| Mode | Controls |
| --- | --- |
| **3D Orbit** | Left-drag to rotate · Right-drag to pan · Scroll / pinch to zoom |
| **Walk FPS** | `WASD` / Arrow keys to move · Mouse (or drag) to look · `ESC` to exit |
| **VR 360° / Split** | Drag or enable `Gyro` to look · `WASD` to move · Click gold floor pads or `VR TELEPORT` buttons |
| **WebXR Headset** | Point controller at floor or room pads + trigger to teleport · Left stick to move · Right stick to snap-turn |
