import { afterEach, describe, expect, it, vi } from 'vitest';
import { extractPhonemeIds } from '../piperPhonemeIds';
import {
  PiperPlayer,
  pcmToWavBlob,
  sha256Hex,
  splitSentences,
} from '../piperEngine';
import { loadTtsSettings, saveTtsSettings } from '../ttsSettings';
import { speakPt, stopSpeaking } from '../speak';

const fakeStorage = () => {
  const data = new Map<string, string>();
  return {
    getItem: (key: string) => data.get(key) ?? null,
    setItem: (key: string, value: string) => {
      data.set(key, value);
    },
    removeItem: (key: string) => {
      data.delete(key);
    },
  };
};

afterEach(() => {
  vi.useRealTimers();
  vi.unstubAllGlobals();
});

describe('Piper TTS — utilitários', () => {
  it('sha256Hex corresponde ao vector conhecido de "abc"', async () => {
    const digest = await sha256Hex(new TextEncoder().encode('abc').buffer as ArrayBuffer);
    expect(digest).toBe('ba7816bf8f01cfea414140de5dae2223b00361a396177a9cb410ff61f20015ad');
  });

  it('pcmToWavBlob escreve cabeçalho WAV válido e limita amostras', async () => {
    const blob = pcmToWavBlob(new Float32Array([0, 0.5, -1, 2]), 22050);
    const bytes = new Uint8Array(await blob.arrayBuffer());
    expect(new TextDecoder().decode(bytes.slice(0, 4))).toBe('RIFF');
    expect(new TextDecoder().decode(bytes.slice(8, 12))).toBe('WAVE');
    expect(bytes.byteLength).toBe(44 + 8);
    const view = new DataView(bytes.buffer, bytes.byteOffset, bytes.byteLength);
    expect(view.getUint32(24, true)).toBe(22050);
    expect(view.getInt16(44, true)).toBe(0);
    expect(view.getInt16(46, true)).toBe(Math.trunc(0.5 * 0x7fff));
    expect(view.getInt16(50, true)).toBe(0x7fff);
  });

  it('splitSentences guarda a pontuação de fecho', () => {
    expect(splitSentences('Olá mundo. Quem faltou? Três vezes!')).toEqual([
      'Olá mundo.',
      'Quem faltou?',
      'Três vezes!',
    ]);
    expect(splitSentences('sem pontuação final')).toEqual(['sem pontuação final']);
    expect(splitSentences('  ')).toEqual([]);
  });

  it('extractPhonemeIds aceita phoneme_ids e phonemes com mapa', () => {
    expect(extractPhonemeIds({ phoneme_ids: [1, 42, 3] }, {})).toEqual([1, 42, 3]);
    expect(
      extractPhonemeIds({ phonemes: ['a', 'b', 'ʃ'] }, { a: [10], b: [11, 12] }),
    ).toEqual([10, 11, 12]);
    expect(extractPhonemeIds({}, { a: [1] })).toEqual([]);
  });
});

describe('Piper TTS — definições', () => {
  it('default é Piper faber velocidade 1', () => {
    expect(loadTtsSettings(fakeStorage())).toEqual({ engine: 'piper', voiceId: 'faber', speed: 1 });
  });

  it('persiste e valida valores', () => {
    const storage = fakeStorage();
    saveTtsSettings({ engine: 'native', speed: 5 }, storage);
    expect(loadTtsSettings(storage)).toEqual({ engine: 'native', voiceId: 'faber', speed: 1.5 });

    storage.setItem('kima.tts.settings.v1', JSON.stringify({ engine: 'bogus', speed: 'x' }));
    expect(loadTtsSettings(storage).engine).toBe('piper');
    expect(loadTtsSettings(storage).speed).toBe(1);
  });
});

describe('Piper TTS — fallback para a voz nativa', () => {
  it('sem Worker/cache (ex.: testes), Piper desiste e termina 1× pelo nativo', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('localStorage', fakeStorage());
    const onEnd = vi.fn();
    // Pré-aquece o caminho do cache falhado (Cache API ausente em Node).
    expect(speakPt('Olá mundo.', { onEnd })).toBe(true);
    await vi.advanceTimersByTimeAsync(300);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('stopSpeaking durante o arranque cancela sem chamar onEnd', async () => {
    vi.useFakeTimers();
    vi.stubGlobal('localStorage', fakeStorage());
    const onEnd = vi.fn();
    speakPt('Olá mundo.', { onEnd });
    stopSpeaking();
    await vi.advanceTimersByTimeAsync(300);
    expect(onEnd).not.toHaveBeenCalled();
  });

  it('motor desligado termina sem falar', async () => {
    vi.useFakeTimers();
    const storage = fakeStorage();
    vi.stubGlobal('localStorage', storage);
    saveTtsSettings({ engine: 'off' }, storage);
    const onEnd = vi.fn();
    expect(speakPt('Olá mundo.', { onEnd })).toBe(false);
    await vi.advanceTimersByTimeAsync(200);
    expect(onEnd).toHaveBeenCalledTimes(1);
  });

  it('PiperPlayer sem worker utilizável devolve playedAny=false', async () => {
    const player = new PiperPlayer({
      createWorker: () => {
        throw new Error('sem worker');
      },
    });
    const result = await player.speak(['Olá.'], {
      voiceId: 'faber',
      speed: 1,
      isCancelled: () => false,
    });
    expect(result.playedAny).toBe(false);
    expect(() => player.stop()).not.toThrow();
  });
});
