import {
  Camera,
  CheckCircle2,
  Loader2,
  RefreshCw,
  Upload,
  VideoOff,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import {
  detectAndDrawLiveOverlay,
  extractFaceFromFile,
  extractSingleFace,
  loadFaceModels,
  type ExtractedFaceData,
  type LiveDetectionStatus,
} from '../lib/faceEngine';

interface FaceCaptureWidgetProps {
  onCaptured: (data: ExtractedFaceData) => void;
  existingPhotoUrl?: string | null;
  compact?: boolean;
  actionLabel?: string;
}

export function FaceCaptureWidget({
  onCaptured,
  existingPhotoUrl,
  compact = false,
  actionLabel = 'Capturar Foto Facial',
}: FaceCaptureWidgetProps) {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);

  const [mode, setMode] = useState<'camera' | 'upload'>('camera');
  const [modelsReady, setModelsReady] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [processing, setProcessing] = useState(false);
  const [error, setError] = useState<string | null>(null);
  const [captured, setCaptured] = useState<ExtractedFaceData | null>(null);
  const [liveStatus, setLiveStatus] = useState<LiveDetectionStatus>({
    facesCount: 0,
    score: 0,
    ready: false,
    message: 'Carregando modelos de reconhecimento facial...',
  });

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((track) => track.stop());
      streamRef.current = null;
    }
    setCameraActive(false);
  }, []);

  const startCamera = useCallback(async () => {
    setError(null);
    try {
      await loadFaceModels();
      setModelsReady(true);

      const stream = await navigator.mediaDevices.getUserMedia({
        video: {
          width: { ideal: 640 },
          height: { ideal: 480 },
          facingMode: 'user',
        },
        audio: false,
      });

      streamRef.current = stream;
      if (videoRef.current) {
        videoRef.current.srcObject = stream;
        await videoRef.current.play();
      }
      setCameraActive(true);
    } catch (err) {
      setCameraActive(false);
      setError(
        err instanceof Error
          ? `Não foi possível acessar a webcam (${err.message}). Você pode enviar 1 foto usando a aba "Enviar Foto".`
          : 'Não foi possível acessar a webcam. Use a opção "Enviar Foto".',
      );
    }
  }, []);

  useEffect(() => {
    let active = true;
    loadFaceModels()
      .then(() => {
        if (active) setModelsReady(true);
      })
      .catch((err) => {
        if (active) {
          setError(err instanceof Error ? err.message : 'Erro ao carregar modelos faciais.');
        }
      });

    return () => {
      active = false;
      stopCamera();
    };
  }, [stopCamera]);

  useEffect(() => {
    if (!cameraActive || mode !== 'camera' || captured) return;

    let cancelled = false;
    let timerId: number | undefined;

    const tick = async () => {
      if (cancelled) return;
      if (videoRef.current && canvasRef.current) {
        try {
          const status = await detectAndDrawLiveOverlay(
            videoRef.current,
            canvasRef.current,
            'indigo',
          );
          if (!cancelled) setLiveStatus(status);
        } catch {
          // ignora frame isolado
        }
      }
      if (!cancelled) {
        timerId = window.setTimeout(tick, 220);
      }
    };

    void tick();

    return () => {
      cancelled = true;
      if (timerId) window.clearTimeout(timerId);
    };
  }, [cameraActive, mode, captured]);

  const handleCaptureFromCamera = async () => {
    if (!videoRef.current) return;
    setProcessing(true);
    setError(null);
    try {
      const data = await extractSingleFace(videoRef.current);
      setCaptured(data);
      stopCamera();
      onCaptured(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Falha ao capturar o rosto.');
    } finally {
      setProcessing(false);
    }
  };

  const handleFileChange = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;

    setProcessing(true);
    setError(null);
    try {
      const data = await extractFaceFromFile(file);
      setCaptured(data);
      stopCamera();
      onCaptured(data);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Não foi possível extrair o rosto desta imagem.');
    } finally {
      setProcessing(false);
      e.target.value = '';
    }
  };

  const handleReset = () => {
    setCaptured(null);
    setError(null);
    if (mode === 'camera') {
      void startCamera();
    }
  };

  return (
    <div className="rounded-xl border border-slate-200 bg-slate-50/70 p-4">
      <div className="mb-3 flex flex-wrap items-center justify-between gap-2">
        <div className="flex rounded-lg border border-slate-200 bg-white p-0.5 text-xs font-semibold">
          <button
            type="button"
            onClick={() => {
              setMode('camera');
              setError(null);
            }}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 transition ${
              mode === 'camera'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Camera className="h-3.5 w-3.5" />
            Webcam
          </button>
          <button
            type="button"
            onClick={() => {
              stopCamera();
              setMode('upload');
              setError(null);
            }}
            className={`flex items-center gap-1.5 rounded-md px-3 py-1.5 transition ${
              mode === 'upload'
                ? 'bg-indigo-600 text-white'
                : 'text-slate-600 hover:text-slate-900'
            }`}
          >
            <Upload className="h-3.5 w-3.5" />
            Enviar 1 Foto
          </button>
        </div>

        <span className="text-xs text-slate-500">
          {modelsReady ? 'Motor 128D pronto' : 'Carregando IA facial...'}
        </span>
      </div>

      {captured ? (
        <div className="flex flex-col items-center gap-3 rounded-xl border border-emerald-200 bg-emerald-50/70 p-4 text-center">
          <img
            src={captured.photoBase64}
            alt="Rosto capturado"
            className="h-36 w-36 rounded-xl border-2 border-emerald-500 object-cover shadow-sm"
          />
          <div className="flex items-center gap-1.5 text-sm font-semibold text-emerald-800">
            <CheckCircle2 className="h-4 w-4 text-emerald-600" />
            Biometria facial extraída (confiança {Math.round(captured.score * 100)}%)
          </div>
          <p className="text-xs text-emerald-700">
            Vetor facial de 128 dimensões gerado a partir desta foto.
          </p>
          <button
            type="button"
            onClick={handleReset}
            className="inline-flex items-center gap-1.5 rounded-lg border border-emerald-300 bg-white px-3 py-1.5 text-xs font-semibold text-emerald-800 hover:bg-emerald-50"
          >
            <RefreshCw className="h-3.5 w-3.5" />
            Capturar outra foto
          </button>
        </div>
      ) : mode === 'camera' ? (
        <div className="space-y-3">
          <div
            className={`relative overflow-hidden rounded-xl bg-slate-900 ${
              compact ? 'aspect-[4/3] max-h-64' : 'aspect-video max-h-80'
            } mx-auto flex items-center justify-center`}
          >
            <video
              ref={videoRef}
              muted
              playsInline
              className={`h-full w-full object-cover ${cameraActive ? 'block' : 'hidden'}`}
            />
            <canvas
              ref={canvasRef}
              className={`pointer-events-none absolute inset-0 h-full w-full object-cover ${
                cameraActive ? 'block' : 'hidden'
              }`}
            />
            {!cameraActive && (
              <div className="flex flex-col items-center gap-3 p-6 text-center text-slate-300">
                {existingPhotoUrl ? (
                  <img
                    src={existingPhotoUrl}
                    alt="Foto atual"
                    className="h-20 w-20 rounded-full border-2 border-slate-600 object-cover"
                  />
                ) : (
                  <VideoOff className="h-10 w-10 text-slate-500" />
                )}
                <p className="max-w-xs text-xs text-slate-400">
                  Clique em &ldquo;Ativar Câmera&rdquo; e olhe de frente para capturar sua biometria com 1 foto.
                </p>
                <button
                  type="button"
                  disabled={!modelsReady}
                  onClick={() => void startCamera()}
                  className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white transition hover:bg-indigo-700 disabled:opacity-50"
                >
                  <Camera className="h-4 w-4" />
                  Ativar Câmera
                </button>
              </div>
            )}

            {cameraActive && (
              <div className="absolute bottom-2 left-2 right-2 flex items-center justify-between rounded-lg bg-slate-950/75 px-3 py-1.5 text-xs text-white backdrop-blur-xs">
                <span className="flex items-center gap-2">
                  <span
                    className={`h-2 w-2 rounded-full ${
                      liveStatus.ready ? 'bg-emerald-400' : 'bg-amber-400'
                    }`}
                  />
                  {liveStatus.message}
                </span>
              </div>
            )}
          </div>

          {cameraActive && (
            <div className="flex items-center justify-center gap-2">
              <button
                type="button"
                disabled={processing || !liveStatus.ready}
                onClick={() => void handleCaptureFromCamera()}
                className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-sm font-semibold text-white shadow-sm transition hover:bg-indigo-700 disabled:cursor-not-allowed disabled:opacity-50"
              >
                {processing ? (
                  <Loader2 className="h-4 w-4 animate-spin" />
                ) : (
                  <Camera className="h-4 w-4" />
                )}
                {processing ? 'Extraindo biometria...' : actionLabel}
              </button>
              <button
                type="button"
                onClick={stopCamera}
                className="rounded-lg border border-slate-300 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-100"
              >
                Desligar
              </button>
            </div>
          )}
        </div>
      ) : (
        <div className="flex flex-col items-center justify-center gap-3 rounded-xl border-2 border-dashed border-slate-300 bg-white p-6 text-center">
          <Upload className="h-8 w-8 text-indigo-500" />
          <div>
            <p className="text-sm font-semibold text-slate-800">
              Envie 1 foto frontal nítida (JPG, PNG ou WebP)
            </p>
            <p className="mt-1 text-xs text-slate-500">
              O sistema detecta o rosto automaticamente e gera o vetor biométrico de 128 pontos.
            </p>
          </div>
          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => void handleFileChange(e)}
          />
          <button
            type="button"
            disabled={!modelsReady || processing}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-2 rounded-lg bg-indigo-600 px-4 py-2 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
          >
            {processing ? (
              <Loader2 className="h-4 w-4 animate-spin" />
            ) : (
              <Upload className="h-4 w-4" />
            )}
            {processing ? 'Analisando foto...' : 'Selecionar Foto'}
          </button>
        </div>
      )}

      {error && (
        <div className="mt-3 rounded-lg border border-rose-200 bg-rose-50 px-3 py-2 text-xs font-medium text-rose-700">
          {error}
        </div>
      )}
    </div>
  );
}
