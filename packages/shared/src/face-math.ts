export const FACE_DESCRIPTOR_LENGTH = 128;
export const DEFAULT_FACE_MATCH_THRESHOLD = 0.50;

export interface FaceCandidate {
  userId: string;
  descriptor: number[];
}

export interface FaceMatchResult {
  matched: boolean;
  userId: string | null;
  distance: number | null;
  confidence: number;
  runnerUpDistance: number | null;
}

/**
 * Valida se o vetor é um embedding facial de 128 floats finitos e não nulo.
 */
export function isValidFaceDescriptor(descriptor: unknown): descriptor is number[] {
  if (!Array.isArray(descriptor) || descriptor.length !== FACE_DESCRIPTOR_LENGTH) {
    return false;
  }

  let normSquared = 0;
  for (let i = 0; i < descriptor.length; i++) {
    const val = descriptor[i];
    if (typeof val !== 'number' || !Number.isFinite(val)) {
      return false;
    }
    normSquared += val * val;
  }

  // Um vetor totalmente zerado não é um embedding biométrico válido
  return normSquared > 1e-6;
}

/**
 * Distância Euclidiana (L2) entre dois embeddings 128D.
 * No modelo FaceRecognitionNet (ResNet-34 / dlib-style):
 * - Mesma pessoa: tipicamente entre 0.20 e 0.48
 * - Pessoas diferentes: tipicamente acima de 0.60
 */
export function euclideanDistance(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length || a.length === 0) {
    throw new Error('Embeddings faciais devem ter o mesmo tamanho e não podem estar vazios.');
  }

  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const diff = (a[i] ?? 0) - (b[i] ?? 0);
    sum += diff * diff;
  }
  return Math.sqrt(sum);
}

/**
 * Similaridade de cosseno (-1 a 1) entre dois vetores.
 */
export function cosineSimilarity(a: readonly number[], b: readonly number[]): number {
  if (a.length !== b.length || a.length === 0) {
    throw new Error('Embeddings faciais devem ter o mesmo tamanho e não podem estar vazios.');
  }

  let dot = 0;
  let normA = 0;
  let normB = 0;
  for (let i = 0; i < a.length; i++) {
    const va = a[i] ?? 0;
    const vb = b[i] ?? 0;
    dot += va * vb;
    normA += va * va;
    normB += vb * vb;
  }

  const denom = Math.sqrt(normA) * Math.sqrt(normB);
  if (denom === 0) return 0;
  return dot / denom;
}

/**
 * Converte distância Euclidiana em percentual intuitivo de confiança (0 a 100%).
 * Distância 0.0 => 100%; Distância >= 1.0 => 0%.
 */
export function distanceToConfidence(distance: number): number {
  const clamped = Math.max(0, Math.min(1, distance));
  return Math.round((1 - clamped) * 1000) / 10;
}

/**
 * Encontra o melhor candidato facial na base usando distância Euclidiana.
 * Se a menor distância estiver abaixo ou igual ao `threshold`, retorna `matched: true`.
 */
export function findBestFaceMatch(
  probe: readonly number[],
  candidates: readonly FaceCandidate[],
  threshold: number = DEFAULT_FACE_MATCH_THRESHOLD,
): FaceMatchResult {
  if (!isValidFaceDescriptor(probe)) {
    throw new Error(`Descritor facial inválido: esperado vetor com ${FACE_DESCRIPTOR_LENGTH} números finitos.`);
  }

  if (candidates.length === 0) {
    return {
      matched: false,
      userId: null,
      distance: null,
      confidence: 0,
      runnerUpDistance: null,
    };
  }

  let bestUserId: string | null = null;
  let bestDistance = Number.POSITIVE_INFINITY;
  let runnerUpDistance = Number.POSITIVE_INFINITY;

  for (const candidate of candidates) {
    if (!isValidFaceDescriptor(candidate.descriptor)) {
      continue;
    }

    const dist = euclideanDistance(probe, candidate.descriptor);
    if (dist < bestDistance) {
      runnerUpDistance = bestDistance;
      bestDistance = dist;
      bestUserId = candidate.userId;
    } else if (dist < runnerUpDistance) {
      runnerUpDistance = dist;
    }
  }

  if (bestUserId === null || !Number.isFinite(bestDistance)) {
    return {
      matched: false,
      userId: null,
      distance: null,
      confidence: 0,
      runnerUpDistance: null,
    };
  }

  const roundedDistance = Math.round(bestDistance * 10000) / 10000;
  const roundedRunnerUp = Number.isFinite(runnerUpDistance)
    ? Math.round(runnerUpDistance * 10000) / 10000
    : null;

  const matched = bestDistance <= threshold;

  return {
    matched,
    userId: matched ? bestUserId : null,
    distance: roundedDistance,
    confidence: distanceToConfidence(bestDistance),
    runnerUpDistance: roundedRunnerUp,
  };
}
