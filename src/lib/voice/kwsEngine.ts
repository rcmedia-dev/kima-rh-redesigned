import { createKeywordSpotter, type KeywordEntry, type KeywordSpotter } from '@sherpaw/kws';

/**
 * Motor local de wake word baseado em Sherpa-ONNX WASM (`@sherpaw/kws`).
 * Corre em Web Worker dedicado com AudioWorklet (16 kHz mono, chunks de 80 ms).
 * Mantém o modelo (~13 MB) carregado em memória entre aberturas/fechos da overlay
 * para que a reactivação seja praticamente instantânea (< 50 ms).
 */

const MODEL_DATA_URL = '/models/kws/preload.data';
const MODEL_META_URL = '/models/kws/preload.js.metadata';
const WORKLET_URL = '/kws-worklet.js';
const TARGET_SAMPLE_RATE = 16000;
const COOLDOWN_MS = 1400;
const MAX_PENDING_CHUNKS = 3; // limite interno do @sherpaw/kws é 4
const INIT_TIMEOUT_MS = 15000;
const STEP_TIMEOUT_MS = 6000;
const MAX_ACTIVE_PATHS = 8;

function withTimeout<T>(promise: Promise<T>, ms: number, label: string): Promise<T> {
  return new Promise<T>((resolve, reject) => {
    const timer = window.setTimeout(() => {
      reject(new Error(`Timeout (${ms} ms) em ${label}`));
    }, ms);
    promise.then(
      (value) => {
        window.clearTimeout(timer);
        resolve(value);
      },
      (err) => {
        window.clearTimeout(timer);
        reject(err);
      },
    );
  });
}

/**
 * Variantes fonéticas ARPAbet de "Ei Kima" (incluindo pronúncia PT-AO)
 * validadas contra o `tokens.txt` de `sherpa-onnx-kws-zipformer-zh-en-3M-2025-12-20`.
 * Boost mais alto (2.0) e threshold mais sensível (0.15) ajudam palavras fora do inglês.
 */
export const DEFAULT_KWS_KEYWORDS: KeywordEntry[] = [
  {
    label: 'EI KIMA',
    score: 2.0,
    threshold: 0.15,
    matches: [
      { tokens: ['EY1', 'K', 'IY1', 'M', 'AH0'] },
      { tokens: ['EY1', 'K', 'IY1', 'M', 'AA1'] },
      { tokens: ['EY1', 'K', 'IY1', 'M', 'AA0'] },
      { tokens: ['EY1', 'K', 'IY1', 'M', 'AH1'] },
      { tokens: ['EY1', 'K', 'IH1', 'M', 'AH0'] },
      { tokens: ['EY1', 'K', 'IH1', 'M', 'AA1'] },
      { tokens: ['EY1', 'K', 'IY0', 'M', 'AH0'] },
      { tokens: ['EY1', 'K', 'IY0', 'M', 'AA1'] },
      { tokens: ['EH1', 'K', 'IY1', 'M', 'AH0'] },
      { tokens: ['EH1', 'K', 'IY1', 'M', 'AA1'] },
      { tokens: ['AY1', 'K', 'IY1', 'M', 'AH0'] },
      { tokens: ['AY1', 'K', 'IY1', 'M', 'AA1'] },
      { tokens: ['HH', 'EY1', 'K', 'IY1', 'M', 'AH0'] },
      { tokens: ['HH', 'EY1', 'K', 'IY1', 'M', 'AA1'] },
      { tokens: ['HH', 'EY1', 'K', 'IH1', 'M', 'AH0'] },
    ],
  },
];

export interface KwsCallbacks {
  onWake: (label: string) => void;
  onStart?: () => void;
  onDenied?: () => void;
  onNoDevice?: () => void;
  onUnavailable?: (reason: string) => void;
}

export interface KwsSession {
  stop: () => void;
}

let spotterPromise: Promise<KeywordSpotter | null> | null = null;
let cachedSpotter: KeywordSpotter | null = null;
let loadFailed = false;
let lastWakeAt = 0;

function isWebAudioKwsSupported(): boolean {
  return (
    typeof window !== 'undefined' &&
    typeof Worker !== 'undefined' &&
    typeof WebAssembly !== 'undefined' &&
    typeof AudioContext !== 'undefined' &&
    typeof AudioWorkletNode !== 'undefined' &&
    Boolean(navigator.mediaDevices?.getUserMedia)
  );
}

