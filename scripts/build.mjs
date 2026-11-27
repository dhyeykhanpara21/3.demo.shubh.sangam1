import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __dirname = path.dirname(fileURLToPath(import.meta.url));
const rootDir = path.resolve(__dirname, '..');
const distDir = path.join(rootDir, 'dist');

fs.rmSync(distDir, { recursive: true, force: true });
fs.mkdirSync(distDir, { recursive: true });

fs.cpSync(path.join(rootDir, 'src'), path.join(distDir, 'src'), { recursive: true });

fs.cpSync(
  path.join(rootDir, 'node_modules', 'three', 'build'),
  path.join(distDir, 'vendor', 'three', 'build'),
  { recursive: true }
);
fs.cpSync(
  path.join(rootDir, 'node_modules', 'three', 'examples', 'jsm'),
  path.join(distDir, 'vendor', 'three', 'examples', 'jsm'),
  { recursive: true }
);

for (const glbName of ['room_model.glb', 'building_model.glb']) {
  const glbPath = path.join(rootDir, glbName);
  if (fs.existsSync(glbPath)) {
    fs.copyFileSync(glbPath, path.join(distDir, glbName));
  }
}

const indexHtml = fs.readFileSync(path.join(rootDir, 'index.html'), 'utf8');
const builtHtml = indexHtml.replaceAll('/node_modules/three/', '/vendor/three/');
fs.writeFileSync(path.join(distDir, 'index.html'), builtHtml, 'utf8');

console.log('Built static site into dist/');
