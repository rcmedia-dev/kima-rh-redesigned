/**
 * Motor Piper no browser (plano: docs/plano-tts-piper-kima-rh.md).
 *
 * Descarrega a voz int8 uma única vez (~18 MB, servida do próprio site),
 * verifica o SHA-256, guarda em Cache API e sintetiza frase a frase num
 * Web Worker (onnxruntime-web + fonetizador espeak-ng WASM). Qualquer falha
 * antes do primeiro áudio devolve `playedAny=false` e o chamador
 * (`speak.ts`) cai para a voz nativa do browser.
 */
export interface PiperVoiceDef {
  id: string;
  label: string;
  modelUrl: string;
  configUrl: string;
  sha256: string;
  sizeBytes: number;
  sampleRate: number;
}

/** Voz faber int8 gerada por tools/tts/quantize_piper.py (CC0). */
export const PIPER_VOICES: Record<string, PiperVoiceDef> = {
  faber: {
    id: 'faber',
    label: 'Faber — português brasileiro (CC0)',
    modelUrl: '/tts/pt_BR-faber-medium.int8.onnx',
    configUrl: '/tts/pt_BR-faber-medium.onnx.json',
    sha256: 'b61e480a84045e5787ca1b8cbb95b40cf3f42dfb176d9984f9aaa1d1713f1fb8',
    sizeBytes: 18652561,
    sampleRate: 22050,
  },
};

export const DEFAULT_PIPER_VOICE_ID = 'faber';
export const PIPER_CACHE_NAME = 'kima-tts-v1';

export interface PiperVoiceConfig {
  audio: { sample_rate: number };
  espeak: { voice: string };
  inference: { noise_scale: number; length_scale: number; noise_w: number };
  phoneme_id_map: Record<string, number[]>;
  speaker_id_map?: Record<string, number>;
}

export interface PiperVoiceData {
  model: ArrayBuffer;
  config: PiperVoiceConfig;
}

export class PiperCancelledError extends Error {
  constructor() {
    super('Síntese Piper cancelada');
    this.name = 'PiperCancelledError';
  }
}

export async function sha256Hex(data: ArrayBuffer): Promise<string> {
  const digest = await crypto.subtle.digest('SHA-256', data);
  return [...new Uint8Array(digest)].map((b) => b.toString(16).padStart(2, '0')).join('');
}

const absoluteUrl = (url: string): string =>
  typeof location !== 'undefined' ? new URL(url, location.origin).href : url;

async function fetchArrayBufferWithProgress(
  url: string,
  expectedTotal: number,
  onProgress?: (loaded: number, total: number) => void,
  signal?: AbortSignal,
): Promise<ArrayBuffer> {
  const response = await fetch(url, { signal });
  if (!response.ok) throw new Error(`Falha a descarregar a voz (${response.status})`);
  const total = Number(response.headers.get('content-length')) || expectedTotal;
  if (!response.body?.getReader) {
    const buffer = await response.arrayBuffer();
    onProgress?.(buffer.byteLength, total);
    return buffer;
  }
  const reader = response.body.getReader();
  const chunks: Uint8Array[] = [];
  let loaded = 0;
  for (;;) {
    const { done, value } = await reader.read();
    if (done) break;
    if (value) {
      chunks.push(value);
      loaded += value.byteLength;
      onProgress?.(loaded, total);
    }
  }
  const out = new Uint8Array(loaded);
  let offset = 0;
  for (const chunk of chunks) {
    out.set(chunk, offset);
    offset += chunk.byteLength;
  }
  return out.buffer;
}

export interface PiperVoiceEvent {
  voiceId: string;
  status: 'downloading' | 'ready' | 'error';
  loaded?: number;
  total?: number;
}

type PiperVoiceListener = (event: PiperVoiceEvent) => void;
const piperListeners = new Set<PiperVoiceListener>();

/** Acompanha o estado da descarga/cache da voz (para a UI de Configurações). */
export function subscribePiperVoice(listener: PiperVoiceListener): () => void {
  piperListeners.add(listener);
  return () => {
    piperListeners.delete(listener);
  };
}

function emitPiperVoice(event: PiperVoiceEvent): void {
  for (const listener of piperListeners) {
    try {
      listener(event);
    } catch {
      // Um ouvinte com falha não pára a descarga nem os outros ouvintes.
    }
  }
}

let voiceLoadInFlight: Promise<PiperVoiceData> | null = null;