async function ensureSpotter(): Promise<KeywordSpotter | null> {
  if (cachedSpotter) return cachedSpotter;
  if (loadFailed) return null;
  if (!isWebAudioKwsSupported()) {
    loadFailed = true;
    return null;
  }
  if (spotterPromise) return spotterPromise;

  spotterPromise = (async () => {
    try {
      const [dataRes, metaRes] = await withTimeout(
        Promise.all([fetch(MODEL_DATA_URL), fetch(MODEL_META_URL)]),
        INIT_TIMEOUT_MS,
        'download do modelo KWS',
      );
      if (!dataRes.ok || !metaRes.ok) {
        throw new Error(`HTTP ${dataRes.status}/${metaRes.status} ao carregar modelo KWS`);
      }
      const metaType = metaRes.headers.get('content-type') ?? '';
      if (metaType.includes('text/html')) {
        throw new Error('preload.js.metadata devolveu HTML (ficheiro ausente em public/models/kws/)');
      }
      const [data, metadata] = await withTimeout(
        Promise.all([dataRes.arrayBuffer(), metaRes.json()]),
        INIT_TIMEOUT_MS,
        'leitura do modelo KWS',
      );
      const spotter = await withTimeout(
        createKeywordSpotter({
          model: { data, metadata },
          keywords: DEFAULT_KWS_KEYWORDS,
          maxActivePaths: MAX_ACTIVE_PATHS,
        }),
        INIT_TIMEOUT_MS,
        'inicialização do worker Sherpa-ONNX KWS',
      );
      cachedSpotter = spotter;
      return spotter;
    } catch (err) {
      loadFailed = true;
      if (import.meta.env.DEV) {
        console.warn('[KimaKWS] indisponível, a usar fallback Web Speech API:', err);
      }
      return null;
    } finally {
      spotterPromise = null;
    }
  })();

  return spotterPromise;
}

/** Permite reactivar a tentativa caso o modelo seja instalado dinamicamente. */
export function isKwsCapable(): boolean {
  return !loadFailed && isWebAudioKwsSupported();
}

/**
 * Inicia a escuta local em background da wake word "Ei Kima".
 * Devolve uma sessão com `stop()` ou `null` se o motor WASM não estiver disponível
 * (o chamador deve então cair para o detector Web Speech API).
 */
