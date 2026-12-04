import * as faceapi from '@vladmandic/face-api';

const MODEL_URL = '/models';

let loadPromise: Promise<void> | null = null;
let loaded = false;

export interface ExtractedFaceData {
  descriptor: number[];
  score: number;
  photoBase64: string;
  box: { x: number; y: number; width: number; height: number };
}

export interface LiveDetectionStatus {
  facesCount: number;
  score: number;
  ready: boolean;
  message: string;
}

export function areFaceModelsLoaded(): boolean {
  return loaded;
}

/**
 * Carrega os modelos locais de detecção, 68 landmarks e reconhecimento facial (ResNet-34 128D).
 */
export async function loadFaceModels(): Promise<void> {
  if (loaded) return;
  if (loadPromise) return loadPromise;

  loadPromise = (async () => {
    await Promise.all([
      faceapi.nets.ssdMobilenetv1.loadFromUri(MODEL_URL),
      faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
      faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
      faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
    ]);
    loaded = true;
  })();

  try {
    await loadPromise;
  } catch (err) {
    loadPromise = null;
    throw new Error(
      `Falha ao carregar os modelos de reconhecimento facial em ${MODEL_URL}. Execute "npm run sync:models". Detalhes: ${
        err instanceof Error ? err.message : String(err)
      }`,
    );
  }
}

/**
 * Gera uma miniatura JPEG comprimida (máx. 420px) para envio eficiente e exibição no painel.
 */
function captureOptimizedBase64(
  source: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
  maxSize = 420,
): string {
  const srcWidth =
    source instanceof HTMLVideoElement
      ? source.videoWidth
      : source instanceof HTMLImageElement
        ? source.naturalWidth
        : source.width;
  const srcHeight =
    source instanceof HTMLVideoElement
      ? source.videoHeight
      : source instanceof HTMLImageElement
        ? source.naturalHeight
        : source.height;

  const scale = Math.min(1, maxSize / Math.max(srcWidth, srcHeight, 1));
  const width = Math.max(1, Math.round(srcWidth * scale));
  const height = Math.max(1, Math.round(srcHeight * scale));

  const canvas = document.createElement('canvas');
  canvas.width = width;
  canvas.height = height;
  const ctx = canvas.getContext('2d');
  if (!ctx) return '';
  ctx.drawImage(source, 0, 0, width, height);
  return canvas.toDataURL('image/jpeg', 0.82);
}

/**
 * Analisa 1 foto (de webcam ou arquivo de imagem) e extrai o vetor biométrico de 128 dimensões.
 * Exige exatamente 1 rosto nítido para evitar cadastros corrompidos.
 */
export async function extractSingleFace(
  input: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement,
): Promise<ExtractedFaceData> {
  await loadFaceModels();

  const detections = await faceapi
    .detectAllFaces(input, new faceapi.SsdMobilenetv1Options({ minConfidence: 0.55 }))
    .withFaceLandmarks()
    .withFaceDescriptors();

  if (detections.length === 0) {
    throw new Error(
      'Nenhum rosto nítido foi detectado. Posicione o rosto de frente para a câmera em local bem iluminado.',
    );
  }

  if (detections.length > 1) {
    throw new Error(
      `Foram detectados ${detections.length} rostos na imagem. Enquadre apenas uma pessoa por vez.`,
    );
  }

  const single = detections[0]!;
  const box = single.detection.box;

  if (box.width < 60 || box.height < 60) {
    throw new Error('O rosto está muito distante. Aproxime-se um pouco mais para melhorar a precisão.');
  }

  const descriptor = Array.from(single.descriptor);
  const photoBase64 = captureOptimizedBase64(input);

  return {
    descriptor,
    score: Math.round(single.detection.score * 1000) / 1000,
    photoBase64,
    box: {
      x: box.x,
      y: box.y,
      width: box.width,
      height: box.height,
    },
  };
}

/**
 * Converte um arquivo de imagem enviado (File) em HTMLImageElement e extrai o embedding 128D.
 */