async function loadVoice(
  def: PiperVoiceDef,
  opts?: { onProgress?: (loaded: number, total: number) => void; signal?: AbortSignal },
): Promise<PiperVoiceData> {
  if (typeof caches === 'undefined') throw new Error('Cache API indisponível');
  const cache = await caches.open(PIPER_CACHE_NAME);
  const modelRequest = new Request(absoluteUrl(def.modelUrl));
  const configRequest = new Request(absoluteUrl(def.configUrl));

  let model: ArrayBuffer | null = null;
  const cachedModel = await cache.match(modelRequest);
  if (cachedModel) {
    const buffer = await cachedModel.arrayBuffer();
    if ((await sha256Hex(buffer)) === def.sha256) model = buffer;
    else await cache.delete(modelRequest);
  }

  if (!model) {
    const buffer = await fetchArrayBufferWithProgress(def.modelUrl, def.sizeBytes, opts?.onProgress, opts?.signal);
    if ((await sha256Hex(buffer)) !== def.sha256) {
      throw new Error('A voz descarregada não corresponde à soma de verificação');
    }
    model = buffer;
    await cache.put(modelRequest, new Response(model));
  }

  let config: PiperVoiceConfig;
  const cachedConfig = await cache.match(configRequest);
  if (cachedConfig) {
    config = (await cachedConfig.json()) as PiperVoiceConfig;
  } else {
    const configResponse = await fetch(def.configUrl, { signal: opts?.signal });
    if (!configResponse.ok) throw new Error('Falha a descarregar a configuração da voz');
    const text = await configResponse.text();
    config = JSON.parse(text) as PiperVoiceConfig;
    await cache.put(configRequest, new Response(text, { headers: { 'Content-Type': 'application/json' } }));
  }
  return { model, config };
}

/** Descarrega (ou lê da cache) a voz, deduplicando pedidos concorrentes. */
export function ensurePiperVoice(
  voiceId: string = DEFAULT_PIPER_VOICE_ID,
  opts?: { onProgress?: (loaded: number, total: number) => void; signal?: AbortSignal },
): Promise<PiperVoiceData> {
  const def = PIPER_VOICES[voiceId] ?? PIPER_VOICES[DEFAULT_PIPER_VOICE_ID];
  if (!voiceLoadInFlight) {
    const onProgress = (loaded: number, total: number) => {
      opts?.onProgress?.(loaded, total);
      emitPiperVoice({ voiceId: def.id, status: 'downloading', loaded, total });
    };
    voiceLoadInFlight = loadVoice(def, { ...opts, onProgress })
      .then((data) => {
        emitPiperVoice({ voiceId: def.id, status: 'ready' });
        return data;
      })
      .catch((error: unknown) => {
        emitPiperVoice({ voiceId: def.id, status: 'error' });
        throw error;
      })
      .finally(() => {
        voiceLoadInFlight = null;
      });
  }
  return voiceLoadInFlight;
}

export async function isPiperVoiceCached(voiceId: string = DEFAULT_PIPER_VOICE_ID): Promise<boolean> {
  if (typeof caches === 'undefined') return false;
  try {
    const def = PIPER_VOICES[voiceId] ?? PIPER_VOICES[DEFAULT_PIPER_VOICE_ID];
    const cache = await caches.open(PIPER_CACHE_NAME);
    return (await cache.match(absoluteUrl(def.modelUrl))) !== undefined;
  } catch {
    return false;
  }
}

export async function removePiperVoiceCache(voiceId: string = DEFAULT_PIPER_VOICE_ID): Promise<void> {
  if (typeof caches === 'undefined') return;
  const def = PIPER_VOICES[voiceId] ?? PIPER_VOICES[DEFAULT_PIPER_VOICE_ID];
  const cache = await caches.open(PIPER_CACHE_NAME);
  await cache.delete(absoluteUrl(def.modelUrl));
  await cache.delete(absoluteUrl(def.configUrl));
}

/** Divide texto já normalizado em frases para a fila de síntese. */
export function splitSentences(text: string): string[] {
  const sentences = text.match(/[^.!?…]+[.!?…]+/g)?.map((s) => s.trim()).filter(Boolean);
  return sentences && sentences.length > 0 ? sentences : [text.trim()].filter(Boolean);
}

/** Converte amostras float32 [-1, 1] em WAV PCM16 (blob para `<audio>`). */
export function pcmToWavBlob(samples: Float32Array, sampleRate: number): Blob {
  const bytesPerSample = 2;
  const blockAlign = bytesPerSample;
  const dataSize = samples.length * bytesPerSample;
  const buffer = new ArrayBuffer(44 + dataSize);
  const view = new DataView(buffer);
  const writeAscii = (offset: number, value: string) => {
    for (let i = 0; i < value.length; i += 1) view.setUint8(offset + i, value.charCodeAt(i));
  };
  writeAscii(0, 'RIFF');
  view.setUint32(4, 36 + dataSize, true);
  writeAscii(8, 'WAVE');
  writeAscii(12, 'fmt ');
  view.setUint32(16, 16, true);
  view.setUint16(20, 1, true);
  view.setUint16(22, 1, true);
  view.setUint32(24, sampleRate, true);
  view.setUint32(28, sampleRate * blockAlign, true);
  view.setUint16(32, blockAlign, true);
  view.setUint16(34, 16, true);
  writeAscii(36, 'data');
  view.setUint32(40, dataSize, true);
  for (let i = 0; i < samples.length; i += 1) {
    const clamped = Math.max(-1, Math.min(1, samples[i]));
    view.setInt16(44 + i * bytesPerSample, clamped < 0 ? clamped * 0x8000 : clamped * 0x7fff, true);
  }
  return new Blob([buffer], { type: 'audio/wav' });
}

