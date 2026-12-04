import {
  Camera,
  CheckCircle2,
  Loader2,
  ScanFace,
  ShieldX,
  Upload,
  VideoOff,
  Volume2,
  VolumeX,
} from 'lucide-react';
import { useCallback, useEffect, useRef, useState } from 'react';
import type {
  AccessDirection,
  AccessLog,
  RecognitionResponse,
} from '@school-access/shared';
import {
  AccessStatusBadge,
  DirectionBadge,
  RoleBadge,
} from '../components/StatusBadge';
import { api, ApiError } from '../lib/api';
import {
  detectAndDrawLiveOverlay,
  extractFaceFromFile,
  extractSingleFace,
  loadFaceModels,
  type LiveDetectionStatus,
} from '../lib/faceEngine';
import { playAccessDeniedSound, playAccessGrantedSound } from '../lib/sound';

export function GateTerminalPage() {
  const videoRef = useRef<HTMLVideoElement | null>(null);
  const canvasRef = useRef<HTMLCanvasElement | null>(null);
  const streamRef = useRef<MediaStream | null>(null);
  const fileInputRef = useRef<HTMLInputElement | null>(null);
  const recognizingRef = useRef(false);
  const lastAutoAttemptRef = useRef(0);

  const [modelsReady, setModelsReady] = useState(false);
  const [cameraActive, setCameraActive] = useState(false);
  const [autoMode, setAutoMode] = useState(true);
  const [soundEnabled, setSoundEnabled] = useState(true);
  const [direction, setDirection] = useState<AccessDirection>('entry');
  const [gateName, setGateName] = useState('Portaria Principal');
  const [recognizing, setRecognizing] = useState(false);
  const [error, setError] = useState<string | null>(null);

  const [lastResult, setLastResult] = useState<RecognitionResponse | null>(null);
  const [recentFeed, setRecentFeed] = useState<AccessLog[]>([]);
  const [liveStatus, setLiveStatus] = useState<LiveDetectionStatus>({
    facesCount: 0,
    score: 0,
    ready: false,
    message: 'Carregando modelos faciais...',
  });

  const loadFeed = useCallback(async () => {
    try {
      const res = await api.listAccessLogs({ limit: 12 });
      setRecentFeed(res.items);
    } catch {
      // ignora silenciosamente
    }
  }, []);

  const stopCamera = useCallback(() => {
    if (streamRef.current) {
      streamRef.current.getTracks().forEach((t) => t.stop());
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
          width: { ideal: 960 },
          height: { ideal: 540 },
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
          ? `Câmera indisponível (${err.message}). Você ainda pode testar o reconhecimento enviando uma foto no botão "Testar com Foto".`
          : 'Não foi possível ligar a câmera da portaria.',
      );
    }
  }, []);

  useEffect(() => {
    void loadFeed();
    loadFaceModels()
      .then(() => setModelsReady(true))
      .catch((err) =>
        setError(err instanceof Error ? err.message : 'Erro ao carregar IA facial.'),
      );

    return () => {
      stopCamera();
    };
  }, [loadFeed, stopCamera]);

  const submitDescriptor = useCallback(
    async (descriptor: number[], snapshotBase64: string) => {
      if (recognizingRef.current) return;
      recognizingRef.current = true;
      setRecognizing(true);
      setError(null);
      try {
        const result = await api.recognizeFace({
          descriptor,
          direction,
          gate_name: gateName.trim() || 'Portaria Principal',
          snapshot_base64: snapshotBase64,
        });

        setLastResult(result);
        if (soundEnabled && !result.cooldownSkipped) {
          if (result.status === 'granted') {
            playAccessGrantedSound();
          } else {
            playAccessDeniedSound();
          }
        }
        await loadFeed();
      } catch (err) {
        setError(err instanceof ApiError ? err.message : 'Erro ao consultar reconhecimento facial.');
      } finally {
        recognizingRef.current = false;
        setRecognizing(false);
      }
    },
    [direction, gateName, soundEnabled, loadFeed],
  );

  const handleManualRecognize = useCallback(async () => {
    if (!videoRef.current || recognizingRef.current) return;
    setError(null);
    try {
      const face = await extractSingleFace(videoRef.current);
      await submitDescriptor(face.descriptor, face.photoBase64);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Nenhum rosto detectado para reconhecimento.');
    }
  }, [submitDescriptor]);

  const handleUploadTestPhoto = async (e: React.ChangeEvent<HTMLInputElement>) => {
    const file = e.target.files?.[0];
    if (!file) return;
    setError(null);
    try {
      const face = await extractFaceFromFile(file);
      await submitDescriptor(face.descriptor, face.photoBase64);
    } catch (err) {
      setError(err instanceof Error ? err.message : 'Erro ao processar foto enviada.');
    } finally {
      e.target.value = '';
    }
  };

  // Loop de detecção em tempo real + reconhecimento automático
  useEffect(() => {
    if (!cameraActive) return;

    let cancelled = false;
    let timerId: number | undefined;

    const accent =
      lastResult?.status === 'granted'
        ? 'emerald'
        : lastResult?.status === 'denied'
          ? 'rose'
          : 'indigo';

    const tick = async () => {
      if (cancelled) return;
      if (videoRef.current && canvasRef.current) {
        try {
          const status = await detectAndDrawLiveOverlay(
            videoRef.current,
            canvasRef.current,
            accent,
          );
          if (!cancelled) {
            setLiveStatus(status);
          }

          if (
            autoMode &&
            status.ready &&
            !recognizingRef.current &&
            Date.now() - lastAutoAttemptRef.current > 3000
          ) {
            lastAutoAttemptRef.current = Date.now();
            try {
              const extracted = await extractSingleFace(videoRef.current);
              await submitDescriptor(extracted.descriptor, extracted.photoBase64);
            } catch {
              // Se o rosto se mexeu no instante da extração, tenta no próximo ciclo
            }
          }
        } catch {
          // ignora frame com erro isolado
        }
      }
      if (!cancelled) {
        timerId = window.setTimeout(tick, 260);
      }
    };

    void tick();

    return () => {
      cancelled = true;
      if (timerId) window.clearTimeout(timerId);
    };
  }, [cameraActive, autoMode, lastResult?.status, submitDescriptor]);

  return (
    <div className="space-y-6">
      <div className="flex flex-wrap items-center justify-between gap-4">
        <div>
          <h1 className="text-2xl font-bold text-slate-900">Terminal de Acesso — Portaria</h1>
          <p className="text-sm text-slate-500">
            Reconhecimento facial em tempo real com registro automático no histórico da escola.
          </p>
        </div>

        <div className="flex flex-wrap items-center gap-2">
          <button
            type="button"
            onClick={() => setSoundEnabled((prev) => !prev)}
            className="inline-flex items-center gap-1.5 rounded-lg border border-slate-200 bg-white px-3 py-2 text-xs font-semibold text-slate-700 hover:bg-slate-50"
          >
            {soundEnabled ? <Volume2 className="h-4 w-4 text-indigo-600" /> : <VolumeX className="h-4 w-4 text-slate-400" />}
            {soundEnabled ? 'Som Ativo' : 'Som Mudo'}
          </button>

          <input
            ref={fileInputRef}
            type="file"
            accept="image/jpeg,image/png,image/webp"
            className="hidden"
            onChange={(e) => void handleUploadTestPhoto(e)}
          />
          <button
            type="button"
            disabled={!modelsReady || recognizing}
            onClick={() => fileInputRef.current?.click()}
            className="inline-flex items-center gap-1.5 rounded-lg border border-indigo-200 bg-indigo-50 px-3 py-2 text-xs font-semibold text-indigo-700 hover:bg-indigo-100 disabled:opacity-50"
          >
            <Upload className="h-4 w-4" />
            Testar com Foto
          </button>
        </div>
      </div>

      {/* Controles da Portaria */}
      <div className="grid gap-3 rounded-xl border border-slate-200 bg-white p-4 shadow-2xs sm:grid-cols-3">
        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">
            Posto / Portaria
          </label>
          <input
            type="text"
            value={gateName}
            onChange={(e) => setGateName(e.target.value)}
            className="w-full rounded-lg border border-slate-300 px-3 py-1.5 text-sm outline-none focus:border-indigo-500"
          />
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">
            Sentido do Acesso
          </label>
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => setDirection('entry')}
              className={`rounded-md py-1.5 text-xs font-semibold transition ${
                direction === 'entry'
                  ? 'bg-indigo-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Entrada
            </button>
            <button
              type="button"
              onClick={() => setDirection('exit')}
              className={`rounded-md py-1.5 text-xs font-semibold transition ${
                direction === 'exit'
                  ? 'bg-orange-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Saída
            </button>
          </div>
        </div>

        <div>
          <label className="mb-1 block text-xs font-semibold text-slate-600">
            Modo de Leitura
          </label>
          <div className="grid grid-cols-2 gap-1 rounded-lg border border-slate-200 bg-slate-100 p-0.5">
            <button
              type="button"
              onClick={() => setAutoMode(true)}
              className={`rounded-md py-1.5 text-xs font-semibold transition ${
                autoMode
                  ? 'bg-emerald-600 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Automático
            </button>
            <button
              type="button"
              onClick={() => setAutoMode(false)}
              className={`rounded-md py-1.5 text-xs font-semibold transition ${
                !autoMode
                  ? 'bg-slate-800 text-white shadow-2xs'
                  : 'text-slate-600 hover:text-slate-900'
              }`}
            >
              Manual
            </button>
          </div>
        </div>
      </div>

      {error && (
        <div className="rounded-xl border border-rose-200 bg-rose-50 px-4 py-3 text-sm font-medium text-rose-700">
          {error}
        </div>
      )}

      <div className="grid gap-6 lg:grid-cols-3">
        {/* Coluna da Câmera + Veredito */}
        <div className="space-y-4 lg:col-span-2">
          <div className="relative overflow-hidden rounded-2xl border border-slate-800 bg-slate-950 shadow-lg">
            <div className="relative aspect-video w-full">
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
                <div className="flex h-full flex-col items-center justify-center gap-4 p-8 text-center">
                  <div className="flex h-16 w-16 items-center justify-center rounded-2xl bg-slate-900 text-indigo-400">
                    <VideoOff className="h-8 w-8" />
                  </div>
                  <div>
                    <p className="text-base font-bold text-white">Câmera da Portaria Desligada</p>
                    <p className="mt-1 max-w-md text-xs text-slate-400">
                      Ative a webcam para reconhecer alunos, professores e funcionários automaticamente ou use &ldquo;Testar com Foto&rdquo;.
                    </p>
                  </div>
                  <button
                    type="button"
                    disabled={!modelsReady}
                    onClick={() => void startCamera()}
                    className="inline-flex items-center gap-2 rounded-xl bg-indigo-600 px-5 py-2.5 text-sm font-semibold text-white shadow-md transition hover:bg-indigo-700 disabled:opacity-50"
                  >
                    <Camera className="h-4 w-4" />
                    {modelsReady ? 'Iniciar Câmera da Portaria' : 'Carregando IA Facial...'}
                  </button>
                </div>
              )}

              {cameraActive && (
                <div className="absolute left-3 right-3 top-3 flex items-center justify-between">
                  <span className="inline-flex items-center gap-2 rounded-full bg-slate-950/75 px-3 py-1 text-xs font-semibold text-white backdrop-blur-xs">
                    <span className="h-2 w-2 animate-pulse rounded-full bg-emerald-400" />
                    {autoMode ? 'Leitura Automática Ativa' : 'Modo Manual'}
                  </span>
                  <button
                    type="button"
                    onClick={stopCamera}
                    className="rounded-lg bg-slate-950/75 px-3 py-1 text-xs font-semibold text-slate-200 hover:bg-rose-600 hover:text-white"
                  >
                    Parar Câmera
                  </button>
                </div>
              )}

              {cameraActive && (
                <div className="absolute bottom-3 left-3 right-3 flex flex-wrap items-center justify-between gap-2 rounded-xl bg-slate-950/80 px-4 py-2.5 text-xs text-white backdrop-blur-xs">
                  <div className="flex items-center gap-2">
                    {recognizing ? (
                      <Loader2 className="h-4 w-4 animate-spin text-indigo-400" />
                    ) : (
                      <ScanFace
                        className={`h-4 w-4 ${liveStatus.ready ? 'text-emerald-400' : 'text-amber-400'}`}
                      />
                    )}
                    <span>{recognizing ? 'Consultando base biométrica...' : liveStatus.message}</span>
                  </div>
                  <button
                    type="button"
                    disabled={recognizing || !liveStatus.ready}
                    onClick={() => void handleManualRecognize()}
                    className="rounded-lg bg-indigo-600 px-3 py-1.5 text-xs font-semibold text-white hover:bg-indigo-700 disabled:opacity-50"
                  >
                    Reconhecer Agora
                  </button>
                </div>
              )}
            </div>
          </div>

          {/* Card de Veredito */}
          {lastResult && (
            <div
              className={`rounded-2xl border-2 p-5 shadow-sm transition ${
                lastResult.status === 'granted'
                  ? 'border-emerald-500 bg-emerald-50'
                  : 'border-rose-500 bg-rose-50'
              }`}
            >
              <div className="flex flex-col gap-4 sm:flex-row sm:items-center">
                {lastResult.user?.avatar_url ? (
                  <img
                    src={lastResult.user.avatar_url}
                    alt={lastResult.user.full_name}
                    className="h-20 w-20 rounded-xl border-2 border-white object-cover shadow-sm"
                  />
                ) : (
                  <div
                    className={`flex h-20 w-20 items-center justify-center rounded-xl ${
                      lastResult.status === 'granted'
                        ? 'bg-emerald-200 text-emerald-800'
                        : 'bg-rose-200 text-rose-800'
                    }`}
                  >
                    {lastResult.status === 'granted' ? (
                      <CheckCircle2 className="h-10 w-10" />
                    ) : (
                      <ShieldX className="h-10 w-10" />
                    )}
                  </div>
                )}

                <div className="min-w-0 flex-1">
                  <div className="flex flex-wrap items-center gap-2">
                    <span
                      className={`text-lg font-extrabold tracking-tight ${
                        lastResult.status === 'granted' ? 'text-emerald-900' : 'text-rose-900'
                      }`}
                    >
                      {lastResult.status === 'granted' ? 'ACESSO LIBERADO' : 'ACESSO NEGADO'}
                    </span>
                    {lastResult.user && <RoleBadge role={lastResult.user.role} />}
                    {lastResult.cooldownSkipped && (
                      <span className="rounded-full bg-emerald-200/80 px-2 py-0.5 text-[11px] font-semibold text-emerald-900">
                        Cooldown ativo
                      </span>
                    )}
                  </div>

                  {lastResult.user ? (
                    <div className="mt-1">
                      <p className="text-base font-bold text-slate-900">
                        {lastResult.user.full_name}
                      </p>
                      <p className="text-xs text-slate-600">
                        {lastResult.user.registration_code
                          ? `Matrícula: ${lastResult.user.registration_code}`
                          : lastResult.user.email}
                        {lastResult.user.department_or_class
                          ? ` · ${lastResult.user.department_or_class}`
                          : ''}
                      </p>
                    </div>
                  ) : (
                    <p className="mt-1 text-sm font-semibold text-rose-800">
                      Pessoa não identificada na base biométrica
                    </p>
                  )}

                  <p className="mt-1.5 text-xs text-slate-600">
                    {lastResult.reason}
                    {lastResult.confidence !== null && (
                      <>
                        {' '}
                        · Confiança: <strong>{lastResult.confidence}%</strong>
                        {lastResult.distance !== null && (
                          <> (distância {lastResult.distance.toFixed(3)} / limiar {lastResult.threshold})</>
                        )}
                      </>
                    )}
                  </p>
                </div>
              </div>
            </div>
          )}
        </div>

        {/* Feed lateral da Portaria */}
        <div className="rounded-2xl border border-slate-200 bg-white p-5 shadow-2xs">
          <h2 className="mb-4 text-sm font-bold text-slate-900">
            Últimos Acessos na Portaria
          </h2>
          {recentFeed.length === 0 ? (
            <p className="py-10 text-center text-xs text-slate-400">
              Aguardando primeiros reconhecimentos...
            </p>
          ) : (
            <div className="space-y-3">
              {recentFeed.map((log) => (
                <div
                  key={log.id}
                  className="rounded-xl border border-slate-100 bg-slate-50/80 p-3"
                >
                  <div className="flex items-start justify-between gap-2">
                    <div className="min-w-0">
                      <p className="truncate text-sm font-semibold text-slate-900">
                        {log.matched_name ?? 'Desconhecido'}
                      </p>
                      <div className="mt-1 flex flex-wrap items-center gap-1.5">
                        {log.matched_role && <RoleBadge role={log.matched_role} />}
                        <DirectionBadge direction={log.direction} />
                      </div>
                    </div>
                    <AccessStatusBadge status={log.status} />
                  </div>
                  <div className="mt-2 flex items-center justify-between text-[11px] text-slate-500">
                    <span>
                      {log.confidence !== null ? `Conf. ${log.confidence}%` : 'Sem match'}
                    </span>
                    <span>
                      {new Date(log.created_at).toLocaleTimeString('pt-BR', {
                        hour: '2-digit',
                        minute: '2-digit',
                        second: '2-digit',
                      })}
                    </span>
                  </div>
                </div>
              ))}
            </div>
          )}
        </div>
      </div>
    </div>
  );
}
