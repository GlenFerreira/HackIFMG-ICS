import fs from 'node:fs';
import path from 'node:path';
import { fileURLToPath } from 'node:url';

const __filename = fileURLToPath(import.meta.url);
const __dirname = path.dirname(__filename);

const targetDir = path.resolve(__dirname, '../public/models');

// Procura a pasta `model` dentro do pacote @vladmandic/face-api (na raiz do monorepo ou local)
const candidateSources = [
  path.resolve(__dirname, '../../node_modules/@vladmandic/face-api/model'),
  path.resolve(__dirname, '../node_modules/@vladmandic/face-api/model'),
];

const sourceDir = candidateSources.find((dir) => fs.existsSync(dir));

if (!sourceDir) {
  console.error('[sync:models] Pasta de modelos de @vladmandic/face-api não encontrada. Execute `npm install` na raiz.');
  process.exit(1);
}

const requiredPrefixes = [
  'ssd_mobilenetv1_model',
  'tiny_face_detector_model',
  'face_landmark_68_model',
  'face_recognition_model',
];

fs.mkdirSync(targetDir, { recursive: true });

const files = fs.readdirSync(sourceDir).filter((file) =>
  requiredPrefixes.some((prefix) => file.startsWith(prefix)),
);

let copied = 0;
for (const file of files) {
  fs.copyFileSync(path.join(sourceDir, file), path.join(targetDir, file));
  copied += 1;
}

console.log(`[sync:models] ${copied} arquivos de modelo facial copiados para frontend/public/models.`);