interface WorkerLike {
  postMessage(message: unknown, transfer?: Transferable[]): void;
  terminate(): void;
  onmessage: ((event: MessageEvent) => void) | null;
  onerror: ((event: ErrorEvent) => void) | null;
}

interface PendingSynth {
  resolve: (result: { samples: Float32Array; sampleRate: number }) => void;
  reject: (error: Error) => void;
}

export interface PiperSpeakResult {
  playedAny: boolean;
}

const SYNTH_TIMEOUT_MS = 30000;

const withTimeout = async <T>(promise: Promise<T>, ms: number): Promise<T> => {
  let timer: ReturnType<typeof setTimeout> | undefined;
  const timeout = new Promise<never>((_resolve, reject) => {
    timer = setTimeout(() => reject(new Error('Tempo limite de síntese excedido')), ms);
  });
  try {
    return await Promise.race([promise, timeout]);
  } finally {
    if (timer) clearTimeout(timer);
  }
};

export class PiperPlayer {
  private worker: WorkerLike | null = null;
  private readyPromise: Promise<void> | null = null;
  private readyWaiter: { resolve: () => void; reject: (e: Error) => void } | null = null;
  private pending = new Map<number, PendingSynth>();
  private nextId = 1;
  private generation = 0;
  private currentAudio: HTMLAudioElement | null = null;
  private currentPlayReject: ((e: Error) => void) | null = null;
  private lastError: string | null = null;

  constructor(private readonly deps: { createWorker?: () => WorkerLike } = {}) {}

  private createDefaultWorker(): WorkerLike {
    return new Worker(new URL('./piper.worker.ts', import.meta.url), {
      type: 'module',
    }) as unknown as WorkerLike;
  }

  private async ensureReady(voiceId: string, speed: number): Promise<void> {
    if (this.worker && this.readyPromise) return this.readyPromise;
    this.readyPromise = (async () => {
      const { model, config } = await ensurePiperVoice(voiceId);
      const worker = this.deps.createWorker ? this.deps.createWorker() : this.createDefaultWorker();
      this.worker = worker;
      worker.onmessage = (event: MessageEvent) => {
        const data = event.data as {
          kind?: string;
          id?: number;
          samples?: Float32Array;
          sampleRate?: number;
          message?: string;
        };
        if (data.kind === 'ready') {
          this.readyWaiter?.resolve();
          this.readyWaiter = null;
        } else if (data.kind === 'result' && typeof data.id === 'number') {
          const pending = this.pending.get(data.id);
          this.pending.delete(data.id);
          pending?.resolve({
            samples: data.samples ?? new Float32Array(0),
            sampleRate: data.sampleRate ?? config.audio.sample_rate,
          });
        } else if (data.kind === 'error') {
          const error = new Error(data.message ?? 'Erro no worker Piper');
          if (typeof data.id === 'number') {
            const pending = this.pending.get(data.id);
            this.pending.delete(data.id);
            pending?.reject(error);
          } else {
            this.readyWaiter?.reject(error);
            this.readyWaiter = null;
          }
        }
      };
      worker.onerror = () => {
        const error = new Error('O worker Piper falhou');
        this.readyWaiter?.reject(error);
        this.readyWaiter = null;
        for (const pending of this.pending.values()) pending.reject(error);
        this.pending.clear();
      };
      await new Promise<void>((resolve, reject) => {
        this.readyWaiter = { resolve, reject };
        // Transfere o buffer (sem clonar 18 MB na thread principal).
        worker.postMessage({ type: 'init', model, config, speed }, [model]);
      });
    })().catch((error: unknown) => {
      this.worker?.terminate();
      this.worker = null;
      this.readyPromise = null;
      throw error instanceof Error ? error : new Error('Piper indisponível');
    });
    return this.readyPromise;
  }

