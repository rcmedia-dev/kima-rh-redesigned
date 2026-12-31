/**
 * Worker Piper (plano: docs/plano-tts-piper-kima-rh.md).
 *
 * Carrega o fonetizador espeak-ng WASM (@diffusionstudio/piper-wasm, MIT) e
 * o onnxruntime-web (WASM via CDN cdnjs, versão alinhada com o JS), depois
 * sintetiza frases uma a uma: texto → fonemas → IDs → sessão ONNX → PCM.
 */
import * as ort from 'onnxruntime-web/wasm';
import { extractPhonemeIds } from './piperPhonemeIds';
import type { PiperVoiceConfig } from './piperEngine';

const PHONEMIZE_BASE =
  'https://cdn.jsdelivr.net/npm/@diffusionstudio/piper-wasm@1.0.0/build/piper_phonemize';
// Versão alinhada com package.json. 1.18 não tinha kernel WASM para ConvInteger
// (presente no modelo int8) e a sessão nunca era criada (caía para a voz nativa).
const ORT_WASM_BASE = 'https://cdn.jsdelivr.net/npm/onnxruntime-web@1.31.1/dist/';

interface WorkerScope {
  onmessage: ((event: MessageEvent) => void) | null;
  postMessage(message: unknown, transfer?: unknown[]): void;
  onerror: ((event: { message?: string }) => void) | null;
}

const scope = self as unknown as WorkerScope;

type PhonemizeModule = { callMain(args: string[]): void };
type PhonemizeFactory = (moduleArg: {
  print: (data: string) => void;
  printErr: (message: string) => void;
  locateFile: (path: string, prefix: string) => string;
}) => Promise<PhonemizeModule> | PhonemizeModule;

let session: ort.InferenceSession | null = null;
let voiceConfig: PiperVoiceConfig | null = null;
let phonemizeFactory: PhonemizeFactory | null = null;
let phonemizer: PhonemizeModule | null = null;
let phonemizerOutput: ((line: string) => void) | null = null;
let queue: Promise<void> = Promise.resolve();
let minValidId = 0;

async function loadPhonemizer(): Promise<PhonemizeFactory> {
  const response = await fetch(`${PHONEMIZE_BASE}.js`);
  if (!response.ok) {
    throw new Error(`Falha a descarregar o fonetizador (${response.status})`);
  }
  const source = await response.text();
  // O build do piper-wasm é um script clássico (`var createPiperPhonemize = ...`),
  // não um módulo ES: `import()` devolvia um módulo vazio, a síntese falhava e a
  // fala caía sempre para a voz nativa. Avaliamos o texto e devolvemos a fábrica.
  const factory = new Function(
    `${source}\nreturn typeof createPiperPhonemize !== 'undefined' ? createPiperPhonemize : undefined;`,
  )() as unknown;
  if (typeof factory !== 'function') {
    throw new Error('Fonetizador Piper inválido');
  }
  return factory as PhonemizeFactory;
}

async function initPhonemizer(): Promise<PhonemizeModule> {
  const factory = phonemizeFactory ?? (await loadPhonemizer());
  phonemizeFactory = factory;
  const module = await factory({
    print: (data: string) => phonemizerOutput?.(data),
    printErr: (message: string) => phonemizerOutput?.(`\u0000${message}`),
    locateFile: (path: string) => {
      if (path.endsWith('.wasm')) return `${PHONEMIZE_BASE}.wasm`;
      if (path.endsWith('.data')) return `${PHONEMIZE_BASE}.data`;
      return path;
    },
  });
  return module;
}

