import * as THREE from 'three';
import { ROOM_LABEL_DATA } from './presets.js';

export function createRoomLabels() {
  const group = new THREE.Group();
  group.name = 'RoomLabels';

  for (const room of ROOM_LABEL_DATA) {
    const sprite = createLabelSprite(room.name, room.detail);
    sprite.position.set(room.x, room.y, room.z);
    sprite.userData.roomId = room.id;
    group.add(sprite);
  }

  group.visible = false;
  return group;
}

function createLabelSprite(title, subtitle) {
  const canvas = document.createElement('canvas');
  canvas.width = 512;
  canvas.height = 192;
  const ctx = canvas.getContext('2d');

  ctx.fillStyle = 'rgba(14, 18, 26, 0.86)';
  drawRoundRect(ctx, 16, 16, 480, 160, 28);
  ctx.fill();

  ctx.strokeStyle = 'rgba(212, 155, 75, 0.85)';
  ctx.lineWidth = 4;
  drawRoundRect(ctx, 16, 16, 480, 160, 28);
  ctx.stroke();

  ctx.fillStyle = '#f8fafc';
  ctx.font = 'bold 38px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.textAlign = 'center';
  ctx.fillText(title, 256, 86);

  ctx.fillStyle = '#cbd5e1';
  ctx.font = '26px -apple-system, BlinkMacSystemFont, "Segoe UI", Roboto, sans-serif';
  ctx.fillText(subtitle, 256, 138);

  const texture = new THREE.CanvasTexture(canvas);
  texture.colorSpace = THREE.SRGBColorSpace;
  texture.minFilter = THREE.LinearFilter;

  const mat = new THREE.SpriteMaterial({
    map: texture,
    depthTest: false,
    depthWrite: false,
    transparent: true
  });
  const sprite = new THREE.Sprite(mat);
  sprite.scale.set(1.75, 0.66, 1);
  return sprite;
}

function drawRoundRect(ctx, x, y, w, h, r) {
  ctx.beginPath();
  ctx.moveTo(x + r, y);
  ctx.lineTo(x + w - r, y);
  ctx.quadraticCurveTo(x + w, y, x + w, y + r);
  ctx.lineTo(x + w, y + h - r);
  ctx.quadraticCurveTo(x + w, y + h, x + w - r, y + h);
  ctx.lineTo(x + r, y + h);
  ctx.quadraticCurveTo(x, y + h, x, y + h - r);
  ctx.lineTo(x, y + r);
  ctx.quadraticCurveTo(x, y, x + r, y);
  ctx.closePath();
}
