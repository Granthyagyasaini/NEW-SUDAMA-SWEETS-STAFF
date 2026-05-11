import * as faceapi from "face-api.js";

// In Electron the SPA loads via file:// — relative path resolves under dist/.
// In the browser preview, /models is served from public/.
const MODEL_URL =
  typeof window !== "undefined" && (window as unknown as { api?: { isElectron?: boolean } }).api?.isElectron
    ? "./models"
    : "/models";

let loaded = false;
let loadingPromise: Promise<void> | null = null;

export async function loadFaceModels(): Promise<void> {
  if (loaded) return;
  if (loadingPromise) return loadingPromise;
  loadingPromise = (async () => {
    await Promise.all([
      faceapi.nets.tinyFaceDetector.loadFromUri(MODEL_URL),
      faceapi.nets.faceLandmark68Net.loadFromUri(MODEL_URL),
      faceapi.nets.faceRecognitionNet.loadFromUri(MODEL_URL),
    ]);
    loaded = true;
  })();
  return loadingPromise;
}

export async function detectFaceDescriptor(input: HTMLVideoElement | HTMLImageElement | HTMLCanvasElement) {
  const result = await faceapi
    .detectSingleFace(input, new faceapi.TinyFaceDetectorOptions({ inputSize: 320, scoreThreshold: 0.5 }))
    .withFaceLandmarks()
    .withFaceDescriptor();
  return result ?? null;
}

export function euclideanDistance(a: number[] | Float32Array, b: number[] | Float32Array): number {
  let sum = 0;
  for (let i = 0; i < a.length; i++) {
    const d = (a[i] as number) - (b[i] as number);
    sum += d * d;
  }
  return Math.sqrt(sum);
}

export function findBestMatch(
  descriptor: Float32Array,
  staff: { id: string; name: string; face_descriptor: number[] }[],
  threshold = 0.5,
): { id: string; name: string; distance: number } | null {
  let best: { id: string; name: string; distance: number } | null = null;
  for (const s of staff) {
    if (!s.face_descriptor || !Array.isArray(s.face_descriptor)) continue;
    const d = euclideanDistance(descriptor, s.face_descriptor);
    if (!best || d < best.distance) best = { id: s.id, name: s.name, distance: d };
  }
  if (best && best.distance <= threshold) return best;
  return null;
}