/** O módulo WASM é pesado (espeak-ng: ~18 MB de dados): inicializa-se uma vez e reutiliza-se. */
async function phonemize(text: string): Promise<number[]> {
  if (!voiceConfig) throw new Error('Fonetizador não inicializado');
  const config = voiceConfig;
  if (!phonemizer) phonemizer = await initPhonemizer();
  const module = phonemizer;
  return new Promise<number[]>((resolve, reject) => {
    let settled = false;
    const finish = (fn: () => void) => {
      if (settled) return;
      settled = true;
      phonemizerOutput = null;
      fn();
    };
    phonemizerOutput = (line: string) => {
      if (line.startsWith('\u0000')) {
        finish(() => reject(new Error(line.slice(1) || 'Falha no fonetizador')));
        return;
      }
      try {
        const parsed = JSON.parse(line) as { phoneme_ids?: unknown; phonemes?: unknown };
        const ids = extractPhonemeIds(parsed, config.phoneme_id_map);
        if (ids.length > 0) finish(() => resolve(ids));
      } catch {
        // Linha de log do fonetizador, não JSON de fonemas: ignorar.
      }
    };
    try {
      module.callMain([
        '-l',
        config.espeak.voice,
        '--input',
        JSON.stringify([{ text }]),
        '--espeak_data',
        '/espeak-ng-data',
      ]);
    } catch (error) {
      finish(() => reject(error instanceof Error ? error : new Error('Falha no fonetizador')));
      return;
    }
    // callMain síncrono: se chegou aqui sem IDs, o print não resolveu.
    if (!settled) finish(() => reject(new Error('O fonetizador não devolveu fonemas')));
  });
}

async function synthesize(text: string, speed: number): Promise<{ samples: Float32Array; sampleRate: number }> {
  if (!session || !voiceConfig) throw new Error('Sessão Piper não inicializada');
  const config = voiceConfig;
  const ids = await phonemize(text);
  if (ids.length === 0) throw new Error('Texto sem fonemas sintetizáveis');
  const clampedSpeed = Math.min(1.5, Math.max(0.7, speed || 1));
  const feeds: Record<string, ort.Tensor> = {
    input: new ort.Tensor('int64', BigInt64Array.from(ids, (id) => BigInt(id)), [1, ids.length]),
    input_lengths: new ort.Tensor('int64', BigInt64Array.from([ids.length], (id) => BigInt(id))),
    scales: new ort.Tensor('float32', [
      config.inference.noise_scale,
      config.inference.length_scale / clampedSpeed,
      config.inference.noise_w,
    ]),
  };
  if (config.speaker_id_map && Object.keys(config.speaker_id_map).length > 0) {
    feeds.sid = new ort.Tensor('int64', BigInt64Array.from([0], (id) => BigInt(id)));
  }
  const output = await session.run(feeds);
  const samples = output.output.data as Float32Array;
  return { samples: samples.slice(), sampleRate: config.audio.sample_rate };
}

scope.onmessage = (event: MessageEvent) => {
  const data = event.data as {
    type?: string;
    id?: number;
    minId?: number;
    text?: string;
    speed?: number;
    model?: ArrayBuffer;
    config?: PiperVoiceConfig;
  };

  if (data.type === 'init') {
    queue = queue.then(async () => {
      try {
        voiceConfig = data.config ?? null;
        if (!data.model || !voiceConfig) throw new Error('Modelo/configuração em falta');
        ort.env.wasm.wasmPaths = ORT_WASM_BASE;
        ort.env.wasm.numThreads =
          typeof crossOriginIsolated !== 'undefined' && crossOriginIsolated
            ? Math.min(4, navigator.hardwareConcurrency || 1)
            : 1;
        phonemizeFactory = await loadPhonemizer();
        phonemizer = await initPhonemizer();
        session = await ort.InferenceSession.create(data.model);
        scope.postMessage({ kind: 'ready' });
      } catch (error) {
        scope.postMessage({
          kind: 'error',
          message: error instanceof Error ? error.message : 'Falha a inicializar o Piper',
        });
      }
    });
    return;
  }

  // Cancelamento (stopSpeaking): descarta sínteses ainda na fila. A síntese em
  // curso no ONNX termina, mas o resultado é ignorado pelo motor.
  if (data.type === 'reset') {
    const minId = typeof data.minId === 'number' ? data.minId : 0;
    if (minId > minValidId) minValidId = minId;
    return;
  }

  if (data.type === 'synthesize' && typeof data.id === 'number') {
    const id = data.id;
    const text = data.text ?? '';
    const speed = data.speed ?? 1;
    queue = queue.then(async () => {
      if (id < minValidId) return;
      try {
        const { samples, sampleRate } = await synthesize(text, speed);
        scope.postMessage({ kind: 'result', id, samples, sampleRate }, [samples.buffer]);
      } catch (error) {
        scope.postMessage({
          kind: 'error',
          id,
          message: error instanceof Error ? error.message : 'Falha de síntese Piper',
        });
      }
    });
  }
};