export async function startKwsListening(
  callbacks: KwsCallbacks,
  shouldSkipChunk?: () => boolean,
): Promise<KwsSession | null> {
  const spotter = await ensureSpotter();
  if (!spotter) {
    callbacks.onUnavailable?.('Modelo Sherpa-ONNX KWS não disponível.');
    return null;
  }

  let stopped = false;
  let audioCtx: AudioContext | null = null;
  let stream: MediaStream | null = null;
  let source: MediaStreamAudioSourceNode | null = null;
  let workletNode: AudioWorkletNode | null = null;
  let diagTimer: number | null = null;
  let pending = 0;
  let chunksSent = 0;
  let maxRms = 0;
  let lastProcessErrAt = 0;

  const tryResumeAudio = () => {
    if (stopped || !audioCtx || audioCtx.state !== 'suspended') return;
    void audioCtx.resume().catch(() => {
      /* browser ainda exige gesto para retomar áudio */
    });
  };

  const cleanup = () => {
    if (stopped) return;
    stopped = true;
    if (diagTimer !== null) {
      window.clearTimeout(diagTimer);
      diagTimer = null;
    }
    window.removeEventListener('pointerdown', tryResumeAudio);
    window.removeEventListener('keydown', tryResumeAudio);
    if (workletNode) {
      workletNode.port.onmessage = null;
      workletNode.disconnect();
      workletNode = null;
    }
    if (source) {
      source.disconnect();
      source = null;
    }
    if (stream) {
      stream.getTracks().forEach((t) => t.stop());
      stream = null;
    }
    if (audioCtx) {
      audioCtx.onstatechange = null;
      void audioCtx.close().catch(() => {});
      audioCtx = null;
    }
  };

  try {
    stream = await navigator.mediaDevices.getUserMedia({
      audio: {
        channelCount: 1,
        echoCancellation: true,
        noiseSuppression: true,
        autoGainControl: true,
      },
    });
    if (stopped) {
      stream.getTracks().forEach((t) => t.stop());
      return null;
    }

    audioCtx = new AudioContext();
    await withTimeout(
      audioCtx.audioWorklet.addModule(WORKLET_URL),
      STEP_TIMEOUT_MS,
      'AudioWorklet /kws-worklet.js',
    );
    if (stopped) {
      cleanup();
      return null;
    }

    try {
      await withTimeout(spotter.reset(), STEP_TIMEOUT_MS, 'spotter.reset()');
    } catch (resetErr) {
      // Worker pode ter morrido após cache; limpa para não bloquear o fallback.
      if (cachedSpotter === spotter) {
        try {
          spotter.dispose();
        } catch {
          /* já terminado */
        }
        cachedSpotter = null;
        loadFailed = true;
      }
      throw resetErr;
    }

    source = audioCtx.createMediaStreamSource(stream);
    workletNode = new AudioWorkletNode(audioCtx, 'pcm-16k-processor');

    workletNode.port.onmessage = (event: MessageEvent) => {
      if (stopped) return;
      const chunk = event.data;
      if (!(chunk instanceof Float32Array)) return;

      if (import.meta.env.DEV) {
        let sum = 0;
        for (let i = 0; i < chunk.length; i += 1) {
          sum += chunk[i] * chunk[i];
        }
        const rms = Math.sqrt(sum / chunk.length);
        if (rms > maxRms) maxRms = rms;
      }

      if (shouldSkipChunk?.()) return;
      if (pending >= MAX_PENDING_CHUNKS) return;

      pending += 1;
      chunksSent += 1;
      void spotter
        .processAudio(chunk, TARGET_SAMPLE_RATE)
        .then((hits) => {
          if (stopped || hits.length === 0) return;
          const now = performance.now();
          if (now - lastWakeAt < COOLDOWN_MS) return;
          lastWakeAt = now;
          const hit = hits[0];
          const label = hit.label || 'EI KIMA';
          if (import.meta.env.DEV) {
            console.info('[KimaKWS] wake detectado:', {
              label,
              tokens: hit.tokens,
            });
          }
          void spotter.reset().catch(() => {});
          callbacks.onWake(label);
        })
        .catch((err) => {
          if (import.meta.env.DEV) {
            const now = performance.now();
            if (now - lastProcessErrAt > 3000) {
              lastProcessErrAt = now;
              console.warn('[KimaKWS] erro em processAudio:', err);
            }
          }
        })
        .finally(() => {
          pending = Math.max(0, pending - 1);
        });
    };

    if (import.meta.env.DEV) {
      audioCtx.onstatechange = () => {
        if (!stopped && audioCtx) {
          console.info(`[KimaKWS] AudioContext -> ${audioCtx.state} (${audioCtx.sampleRate} Hz)`);
        }
      };
      diagTimer = window.setTimeout(() => {
        diagTimer = null;
        if (stopped || !audioCtx) return;
        const track = stream?.getAudioTracks()[0];
        console.info('[KimaKWS] diagnóstico (2s):', {
          audioState: audioCtx.state,
          sampleRate: audioCtx.sampleRate,
          trackMuted: track?.muted ?? null,
          trackLabel: track?.label ?? null,
          chunksSent,
          maxRms: Number(maxRms.toFixed(4)),
        });
      }, 2000);
    }

    source.connect(workletNode);
    workletNode.connect(audioCtx.destination);
    tryResumeAudio();
    window.addEventListener('pointerdown', tryResumeAudio, { passive: true });
    window.addEventListener('keydown', tryResumeAudio, { passive: true });
    callbacks.onStart?.();
    if (import.meta.env.DEV) {
      console.info(
        `[KimaKWS] Sherpa-ONNX Worker activo (AudioContext: ${audioCtx.state}, ${audioCtx.sampleRate} Hz; diga “Ei Kima”).`,
      );
    }
    return { stop: cleanup };
  } catch (err) {
    cleanup();
    const errName = err instanceof DOMException ? err.name : '';
    if (errName === 'NotAllowedError' || errName === 'PermissionDeniedError') {
      if (import.meta.env.DEV) {
        console.warn('[KimaKWS] permissão de microfone recusada:', err);
      }
      callbacks.onDenied?.();
    } else if (errName === 'NotFoundError' || errName === 'DevicesNotFoundError') {
      if (import.meta.env.DEV) {
        console.info('[KimaKWS] nenhum microfone encontrado neste dispositivo.');
      }
      callbacks.onNoDevice?.();
    } else {
      if (import.meta.env.DEV) {
        console.warn('[KimaKWS] falha ao iniciar escuta:', err);
      }
      callbacks.onUnavailable?.(err instanceof Error ? err.message : String(err));
    }
    return null;
  }
}

/** Termina o Worker WASM (usar apenas se quiser libertar memória definitivamente). */
export function disposeKwsEngine(): void {
  if (cachedSpotter) {
    cachedSpotter.dispose();
    cachedSpotter = null;
  }
  spotterPromise = null;
}