  /**
   * Pré-carrega voz + runtimes e inicializa o worker sem sintetizar nada.
   * Nunca lança: chamadores em segundo plano (entrada no site) podem
   * disparar e esquecer; a fala continua a cair para o nativo se falhar.
   */
  async warmup(voiceId: string, speed: number): Promise<void> {
    try {
      await this.ensureReady(voiceId, speed);
    } catch {
      // Pré-carregamento falhou (rede, WASM): a cadeia de fallback cobre.
    }
  }

  private synthesize(text: string, speed: number): Promise<{ samples: Float32Array; sampleRate: number }> {
    const worker = this.worker;
    if (!worker) return Promise.reject(new Error('Worker Piper não iniciado'));
    const id = this.nextId;
    this.nextId += 1;
    return new Promise((resolve, reject) => {
      this.pending.set(id, { resolve, reject });
      worker.postMessage({ type: 'synthesize', id, text, speed });
    });
  }

  private play(result: { samples: Float32Array; sampleRate: number }): Promise<void> {
    return new Promise((resolve, reject) => {
      const url = URL.createObjectURL(pcmToWavBlob(result.samples, result.sampleRate));
      const audio = new Audio(url);
      this.currentAudio = audio;
      this.currentPlayReject = reject;
      const cleanup = () => {
        URL.revokeObjectURL(url);
        if (this.currentAudio === audio) this.currentAudio = null;
        if (this.currentPlayReject === reject) this.currentPlayReject = null;
      };
      audio.onended = () => {
        cleanup();
        resolve();
      };
      audio.onerror = () => {
        cleanup();
        reject(new Error('Falha na reprodução do áudio Piper'));
      };
      audio.play().catch((error: unknown) => {
        cleanup();
        reject(error instanceof Error ? error : new Error('Falha na reprodução'));
      });
    });
  }

  async speak(
    sentences: string[],
    opts: { voiceId: string; speed: number; isCancelled: () => boolean },
  ): Promise<PiperSpeakResult> {
    const generation = ++this.generation;
    const cancelled = () => generation !== this.generation || opts.isCancelled();
    let playedAny = false;
    this.lastError = null;
    try {
      await this.ensureReady(opts.voiceId, opts.speed);
      if (cancelled() || sentences.length === 0) return { playedAny };
      let next = this.synthesize(sentences[0], opts.speed);
      for (let i = 0; i < sentences.length; i += 1) {
        if (cancelled()) return { playedAny };
        const result = await withTimeout(next, SYNTH_TIMEOUT_MS);
        if (cancelled()) return { playedAny };
        if (i + 1 < sentences.length) next = this.synthesize(sentences[i + 1], opts.speed);
        await this.play(result);
        playedAny = true;
      }
      return { playedAny };
    } catch (error) {
      if (!(error instanceof PiperCancelledError)) {
        this.lastError = error instanceof Error ? error.message : 'Erro desconhecido no Piper';
        console.warn('[Piper] falha na síntese; a voz nativa é usada:', this.lastError);
      }
      return { playedAny };
    }
  }

  /** Última mensagem de erro do Piper (diagnóstico para as Configurações). */
  getLastError(): string | null {
    return this.lastError;
  }

  stop(): void {
    this.generation += 1;
    const error = new PiperCancelledError();
    this.currentAudio?.pause();
    this.currentAudio = null;
    this.currentPlayReject?.(error);
    this.currentPlayReject = null;
    for (const pending of this.pending.values()) pending.reject(error);
    this.pending.clear();
    // Mantém o worker e a sessão ONNX vivos: recriá-los custa ~3 s (runtime +
    // fonetizador de 18 MB + sessão), atrasando a fala seguinte. Só se descarta
    // o que está na fila; a síntese em curso termina e o resultado é ignorado.
    if (this.worker) {
      const reset = { type: 'reset', minId: this.nextId };
      try {
        this.worker.postMessage(reset);
      } catch {
        // Worker já morto: a próxima fala recria-o.
      }
    } else {
      this.readyPromise = null;
    }
  }
}

let sharedPlayer: PiperPlayer | null = null;

export function getPiperPlayer(): PiperPlayer {
  if (!sharedPlayer) sharedPlayer = new PiperPlayer();
  return sharedPlayer;
}

export function stopPiperPlayer(): void {
  sharedPlayer?.stop();
}

/** Último erro do Piper, se a última fala caiu para a voz nativa. */
export function getLastPiperError(): string | null {
  return sharedPlayer?.getLastError() ?? null;
}

/**
 * Dispara o pré-carregamento completo (voz + runtimes WASM + sessão) em
 * segundo plano. Não bloqueia a UI: descarga em leitura por chunks e
 * inicialização dentro do worker.
 */
export function preloadPiperBackground(voiceId: string = DEFAULT_PIPER_VOICE_ID, speed = 1): void {
  void getPiperPlayer().warmup(voiceId, speed);
}