export async function extractFaceFromFile(file: File): Promise<ExtractedFaceData> {
  const objectUrl = URL.createObjectURL(file);
  try {
    const img = await new Promise<HTMLImageElement>((resolve, reject) => {
      const el = new Image();
      el.onload = () => resolve(el);
      el.onerror = () => reject(new Error('Não foi possível ler o arquivo de imagem selecionado.'));
      el.src = objectUrl;
    });
    return await extractSingleFace(img);
  } finally {
    URL.revokeObjectURL(objectUrl);
  }
}

/**
 * Executa detecção em tempo real no vídeo da câmera e desenha o HUD no canvas sobreposto.
 */
export async function detectAndDrawLiveOverlay(
  video: HTMLVideoElement,
  canvas: HTMLCanvasElement,
  accentColor: 'indigo' | 'emerald' | 'rose' = 'indigo',
): Promise<LiveDetectionStatus> {
  if (!loaded || video.readyState < 2 || video.videoWidth === 0) {
    return { facesCount: 0, score: 0, ready: false, message: 'Iniciando câmera...' };
  }

  const displaySize = { width: video.videoWidth, height: video.videoHeight };
  if (canvas.width !== displaySize.width || canvas.height !== displaySize.height) {
    faceapi.matchDimensions(canvas, displaySize);
  }

  const detections = await faceapi
    .detectAllFaces(
      video,
      new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.55 }),
    )
    .withFaceLandmarks();

  const ctx = canvas.getContext('2d');
  if (ctx) {
    ctx.clearRect(0, 0, canvas.width, canvas.height);
  }

  if (detections.length === 0) {
    return {
      facesCount: 0,
      score: 0,
      ready: false,
      message: 'Posicione o rosto na frente da câmera',
    };
  }

  const resized = faceapi.resizeResults(detections, displaySize);
  const strokeMap = {
    indigo: '#4f46e5',
    emerald: '#10b981',
    rose: '#f43f5e',
  };
  const strokeColor = detections.length > 1 ? '#f59e0b' : strokeMap[accentColor];

  if (ctx) {
    for (const det of resized) {
      const { x, y, width, height } = det.detection.box;
      const corner = Math.max(16, Math.min(30, width * 0.16));

      ctx.strokeStyle = strokeColor;
      ctx.lineWidth = 3;
      ctx.lineCap = 'round';

      // Cantoneiras modernas estilo terminal biométrico
      ctx.beginPath();
      ctx.moveTo(x, y + corner);
      ctx.lineTo(x, y);
      ctx.lineTo(x + corner, y);

      ctx.moveTo(x + width - corner, y);
      ctx.lineTo(x + width, y);
      ctx.lineTo(x + width, y + corner);

      ctx.moveTo(x + width, y + height - corner);
      ctx.lineTo(x + width, y + height);
      ctx.lineTo(x + width - corner, y + height);

      ctx.moveTo(x + corner, y + height);
      ctx.lineTo(x, y + height);
      ctx.lineTo(x, y + height - corner);
      ctx.stroke();

      // Pontos sutis de landmarks faciais
      ctx.fillStyle = `${strokeColor}cc`;
      for (const pt of det.landmarks.positions) {
        ctx.beginPath();
        ctx.arc(pt.x, pt.y, 1.4, 0, Math.PI * 2);
        ctx.fill();
      }
    }
  }

  if (detections.length > 1) {
    return {
      facesCount: detections.length,
      score: 0,
      ready: false,
      message: `${detections.length} rostos detectados — apenas 1 pessoa por vez`,
    };
  }

  const primary = detections[0]!;
  const isCloseEnough = primary.detection.box.width >= 90;
  const score = primary.detection.score;

  return {
    facesCount: 1,
    score,
    ready: isCloseEnough && score >= 0.65,
    message: isCloseEnough
      ? `Rosto enquadrado (${Math.round(score * 100)}%)`
      : 'Aproxime-se um pouco mais da câmera',
  };
}
